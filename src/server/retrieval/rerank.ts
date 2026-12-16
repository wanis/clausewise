/**
 * 🔴 DEEP DIVE D3: re-ranking.
 *
 * Embeddings are a bi-encoder: query and chunk are embedded separately, then
 * compared. Fast (the chunk side is precomputed) but approximate. A re-ranker
 * reads query and chunk together and scores relevance, which is more accurate
 * and slower, so it only sees the fused top 20-50.
 *
 * Two re-rankers, so the eval can compare them on the same candidates:
 *
 *   cohere  Cohere rerank-v3.5, a cross-encoder trained for exactly this.
 *           Multilingual. One call per query. Score = relevance (0-1).
 *   jev     TypeSafe Jev, a "System One" model that answers typed questions with
 *           calibrated probabilities. One call per query carrying one yes/no
 *           question (a Noul) per candidate. Score = P(yes), which is a calibrated
 *           probability, so it can double as the "not in the documents" threshold
 *           in M3 (0.3 / 0.7 are the documented starting points).
 *
 * EU-only alternative: a self-hosted BGE reranker (bge-reranker-v2-m3).
 *
 * A re-ranker that is not configured returns null (pipeline carries on without
 * it). A configured re-ranker that FAILS throws: a failed call is not "irrelevant".
 */
import { cohere } from "@ai-sdk/cohere";
import { noul, TypeSafeClient, type NoulQuestion } from "@typesafe-ai/sdk";
import { jevGeneration } from "@/server/cost";
import { rerank } from "ai";

export type Reranker = "cohere" | "jev";
export const RERANKERS: Reranker[] = ["cohere", "jev"];

export const RERANK_MODELS: Record<Reranker, string> = {
  cohere: "rerank-v3.5",
  // Pinned, not "jev-latest": eval numbers and any threshold tuned on them must
  // not change silently when a new Jev ships.
  jev: "jev-1.14.0",
};

export type RerankCandidate = { document: string; section: string | null; text: string };
export type RerankResult = { index: number; score: number }[];
export type RerankUsage = { inputTokens: number };

export function rerankerConfigured(r: Reranker): boolean {
  return Boolean(r === "cohere" ? process.env.COHERE_API_KEY : process.env.TYPESAFE_API_KEY);
}

/** Returns indices into `candidates`, best first, with scores (0-1). */
export async function rerankCandidates(
  reranker: Reranker,
  query: string,
  candidates: RerankCandidate[],
  topN: number,
): Promise<(RerankResult & { usage?: RerankUsage }) | null> {
  if (!rerankerConfigured(reranker) || candidates.length === 0) return null;
  return reranker === "cohere" ? rerankCohere(query, candidates, topN) : rerankJev(query, candidates, topN);
}

// ---------------------------------------------------------------------------
// Cohere
// ---------------------------------------------------------------------------
async function rerankCohere(query: string, candidates: RerankCandidate[], topN: number) {
  const { ranking } = await rerank({
    model: cohere.reranking(RERANK_MODELS.cohere),
    query,
    // Same text the chunk was embedded with: header + clause.
    documents: candidates.map((c) => `${c.document}${c.section ? ` / ${c.section}` : ""}\n\n${c.text}`),
    topN: Math.min(topN, candidates.length),
    maxRetries: 2,
  });
  return ranking.map((r) => ({ index: r.originalIndex, score: r.score }));
}

// ---------------------------------------------------------------------------
// Jev (TypeSafe)
// ---------------------------------------------------------------------------

/**
 * All Jev wording lives here, so it can be reviewed and edited in one place.
 *
 * State: only the lawyer's question (shared by every candidate).
 * One Noul per candidate, with that candidate inside its own instructions, so no
 * question has to look its clause up in a shared list.
 * The `false` criterion names the confusion that matters in contracts: a clause
 * on the same topic, or one that only points elsewhere ("subject to clause 12"),
 * is not the clause that answers the question.
 *
 * "at least one part of": v1 asked "Does this clause itself answer `lawyer_question`?".
 * For "How fast must they notify us of an incident, and where is our data stored?"
 * every clause answers only half, so the best one scored 0.20 and the M3 gate
 * abstained although two clauses answer it completely. For single-part
 * questions "at least one part" is the whole question, so nothing else changes.
 */
export const JEV_RELEVANCE = {
  question: "Does this clause itself answer at least one part of `lawyer_question`?",
  criteria: {
    true: "The clause states the term, right, obligation, date, amount or fact that the question, or one part of it, asks about.",
    false:
      "The clause is on a related topic, mentions the subject only in passing, or refers to another clause for the answer without stating it.",
  },
} as const;

let jevClient: TypeSafeClient | null = null;
/** Shared TypeSafe client. systemOne is wrapped so every Jev call shows up in Langfuse with tokens and cost (D13). */
export const client = () => {
  const c = (jevClient ??= new TypeSafeClient({ timeout: 30_000 }));
  const systemOne = ((req: Parameters<TypeSafeClient["systemOne"]>[0]) =>
    jevGeneration(String(req.model ?? "jev"), () => c.systemOne(req))) as unknown as TypeSafeClient["systemOne"];
  return { systemOne };
};

export function buildJevRequest(query: string, candidates: RerankCandidate[]) {
  const questions: Record<string, NoulQuestion> = {};
  candidates.forEach((c, i) => {
    questions[`candidate_${i}`] = noul(
      {
        question: JEV_RELEVANCE.question,
        clause: { document: c.document, section: c.section ?? "(no section heading)", text: c.text },
      },
      JEV_RELEVANCE.criteria,
    );
  });
  return {
    state: { lawyer_question: query },
    questions,
    model: RERANK_MODELS.jev,
  };
}

async function rerankJev(query: string, candidates: RerankCandidate[], topN: number) {
  const request = buildJevRequest(query, candidates);
  const res = await client().systemOne(request);
  const scored = candidates.map((_, i) => {
    const a = res.answers[`candidate_${i}`];
    if (!a) throw new Error(`Jev returned no answer for candidate_${i}`);
    return { index: i, score: a.noul };
  });
  scored.sort((a, b) => b.score - a.score);
  const out: RerankResult & { usage?: RerankUsage } = scored.slice(0, topN);
  out.usage = { inputTokens: res.usage.input_tokens ?? 0 };
  return out;
}
