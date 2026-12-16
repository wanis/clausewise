/**
 * M11: the context eval set (evals/golden/answers-context.jsonl, 30 questions, labelled by
 * Claude, human check pending). Categories: party alias, absence, absence control,
 * applicability, contract x regulation, calculation.
 *
 * Unlike run-answers (answered vs not found), every case ends in ONE outcome:
 *
 *   expect "answer":  correct | incomplete | incorrect (judge) | not found | unsupported
 *                     | FALSE ABSENCE (said no clause addresses it: the worst outcome)
 *   expect "absent":  absent (verified_absent, code-written)
 *                     | says not stated (an answer the judge scores correct against
 *                       "the document doesn't address it", e.g. "not stated; clause X only…")
 *                     | incorrect (invented a term) | not found | unsupported
 *
 *   pnpm tsx evals/run-context.ts [--set amendment] [--label x]     MATTER_CONTEXT=0 for the pre-M11 arm
 */
import "dotenv/config";
import { readFile } from "node:fs/promises";
import { and, eq } from "drizzle-orm";
import { propagateAttributes } from "@langfuse/tracing";
import { adminDb, schema } from "../src/server/db";
import { answerOnce, MATTER_CONTEXT } from "../src/server/answer/pipeline";
import { answerWithTools } from "../src/server/answer/tool-loop";
import { GRAPH_EXPANSION } from "../src/server/graph/expand";
import { MODELS, PROMPT_VERSION } from "../src/server/answer/prompt";
import type { Scope } from "../src/server/retrieval/search.sql";
import { findUser } from "../src/server/security/scope";
import { flushTelemetry, initTelemetry, stage } from "../src/server/telemetry";
import { SEED } from "../seed/ids";
import { judge, JUDGE_MODEL, JUDGE_VERSION } from "./judge";
import { mdTable, pct, percentile, pool, saveRun } from "./lib";

type Case = { id: string; category: string; scope: string; question: string; expect: "answer" | "absent"; reference: string };
type Outcome = "correct" | "absent" | "says not stated" | "incomplete" | "incorrect" | "not found" | "unsupported" | "FALSE ABSENCE";
const GOOD: Outcome[] = ["correct", "absent", "says not stated"];

