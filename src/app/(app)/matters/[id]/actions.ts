"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { schema, withOrg } from "@/server/db";
import type { Chunker } from "@/server/ingest/chunk";
import { SUPPORTED } from "@/server/ingest/parse";
import { eraseDocument } from "@/server/privacy/erase";
import { registerDocument, sendIngest } from "@/server/ingest/register";
import { getMatterFor, decidePartyRole } from "@/server/security/scope";
import { getCurrentUser } from "@/server/session";

const { documents, auditLog } = schema;
const MAX_BYTES = 25 * 1024 * 1024;

export type UploadState = { ok: boolean; message: string } | null;

export async function uploadDocument(matterId: string, _prev: UploadState, form: FormData): Promise<UploadState> {
  const user = await getCurrentUser();
  // Authorise against the matter first: a walled user gets the same answer as a bad id.
  if (!(await getMatterFor(user, matterId))) return { ok: false, message: "Matter not found." };

  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, message: "Choose a file." };
  if (file.size > MAX_BYTES) return { ok: false, message: "File is larger than 25 MB." };

  const res = await registerDocument({
    user,
    matterId,
    filename: file.name,
    buf: Buffer.from(await file.arrayBuffer()),
    title: String(form.get("title") ?? ""),
    kind: String(form.get("kind") ?? "contract") as "contract" | "policy" | "regulation",
    lang: String(form.get("lang") ?? "en") === "de" ? "de" : "en",
    chunker: form.get("chunker") === "fixed-800" ? "fixed-800" : "clause-v1",
  });

  if (res.status === "unsupported") return { ok: false, message: `Supported: ${Object.keys(SUPPORTED).join(", ")}` };
  if (res.status === "duplicate") {
    return { ok: false, message: `Already in this matter as "${res.title}" (same SHA-256).` };
  }
  revalidatePath(`/matters/${matterId}`);
  return { ok: true, message: `Uploaded "${res.title}". Ingesting…` };
}

/** Re-run ingestion (after a failure, a parser fix, or to build another chunk set). */
export async function reingestDocument(matterId: string, documentId: string, form: FormData) {
  const user = await getCurrentUser();
  if (!(await getMatterFor(user, matterId))) return;
  const chunker: Chunker = form.get("chunker") === "fixed-800" ? "fixed-800" : "clause-v1";

  const doc = await withOrg(user.orgId, async (tx) => {
    const [d] = await tx
      .update(documents)
      .set({ status: "uploaded", error: null })
      .where(and(eq(documents.id, documentId), eq(documents.matterId, matterId)))
      .returning({ id: documents.id, sha256: documents.sha256 });
    if (d) {
      await tx.insert(auditLog).values({
        orgId: user.orgId,
        actorType: "user",
        actorId: user.id,
        action: "document.reingest_requested",
        subjectType: "document",
        subjectId: d.id,
        output: { chunker },
      });
    }
    return d;
  });
  if (!doc) return;
  // A new id suffix: this is a deliberate re-run, not a duplicate.
  await sendIngest({ documentId: doc.id, orgId: user.orgId, sha256: doc.sha256, chunker }, `-${Date.now()}`);
  revalidatePath(`/matters/${matterId}`);
}

/** D12: erase a document and everything derived from it, then show the receipt on the matter page. */
export async function eraseDocumentAction(matterId: string, documentId: string, form: FormData) {
  const user = await getCurrentUser();
  if (form.get("confirm") !== "on") return; // the checkbox is the "are you sure"
  const receipt = await eraseDocument(user, matterId, documentId, String(form.get("reason") ?? "").slice(0, 500));
  revalidatePath(`/matters/${matterId}`);
  redirect(`/matters/${matterId}?erased=${receipt.erasureId}`);
}

/** M11 step 2: confirm or reject a party role (lawyers and admins). */
export async function decidePartyRoleAction(matterId: string, roleId: string, decision: "confirmed" | "rejected") {
  const user = await getCurrentUser();
  await decidePartyRole(user, matterId, roleId, decision);
  revalidatePath(`/matters/${matterId}`);
}
