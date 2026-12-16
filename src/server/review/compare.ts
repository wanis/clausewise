/**
 * 🔴 DEEP DIVE D7: review one contract against one playbook rule.
 *
 * 1. Match. Two independent routes to the clauses a rule needs:
 *      a. the clause map: clauses whose type (Jev Choice, p >= 0.2) is the rule's type
 *      b. search: hybrid + Jev re-rank for the rule's wording, P(answers) >= 0.5
 *    "Missing" means BOTH found nothing. One detector's silence is weak evidence;
 *    two independent detectors agreeing is much stronger (you can't retrieve what
 *    isn't there, so missing-detection needs the whole-document clause map).
 * 2. Compare. A strong LLM judges compliant / fallback / deviates / not_addressed,
 *    cites the decisive sentence and drafts a redline from the playbook language.
 * 3. Check. Jev, asked separately: P(clauses meet the standard position).
 * 4. Decide in code (truth table below). Disagreement between the two judgments
 *    becomes "needs_judgement": a lawyer looks, the system doesn't pick a side.
 *
 *   LLM            Jev P(meets standard)   outcome
 *   compliant      >= 0.7                   compliant
 *   compliant      <  0.7                   needs_judgement
 *   fallback       any                      fallback          (severity low)
 *   deviates       <  0.7                   deviates
 *   deviates       >= 0.7                   needs_judgement
 *   not_addressed  <  0.7                   missing
 *   not_addressed  >= 0.7                   needs_judgement
 *   (no clause matched by either route)     missing, without calling the LLM
 *   severityIfMissing = "none" (absence wanted): missing -> compliant
 *
 * Suggested redlines are never applied: a lawyer accepts, edits or rejects each.
 */
import { openai } from "@ai-sdk/openai";
import { noul, type NoulQuestion } from "@typesafe-ai/sdk";
import { generateText, Output } from "ai";
import { locateQuote } from "@/server/answer/verify-citations";
import { client, RERANK_MODELS, rerankerConfigured } from "@/server/retrieval/rerank";
import { retrieve } from "@/server/retrieval/retrieve";
import { Comparison, COMPARE_INSTRUCTIONS, MEETS_STANDARD, REVIEW_MODEL, ruleQuery } from "./prompts";
import { TYPE_MIN_P, type ClauseType } from "./taxonomy";

const SEARCH_MIN = 0.5; // Jev P(clause answers the rule's wording) to count as a match
const MEETS_MIN = 0.7; // Jev P(meets standard) for "yes"
const MAX_CLAUSES = 4;

export type Rule = {
  id: string;
  title: string;
  ref: string | null;
  clauseType: string;
  standardPosition: string;
  fallbackPosition: string | null;
  severityIfMissing: "high" | "medium" | "low" | "none";
  severityIfDeviates: "high" | "medium" | "low" | "none";
  guidance: string | null;
};

export type Clause = {
  id: string;
  ord: number;
  sectionPath: string | null;
  text: string;
  charStart: number | null;
  probs: Partial<Record<ClauseType, number>>;
};

export type FindingDraft = {
  ruleId: string;
  outcome: "compliant" | "fallback" | "deviates" | "missing" | "needs_judgement";
  severity: "high" | "medium" | "low" | "none";
  reason: string;
  llmOutcome: string | null;
  support: number | null;
  chunkId: string | null;
  clauseText: string | null;
  evidenceQuote: string | null;
  charStart: number | null;
  charEnd: number | null;
  quoteVerified: boolean;
  suggestedRedline: string | null;
  matchedChunkIds: string[];
  inputTokens: number;
};

export async function matchClauses(rule: Rule, clauses: Clause[], orgId: string, documentId: string): Promise<Clause[]> {
  const byType = clauses
    .filter((c) => (c.probs[rule.clauseType as ClauseType] ?? 0) >= TYPE_MIN_P)
    .sort((a, b) => (b.probs[rule.clauseType as ClauseType] ?? 0) - (a.probs[rule.clauseType as ClauseType] ?? 0));
  const search = await retrieve({ kind: "system", orgId }, ruleQuery(rule), {
    scope: { kind: "document", documentId },
    mode: "hybrid",
    k: 5,
    rerank: rerankerConfigured("jev") ? "jev" : null,
  });
  const bySearch = search.results.filter((r) => (r.rerankScore ?? 0) >= SEARCH_MIN).map((r) => clauses.find((c) => c.id === r.id)).filter((c): c is Clause => !!c);
  const seen = new Set<string>();
  return [...byType, ...bySearch].filter((c) => (seen.has(c.id) ? false : (seen.add(c.id), true))).slice(0, MAX_CLAUSES);
}

