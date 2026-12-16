/**
 * Access scope: who is the current user, and which matters may they touch.
 *
 * Two layers, both always on:
 *   1. Org isolation  -> RLS, via withOrg() (database enforces it).
 *   2. Matter ACL     -> explicit join on matter_members in every query.
 * Never fetch broadly and filter in JS afterwards. In M2 the same
 * `permitted` subquery goes inside the retrieval SQL.
 */
import type { DocumentProfile } from "@/server/profile/types";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { adminDb, schema, withOrg, type Tx } from "@/server/db";

const { users, orgs, matters, matterMembers } = schema;

export type CurrentUser = {
  id: string;
  name: string;
  role: (typeof schema.userRole.enumValues)[number];
  orgId: string;
  orgName: string;
};

/** Dev-only: every user in every org, for the switcher. Real auth replaces this. */
export async function listAllUsersForSwitcher(): Promise<CurrentUser[]> {
  return adminDb
    .select({
      id: users.id,
      name: users.name,
      role: users.role,
      orgId: users.orgId,
      orgName: orgs.name,
    })
    .from(users)
    .innerJoin(orgs, eq(orgs.id, users.orgId))
    .orderBy(asc(orgs.name), asc(users.name));
}

/** Resolve a user id (from the session cookie) to a user. Stands in for auth. */
export async function findUser(userId: string): Promise<CurrentUser | null> {
  const [row] = await adminDb
    .select({
      id: users.id,
      name: users.name,
      role: users.role,
      orgId: users.orgId,
      orgName: orgs.name,
    })
    .from(users)
    .innerJoin(orgs, eq(orgs.id, users.orgId))
    .where(eq(users.id, userId))
    .limit(1);
  return row ?? null;
}

/** Subquery: matter ids this user may access. Reused by every scoped query. */
export function permittedMatterIds(tx: Tx, userId: string) {
  return tx
    .select({ id: matterMembers.matterId })
    .from(matterMembers)
    .where(eq(matterMembers.userId, userId));
}

export async function listMattersFor(user: CurrentUser) {
  return withOrg(user.orgId, (tx) =>
    tx
      .select({ id: matters.id, name: matters.name, clientRef: matters.clientRef })
      .from(matters)
      .where(inArray(matters.id, permittedMatterIds(tx, user.id)))
      .orderBy(asc(matters.name)),
  );
}

/** Returns null both for "doesn't exist" and "walled off": don't leak which. */
export async function getMatterFor(user: CurrentUser, matterId: string) {
  if (!isUuid(matterId)) return null;
  return withOrg(user.orgId, async (tx) => {
    const [matter] = await tx
      .select({ id: matters.id, name: matters.name, clientRef: matters.clientRef })
      .from(matters)
      .where(and(eq(matters.id, matterId), inArray(matters.id, permittedMatterIds(tx, user.id))))
      .limit(1);
    if (!matter) return null;

    const members = await tx
      .select({ id: users.id, name: users.name, role: users.role })
      .from(matterMembers)
      .innerJoin(users, eq(users.id, matterMembers.userId))
      .where(eq(matterMembers.matterId, matterId))
      .orderBy(asc(users.name));

    const docs = await tx
      .select({
        id: schema.documents.id,
        title: schema.documents.title,
        kind: schema.documents.kind,
        lang: schema.documents.lang,
        status: schema.documents.status,
        error: schema.documents.error,
        pageCount: schema.documents.pageCount,
        chunkCount: schema.documents.chunkCount,
        ingestStartedAt: schema.documents.ingestStartedAt,
        ingestFinishedAt: schema.documents.ingestFinishedAt,
      })
      .from(schema.documents)
      .where(eq(schema.documents.matterId, matterId))
      .orderBy(desc(schema.documents.createdAt));

    return { ...matter, members, documents: docs };
  });
}

