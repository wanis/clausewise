/**
 * 🔴 DEEP DIVE D6: extraction over long documents.
 *
 * Obligations: per clause, in parallel, cheap model. Each call sees one clause
 *   (~300 tokens) instead of a 30-page contract: no "lost in the middle", and a
 *   retry only redoes one clause. Clauses with no obligation language are
 *   skipped by a regex first (most definitions and boilerplate).
 * Key terms: ONE call per document over only the relevant clauses, found with
 *   the same hybrid search + Jev re-rank as Ask (one query per term), plus the
 *   first chunk (title block: parties and dates usually live there).
 *
 * Every value is then checked (verify.ts) and gets a status + review reasons.
 */
import { openai } from "@ai-sdk/openai";
import { generateText, Output } from "ai";
import { locateQuote } from "@/server/answer/verify-citations";
import { rerankerConfigured } from "@/server/retrieval/rerank";
import { retrieve } from "@/server/retrieval/retrieve";
import { EXTRACT_MODEL, KEY_TERMS_INSTRUCTIONS, OBLIGATION_INSTRUCTIONS } from "./prompts";
import {
  EXTRACTOR_VERSION,
  KEY_TERM_QUERIES,
  KeyTermsOut,
  ObligationsOut,
  type KeyTermName,
  type Obligation,
} from "./schemas";
import { reviewReasons, ruleViolations, statusFor, supportScores, type ReviewReason } from "./verify";

export type SourceChunk = { id: string; ord: number; text: string; contextHeader: string | null; charStart: number | null };
/** A clause handed to the key-terms call. */
export type TermSource = { id: string; text: string; sectionPath: string | null; charStart: number | null };

type Evidence = {
  chunkId: string | null;
  evidenceQuote: string | null;
  charStart: number | null;
  charEnd: number | null;
  quoteVerified: boolean;
  support: number | null;
  reviewReasons: ReviewReason[];
  status: "verified" | "proposed";
  extractorVersion: string;
};

// ---------------------------------------------------------------------------
// Obligations
// ---------------------------------------------------------------------------

/** Cheap prefilter: does the clause even contain obligation language? (EN + DE) */
const OBLIGATION_LANGUAGE =
  /\b(shall|must|agrees? to|undertakes?|is required to|are required to|will (pay|provide|deliver|notify|maintain|keep|indemnify)|covenants?|verpflichtet|hat .{1,40} zu|zahlt|muss)\b/i;

export function mayContainObligations(text: string): boolean {
  return OBLIGATION_LANGUAGE.test(text);
}

export async function extractObligations(chunk: SourceChunk): Promise<{ items: Obligation[]; inputTokens: number }> {
  const { output, usage } = await generateText({
    model: openai(EXTRACT_MODEL),
    instructions: OBLIGATION_INSTRUCTIONS,
    prompt: `<clause context="${(chunk.contextHeader ?? "").replace(/"/g, "'")}">\n${chunk.text}\n</clause>`,
    output: Output.object({ schema: ObligationsOut }),
  });
  return { items: output.obligations, inputTokens: usage.inputTokens ?? 0 };
}

export const obligationClaim = (o: Obligation) =>
  [
    `${o.party} must ${o.obligation.replace(/^\s*(must|shall)\s+/i, "")}`,
    o.trigger ? `(${o.trigger})` : "",
    o.amount != null ? `Amount: ${o.amount}${o.currency ? ` ${o.currency}` : ""}.` : "",
  ]
    .filter(Boolean)
    .join(" ");

/** Locate quotes, ask Jev, apply rules, decide status. */
export async function checkObligations(found: { chunk: SourceChunk; item: Obligation }[]) {
  const located = found.map(({ chunk, item }) => ({ chunk, item, hit: locateQuote(chunk.text, item.evidenceQuote) }));
  const support = await supportScores(located.map(({ item }) => ({ claim: obligationClaim(item), evidence: item.evidenceQuote })));
  return located.map(({ chunk, item, hit }, i) => {
    const reasons = reviewReasons({
      quoteVerified: !!hit,
      support: support[i],
      ruleViolations: ruleViolations({ dates: [item.dueDate], amount: item.amount, currency: item.currency, quote: item.evidenceQuote }),
    });
    const offset = chunk.charStart ?? 0;
    const evidence: Evidence = {
      chunkId: chunk.id,
      evidenceQuote: item.evidenceQuote,
      charStart: hit ? offset + hit.start : null,
      charEnd: hit ? offset + hit.end : null,
      quoteVerified: !!hit,
      support: support[i],
      reviewReasons: reasons,
      status: statusFor(reasons),
      extractorVersion: EXTRACTOR_VERSION,
    };
    return { item, evidence };
  });
}

// ---------------------------------------------------------------------------
// Key terms
// ---------------------------------------------------------------------------

