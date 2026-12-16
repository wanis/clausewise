/**
 * pnpm eval: every suite, then a regression gate.
 *
 *   pnpm eval               retrieval (hybrid vs hybrid+Jev) + answers + extraction + review
 *   pnpm eval --skip answers,review
 *   pnpm eval --gate-only   no new runs; compare the latest two runs per suite
 *
 * Gate: each headline metric is compared with the previous run of its suite. A
 * drop larger than the tolerance fails the command (exit 1), so CI can block a
 * merge that makes retrieval, citations or extraction worse. Tolerances are
 * sized to the golden sets: with 48 questions, 1 question = 2 points, so a gate
 * tighter than ~5 points would fail on noise.
 */
import "dotenv/config";
import { spawnSync } from "node:child_process";
import { desc, eq } from "drizzle-orm";
import { adminDb, schema } from "../src/server/db";
import { HEADLINE_METRICS as METRICS } from "../src/server/evals/metrics";
import { mdTable } from "./lib";

const SUITES: Record<string, string[]> = {
  retrieval: ["eval:retrieval", "--only", "jev"],
  answers: ["eval:answers"],
  extraction: ["eval:extraction"],
  review: ["eval:review"],
};

async function main() {
  const skipArg = process.argv.indexOf("--skip");
  const skip = skipArg > -1 ? (process.argv[skipArg + 1] ?? "").split(",") : [];
  if (!process.argv.includes("--gate-only")) {
    for (const [suite, args] of Object.entries(SUITES)) {
      if (skip.includes(suite)) continue;
      console.log(`\n=== ${suite} ===`);
      const r = spawnSync("pnpm", ["-s", ...args], { stdio: "inherit" });
      if (r.status !== 0) {
        console.error(`${suite} eval failed to run`);
        process.exit(2);
      }
    }
  }

  const rows: Record<string, unknown>[] = [];
  let failed = 0;
  for (const m of METRICS) {
    const runs = await adminDb.select().from(schema.evalRuns).where(eq(schema.evalRuns.suite, m.suite)).orderBy(desc(schema.evalRuns.createdAt)).limit(2);
    const [cur, prev] = runs.map((r) => m.read(r.scores as Record<string, unknown>));
    const delta = cur != null && prev != null ? cur - prev : null;
    const regressed = delta != null && delta < -m.tolerance;
    if (regressed) failed++;
    rows.push({
      suite: m.suite,
      metric: m.name,
      current: cur == null ? "–" : cur.toFixed(3),
      previous: prev == null ? "–" : prev.toFixed(3),
      delta: delta == null ? "–" : (delta >= 0 ? "+" : "") + delta.toFixed(3),
      gate: delta == null ? "baseline" : regressed ? `FAIL (> ${m.tolerance})` : "ok",
      sha: runs[0]?.gitSha ?? "–",
    });
  }
  console.log("\n=== Regression gate (latest vs previous run per suite) ===");
  console.table(rows);
  if (process.argv.includes("--md")) console.log(mdTable(rows));
  if (failed) {
    console.error(`${failed} metric(s) regressed beyond tolerance.`);
    process.exit(1);
  }
  console.log("Gate passed.");
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(2); });