/** A document plus its chunks, only if the user may access its matter. */
export async function getDocumentFor(
  user: CurrentUser,
  matterId: string,
  documentId: string,
  chunker: "clause-v1" | "fixed-800" = "clause-v1",
) {
  if (!isUuid(matterId) || !isUuid(documentId)) return null;
  return withOrg(user.orgId, async (tx) => {
    const { documents, chunks } = schema;
    const [doc] = await tx
      .select()
      .from(documents)
      .where(
        and(
          eq(documents.id, documentId),
          eq(documents.matterId, matterId),
          inArray(documents.matterId, permittedMatterIds(tx, user.id)),
        ),
      )
      .limit(1);
    if (!doc) return null;
    const rows = await tx
      .select({
        id: chunks.id,
        ord: chunks.ord,
        sectionPath: chunks.sectionPath,
        contextHeader: chunks.contextHeader,
        text: chunks.text,
        pageFrom: chunks.pageFrom,
        pageTo: chunks.pageTo,
        charStart: chunks.charStart,
        charEnd: chunks.charEnd,
        tokenEstimate: chunks.tokenEstimate,
        chunker: chunks.chunker,
        embedded: sql<boolean>`${chunks.embedding} is not null`,
      })
      .from(chunks)
      .where(and(eq(chunks.documentId, documentId), eq(chunks.chunker, chunker)))
      .orderBy(asc(chunks.ord));
    const sets = await tx
      .selectDistinct({ chunker: chunks.chunker })
      .from(chunks)
      .where(eq(chunks.documentId, documentId));
    return { ...doc, chunker, chunkSets: sets.map((s) => s.chunker), chunks: rows };
  });
}

function isUuid(s: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
}

/** Document text by page, for the viewer (citation highlighting). Access-checked like everything else. */
export async function getDocumentTextFor(user: CurrentUser, matterId: string, documentId: string) {
  if (!isUuid(matterId) || !isUuid(documentId)) return null;
  return withOrg(user.orgId, async (tx) => {
    const { documents, documentPages } = schema;
    const [doc] = await tx
      .select({ id: documents.id, title: documents.title, kind: documents.kind, filename: documents.filename })
      .from(documents)
      .where(
        and(
          eq(documents.id, documentId),
          eq(documents.matterId, matterId),
          inArray(documents.matterId, permittedMatterIds(tx, user.id)),
        ),
      )
      .limit(1);
    if (!doc) return null;
    const pages = await tx
      .select({ pageNo: documentPages.pageNo, charStart: documentPages.charStart, text: documentPages.text })
      .from(documentPages)
      .where(eq(documentPages.documentId, documentId))
      .orderBy(asc(documentPages.pageNo));
    return { ...doc, pages };
  });
}

/** The document's profile (M11), access-checked: a profile names parties, so it is behind the same wall as the text. */
export async function getProfileFor(user: CurrentUser, matterId: string, documentId: string) {
  if (!isUuid(matterId) || !isUuid(documentId)) return null;
  return withOrg(user.orgId, async (tx) => {
    const { documents, documentProfiles } = schema;
    const [row] = await tx
      .select({ profile: documentProfiles.profile, version: documentProfiles.profilerVersion, createdAt: documentProfiles.createdAt })
      .from(documentProfiles)
      .innerJoin(documents, eq(documents.id, documentProfiles.documentId))
      .where(and(eq(documents.id, documentId), eq(documents.matterId, matterId), inArray(documents.matterId, permittedMatterIds(tx, user.id))))
      .limit(1);
    return row ? { ...row, profile: row.profile as DocumentProfile } : null;
  });
}

/** Key terms + obligations of one document (M4), access-checked. */
export async function getExtractionFor(user: CurrentUser, matterId: string, documentId: string) {
  if (!isUuid(matterId) || !isUuid(documentId)) return null;
  return withOrg(user.orgId, async (tx) => {
    const { documents, keyTerms, obligations } = schema;
    const [doc] = await tx
      .select({ id: documents.id, title: documents.title, kind: documents.kind })
      .from(documents)
      .where(and(eq(documents.id, documentId), eq(documents.matterId, matterId), inArray(documents.matterId, permittedMatterIds(tx, user.id))))
      .limit(1);
    if (!doc) return null;
    const terms = await tx.select().from(keyTerms).where(eq(keyTerms.documentId, documentId));
    const obls = await tx.select().from(obligations).where(eq(obligations.documentId, documentId)).orderBy(asc(obligations.charStart));
    return { ...doc, terms, obligations: obls };
  });
}

