/**
 * 🟠 D12: erasure of one document (GDPR Art. 17, or a client asking for its data back).
 *
 * The right to erasure reaches DERIVED data, not just the file. Where a
 * document's content goes, and how erasure reaches it:
 *
 *   document row, pages, chunks + embeddings,   ON DELETE CASCADE from documents
 *   obligations, key terms, reviews + findings,
 *   approvals (+ tasks), lineage rows
 *   original file in storage/                   unlink (unless another document of the org shares it)
 *   agent checkpoints (langgraph schema)        delete by thread_id = approval id
 *   Langfuse traces (prompts carry the text)    DELETE /api/public/traces/{id}, found via trace_refs
 *   answer cache (M9)                           delete rows whose document_ids contain it
 *   audit log                                   kept (accountability: who did what, when, with which
 *                                               model) but its content is replaced by a hash
 *   Inngest run history                         holds ids and counts only: steps never return content
 *   model providers (OpenAI, Cohere, TypeSafe)  not reachable from here: DPA + zero-data-retention terms
 *
 * Privileged by design: the app role can't rewrite the audit log or read the
 * checkpoints, so this one code path uses the owner connection, after an access
 * check as the requesting user. Everything it did is returned as a receipt and
 * written to the audit log without the document's content (hashes only).
 */
import { createHash, randomUUID } from "node:crypto";
import { and, eq, inArray, isNotNull, ne, sql } from "drizzle-orm";
import { adminDb, schema } from "@/server/db";
import { deleteOriginal } from "@/server/ingest/storage";
import { getDocumentFor, type CurrentUser } from "@/server/security/scope";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

export type ErasureReceipt = {
  erasureId: string;
  documentSha256: string;
  counts: Record<string, number>;
  langfuse: { requested: number; deleted: number; failed: number };
  notReachable: string[];
};

export const MAY_ERASE: CurrentUser["role"][] = ["lawyer", "admin"];

async function deleteLangfuseTrace(traceId: string): Promise<boolean> {
  const base = process.env.LANGFUSE_BASE_URL;
  const pk = process.env.LANGFUSE_PUBLIC_KEY;
  const sk = process.env.LANGFUSE_SECRET_KEY;
  if (!base || !pk || !sk) return false;
  const res = await fetch(`${base}/api/public/traces/${encodeURIComponent(traceId)}`, {
    method: "DELETE",
    headers: { authorization: `Basic ${Buffer.from(`${pk}:${sk}`).toString("base64")}` },
  });
  return res.ok || res.status === 404;
}

