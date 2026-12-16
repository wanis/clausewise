/**
 * 🔴 Requirement-by-requirement comparison: "Do the exit terms in the Nimbus agreement meet
 * DORA's requirements?" One answer model reading a pile of DORA articles and contract
 * clauses hedges ("not shown to meet DORA in full"). So split the question the way a
 * lawyer does: one requirement, its matching clause, one judgment each, the table in code.
 *
 *   1. requirements   the regulation's provisions on the subject (TOPIC_CHECK over its articles,
 *                     recitals left out), split by code into their lettered items ("(e) the right to
 *                     monitor …"), then TOPIC_CHECK again on the items: the best MAX_REQUIREMENTS
 *   2. clauses        per requirement, TOPIC_CHECK over the contract's clauses (and its amendments'):
 *                     the best two that deal with it
 *                     kept only if Jev says the item states what a CONTRACT must contain (CONTRACT_TERM)
 *   3. judgment       one Jev request, two Nouls per requirement: met in full? its core met?
 *   4. outcome        code:  no matching clause            -> not addressed
 *                            in full >= 0.7                -> meets
 *                            core >= 0.7                   -> largely meets (some details missing)
 *                            core < 0.3                    -> does not meet
 *                            otherwise                     -> partly or unclear
 *   5. sources        the requirement, the clauses and the table (written by code) become sources;
 *                     the answer gives the bottom line from the table and cites it
 *
 * It says which requirements it checked. It is not a full compliance review (that is the
 * playbook review, M5), and the answer has to say so.
 */
import { noul, type NoulQuestion } from "@typesafe-ai/sdk";
import { and, asc, eq, inArray } from "drizzle-orm";
import { schema, withOrg } from "@/server/db";
import { noteTrace } from "@/server/privacy/lineage";
import type { ContractProfile } from "@/server/profile/types";
import { client, RERANK_MODELS, rerankerConfigured } from "@/server/retrieval/rerank";
import type { RetrievedChunk } from "@/server/retrieval/retrieve";
import type { Scope } from "@/server/retrieval/search.sql";
import type { CurrentUser } from "@/server/security/scope";
import { amendmentsOf, docsInScope, namedRegulation, topicScores } from "./absence";
import type { Analysis } from "./analyse";

export const REQUIREMENTS_VERSION = "requirements-v2"; // v2: roman sub-points, contract-term filter, core judgment
const MAX_PROVISIONS = 3; // regulation chunks to split into items
const MAX_REQUIREMENTS = 3;
const ITEM_MIN_P = 0.5;
const CLAUSE_MIN_P = 0.5;
const MEETS_P = 0.7;
const FAILS_P = 0.3;

/** Step 1 filter: only items that say what a contract must contain can be compared with a contract. */
export const CONTRACT_TERM = {
  question: "Does `requirement` say what a contract or contractual arrangement must contain or provide?",
  criteria: {
    true: "It lists a term, right or obligation the contract itself has to include, e.g. 'the contractual arrangements shall include … exit strategies'.",
    false: "It is a duty of an authority or of the financial entity itself, a procedure, or a power of a supervisor, not something the contract has to contain.",
  },
} as const;

/** Step 3, second judgment: the core of the requirement, so "everything except the right to take copies" isn't a plain no. */
export const CORE_OF_REQUIREMENT = {
  question: "Do the contract clauses in `clauses` provide the core of the regulation's requirement in `requirement`, even if some details are missing?",
  criteria: {
    true: "The main right or obligation the requirement asks for is there; only secondary details (a sub-right, a format, a cost term) are missing.",
    false: "The main right or obligation is missing or clearly narrower than the requirement asks.",
  },
} as const;

export const MEETS_REQUIREMENT = {
  question: "Do the contract clauses in `clauses` meet the regulation's requirement in `requirement`?",
  criteria: {
    true: "The clauses provide what the requirement asks for, in substance, for this contract.",
    false: "The clauses leave out something the requirement asks for, or give less: a narrower right, a missing obligation, no stated period or cost.",
  },
} as const;

type Chunk = Omit<RetrievedChunk, "vrank" | "vdist" | "krank" | "kscore" | "rrf" | "finalRank" | "rerankScore">;
export type Requirement = { ref: string; text: string; leadIn: string; chunk: Chunk };
export type RequirementResult = Requirement & { clauses: Chunk[]; p: number | null; core: number | null; outcome: "meets" | "largely meets (some details missing)" | "partly or unclear" | "does not meet" | "not addressed" };

/** "Art. 30 Key contractual provisions > 3" + item "e" -> "Art. 30(3)(e)". */
function refOf(sectionPath: string | null, item: string | null): string {
  const parts = (sectionPath ?? "").split(" > ");
  const art = parts[0].match(/^Art\.\s*\d+\w*/)?.[0] ?? parts[0];
  const para = parts.slice(1).map((p) => p.match(/^\(?(\w{1,4})\)?/)?.[1]).filter(Boolean).map((p) => `(${p})`).join("");
  return `${art}${para}${item ? `(${item})` : ""}`;
}

