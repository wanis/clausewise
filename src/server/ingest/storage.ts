/**
 * Original-file storage. Local disk for now; MinIO/S3 in prod.
 *
 * Layout: storage/<orgId>/<sha256><ext>
 * - Per org, not globally content-addressed: deleting an org (or honouring an
 *   erasure request) is `rm -r storage/<orgId>`, with no cross-tenant refcount.
 * - Same file in two matters of one org shares a blob; the DB rows are separate.
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

const ROOT = path.resolve(process.cwd(), "storage");

export function sha256(buf: Buffer): string {
  return createHash("sha256").update(buf).digest("hex");
}

export async function saveOriginal(orgId: string, hash: string, ext: string, buf: Buffer) {
  const dir = path.join(ROOT, orgId);
  await mkdir(dir, { recursive: true });
  const rel = path.join(orgId, `${hash}${ext}`);
  await writeFile(path.join(ROOT, rel), buf);
  return rel;
}

export async function readOriginal(rel: string): Promise<Buffer> {
  const full = path.resolve(ROOT, rel);
  if (!full.startsWith(ROOT + path.sep)) throw new Error("Invalid storage path");
  return readFile(full);
}

/** Erasure: remove one blob (same path guard as reads). */
export async function deleteOriginal(rel: string): Promise<void> {
  const full = path.resolve(ROOT, rel);
  if (!full.startsWith(ROOT + path.sep)) throw new Error("Invalid storage path");
  await rm(full, { force: true });
}
