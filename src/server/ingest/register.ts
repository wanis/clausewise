/**
 * Register an uploaded file as a document and queue its ingestion.
 * Shared by the upload Server Action and the corpus loader (evals), so both go
 * through the same dedupe, storage, audit and event path.
 *
 * The caller must already have checked that `user` may access `matterId`.
 */
import { and, eq } from "drizzle-orm";
import { schema, withOrg } from "@/server/db";
import { inngest } from "@/server/jobs/client";
import type { DocumentUploaded } from "@/server/jobs/ingest";
import type { CurrentUser } from "@/server/security/scope";
import type { Chunker } from "./chunk";
import { extOf, SUPPORTED } from "./parse";
import { saveOriginal, sha256 } from "./storage";

const { documents, auditLog } = schema;

export function sendIngest(data: DocumentUploaded, idSuffix = "") {
  return inngest.send({
    // Same id twice within 24 h = Inngest drops the duplicate (double-click, retry).
    id: `ingest-${data.documentId}-${data.sha256}-${data.chunker}${idSuffix}`,
    name: "document/uploaded",
    data,
  });
}

export type RegisterInput = {
  user: CurrentUser;
  matterId: string;
  filename: string;
  buf: Buffer;
  title?: string;
  kind: "contract" | "policy" | "regulation";
  lang: "en" | "de";
  chunker: Chunker;
};

export type RegisterResult =
  | { status: "created"; documentId: string; title: string; sha256: string }
  | { status: "duplicate"; documentId: string; title: string; sha256: string }
  | { status: "unsupported" };

export async function registerDocument(i: RegisterInput): Promise<RegisterResult> {
  const ext = extOf(i.filename);
  if (!ext) return { status: "unsupported" };
  const hash = sha256(i.buf);

  const result = await withOrg(i.user.orgId, async (tx) => {
    const [existing] = await tx
      .select({ id: documents.id, title: documents.title })
      .from(documents)
      .where(and(eq(documents.matterId, i.matterId), eq(documents.sha256, hash)));
    if (existing) return { status: "duplicate" as const, documentId: existing.id, title: existing.title, sha256: hash };

    const storagePath = await saveOriginal(i.user.orgId, hash, ext, i.buf);
    const [doc] = await tx
      .insert(documents)
      .values({
        orgId: i.user.orgId,
        matterId: i.matterId,
        title: i.title?.trim() || i.filename.replace(/\.[^.]+$/, ""),
        kind: i.kind,
        lang: i.lang,
        sha256: hash,
        storagePath,
        filename: i.filename,
        mimeType: SUPPORTED[ext],
        byteSize: i.buf.length,
        createdBy: i.user.id,
      })
      .returning({ id: documents.id, title: documents.title });
    await tx.insert(auditLog).values({
      orgId: i.user.orgId,
      actorType: "user",
      actorId: i.user.id,
      action: "document.uploaded",
      subjectType: "document",
      subjectId: doc.id,
      inputHash: hash,
      output: { filename: i.filename, bytes: i.buf.length, chunker: i.chunker },
    });
    return { status: "created" as const, documentId: doc.id, title: doc.title, sha256: hash };
  });

  if (result.status === "created") {
    await sendIngest({ documentId: result.documentId, orgId: i.user.orgId, sha256: hash, chunker: i.chunker });
  }
  return result;
}
