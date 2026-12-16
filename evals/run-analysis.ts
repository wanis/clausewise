/**
 * M11 step 3: question analysis eval.
 *   type accuracy      Jev's question type is the label (or an accepted alternative)
 *   subject accuracy   the resolved party is the labelled one (none when the label is none)
 *   retrieval effect   for cases with a gold section: rank of the first gold chunk and Jev's
 *                      best relevance, original question vs the rewritten query
 * Labels in evals/golden/question-analysis.jsonl (labelled by Claude, human check pending).
 *   pnpm tsx evals/run-analysis.ts
 */
import "dotenv/config";
import { readFile, writeFile } from "node:fs/promises";
import { and, eq } from "drizzle-orm";
import { adminDb, schema } from "../src/server/db";
import { analyseQuestion } from "../src/server/answer/analyse";
import { retrieve } from "../src/server/retrieval/retrieve";
import type { Scope } from "../src/server/retrieval/search.sql";
import { findUser } from "../src/server/security/scope";
import { SEED } from "../seed/ids";
import { flushTelemetry, initTelemetry } from "../src/server/telemetry";

type Case = { id: string; scope: string; question: string; type: string; alt?: string[]; subject: string | null; gold?: string };
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const sameParty = (a: string | null, b: string | null) => (!a || !b ? a === b : norm(a).includes(norm(b)) || norm(b).includes(norm(a)));

async function main() {
  initTelemetry();
  const anna = (await findUser(SEED.users.anna))!;
  const cases = (await readFile("evals/golden/question-analysis.jsonl", "utf8")).trim().split("\n").map((l) => JSON.parse(l) as Case);
  const scopeOf = async (s: string): Promise<Scope> => {
    if (s in SEED.matters) return { kind: "matter", matterId: SEED.matters[s as keyof typeof SEED.matters] };
    const [d] = await adminDb.select({ id: schema.documents.id }).from(schema.documents).where(and(eq(schema.documents.matterId, SEED.matters.corpus), eq(schema.documents.filename, s)));
    return { kind: "document", documentId: d.id };
  };
  const rankOf = async (q: string, scope: Scope, gold: string) => {
    const r = await retrieve(anna, q, { scope, mode: "hybrid", k: 8, rerank: "jev" });
    const i = r.results.findIndex((c) => (c.sectionPath ?? "").startsWith(gold));
    return { rank: i === -1 ? null : i + 1, best: r.results[0]?.rerankScore ?? 0, gold: i === -1 ? null : r.results[i].rerankScore ?? 0 };
  };

  let typeOk = 0, subjOk = 0, ms = 0;
  const rows: string[] = [];
  const retr: string[] = [];
  for (const c of cases) {
    const scope = await scopeOf(c.scope);
    const t0 = performance.now();
    const a = await analyseQuestion(anna, c.question, scope);
    ms += performance.now() - t0;
    const tOk = a.type === c.type || (c.alt ?? []).includes(a.type ?? "");
    const sOk = sameParty(a.subject?.name ?? null, c.subject);
    typeOk += +tOk; subjOk += +sOk;
    rows.push(`| ${c.id} | ${tOk ? "✓" : "✗"} ${a.type} (${a.typeP}) | ${sOk ? "✓" : "✗"} ${a.subject?.name ?? "none"} (${a.subjectMethod ?? "-"}${a.subjectP != null ? ` ${a.subjectP}` : ""}) | ${a.retrievalQuery !== c.question ? a.retrievalQuery : ""} |`);
    if (c.gold && a.retrievalQuery !== c.question) {
      const before = await rankOf(c.question, scope, c.gold);
      const after = await rankOf(a.retrievalQuery, scope, c.gold);
      retr.push(`| ${c.id} | ${before.rank ?? "-"} → ${after.rank ?? "-"} | ${before.gold?.toFixed(2) ?? "-"} → ${after.gold?.toFixed(2) ?? "-"} | ${before.best.toFixed(2)} → ${after.best.toFixed(2)} |`);
    }
  }
  const n = cases.length;
  const summary = [`Cases: ${n}`, `Type accuracy: ${Math.round((100 * typeOk) / n)}% (${typeOk}/${n})`, `Subject accuracy: ${Math.round((100 * subjOk) / n)}% (${subjOk}/${n})`, `Analysis latency (mean): ${Math.round(ms / n)} ms`];
  const out = `# Question analysis, ${new Date().toISOString().slice(0, 10)}\n\n${summary.map((s) => `- ${s}`).join("\n")}\n\n| Case | type (p) | subject (method p) | rewritten query |\n|---|---|---|---|\n${rows.join("\n")}\n\n## Retrieval: original question → rewritten query (cases with a gold section and a rewrite)\n\n| Case | gold rank | gold relevance | best relevance |\n|---|---|---|---|\n${retr.join("\n")}\n`;
  await writeFile(`evals/results/analysis-${new Date().toISOString().slice(0, 10)}.md`, out);
  console.log(out);
  await flushTelemetry();
  process.exit(0);
}
main();
