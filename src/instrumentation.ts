/** Next.js calls register() once per server start (Node runtime only: OpenTelemetry SDK). */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { initTelemetry } = await import("./server/telemetry");
    initTelemetry();
  }
}
