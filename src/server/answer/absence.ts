/**
 * 🔴 M11 step 4: "the contract doesn't address it" is an answer. Proving it takes a sweep.
 *
 * Top-k search can't prove absence: it only says the 8 best matches are weak.
 * So when the gate would abstain, and the question is a lookup or a party's
 * obligation, Jev scores EVERY clause of the contract(s) the question is about
 * (contracts here have 3–39 clauses, so this is one cheap request):
 *
 *   some clause >= 0.3   it deals with the subject: the model reads those clauses (needsReview)
 *                        and answers, or says not found
 *   all clauses < 0.3    verified_absent: "No clause in X addresses Y (checked all N parts …)"
 *
 * The sweep asks its OWN question (TOPIC_CHECK), not the re-ranker's. The re-ranker asks
 * "does this clause answer the question?" and says no to a clause that only points
 * elsewhere ("Per Copy Fees as governed by Exhibit A"). That's right for ranking and
 * wrong for an absence proof: the clause does address the fees. v1 used the re-ranker's
 * question and claimed absence for exactly that clause (context eval, 2 of 2 runs).
 *
 * Which contracts (truth table, in code):
 *   question type not lookup / obligation_of_party   -> no sweep ("is Nimbus a TLPT tester?"
 *                                                       isn't answered by a missing clause)
 *   a subject party                                  -> the contracts that party is in
 *   no subject, scope is one contract                -> that contract
 *   no subject, scope has contracts only             -> all of them
 *   no subject, scope has a regulation               -> no sweep ("what does DORA say about X?"
 *                                                       must not become "no clause in the contract")
 *   the question names a regulation in scope         -> no sweep ("Does DORA require Nimbus to carry
 *                                                       insurance?" asks about DORA, not the contract)
 *   more than MAX_SWEEP_CHUNKS clauses               -> no sweep (can't prove it cheaply)
 *
 * The wording is literal: which document, what was checked, what couldn't be
 * (parts it refers to but doesn't contain). The legal conclusion is left to the
 * reader. "addresses", not "mentions": Jev judged whether a clause answers the
 * question, and a clause can mention insurance in passing without dealing with it.
 */
import { openai } from "@ai-sdk/openai";
import { generateText, Output } from "ai";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { schema, withOrg } from "@/server/db";
import { noteTrace } from "@/server/privacy/lineage";
import type { ContractProfile, DocumentProfile } from "@/server/profile/types";
import { noul, type NoulQuestion } from "@typesafe-ai/sdk";
import { client, RERANK_MODELS, rerankerConfigured } from "@/server/retrieval/rerank";
import type { RetrievedChunk } from "@/server/retrieval/retrieve";
import type { Scope } from "@/server/retrieval/search.sql";
import type { CurrentUser } from "@/server/security/scope";
import type { Analysis } from "./analyse";
import { ABSENCE_BELOW } from "./policy";
import { MODELS } from "./prompt";

export const ABSENCE_VERSION = "absence-v5"; // v5: amendments of swept contracts are swept too
const MAX_SWEEP_CHUNKS = 120;
const BATCH = 40; // clauses per Jev request; batches run in parallel
const SWEEP_TYPES = new Set(["lookup", "obligation_of_party"]);

export type SweptDocument = {
  documentId: string;
  title: string;
  checked: number; // clauses Jev scored (= all clause chunks of the document)
  maxRelevance: number;
  parts: string; // "clauses 1–11, Schedules 1–2", or "all 4 parts" when the outline isn't reliable
  missing: { label: string; referencedIn: string }[];
};
export type Absence = { topic: string | null; documents: SweptDocument[]; chunkIds: string[] };
export type SweepResult = { kind: "found"; chunks: RetrievedChunk[] } | { kind: "absent"; absence: Absence } | { kind: "skipped"; reason: string };

/** The sweep's question: does the clause deal with the subject at all? (Not: does it answer it.) */
export const TOPIC_CHECK = {
  question: "Does this clause deal with the subject that `lawyer_question` asks about, even only partly or by pointing to another part of the agreement for the details?",
  criteria: {
    true: "The clause sets, limits, excludes or refers to a term on that subject, e.g. 'the prices are set out in Schedule 4' for a question about the price, or a cap on damages for a question about liability.",
    false: "The clause is about a different subject and shares at most a general word with the question.",
  },
} as const;

