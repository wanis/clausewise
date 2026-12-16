/** Small helpers shared by the eval scripts. */
import { execSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { adminDb, schema } from "../src/server/db";

export const gitSha = () => execSync("git rev-parse --short HEAD").toString().trim();
export const gitDirty = () => execSync("git status --porcelain").toString().trim() !== "";
export const today = () => new Date().toISOString().slice(0, 10);

export const pct = (n: number) => `${Math.round(100 * n)}%`;
export function percentile(xs: number[], q: number) {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))] ?? 0;
}

export function mdTable(rows: Record<string, unknown>[]) {
  if (!rows.length) return "";
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  return [`| ${cols.join(" | ")} |`, `|${cols.map(() => "---").join("|")}|`, ...rows.map((r) => `| ${cols.map((c) => r[c] ?? "").join(" | ")} |`)].join("\n");
}

/** Persist a run: eval_runs row (for the /evals page and the regression gate) + markdown report. */
export async function saveRun(suite: string, config: Record<string, unknown>, scores: Record<string, unknown>, markdown: string) {
  const sha = gitSha();
  await adminDb.insert(schema.evalRuns).values({ suite, gitSha: sha, config: { ...config, dirty: gitDirty() }, scores });
  await mkdir("evals/results", { recursive: true });
  // --label x: one file per run instead of one per day (a second run the same day used to overwrite the first).
  const label = process.argv.includes("--label") ? `-${process.argv[process.argv.indexOf("--label") + 1]}` : "";
  const file = `evals/results/${suite}-${today()}${label}.md`;
  await writeFile(file, `# ${suite} eval ${today()} (${sha}${gitDirty() ? ", uncommitted changes" : ""})\n\n${markdown}\n`);
  return file;
}

/** Run async jobs with at most `limit` in flight. */
export async function pool<T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i], i);
      }
    }),
  );
  return out;
}
