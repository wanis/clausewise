/**
 * Edge precision (M10): draw a stratified sample of clause edges for labelling.
 *   pnpm tsx evals/sample-edges.ts > evals/golden/edges-sample.jsonl   (then fill in "correct")
 *   pnpm tsx evals/sample-edges.ts --score                              precision per type
 * A label is about the edge, not the contract: is dst really the section/definition the
 * evidence points to, and for `excepts`, does one provision really limit the other?
 */
import "dotenv/config";
import { readFile } from "node:fs/promises";
import { sql } from "drizzle-orm";
import { adminDb } from "../src/server/db";

const PER_TYPE = 12;

async function sample() {
  for (const t of ["excepts", "references", "defines"]) {
    const rows = await adminDb.execute(sql`
      SELECT e.type, e.label, e.confidence, e.method, d.title AS document, s.section_path AS src, dc.section_path AS dst,
             e.evidence, left(dc.text, 400) AS dst_start, e.src_chunk_id, e.dst_chunk_id
      FROM clause_edges e JOIN chunks s ON s.id = e.src_chunk_id JOIN chunks dc ON dc.id = e.dst_chunk_id
      JOIN documents d ON d.id = e.document_id
      WHERE e.type = ${t} ORDER BY md5(e.src_chunk_id::text || e.dst_chunk_id::text) LIMIT ${PER_TYPE}`);
    for (const r of rows) console.log(JSON.stringify({ ...r, correct: null, note: "" }));
  }
  process.exit(0);
}

async function score() {
  const rows = (await readFile("evals/golden/edges-sample.jsonl", "utf8")).trim().split("\n").map((l) => JSON.parse(l) as { type: string; correct: boolean | null });
  for (const t of ["excepts", "references", "defines"]) {
    const labelled = rows.filter((r) => r.type === t && r.correct != null);
    const ok = labelled.filter((r) => r.correct).length;
    console.log(`${t.padEnd(11)} precision ${labelled.length ? Math.round((100 * ok) / labelled.length) : "–"}%  (${ok}/${labelled.length})`);
  }
  process.exit(0);
}

(process.argv.includes("--score") ? score : sample)();
