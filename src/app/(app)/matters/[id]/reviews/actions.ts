"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { schema, withOrg } from "@/server/db";
import { inngest } from "@/server/jobs/client";
import { getDocumentFor, getReviewFor } from "@/server/security/scope";
import { getCurrentUser } from "@/server/session";

/** Start a playbook review of a document; the job runs in the background. */
export async function startReview(matterId: string, documentId: string, form: FormData) {
  const user = await getCurrentUser();
  if (!(await getDocumentFor(user, matterId, documentId))) return;
  const playbookId = String(form.get("playbookId") ?? "");
  const reviewId = await withOrg(user.orgId, async (tx) => {
    const [pb] = await tx.select({ id: schema.playbooks.id }).from(schema.playbooks).where(eq(schema.playbooks.id, playbookId));
    if (!pb) return null;
    const [r] = await tx.insert(schema.reviews).values({ orgId: user.orgId, documentId, playbookId, createdBy: user.id }).returning({ id: schema.reviews.id });
    await tx.insert(schema.auditLog).values({
      orgId: user.orgId, actorType: "user", actorId: user.id, action: "review.requested", subjectType: "review", subjectId: r.id, output: { documentId, playbookId },
    });
    return r.id;
  });
  if (!reviewId) return;
  await inngest.send({ id: `review-${reviewId}`, name: "review/requested", data: { reviewId, orgId: user.orgId } });
  redirect(`/matters/${matterId}/reviews/${reviewId}`);
}

/**
 * A lawyer's decision on one finding. AI proposes, a person decides: the
 * suggested redline is never applied by the system; accept / edit / reject is
 * recorded with who and when, and audited.
 */
export async function decideFinding(matterId: string, reviewId: string, findingId: string, form: FormData) {
  const user = await getCurrentUser();
  if (!(await getReviewFor(user, matterId, reviewId))) return;
  const decision = String(form.get("decision"));
  if (!["accept", "edit", "reject"].includes(decision)) return;
  const editedRedline = decision === "edit" ? String(form.get("editedRedline") ?? "").trim() || null : null;
  const comment = String(form.get("comment") ?? "").trim() || null;
  await withOrg(user.orgId, async (tx) => {
    const [f] = await tx
      .update(schema.findings)
      .set({ decision: decision as "accept" | "edit" | "reject", editedRedline, comment, decidedBy: user.id, decidedAt: new Date() })
      .where(and(eq(schema.findings.id, findingId), eq(schema.findings.reviewId, reviewId)))
      .returning({ id: schema.findings.id, outcome: schema.findings.outcome });
    if (!f) return;
    await tx.insert(schema.auditLog).values({
      orgId: user.orgId, actorType: "user", actorId: user.id, action: `finding.${decision}`, subjectType: "finding", subjectId: f.id,
      output: { reviewId, outcome: f.outcome, editedRedline, comment },
    });
  });
  revalidatePath(`/matters/${matterId}/reviews/${reviewId}`);
}
