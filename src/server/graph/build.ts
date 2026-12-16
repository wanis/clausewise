/**
 * 🟠 D14: build the clause graph of one contract.
 *
 * Contracts carry their own structure: numbered sections, cross-references
 * ("as set out in Section 4.3") and defined terms ("Mandatory Products" means ...).
 * So the edges come from rules first, and a model only judges what rules can't:
 *
 *   1. section index   which chunk STARTS each section number (one chunk can hold 4.1-4.4)
 *   2. references      "Section 4.3(b)", "Sections 8.2 and 8.3", "Clause 7" -> the chunk that starts it
 *   3. exceptions      a reference inside a "notwithstanding / subject to / except as ..." sentence is a
 *                      candidate; Jev confirms there is a limitation between the two, code keeps p >= 0.5.
 *                      Rejected candidates stay plain `references`.
 *   4. definitions     `"Term" means ...` -> the chunk that defines it; chunks using the Term point to it.
 *
 * Not handled (said out loud, not hidden): references to other documents ("Section 2 of the
 * SOW"), to statutes ("Section 101 of the Bankruptcy Code", skipped on purpose), "notwithstanding
 * anything to the contrary" without a section number, and exhibits/schedules by letter.
 */
import { noul, type NoulQuestion } from "@typesafe-ai/sdk";
import { and, asc, eq } from "drizzle-orm";
import { schema, withOrg } from "@/server/db";
import { BASE_REF_TAIL } from "@/server/profile/build";
import type { AmendmentChange, ContractProfile } from "@/server/profile/types";
import { client, RERANK_MODELS, rerankerConfigured } from "@/server/retrieval/rerank";

export const GRAPH_VERSION = "graph-v3"; // v3 (M11): amendment edges; "of the Agreement" never resolves inside an amendment

export type ChunkLite = { id: string; ord: number; sectionPath: string | null; text: string };
export type EdgeDraft = {
  srcChunkId: string;
  dstChunkId: string;
  type: "references" | "excepts" | "defines";
  label: string;
  evidence: string;
  confidence: number;
  method: "rule" | "rule+jev";
};
type Candidate = EdgeDraft & { dstExcerpt: string };

// --- 1. section index ------------------------------------------------------------------

const NUM = String.raw`\d{1,2}(?:\.\d{1,2}){0,3}`;
// A heading: a section number at the start of the text, a line, or a sentence, then a capitalised word.
const HEADING = new RegExp(String.raw`(?:^|\n|[.;:]\s+)(${NUM})\.?\s+(?=["“(]?[A-Z])`, "g");

/**
 * Section number -> the chunks that hold it (first = where it starts) + heading offset.
 * Section paths first: every segment counts ("7 Limitation of Liability > 7.1 … 7.2" gives
 * 7, 7.1 and 7.2), so a top-level section maps to ALL its chunks. Headings found in the
 * text only fill numbers the paths don't cover (PDFs glue headings: "Security).8. Termination").
 */
export function sectionIndex(chunks: ChunkLite[]): Map<string, { chunkIds: string[]; at: number }> {
  const idx = new Map<string, { chunkIds: string[]; at: number }>();
  const add = (n: string, chunkId: string, at = 0) => {
    const e = idx.get(n);
    if (!e) idx.set(n, { chunkIds: [chunkId], at });
    else if (!e.chunkIds.includes(chunkId)) e.chunkIds.push(chunkId);
  };
  for (const c of chunks) {
    for (const seg of c.sectionPath?.split(" > ") ?? []) {
      // "7.1 … 7.2" is a range of sub-sections merged into one chunk.
      for (const n of seg.split(" … ").map((x) => x.match(new RegExp(`^(${NUM})\\b`))?.[1]).filter(Boolean) as string[]) add(n, c.id);
    }
  }
  const fromPaths = new Set(idx.keys());
  for (const c of chunks) {
    for (const m of c.text.matchAll(HEADING)) {
      const n = m[1];
      if (!fromPaths.has(n) && !idx.has(n)) add(n, c.id, m.index + m[0].indexOf(n));
    }
  }
  return idx;
}

const MAX_TARGETS = 3; // a reference to a whole section links to at most its first 3 chunks

