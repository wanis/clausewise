/**
 * What the agent (and the approver) needs to know about one approval item.
 * Read-only, so it is safe to run again on resume or retry.
 */
import { and, eq, inArray } from "drizzle-orm";
import { schema, type Tx } from "@/server/db";

export type Person = { id: string; name: string; role: string };

export type ApprovalContext = {
  approvalId: string;
  subjectType: "finding" | "key_term";
  title: string;
  severity: string | null;
  documentTitle: string;
  matterName: string;
  matterId: string | null;
  documentId: string | null;
  summary: string; // human-readable description of the issue
  evidence: string | null; // contract text: untrusted input for the model
  suggestion: string | null; // suggested redline or value
  people: Person[]; // matter members (task assignees, approvers)
  today: string;
};

export async function loadApprovalContext(tx: Tx, approvalId: string): Promise<ApprovalContext> {
  const { approvals, findings, playbookRules, keyTerms, documents, matters, matterMembers, users } = schema;
  const [a] = await tx.select().from(approvals).where(eq(approvals.id, approvalId));
  if (!a) throw new Error(`Approval ${approvalId} not found`);
  const [doc] = a.documentId ? await tx.select({ title: documents.title }).from(documents).where(eq(documents.id, a.documentId)) : [];
  const [mat] = a.matterId ? await tx.select({ name: matters.name }).from(matters).where(eq(matters.id, a.matterId)) : [];
  const memberIds = a.matterId ? (await tx.select({ u: matterMembers.userId }).from(matterMembers).where(eq(matterMembers.matterId, a.matterId))).map((m) => m.u) : [];
  const people = memberIds.length ? await tx.select({ id: users.id, name: users.name, role: users.role }).from(users).where(inArray(users.id, memberIds)) : [];

  let summary = "";
  let evidence: string | null = null;
  let suggestion: string | null = null;
  if (a.subjectType === "finding") {
    const [f] = await tx
      .select({ f: findings, rule: { title: playbookRules.title, ref: playbookRules.ref, standard: playbookRules.standardPosition } })
      .from(findings)
      .innerJoin(playbookRules, eq(playbookRules.id, findings.ruleId))
      .where(and(eq(findings.id, a.subjectId)));
    if (!f) throw new Error("Finding not found");
    summary = `Playbook review finding: ${f.f.outcome.replace("_", " ")} (${f.f.severity}) for "${f.rule.title}"${f.rule.ref ? ` (${f.rule.ref})` : ""}. Required: ${f.rule.standard} Reviewer's reason: ${f.f.reason}`;
    evidence = f.f.evidenceQuote;
    suggestion = f.f.suggestedRedline;
  } else {
    const [k] = await tx.select().from(keyTerms).where(eq(keyTerms.id, a.subjectId));
    if (!k) throw new Error("Key term not found");
    const reasons = Array.isArray(k.reviewReasons) ? (k.reviewReasons as string[]).join(", ") : "";
    summary = `Extracted key term "${k.term}" = "${k.value}" failed automatic checks (${reasons}; support ${k.support?.toFixed(2) ?? "n/a"}). It feeds deadline calculations and needs a person to verify it.`;
    evidence = k.evidenceQuote;
    suggestion = k.value;
  }

  return {
    approvalId,
    subjectType: a.subjectType as ApprovalContext["subjectType"],
    title: a.title ?? "",
    severity: a.severity,
    documentTitle: doc?.title ?? "",
    matterName: mat?.name ?? "",
    matterId: a.matterId,
    documentId: a.documentId,
    summary,
    evidence,
    suggestion,
    people,
    today: new Date().toISOString().slice(0, 10),
  };
}
