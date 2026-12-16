/**
 * 🔴 D6: how much to trust an extracted value. Decided in code from signals
 * that are better than the model's own "confidence" (poorly calibrated):
 *
 *   quote found     the evidence quote is really in the source chunk
 *   support         Jev: P(the evidence states the claim). Calibrated, and a
 *                   different model from the extractor, so not self-grading.
 *   rules           values that must parse do parse; a stated amount appears
 *                   in the quote; a currency comes with an amount
 *
 *   all pass   -> "verified"  (shown as checked; a human can still confirm or reject)
 *   any fails  -> "proposed"  with review reasons (goes to the approval inbox in M6)
 */
import { noul, type NoulQuestion } from "@typesafe-ai/sdk";
import { client, RERANK_MODELS, rerankerConfigured } from "@/server/retrieval/rerank";
import { parseIsoDate } from "./dates";
import { SUPPORT_CHECK } from "./prompts";

export const SUPPORT_MIN = 0.7; // the documented starting threshold for "yes"

export type ReviewReason =
  | "quote_not_found"
  | "low_support"
  | "no_support_check"
  | "date_unparseable"
  | "amount_not_in_quote"
  | "currency_without_amount"
  | "not_stated";

export function statusFor(reasons: ReviewReason[]): "verified" | "proposed" {
  return reasons.length === 0 ? "verified" : "proposed";
}

export function reviewReasons(p: {
  quoteVerified: boolean;
  support: number | null;
  ruleViolations: ReviewReason[];
}): ReviewReason[] {
  const r: ReviewReason[] = [...p.ruleViolations];
  if (!p.quoteVerified) r.push("quote_not_found");
  if (p.support === null) r.push("no_support_check");
  else if (p.support < SUPPORT_MIN) r.push("low_support");
  return r;
}

/** Rule checks that need no model. */
export function ruleViolations(p: {
  dates?: (string | null)[];
  amount?: number | null;
  currency?: string | null;
  quote: string;
}): ReviewReason[] {
  const out: ReviewReason[] = [];
  if ((p.dates ?? []).some((d) => d !== null && d !== undefined && !parseIsoDate(d))) out.push("date_unparseable");
  if (p.amount != null) {
    const digits = p.quote.replace(/\D/g, "");
    const whole = String(Math.trunc(p.amount));
    if (!digits.includes(whole)) out.push("amount_not_in_quote");
  }
  if (p.currency && p.amount == null) out.push("currency_without_amount");
  return out;
}

const BATCH = 40; // questions per Jev request; each is ~100-300 tokens

/** Jev support scores, one per claim, or nulls when Jev is not configured. */
export async function supportScores(items: { claim: string; evidence: string }[]): Promise<(number | null)[]> {
  if (!rerankerConfigured("jev") || items.length === 0) return items.map(() => null);
  const scores: (number | null)[] = [];
  for (let i = 0; i < items.length; i += BATCH) {
    const batch = items.slice(i, i + BATCH);
    const questions: Record<string, NoulQuestion> = {};
    batch.forEach((it, j) => {
      questions[`item_${j}`] = noul(
        { question: SUPPORT_CHECK.question, claim: it.claim, evidence: it.evidence },
        SUPPORT_CHECK.criteria,
      );
    });
    // State: a fact the model may lack. The questions carry their own claim and evidence.
    const res = await client().systemOne({
      state: { context: "Claims extracted from a commercial contract, each with the sentence it was taken from." },
      questions,
      model: RERANK_MODELS.jev,
    });
    batch.forEach((_, j) => {
      const a = res.answers[`item_${j}`];
      if (!a) throw new Error(`Jev returned no answer for item_${j}`);
      scores.push(a.noul);
    });
  }
  return scores;
}