export async function eraseDocument(user: CurrentUser, matterId: string, documentId: string, reason: string): Promise<ErasureReceipt> {
  if (!MAY_ERASE.includes(user.role)) throw new Error("Not allowed to erase documents");
  if (!(await getDocumentFor(user, matterId, documentId))) throw new Error("Document not found");

  const S = schema;
  const [doc] = await adminDb.select().from(S.documents).where(eq(S.documents.id, documentId));
  const erasureId = randomUUID();
  const ids = <T extends { id: string }>(rows: T[]) => rows.map((r) => r.id);

  // 1. Inventory: everything derived from the document.
  const chunkIds = ids(await adminDb.select({ id: S.chunks.id }).from(S.chunks).where(eq(S.chunks.documentId, documentId)));
  const reviewIds = ids(await adminDb.select({ id: S.reviews.id }).from(S.reviews).where(eq(S.reviews.documentId, documentId)));
  const findingIds = reviewIds.length ? ids(await adminDb.select({ id: S.findings.id }).from(S.findings).where(inArray(S.findings.reviewId, reviewIds))) : [];
  const keyTermIds = ids(await adminDb.select({ id: S.keyTerms.id }).from(S.keyTerms).where(eq(S.keyTerms.documentId, documentId)));
  const approvalIds = ids(await adminDb.select({ id: S.approvals.id }).from(S.approvals).where(eq(S.approvals.documentId, documentId)));
  const traceIds = (await adminDb.select({ t: S.traceRefs.traceId }).from(S.traceRefs).where(eq(S.traceRefs.documentId, documentId))).map((r) => r.t);
  const counts: Record<string, number> = {
    pages: await adminDb.$count(S.documentPages, eq(S.documentPages.documentId, documentId)),
    chunks: chunkIds.length,
    embeddings: await adminDb.$count(S.chunks, and(eq(S.chunks.documentId, documentId), isNotNull(S.chunks.embedding))),
    obligations: await adminDb.$count(S.obligations, eq(S.obligations.documentId, documentId)),
    keyTerms: keyTermIds.length,
    reviews: reviewIds.length,
    findings: findingIds.length,
    approvals: approvalIds.length,
    tasks: await adminDb.$count(S.tasks, eq(S.tasks.documentId, documentId)),
  };
  // Drizzle spreads a JS array in sql`` into "($1, $2, ...)", which is what IN wants.
  // For jsonb ?| we need a real text[]: a Postgres array literal (uuids need no escaping).
  const pgArray = (xs: string[]) => `{${xs.join(",")}}`;

  // 2. Langfuse traces (outside our database: do it first, so a failure is visible before anything is gone).
  let deleted = 0;
  let failed = 0;
  for (const t of traceIds) {
    if (await deleteLangfuseTrace(t)) deleted++;
    else failed++;
  }

  // 3. Agent checkpoints: the agent's state holds evidence text.
  if (approvalIds.length) {
    const r = await adminDb.execute(sql`
      with a as (delete from langgraph.checkpoint_writes where thread_id in ${approvalIds} returning 1),
           b as (delete from langgraph.checkpoint_blobs where thread_id in ${approvalIds} returning 1),
           c as (delete from langgraph.checkpoints where thread_id in ${approvalIds} returning 1)
      select (select count(*) from a) + (select count(*) from b) + (select count(*) from c) as n`);
    counts.checkpointRows = Number(r[0].n);
  } else counts.checkpointRows = 0;

  // 4. Audit log: keep the entries, replace their content with a hash.
  const subjects = [documentId, ...reviewIds, ...findingIds, ...keyTermIds, ...approvalIds];
  const scrub = await adminDb.execute(sql`
    update audit_log
    set output = jsonb_build_object('redacted', true, 'erasureId', ${erasureId}::text, 'contentSha256', encode(sha256(convert_to(coalesce(output::text, ''), 'UTF8')), 'hex'))
    where org_id = ${doc.orgId}
      and coalesce(output->>'redacted', 'false') <> 'true'
      and (subject_id in ${subjects}
           or (output ? 'chunkIds' and output->'chunkIds' ?| ${pgArray(chunkIds)}::text[]))
    returning 1`);
  counts.auditEntriesRedacted = scrub.length;

  // 5. Cached answers built from (or scoped to) the document: they hold its quotes.
  const cached = await adminDb.execute(sql`delete from answer_cache where org_id = ${doc.orgId} and document_ids @> array[${documentId}]::uuid[] returning 1`);
  counts.cachedAnswers = cached.length;

  // 6. The document and everything that cascades from it.
  await adminDb.delete(S.documents).where(eq(S.documents.id, documentId));

  // 7. Original file, unless another document of the same org uses the same blob.
  if (doc.storagePath) {
    const shared = await adminDb.select({ id: S.documents.id }).from(S.documents)
      .where(and(eq(S.documents.orgId, doc.orgId), eq(S.documents.storagePath, doc.storagePath), ne(S.documents.id, documentId)));
    if (!shared.length) {
      await deleteOriginal(doc.storagePath);
      counts.files = 1;
    } else counts.files = 0;
  }

  const receipt: ErasureReceipt = {
    erasureId,
    documentSha256: doc.sha256,
    counts,
    langfuse: { requested: traceIds.length, deleted, failed },
    notReachable: ["Model providers (OpenAI, Cohere, TypeSafe): covered by DPA / zero-data-retention terms, not by this code"],
  };

  // 8. The erasure itself is audited, without the document's content.
  await adminDb.insert(S.auditLog).values({
    orgId: doc.orgId,
    actorType: "user",
    actorId: user.id,
    action: "document.erased",
    subjectType: "document",
    subjectId: documentId,
    inputHash: doc.sha256,
    output: { ...receipt, titleSha256: sha(doc.title), reason },
  });
  return receipt;
}