async function main() {
  initTelemetry();
  const anna = (await findUser(SEED.users.anna))!;
  const JUDGES = process.argv.includes("--judges") ? process.argv[process.argv.indexOf("--judges") + 1].split(",") : [JUDGE_MODEL];
  const ARM = process.argv.includes("--arm") ? process.argv[process.argv.indexOf("--arm") + 1] : "fixed"; // M11 arm B: "tools"
  const set = process.argv.includes("--set") ? process.argv[process.argv.indexOf("--set") + 1] : "context";
  const cases = (await readFile(`evals/golden/answers-${set}.jsonl`, "utf8")).trim().split("\n").map((l) => JSON.parse(l) as Case);
  const scopeOf = async (s: string): Promise<Scope> => {
    if (s in SEED.matters) return { kind: "matter", matterId: SEED.matters[s as keyof typeof SEED.matters] };
    if (s === "amendment-base") {
      // The base agreement in the amendment matter (the question is scoped to it, not to the amendment).
      const [d] = await adminDb.select({ id: schema.documents.id }).from(schema.documents)
        .where(and(eq(schema.documents.matterId, SEED.matters.amendment), eq(schema.documents.title, "Nimbus Cloud Services Agreement")));
      return { kind: "document", documentId: d.id };
    }
    const [d] = await adminDb.select({ id: schema.documents.id }).from(schema.documents).where(and(eq(schema.documents.matterId, SEED.matters.corpus), eq(schema.documents.filename, s)));
    return { kind: "document", documentId: d.id };
  };
  console.log(`${set} set: ${cases.length} cases, arm ${ARM}, M11 layers ${MATTER_CONTEXT ? "ON" : "OFF"}, graph ${GRAPH_EXPANSION ? "on" : "off"}`);

  const results = await pool(cases, 4, (c) =>
    propagateAttributes({ traceName: "eval-context", metadata: { caseId: c.id } }, () => stage("eval-context", async (span) => {
      const r = ARM === "tools" ? await answerWithTools(anna, c.question, await scopeOf(c.scope)) : await answerOnce(anna, c.question, await scopeOf(c.scope));
      const u = r.usage as Record<string, number | undefined>;
      const tokens = Number(u.answerInputTokens ?? 0) + Number(u.quoteInputTokens ?? 0);
      const cited = [...new Set(r.citations.map((x) => x.n))].map((n) => r.prepared.chunks[n - 1]?.text).filter(Boolean) as string[];
      const markers = new Set(r.citations.map((x) => x.n)).size;
      const verifiedMarkers = new Set(r.citations.filter((x) => x.verified).map((x) => x.n)).size;
      let outcome: Outcome | undefined;
      let note = "";
      if (r.verdict === "verified_absent") outcome = c.expect === "absent" ? "absent" : "FALSE ABSENCE";
      else if (r.verdict === "not_found") outcome = "not found";
      else if (r.verdict === "unsupported") outcome = "unsupported";
      const toOutcome = (correctness: string): Outcome =>
        correctness === "correct" ? (c.expect === "absent" ? "says not stated" : "correct") : correctness === "incomplete" && c.expect === "answer" ? "incomplete" : correctness === "incomplete" ? "says not stated" : "incorrect";
      // --judges a,b: the SAME answer graded by each judge (the first one sets `outcome`).
      const byJudge: Record<string, Outcome> = {};
      if (!["verified_absent", "not_found", "unsupported"].includes(r.verdict)) {
        const js = await Promise.all(JUDGES.map((m) => judge({ question: c.question, answer: r.answer, citedSources: cited, reference: c.reference }, m)));
        js.forEach((j, i) => { byJudge[JUDGES[i]] = toOutcome(j.correctness); });
        note = (js[0].missing ?? js[0].unsupportedClaims.join("; ") ?? "").slice(0, 160);
        outcome = byJudge[JUDGES[0]];
      }
      for (const m of JUDGES) byJudge[m] ??= outcome!; // verdicts decided in code are the same for every judge
      process.stdout.write(".");
      span.update({ input: { question: c.question }, output: { outcome, verdict: r.verdict, answer: r.answer.slice(0, 400) }, metadata: { caseId: c.id } });
      return { ...c, outcome: outcome!, byJudge, verdict: r.verdict, totalMs: r.totalMs, markers, verifiedMarkers, note, type: r.prepared.analysis.type, subject: r.prepared.analysis.subject?.name ?? null, tokens, steps: Number(u.steps ?? 1), tools: ((r.prepared as { tools?: string[] }).tools ?? []).join(" ") };
    }, "agent")),
  );
  console.log("\n");

  const count = (xs: typeof results, o: Outcome) => xs.filter((r) => r.outcome === o).length;
  const outcomes: Outcome[] = ["correct", "absent", "says not stated", "incomplete", "incorrect", "not found", "unsupported", "FALSE ABSENCE"];
  const overall = outcomes.map((o) => ({ outcome: o, n: count(results, o), share: pct(count(results, o) / results.length) }));
  const categories = [...new Set(cases.map((c) => c.category))];
  const byCategory = categories.map((cat) => {
    const xs = results.filter((r) => r.category === cat);
    return { category: cat, n: xs.length, good: xs.filter((r) => GOOD.includes(r.outcome)).length, outcomes: outcomes.filter((o) => count(xs, o)).map((o) => `${o} ${count(xs, o)}`).join(", ") };
  });
  const markers = results.reduce((n, r) => n + r.markers, 0);
  const summary = {
    good: results.filter((r) => GOOD.includes(r.outcome)).length,
    falseAbsence: count(results, "FALSE ABSENCE"),
    incorrect: count(results, "incorrect"),
    citationPrecision: markers ? results.reduce((n, r) => n + r.verifiedMarkers, 0) / markers : 0,
    latencyP50: percentile(results.map((r) => r.totalMs), 0.5),
    latencyP95: percentile(results.map((r) => r.totalMs), 0.95),
    tokensPerAnswer: Math.round(results.reduce((n, r) => n + r.tokens, 0) / results.length),
    stepsPerAnswer: Math.round((10 * results.reduce((n, r) => n + r.steps, 0)) / results.length) / 10,
  };
  const headline = `Good outcomes ${summary.good}/${results.length} · FALSE ABSENCE ${summary.falseAbsence} · incorrect ${summary.incorrect} · citation precision ${pct(summary.citationPrecision)} (${markers} markers) · p50/p95 ${summary.latencyP50}/${summary.latencyP95} ms · ${summary.tokensPerAnswer} LLM input tokens/answer · ${summary.stepsPerAnswer} steps`;
  const perCase = results.map((r) => ({ id: r.id, outcome: r.outcome, verdict: r.verdict, type: r.type ?? "", subject: r.subject ?? "", tools: r.tools, note: r.note }));
  // Judge agreement on the same answers (only when --judges gives more than one).
  let judgesMd = "";
  if (JUDGES.length > 1) {
    const goodBy = (m: string) => results.filter((r) => GOOD.includes(r.byJudge[m])).length;
    const judged = results.filter((r) => !["verified_absent", "not_found", "unsupported"].includes(r.verdict));
    const disagree = judged.filter((r) => new Set(JUDGES.map((m) => r.byJudge[m])).size > 1);
    const lines = JUDGES.map((m) => `${m}: good ${goodBy(m)}/${results.length}, ${outcomes.filter((o) => results.some((r) => r.byJudge[m] === o)).map((o) => `${o} ${results.filter((r) => r.byJudge[m] === o).length}`).join(", ")}`);
    judgesMd = `\n\n## Judges on the same answers\n\n${lines.map((l) => `- ${l}`).join("\n")}\n- agree on ${judged.length - disagree.length}/${judged.length} judged answers\n\n${mdTable(disagree.map((r) => ({ id: r.id, ...Object.fromEntries(JUDGES.map((m) => [m, r.byJudge[m]])) })))}`;
    console.log(judgesMd);
  }
  console.log(headline);
  console.table(byCategory);
  console.table(perCase.filter((r) => !GOOD.includes(r.outcome as Outcome)));

  const file = await saveRun(
    `answers-${set}`,
    { arm: ARM, matterContext: MATTER_CONTEXT, graphExpansion: GRAPH_EXPANSION, answerModel: MODELS.answer, promptVersion: PROMPT_VERSION, judge: JUDGES.join(","), judgeVersion: JUDGE_VERSION, cases: results.length },
    { summary, overall, byCategory, perCase },
    `Arm ${ARM}, M11 layers ${MATTER_CONTEXT ? "on" : "off"}, graph ${GRAPH_EXPANSION ? "on" : "off"}.\n\n${headline}\n\n${mdTable(overall)}\n\n${mdTable(byCategory)}${judgesMd}\n\n## Every case\n\n${mdTable(perCase)}`,
  );
  console.log(`Wrote ${file}`);
  await flushTelemetry();
  process.exit(0);
}
main();
