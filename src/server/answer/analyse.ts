/**
 * 🟠 M11 step 3: question analysis, before retrieval.
 *
 * Two things the pipeline didn't know about a question:
 *   1. WHO it is about. "What insurance does Nimbus have to carry?": the contract
 *      never says "Nimbus" after the preamble, it says "the Supplier". Search with
 *      the defined term next to the name and the right clauses can rank.
 *   2. WHAT KIND of question it is. Step 4 picks an answer strategy from this
 *      (an obligation question with no matching clause gets an absence sweep, not
 *      "couldn't find this").
 *
 * Truth table for the subject (decided in code):
 *   one party named literally (name, alias or defined term)  -> that party ("name")
 *   several named literally                                  -> Jev picks among them ("jev")
 *   none named, Jev: refers to a party >= 0.7, choice >= 0.6 -> Jev's party ("jev")
 *   otherwise                                                -> no subject
 * The question type is Jev's top choice (a Choice always picks; step 4 reads its p).
 *
 * Parties come from the profiles of documents the user may see, in the question's
 * scope: the same wall as search. A walled matter's party never reaches the
 * question, the query rewrite or the Jev request.
 */
import { choice, noul, type ChoiceQuestion, type NoulQuestion } from "@typesafe-ai/sdk";
import { and, eq, inArray, sql } from "drizzle-orm";
import { schema, withOrg } from "@/server/db";
import { noteTrace } from "@/server/privacy/lineage";
import { client, RERANK_MODELS, rerankerConfigured } from "@/server/retrieval/rerank";
import type { Scope } from "@/server/retrieval/search.sql";
import type { CurrentUser } from "@/server/security/scope";
import type { ContractProfile } from "@/server/profile/types";

/** Part of the answer-cache key: bump when the analysis or the rewrite changes. */
export const ANALYSIS_VERSION = "analysis-v5"; // v4: needs_calculation; v5: asks_compliance
const MAX_PARTIES = 20;
const REFERS_MIN_P = 0.7;
const SUBJECT_MIN_P = 0.6;
const CALC_MIN_P = 0.5;
const COMPLIANCE_MIN_P = 0.5;

export const QUESTION_TYPES = {
  lookup: "Asks what the documents say on a topic: a term, date, amount, period, definition, procedure or right.",
  obligation_of_party: "Asks what one particular party must do, must not do, or must have (pay, insure, notify, keep, provide, allow).",
  applicability: "Asks whether a law, rule, definition or role applies to a party or situation (is X a Y, does rule Z cover X).",
  calculation: "Asks for a number that has to be worked out from figures in the documents (a total, a maximum amount, a date).",
  comparison: "Asks how two documents, parties or provisions differ from or relate to each other.",
} as const;
export type QuestionType = keyof typeof QUESTION_TYPES;

export type PartyRef = { key: string; name: string; definedAs: string[]; aliases: string[]; documentIds: string[] };

export type Analysis = {
  type: QuestionType | null;
  typeP: number | null;
  subject: PartyRef | null;
  subjectMethod: "name" | "jev" | null;
  subjectP: number | null;
  mentioned: PartyRef[]; // named literally in the question
  documentRefs: PartyRef[]; // named as part of a contract's name ("the Nimbus agreement"): the contract, not the party
  needsCalculation?: boolean; // type "calculation", or Jev: the answer has to be computed (p >= 0.5)
  calculationP?: number | null;
  asksCompliance?: boolean; // Jev: does the contract meet a regulation's requirements? (requirements.ts)
  complianceP?: number | null;
  retrievalQuery: string; // the question with each party name followed by its defined term
};

