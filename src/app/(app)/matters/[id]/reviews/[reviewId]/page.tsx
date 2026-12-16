import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AutoRefresh } from "@/components/auto-refresh";
import { isRewriteOf, wordDiff } from "@/lib/diff";
import { getReviewFor } from "@/server/security/scope";
import { getCurrentUser } from "@/server/session";
import { decideFinding } from "../actions";

type Props = PageProps<"/matters/[id]/reviews/[reviewId]">;
type Review = NonNullable<Awaited<ReturnType<typeof getReviewFor>>>;
type Row = Review["findings"][number];

const OUTCOME: Record<string, { label: string; tone: string }> = {
  missing: { label: "Missing", tone: "bg-red-100 text-red-800" },
  deviates: { label: "Deviates", tone: "bg-orange-100 text-orange-800" },
  needs_judgement: { label: "Needs judgement", tone: "bg-violet-100 text-violet-800" },
  fallback: { label: "Fallback position", tone: "bg-amber-100 text-amber-900" },
  compliant: { label: "Compliant", tone: "bg-emerald-100 text-emerald-800" },
};
const SEV_RANK: Record<string, number> = { high: 0, medium: 1, low: 2, none: 3 };
const OUT_RANK: Record<string, number> = { missing: 0, deviates: 0, needs_judgement: 0, fallback: 1, compliant: 2 };

async function ReviewView({ params }: Pick<Props, "params">) {
  const { id, reviewId } = await params;
  const user = await getCurrentUser();
  const r = await getReviewFor(user, id, reviewId);
  if (!r) notFound();
  const running = r.review.status === "running";
  const s = (r.review.summary ?? {}) as Record<string, number>;
  // M11: whose side the review took (null on reviews made before M11)
  const persp = (r.review.summary as { perspective?: { us: string | null; playbookSide: string | null; mismatch: boolean; note: string | null } } | null)?.perspective ?? null;
  const sorted = [...r.findings].sort(
    (a, b) =>
      OUT_RANK[a.finding.outcome] - OUT_RANK[b.finding.outcome] ||
      SEV_RANK[a.finding.severity] - SEV_RANK[b.finding.severity] ||
      a.rule.position - b.rule.position,
  );
  const open = sorted.filter((x) => x.finding.outcome !== "compliant");
  const ok = sorted.filter((x) => x.finding.outcome === "compliant");
  const decided = r.findings.filter((x) => x.finding.decision).length;

  return (
    <>
      <AutoRefresh active={running} everyMs={2500} />
      <Link href={`/matters/${id}/documents/${r.documentId}/terms`} className="mb-4 inline-block text-sm text-zinc-500 hover:text-zinc-900">
        ← {r.documentTitle}
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Playbook review</h1>
          <p className="text-sm text-zinc-500">
            {r.documentTitle} · {r.playbook}
          </p>
          {persp?.us && <p className="text-xs text-zinc-500">Reviewed as {persp.us}{persp.playbookSide ? `, the ${persp.playbookSide} side this playbook protects` : ""}.</p>}
        </div>
        {r.review.status === "done" && (
          <a href={`/matters/${id}/reviews/${reviewId}/export`} className="rounded-md border border-zinc-300 bg-white px-3 py-1 text-sm hover:bg-zinc-50">
            Export (Markdown)
          </a>
        )}
      </div>

      {persp?.note && <p className="my-4 rounded-md bg-amber-50 p-3 text-sm text-amber-900">{persp.note}</p>}
      {running && <p className="my-6 rounded-lg border border-dashed border-zinc-300 p-6 text-sm text-zinc-500">Reviewing… classifying clauses and checking {r.findings.length ? `(${r.findings.length} rules done)` : "the playbook rules"}.</p>}
      {r.review.status === "failed" && <p className="my-6 rounded-md bg-red-50 p-3 text-sm text-red-800">Review failed: {r.review.error}</p>}

      {r.review.status === "done" && (
        <div className="my-6 grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
          {[
            ["High", s.high, "text-red-700"],
            ["Medium", s.medium, "text-orange-700"],
            ["Low", s.low, "text-amber-700"],
            ["Compliant", s.compliant, "text-emerald-700"],
            ["Decided", `${decided}/${r.findings.length}`, "text-zinc-900"],
          ].map(([k, v, tone]) => (
            <div key={k as string} className="rounded-lg border border-zinc-200 bg-white p-3">
              <div className="text-xs text-zinc-500">{k}</div>
              <div className={`text-2xl font-semibold ${tone}`}>{v ?? 0}</div>
            </div>
          ))}
        </div>
      )}

      <div className="space-y-3">
        {open.map((x) => (
          <FindingCard key={x.finding.id} row={x} matterId={id} reviewId={reviewId} documentId={r.documentId} />
        ))}
      </div>
      {ok.length > 0 && (
        <details className="mt-6">
          <summary className="cursor-pointer text-sm text-zinc-500">Compliant ({ok.length})</summary>
          <div className="mt-3 space-y-3">
            {ok.map((x) => (
              <FindingCard key={x.finding.id} row={x} matterId={id} reviewId={reviewId} documentId={r.documentId} />
            ))}
          </div>
        </details>
      )}
    </>
  );
}

