/**
 * 🟠 M11 step 1: build a document's profile.
 *
 * What the answer pipeline was missing (see the M11 plan): who the parties are,
 * what the document is about, its outline, and what it refers to but doesn't
 * contain. Each part is made by the cheapest thing that can make it reliably:
 *
 *   outline, missing parts      code, from the section paths and the text
 *   parties, type, subject      one LLM call that may only COPY text; code finds every
 *                               string in the document and keeps its offsets, or drops it
 *   aliases                     code ("Nimbus Hosting GmbH" -> "Nimbus Hosting", "Nimbus")
 *   party side                  Jev Choice: provider / recipient / other
 *   regulation roles            rules find the definitions ("(19) 'X' means ..."), Jev
 *                               judges which defined terms name an actor
 */
import { openai } from "@ai-sdk/openai";
import { choice, noul, type ChoiceQuestion, type NoulQuestion } from "@typesafe-ai/sdk";
import { generateText, Output } from "ai";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { schema, withOrg } from "@/server/db";
import { locateQuote } from "@/server/answer/verify-citations";
import { EXTRACT_MODEL } from "@/server/extract/prompts";
import { client, RERANK_MODELS, rerankerConfigured } from "@/server/retrieval/rerank";
import { PARTY_SIDES, type AmendmentChange, type DocumentProfile, type OutlineItem, type Party, type PartySide, type RoleDefinition, type Span } from "./types";

export const PROFILER_VERSION = "profile-v2"; // v2 (M11): amends + changes
const HEAD_CHARS = 4000; // preamble + first clauses: where parties, type and subject are stated
const SIDE_MIN_P = 0.5;
export const ROLE_MIN_P = 0.7;

type Chunk = { id: string; sectionPath: string | null; text: string; charStart: number | null };

// ---------------------------------------------------------------------------
// Finding model output in the document (select, don't generate)
// ---------------------------------------------------------------------------

/** Exact, case-sensitive: for short strings (names, defined terms) where fuzzy matching proves nothing. */
function findExact(chunks: Chunk[], s: string | null | undefined): Span | null {
  const t = s?.trim();
  if (!t) return null;
  for (const c of chunks) {
    const i = c.text.indexOf(t);
    if (i >= 0) return { text: t, charStart: (c.charStart ?? 0) + i, charEnd: (c.charStart ?? 0) + i + t.length };
  }
  return null;
}