/** Parties of the documents in scope that the user may see, merged by legal name (one party, several documents). */
export async function partiesInScope(user: CurrentUser, scope: Scope): Promise<PartyRef[]> {
  const rows = await withOrg(user.orgId, (tx) => {
    const { documents, documentProfiles, matterMembers } = schema;
    const permitted = tx.select({ m: matterMembers.matterId }).from(matterMembers).where(eq(matterMembers.userId, user.id));
    return tx
      .select({ documentId: documents.id, profile: documentProfiles.profile })
      .from(documentProfiles)
      .innerJoin(documents, eq(documents.id, documentProfiles.documentId))
      .where(and(
        inArray(documents.matterId, permitted),
        scope.kind === "document" ? eq(documents.id, scope.documentId) : scope.kind === "matter" ? eq(documents.matterId, scope.matterId) : sql`true`,
        sql`${documentProfiles.kind} <> 'regulation'`,
      ));
  });
  const byName = new Map<string, PartyRef>();
  for (const r of rows) {
    for (const p of (r.profile as ContractProfile).parties ?? []) {
      if (!/\p{L}/u.test(p.name.text)) continue; // a redacted name can't be asked about
      const k = p.name.text.toLowerCase();
      const ref = byName.get(k) ?? { key: slug(p.name.text), name: p.name.text, definedAs: [], aliases: [], documentIds: [] };
      if (p.definedAs && !ref.definedAs.includes(p.definedAs.text)) ref.definedAs.push(p.definedAs.text);
      for (const a of p.aliases) if (!ref.aliases.includes(a)) ref.aliases.push(a);
      if (!ref.documentIds.includes(r.documentId)) ref.documentIds.push(r.documentId);
      byName.set(k, ref);
    }
  }
  return [...byName.values()].slice(0, MAX_PARTIES);
}

/** Jev option names are sent to the model, so they describe the party: "nimbus_hosting_gmbh", not "p1". */
const slug = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "_").replace(/^_|_$/g, "").slice(0, 60);
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Longest names first, whole words. Names and aliases in any case; defined terms only with
 * a capital ("the Supplier", not "a supplier") and not as part of a longer defined term
 * ("Customer Data" is data, not the customer).
 */