/** TOPIC_CHECK for every chunk, in parallel batches of BATCH. Also used to sweep a regulation (role-sources.ts). */
export async function topicScores(query: string, chunks: { documentId: string; sectionPath: string | null; text: string }[], titleOf: Map<string, string>): Promise<number[]> {
  const scores: number[] = new Array(chunks.length).fill(0);
  await Promise.all(
    Array.from({ length: Math.ceil(chunks.length / BATCH) }, async (_, b) => {
      const batch = chunks.slice(b * BATCH, (b + 1) * BATCH);
      const questions: Record<string, NoulQuestion> = {};
      batch.forEach((c, i) => {
        questions[`clause_${i}`] = noul({ question: TOPIC_CHECK.question, clause: { document: titleOf.get(c.documentId) ?? "", section: c.sectionPath ?? "(no section heading)", text: c.text } }, TOPIC_CHECK.criteria);
      });
      const res = await client().systemOne({ state: { lawyer_question: query }, questions, model: RERANK_MODELS.jev });
      batch.forEach((_, i) => { scores[b * BATCH + i] = res.answers[`clause_${i}`]?.noul ?? 0; });
    }),
  );
  return scores;
}

export type Doc = { id: string; title: string; kind: string; profile: DocumentProfile | null };

/** How a question can name a regulation: "DORA" (title before the dash), "2022/2554" (its number). */
function regulationNames(d: Doc): string[] {
  const names = [d.title.split(/\s+[–-]\s+/)[0].trim(), ...(d.title.match(/\d{4}\/\d+/g) ?? []), ...(d.profile?.documentType?.text.match(/\d{4}\/\d+/g) ?? [])];
  return [...new Set(names.filter((n) => n.length >= 3))];
}

/** Documents in scope the user may see, with their profiles (same wall as search). */
export async function docsInScope(user: CurrentUser, scope: Scope): Promise<Doc[]> {
  return withOrg(user.orgId, async (tx) => {
    const { documents, documentProfiles, matterMembers } = schema;
    const permitted = tx.select({ m: matterMembers.matterId }).from(matterMembers).where(eq(matterMembers.userId, user.id));
    const rows = await tx
      .select({ id: documents.id, title: documents.title, kind: documents.kind, profile: documentProfiles.profile })
      .from(documents)
      .leftJoin(documentProfiles, eq(documentProfiles.documentId, documents.id))
      .where(and(
        inArray(documents.matterId, permitted),
        scope.kind === "document" ? eq(documents.id, scope.documentId) : scope.kind === "matter" ? eq(documents.matterId, scope.matterId) : undefined,
      ));
    return rows.map((r) => ({ ...r, profile: (r.profile as DocumentProfile | null) ?? null }));
  });
}

/** The truth table above. Returns the contracts to sweep, or why not. */
/** Amendments (profile.amends.documentId) of the given contracts that the user may see. */
export async function amendmentsOf(user: CurrentUser, ids: string[]): Promise<Doc[]> {
  if (!ids.length) return [];
  return withOrg(user.orgId, async (tx) => {
    const { documents, documentProfiles, matterMembers } = schema;
    const permitted = tx.select({ m: matterMembers.matterId }).from(matterMembers).where(eq(matterMembers.userId, user.id));
    const rows = await tx.select({ id: documents.id, title: documents.title, kind: documents.kind, profile: documentProfiles.profile })
      .from(documents).innerJoin(documentProfiles, eq(documentProfiles.documentId, documents.id))
      .where(and(inArray(sql`${documentProfiles.profile}->'amends'->>'documentId'`, ids), inArray(documents.matterId, permitted)));
    return rows.map((r) => ({ ...r, profile: r.profile as DocumentProfile }));
  });
}

/** The regulation in scope the question names ("DORA", "2022/2554"), if any. */
export function namedRegulation(question: string, docs: Doc[]): Doc | null {
  for (const d of docs.filter((x) => x.kind === "regulation")) {
    const hit = regulationNames(d).some((n) => new RegExp(`(^|[^\\p{L}\\p{N}])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\p{L}\\p{N}])`, "iu").test(question));
    if (hit) return d;
  }
  return null;
}

