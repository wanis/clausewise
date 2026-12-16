/**
 * 🔴 D5 (second half): answer eval. Runs the real answer pipeline (pipeline.ts,
 * the same code as /api/chat) on:
 *   - 60 CUAD questions scoped to their contract: 48 with a lawyer-labelled span,
 *     12 where the lawyers labelled "not in this contract"
 *   - 8 hand-written Nimbus questions over the whole matter (contract + DORA),
 *     including multi-part and unanswerable ones
 *
 *   pnpm eval:answers
 *
 * Metrics
 *   abstention        answers when it should, says "not found" when it should
 *   citation precision  verified [n] markers / all [n] markers
 *   evidence hit      (CUAD) a verified citation contains the labelled span
 *   faithfulness      LLM judge: claims backed by the cited sources
 *   correctness       LLM judge vs reference: correct / incomplete / incorrect
 *   latency, tokens
 */
import "dotenv/config";
import { access, readFile, writeFile } from "node:fs/promises";
import { eq } from "drizzle-orm";
import { propagateAttributes } from "@langfuse/tracing";
import { adminDb, schema } from "../src/server/db";
import { answerOnce, CITATION_MODE, CONTEXT_MIN_RELEVANCE } from "../src/server/answer/pipeline";
import { answerWithTools } from "../src/server/answer/tool-loop";
import { GRAPH_EXPANSION } from "../src/server/graph/expand";
import { MODELS, PROMPT_VERSION } from "../src/server/answer/prompt";
import type { Scope } from "../src/server/retrieval/search.sql";
import { findUser } from "../src/server/security/scope";
import { flushTelemetry, initTelemetry, stage } from "../src/server/telemetry";
import { SEED } from "../seed/ids";
import { FAITHFULNESS_SCORE, judge, JUDGE_MODEL, JUDGE_VERSION, type Judgement } from "./judge";
import { mdTable, pct, percentile, pool, saveRun } from "./lib";
import type { GoldenCase } from "./prepare-cuad";

type Case = { id: string; set: "cuad" | "nimbus" | "graph" | "absence"; question: string; scope: Scope; answerable: boolean; reference: string; goldSpans: string[]; multiPart: boolean };
type Result = Case & {
  verdict: string;
  answered: boolean;
  markers: number;
  verifiedMarkers: number;
  evidenceHit: boolean | null;
  judgement: Judgement | null;
  totalMs: number;
  inputTokens: number;
  answer: string;
  citedSources: string[];
};

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

async function loadCases(): Promise<Case[]> {
  const docs = await adminDb.select({ id: schema.documents.id, filename: schema.documents.filename }).from(schema.documents).where(eq(schema.documents.matterId, SEED.matters.corpus));
  const byFile = new Map(docs.map((d) => [d.filename, d.id]));
  const cuad = (await readFile("evals/golden/retrieval.jsonl", "utf8")).trim().split("\n").map((l) => JSON.parse(l) as GoldenCase)
    .filter((c) => byFile.has(c.file))
    .map<Case>((c) => ({
      id: c.id, set: "cuad", question: c.question, scope: { kind: "document", documentId: byFile.get(c.file)! },
      answerable: c.answerable, reference: c.answers.join("\n"), goldSpans: c.answers, multiPart: false,
    }));
  const nimbus = (await readFile("evals/golden/answers-nimbus.jsonl", "utf8")).trim().split("\n").map((l) => JSON.parse(l))
    .map<Case>((c) => ({
      id: c.id, set: "nimbus", question: c.question, scope: { kind: "matter", matterId: SEED.matters.cloudVendor },
      answerable: c.answerable, reference: c.reference, goldSpans: [], multiPart: c.multiPart,
    }));
  if (SET === "absence") {
    // M11 step 4: questions the Nimbus agreement doesn't address (expect verified_absent), and
    // controls it does address in other words (an absence answer there is a false absence).
    return (await readFile("evals/golden/answers-absence.jsonl", "utf8")).trim().split("\n").map((l) => JSON.parse(l))
      .map<Case>((c) => ({
        id: c.id, set: "absence", question: c.question, scope: { kind: "matter", matterId: SEED.matters.cloudVendor },
        answerable: c.answerable, reference: c.reference, goldSpans: [], multiPart: false,
      }));
  }
  if (SET === "graph") {
    // M10: questions whose answer needs an exception, definition or referenced clause (answers-graph.jsonl).
    return (await readFile("evals/golden/answers-graph.jsonl", "utf8")).trim().split("\n").map((l) => JSON.parse(l))
      .map<Case>((c) => ({
        id: c.id, set: "graph", question: c.question,
        scope: c.matter ? { kind: "matter", matterId: SEED.matters[c.matter as keyof typeof SEED.matters] } : { kind: "document", documentId: byFile.get(c.file)! },
        answerable: true, reference: c.reference, goldSpans: [], multiPart: c.multiPart,
      }));
  }
  return [...cuad, ...nimbus];
}