function mentionsOf(question: string, parties: PartyRef[], docRefs: PartyRef[] = []): { party: PartyRef; text: string; index: number }[] {
  const found: { party: PartyRef; text: string; index: number }[] = [];
  const taken: [number, number][] = [];
  const names = parties.flatMap((p) => [
    ...[p.name, ...p.aliases].map((n) => ({ p, n, re: new RegExp(`\\b${escape(n)}\\b`, "gi") })),
    ...p.definedAs.map((n) => ({ p, n, re: new RegExp(`\\b${escape(n)}\\b(?!\\s+\\p{Lu})`, "gu") })),
  ]).sort((a, b) => b.n.length - a.n.length);
  for (const { p, re } of names) {
    for (const m of question.matchAll(re)) {
      const span: [number, number] = [m.index!, m.index! + m[0].length];
      // "the Nimbus agreement" names a document, not the party: no subject, no rewrite.
      if (/^['’]?s?\s+(?:agreement|contract|deal|NDA|side letter)\b/i.test(question.slice(span[1]))) { taken.push(span); if (!docRefs.includes(p)) docRefs.push(p); continue; }
      if (taken.some(([s, e]) => span[0] < e && s < span[1])) continue; // "Spree Capital Bank" already covers "Spree"
      taken.push(span);
      found.push({ party: p, text: m[0], index: m.index! });
    }
  }
  return found.sort((a, b) => a.index - b.index);
}

/**
 * "What insurance does Nimbus carry?" -> "What insurance does Nimbus (the Supplier) carry?"
 * The name stays and the defined term is added. Replacing the name was worse: "Supplier"
 * occurs in nearly every clause, so it outweighed the rest of a multi-part question
 * ("… and where is our data stored?" lost clause 5.1 from the top 8). Measured in the M11 notes.
 */
export function rewriteForRetrieval(question: string, parties: PartyRef[]): { query: string; mentioned: PartyRef[]; documentRefs: PartyRef[] } {
  const documentRefs: PartyRef[] = [];
  const ms = mentionsOf(question, parties, documentRefs);
  let query = question;
  for (const m of [...ms].reverse()) {
    if (!m.party.definedAs.length || m.party.definedAs.includes(m.text)) continue; // already the defined term
    const term = m.party.definedAs.map((d) => `the ${d}`).join(" or ");
    const end = m.index + m.text.length;
    query = `${query.slice(0, end)} (${term})${query.slice(end)}`;
  }
  const mentioned = [...new Map(ms.map((m) => [m.party.key, m.party])).values()];
  return { query, mentioned, documentRefs };
}

const describe = (p: PartyRef) => `${p.name}${p.definedAs.length ? `, called ${p.definedAs.map((d) => `"the ${d}"`).join(" or ")}` : ""}${p.aliases.length ? ` (short: ${p.aliases.join(", ")})` : ""}`;

export async function analyseQuestion(user: CurrentUser, question: string, scope: Scope): Promise<Analysis> {
  const parties = await partiesInScope(user, scope);
  const { query, mentioned, documentRefs } = rewriteForRetrieval(question, parties);
  const base: Analysis = { type: null, typeP: null, subject: mentioned.length === 1 ? mentioned[0] : null, subjectMethod: mentioned.length === 1 ? "name" : null, subjectP: null, mentioned, documentRefs, retrievalQuery: query };
  if (!rerankerConfigured("jev")) return base;
  // Party names go to Jev (and its trace): note the documents they came from, for erasure.
  await noteTrace(user.orgId, [...new Set(parties.flatMap((p) => p.documentIds))]);

  const candidates = mentioned.length > 1 ? mentioned : parties;
  const options = Object.fromEntries(candidates.map((p) => [p.key, describe(p)]));
  const questions: Record<string, ChoiceQuestion<Record<string, string>> | ChoiceQuestion<typeof QUESTION_TYPES> | NoulQuestion> = {
    type: choice({ question: "What kind of question is `question`?" }, QUESTION_TYPES),
  };
  const askSubject = !base.subject && candidates.length > 0;
  if (askSubject) {
    questions.subject = choice({ question: "Whose duty, right or status does `question` ask about?" }, options);
    questions.refers = noul(
      { question: "Does `question` ask about the duties, rights or status of one particular party of the agreement, named or described by its role (e.g. 'the customer', 'the bank', 'the cloud provider')?" },
      {
        true: "The question is about one party specifically, e.g. what the supplier must do, whether the bank may terminate, or whether the provider is critical.",
        false: "The question is about the agreement in general, about both parties alike, or asks which party does something, e.g. 'What law governs?', 'Can either party terminate?', 'Who supplies the products?'",
      },
    );
  }
  // Asked separately from the type: "How much does Spree pay per year?" is a lookup AND needs 18,500 x 12.
  questions.needs_calculation = noul(
    { question: "Does answering `question` need arithmetic or a date to be worked out from figures in the documents?" },
    {
      true: "The answer is a number or date that has to be computed: a total over a period, a sum of fees, the greater of two amounts, a deadline counted back from a date.",
      false: "The answer is stated in the documents as it is: a term, an amount, a period or a date that only needs to be read.",
    },
  );
  questions.asks_compliance = noul(
    { question: "Does `question` ask whether a contract meets, matches or complies with the requirements of a law or regulation?" },
    {
      true: "It asks whether the contract's terms satisfy what a regulation requires, e.g. whether the exit terms meet DORA, or whether the agreement gives supervisors the access the law requires.",
      false: "It asks what the contract says, or what the regulation says, or whether a party falls under a definition, without asking whether the contract satisfies the regulation.",
    },
  );
  const res = await client().systemOne({ state: { question, parties: candidates.map(describe) }, questions, model: RERANK_MODELS.jev });

  // The request mixes Choice and Noul questions, so read each answer by its shape.
  type ChoiceAnswer = { choice: string; probabilities: Record<string, number> };
  const pick = (id: string): { choice: string; p: number } | null => {
    const a = res.answers[id] as unknown as ChoiceAnswer | undefined;
    return a ? { choice: a.choice, p: Math.round((a.probabilities[a.choice] ?? 0) * 100) / 100 } : null;
  };
  const t = pick("type");
  const complianceP = Math.round(((res.answers.asks_compliance as unknown as { noul?: number } | undefined)?.noul ?? 0) * 100) / 100;
  const calcP = Math.round(((res.answers.needs_calculation as unknown as { noul?: number } | undefined)?.noul ?? 0) * 100) / 100;
  const out: Analysis = { ...base, type: (t?.choice as QuestionType) ?? null, typeP: t?.p ?? null, needsCalculation: t?.choice === "calculation" || calcP >= CALC_MIN_P, calculationP: calcP, asksCompliance: complianceP >= COMPLIANCE_MIN_P, complianceP };
  if (askSubject) {
    const s = pick("subject");
    const refers = (res.answers.refers as unknown as { noul?: number } | undefined)?.noul ?? 0;
    out.subjectP = s?.p ?? null;
    // Several named: Jev chooses among them, but a coin flip is no answer. None named: Jev must also say a party is meant.
    if (s && s.p >= SUBJECT_MIN_P && (mentioned.length > 1 || refers >= REFERS_MIN_P)) {
      out.subject = candidates.find((p) => p.key === s.choice) ?? null;
      out.subjectMethod = out.subject ? "jev" : null;
    }
  }
  return out;
}
