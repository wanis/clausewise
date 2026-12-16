/**
 * The approval agent's tools.
 *
 * Two halves, deliberately separate:
 *   TOOL_DEFINITIONS  what the model SEES (name, description, input schema). No
 *                     execute function: the model can only propose a call.
 *   executeTool       what runs, and only from the graph's `execute` node, i.e.
 *                     after a person approved (or edited) the call.
 *
 * Least privilege, enforced in the executor (never trust the model's arguments,
 * and remember the context it read contains contract text = untrusted input, D9):
 *   - route_to_approver: the user must be an approver/admin of this org AND a
 *     member of the matter (an ethical wall applies to approvers too)
 *   - create_task: the assignee must be a member of the matter
 *   - notify_webhook: fixed channel names only; the model never supplies a URL
 *
 * Idempotency (D8): an executor may run twice (crash after the side effect,
 * before the checkpoint). Every side effect is keyed by the approval id:
 *   task: unique approval_id; webhook: Idempotency-Key header; route: plain update.
 */
import { tool } from "ai";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { schema, type Tx } from "@/server/db";

export const CHANNELS = ["legal-alerts", "finance-alerts", "vendor-management"] as const;

export const RouteArgs = z.object({
  userId: z.uuid().describe("Id of the approver who should decide this item"),
  reason: z.string().describe("Why this person, in one sentence"),
});
export const TaskArgs = z.object({
  assigneeUserId: z.uuid().describe("Id of the matter member who should do the task"),
  title: z.string().describe("What to do, e.g. 'Negotiate a TLPT participation clause with Nimbus'"),
  dueDate: z.string().describe("YYYY-MM-DD"),
});
export const WebhookArgs = z.object({
  channel: z.enum(CHANNELS),
  message: z.string().describe("Short message for the channel"),
});

export const TOOL_DEFINITIONS = {
  route_to_approver: tool({
    description: "Assign the item to a specific approver who should decide it (e.g. someone senior for a high-risk regulatory gap).",
    inputSchema: RouteArgs,
  }),
  create_task: tool({
    description: "Create a follow-up task for a matter member, e.g. to negotiate a missing clause or verify an extracted value.",
    inputSchema: TaskArgs,
  }),
  notify_webhook: tool({
    description: "Post a short notification to a team channel (legal-alerts, finance-alerts, vendor-management).",
    inputSchema: WebhookArgs,
  }),
};

export type ToolName = keyof typeof TOOL_DEFINITIONS;
export type Proposal = { tool: ToolName; args: Record<string, unknown>; rationale: string };

export type ExecContext = {
  approvalId: string;
  orgId: string;
  matterId: string | null;
  documentId: string | null;
};

const WEBHOOK_URL = () => process.env.WEBHOOK_URL ?? "http://localhost:3000/api/webhooks/mock";

export async function executeTool(tx: Tx, ctx: ExecContext, name: ToolName, rawArgs: unknown) {
  const { users, matterMembers, tasks, approvals } = schema;
  const isMember = async (userId: string) => {
    if (!ctx.matterId) return false;
    const rows = await tx.select({ u: matterMembers.userId }).from(matterMembers).where(eq(matterMembers.matterId, ctx.matterId));
    return rows.some((r) => r.u === userId);
  };

  switch (name) {
    case "route_to_approver": {
      const args = RouteArgs.parse(rawArgs);
      const [u] = await tx.select({ role: users.role, name: users.name }).from(users).where(eq(users.id, args.userId));
      if (!u || !["approver", "admin"].includes(u.role)) throw new Error("route_to_approver: user is not an approver in this org");
      if (!(await isMember(args.userId))) throw new Error("route_to_approver: approver has no access to this matter");
      await tx.update(approvals).set({ approverId: args.userId }).where(eq(approvals.id, ctx.approvalId));
      return { routedTo: u.name, reason: args.reason };
    }
    case "create_task": {
      const args = TaskArgs.parse(rawArgs);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(args.dueDate)) throw new Error("create_task: dueDate must be YYYY-MM-DD");
      if (!(await isMember(args.assigneeUserId))) throw new Error("create_task: assignee is not a member of this matter");
      const [t] = await tx
        .insert(tasks)
        .values({ orgId: ctx.orgId, approvalId: ctx.approvalId, matterId: ctx.matterId, documentId: ctx.documentId, title: args.title, assigneeId: args.assigneeUserId, dueDate: args.dueDate })
        .onConflictDoNothing({ target: tasks.approvalId }) // second run: no second task
        .returning({ id: tasks.id });
      return { taskId: t?.id ?? "already created", title: args.title, dueDate: args.dueDate };
    }
    case "notify_webhook": {
      const args = WebhookArgs.parse(rawArgs);
      const res = await fetch(WEBHOOK_URL(), {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": `approval-${ctx.approvalId}` },
        body: JSON.stringify({ channel: args.channel, message: args.message, approvalId: ctx.approvalId }),
      });
      if (!res.ok) throw new Error(`notify_webhook: HTTP ${res.status}`);
      return { channel: args.channel, delivered: true };
    }
  }
}