/** --set graph: only the M10 graph questions, saved as their own suite (not part of the regression gate). */
/** --arm tools: the M11 tool loop instead of the fixed pipeline (same verification). */
const ARM = process.argv.includes("--arm") ? process.argv[process.argv.indexOf("--arm") + 1] : "fixed";
const SET = process.argv.includes("--set") ? process.argv[process.argv.indexOf("--set") + 1] : "main";

async function main() {
  initTelemetry();
  const anna = (await findUser(SEED.users.anna))!;
  const limitArg = process.argv.indexOf("--limit");
  const limit = limitArg > -1 ? Number(process.argv[limitArg + 1]) : null; // quick check: no eval_runs row
  const cases = (await loadCases()).slice(0, limit ?? undefined);
  console.log(`Running ${cases.length} cases (answer model ${MODELS.answer}, judge ${JUDGE_MODEL})…`);

  const results = await pool(cases, 4, (c) =>
    // One trace per case: a parent span, so every model call of the case nests under it.
    propagateAttributes({ traceName: "eval-answer", metadata: { caseId: c.id, set: c.set } }, () => stage("eval-answer", async (span): Promise<Result> => {
      const r = ARM === "tools" ? await answerWithTools(anna, c.question, c.scope) : await answerOnce(anna, c.question, c.scope);
      const answered = r.verdict === "verified" || r.verdict === "partially_verified";
      const markers = new Set(r.citations.map((x) => x.n));
      const verified = new Set(r.citations.filter((x) => x.verified).map((x) => x.n));
      const citedChunks = [...markers].map((n) => r.prepared.chunks[n - 1]).filter(Boolean);
      const verifiedChunks = [...verified].map((n) => r.prepared.chunks[n - 1]).filter(Boolean);
      const evidenceHit = c.goldSpans.length
        ? verifiedChunks.some((ch) => c.goldSpans.some((g) => norm(ch.text).includes(norm(g).slice(0, 60))))
        : null;
      const judgement = answered && c.answerable
        ? await judge({ question: c.question, answer: r.answer, citedSources: citedChunks.map((ch) => ch.text), reference: c.reference })
        : null;
      process.stdout.write(".");
      span.update({ input: { question: c.question }, output: { verdict: r.verdict, answer: r.answer.slice(0, 300) }, metadata: { caseId: c.id } });
      return {
        ...c, verdict: r.verdict, answered, markers: markers.size, verifiedMarkers: verified.size, evidenceHit, judgement,
        totalMs: r.totalMs, inputTokens: Number((r.usage as Record<string, number>).answerInputTokens ?? 0) + Number((r.usage as Record<string, number>).quoteInputTokens ?? 0),
        answer: r.answer, citedSources: citedChunks.map((ch) => ch.text),
      };
    }, "agent")),
  );
  console.log("\n");

  // Golden labels can be wrong. Disputed ones are reported separately, never silently relabelled.
  const disputes = new Map(
    (await readFile("evals/golden/label-disputes.jsonl", "utf8").catch(() => "")).trim().split("\n").filter(Boolean)
      .map((l) => JSON.parse(l) as { id: string; reason: string }).map((d) => [d.id, d.reason]),
  );
  const ans = results.filter((r) => r.answerable);
  const unans = results.filter((r) => !r.answerable);
  const unansUndisputed = unans.filter((r) => !disputes.has(r.id));
  const answered = results.filter((r) => r.answered);
  const judged = results.filter((r) => r.judgement);
  const share = (xs: Result[], f: (r: Result) => boolean) => (xs.length ? xs.filter(f).length / xs.length : 0);
  const markersTotal = answered.reduce((n, r) => n + r.markers, 0);

  const summary = {
    cases: results.length,
    abstentionAccuracy: share(results, (r) => r.answered === r.answerable),
    falseAbstention: share(ans, (r) => !r.answered),
    falseAnswer: share(unans, (r) => r.answered),
    falseAnswerUndisputed: share(unansUndisputed, (r) => r.answered),
    // M11: "no clause addresses X" is a confident claim; on an answerable question it is the worst error.
    absenceAnswer: share(unans, (r) => r.verdict === "verified_absent"),
    falseAbsence: share(ans, (r) => r.verdict === "verified_absent"),
    falseAbsenceUndisputed: share(ans.filter((r) => !disputes.has(r.id)), (r) => r.verdict === "verified_absent"),
    citationPrecision: markersTotal ? answered.reduce((n, r) => n + r.verifiedMarkers, 0) / markersTotal : 0,
    evidenceHit: share(ans.filter((r) => r.answered && r.evidenceHit !== null), (r) => r.evidenceHit === true),
    faithfulness: judged.length ? judged.reduce((s, r) => s + FAITHFULNESS_SCORE[r.judgement!.faithfulness], 0) / judged.length : 0,
    correct: share(judged, (r) => r.judgement!.correctness === "correct"),
    incomplete: share(judged, (r) => r.judgement!.correctness === "incomplete"),
    incorrect: share(judged, (r) => r.judgement!.correctness === "incorrect"),
    multiPartCorrect: share(judged.filter((r) => r.multiPart), (r) => r.judgement!.correctness === "correct"),
    latencyP50: percentile(results.map((r) => r.totalMs), 0.5),
    latencyP95: percentile(results.map((r) => r.totalMs), 0.95),
    tokensPerAnswer: Math.round(answered.reduce((n, r) => n + r.inputTokens, 0) / Math.max(1, answered.length)),
  };

  const table = [
    { metric: "Abstention accuracy (answer vs not-found correct)", value: pct(summary.abstentionAccuracy), n: results.length },
    { metric: "False abstention (answerable, said not found)", value: pct(summary.falseAbstention), n: ans.length },
    { metric: "False answer (unanswerable, answered anyway)", value: pct(summary.falseAnswer), n: unans.length },
    { metric: "  … excluding disputed labels (label-disputes.jsonl)", value: pct(summary.falseAnswerUndisputed), n: unansUndisputed.length },
    { metric: "Absence answer (unanswerable, said no clause addresses it)", value: pct(summary.absenceAnswer), n: unans.length },
    { metric: "FALSE ABSENCE (answerable, said no clause addresses it)", value: pct(summary.falseAbsence), n: ans.length },
    { metric: "  … excluding disputed labels", value: pct(summary.falseAbsenceUndisputed), n: ans.filter((r) => !disputes.has(r.id)).length },
    { metric: "Citation precision (verified / all markers)", value: pct(summary.citationPrecision), n: markersTotal },
    { metric: "Evidence hit (CUAD: verified citation contains the labelled span)", value: pct(summary.evidenceHit), n: ans.filter((r) => r.answered && r.evidenceHit !== null).length },
    { metric: "Faithfulness (judge, 0-1)", value: summary.faithfulness.toFixed(2), n: judged.length },
    { metric: "Correct / incomplete / incorrect (judge)", value: `${pct(summary.correct)} / ${pct(summary.incomplete)} / ${pct(summary.incorrect)}`, n: judged.length },
    { metric: "Multi-part questions fully correct (judge)", value: pct(summary.multiPartCorrect), n: judged.filter((r) => r.multiPart).length },
    { metric: "Latency p50 / p95 (end to end, no streaming)", value: `${summary.latencyP50} / ${summary.latencyP95} ms`, n: results.length },
    { metric: "Model input tokens per answer (answer + quotes)", value: summary.tokensPerAnswer, n: answered.length },
  ];
  console.table(table);

  const problems = results
    .filter((r) => r.answered !== r.answerable || (r.judgement && r.judgement.correctness !== "correct") || (r.judgement && r.judgement.faithfulness !== "all_supported"))
    .map((r) => ({
      id: r.id, verdict: r.verdict, expected: r.answerable ? "answer" : "not found", disputed: disputes.has(r.id) ? "label disputed" : "",
      judge: r.judgement ? `${r.judgement.faithfulness}, ${r.judgement.correctness}` : "",
      note: (r.judgement?.missing ?? r.judgement?.unsupportedClaims.join("; ") ?? "").slice(0, 160),
    }));
  console.log(`\nCases to look at: ${problems.length}`);
  console.table(problems.slice(0, 25));

  if (limit) {
    console.log(`--limit ${limit}: quick check, nothing saved.`);
    await flushTelemetry();
    process.exit(0);
  }

  // Judge calibration file: written once, then labelled by a human (never overwritten).
  const calFile = "evals/golden/judge-calibration.jsonl";
  const exists = await access(calFile).then(() => true, () => false);
  if (!exists && SET === "main") {
    const sample = judged.slice(0, 20).map((r) => ({
      id: r.id, question: r.question, answer: r.answer, citedSources: r.citedSources.map((s) => s.slice(0, 1500)), reference: r.reference,
      judge: { faithfulness: r.judgement!.faithfulness, correctness: r.judgement!.correctness },
      human: { faithfulness: null, correctness: null },
    }));
    await writeFile(calFile, sample.map((s) => JSON.stringify(s)).join("\n") + "\n");
    console.log(`\nWrote ${calFile}: label "human" in each line, then run pnpm eval:judge-agreement.`);
  }

  const file = await saveRun(
    SET === "graph" ? "answers-graph" : SET === "absence" ? "answers-absence" : "answers",
    { arm: ARM, answerModel: MODELS.answer, promptVersion: PROMPT_VERSION, citationMode: CITATION_MODE, contextMinRelevance: CONTEXT_MIN_RELEVANCE, graphExpansion: GRAPH_EXPANSION, judge: JUDGE_MODEL, judgeVersion: JUDGE_VERSION, cases: results.length },
    { summary, perCase: results.map(({ answer: _a, citedSources: _c, ...r }) => { void _a; void _c; return r; }) },
    `${results.length} questions: ${ans.length} answerable, ${unans.length} unanswerable. Answer model ${MODELS.answer}; judge ${JUDGE_MODEL} (${JUDGE_VERSION}, not yet human-calibrated).\n\n${mdTable(table)}\n\n## Cases to look at\n\n${mdTable(problems)}`,
  );
  console.log(`\nWrote ${file} and an eval_runs row.`);
  await flushTelemetry();
  process.exit(0);
}

main().catch(async (e) => {
  console.error(e);
  await flushTelemetry();
  process.exit(1);
});
