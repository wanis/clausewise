/**
 * Online signals from real use (D5): thumbs up/down on answers and citation
 * clicks. Stored in the audit log; aggregated on /evals. Offline evals tell you
 * whether the system works on a golden set; these tell you whether people trust it.
 */
import { z } from "zod";
import { schema, withOrg } from "@/server/db";
import { getCurrentUser } from "@/server/session";

const Body = z.object({
  kind: z.enum(["answer.feedback", "answer.citation_clicked"]),
  value: z.enum(["up", "down"]).optional(),
  question: z.string().max(2000).optional(),
  verdict: z.string().max(40).optional(),
  citation: z.number().int().optional(),
  verified: z.boolean().optional(),
});

export async function POST(req: Request) {
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: "Bad request" }, { status: 400 });
  const user = await getCurrentUser();
  await withOrg(user.orgId, (tx) =>
    tx.insert(schema.auditLog).values({ orgId: user.orgId, actorType: "user", actorId: user.id, action: body.data.kind, output: body.data }),
  );
  return Response.json({ ok: true });
}
