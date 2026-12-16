/**
 * Entry points to the approval agent.
 *   openApproval     create the approval row (one open per item) and run the graph
 *                    until it pauses at human_review
 *   resumeApproval   feed a person's decision back in; the graph continues from the checkpoint
 *   pendingInterrupt what the graph is currently waiting on (for debugging / the inbox)
 */
import { eq } from "drizzle-orm";
import { schema, withOrg } from "@/server/db";
import { approvalGraph, Command, type Decision } from "./graph";

type Subject = { orgId: string; subjectType: "finding" | "key_term"; subjectId: string };

/**
 * Returns the approval id, or null if this item already has an open approval that
 * is waiting for a person. Retry-safe: if an earlier attempt created the row but
 * crashed before the graph reached the pause, the graph is resumed from its last
 * checkpoint instead of starting a second thread.
 */
export async function openApproval(s: Subject): Promise<string | null> {
  const meta = await withOrg(s.orgId, async (tx) => {
    const { findings, reviews, documents, playbookRules, keyTerms } = schema;
    if (s.subjectType === "finding") {
      const [f] = await tx
        .select({ severity: findings.severity, title: playbookRules.title, documentId: documents.id, matterId: documents.matterId })
        .from(findings)
        .innerJoin(reviews, eq(reviews.id, findings.reviewId))
        .innerJoin(documents, eq(documents.id, reviews.documentId))
        .innerJoin(playbookRules, eq(playbookRules.id, findings.ruleId))
        .where(eq(findings.id, s.subjectId));
      return f ? { title: f.title, severity: f.severity, documentId: f.documentId, matterId: f.matterId } : null;
    }
    const [k] = await tx
      .select({ term: keyTerms.term, value: keyTerms.value, documentId: documents.id, matterId: documents.matterId })
      .from(keyTerms)
      .innerJoin(documents, eq(documents.id, keyTerms.documentId))
      .where(eq(keyTerms.id, s.subjectId));
    return k ? { title: `Verify key term: ${k.term} = ${k.value}`, severity: "medium", documentId: k.documentId, matterId: k.matterId } : null;
  });
  if (!meta) throw new Error(`${s.subjectType} ${s.subjectId} not found`);

  const approvalId = await withOrg(s.orgId, async (tx) => {
    const [a] = await tx
      .insert(schema.approvals)
      .values({ orgId: s.orgId, subjectType: s.subjectType, subjectId: s.subjectId, status: "pending", ...meta })
      .onConflictDoNothing() // partial unique index: one open approval per item
      .returning({ id: schema.approvals.id });
    if (a) await tx.update(schema.approvals).set({ threadId: a.id }).where(eq(schema.approvals.id, a.id));
    return a?.id ?? null;
  });
  const graph = await approvalGraph();
  if (!approvalId) {
    const existing = await withOrg(s.orgId, (tx) =>
      tx.query.approvals.findFirst({
        where: (t, { and, eq: e }) => and(e(t.subjectType, s.subjectType), e(t.subjectId, s.subjectId), e(t.status, "pending")),
      }),
    );
    if (existing && !existing.proposedAction) {
      await graph.invoke(null, { configurable: { thread_id: existing.id } }); // continue from the checkpoint
      return existing.id;
    }
    return null;
  }

  await graph.invoke(
    { approvalId, orgId: s.orgId, context: null, proposal: null, feedback: null, revisions: 0, decision: null, result: null },
    { configurable: { thread_id: approvalId } },
  );
  return approvalId;
}

export async function resumeApproval(approvalId: string, decision: Decision) {
  const graph = await approvalGraph();
  return graph.invoke(new Command({ resume: decision }), { configurable: { thread_id: approvalId } });
}

export async function pendingInterrupt(approvalId: string) {
  const graph = await approvalGraph();
  const state = await graph.getState({ configurable: { thread_id: approvalId } });
  return { next: state.next, interrupts: state.tasks.flatMap((t) => t.interrupts.map((i) => i.value)) };
}
