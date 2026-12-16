/**
 * Tracing to self-hosted Langfuse (OpenTelemetry).
 *
 * - AI SDK 7 calls (generateText, streamText, embed, rerank...) are traced by the
 *   Langfuse AI SDK integration: model, prompt, tokens, latency, cost.
 * - Our own stages (hybrid search, re-rank, abstention gate, citation check) are
 *   wrapped in `stage()` so a trace shows where time and tokens go per request.
 * - Versions: Langfuse server v4 + JS SDK v6. v6 is built on OpenTelemetry JS 2.x,
 *   so the OTel packages stay on that line (sdk-node 0.223.x, core 2.x) until
 *   Langfuse supports OTel 3.x; they are declared explicitly in package.json so
 *   pnpm doesn't resolve Langfuse's peers to the 0.301 (3.x) line other packages use.
 * - EU residency (D12): traces contain contract text, so they stay in our own
 *   Langfuse, not a US SaaS.
 *
 * Enabled when LANGFUSE_PUBLIC_KEY is set. Next.js calls initTelemetry() from
 * src/instrumentation.ts; scripts (evals) call it themselves and flush before exit.
 */
import { LangfuseSpanProcessor } from "@langfuse/otel";
import { startActiveObservation, type LangfuseObservationType } from "@langfuse/tracing";
import { LangfuseVercelAiSdkIntegration } from "@langfuse/vercel-ai-sdk";
import { NodeSDK } from "@opentelemetry/sdk-node";
import { registerTelemetry } from "ai";

const g = globalThis as unknown as { __cwTelemetry?: { processor: LangfuseSpanProcessor; sdk: NodeSDK } };

export function initTelemetry() {
  if (g.__cwTelemetry || !process.env.LANGFUSE_PUBLIC_KEY) return;
  const processor = new LangfuseSpanProcessor({ environment: process.env.LANGFUSE_ENV ?? process.env.NODE_ENV ?? "development" });
  const sdk = new NodeSDK({ spanProcessors: [processor] });
  sdk.start();
  registerTelemetry(new LangfuseVercelAiSdkIntegration());
  g.__cwTelemetry = { processor, sdk };
}

/** Short-lived scripts must flush, or the last spans are lost. */
export async function flushTelemetry() {
  await g.__cwTelemetry?.processor.forceFlush();
}

type StageSpan = { update: (a: { input?: unknown; output?: unknown; metadata?: Record<string, unknown> }) => unknown };

/** Run `fn` as a named stage (child of the current trace when there is one). */
export function stage<T>(name: string, fn: (span: StageSpan) => Promise<T>, asType: Exclude<LangfuseObservationType, "generation" | "event"> = "span"): Promise<T> {
  // The overloads differ only in the span class; all of them have update().
  return startActiveObservation(name, fn as never, { asType } as never) as Promise<T>;
}