export async function extractKeyTerms(
  orgId: string,
  documentId: string,
  firstChunk: SourceChunk | null,
): Promise<{ out: KeyTermsOut; sources: TermSource[]; inputTokens: number }> {
  const actor = { kind: "system" as const, orgId };
  const reranker = rerankerConfigured("jev") ? "jev" : rerankerConfigured("cohere") ? "cohere" : null;

  // Relevant clauses: top 3 per term, deduplicated, in first-seen order.
  const byId = new Map<string, TermSource>();
  if (firstChunk) byId.set(firstChunk.id, { id: firstChunk.id, text: firstChunk.text, sectionPath: "Title block", charStart: firstChunk.charStart });
  for (const query of Object.values(KEY_TERM_QUERIES)) {
    const r = await retrieve(actor, query, { scope: { kind: "document", documentId }, mode: "hybrid", k: 3, rerank: reranker });
    for (const c of r.results) if (!byId.has(c.id)) byId.set(c.id, c);
  }
  const sources = [...byId.values()];

  const blocks = sources.map((c, i) => `<source n="${i + 1}" section="${(c.sectionPath ?? "").replace(/"/g, "'")}">\n${c.text}\n</source>`).join("\n\n");
  const { output, usage } = await generateText({
    model: openai(EXTRACT_MODEL),
    instructions: KEY_TERMS_INSTRUCTIONS,
    prompt: blocks,
    output: Output.object({ schema: KeyTermsOut }),
  });
  return { out: output, sources, inputTokens: usage.inputTokens ?? 0 };
}

/** One sentence per term, for the Jev support check and the UI. */
function termClaim(name: KeyTermName, t: KeyTermsOut[KeyTermName]): string {
  const v = t as Record<string, unknown>;
  switch (name) {
    case "parties": return `The parties to the agreement are ${(v.names as string[]).join(" and ")}.`;
    case "effectiveDate": return `The agreement takes effect on ${v.date ?? t.value}.`;
    case "expirationDate": return `The agreement ends on ${v.date ?? t.value}.`;
    case "initialTerm": return `The initial term is ${v.months != null ? `${v.months} months` : t.value}.`;
    case "renewal": return v.autoRenews ? `The agreement renews automatically${v.renewalMonths ? ` for periods of ${v.renewalMonths} months` : ""}.` : `The agreement does not renew automatically: ${t.value}.`;
    case "noticePeriod": {
      // Claim exactly what was extracted: v1 said "terminating or preventing renewal"
      // for a non-renewal clause, and Jev rightly scored it 0.44.
      const what = v.appliesTo === "non_renewal" ? "to prevent the agreement from renewing" : v.appliesTo === "termination" ? "to terminate the agreement" : "to terminate the agreement or prevent its renewal";
      return v.days != null ? `At least ${v.days} days' notice is required ${what}.` : `Notice ${what}: ${t.value}.`;
    }
    case "governingLaw": return `The agreement is governed by the law of ${v.jurisdiction ?? t.value}.`;
    case "liabilityCap": return v.amount != null ? `Liability is capped at a fixed amount of ${v.amount}${v.currency ? ` ${v.currency}` : ""}.` : `Liability is limited to ${t.value}.`;
  }
}

function normalizedOf(name: KeyTermName, t: KeyTermsOut[KeyTermName]) {
  const { value: _v, source: _s, evidenceQuote: _e, ...rest } = t as Record<string, unknown>;
  void _v; void _s; void _e; void name;
  return rest;
}

export async function checkKeyTerms(out: KeyTermsOut, sources: TermSource[]) {
  const names = Object.keys(out) as KeyTermName[];
  const stated = names.filter((n) => out[n].value !== null && out[n].evidenceQuote);
  const support = await supportScores(stated.map((n) => ({ claim: termClaim(n, out[n]), evidence: out[n].evidenceQuote! })));

  return names.map((name) => {
    const t = out[name];
    const v = t as Record<string, unknown>;
    if (!stated.includes(name)) {
      return { term: name, value: null, normalized: null, evidence: null as Evidence | null };
    }
    const src = t.source != null ? sources[t.source - 1] : undefined;
    const hit = src ? locateQuote(src.text, t.evidenceQuote!) : null;
    const sIdx = stated.indexOf(name);
    const reasons = reviewReasons({
      quoteVerified: !!hit,
      support: support[sIdx],
      ruleViolations: ruleViolations({
        dates: [v.date as string | null | undefined].filter((d) => d !== undefined) as (string | null)[],
        amount: (v.amount as number | null | undefined) ?? null,
        // A cap can be a formula with a currency and no single amount, so no currency rule here.
        currency: null,
        quote: t.evidenceQuote!,
      }),
    });
    const offset = src?.charStart ?? 0;
    const evidence: Evidence = {
      chunkId: src?.id ?? null,
      evidenceQuote: t.evidenceQuote,
      charStart: hit ? offset + hit.start : null,
      charEnd: hit ? offset + hit.end : null,
      quoteVerified: !!hit,
      support: support[sIdx],
      reviewReasons: reasons,
      status: statusFor(reasons),
      extractorVersion: EXTRACTOR_VERSION,
    };
    return { term: name, value: t.value, normalized: normalizedOf(name, t), evidence };
  });
}
