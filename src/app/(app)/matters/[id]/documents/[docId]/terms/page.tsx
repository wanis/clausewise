import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EvidenceLink, EvidenceStatus } from "@/components/evidence-status";
import { computeDeadlines, termPartsFrom } from "@/server/extract/dates";
import { getExtractionFor, listPlaybooksFor, listReviewsFor } from "@/server/security/scope";
import { startReview } from "../../../reviews/actions";
import { eraseDocumentAction } from "../../../actions";
import { MAY_ERASE } from "@/server/privacy/erase";
import { getCurrentUser } from "@/server/session";

type Props = PageProps<"/matters/[id]/documents/[docId]/terms">;

const TERM_LABELS: Record<string, string> = {
  parties: "Parties",
  effectiveDate: "Effective date",
  expirationDate: "Expiry date",
  initialTerm: "Initial term",
  renewal: "Renewal",
  noticePeriod: "Notice period",
  governingLaw: "Governing law",
  liabilityCap: "Liability cap",
};

async function Terms({ params }: Pick<Props, "params">) {
  const { id, docId } = await params;
  const user = await getCurrentUser();
  const x = await getExtractionFor(user, id, docId);
  if (!x) notFound();
  const [playbooks, reviews] = await Promise.all([listPlaybooksFor(user), listReviewsFor(user, docId)]);

  const ordered = Object.keys(TERM_LABELS).map((t) => ({ term: t, row: x.terms.find((r) => r.term === t) }));
  const deadlines = computeDeadlines(termPartsFrom(x.terms));
  const verifiedObl = x.obligations.filter((o) => o.status === "verified").length;

  return (
    <>
      <Link href={`/matters/${id}`} className="mb-4 inline-block text-sm text-zinc-500 hover:text-zinc-900">
        ← Matter
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight">{x.title}</h1>
      <p className="mb-6 text-xs text-zinc-500">
        Extracted key terms and obligations. Every value links to its evidence. “Needs review” means an automatic check failed.
      </p>

      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-zinc-500">Playbook review</h2>
      <div className="mb-8 rounded-lg border border-zinc-200 bg-white p-4 text-sm">
        <form action={startReview.bind(null, id, x.id)} className="flex flex-wrap items-center gap-2">
          <select name="playbookId" aria-label="Playbook" className="rounded-md border border-zinc-300 bg-white px-2 py-1">
            {playbooks.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <button className="rounded-md bg-zinc-900 px-3 py-1 text-white">Review against playbook</button>
        </form>
        {reviews.length > 0 && (
          <ul className="mt-3 space-y-1">
            {reviews.map((rv) => {
              const s = (rv.summary ?? {}) as Record<string, number>;
              return (
                <li key={rv.id}>
                  <Link href={`/matters/${id}/reviews/${rv.id}`} className="hover:underline">
                    {rv.playbook}
                  </Link>{" "}
                  <span className="text-xs text-zinc-500">
                    {rv.createdAt.toISOString().slice(0, 16).replace("T", " ")} ·{" "}
                    {rv.status === "done" ? `${s.high ?? 0} high, ${s.medium ?? 0} medium, ${s.low ?? 0} low, ${s.compliant ?? 0} compliant` : rv.status}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-zinc-500">Key terms</h2>
      <div className="mb-8 overflow-hidden rounded-lg border border-zinc-200 bg-white">
        <table className="w-full text-sm">
          <tbody className="divide-y divide-zinc-100">
            {ordered.map(({ term, row }) => (
              <tr key={term} className="align-top">
                <td className="w-40 px-4 py-3 font-medium">{TERM_LABELS[term]}</td>
                <td className="px-4 py-3">
                  {row ? (
                    <div className="space-y-1">
                      <div>{row.value}</div>
                      <EvidenceStatus status={row.status} support={row.support} reasons={row.reviewReasons} />
                      <EvidenceLink matterId={id} documentId={x.id} charStart={row.charStart} charEnd={row.charEnd} quote={row.evidenceQuote} />
                    </div>
                  ) : (
                    <span className="text-zinc-400">Not stated</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {deadlines.length > 0 && (
        <>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-zinc-500">Computed dates</h2>
          <ul className="mb-8 space-y-1 rounded-lg border border-zinc-200 bg-white p-4 text-sm">
            {deadlines.map((d) => (
              <li key={d.kind} className="flex flex-wrap gap-x-3">
                <span className="w-28 font-mono">{d.date}</span>
                <span className="font-medium">{d.label}</span>
                <span className="text-xs text-zinc-500">= {d.derivedFrom}</span>
              </li>
            ))}
          </ul>
        </>
      )}

      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-zinc-500">
        Obligations ({x.obligations.length}, {verifiedObl} verified)
      </h2>
      {x.obligations.length === 0 ? (
        <p className="rounded-lg border border-dashed border-zinc-300 p-6 text-sm text-zinc-500">No obligations extracted yet.</p>
      ) : (
        <ul className="space-y-2">
          {x.obligations.map((o) => (
            <li key={o.id} className="rounded-lg border border-zinc-200 bg-white p-3 text-sm">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-semibold">{o.party}</span>
                <span>{o.obligation}</span>
              </div>
              <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-zinc-500">
                <span className="rounded bg-zinc-100 px-1.5">{o.kind}</span>
                {o.trigger && <span>⏱ {o.trigger}</span>}
                {o.dueDate && <span>due {o.dueDate}</span>}
                {o.amount && <span>{Number(o.amount).toLocaleString("en")} {o.currency}</span>}
                <span>model said: {o.confidence}</span>
              </div>
              <div className="mt-1">
                <EvidenceStatus status={o.status} support={o.support} reasons={o.reviewReasons} />
              </div>
              <EvidenceLink matterId={id} documentId={x.id} charStart={o.charStart} charEnd={o.charEnd} quote={o.evidenceQuote} />
            </li>
          ))}
        </ul>
      )}

      {MAY_ERASE.includes(user.role) && (
        <details className="mt-10 rounded-lg border border-red-200 bg-red-50 p-4 text-sm">
          <summary className="cursor-pointer font-medium text-red-800">Erase this document</summary>
          <p className="mt-2 text-xs text-red-800">
            Deletes the file, its text, embeddings, extracted terms, obligations, reviews, approvals, agent checkpoints and
            Langfuse traces. Audit entries stay but lose their content. This cannot be undone.
          </p>
          <form action={eraseDocumentAction.bind(null, id, x.id)} className="mt-3 flex flex-wrap items-center gap-2">
            <input name="reason" placeholder="Reason (e.g. client request, GDPR Art. 17)" className="w-80 rounded-md border border-red-300 bg-white px-2 py-1" />
            <label className="flex items-center gap-1 text-red-800">
              <input type="checkbox" name="confirm" required /> I understand this is permanent
            </label>
            <button className="rounded-md bg-red-700 px-3 py-1 text-white hover:bg-red-800">Erase</button>
          </form>
        </details>
      )}
    </>
  );
}

export default function TermsPage(props: Props) {
  return (
    <section>
      <Suspense fallback={<p className="text-sm text-zinc-400">Loading…</p>}>
        <Terms params={props.params} />
      </Suspense>
    </section>
  );
}
