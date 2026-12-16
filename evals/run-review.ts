/**
 * Review eval: do playbook reviews flag the known issues? (finding recall)
 *
 *   pnpm eval:review            score the latest finished review per labelled document
 *   pnpm eval:review --rerun    run fresh reviews first (needs pnpm dev + Inngest), then score
 *
 * Labels (evals/golden/review.jsonl) per rule: flag | ok | either. "flag" = a
 * lawyer would raise it (missing, deviates, needs judgement); "ok" = compliant or
 * fallback; "either" = arguable, excluded from scoring. The labels are a practice
 * set written by one person: a real team would have two lawyers label and
 * reconcile disagreements first.
 */
import "dotenv/config";
import { readFile } from "node:fs/promises";
import { and, desc, eq, inArray } from "drizzle-orm";
import { adminDb, schema } from "../src/server/db";
import { inngest } from "../src/server/jobs/client";
import { REVIEW_MODEL, REVIEW_VERSION } from "../src/server/review/prompts";
import { mdTable, pct, saveRun } from "./lib";

type Label = { document: string; playbook: string; labels: Record<string, "flag" | "ok" | "either"> };
const FLAGGED = new Set(["missing", "deviates", "needs_judgement"]);
const { documents, playbooks, reviews, findings, playbookRules } = schema;

async function target(l: Label) {
  const [doc] = await adminDb.select().from(documents).where(eq(documents.title, l.document));
  const [pb] = doc ? await adminDb.select().from(playbooks).where(and(eq(playbooks.key, l.playbook), eq(playbooks.orgId, doc.orgId))) : [];
  if (!doc || !pb) throw new Error(`Not found: ${l.document} / ${l.playbook}`);
  return { doc, pb };
}

async function rerun(labels: Label[]) {
  const started = new Date();
  const ids: string[] = [];
  for (const l of labels) {
    const { doc, pb } = await target(l);
    const [r] = await adminDb.insert(reviews).values({ orgId: doc.orgId, documentId: doc.id, playbookId: pb.id }).returning({ id: reviews.id });
    await inngest.send({ id: `review-${r.id}`, name: "review/requested", data: { reviewId: r.id, orgId: doc.orgId } });
    ids.push(r.id);
  }
  process.stdout.write("Waiting for reviews");
  for (let t = 0; t < 120; t++) {
    const rows = await adminDb.select({ status: reviews.status }).from(reviews).where(inArray(reviews.id, ids));
    if (rows.every((r) => r.status !== "running")) break;
    process.stdout.write(".");
    await new Promise((r) => setTimeout(r, 3000));
  }
  console.log(` done (${Math.round((Date.now() - started.getTime()) / 1000)} s)`);
}

async function main() {
  const labels = (await readFile("evals/golden/review.jsonl", "utf8")).trim().split("\n").map((l) => JSON.parse(l) as Label);
  if (process.argv.includes("--rerun")) await rerun(labels);

  const rows: { document: string; rule: string; expected: string; outcome: string; result: string }[] = [];
  for (const l of labels) {
    const { doc, pb } = await target(l);
    const [rv] = await adminDb.select().from(reviews)
      .where(and(eq(reviews.documentId, doc.id), eq(reviews.playbookId, pb.id), eq(reviews.status, "done")))
      .orderBy(desc(reviews.createdAt)).limit(1);
    if (!rv) throw new Error(`No finished review for ${l.document}; run with --rerun`);
    const fs = await adminDb.select({ outcome: findings.outcome, key: playbookRules.key }).from(findings)
      .innerJoin(playbookRules, eq(playbookRules.id, findings.ruleId)).where(eq(findings.reviewId, rv.id));
    for (const [rule, expected] of Object.entries(l.labels)) {
      const outcome = fs.find((f) => f.key === rule)?.outcome ?? "(no finding)";
      const flagged = FLAGGED.has(outcome);
      const result = expected === "either" ? "excluded" : expected === "flag" ? (flagged ? "TP" : "FN") : flagged ? "FP" : "TN";
      rows.push({ document: l.document.slice(0, 30), rule, expected, outcome, result });
    }
  }
  const n = (r: string) => rows.filter((x) => x.result === r).length;
  const tp = n("TP"), fp = n("FP"), fn = n("FN"), tn = n("TN");
  const summary = {
    flagRecall: tp + fn ? tp / (tp + fn) : 1,
    flagPrecision: tp + fp ? tp / (tp + fp) : 1,
    TP: tp, FP: fp, FN: fn, TN: tn, excluded: n("excluded"),
  };
  console.table(rows);
  console.log(`Flag recall ${pct(summary.flagRecall)} (${tp}/${tp + fn}), precision ${pct(summary.flagPrecision)} (${tp}/${tp + fp}), ${summary.excluded} arguable rules excluded`);
  const file = await saveRun(
    "review",
    { model: REVIEW_MODEL, version: REVIEW_VERSION, rerun: process.argv.includes("--rerun") },
    { summary, rows },
    `Flag recall **${pct(summary.flagRecall)}** (${tp}/${tp + fn}), precision **${pct(summary.flagPrecision)}** (${tp}/${tp + fp}). Labels: one person's practice set; ${summary.excluded} arguable rules excluded.\n\n${mdTable(rows)}`,
  );
  console.log(`Wrote ${file} and an eval_runs row.`);
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
