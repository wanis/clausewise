/**
 * Record which trace carried which documents' text, so erasure can find it.
 * Call inside a traced stage (the active OpenTelemetry span = the Langfuse trace).
 * No-op when tracing is off.
 */
import { trace } from "@opentelemetry/api";
import { schema, withOrg } from "@/server/db";
import { stage } from "@/server/telemetry";

export function currentTraceId(): string | null {
  const id = trace.getActiveSpan()?.spanContext().traceId;
  return id && !/^0+$/.test(id) ? id : null;
}

export async function noteTrace(orgId: string, documentIds: (string | null | undefined)[]) {
  const traceId = currentTraceId();
  const ids = [...new Set(documentIds.filter((d): d is string => !!d))];
  if (!traceId || !ids.length) return;
  await withOrg(orgId, (tx) =>
    tx.insert(schema.traceRefs).values(ids.map((documentId) => ({ orgId, traceId, documentId }))).onConflictDoNothing(),
  );
}

/** Run a job step as one trace and record that it carries these documents' text. */
export function tracedStep<T>(name: string, orgId: string, documentIds: string[], fn: () => Promise<T>): Promise<T> {
  return stage(name, async () => {
    await noteTrace(orgId, documentIds);
    return fn();
  });
}
