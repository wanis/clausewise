/**
 * Stand-in for an external channel (Slack/Teams). Records each delivery once per
 * Idempotency-Key, like a well-behaved receiver would. Local development only.
 */
import { adminDb, schema } from "@/server/db";

export async function POST(req: Request) {
  if (process.env.NODE_ENV === "production") return new Response("Not found", { status: 404 });
  const key = req.headers.get("idempotency-key");
  if (!key) return Response.json({ error: "Idempotency-Key required" }, { status: 400 });
  const body = (await req.json()) as { channel?: string };
  const inserted = await adminDb
    .insert(schema.webhookDeliveries)
    .values({ idempotencyKey: key, channel: String(body.channel ?? "unknown"), payload: body })
    .onConflictDoNothing()
    .returning({ k: schema.webhookDeliveries.idempotencyKey });
  return Response.json({ received: true, duplicate: inserted.length === 0 });
}
