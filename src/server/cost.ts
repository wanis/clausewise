/**
 * 🟠 D13: prices for what Langfuse can't price itself.
 *
 * OpenAI calls (answers, extraction, review, embeddings) are priced by Langfuse
 * from its own model table. Jev isn't an LLM generation Langfuse knows, so we
 * report its usage AND cost on the observation ourselves.
 *
 * Source, checked 2026-11-30: https://docs.typesafe.ai/models.md
 *   jev-1.14.0: $0.042 per million input tokens; output tokens are free.
 * Cohere rerank-v3.5 bills per "search" (1 query + up to 100 documents, each
 * ≤ 500 tokens incl. the query); the pricing page didn't state the price, so it
 * stays unpriced rather than guessed. The answer pipeline uses Jev anyway.
 */
import { startActiveObservation } from "@langfuse/tracing";

export const USD_PER_TOKEN: Record<string, { input: number; output: number }> = {
  "jev-1.14.0": { input: 0.042 / 1e6, output: 0 },
};

type Usage = { input_tokens: number | null; output_tokens: number | null };

/** Run one Jev request as a Langfuse "generation": model, tokens, cost, latency. */
export function jevGeneration<T extends { usage: Usage }>(model: string, call: () => Promise<T>): Promise<T> {
  return startActiveObservation(
    `jev ${model}`,
    async (gen) => {
      const res = await call();
      const input = res.usage.input_tokens ?? 0;
      const output = res.usage.output_tokens ?? 0;
      const price = USD_PER_TOKEN[model];
      gen.update({
        model,
        usageDetails: { input, output },
        ...(price && { costDetails: { input: input * price.input, output: output * price.output, total: input * price.input + output * price.output } }),
      });
      return res;
    },
    { asType: "generation" },
  );
}
