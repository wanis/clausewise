/**
 * 🟠 D13: what does it cost, and how long does it take? Measured, not estimated.
 *
 *   pnpm eval:cost --workload      run a controlled workload, then report on it
 *   pnpm eval:cost --since <ISO>   report on whatever ran since then
 *
 * Workload (real pipelines, real models):
 *   - re-ingest 6 CUAD contracts (4.8k to 12.6k tokens): parse, chunk, embed, then extraction
 *   - DORA Art. 30 review of 3 of them (15 rules)
 *   - 40 questions through the answer pipeline (CUAD + Nimbus golden questions)
 *
 * Report: everything is read back from Langfuse (Observations API v2). Every
 * model call is a generation with tokens and cost (OpenAI priced by Langfuse,
 * Jev by us, see src/server/cost.ts). Each cost is attributed to its nearest
 * pipeline stage span (ingest-embed, extract-*, review-*, answer, approval-propose),
 * and job traces are mapped to their document through the lineage index.
 */
import "dotenv/config";
import { readFile } from "node:fs/promises";
import { and, eq, gte, inArray } from "drizzle-orm";
import { adminDb, schema } from "../src/server/db";
import { answerOnce } from "../src/server/answer/pipeline";
import { sendIngest } from "../src/server/ingest/register";
import { inngest } from "../src/server/jobs/client";
import { findUser } from "../src/server/security/scope";
import { flushTelemetry, initTelemetry } from "../src/server/telemetry";
import { SEED } from "../seed/ids";
import { mdTable, percentile, pool, saveRun } from "./lib";

const WORKLOAD_DOCS = [
  "apollo-endosurgery-manufacturing-and-supply-agreement",
  "alliedesportsentertainmentinc-20190815-8-k-ex-10-34-11788308",
  "2themartcominc-19990826-10-12g-ex-10-10-6700288-ex-10-10-co-",
  "americanphysicianscapitalinc-03-31-2003-ex-10-26-agency-agre",
  "adianutrition-inc-04-01-2005-ex-10-d2-reseller-agreement",
  "americasshoppingmallinc-12-10-1999-ex-10-2-site-development-",
];
const REVIEWED = 3; // the first three get a DORA review
const QUESTIONS = 40;

const PIPELINE: Record<string, string> = {
  "ingest-embed": "ingest",
  "extract-key-terms": "extract",
  "extract-obligations": "extract",
  "build-graph": "extract",
  "review-classify": "review",
  "review-rules": "review",
  answer: "ask",
  "approval-propose": "agent",
};

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// --- workload ------------------------------------------------------------------

