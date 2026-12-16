import { desc, eq, sql } from "drizzle-orm";
import { Suspense } from "react";
import { adminDb, schema, withOrg } from "@/server/db";
import { HEADLINE_METRICS } from "@/server/evals/metrics";
import { getCurrentUser } from "@/server/session";

/**
 * Evals and online signals (D5).
 *   Offline: headline metric per suite, latest vs previous run (what the
 *            regression gate checks), and the run history.
 *   Online:  what real use says, for the current org: answer feedback, citation
 *            clicks, verdict mix, approval override rate, redline decisions.
 * Eval runs are dev tooling (no tenant data); online signals are per org (RLS).
 */
const fmt = (v: number | null) => (v == null ? "–" : v <= 1 ? `${(100 * v).toFixed(0)}%` : v.toFixed(2));

async function Offline() {
  const runs = await adminDb.select().from(schema.evalRuns).orderBy(desc(schema.evalRuns.createdAt)).limit(60);
  const latestTwo = (suite: string) => runs.filter((r) => r.suite === suite).slice(0, 2);
  return (
    <>
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-zinc-500">Headline metrics (gate)</h2>
      <table className="mb-8 w-full overflow-hidden rounded-lg border border-zinc-200 bg-white text-sm">
        <thead className="bg-zinc-50 text-left text-xs text-zinc-500">
          <tr><th className="px-3 py-2">Suite</th><th className="px-3 py-2">Metric</th><th className="px-3 py-2">Latest</th><th className="px-3 py-2">Previous</th><th className="px-3 py-2">Gate</th></tr>
        </thead>
        <tbody className="divide-y divide-zinc-100">
          {HEADLINE_METRICS.map((m) => {
            const [cur, prev] = latestTwo(m.suite).map((r) => m.read(r.scores as Record<string, unknown>));
            const delta = cur != null && prev != null ? cur - prev : null;
            const bad = delta != null && delta < -m.tolerance;
            return (
              <tr key={m.suite + m.name}>
                <td className="px-3 py-2">{m.suite}</td>
                <td className="px-3 py-2">{m.name}</td>
                <td className="px-3 py-2 font-mono">{fmt(cur ?? null)}</td>
                <td className="px-3 py-2 font-mono text-zinc-500">{fmt(prev ?? null)}</td>
                <td className={`px-3 py-2 text-xs ${bad ? "text-red-700" : "text-zinc-500"}`}>
                  {delta == null ? "baseline" : bad ? `regressed ${(100 * delta).toFixed(1)} pts` : `${delta >= 0 ? "+" : ""}${(100 * delta).toFixed(1)} pts`}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-zinc-500">Run history</h2>
      <table className="mb-8 w-full overflow-hidden rounded-lg border border-zinc-200 bg-white text-sm">
        <thead className="bg-zinc-50 text-left text-xs text-zinc-500">
          <tr><th className="px-3 py-2">When</th><th className="px-3 py-2">Suite</th><th className="px-3 py-2">Commit</th><th className="px-3 py-2">Config</th></tr>
        </thead>
        <tbody className="divide-y divide-zinc-100">
          {runs.slice(0, 25).map((r) => {
            const c = r.config as Record<string, unknown>;
            return (
              <tr key={r.id}>
                <td className="px-3 py-2 font-mono text-xs">{r.createdAt.toISOString().slice(0, 16).replace("T", " ")}</td>
                <td className="px-3 py-2">{r.suite}</td>
                <td className="px-3 py-2 font-mono text-xs">{r.gitSha}{c.dirty ? "*" : ""}</td>
                <td className="px-3 py-2 text-xs text-zinc-500">
                  {Object.entries(c).filter(([k]) => !["dirty", "perCase"].includes(k)).map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`).join(" · ").slice(0, 160)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}

async function Online() {
  const user = await getCurrentUser();
  const s = await withOrg(user.orgId, async (tx) => {
    const { auditLog, approvals, findings } = schema;
    const count = (action: string) =>
      tx.select({ n: sql<number>`count(*)::int` }).from(auditLog).where(eq(auditLog.action, action)).then((r) => r[0].n);
    const verdicts = await tx
      .select({ verdict: sql<string>`${auditLog.output}->>'verdict'`, n: sql<number>`count(*)::int` })
      .from(auditLog).where(eq(auditLog.action, "answer.generated")).groupBy(sql`1`);
    const thumbs = await tx
      .select({ value: sql<string>`${auditLog.output}->>'value'`, n: sql<number>`count(*)::int` })
      .from(auditLog).where(eq(auditLog.action, "answer.feedback")).groupBy(sql`1`);
    const decisions = await tx
      .select({ decision: approvals.decision, revised: sql<boolean>`${approvals.revisions} > 0`, n: sql<number>`count(*)::int` })
      .from(approvals).where(sql`${approvals.decision} is not null`).groupBy(sql`1`, sql`2`);
    const redlines = await tx
      .select({ decision: findings.decision, n: sql<number>`count(*)::int` })
      .from(findings).where(sql`${findings.decision} is not null`).groupBy(findings.decision);
    return { answers: await count("answer.generated"), clicks: await count("answer.citation_clicked"), verdicts, thumbs, decisions, redlines };
  });
  const sum = (xs: { n: number }[]) => xs.reduce((a, b) => a + b.n, 0);
  const decided = sum(s.decisions);
  const asIs = sum(s.decisions.filter((d) => d.decision === "approve" && !d.revised));
  const up = s.thumbs.find((t) => t.value === "up")?.n ?? 0;
  const down = s.thumbs.find((t) => t.value === "down")?.n ?? 0;

  const tiles: [string, string, string][] = [
    ["Answers", String(s.answers), s.verdicts.map((v) => `${v.verdict}: ${v.n}`).join(" · ")],
    ["Feedback 👍 / 👎", `${up} / ${down}`, up + down ? `${Math.round((100 * up) / (up + down))}% positive` : "no feedback yet"],
    ["Citation clicks per answer", s.answers ? (s.clicks / s.answers).toFixed(2) : "–", "do people check the sources?"],
    ["Agent proposals approved as-is", decided ? `${Math.round((100 * asIs) / decided)}%` : "–", `${decided} decided; the rest edited, revised or rejected (override rate)`],
    ["Redline decisions", String(sum(s.redlines)), s.redlines.map((r) => `${r.decision}: ${r.n}`).join(" · ") || "none yet"],
  ];
  return (
    <>
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-zinc-500">Online signals ({user.orgName})</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {tiles.map(([k, v, note]) => (
          <div key={k} className="rounded-lg border border-zinc-200 bg-white p-3">
            <div className="text-xs text-zinc-500">{k}</div>
            <div className="text-2xl font-semibold">{v}</div>
            <div className="text-xs text-zinc-500">{note}</div>
          </div>
        ))}
      </div>
    </>
  );
}

export default function EvalsPage() {
  return (
    <section>
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">Evals</h1>
      <p className="mb-6 text-sm text-zinc-500">Offline: <code>pnpm eval</code> runs every suite and gates regressions. Traces: Langfuse at localhost:3001.</p>
      <Suspense fallback={<p className="text-sm text-zinc-400">Loading…</p>}>
        <Offline />
        <Online />
      </Suspense>
    </section>
  );
}