/**
 * Split a provision into its lettered items; the text before the first item is the lead-in
 * ("shall include at least …"). A single-letter marker starts an item only if it is the next
 * letter: in "(e) the right to monitor …: (i) unrestricted rights of access …" the "(i)" is a
 * roman sub-point of (e), not item (i); after "(h)" it is item (i).
 */
export function itemsOf(c: Chunk): Requirement[] {
  const marks = [...c.text.matchAll(/(?:^|\s)\(([a-z])\)\s/g)];
  const starts: { letter: string; index: number }[] = [];
  for (const m of marks) {
    const expected = starts.length ? String.fromCharCode(starts.at(-1)!.letter.charCodeAt(0) + 1) : "a";
    if (m[1] === expected) starts.push({ letter: m[1], index: m.index! });
  }
  if (starts.length < 2) return [{ ref: refOf(c.sectionPath, null), text: c.text.trim(), leadIn: "", chunk: c }];
  const leadIn = c.text.slice(0, starts[0].index).trim();
  return starts.map((st, i) => {
    const end = i + 1 < starts.length ? starts[i + 1].index : c.text.length;
    return { ref: refOf(c.sectionPath, st.letter), text: c.text.slice(st.index, end).trim(), leadIn, chunk: c };
  });
}

/** The table, written by code. "Clause" names come from section paths ("6 Audit and Access Rights > 6.1"). */
export function comparisonText(regTitle: string, contractTitle: string, results: RequirementResult[]): string {
  const name = (c: Chunk) => (c.sectionPath ?? "").split(" > ").at(-1) ?? "(no heading)";
  const lines = results.map((r, i) => {
    const what = r.text.replace(/^\([a-z]\)\s*/, "").slice(0, 160).replace(/\s+/g, " ");
    const clauses = r.clauses.length ? r.clauses.map(name).join(" and ") : "no clause deals with it";
    return `${i + 1}. ${r.ref} (${what}${r.text.length > 160 ? "…" : ""}): ${clauses}: ${r.outcome}${r.p != null ? ` (in full ${r.p.toFixed(2)}, core ${r.core!.toFixed(2)})` : ""}.`;
  });
  return `Requirement-by-requirement comparison of ${contractTitle} against ${regTitle} (matching and judgments by Jev, table by code; only these requirements were checked):\n${lines.join("\n")}`;
}