export function sweepTargets(analysis: Pick<Analysis, "type" | "subject">, docs: Doc[], question: string): { ids: string[] } | { skip: string } {
  if (!analysis.type || !SWEEP_TYPES.has(analysis.type)) return { skip: `question type ${analysis.type ?? "unknown"}` };
  const named = namedRegulation(question, docs);
  if (named) return { skip: `the question names the regulation "${named.title}"` };
  const contracts = docs.filter((d) => d.kind !== "regulation");
  if (analysis.subject) {
    const ids = contracts.filter((d) => analysis.subject!.documentIds.includes(d.id)).map((d) => d.id);
    return ids.length ? { ids } : { skip: "subject's contracts not in scope" };
  }
  if (!contracts.length) return { skip: "no contract in scope" };
  if (docs.some((d) => d.kind === "regulation")) return { skip: "no subject, and the scope holds a regulation" };
  return { ids: contracts.map((d) => d.id) };
}

/** "clauses 1–11, Schedules 1–2" from the outline; "all N parts" when the parser found little structure. */
export function describeParts(profile: DocumentProfile | null, checked: number): string {
  if (!profile?.structured) return `all ${checked} parts`;
  const nums = profile.outline.map((o) => o.number ?? "").filter((n) => /^\d+$/.test(n)).map(Number);
  const named = profile.outline.map((o) => o.number ?? "").filter((n) => /^(Schedule|Annex|Exhibit|Appendix|Attachment)\s/i.test(n));
  const out: string[] = [];
  if (nums.length) out.push(nums.length > 1 ? `clauses ${Math.min(...nums)}–${Math.max(...nums)}` : `clause ${nums[0]}`);
  if (named.length) {
    const kind = named[0].split(/\s+/)[0];
    const ids = named.map((n) => n.split(/\s+/)[1]);
    const allNumeric = ids.every((i) => /^\d+$/.test(i));
    out.push(named.length > 1 ? `${kind}s ${allNumeric ? `${ids[0]}–${ids.at(-1)}` : ids.join(", ")}` : named[0]);
  }
  return out.length ? `all ${checked} parts: ${out.join(", ")}` : `all ${checked} parts`;
}

export async function sweepForAbsence(user: CurrentUser, query: string, analysis: Analysis, scope: Scope): Promise<SweepResult> {
  const docs = await docsInScope(user, scope);
  const targets = sweepTargets(analysis, docs, query);
  if ("skip" in targets) return { kind: "skipped", reason: targets.skip };
  // M11: an amendment can add the clause ("7.4 … insurance is added"): sweep the amendments of the
  // swept contracts too, even when the question's scope is just the base document.
  for (const a of await amendmentsOf(user, targets.ids)) {
    if (!targets.ids.includes(a.id)) { targets.ids.push(a.id); if (!docs.some((d) => d.id === a.id)) docs.push(a); }
  }

  const chunks = await withOrg(user.orgId, (tx) =>
    tx.select({
      id: schema.chunks.id, documentId: schema.chunks.documentId, sectionPath: schema.chunks.sectionPath, contextHeader: schema.chunks.contextHeader,
      text: schema.chunks.text, pageFrom: schema.chunks.pageFrom, pageTo: schema.chunks.pageTo, charStart: schema.chunks.charStart, charEnd: schema.chunks.charEnd,
      tokenEstimate: schema.chunks.tokenEstimate,
    })
      .from(schema.chunks)
      .where(and(inArray(schema.chunks.documentId, targets.ids), eq(schema.chunks.chunker, "clause-v1")))
      .orderBy(asc(schema.chunks.documentId), asc(schema.chunks.ord)),
  );
  if (!chunks.length) return { kind: "skipped", reason: "no clauses" };
  if (chunks.length > MAX_SWEEP_CHUNKS) return { kind: "skipped", reason: `${chunks.length} clauses > ${MAX_SWEEP_CHUNKS}` };
  await noteTrace(user.orgId, targets.ids); // clause text goes to Jev: lineage for erasure

  if (!rerankerConfigured("jev")) return { kind: "skipped", reason: "no Jev" };
  const titleOf = new Map(docs.map((d) => [d.id, d.title]));
  const scores = await topicScores(query, chunks, titleOf);

  const ranked = chunks.map((c, i) => ({ c, s: scores[i] })).sort((a, b) => b.s - a.s);
  const hits = ranked.filter((x) => x.s >= ABSENCE_BELOW).slice(0, 8);
  if (hits.length) {
    return {
      kind: "found",
      chunks: hits.map(({ c, s }, i) => ({
        ...c, documentTitle: titleOf.get(c.documentId) ?? "", vrank: null, vdist: null, krank: null, kscore: null, rrf: 0, finalRank: i + 1, rerankScore: s,
      })) as RetrievedChunk[],
    };
  }

  const documents: SweptDocument[] = targets.ids.map((id) => {
    const mine = chunks.map((c, i) => ({ c, s: scores[i] })).filter((x) => x.c.documentId === id);
    const profile = docs.find((d) => d.id === id)?.profile ?? null;
    const title = titleOf.get(id) ?? "";
    // CUAD titles are file slugs ("agapeatpcorp-2019…"): the document's own name reads better.
    const name = /\s/.test(title) || !profile?.documentType ? title : profile.documentType.text;
    return {
      documentId: id,
      title: name,
      checked: mine.length,
      maxRelevance: Math.round(Math.max(0, ...mine.map((x) => x.s)) * 100) / 100,
      parts: describeParts(profile, mine.length),
      missing: profile && profile.kind !== "regulation" ? (profile as ContractProfile).missingParts.map(({ label, referencedIn }) => ({ label, referencedIn })) : [],
    };
  });
  return { kind: "absent", absence: { topic: null, documents, chunkIds: chunks.map((c) => c.id) } };
}