/** Longer strings (addresses, quotes): exact first, then the citation matcher (tolerates wraps and small slips). */
function findQuote(chunks: Chunk[], s: string | null | undefined): Span | null {
  const exact = findExact(chunks, s);
  if (exact || !s) return exact;
  for (const c of chunks) {
    const hit = locateQuote(c.text, s);
    if (hit) return { text: c.text.slice(hit.start, hit.end), charStart: (c.charStart ?? 0) + hit.start, charEnd: (c.charStart ?? 0) + hit.end };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Code-only parts
// ---------------------------------------------------------------------------

const top = (c: Chunk) => (c.sectionPath ?? "").split(" > ")[0].trim();

/** Top-level parts in document order. Regulations: articles only (recitals "(12)" would be 100+ lines). */
export function buildOutline(chunks: Chunk[], kind: string): OutlineItem[] {
  const out: OutlineItem[] = [];
  for (const c of chunks) {
    const t = top(c);
    if (!t || t === out.at(-1)?.heading || (kind === "regulation" && !t.startsWith("Art."))) continue;
    const m = t.match(/^((?:Schedule|Annex|Exhibit|Appendix|Attachment)\s+\S+|Art\.\s*\d+\w*|\d+(?:\.\d+)*)\.?\s*(.*)$/i);
    out.push({ number: m ? m[1] : null, heading: t, chunkId: c.id, charStart: c.charStart });
  }
  return out;
}

/** PDF text breaks words at line wraps ("S\nchedule 3"): join a break followed by a lowercase letter, for detection only. */
const unwrap = (t: string) => t.replace(/(?<=[A-Za-z])\n(?=[a-z])/g, "");

const PART_REF = /\b(Schedule|Annex|Exhibit|Appendix|Attachment)\s+([A-Z]|\d{1,2}|[IVX]{1,4})(?![\w.])/g;

/** "Schedule 3" referenced in the text with no part of that name: say so, so an absence answer can be honest. */
export function missingParts(chunks: Chunk[], outline: OutlineItem[]): { label: string; referencedIn: string; chunkId: string }[] {
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ");
  const present = new Set<string>();
  for (const o of outline) {
    const m = o.heading.match(/^(Schedule|Annex|Exhibit|Appendix|Attachment)\s+(\S+)/i);
    if (m) present.add(norm(`${m[1]} ${m[2].replace(/[.:]$/, "")}`));
  }
  // Headings inside the text count too (a flat parse may not make them section paths).
  for (const c of chunks) {
    for (const m of unwrap(c.text).matchAll(/^\s*(Schedule|Annex|Exhibit|Appendix|Attachment)\s+([A-Z]|\d{1,2}|[IVX]{1,4})\b/gim)) present.add(norm(`${m[1]} ${m[2]}`));
  }
  const missing = new Map<string, { label: string; referencedIn: string; chunkId: string }>();
  for (const c of chunks) {
    const text = unwrap(c.text);
    for (const m of text.matchAll(PART_REF)) {
      const label = `${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()} ${m[2]}`;
      // "Exhibit A to the Master Agreement" is a part of ANOTHER document: not missing from this one.
      if (/^\s*(?:of|to|under)\s+the\s+(?!agreement\b)[A-Z]/i.test(text.slice(m.index! + m[0].length, m.index! + m[0].length + 40))) continue;
      if (!present.has(norm(label)) && !missing.has(norm(label))) missing.set(norm(label), { label, referencedIn: c.sectionPath ?? "(no heading)", chunkId: c.id });
    }
  }
  return [...missing.values()];
}

const LEGAL_FORM = /GmbH(?: & Co\.? KG)?|AG|SE|KG|Inc\.?|Incorporated|LLC|L\.L\.C\.|Ltd\.?|Limited|plc|PLC|Corp\.?|Corporation|Company|Co\.|S\.A\.?|S\.A\.S\.|N\.V\.|B\.V\.|L\.P\.|LP|LLP|Pty\.? Ltd\.?|S\.p\.A\.|PTE,? LTD\.?/;

/** Short names people use in questions: "Spree Capital Bank AG" -> "Spree Capital Bank", "Spree Capital", "Spree". */
export function aliasesFor(name: string): string[] {
  if (!/\p{L}/u.test(name)) return []; // "[ * * * ]": a redacted name has no short form
  // Drop what follows the legal form ("Spree Capital Bank AG, Berlin"), then the legal form itself.
  let base = name.replace(/^the\s+/i, "").replace(new RegExp(`(${LEGAL_FORM.source})\\s*,.*$`, "i"), "$1").trim();
  for (let i = 0; i < 2; i++) base = base.replace(new RegExp(`[,\\s]+(?:${LEGAL_FORM.source})$`, "i"), "").trim(); // "X Pty Ltd", "X, Inc."
  const words = base.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  for (let n = words.length; n >= 1; n--) {
    const a = words.slice(0, n).join(" ").replace(/[,;:]+$/, "");
    if (a.includes(",")) continue; // "Apollo Endosurgery, Delaware": a descriptor, not a name
    if (/\b(?:of|and|the|for|&)$/i.test(a)) continue; // "Mutual Insurance Corporation of"
    if (n === 1 && a.length < 4) continue; // "TOM", "ABC": too ambiguous alone
    if (a && a !== name) out.push(a);
  }
  return [...new Set(out)];
}

/** "of the Agreement", "of the Master Services Agreement", "of Amendment #2": from an amendment, a reference into ANOTHER document. */
export const BASE_REF_TAIL = /^\s*(?:of|to|under)\s+(?:the\s+|that certain\s+)?(?:[A-Z][\w#-]*\s+){0,4}?(?:Agreement|Amendment)\b/;
const CHANGE_REF = /\b(?:Clauses?|Sections?|Articles?)\s+(\d{1,2}(?:\.\d{1,2}){0,3})/gi;

/**
 * "1.1 Clause 7.2 of the Agreement is deleted and replaced by …" -> { clause: "7.2", action: "replaced" }.
 * A sentence counts when it mentions "the Agreement" and an amending verb; "In clause 5.3 …,
 * the words … are replaced" changes words inside 5.3, so it is "amended", not "replaced".
 */
export function amendmentChanges(chunks: Chunk[]): AmendmentChange[] {
  const out = new Map<string, AmendmentChange>();
  for (const c of chunks) {
    for (const sentence of unwrap(c.text).split(/(?<=[.;])\s+(?=[A-Z0-9"“])/)) {
      if (!/\bthe\s+(?:[A-Z][\w-]*\s+){0,4}?Agreement\b/.test(sentence)) continue;
      const verb = sentence.match(/\b(deleted and replaced|replaced|deleted|added|inserted|amended|shall read)\b/i)?.[1].toLowerCase();
      if (!verb) continue;
      const action: AmendmentChange["action"] = /^\s*(?:\d+(?:\.\d+)*\s+)?In\s+(?:clause|section|article)/i.test(sentence) ? "amended"
        : verb.includes("replaced") || verb === "shall read" ? "replaced" : verb === "added" || verb === "inserted" ? "added" : verb === "deleted" ? "deleted" : "amended";
      // Only the clause numbers outside quoted new wording ("… replaced by the following: "Subject to clause 7.1 …"").
      const outsideQuotes = sentence.replace(/["“][^"”]*["”]/g, "");
      for (const m of outsideQuotes.matchAll(CHANGE_REF)) {
        if (!out.has(m[1])) out.set(m[1], { clause: m[1], action, chunkId: c.id, evidence: sentence.replace(/\s+/g, " ").slice(0, 400) });
      }
    }
  }
  return [...out.values()];
}

// ---------------------------------------------------------------------------
// Model parts
// ---------------------------------------------------------------------------

const HeadOut = z.object({
  documentType: z.string().nullable().describe("The document's name for itself, copied exactly, e.g. 'Cloud Services Agreement'. null if not stated."),
  parties: z.array(z.object({
    name: z.string().describe("Legal name exactly as written, e.g. 'Nimbus Hosting GmbH'"),
    definedAs: z.string().nullable().describe("The defined term it is given, copied exactly without quotes, e.g. 'Supplier'. null if none."),
    address: z.string().nullable().describe("Postal address (street and city) exactly as written. null if none, or if only a state or country of incorporation is given."),
  })).describe("Contracting parties named in the preamble. Empty for a regulation or a policy."),
  amends: z.object({
    agreement: z.string().describe("The agreement this document amends, supplements or is a side letter to, copied exactly, e.g. 'the Cloud Services Agreement between the parties dated 1 March 2026'"),
    date: z.string().nullable().describe("That agreement's date as written, or null"),
  }).nullable().describe("Only if this document amends, supplements or is a side letter to another agreement; otherwise null"),
  subject: z.object({
    summary: z.string().describe("One sentence: what the document is about (what is supplied to whom, or what it regulates)."),
    supportQuote: z.string().describe("The sentence of the document that best shows the subject, copied exactly."),
  }).nullable(),
});

const HEAD_INSTRUCTIONS = `You read the beginning of a legal document and copy facts from it.
Copy names, defined terms, addresses and the quote EXACTLY as they appear (same spelling, case and punctuation); code checks every copied string against the document and drops any it can't find.
Only the summary is in your own words: one plain sentence.`;

async function readHead(head: Chunk[]) {
  const { output, usage } = await generateText({
    model: openai(EXTRACT_MODEL),
    instructions: HEAD_INSTRUCTIONS,
    prompt: head.map((c) => `<section path="${(c.sectionPath ?? "").replace(/"/g, "'")}">\n${c.text}\n</section>`).join("\n\n"),
    output: Output.object({ schema: HeadOut }),
    telemetry: { functionId: "profile-head" },
  });
  return { out: output, inputTokens: usage.inputTokens ?? 0 };
}

const SIDE_QUESTION = "Which side of this agreement is `party` on?";

async function sidesFor(parties: Party[], context: { documentType: string | null; subject: string | null; preamble: string }) {
  if (!parties.length || !rerankerConfigured("jev")) return;
  const questions: Record<string, ChoiceQuestion<typeof PARTY_SIDES>> = {};
  parties.forEach((p, i) => {
    questions[`p${i}`] = choice({ question: SIDE_QUESTION, party: { name: p.name.text, defined_as: p.definedAs?.text ?? null } }, PARTY_SIDES);
  });
  const res = await client().systemOne({
    state: { document_type: context.documentType, subject: context.subject, preamble: context.preamble },
    questions,
    model: RERANK_MODELS.jev,
  });
  parties.forEach((p, i) => {
    const a = res.answers[`p${i}`];
    const pTop = a ? (a.probabilities as Record<string, number>)[a.choice] ?? 0 : 0;
    p.sideP = Math.round(pTop * 100) / 100;
    p.side = a && pTop >= SIDE_MIN_P ? (a.choice as PartySide) : null;
  });
}

export const ACTOR_CHECK = {
  question: "Does the defined term `term` name a kind of organisation or person?",
  criteria: {
    true: "The term names a type of entity, firm, institution, body, authority or person, e.g. a kind of company, a provider, a supervisor or an investor.",
    false: "The term names a thing, event, activity, risk, service, system, process, document or property, e.g. an incident, a network, a function or a test.",
  },
} as const;

/**
 * Defined terms of a regulation:
 *   "(19) 'ICT third-party service provider' means ..." inside an article whose heading says Definitions
 *   "... shall collectively be referred to as 'financial entities'" anywhere in an article: DORA
 *   names its main actor this way in Art. 2(2), not in the definitions article.
 */
export function findDefinitions(chunks: Chunk[]): Omit<RoleDefinition, "p">[] {
  const out: Omit<RoleDefinition, "p">[] = [];
  for (const c of chunks) {
    if (top(c).startsWith("Art.")) {
      for (const m of c.text.matchAll(/(?:referred to as|hereinafter)\s+[‘'"“]([^’'"”]{2,90})[’'"”]/g)) {
        // The paragraph that introduces the term: from the line start before it to the line end after it.
        const s = c.text.lastIndexOf("\n", m.index!) + 1;
        const nl = c.text.indexOf("\n", m.index!);
        const e = nl === -1 ? c.text.length : nl;
        const off = c.charStart ?? 0;
        const para = (c.sectionPath ?? "").split(" > ")[1]?.match(/^\d+/)?.[0];
        const art = top(c).match(/^Art\.\s*\d+\w*/)?.[0] ?? top(c);
        out.push({ term: m[1], ref: para ? `${art}(${para})` : art, definition: { text: c.text.slice(s, e).trim(), charStart: off + s, charEnd: off + e }, chunkId: c.id });
      }
    }
    if (!/definitions/i.test(top(c))) continue;
    const art = top(c).match(/^Art\.\s*\d+\w*/)?.[0] ?? top(c);
    const starts = [...c.text.matchAll(/\((\d+)\)\s*[‘'"“]([^’'"”]{2,90})[’'"”]\s+means\b/g)];
    starts.forEach((m, i) => {
      const s = m.index!;
      const e = i + 1 < starts.length ? starts[i + 1].index! : c.text.length;
      const text = c.text.slice(s, e).trim();
      const off = c.charStart ?? 0;
      out.push({ term: m[2], ref: `${art}(${m[1]})`, definition: { text, charStart: off + s, charEnd: off + s + text.length }, chunkId: c.id });
    });
  }
  return out;
}

async function judgeActors(defs: Omit<RoleDefinition, "p">[]): Promise<RoleDefinition[]> {
  if (!defs.length || !rerankerConfigured("jev")) return [];
  const questions: Record<string, NoulQuestion> = {};
  defs.forEach((d, i) => {
    questions[`d${i}`] = noul({ question: ACTOR_CHECK.question, term: d.term, definition: d.definition.text.slice(0, 1500) }, ACTOR_CHECK.criteria);
  });
  const res = await client().systemOne({ state: { context: "Defined terms from the definitions article of an EU regulation." }, questions, model: RERANK_MODELS.jev });
  return defs.map((d, i) => ({ ...d, p: Math.round((res.answers[`d${i}`]?.noul ?? 0) * 100) / 100 })).filter((d) => d.p >= ROLE_MIN_P);
}

// ---------------------------------------------------------------------------

export async function buildProfile(orgId: string, documentId: string): Promise<{ profile: DocumentProfile; inputTokens: number }> {
  const { doc, chunks } = await withOrg(orgId, async (tx) => {
    const [doc] = await tx.select({ kind: schema.documents.kind, title: schema.documents.title }).from(schema.documents).where(eq(schema.documents.id, documentId));
    const chunks = await tx
      .select({ id: schema.chunks.id, sectionPath: schema.chunks.sectionPath, text: schema.chunks.text, charStart: schema.chunks.charStart })
      .from(schema.chunks)
      .where(and(eq(schema.chunks.documentId, documentId), eq(schema.chunks.chunker, "clause-v1")))
      .orderBy(asc(schema.chunks.ord));
    return { doc, chunks };
  });
  if (!doc) throw new Error(`Document ${documentId} not found`);

  const outline = buildOutline(chunks, doc.kind);
  const structured = outline.filter((o) => o.heading !== "Preamble").length >= 3;

  // The head: preamble and first clauses; for a regulation, also Article 1 (subject matter).
  const head: Chunk[] = [];
  let size = 0;
  for (const c of chunks) {
    if (size >= HEAD_CHARS) break;
    if (doc.kind === "regulation" && /^\(\d+\)/.test(top(c))) continue; // skip recitals
    head.push(c);
    size += c.text.length;
  }
  const { out, inputTokens } = await readHead(head);

  const documentType = findExact(head, out.documentType);
  const support = findQuote(head, out.subject?.supportQuote);
  const subject = out.subject && support ? { summary: out.subject.summary, support } : null;
  const common = { documentType, subject, outline, structured };

  if (doc.kind === "regulation") {
    const roles = await judgeActors(findDefinitions(chunks));
    return { profile: { kind: "regulation", ...common, roles }, inputTokens };
  }

  const parties: Party[] = [];
  for (const p of out.parties) {
    const name = findExact(head, p.name);
    if (!name) continue; // a name we can't find in the document is not a party we can stand behind
    // (the "Manufacturer"): the defined term is Manufacturer; quotes and a leading "the" are not part of it.
    parties.push({ name, definedAs: findExact(head, p.definedAs?.replace(/^["'“”‘’]+|["'“”‘’]+$/g, "").replace(/^the\s+/i, "")), address: findQuote(head, p.address), aliases: aliasesFor(name.text), side: null, sideP: null });
  }
  // M11: an amendment names the agreement it changes; code finds the clauses it changes.
  const agreement = out.amends ? findQuote(head, out.amends.agreement) : null;
  const amends = agreement ? { agreement, date: findExact(head, out.amends!.date), documentId: null, p: null } : null;
  const changes = amends ? amendmentChanges(chunks) : [];
  await sidesFor(parties, { documentType: documentType?.text ?? null, subject: subject?.summary ?? null, preamble: head.map((c) => c.text).join("\n").slice(0, 2500) });
  return { profile: { kind: doc.kind, ...common, parties, missingParts: missingParts(chunks, outline), amends, changes }, inputTokens };
}

export async function saveProfile(orgId: string, documentId: string, profile: DocumentProfile) {
  await withOrg(orgId, (tx) =>
    tx.insert(schema.documentProfiles)
      .values({ documentId, orgId, kind: profile.kind, profile, profilerVersion: PROFILER_VERSION })
      .onConflictDoUpdate({ target: schema.documentProfiles.documentId, set: { kind: profile.kind, profile, profilerVersion: PROFILER_VERSION, createdAt: new Date() } }),
  );
}