/** Exact number, else its parent ("4.3.1" -> "4.3" -> "4"). */
function resolve(idx: ReturnType<typeof sectionIndex>, n: string) {
  for (let k = n; k; k = k.includes(".") ? k.slice(0, k.lastIndexOf(".")) : "") {
    const hit = idx.get(k);
    if (hit) return { chunkIds: hit.chunkIds.slice(0, MAX_TARGETS), at: hit.at, number: k };
  }
  return null;
}

// --- 2 + 3. references and exception candidates -------------------------------------------

const REF = new RegExp(
  String.raw`\b(?:Sections?|Clauses?|Articles?|Paragraphs?)\s+(${NUM}(?:\s?\([a-z0-9]{1,4}\))*(?:\s*(?:,|and|or|through|to|-|–)\s*${NUM}(?:\s?\([a-z0-9]{1,4}\))*)*)`,
  "gi",
);
// "Section 16(b) of the Exchange Act", "Article 30 of Regulation ...": another document or a statute.
const EXTERNAL = /^\s*(?:of|under)\s+(?:the\s+)?(?:[A-Z][\w.]*\s*){1,6}(?:Act|Code|Regulation|Directive|U\.S\.C|Rules?|SOW|Statement of Work|Schedule|Exhibit)/;
// Phrases that make a reference a limitation, and its direction (edge: limiting clause -> limited clause):
//   "Notwithstanding Section 7.1, ..."            this clause overrides 7.1          this -> 7.1
//   "... shall not apply to a breach of clause 9"  this clause carves 9 out of itself  this -> 9
//   "Subject to Section 8.3, ..."                  8.3 limits this clause             8.3 -> this
const OVERRIDES = /\b(notwithstanding|in lieu of|except for|save (?:that|for)|other than|excluding|shall not apply)\b/i;
const LIMITED_BY = /\b(subject to|except as|save as|unless otherwise|provided(?:,)?\s+(?:however|that))\b/i;

/** The sentence around a character offset (for evidence and the exception check). */
function sentenceAt(text: string, at: number): string {
  const before = text.slice(0, at);
  const start = Math.max(before.lastIndexOf(". "), before.lastIndexOf(".\n"), before.lastIndexOf("\n\n")) + 1;
  const endRel = text.slice(at).search(/\.(\s|$)/);
  const end = endRel < 0 ? text.length : at + endRel + 1;
  return text.slice(start, end).replace(/\s+/g, " ").trim().slice(0, 600);
}

export function referenceCandidates(chunks: ChunkLite[], o: { isAmendment?: boolean } = {}): Candidate[] {
  const idx = sectionIndex(chunks);
  const byId = new Map(chunks.map((c) => [c.id, c]));
  const out = new Map<string, Candidate>();
  for (const c of chunks) {
    for (const m of c.text.matchAll(REF)) {
      const tail = c.text.slice(m.index + m[0].length, m.index + m[0].length + 60);
      if (EXTERNAL.test(tail)) continue;
      // M11 (fixes M10 failure 2): in an amendment, "clause 7.2 of the Agreement" is the BASE agreement's
      // clause 7.2, never the amendment's own. Those become amendment edges (below), or nothing.
      if (o.isAmendment && BASE_REF_TAIL.test(tail)) continue;
      const evidence = sentenceAt(c.text, m.index);
      for (const n of m[1].match(new RegExp(NUM, "g")) ?? []) {
        // In an amendment, a number it doesn't have ("Unless Section 2.7 applies" inside replacement
        // wording) is the base agreement's: no fallback to the amendment's own parent section.
        const hit = o.isAmendment ? (idx.has(n) ? resolve(idx, n) : null) : resolve(idx, n);
        if (!hit || hit.chunkIds.includes(c.id)) continue; // unknown, or already in the same chunk
        for (const target of hit.chunkIds) {
          const dst = byId.get(target)!;
          const overrides = OVERRIDES.test(evidence);
          const limitedBy = !overrides && LIMITED_BY.test(evidence);
          // Edge direction for excepts: from the limiting clause to the limited one.
          const [src, dstId] = limitedBy ? [target, c.id] : [c.id, target];
          const type = overrides || limitedBy ? "excepts" : "references";
          const key = `${src}|${dstId}|${type}`;
          if (out.has(key)) continue;
          out.set(key, {
            srcChunkId: src, dstChunkId: dstId, type, label: `Section ${hit.number}`, evidence, confidence: 1, method: "rule",
            dstExcerpt: dst.text.slice(target === hit.chunkIds[0] ? hit.at : 0).slice(0, 1500),
          });
        }
      }
    }
  }
  return [...out.values()];
}

