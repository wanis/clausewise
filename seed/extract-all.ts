/**
 * (Re-)run extraction for every ready contract that has clause chunks, and wait.
 *   pnpm extract:all
 * New uploads are extracted automatically after ingest; this is for documents
 * ingested before M4, and for re-runs after changing prompts or schemas.
 */
import "dotenv/config";
import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { adminDb, schema } from "../src/server/db";
import { inngest } from "../src/server/jobs/client";

async function main() {
  const { documents, auditLog } = schema;
  const docs = await adminDb
    .select({ id: documents.id, orgId: documents.orgId, title: documents.title })
    .from(documents)
    .where(and(eq(documents.status, "ready"), ne(documents.kind, "regulation")));
  const started = new Date();
  const runId = Date.now();
  await inngest.send(docs.map((d) => ({ id: `extract-${d.id}-all-${runId}`, name: "document/ingested", data: { documentId: d.id, orgId: d.orgId } })));
  console.log(`Queued ${docs.length} document(s). Waiting…`);
  const ids = docs.map((d) => d.id);
  for (let t = 0; t < 600; t++) {
    const done = await adminDb
      .select({ id: auditLog.subjectId })
      .from(auditLog)
      .where(and(eq(auditLog.action, "document.extracted"), inArray(auditLog.subjectId, ids), sql`${auditLog.createdAt} >= ${started.toISOString()}`));
    process.stdout.write(`\r  ${done.length}/${docs.length} extracted`);
    if (done.length >= docs.length) break;
    await new Promise((r) => setTimeout(r, 3000));
  }
  const rows = await adminDb.execute(sql`
    select d.title, a.output from audit_log a join documents d on d.id = a.subject_id
    where a.action = 'document.extracted' and a.created_at >= ${started.toISOString()} order by d.title`);
  console.log("\n");
  console.table(rows.map((r) => ({ title: String(r.title).slice(0, 40), ...(r.output as object) })));
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