/** Every key term and dated obligation in the user's matters, for the deadlines view. */
export async function listDeadlineInputsFor(user: CurrentUser) {
  return withOrg(user.orgId, async (tx) => {
    const { documents, keyTerms, obligations, matters } = schema;
    const docs = await tx
      .select({ id: documents.id, title: documents.title, matterId: documents.matterId, matterName: matters.name })
      .from(documents)
      .innerJoin(matters, eq(matters.id, documents.matterId))
      .where(inArray(documents.matterId, permittedMatterIds(tx, user.id)));
    if (!docs.length) return { docs, terms: [], dated: [] };
    const ids = docs.map((d) => d.id);
    const terms = await tx.select().from(keyTerms).where(inArray(keyTerms.documentId, ids));
    const dated = await tx
      .select()
      .from(obligations)
      .where(and(inArray(obligations.documentId, ids), sql`${obligations.dueDate} is not null`));
    return { docs, terms, dated };
  });
}

/** Playbooks of the user's org (no matter ACL: playbooks are org-wide policy). */
export async function listPlaybooksFor(user: CurrentUser) {
  return withOrg(user.orgId, (tx) =>
    tx.select({ id: schema.playbooks.id, name: schema.playbooks.name, contractType: schema.playbooks.contractType }).from(schema.playbooks).orderBy(asc(schema.playbooks.name)),
  );
}

/** Reviews of one document, newest first (document must be in a permitted matter). */
export async function listReviewsFor(user: CurrentUser, documentId: string) {
  if (!isUuid(documentId)) return [];
  return withOrg(user.orgId, (tx) =>
    tx
      .select({ id: schema.reviews.id, status: schema.reviews.status, summary: schema.reviews.summary, createdAt: schema.reviews.createdAt, playbook: schema.playbooks.name })
      .from(schema.reviews)
      .innerJoin(schema.playbooks, eq(schema.playbooks.id, schema.reviews.playbookId))
      .innerJoin(schema.documents, eq(schema.documents.id, schema.reviews.documentId))
      .where(and(eq(schema.reviews.documentId, documentId), inArray(schema.documents.matterId, permittedMatterIds(tx, user.id))))
      .orderBy(desc(schema.reviews.createdAt)),
  );
}

/** One review with its document, playbook and findings (+ rule fields), access-checked via the document's matter. */
export async function getReviewFor(user: CurrentUser, matterId: string, reviewId: string) {
  if (!isUuid(matterId) || !isUuid(reviewId)) return null;
  return withOrg(user.orgId, async (tx) => {
    const { reviews, documents, playbooks, findings, playbookRules } = schema;
    const [r] = await tx
      .select({ review: reviews, documentTitle: documents.title, documentId: documents.id, playbook: playbooks.name })
      .from(reviews)
      .innerJoin(documents, eq(documents.id, reviews.documentId))
      .innerJoin(playbooks, eq(playbooks.id, reviews.playbookId))
      .where(and(eq(reviews.id, reviewId), eq(documents.matterId, matterId), inArray(documents.matterId, permittedMatterIds(tx, user.id))))
      .limit(1);
    if (!r) return null;
    const rows = await tx
      .select({ finding: findings, rule: { title: playbookRules.title, ref: playbookRules.ref, key: playbookRules.key, position: playbookRules.position, standardPosition: playbookRules.standardPosition, fallbackPosition: playbookRules.fallbackPosition } })
      .from(findings)
      .innerJoin(playbookRules, eq(playbookRules.id, findings.ruleId))
      .where(eq(findings.reviewId, reviewId))
      .orderBy(asc(playbookRules.position));
    return { ...r, findings: rows };
  });
}

