/**
 * Approval jobs.
 *
 * open-approval    approval/requested -> run the agent until it pauses for a person
 *                  (LangGraph checkpoint), then emit approval/opened
 * approval-sla     approval/opened -> step.waitForEvent("approval/decided", timeout)
 *                  -> no decision in time: escalate (flag + notify the legal channel)
 *
 * D8 comparison, side by side in this codebase:
 *   LangGraph interrupt  pauses INSIDE an agent's state machine, keeps the agent's
 *                        full state (context, proposal, revisions) in a checkpoint,
 *                        resumes the same node with the human's answer.
 *   Inngest waitForEvent pauses a durable FUNCTION until an event or a timeout;
 *                        great for SLAs, reminders, fan-out. LangGraph has no timer,
 *                        so the "48 h and nobody decided" part lives here.
 *   Could Inngest alone do this? Yes, for a linear flow (propose -> wait -> execute).
 *   LangGraph earns its place once the agent loops (revise -> re-propose) and the
 *   state to carry between pauses grows.
 */
import { eq } from "drizzle-orm";
import { z } from "zod";
import { schema, withOrg } from "@/server/db";
import { openApproval } from "@/server/agent/run";
import { inngest } from "./client";

export const APPROVAL_SLA = process.env.APPROVAL_SLA ?? "48h";

export const openApprovalJob = inngest.createFunction(
  {
    id: "open-approval",
    triggers: [{ event: "approval/requested" }],
    retries: 2,
    concurrency: [{ key: "event.data.orgId", limit: 2 }],
  },
  async ({ event, step }) => {
    const d = z
      .object({ orgId: z.uuid(), subjectType: z.enum(["finding", "key_term"]), subjectId: z.uuid(), sla: z.string().optional() })
      .parse(event.data);
    const approvalId = await step.run("run-agent-until-pause", () => openApproval(d));
    if (approvalId) {
      await step.sendEvent("emit-opened", { name: "approval/opened", data: { approvalId, orgId: d.orgId, sla: d.sla ?? APPROVAL_SLA } });
    }
    return { approvalId };
  },
);

export const approvalSla = inngest.createFunction(
  { id: "approval-sla", triggers: [{ event: "approval/opened" }] },
  async ({ event, step }) => {
    const { approvalId, orgId, sla } = z.object({ approvalId: z.uuid(), orgId: z.uuid(), sla: z.string() }).parse(event.data);
    const decided = await step.waitForEvent("wait-for-decision", { event: "approval/decided", timeout: sla, match: "data.approvalId" });
    if (decided) return { decided: true };

    return step.run("escalate", async () => {
      const still = await withOrg(orgId, async (tx) => {
        const [a] = await tx.select().from(schema.approvals).where(eq(schema.approvals.id, approvalId));
        if (!a || a.status !== "pending" || a.escalatedAt) return null;
        await tx.update(schema.approvals).set({ escalatedAt: new Date() }).where(eq(schema.approvals.id, approvalId));
        await tx.insert(schema.auditLog).values({
          orgId, actorType: "system", actorId: "approval-sla", action: "approval.escalated", subjectType: "approval", subjectId: approvalId,
          output: { sla, title: a.title },
        });
        return a;
      });
      if (!still) return { escalated: false };
      // Escalation is a pre-agreed policy, not an AI decision, so it notifies directly.
      await fetch(process.env.WEBHOOK_URL ?? "http://localhost:3000/api/webhooks/mock", {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": `escalation-${approvalId}` },
        body: JSON.stringify({ channel: "legal-alerts", message: `No decision within ${sla}: ${still.title}`, approvalId }),
      });
      return { escalated: true };
    });
  },
);
