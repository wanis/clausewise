/**
 * 🔴 D5 (first half): retrieval eval. Measures retrieval on its own, before any
 * LLM is involved. Most "the model got it wrong" bugs are retrieval bugs.
 *
 *   pnpm eval:retrieval
 *
 * For every answerable golden case (question + lawyer-labelled span from CUAD),
 * scoped to its own contract, for every chunker x mode:
 *   hit@k   the labelled span appears in one of the top k chunks
 *           (= recall@k here: each case has one relevant clause)
 *   MRR@10  1 / rank of the first hit, averaged (rewards ranking it high)
 *   ctx@5   avg tokens in the top 5: what the LLM would have to read (cost!)
 *   hit@2k  span found within the first 2,000 tokens of results. hit@k is unfair
 *           between chunkers: an 800-token chunk covers more text than a 300-token
 *           one, so it "hits" more often at the same k. A fixed token budget is
 *           the comparison that matters, because the budget is what the LLM pays for.
 *
 * A chunk "contains" the span if it contains the span's first 60 characters,
 * after lower-casing and collapsing whitespace. Text matching instead of chunk
 * ids lets one golden set grade any chunker.
 *
 * Writes a row to eval_runs (git SHA + config + scores) and a markdown report
 * to evals/results/.
 */
import "dotenv/config";
import { execSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { and, eq } from "drizzle-orm";
import { adminDb, schema } from "../src/server/db";
import type { Chunker } from "../src/server/ingest/chunk";
import { EMBEDDING_MODEL, embedTexts } from "../src/server/ingest/embed";
import { buildJevRequest, RERANK_MODELS, RERANKERS, rerankerConfigured, type Reranker } from "../src/server/retrieval/rerank";
import { retrieve } from "../src/server/retrieval/retrieve";
import type { SearchMode } from "../src/server/retrieval/search.sql";
import { findUser } from "../src/server/security/scope";
import { SEED } from "../seed/ids";
import type { GoldenCase } from "./prepare-cuad";

const K = 10;
const PREFIX = 60;
const BUDGET = 2000;
// Cohere trial keys allow ~10 re-rank calls per minute. Production keys: set RERANK_RPM higher.
// Jev limits are per organisation (tokens/s, requests/s) and the SDK retries 429s itself.
const RERANK_RPM = Number(process.env.RERANK_RPM ?? 10);
let lastRerankAt = 0;
async function throttleRerank() {
  const wait = lastRerankAt + 60_000 / RERANK_RPM - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastRerankAt = Date.now();
}

type Config = { chunker: Chunker; mode: SearchMode; rerank: Reranker | null };

// `pnpm eval:retrieval --only jev` runs only configs whose label contains "jev"
// (plus plain hybrid, the baseline every re-ranker is compared against).
const onlyArg = process.argv.indexOf("--only");
const ONLY = onlyArg > -1 ? (process.argv[onlyArg + 1] ?? "").split(",").filter(Boolean) : [];
type CaseResult = {
  id: string;
  category: string;
  rank: number | null;
  inBudget: boolean;
  ctx5: number;
  sqlMs: number;
  rerankMs: number;
  rerankTokens: number;
};

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

function firstHit(results: { text: string }[], answers: string[]): number | null {
  const needles = answers.map((a) => norm(a).slice(0, PREFIX));
  const i = results.findIndex((r) => {
    const hay = norm(r.text);
    return needles.some((n) => hay.includes(n));
  });
  return i === -1 ? null : i + 1;
}

const pct = (n: number) => `${(100 * n).toFixed(0)}%`;
const p = (xs: number[], q: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))] ?? 0;
};

