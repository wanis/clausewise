/**
 * 🔴 D4: when may an answer be shown? Decided in code, as a truth table.
 *
 * Inputs (judgments made elsewhere):
 *   relevance   Jev's P("this clause answers the question") for the best source.
 *               Calibrated, so fixed thresholds mean something. 0.3 / 0.7 are the
 *               documented starting points; on our 48+12 CUAD questions, answerable
 *               ones had median 0.94 and unanswerable ones 0.16.
 *               null when Jev is not configured (Cohere scores are not calibrated,
 *               so we don't gate on them).
 *   model       did the model say NOT_FOUND?
 *   citations   how many [n] markers, how many of them have at least one verified quote
 *               (the quote step may return two passages for a marker used twice).
 *
 *   relevance < 0.3, sweep applies (M11)   -> Jev asks of every clause of the contract(s): does it deal with
 *                                             the subject at all (absence.ts, TOPIC_CHECK)?
 *       a clause >= 0.3                    -> the model reads those clauses (needsReview) and answers
 *       every clause < 0.3                 -> verified_absent ("No clause in X addresses Y, checked …")
 *     History: v1 reused the re-ranker's "does it answer?" question with a 0.15 threshold; the
 *     context eval showed it calling a clause that defers to an exhibit "absent". Watch FALSE ABSENCE.
 *   relevance < 0.3, no sweep              -> not_found (don't even call the LLM)
 *   model said NOT_FOUND                   -> not_found
 *   no markers, or 0 verified citations    -> unsupported (answer hidden)
 *   some verified, some not                -> partially_verified
 *   all verified                           -> verified
 *   and: 0.3 <= relevance < 0.7            -> needsReview flag on top
 *
 * In legal work a confident wrong answer is the worst outcome, so every
 * uncertain row errs towards showing less.
 */
export const RELEVANCE_ABSTAIN_BELOW = 0.3;
export const RELEVANCE_CONFIDENT_FROM = 0.7;
/** M11: an absence claim needs every clause below this on TOPIC_CHECK (see the table above). */
export const ABSENCE_BELOW = 0.3;

export type Verdict = "verified" | "partially_verified" | "unsupported" | "not_found" | "verified_absent";

export function shouldAbstainBeforeGenerating(relevance: number | null): boolean {
  return relevance !== null && relevance < RELEVANCE_ABSTAIN_BELOW;
}

/** Shown answers below the confident line get the review flag (since M11 that includes answers from swept clauses < 0.3). */
export function needsReview(relevance: number | null): boolean {
  return relevance !== null && relevance < RELEVANCE_CONFIDENT_FROM;
}

export function verdictFor(p: { modelSaidNotFound: boolean; markers: number; verified: number }): Verdict {
  if (p.modelSaidNotFound) return "not_found";
  if (p.markers === 0 || p.verified === 0) return "unsupported";
  if (p.verified < p.markers) return "partially_verified";
  return "verified";
}