export async function compareRequirements(user: CurrentUser, question: string, analysis: Analysis, scope: Scope): Promise<{ chunks: RetrievedChunk[]; results: RequirementResult[] } | { skipped: string }> {
  if (!rerankerConfigured("jev")) return { skipped: "no Jev" };
  const docs = await docsInScope(user, scope);
  const reg = namedRegulation(question, docs) ?? (docs.filter((d) => d.kind === "regulation").length === 1 ? docs.find((d) => d.kind === "regulation")! : null);
  if (!reg) return { skipped: "no regulation in scope" };
  const named = [...(analysis.subject?.documentIds ?? []), ...analysis.documentRefs.flatMap((p) => p.documentIds)];
  let contractIds = docs.filter((d) => d.kind !== "regulation" && (!named.length || named.includes(d.id))).map((d) => d.id).slice(0, 2);
  if (!contractIds.length) return { skipped: "no contract in scope" };
  contractIds = [...contractIds, ...(await amendmentsOf(user, contractIds)).map((a) => a.id)];
  const titles = new Map(docs.map((d) => [d.id, d.title]));

  const cols = {
    id: schema.chunks.id, documentId: schema.chunks.documentId, documentTitle: schema.documents.title, sectionPath: schema.chunks.sectionPath,
    contextHeader: schema.chunks.contextHeader, text: schema.chunks.text, pageFrom: schema.chunks.pageFrom, pageTo: schema.chunks.pageTo,
    charStart: schema.chunks.charStart, charEnd: schema.chunks.charEnd, tokenEstimate: schema.chunks.tokenEstimate,
  };
  const load = (ids: string[]) => withOrg(user.orgId, (tx) =>
    tx.select(cols).from(schema.chunks).innerJoin(schema.documents, eq(schema.documents.id, schema.chunks.documentId))
      .where(and(inArray(schema.chunks.documentId, ids), eq(schema.chunks.chunker, "clause-v1"))).orderBy(asc(schema.chunks.ord)),
  );
  const [regChunks, contractChunks] = await Promise.all([load([reg.id]).then((r) => r.filter((c) => (c.sectionPath ?? "").startsWith("Art."))), load(contractIds)]);
  await noteTrace(user.orgId, [reg.id, ...contractIds]);

  // 1. requirements: provisions on the subject, split into items, best items
  const provScores = await topicScores(question, regChunks, titles);
  const provisions = regChunks.map((c, i) => ({ c, s: provScores[i] })).filter((x) => x.s >= 0.3).sort((a, b) => b.s - a.s).slice(0, MAX_PROVISIONS).map((x) => x.c);
  const items = provisions.flatMap(itemsOf);
  if (!items.length) return { skipped: "no provision of the regulation deals with the subject" };
  const itemScores = await topicScores(question, items.map((r) => ({ documentId: reg.id, sectionPath: r.ref, text: `${r.leadIn}\n${r.text}` })), titles);
  const onSubject = items.map((r, i) => ({ r, s: itemScores[i] })).filter((x) => x.s >= ITEM_MIN_P).sort((a, b) => b.s - a.s).slice(0, MAX_REQUIREMENTS * 2).map((x) => x.r);
  if (!onSubject.length) return { skipped: "no requirement item deals with the subject" };
  // Only items that say what a CONTRACT must contain (Art. 11(2)(b), a duty of the bank itself, can't be "met" by a clause).
  const filter: Record<string, NoulQuestion> = {};
  onSubject.forEach((r, i) => { filter[`i${i}`] = noul({ question: CONTRACT_TERM.question, requirement: { ref: r.ref, lead_in: r.leadIn.slice(0, 400), text: r.text } }, CONTRACT_TERM.criteria); });
  const f = await client().systemOne({ state: { regulation: reg.title }, questions: filter, model: RERANK_MODELS.jev });
  const requirements = onSubject.filter((_, i) => (f.answers[`i${i}`]?.noul ?? 0) >= 0.5).slice(0, MAX_REQUIREMENTS);
  if (!requirements.length) return { skipped: "no item on the subject says what a contract must contain" };

  // 2. matching clauses per requirement
  const matched = await Promise.all(requirements.map(async (r) => {
    const s = await topicScores(r.text, contractChunks, titles);
    return contractChunks.map((c, i) => ({ c, s: s[i] })).filter((x) => x.s >= CLAUSE_MIN_P).sort((a, b) => b.s - a.s).slice(0, 2).map((x) => x.c);
  }));

  // 3. one judgment per requirement that has clauses
  const questions: Record<string, NoulQuestion> = {};
  requirements.forEach((r, i) => {
    if (!matched[i].length) return;
    const state = { requirement: { ref: r.ref, lead_in: r.leadIn.slice(0, 400), text: r.text }, clauses: matched[i].map((c) => ({ section: c.sectionPath, text: c.text })) };
    questions[`r${i}`] = noul({ question: MEETS_REQUIREMENT.question, ...state }, MEETS_REQUIREMENT.criteria);
    questions[`c${i}`] = noul({ question: CORE_OF_REQUIREMENT.question, ...state }, CORE_OF_REQUIREMENT.criteria);
  });
  const res = Object.keys(questions).length ? await client().systemOne({ state: { context: `A contract (${titles.get(contractIds[0])}) checked against ${reg.title}.` }, questions, model: RERANK_MODELS.jev }) : { answers: {} as Record<string, { noul?: number }> };

  // 4. outcome in code
  //   full >= 0.7                 -> meets
  //   full <  0.7, core >= 0.7    -> largely meets (some details missing)
  //   core <  0.3                 -> does not meet
  //   otherwise                   -> partly or unclear
  const a = res.answers as Record<string, { noul?: number }>;
  const results: RequirementResult[] = requirements.map((r, i) => {
    if (!matched[i].length) return { ...r, clauses: [], p: null, core: null, outcome: "not addressed" };
    const p = Math.round((a[`r${i}`]?.noul ?? 0) * 100) / 100;
    const core = Math.round((a[`c${i}`]?.noul ?? 0) * 100) / 100;
    const outcome = p >= MEETS_P ? "meets" : core >= MEETS_P ? "largely meets (some details missing)" : core < FAILS_P ? "does not meet" : "partly or unclear";
    return { ...r, clauses: matched[i], p, core, outcome };
  });

  // 5. sources: requirement provisions, matched clauses, the table
  const out: RetrievedChunk[] = [];
  const seen = new Set<string>();
  const add = (c: Chunk, relation: string) => {
    if (seen.has(c.id)) return;
    seen.add(c.id);
    out.push({ ...c, vrank: null, vdist: null, krank: null, kscore: null, rrf: 0, finalRank: 0, rerankScore: null, relation } as RetrievedChunk);
  };
  for (const r of results) {
    add(r.chunk, `comparison: the regulation's provision holding requirement ${r.ref}`);
    r.clauses.forEach((c) => add(c, `comparison: contract clause matched to requirement ${r.ref}`));
  }
  const contractTitle = (docs.find((d) => d.id === contractIds[0])?.profile as ContractProfile | null)?.documentType?.text ?? titles.get(contractIds[0]) ?? "the contract";
  out.push({
    id: `cmp:${REQUIREMENTS_VERSION}`, documentId: "", documentTitle: "Comparison", sectionPath: null, contextHeader: null,
    text: comparisonText(reg.title, titles.get(contractIds[0]) ?? contractTitle, results), pageFrom: null, pageTo: null, charStart: null, charEnd: null, tokenEstimate: null,
    vrank: null, vdist: null, krank: null, kscore: null, rrf: 0, finalRank: 0, rerankScore: null, relation: "comparison: requirement-by-requirement table, written by code",
  } as RetrievedChunk);
  return { chunks: out, results };
}
