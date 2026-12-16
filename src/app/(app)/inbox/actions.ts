"use server";

import { revalidatePath } from "next/cache";
import { resumeApproval } from "@/server/agent/run";
import { inngest } from "@/server/jobs/client";
import { canDecide, getApprovalFor } from "@/server/security/scope";
import { getCurrentUser } from "@/server/session";

/**
 * A person's decision on an agent proposal. This is the only path from "proposed"
 * to "executed": it resumes the paused graph with Command({ resume }).
 */
export async function decideApproval(approvalId: string, form: FormData) {
  const user = await getCurrentUser();
  const a = await getApprovalFor(user, approvalId);
  if (!a || a.status !== "pending" || !a.proposedAction) return;
  if (!canDecide(user, a)) return; // server-side check; the UI hides the buttons too

  const action = String(form.get("decision"));
  if (!["approve", "edit", "revise", "reject"].includes(action)) return;
  const comment = String(form.get("comment") ?? "").trim() || undefined;
  // Edited arguments come in as arg_<name> fields; the executor validates them again.
  const args: Record<string, unknown> = {};
  for (const [k, v] of form.entries()) if (k.startsWith("arg_") && String(v).trim()) args[k.slice(4)] = String(v).trim();

  await resumeApproval(approvalId, {
    action: action as "approve" | "edit" | "revise" | "reject",
    args: action === "edit" ? args : undefined,
    comment,
    userId: user.id,
  });
  // Stops the SLA timer (approval-sla waits for this event).
  await inngest.send({ name: "approval/decided", data: { approvalId, action } });
  revalidatePath("/inbox");
}