async function runWorkload() {
  const anna = (await findUser(SEED.users.anna))!;
  const docs = await adminDb.select().from(schema.documents)
    .where(and(eq(schema.documents.matterId, SEED.matters.corpus), inArray(schema.documents.title, WORKLOAD_DOCS)));
  const started = new Date();

  // 1. Ingest + extraction (extraction follows ingest automatically).
  console.log(`Re-ingesting ${docs.length} contracts…`);
  for (const d of docs) await sendIngest({ documentId: d.id, orgId: d.orgId, sha256: d.sha256, chunker: "clause-v1" }, `-cost-${Date.now()}`);
  for (let i = 0; i < 120; i++) {
    const done = await adminDb.select({ id: schema.auditLog.subjectId }).from(schema.auditLog)
      .where(and(eq(schema.auditLog.action, "document.extracted"), gte(schema.auditLog.createdAt, started), inArray(schema.auditLog.subjectId, docs.map((d) => d.id))));
    process.stdout.write(`\r  extracted ${new Set(done.map((r) => r.id)).size}/${docs.length}`);
    if (new Set(done.map((r) => r.id)).size === docs.length) break;
    await wait(5000);
  }

  // 2. Reviews.
  console.log(`\nReviewing ${REVIEWED} against DORA Art. 30…`);
  const [pb] = await adminDb.select().from(schema.playbooks).where(and(eq(schema.playbooks.key, "dora-art30"), eq(schema.playbooks.orgId, anna.orgId)));
  const reviewIds: string[] = [];
  for (const d of docs.slice(0, REVIEWED)) {
    const [rv] = await adminDb.insert(schema.reviews).values({ orgId: anna.orgId, documentId: d.id, playbookId: pb.id, createdBy: anna.id }).returning({ id: schema.reviews.id });
    await inngest.send({ id: `review-${rv.id}`, name: "review/requested", data: { reviewId: rv.id, orgId: anna.orgId } });
    reviewIds.push(rv.id);
  }
  for (let i = 0; i < 120; i++) {
    const rs = await adminDb.select({ status: schema.reviews.status }).from(schema.reviews).where(inArray(schema.reviews.id, reviewIds));
    if (rs.every((r) => r.status !== "running")) break;
    await wait(5000);
  }

  // 3. Questions (2 at a time, so latency isn't inflated by our own load).
  const byFile = new Map((await adminDb.select().from(schema.documents).where(eq(schema.documents.matterId, SEED.matters.corpus))).map((d) => [d.filename, d.id]));
  const cuad = (await readFile("evals/golden/retrieval.jsonl", "utf8")).trim().split("\n").map((l) => JSON.parse(l) as { question: string; file: string })
    .filter((c) => byFile.has(c.file)).map((c) => ({ question: c.question, scope: { kind: "document" as const, documentId: byFile.get(c.file)! } }));
  const nimbus = (await readFile("evals/golden/answers-nimbus.jsonl", "utf8")).trim().split("\n").map((l) => JSON.parse(l) as { question: string })
    .map((c) => ({ question: c.question, scope: { kind: "matter" as const, matterId: SEED.matters.cloudVendor } }));
  const qs = [...nimbus, ...cuad].slice(0, QUESTIONS);
  console.log(`Asking ${qs.length} questions…`);
  await pool(qs, 2, async (q) => {
    await answerOnce(anna, q.question, q.scope);
    process.stdout.write(".");
  });
  await flushTelemetry();
  console.log("\nWaiting 20 s for Langfuse ingestion…");
  await wait(20_000);
  return started;
}

// --- report ----------------------------------------------------------------------

type Obs = {
  id: string; traceId: string; parentObservationId: string | null; name: string; type: string;
  startTime: string; endTime: string | null; latency: number | null;
  totalCost: number | null; usageDetails: Record<string, number> | null;
};

async function observationsSince(since: Date): Promise<Obs[]> {
  const auth = Buffer.from(`${process.env.LANGFUSE_PUBLIC_KEY}:${process.env.LANGFUSE_SECRET_KEY}`).toString("base64");
  const seen = new Map<string, Obs>();
  // Newest first. Langfuse v4 stops handing out a cursor after 4 pages of 1,000,
  // so when a full page comes back without one, continue from its oldest start time.
  let cursor = "";
  let to = "";
  for (;;) {
    const qs = new URLSearchParams({ fromStartTime: since.toISOString(), limit: "1000", fields: "core,basic,usage" });
    if (cursor) qs.set("cursor", cursor);
    else if (to) qs.set("toStartTime", to);
    const res = await fetch(`${process.env.LANGFUSE_BASE_URL}/api/public/v2/observations?${qs}`, { headers: { authorization: `Basic ${auth}` } });
    if (!res.ok) throw new Error(`Langfuse ${res.status}: ${await res.text()}`);
    const body = (await res.json()) as { data: Obs[]; meta: { cursor?: string } };
    const before = seen.size;
    for (const o of body.data) seen.set(o.id, o);
    if (body.meta.cursor) cursor = body.meta.cursor;
    else if (body.data.length === 1000 && seen.size > before) {
      cursor = "";
      to = body.data[body.data.length - 1].startTime;
    } else break;
  }
  return [...seen.values()];
}

const usd = (n: number) => (n < 0.01 ? `$${n.toFixed(4)}` : `$${n.toFixed(3)}`);
const sec = (n: number) => `${n.toFixed(2)} s`;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