function FindingCard({ row, matterId, reviewId, documentId }: { row: Row; matterId: string; reviewId: string; documentId: string }) {
  const f = row.finding;
  const o = OUTCOME[f.outcome];
  const decide = decideFinding.bind(null, matterId, reviewId, f.id);
  const diffable = !!f.clauseText && !!f.suggestedRedline && isRewriteOf(f.clauseText, f.suggestedRedline);
  const evidenceHref =
    f.charStart != null && f.charEnd != null
      ? `/matters/${matterId}/documents/${documentId}/view?start=${f.charStart}&end=${f.charEnd}`
      : null;
  return (
    <article className="rounded-lg border border-zinc-200 bg-white p-4 text-sm">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${o.tone}`}>{o.label}</span>
        {f.severity !== "none" && <span className="text-xs font-semibold uppercase text-zinc-500">{f.severity}</span>}
        <span className="font-semibold">{row.rule.title}</span>
        {row.rule.ref && <span className="text-xs text-zinc-500">{row.rule.ref}</span>}
        {f.decision && <span className="ml-auto rounded bg-zinc-900 px-2 py-0.5 text-xs text-white">{f.decision === "accept" ? "Accepted" : f.decision === "edit" ? "Edited" : "Rejected"}</span>}
      </div>
      <p className="leading-relaxed">{f.reason}</p>
      <p className="mt-1 text-xs text-zinc-500">
        LLM: {f.llmOutcome ?? "(not called: no matching clause)"}
        {f.support != null && ` · Jev P(meets standard) ${f.support.toFixed(2)}`}
        {f.outcome === "needs_judgement" && " · the two judgments disagree, so a lawyer decides"}
      </p>
      {f.evidenceQuote && (
        <p className="mt-2 text-xs italic text-zinc-600">
          {evidenceHref ? <Link href={evidenceHref} className="hover:underline">“{f.evidenceQuote}”</Link> : <>“{f.evidenceQuote}” <span className="not-italic text-red-700">(quote not found in clause)</span></>}
        </p>
      )}

      {f.suggestedRedline && (
        <div className="mt-3 rounded-md bg-zinc-50 p-3">
          <div className="mb-1 text-xs font-semibold text-zinc-500">
            {diffable ? "Suggested redline (changes to the cited clause)" : f.clauseText ? "Proposed wording" : "Suggested clause to insert"}
          </div>
          <p className="whitespace-pre-wrap leading-relaxed">
            {diffable
              ? wordDiff(f.clauseText!, f.suggestedRedline).map((p, i) =>
                  p.kind === "same" ? <span key={i}>{p.text}</span>
                  : p.kind === "add" ? <ins key={i} className="bg-emerald-100 text-emerald-900 no-underline">{p.text}</ins>
                  : <del key={i} className="bg-red-100 text-red-800">{p.text}</del>,
                )
              : <ins className="bg-emerald-100 text-emerald-900 no-underline">{f.suggestedRedline}</ins>}
          </p>
          {f.editedRedline && <p className="mt-2 border-t border-zinc-200 pt-2 text-xs"><span className="font-semibold">Lawyer&apos;s version:</span> {f.editedRedline}</p>}
        </div>
      )}
      {f.comment && <p className="mt-2 text-xs text-zinc-600">Comment: {f.comment}</p>}

      {f.outcome !== "compliant" && (
        <form action={decide} className="mt-3 flex flex-wrap items-center gap-2">
          <input name="comment" placeholder="Comment (optional)" className="min-w-48 flex-1 rounded-md border border-zinc-300 px-2 py-1 text-xs" />
          <button name="decision" value="accept" className="rounded-md bg-emerald-700 px-3 py-1 text-xs text-white">Accept</button>
          <button name="decision" value="reject" className="rounded-md border border-zinc-300 bg-white px-3 py-1 text-xs">Reject</button>
          {f.suggestedRedline && (
            <details className="w-full">
              <summary className="cursor-pointer text-xs text-zinc-600">Edit the redline…</summary>
              <textarea name="editedRedline" defaultValue={f.editedRedline ?? f.suggestedRedline} rows={4} className="mt-2 w-full rounded-md border border-zinc-300 p-2 text-xs" />
              <button name="decision" value="edit" className="mt-1 rounded-md bg-zinc-900 px-3 py-1 text-xs text-white">Save edited version</button>
            </details>
          )}
        </form>
      )}
    </article>
  );
}

export default function ReviewPage(props: Props) {
  return (
    <section>
      <Suspense fallback={<p className="text-sm text-zinc-400">Loading review…</p>}>
        <ReviewView params={props.params} />
      </Suspense>
    </section>
  );
}