/** Approvals in the user's matters (the ethical wall applies to the inbox too), newest first. */
export async function listApprovalsFor(user: CurrentUser) {
  return withOrg(user.orgId, async (tx) => {
    const { approvals, documents, matters } = schema;
    return tx
      .select({ a: approvals, documentTitle: documents.title, matterName: matters.name })
      .from(approvals)
      .innerJoin(documents, eq(documents.id, approvals.documentId))
      .innerJoin(matters, eq(matters.id, approvals.matterId))
      .where(inArray(approvals.matterId, permittedMatterIds(tx, user.id)))
      .orderBy(desc(approvals.createdAt))
      .limit(100);
  });
}

/** One approval with its full context, if the user may see its matter. */
export async function getApprovalFor(user: CurrentUser, approvalId: string) {
  if (!isUuid(approvalId)) return null;
  return withOrg(user.orgId, async (tx) => {
    const { approvals } = schema;
    const [a] = await tx
      .select()
      .from(approvals)
      .where(and(eq(approvals.id, approvalId), inArray(approvals.matterId, permittedMatterIds(tx, user.id))));
    return a ?? null;
  });
}

/** Approvers decide; so does whoever an item was routed to. Lawyers and finance can see, not decide. */
export function canDecide(user: CurrentUser, approval: { approverId: string | null }) {
  return user.role === "approver" || user.role === "admin" || approval.approverId === user.id;
}

/** The receipt of an erasure in the user's org (audit entry "document.erased"), by erasure id. */
export async function getErasureReceipt(user: CurrentUser, erasureId: string) {
  if (!isUuid(erasureId)) return null;
  return withOrg(user.orgId, async (tx) => {
    const [row] = await tx
      .select({ output: schema.auditLog.output })
      .from(schema.auditLog)
      .where(and(eq(schema.auditLog.action, "document.erased"), sql`${schema.auditLog.output}->>'erasureId' = ${erasureId}`))
      .limit(1);
    return (row?.output ?? null) as import("@/server/privacy/erase").ErasureReceipt | null;
  });
}

/** M11 step 2: the matter's party roles (all stored: used, unclear, decided), access-checked. */
export async function getPartyRolesFor(user: CurrentUser, matterId: string) {
  if (!isUuid(matterId)) return [];
  return withOrg(user.orgId, (tx) =>
    tx.select({
      id: schema.partyRoles.id, party: schema.partyRoles.party, role: schema.partyRoles.role, ref: schema.partyRoles.ref, p: schema.partyRoles.p,
      status: schema.partyRoles.status, regulation: schema.documents.title, decidedAt: schema.partyRoles.decidedAt,
    })
      .from(schema.partyRoles).innerJoin(schema.documents, eq(schema.documents.id, schema.partyRoles.regulationId))
      .where(and(eq(schema.partyRoles.matterId, matterId), inArray(schema.partyRoles.matterId, permittedMatterIds(tx, user.id))))
      .orderBy(desc(schema.partyRoles.p)),
  );
}

export const MAY_DECIDE_ROLES: CurrentUser["role"][] = ["lawyer", "admin"];

/** A lawyer confirms or rejects a party role; answers use the decision from then on (and it is audited). */
export async function decidePartyRole(user: CurrentUser, matterId: string, roleId: string, decision: "confirmed" | "rejected") {
  if (!MAY_DECIDE_ROLES.includes(user.role) || !isUuid(matterId) || !isUuid(roleId)) throw new Error("Not allowed");
  return withOrg(user.orgId, async (tx) => {
    const [row] = await tx.update(schema.partyRoles)
      .set({ status: decision, decidedBy: user.id, decidedAt: new Date() })
      .where(and(eq(schema.partyRoles.id, roleId), eq(schema.partyRoles.matterId, matterId), inArray(schema.partyRoles.matterId, permittedMatterIds(tx, user.id))))
      .returning({ party: schema.partyRoles.party, role: schema.partyRoles.role, ref: schema.partyRoles.ref, p: schema.partyRoles.p });
    if (!row) throw new Error("Not found");
    await tx.insert(schema.auditLog).values({
      orgId: user.orgId, actorType: "user", actorId: user.id, action: `party_role.${decision}`,
      subjectType: "party_role", subjectId: roleId, output: { ...row, matterId },
    });
    return row;
  });
}
