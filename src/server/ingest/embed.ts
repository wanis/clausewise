/**
 * Embeddings via the AI SDK. One provider/model constant so the model name is
 * stored per chunk (`embedding_model`) and a model change can find stale rows.
 *
 * EU note (D12): this sends contract text to OpenAI. For EU-only tenants swap
 * in Azure OpenAI (EU data zone), Mistral, or a self-hosted multilingual model.
 */
import { openai } from "@ai-sdk/openai";
import { embed, embedMany } from "ai";

export const EMBEDDING_MODEL = "text-embedding-3-small";
export const EMBEDDING_DIMS = 1536;
export const EMBED_BATCH_SIZE = 100;

export function embeddingsConfigured(): boolean {
  return Boolean(process.env.OPENAI_API_KEY);
}

export async function embedTexts(values: string[]): Promise<{ embeddings: number[][]; tokens: number }> {
  const { embeddings, usage } = await embedMany({
    model: openai.embedding(EMBEDDING_MODEL),
    values,
    maxRetries: 2, // SDK-level retry for 429/5xx; Inngest retries the whole step on top
  });
  return { embeddings, tokens: usage?.tokens ?? 0 };
}

/** The query side. Same model as the chunks, or distances mean nothing. */
export async function embedQuery(query: string): Promise<number[]> {
  const { embedding } = await embed({ model: openai.embedding(EMBEDDING_MODEL), value: query, maxRetries: 2 });
  return embedding;
}
