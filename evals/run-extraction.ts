/**
 * 🔴 D6 eval: key-term extraction vs CUAD lawyer labels, field by field.
 *
 *   pnpm eval:extraction        (after pnpm extract:all)
 *
 * Per (contract, CUAD category):
 *   gold present?        CUAD has a labelled span
 *   predicted present?   we stored a value for any mapped key term
 *   correct?             our evidence quote overlaps a labelled span
 *                        (one contains the other's first 40 characters, or
 *                         word overlap >= 50% of the shorter one)
 *
 *   TP  present + correct          FN  gold present, nothing predicted
 *   FP  predicted, gold absent     FP+FN  predicted, but from the wrong place
 *
 * Definition alignment (reported next to the raw score, never instead of it):
 * CUAD's "Notice Period To Terminate Renewal" is only notice to stop a renewal.
 * Our noticePeriod also captures termination notice and records which in
 * `appliesTo`, so the aligned score counts only non_renewal / both.
 *
 * Plus the D6 question that matters for trust: how precise are the values our
 * checks marked "verified" vs those left "proposed"? If verified is much more
 * precise, the review queue is doing its job.
 */
import "dotenv/config";
import { execSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { eq, inArray } from "drizzle-orm";
import { adminDb, schema } from "../src/server/db";
import { EXTRACTOR_VERSION } from "../src/server/extract/schemas";
import { SEED } from "../seed/ids";
import type { ExtractionCase } from "./prepare-cuad";

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const words = (s: string) => new Set(norm(s).split(" ").filter((w) => w.length > 1));

function overlaps(quote: string, gold: string): boolean {
  const q = norm(quote);
  const g = norm(gold);
  if (!q || !g) return false;
  if (q.includes(g.slice(0, 40)) || g.includes(q.slice(0, 40))) return true;
  const a = words(quote);
  const b = words(gold);
  const inter = [...a].filter((w) => b.has(w)).length;
  return inter / Math.min(a.size, b.size) >= 0.5;
}

type Outcome = "TP" | "FP" | "FN" | "TN" | "WRONG";

async function main() {
  const cases = (await readFile("evals/golden/extraction.jsonl", "utf8")).trim().split("\n").map((l) => JSON.parse(l) as ExtractionCase);
  const docs = await adminDb
    .select({ id: schema.documents.id, filename: schema.documents.filename })
    .from(schema.documents)
    .where(eq(schema.documents.matterId, SEED.matters.corpus));
  const docByFile = new Map(docs.map((d) => [d.filename, d.id]));
  const terms = await adminDb
    .select()
    .from(schema.keyTerms)
    .where(inArray(schema.keyTerms.documentId, docs.map((d) => d.id)));

  const evaluate = (aligned: boolean) => {
  const results: { category: string; outcome: Outcome; status: string | null }[] = [];
  for (const c of cases) {
    const docId = docByFile.get(c.file);
    if (!docId) continue;
    const predicted = terms.filter(
      (t) =>
        t.documentId === docId &&
        c.terms.includes(t.term) &&
        t.value &&
        (!aligned || t.term !== "noticePeriod" || ["non_renewal", "both"].includes(String((t.normalized as Record<string, unknown>)?.appliesTo))),
    );
    const goldPresent = c.answers.length > 0;
    const status = predicted.find((p) => p.status === "verified")?.status ?? predicted[0]?.status ?? null;
    let outcome: Outcome;
    if (!predicted.length) outcome = goldPresent ? "FN" : "TN";
    else if (!goldPresent) outcome = "FP";
    else outcome = predicted.some((p) => p.evidenceQuote && c.answers.some((g) => overlaps(p.evidenceQuote!, g))) ? "TP" : "WRONG";
    results.push({ category: c.category, outcome, status });
  }
  return results;
  };
  const results = evaluate(true);
  const raw = evaluate(false);

  const score = (rs: typeof results) => {
    const n = (o: Outcome) => rs.filter((r) => r.outcome === o).length;
    const tp = n("TP");
    const fp = n("FP") + n("WRONG");
    const fn = n("FN") + n("WRONG");
    const p = tp + fp ? tp / (tp + fp) : 1;
    const r = tp + fn ? tp / (tp + fn) : 1;
    return { TP: tp, FP: n("FP"), WRONG: n("WRONG"), FN: n("FN"), TN: n("TN"), precision: p.toFixed(2), recall: r.toFixed(2), F1: (p + r ? (2 * p * r) / (p + r) : 0).toFixed(2) };
  };

  const byCategory = [...new Set(results.map((r) => r.category))].map((cat) => ({ category: cat, ...score(results.filter((r) => r.category === cat)) }));
  const overall = { category: "ALL (aligned)", ...score(results) };
  const overallRaw = { category: "ALL (raw, no alignment)", ...score(raw) };
  const noticeRaw = { category: "Notice Period (raw)", ...score(raw.filter((r) => r.category === "Notice Period To Terminate Renewal")) };
  console.table([...byCategory, noticeRaw, overall, overallRaw]);

  // Trust: precision of what the checks marked verified vs proposed.
  const predictedRows = results.filter((r) => r.outcome !== "FN" && r.outcome !== "TN");
  const gate = (["verified", "proposed"] as const).map((s) => {
    const rs = predictedRows.filter((r) => r.status === s);
    const tp = rs.filter((r) => r.outcome === "TP").length;
    return { status: s, predictions: rs.length, correct: tp, precision: rs.length ? (tp / rs.length).toFixed(2) : "–" };
  });
  console.table(gate);

  const gitSha = execSync("git rev-parse --short HEAD").toString().trim();
  await adminDb.insert(schema.evalRuns).values({
    suite: "extraction",
    gitSha,
    config: { extractor: EXTRACTOR_VERSION, cases: results.length, overlap: "first40 or 50% words" },
    scores: { overall, overallRaw, byCategory, gate },
  });
  await mkdir("evals/results", { recursive: true });
  const date = new Date().toISOString().slice(0, 10);
  const table = (rows: Record<string, unknown>[]) => {
    const cols = Object.keys(rows[0]);
    return [`| ${cols.join(" | ")} |`, `|${cols.map(() => "---").join("|")}|`, ...rows.map((r) => `| ${cols.map((c) => r[c]).join(" | ")} |`)].join("\n");
  };
  await writeFile(
    `evals/results/extraction-${date}.md`,
    `# Key-term extraction eval ${date} (${gitSha}, ${EXTRACTOR_VERSION})\n\n${results.length} (contract, category) pairs from 12 CUAD contracts. Correct = our evidence quote overlaps the lawyers' span.\n\n${table([...byCategory, noticeRaw, overall, overallRaw])}\n\n## Verified vs proposed\n\n${table(gate)}\n`,
  );
  console.log(`\nWrote evals/results/extraction-${date}.md and an eval_runs row.`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