// --- 4. definitions -------------------------------------------------------------------------

const DEFINITION = /[“"]([A-Z][A-Za-z0-9’'\- ]{1,50}?)[”"]\s+(?:shall\s+)?(?:means?|has the meaning|shall have the meaning|refers to)/g;
const TOO_GENERIC = new Set(["Agreement", "Party", "Parties", "Effective Date", "Term", "Affiliate", "Affiliates", "Person"]);
const MAX_DEFINES_PER_CHUNK = 6;

export function definitionEdges(chunks: ChunkLite[]): EdgeDraft[] {
  const defs = new Map<string, { chunkId: string; evidence: string }>();
  for (const c of chunks) {
    for (const m of c.text.matchAll(DEFINITION)) {
      const term = m[1].trim();
      if (!TOO_GENERIC.has(term) && !defs.has(term)) defs.set(term, { chunkId: c.id, evidence: sentenceAt(c.text, m.index + 1) });
    }
  }
  const edges = new Map<string, EdgeDraft>();
  for (const [term, def] of defs) {
    const re = new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`);
    const users = chunks.filter((c) => c.id !== def.chunkId && re.test(c.text));
    // A term used almost everywhere (a party's short name) is noise, not context.
    if (users.length > chunks.length * 0.4) continue;
    for (const u of users) {
      const key = `${u.id}|${def.chunkId}`;
      const e = edges.get(key);
      if (e) e.label = `${e.label}, ${term}`;
      else edges.set(key, { srcChunkId: u.id, dstChunkId: def.chunkId, type: "defines", label: term, evidence: def.evidence, confidence: 1, method: "rule" });
    }
  }
  // Keep the edge list readable per chunk: at most N definition edges each.
  const perSrc = new Map<string, number>();
  return [...edges.values()].filter((e) => {
    const n = (perSrc.get(e.srcChunkId) ?? 0) + 1;
    perSrc.set(e.srcChunkId, n);
    return n <= MAX_DEFINES_PER_CHUNK;
  });
}

// --- Jev: confirm exception candidates ------------------------------------------------------

export const EXCEPTION_CHECK = {
  question: "Does one of these provisions limit, override or carve an exception out of the other: `referring_sentence` or `referenced_section`?",
  criteria: {
    true: "One provision restricts the other: the sentence overrides the section ('notwithstanding'), carves something out of it, or makes its own rule subject to it ('subject to', 'except as provided in').",
    false: "The sentence only points to the section for a definition, a procedure, a list or a related topic, and neither provision restricts the other.",
  },
} as const;
const MIN_EXCEPTION = 0.5;

async function confirmExceptions(cands: Candidate[], byId: Map<string, ChunkLite>): Promise<Candidate[]> {
  const ex = cands.filter((c) => c.type === "excepts");
  if (!ex.length || !rerankerConfigured("jev")) return cands; // no Jev: keep the rule verdict
  const questions: Record<string, NoulQuestion> = {};
  ex.forEach((c, i) => {
    // The sentence is in whichever chunk holds the reference; the excerpt is the other side.
    questions[`e${i}`] = noul({ question: EXCEPTION_CHECK.question, referring_sentence: c.evidence, referenced_section: c.dstExcerpt || byId.get(c.dstChunkId)!.text.slice(0, 1500) }, EXCEPTION_CHECK.criteria);
  });
  const res = await client().systemOne({ state: { context: "Two provisions of one commercial contract: a sentence that refers to a section, and that section." }, questions, model: RERANK_MODELS.jev });
  ex.forEach((c, i) => {
    const p = res.answers[`e${i}`]?.noul ?? 0;
    c.method = "rule+jev";
    c.confidence = p;
    if (p < MIN_EXCEPTION) {
      // Not a limitation after all: keep it as a plain reference, in the direction of the text.
      c.type = "references";
      c.confidence = 1;
    }
  });
  return cands;
}

// --- 5. amendment edges (M11) ----------------------------------------------------------------

/**
 * Amendment clause -> the base agreement's clause it changes, as an `excepts` edge (the amendment
 * overrides it), labelled "amended by …". Retrieval then follows it like any exception: a seed on the
 * base's clause 5.3 brings in "In clause 5.3 … four hours replaced by two hours". An added clause
 * ("7.4 is added") links to its parent section in the base.
 */
export function amendmentEdges(changes: AmendmentChange[], baseChunks: ChunkLite[], amendmentTitle: string): EdgeDraft[] {
  const idx = sectionIndex(baseChunks);
  const out = new Map<string, EdgeDraft>();
  for (const ch of changes) {
    const hit = resolve(idx, ch.clause);
    if (!hit) continue;
    for (const dst of hit.chunkIds) {
      const key = `${ch.chunkId}|${dst}`;
      if (!out.has(key)) out.set(key, { srcChunkId: ch.chunkId, dstChunkId: dst, type: "excepts", label: `amended by ${amendmentTitle} (clause ${ch.clause} ${ch.action})`, evidence: ch.evidence, confidence: 1, method: "rule" });
    }
  }
  return [...out.values()];
}

// --- build ------------------------------------------------------------------------------------

export async function buildGraph(orgId: string, documentId: string) {
  const { chunks, clauseEdges } = schema;
  const rows = await withOrg(orgId, (tx) =>
    tx.select({ id: chunks.id, ord: chunks.ord, sectionPath: chunks.sectionPath, text: chunks.text }).from(chunks)
      .where(and(eq(chunks.documentId, documentId), eq(chunks.chunker, "clause-v1"))).orderBy(asc(chunks.ord)),
  );
  const byId = new Map(rows.map((r) => [r.id, r]));
  const [doc] = await withOrg(orgId, (tx) =>
    tx.select({ title: schema.documents.title, profile: schema.documentProfiles.profile }).from(schema.documents)
      .leftJoin(schema.documentProfiles, eq(schema.documentProfiles.documentId, schema.documents.id)).where(eq(schema.documents.id, documentId)),
  );
  const profile = doc?.profile as ContractProfile | null;
  const isAmendment = Boolean(profile?.amends);
  const refs = await confirmExceptions(referenceCandidates(rows, { isAmendment }), byId);
  // M11: amendment -> base agreement edges, when the base is linked (same matter, Jev-matched).
  const baseId = profile?.amends?.documentId;
  const baseRows = baseId ? await withOrg(orgId, (tx) =>
    tx.select({ id: chunks.id, ord: chunks.ord, sectionPath: chunks.sectionPath, text: chunks.text }).from(chunks)
      .where(and(eq(chunks.documentId, baseId), eq(chunks.chunker, "clause-v1"))).orderBy(asc(chunks.ord)),
  ) : [];
  const amended = baseRows.length ? amendmentEdges(profile?.changes ?? [], baseRows, doc!.title) : [];
  // A pair can be both "excepts" and a leftover "references": keep one edge per (src, dst, type).
  const toDraft = (c: Candidate): EdgeDraft => ({ srcChunkId: c.srcChunkId, dstChunkId: c.dstChunkId, type: c.type, label: c.label, evidence: c.evidence, confidence: c.confidence, method: c.method });
  const drafts: EdgeDraft[] = [...refs.map(toDraft), ...definitionEdges(rows), ...amended];
  const unique = [...new Map(drafts.map((e) => [`${e.srcChunkId}|${e.dstChunkId}|${e.type}`, e])).values()];

  await withOrg(orgId, async (tx) => {
    await tx.delete(clauseEdges).where(eq(clauseEdges.documentId, documentId));
    if (unique.length) {
      await tx.insert(clauseEdges).values(unique.map((e) => ({ ...e, orgId, documentId, extractorVersion: GRAPH_VERSION })));
    }
  });
  const count = (t: EdgeDraft["type"]) => unique.filter((e) => e.type === t).length;
  return { chunks: rows.length, references: count("references"), excepts: count("excepts"), defines: count("defines"), jevChecked: refs.filter((r) => r.method === "rule+jev").length, amendment: amended.length };
}
