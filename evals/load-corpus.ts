/**
 * Load the practice corpus through the real pipeline (register -> Inngest -> ingest),
 * once per chunker, and wait until everything is embedded.
 *
 *   pnpm eval:load          (needs pnpm dev + docker compose up, and pnpm eval:prepare first)
 *
 * Idempotent: documents dedupe on SHA-256, and a chunk set that is already fully
 * embedded is not rebuilt.
 *
 *   data/cuad/txt/*.txt  -> "Contract corpus (CUAD practice set)", clause-v1 AND fixed-800
 *   data/DORA.html       -> "Cloud Vendor Onboarding (DORA Art. 30)", kind=regulation, clause-v1
 */
import "dotenv/config";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { and, eq, inArray, sql } from "drizzle-orm";
import { adminDb, schema } from "../src/server/db";
import type { Chunker } from "../src/server/ingest/chunk";
import { registerDocument, sendIngest } from "../src/server/ingest/register";
import { findUser } from "../src/server/security/scope";
import { SEED } from "../seed/ids";

const { matters, matterMembers, documents, chunks } = schema;
const TIMEOUT_MS = 15 * 60_000;

type Job = { documentId: string; title: string; sha256: string; chunker: Chunker };

async function ensureCorpusMatter() {
  const org = SEED.orgs.spree;
  await adminDb
    .insert(matters)
    .values({ id: SEED.matters.corpus, orgId: org, name: "Contract corpus (CUAD practice set)", clientRef: "EVAL-CUAD" })
    .onConflictDoNothing();
  await adminDb
    .insert(matterMembers)
    .values([
      { orgId: org, matterId: SEED.matters.corpus, userId: SEED.users.anna },
      { orgId: org, matterId: SEED.matters.corpus, userId: SEED.users.mira },
    ])
    .onConflictDoNothing();
}

/** Chunk set complete = has chunks, all embedded. */
async function setComplete(documentId: string, chunker: Chunker): Promise<boolean> {
  const [r] = await adminDb
    .select({ total: sql<number>`count(*)::int`, embedded: sql<number>`count(${chunks.embedding})::int` })
    .from(chunks)
    .where(and(eq(chunks.documentId, documentId), eq(chunks.chunker, chunker)));
  return r.total > 0 && r.total === r.embedded;
}

async function main() {
  const anna = await findUser(SEED.users.anna);
  if (!anna) throw new Error("Seed users missing. Run pnpm db:seed.");
  await ensureCorpusMatter();

  const inputs: { file: string; matterId: string; kind: "contract" | "regulation"; chunkers: Chunker[] }[] = [];
  for (const f of (await readdir("data/cuad/txt")).filter((f) => f.endsWith(".txt")).sort()) {
    inputs.push({ file: path.join("data/cuad/txt", f), matterId: SEED.matters.corpus, kind: "contract", chunkers: ["clause-v1", "fixed-800"] });
  }
  if (await stat("data/DORA.html").catch(() => null)) {
    inputs.push({ file: "data/DORA.html", matterId: SEED.matters.cloudVendor, kind: "regulation", chunkers: ["clause-v1"] });
  }

  const jobs: Job[] = [];
  for (const input of inputs) {
    const name = path.basename(input.file);
    const res = await registerDocument({
      user: anna,
      matterId: input.matterId,
      filename: name,
      buf: await readFile(input.file),
      title: input.kind === "regulation" ? "DORA – Regulation (EU) 2022/2554" : name.replace(/\.txt$/, ""),
      kind: input.kind,
      lang: "en",
      chunker: input.chunkers[0], // register queues the first chunker for new documents
    });
    if (res.status === "unsupported") continue;
    for (const [i, chunker] of input.chunkers.entries()) {
      if (await setComplete(res.documentId, chunker)) continue;
      if (!(res.status === "created" && i === 0)) {
        await sendIngest({ documentId: res.documentId, orgId: anna.orgId, sha256: res.sha256, chunker }, `-load-${Date.now()}`);
      }
      jobs.push({ documentId: res.documentId, title: res.title, sha256: res.sha256, chunker });
    }
    console.log(`${res.status.padEnd(9)} ${res.title.slice(0, 70)}`);
  }

  console.log(`\nWaiting for ${jobs.length} chunk set(s)…`);
  const started = Date.now();
  let pending = jobs;
  while (pending.length) {
    if (Date.now() - started > TIMEOUT_MS) throw new Error(`Timed out with ${pending.length} pending`);
    const failed = await adminDb
      .select({ id: documents.id, title: documents.title, error: documents.error })
      .from(documents)
      .where(and(inArray(documents.id, pending.map((j) => j.documentId)), eq(documents.status, "failed")));
    if (failed.length) {
      for (const f of failed) console.error(`FAILED ${f.title}: ${f.error}`);
      process.exit(1);
    }
    const still: Job[] = [];
    for (const j of pending) if (!(await setComplete(j.documentId, j.chunker))) still.push(j);
    if (still.length !== pending.length) console.log(`  ${jobs.length - still.length}/${jobs.length} done (${Math.round((Date.now() - started) / 1000)} s)`);
    pending = still;
    if (pending.length) await new Promise((r) => setTimeout(r, 2000));
  }

  const stats = await adminDb.execute(sql`
    select c.chunker, count(distinct c.document_id)::int as docs, count(*)::int as chunks,
           round(avg(c.token_estimate))::int as avg_tokens,
           round(100.0 * avg((c.section_path is not null and c.section_path <> 'Preamble')::int))::int as pct_with_section
    from chunks c join documents d on d.id = c.document_id
    where d.matter_id = ${SEED.matters.corpus}
    group by c.chunker order by c.chunker`);
  console.log("\nCorpus chunk sets:");
  console.table(stats);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