async function main() {
  const anna = (await findUser(SEED.users.anna))!;
  const cases = (await readFile("evals/golden/retrieval.jsonl", "utf8"))
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l) as GoldenCase)
    .filter((c) => c.answerable);

  // Resolve each case's contract to its document id in the corpus matter.
  const docs = await adminDb
    .select({ id: schema.documents.id, filename: schema.documents.filename })
    .from(schema.documents)
    .where(and(eq(schema.documents.matterId, SEED.matters.corpus), eq(schema.documents.status, "ready")));
  const docByFile = new Map(docs.map((d) => [d.filename, d.id]));
  const runnable = cases.filter((c) => docByFile.has(c.file));
  if (runnable.length < cases.length) console.warn(`Skipping ${cases.length - runnable.length} case(s): document not ingested`);

  // Embed every question once; all configs reuse the vectors.
  const { embeddings } = await embedTexts(runnable.map((c) => c.question));
  const qvecs = new Map(runnable.map((c, i) => [c.id, embeddings[i]]));

  const configs: Config[] = [];
  for (const chunker of ["clause-v1", "fixed-800"] as Chunker[]) {
    for (const mode of ["vector", "keyword-and", "keyword", "hybrid"] as SearchMode[]) configs.push({ chunker, mode, rerank: null });
    for (const r of RERANKERS) if (rerankerConfigured(r)) configs.push({ chunker, mode: "hybrid", rerank: r });
  }
  const labelOf = (cfg: Config) => `${cfg.chunker} ${cfg.mode}${cfg.rerank ? `+${cfg.rerank}` : ""}`;
  const selected = ONLY.length
    ? configs.filter((c) => c.mode === "hybrid" && (!c.rerank || ONLY.some((o) => labelOf(c).includes(o))))
    : configs;
  const skipped = RERANKERS.filter((r) => !rerankerConfigured(r));
  if (skipped.length) console.warn(`Re-ranker(s) not configured, skipped: ${skipped.join(", ")}`);

  // Keep one exact Jev request, so any result can be replayed in the TypeSafe playground.
  if (rerankerConfigured("jev") && selected.some((c) => c.rerank === "jev")) {
    const c = runnable[0];
    const sample = await retrieve(anna, c.question, {
      scope: { kind: "document", documentId: docByFile.get(c.file)! },
      mode: "hybrid",
      k: 30,
      qvec: qvecs.get(c.id),
    });
    await mkdir("evals/results", { recursive: true });
    await writeFile(
      "evals/results/jev-sample-request.json",
      JSON.stringify(buildJevRequest(c.question, sample.results.map((r) => ({ document: r.documentTitle, section: r.sectionPath, text: r.text }))), null, 2),
    );
  }

  const summary: Record<string, unknown>[] = [];
  const perCase: Record<string, CaseResult[]> = {};
  for (const cfg of selected) {
    const label = labelOf(cfg);
    const rows: CaseResult[] = [];
    for (const c of runnable) {
      if (cfg.rerank === "cohere") await throttleRerank();
      const r = await retrieve(anna, c.question, {
        scope: { kind: "document", documentId: docByFile.get(c.file)! },
        mode: cfg.mode,
        chunker: cfg.chunker,
        k: K,
        rerank: cfg.rerank,
        qvec: qvecs.get(c.id),
      });
      const rank = firstHit(r.results, c.answers);
      const tokensBefore = r.results.slice(0, rank ?? 0).reduce((n, x) => n + (x.tokenEstimate ?? 0), 0);
      rows.push({
        id: c.id,
        category: c.category,
        rank,
        inBudget: rank !== null && tokensBefore <= BUDGET,
        ctx5: r.results.slice(0, 5).reduce((n, x) => n + (x.tokenEstimate ?? 0), 0),
        sqlMs: r.timings.sqlMs,
        rerankMs: r.timings.rerankMs,
        rerankTokens: r.rerankInputTokens,
      });
    }
    perCase[label] = rows;
    const hit = (k: number) => rows.filter((x) => x.rank !== null && x.rank <= k).length / rows.length;
    summary.push({
      config: label,
      "hit@1": pct(hit(1)),
      "hit@3": pct(hit(3)),
      "hit@5": pct(hit(5)),
      "hit@10": pct(hit(10)),
      "hit@2k": pct(rows.filter((x) => x.inBudget).length / rows.length),
      "MRR@10": (rows.reduce((s, x) => s + (x.rank ? 1 / x.rank : 0), 0) / rows.length).toFixed(3),
      "ctx@5 tokens": Math.round(rows.reduce((s, x) => s + x.ctx5, 0) / rows.length),
      "sql p50/p95 ms": `${p(rows.map((x) => x.sqlMs), 0.5)}/${p(rows.map((x) => x.sqlMs), 0.95)}`,
      ...(cfg.rerank ? { "rerank p50/p95 ms": `${p(rows.map((x) => x.rerankMs), 0.5)}/${p(rows.map((x) => x.rerankMs), 0.95)}` } : {}),
      ...(cfg.rerank === "jev" ? { "jev tokens/q": Math.round(rows.reduce((s, x) => s + x.rerankTokens, 0) / rows.length) } : {}),
    });
    console.log(`done: ${label}`);
  }

  console.log(`\n${runnable.length} questions, scoped to their own contract (${docs.length} contracts)\n`);
  console.table(summary);

  // Which categories does the best config still miss?
  const best = summary.reduce((a, b) => (Number(b["MRR@10"]) > Number(a["MRR@10"]) ? b : a));
  const misses = perCase[best.config as string].filter((x) => x.rank === null || x.rank > 5);
  console.log(`\nMisses beyond top 5 for "${best.config}": ${misses.map((m) => m.category).join(", ") || "none"}`);

  const gitSha = execSync("git rev-parse --short HEAD").toString().trim();
  const dirty = execSync("git status --porcelain").toString().trim() !== "";
  const config = { k: K, matchPrefix: PREFIX, tokenBudget: BUDGET, embedding: EMBEDDING_MODEL, rerankers: Object.fromEntries(RERANKERS.filter(rerankerConfigured).map((r) => [r, RERANK_MODELS[r]])), only: ONLY, cases: runnable.length, dirty };
  await adminDb.insert(schema.evalRuns).values({ suite: "retrieval", gitSha, config, scores: { summary, perCase } });

  await mkdir("evals/results", { recursive: true });
  const date = new Date().toISOString().slice(0, 10);
  const cols = [...new Set(summary.flatMap((s) => Object.keys(s)))];
  const suffix = ONLY.length ? `-${ONLY.join("-")}` : "";
  const md = [
    `# Retrieval eval ${date} (${gitSha}${dirty ? ", uncommitted changes" : ""})`,
    "",
    `${runnable.length} CUAD questions, each scoped to its own contract. Embeddings: ${EMBEDDING_MODEL}. Re-rankers: ${Object.entries(config.rerankers).map(([r, m]) => `${r} (${m})`).join(", ") || "none"}.`,
    "",
    `| ${cols.join(" | ")} |`,
    `|${cols.map(() => "---").join("|")}|`,
    ...summary.map((s) => `| ${cols.map((c) => s[c] ?? "").join(" | ")} |`),
    "",
    `Misses beyond top 5 for **${best.config}**: ${misses.map((m) => m.category).join(", ") || "none"}`,
    "",
  ].join("\n");
  await writeFile(`evals/results/retrieval-${date}${suffix}.md`, md);
  console.log(`\nWrote evals/results/retrieval-${date}${suffix}.md and an eval_runs row.`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
