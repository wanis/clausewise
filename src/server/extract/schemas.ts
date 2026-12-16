/**
 * 🔴 DEEP DIVE D6: extraction schemas.
 *
 * Rules that keep structured extraction honest:
 * - Nullable instead of forced: a field the clause doesn't state is null, not a guess.
 * - evidenceQuote on everything: code checks it against the source (verify.ts).
 * - Enums for categories, plain numbers for quantities (months, days, amount),
 *   ISO strings for absolute dates only.
 * - Small schemas: one obligation shape per clause call, one key-term shape per
 *   document. Big nested schemas degrade quality.
 * - Relative deadlines ("90 days before the end of the Initial Term") are NOT
 *   computed by the model. It reports the parts (term, notice days); dates.ts
 *   does the arithmetic.
 */
import { z } from "zod";

export const EXTRACTOR_VERSION = "extract-v2";

export const OBLIGATION_KINDS = [
  "payment",
  "notice",
  "reporting",
  "delivery",
  "confidentiality",
  "compliance",
  "insurance",
  "audit",
  "other",
] as const;

export const Obligation = z.object({
  party: z.string().describe("Who must act, named as in the contract, e.g. 'Supplier', 'Distributor'"),
  obligation: z.string().describe("What they must do, in plain language, one sentence"),
  kind: z.enum(OBLIGATION_KINDS),
  trigger: z.string().nullable().describe("Condition or timing as written, e.g. 'within 30 days of receipt of invoice'"),
  dueDate: z.string().nullable().describe("YYYY-MM-DD only if the clause states an absolute calendar date, else null"),
  amount: z.number().nullable().describe("Money amount if the obligation states one, else null"),
  currency: z.string().nullable().describe("ISO 4217 code such as EUR or USD, else null"),
  evidenceQuote: z.string().describe("The sentence from the clause that creates the obligation, copied exactly"),
  confidence: z.enum(["high", "medium", "low"]),
});
export type Obligation = z.infer<typeof Obligation>;

export const ObligationsOut = z.object({ obligations: z.array(Obligation) });

/** Shared fields for every key term: where it came from. */
const evidence = {
  value: z.string().nullable().describe("The term in a few plain words, or null if no source states it"),
  source: z.number().int().nullable().describe("Number of the source block that states it"),
  evidenceQuote: z.string().nullable().describe("Sentence from that source, copied exactly"),
};

export const KeyTermsOut = z.object({
  parties: z.object({ ...evidence, names: z.array(z.string()).describe("Legal names of the contracting parties") }),
  effectiveDate: z.object({ ...evidence, date: z.string().nullable().describe("YYYY-MM-DD if stated as a calendar date") }),
  expirationDate: z.object({ ...evidence, date: z.string().nullable().describe("YYYY-MM-DD if a fixed end date is stated") }),
  initialTerm: z.object({ ...evidence, months: z.number().nullable().describe("Length of the initial term in months") }),
  renewal: z.object({
    ...evidence,
    autoRenews: z.boolean().nullable().describe("true if the agreement renews automatically unless notice is given"),
    renewalMonths: z.number().nullable().describe("Length of each renewal period in months"),
  }),
  noticePeriod: z.object({
    ...evidence,
    days: z
      .number()
      .nullable()
      .describe("Days of notice required. Not a cure period (time allowed to remedy a breach after notice)"),
    appliesTo: z
      .enum(["non_renewal", "termination", "both"])
      .nullable()
      .describe("What the notice is for: preventing renewal, terminating, or both"),
  }),
  governingLaw: z.object({ ...evidence, jurisdiction: z.string().nullable().describe("e.g. 'Germany', 'State of New York'") }),
  liabilityCap: z.object({
    ...evidence,
    // v1 said "Fixed cap amount if stated" and got 250000 for "the greater of the fees
    // paid in the last 12 months and EUR 250,000". The Jev support check caught it (0.19).
    amount: z
      .number()
      .nullable()
      .describe("Only if the cap is one fixed amount. null if it is a formula, e.g. 'the greater of X and Y' or 'fees paid in the last 12 months'"),
    currency: z.string().nullable().describe("ISO 4217 code"),
  }),
});
export type KeyTermsOut = z.infer<typeof KeyTermsOut>;
export type KeyTermName = keyof KeyTermsOut;

/**
 * Search query per key term: which clauses to read. One pass over the
 * RELEVANT clauses, not the whole contract (cheaper, and no lost-in-the-middle).
 */
export const KEY_TERM_QUERIES: Record<KeyTermName, string> = {
  parties: "Who are the parties to this agreement?",
  effectiveDate: "What is the effective date of the agreement?",
  expirationDate: "On what date does the agreement expire?",
  initialTerm: "How long is the initial term of the agreement?",
  renewal: "Does the agreement renew automatically, and for how long?",
  noticePeriod: "How much notice is needed to terminate or to prevent renewal?",
  governingLaw: "Which law governs the agreement?",
  liabilityCap: "What is the maximum liability or cap on damages?",
};