// ---------------------------------------------------------------------------
// The answer text: code writes it. The model only SELECTS the topic from the question.
// ---------------------------------------------------------------------------

const TopicOut = z.object({ topic: z.string().describe("A noun phrase that completes: 'No clause addresses ___'") });

/** Words a noun phrase may add ("whether X is allowed") without bringing in a new subject. */
const GLUE = new Set(["whether", "what", "which", "when", "where", "there", "their", "being", "having", "that", "this", "with", "from", "into", "under"]);
/** Content words (4+ letters) by their first 4 letters: "lasts" ~ "last", "hiring" ~ "hire". */
const stems = (s: string) => (s.toLowerCase().match(/\p{L}{4,}/gu) ?? []).filter((w) => !GLUE.has(w)).map((w) => w.slice(0, 4));

/**
 * "What insurance does Nimbus have to carry?" -> "insurance";
 * "How long does the warranty last?" -> "how long the warranty lasts" (NOT "the warranty":
 * a contract can have warranties and no duration, and then "no clause addresses the warranty" is false).
 * Every content word must come from the question, so the model can't bring in a new subject.
 */
export async function topicOf(question: string): Promise<string | null> {
  const { output } = await generateText({
    model: openai(MODELS.answer),
    instructions: `Turn the question into a short noun phrase that completes the sentence "No clause addresses ___".
Keep exactly what is asked about the thing (its duration, amount, whether it is allowed), use only words from the question, and leave out the party names.
Examples: "What insurance does X have to carry?" -> "insurance"; "How long does the warranty last?" -> "how long the warranty lasts"; "What happens if a party is acquired?" -> "what happens if a party is acquired".`,
    prompt: question,
    output: Output.object({ schema: TopicOut }),
    telemetry: { functionId: "absence-topic" },
  });
  const t = output.topic.trim().replace(/[?.!]+$/, "");
  const q = new Set(stems(question));
  return t && stems(t).every((w) => q.has(w)) ? t : null;
}

/** Article for "the" in front of a title that doesn't start with one. */
const the = (title: string) => (/^the\s/i.test(title) ? title : `the ${title}`);
/** "clause 5.2" from a section path like "5 Data Location and Security > 5.2 … 5.3". */
const where = (path: string) => {
  const last = path.split(" > ").at(-1) ?? path;
  const n = last.match(/^\d+(?:\.\d+)*/)?.[0];
  return n ? `clause ${n}` : last;
};

export function absenceText(a: Absence): string {
  const what = a.topic ?? "this question";
  return a.documents
    .map((d) => {
      let s = `No clause in ${the(d.title)} addresses ${what} (checked ${d.parts}).`;
      if (d.missing.length) {
        const labels = d.missing.map((m) => `${m.label} (in ${where(m.referencedIn)})`);
        const one = d.missing.length === 1;
        s += ` The document refers to ${labels.join(" and ")}, which ${one ? "is" : "are"} not part of it, so ${one ? "it" : "they"} could not be checked.`;
      }
      return s;
    })
    .join("\n\n");
}
