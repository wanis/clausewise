/**
 * Build the clause graph (M10) for every contract that has clause chunks.
 *   pnpm graph:build              all contracts
 *   pnpm graph:build --show 15    also print a sample of edges per type
 * New uploads get it automatically (a step in the extraction job).
 */
import "dotenv/config";
import { eq, sql } from "drizzle-orm";
import { adminDb, schema } from "../src/server/db";
import { buildGraph } from "../src/server/graph/build";
import { flushTelemetry, initTelemetry } from "../src/server/telemetry";

async function main() {
  initTelemetry();
  const docs = await adminDb.select({ id: schema.documents.id, orgId: schema.documents.orgId, title: schema.documents.title })
    .from(schema.documents).where(eq(schema.documents.kind, "contract"));
  const totals = { references: 0, excepts: 0, defines: 0, jevChecked: 0 };
  for (const d of docs) {
    const r = await buildGraph(d.orgId, d.id);
    if (!r.chunks) continue;
    for (const k of Object.keys(totals) as (keyof typeof totals)[]) totals[k] += r[k];
    console.log(`${d.title.slice(0, 50).padEnd(50)} chunks ${String(r.chunks).padStart(3)}  refs ${r.references}  excepts ${r.excepts} (${r.jevChecked} checked)  defines ${r.defines}`);
  }
  console.log("\nTotal", totals);
  const show = process.argv.indexOf("--show");
  if (show > -1) {
    const n = Number(process.argv[show + 1] ?? 10);
    for (const t of ["excepts", "references", "defines"]) {
      const rows = await adminDb.execute(sql`
        select e.label, e.confidence, e.evidence, s.section_path src, d.section_path dst
        from clause_edges e join chunks s on s.id = e.src_chunk_id join chunks d on d.id = e.dst_chunk_id
        where e.type = ${t} order by random() limit ${n}`);
      console.log(`\n--- ${t} ---`);
      for (const r of rows) console.log(`${r.label} (${Number(r.confidence).toFixed(2)}) | ${String(r.src).slice(-40)} -> ${String(r.dst).slice(-40)}\n   ${String(r.evidence).slice(0, 200)}`);
    }
  }
  await flushTelemetry();
  process.exit(0);
}
main();