async function report(since: Date) {
  const obs = await observationsSince(since);
  const byId = new Map(obs.map((o) => [o.id, o]));
  console.log(`${obs.length} observations since ${since.toISOString()}`);

  // Nearest pipeline stage above an observation (or the stage of its trace when the parent chain is cut).
  const traceStage = new Map<string, Obs>();
  for (const o of obs) if (PIPELINE[o.name] && !traceStage.has(o.traceId)) traceStage.set(o.traceId, o);
  const stageOf = (o: Obs): Obs | undefined => {
    for (let p: Obs | undefined = o; p; p = p.parentObservationId ? byId.get(p.parentObservationId) : undefined) if (PIPELINE[p.name]) return p;
    return traceStage.get(o.traceId);
  };

  // Cost-bearing observations only (Langfuse sometimes shows a call twice: the priced one counts).
  type Agg = { cost: number; input: number; cached: number; output: number; byModel: Map<string, number> };
  const agg = new Map<string, Agg>(); // key: stage observation id
  for (const o of obs) {
    if (o.totalCost == null) continue;
    const s = stageOf(o);
    if (!s) continue;
    const a = agg.get(s.id) ?? { cost: 0, input: 0, cached: 0, output: 0, byModel: new Map() };
    a.cost += Number(o.totalCost);
    a.input += o.usageDetails?.input ?? 0;
    a.cached += o.usageDetails?.input_cached_tokens ?? 0;
    a.output += o.usageDetails?.output ?? 0;
    const model = o.name.replace(/^(chat|embeddings|jev) /, "");
    a.byModel.set(model, (a.byModel.get(model) ?? 0) + Number(o.totalCost));
    agg.set(s.id, a);
  }

  // Where the tokens go: per pipeline stage and model (calls, input tokens, cost).
  const breakdown = new Map<string, { calls: number; input: number; cost: number }>();
  for (const o of obs) {
    if (o.totalCost == null) continue;
    const s = stageOf(o);
    if (!s) continue;
    const k = `${s.name} | ${o.name.replace(/^(chat|embeddings|jev) /, "")}`;
    const b = breakdown.get(k) ?? { calls: 0, input: 0, cost: 0 };
    b.calls++;
    b.input += o.usageDetails?.input ?? 0;
    b.cost += Number(o.totalCost);
    breakdown.set(k, b);
  }
  const breakdownRows = [...breakdown.entries()].sort((a, b) => b[1].cost - a[1].cost).map(([k, b]) => {
    const [stage, model] = k.split(" | ");
    return { stage, model, calls: b.calls, "input tokens": b.input, "tokens/call": Math.round(b.input / b.calls), cost: usd(b.cost) };
  });

  // --- per document: ingest, extract, review -------------------------------------
  const traceIds = [...new Set(obs.map((o) => o.traceId))];
  const refs = traceIds.length ? await adminDb.select().from(schema.traceRefs).where(inArray(schema.traceRefs.traceId, traceIds)) : [];
  const docOfTrace = new Map(refs.map((r) => [r.traceId, r.documentId]));
  type DocRow = Record<"ingest" | "extract" | "review", { cost: number; startMs: number; endMs: number; input: number; cached: number }>;
  const perDoc = new Map<string, Partial<DocRow>>();
  const embedTokens = new Map<string, number>();
  for (const s of obs.filter((o) => PIPELINE[o.name] && ["ingest", "extract", "review"].includes(PIPELINE[o.name]))) {
    const doc = docOfTrace.get(s.traceId);
    if (!doc) continue;
    const p = PIPELINE[s.name] as keyof DocRow;
    const a = agg.get(s.id);
    const row = perDoc.get(doc) ?? {};
    const cur = row[p] ?? { cost: 0, startMs: Infinity, endMs: 0, input: 0, cached: 0 };
    cur.cost += a?.cost ?? 0;
    cur.input += a?.input ?? 0;
    cur.cached += a?.cached ?? 0;
    cur.startMs = Math.min(cur.startMs, Date.parse(s.startTime));
    cur.endMs = Math.max(cur.endMs, Date.parse(s.endTime ?? s.startTime));
    row[p] = cur;
    perDoc.set(doc, row);
    if (p === "ingest") embedTokens.set(doc, (embedTokens.get(doc) ?? 0) + (a?.input ?? 0));
  }
  const titles = new Map((await adminDb.select({ id: schema.documents.id, title: schema.documents.title }).from(schema.documents)
    .where(inArray(schema.documents.id, [...perDoc.keys()].length ? [...perDoc.keys()] : ["00000000-0000-0000-0000-000000000000"]))).map((d) => [d.id, d.title]));
  const docRows = [...perDoc.entries()].filter(([, r]) => r.ingest).map(([id, r]) => {
    const tokens = embedTokens.get(id) ?? 0;
    return {
      document: (titles.get(id) ?? id).slice(0, 40), tokens,
      ingest: usd(r.ingest?.cost ?? 0), extract: r.extract ? usd(r.extract.cost) : "–", review: r.review ? usd(r.review.cost) : "–",
      "extract wall": r.extract ? sec((r.extract.endMs - r.extract.startMs) / 1000) : "–",
      "review wall": r.review ? sec((r.review.endMs - r.review.startMs) / 1000) : "–",
      _tokens: tokens, _ingest: r.ingest?.cost ?? 0, _extract: r.extract?.cost ?? 0, _review: r.review?.cost,
    };
  });
  const totTok = sum(docRows.map((r) => r._tokens));
  const per1k = (k: "_ingest" | "_extract") => (totTok ? (sum(docRows.map((r) => r[k])) / totTok) * 1000 : 0);
  const reviewed = docRows.filter((r) => r._review != null);
  const reviewPerDoc = reviewed.length ? sum(reviewed.map((r) => r._review!)) / reviewed.length : 0;

  // --- per question: ask ---------------------------------------------------------
  const answers = obs.filter((o) => o.name === "answer");
  const childrenOf = new Map<string, Obs[]>();
  for (const o of obs) if (o.parentObservationId) childrenOf.set(o.parentObservationId, [...(childrenOf.get(o.parentObservationId) ?? []), o]);
  const stageName = (o: Obs) =>
    o.name.startsWith("embeddings") ? "embed query" : o.name === "hybrid-search" ? "SQL (hybrid)" : o.name.startsWith("jev ") ? "Jev re-rank"
      : o.name === "abstention-gate" ? "abstention gate" : o.name.startsWith("invoke_agent") || o.name.startsWith("chat ") ? "generate answer"
        : o.name === "verify-citations" ? "verify citations" : null;
  const lat = new Map<string, number[]>();
  const generated = answers.filter((a) => (childrenOf.get(a.id) ?? []).some((c) => stageName(c) === "generate answer"));
  const descendants = (id: string): Obs[] => (childrenOf.get(id) ?? []).flatMap((c) => [c, ...(c.name.startsWith("invoke_agent") || c.name === "verify-citations" ? [] : descendants(c.id))]);
  for (const a of answers) {
    const seen = new Set<string>();
    for (const c of descendants(a.id)) {
      const n = stageName(c);
      if (!n || seen.has(n) || c.latency == null) continue; // first one per stage (the priced embedding duplicate has no parent here)
      seen.add(n);
      lat.set(n, [...(lat.get(n) ?? []), c.latency]);
    }
    lat.set("total", [...(lat.get("total") ?? []), a.latency ?? 0]);
  }
  const askCost = answers.map((a) => agg.get(a.id)?.cost ?? 0);
  const genCost = generated.map((a) => agg.get(a.id)?.cost ?? 0);
  const askModels = new Map<string, number>();
  for (const a of answers) for (const [m, c] of agg.get(a.id)?.byModel ?? []) askModels.set(m, (askModels.get(m) ?? 0) + c);
  const order = ["embed query", "SQL (hybrid)", "Jev re-rank", "abstention gate", "generate answer", "verify citations", "total"];
  const latRows = order.filter((n) => lat.has(n)).map((n) => ({ stage: n, n: lat.get(n)!.length, p50: sec(percentile(lat.get(n)!, 0.5)), p95: sec(percentile(lat.get(n)!, 0.95)) }));

  // --- prompt caching ----------------------------------------------------------------
  const cacheRows = Object.entries(
    [...agg.entries()].reduce<Record<string, { input: number; cached: number }>>((acc, [id, a]) => {
      const p = PIPELINE[byId.get(id)!.name];
      acc[p] ??= { input: 0, cached: 0 };
      acc[p].input += a.input;
      acc[p].cached += a.cached;
      return acc;
    }, {}),
  ).map(([pipeline, v]) => ({ pipeline, "input tokens": v.input, "cached": v.cached, share: v.input ? `${Math.round((100 * v.cached) / v.input)}%` : "–" }));

  // --- back of the envelope (D13) ----------------------------------------------------
  const CONTRACT = 25_000;
  const envelope = {
    contractTokens: CONTRACT,
    ingestUsd: (per1k("_ingest") * CONTRACT) / 1000,
    extractUsd: (per1k("_extract") * CONTRACT) / 1000,
    reviewUsd: reviewPerDoc,
    questionP50Usd: percentile(genCost, 0.5),
    questionP95Usd: percentile(genCost, 0.95),
    questionP50S: percentile(lat.get("total") ?? [0], 0.5),
    questionP95S: percentile(lat.get("total") ?? [0], 0.95),
  };

  const md = [
    `Window: since ${since.toISOString()}. Prices: OpenAI from Langfuse's model table; Jev $0.042 per million input tokens (src/server/cost.ts).`,
    "",
    "## Per document (ingest → extraction → review)",
    mdTable(docRows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !k.startsWith("_"))))),
    "",
    `Per 1,000 contract tokens: ingest ${usd(per1k("_ingest"))}, extraction ${usd(per1k("_extract"))}. DORA review (15 rules), mean per contract: ${usd(reviewPerDoc)} (scales with the rule count more than with contract length).`,
    "",
    "## Per question",
    `${answers.length} questions, ${generated.length} answered (the rest abstained before generation). Cost of an answered question: p50 ${usd(envelope.questionP50Usd)}, p95 ${usd(envelope.questionP95Usd)}; all questions: mean ${usd(sum(askCost) / (askCost.length || 1))}.`,
    `Cost by model: ${[...askModels.entries()].map(([m, c]) => `${m} ${Math.round((100 * c) / (sum(askCost) || 1))}%`).join(", ")}.`,
    "",
    mdTable(latRows),
    "",
    "## Where the tokens go (stage × model)",
    mdTable(breakdownRows),
    "",
    "## Prompt caching (OpenAI caches prompt prefixes ≥ 1,024 tokens automatically)",
    mdTable(cacheRows),
    "",
    "## Back of the envelope",
    `A ${CONTRACT.toLocaleString("en")}-token contract (~40 pages): ingest ${usd(envelope.ingestUsd)} + extraction ${usd(envelope.extractUsd)} + DORA review ${usd(envelope.reviewUsd)} = **${usd(envelope.ingestUsd + envelope.extractUsd + envelope.reviewUsd)}**. A question: **${usd(envelope.questionP50Usd)}** (p50), p95 latency **${sec(envelope.questionP95S)}** (p50 ${sec(envelope.questionP50S)}).`,
  ].join("\n");
  console.log(`\n${md}`);
  const file = await saveRun("cost", { since: since.toISOString(), questions: answers.length, documents: docRows.length }, envelope, md);
  console.log(`\nSaved ${file}`);
}

async function main() {
  initTelemetry();
  const sinceArg = process.argv.indexOf("--since");
  const since = process.argv.includes("--workload")
    ? await runWorkload()
    : new Date(sinceArg > -1 ? process.argv[sinceArg + 1] : Date.now() - 3600_000);
  await report(since);
  process.exit(0);
}

main().catch(async (e) => {
  console.error(e);
  await flushTelemetry();
  process.exit(1);
});