async function meetsStandard(rule: Rule, clauses: Clause[]): Promise<number | null> {
  if (!rerankerConfigured("jev") || !clauses.length) return null;
  const q: Record<string, NoulQuestion> = {
    meets: noul(
      {
        question: MEETS_STANDARD.question,
        requirement: `${rule.title}: ${rule.standardPosition}`,
        clauses: clauses.map((c) => ({ section: c.sectionPath ?? "(no heading)", text: c.text })),
      },
      MEETS_STANDARD.criteria,
    ),
  };
  const res = await client().systemOne({ state: { context: "A playbook requirement and the contract clauses that address its topic." }, questions: q, model: RERANK_MODELS.jev });
  return res.answers.meets?.noul ?? null;
}

export async function reviewRule(rule: Rule, clauses: Clause[], orgId: string, documentId: string, perspective: string | null = null): Promise<FindingDraft> {
  const matched = await matchClauses(rule, clauses, orgId, documentId);
  const base = { ruleId: rule.id, matchedChunkIds: matched.map((c) => c.id), inputTokens: 0 };
  const absenceWanted = rule.severityIfMissing === "none";

  if (!matched.length) {
    return {
      ...base,
      outcome: absenceWanted ? "compliant" : "missing",
      severity: absenceWanted ? "none" : rule.severityIfMissing,
      reason: absenceWanted
        ? "No such clause in the contract, which is the standard position."
        : `No clause in the contract addresses this (neither the clause map nor the search found one).`,
      llmOutcome: null, support: null, chunkId: null, clauseText: null, evidenceQuote: null,
      charStart: null, charEnd: null, quoteVerified: false,
      suggestedRedline: absenceWanted ? null : rule.standardPosition,
    };
  }

  const blocks = matched.map((c, i) => `<source n="${i + 1}" section="${(c.sectionPath ?? "").replace(/"/g, "'")}">\n${c.text}\n</source>`).join("\n\n");
  const ruleText = [
    perspective, // M11: "We are Spree Capital Bank AG ("the Customer") in this contract; …"
    `Rule: ${rule.title}${rule.ref ? ` (${rule.ref})` : ""}`,
    `Standard position: ${rule.standardPosition}`,
    rule.fallbackPosition ? `Fallback position: ${rule.fallbackPosition}` : "Fallback position: none",
    rule.guidance ? `Guidance: ${rule.guidance}` : "",
  ].filter(Boolean).join("\n");

  const [{ output, usage }, support] = await Promise.all([
    generateText({ model: openai(REVIEW_MODEL), instructions: COMPARE_INSTRUCTIONS, prompt: `${ruleText}\n\n${blocks}`, output: Output.object({ schema: Comparison }) }),
    meetsStandard(rule, matched),
  ]);

  const cited = output.source != null ? matched[output.source - 1] : matched[0];
  const hit = cited && output.evidenceQuote ? locateQuote(cited.text, output.evidenceQuote) : null;
  const jevYes = support !== null && support >= MEETS_MIN;

  let outcome: FindingDraft["outcome"];
  switch (output.outcome) {
    case "compliant": outcome = support === null || jevYes ? "compliant" : "needs_judgement"; break;
    case "fallback": outcome = "fallback"; break;
    case "deviates": outcome = jevYes ? "needs_judgement" : "deviates"; break;
    case "not_addressed": outcome = jevYes ? "needs_judgement" : "missing"; break;
  }
  if (absenceWanted) {
    // The rule wants no such clause; a matched one that the LLM calls "not addressed" is fine.
    outcome = output.outcome === "not_addressed" ? "compliant" : outcome === "compliant" ? "compliant" : "deviates";
  }
  const severity =
    outcome === "compliant" ? "none"
    : outcome === "fallback" ? "low"
    : outcome === "missing" ? rule.severityIfMissing
    : rule.severityIfDeviates;

  const offset = cited?.charStart ?? 0;
  return {
    ...base,
    outcome,
    severity,
    reason: output.reason,
    llmOutcome: output.outcome,
    support,
    chunkId: cited?.id ?? null,
    clauseText: cited?.text ?? null,
    evidenceQuote: output.evidenceQuote,
    charStart: hit ? offset + hit.start : null,
    charEnd: hit ? offset + hit.end : null,
    quoteVerified: !!hit,
    suggestedRedline: outcome === "compliant" ? null : output.suggestedRedline,
    inputTokens: usage.inputTokens ?? 0,
  };
}
