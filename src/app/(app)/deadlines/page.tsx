import Link from "next/link";
import { Suspense } from "react";
import { computeDeadlines, DEADLINE_INPUTS, termPartsFrom } from "@/server/extract/dates";
import { listDeadlineInputsFor } from "@/server/security/scope";
import { getCurrentUser } from "@/server/session";

/**
 * Finance view: every computed contract date and dated obligation across the
 * matters this user may see, soonest first. Dates are computed in code from
 * extracted key terms (dates.ts). A row built on any unverified term says so.
 */
type Row = {
  date: string;
  label: string;
  derivedFrom: string;
  documentId: string;
  documentTitle: string;
  matterId: string;
  matterName: string;
  needsReview: boolean;
};

async function Deadlines() {
  const user = await getCurrentUser();
  const { docs, terms, dated } = await listDeadlineInputsFor(user);
  const today = new Date().toISOString().slice(0, 10);

  const rows: Row[] = [];
  for (const d of docs) {
    const t = terms.filter((x) => x.documentId === d.id);
    if (!t.length) continue;
    const needsReview = t.some((x) => (DEADLINE_INPUTS as readonly string[]).includes(x.term) && x.status === "proposed");
    for (const dl of computeDeadlines(termPartsFrom(t))) {
      rows.push({ ...dl, documentId: d.id, documentTitle: d.title, matterId: d.matterId, matterName: d.matterName, needsReview });
    }
  }
  for (const o of dated) {
    const d = docs.find((x) => x.id === o.documentId)!;
    rows.push({
      date: o.dueDate!,
      label: `${o.party}: ${o.obligation}`,
      derivedFrom: "date stated in the contract",
      documentId: d.id,
      documentTitle: d.title,
      matterId: d.matterId,
      matterName: d.matterName,
      needsReview: o.status === "proposed",
    });
  }
  rows.sort((a, b) => a.date.localeCompare(b.date));
  const upcoming = rows.filter((r) => r.date >= today);
  const past = rows.filter((r) => r.date < today).reverse();

  return (
    <>
      <p className="mb-6 text-sm text-zinc-500">
        {user.name} · {docs.length} documents in your matters · {upcoming.length} upcoming dates
      </p>
      <Table title="Upcoming" rows={upcoming} />
      <details className="mt-8">
        <summary className="cursor-pointer text-sm text-zinc-500">Past dates ({past.length})</summary>
        <div className="mt-2">
          <Table title="" rows={past} />
        </div>
      </details>
    </>
  );
}

function Table({ title, rows }: { title: string; rows: Row[] }) {
  return (
    <>
      {title && <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-zinc-500">{title}</h2>}
      {rows.length === 0 ? (
        <p className="rounded-lg border border-dashed border-zinc-300 p-6 text-sm text-zinc-500">Nothing here.</p>
      ) : (
        <table className="w-full overflow-hidden rounded-lg border border-zinc-200 bg-white text-sm">
          <thead className="bg-zinc-50 text-left text-xs text-zinc-500">
            <tr>
              <th className="px-3 py-2">Date</th>
              <th className="px-3 py-2">What</th>
              <th className="px-3 py-2">Contract</th>
              <th className="px-3 py-2">How it was computed</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {rows.map((r, i) => (
              <tr key={`${r.documentId}-${r.label}-${i}`} className="align-top">
                <td className="whitespace-nowrap px-3 py-2 font-mono">{r.date}</td>
                <td className="px-3 py-2">
                  {r.label}
                  {r.needsReview && (
                    <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900">based on unverified terms</span>
                  )}
                </td>
                <td className="px-3 py-2">
                  <Link href={`/matters/${r.matterId}/documents/${r.documentId}/terms`} className="hover:underline">
                    {r.documentTitle}
                  </Link>
                  <div className="text-xs text-zinc-500">{r.matterName}</div>
                </td>
                <td className="px-3 py-2 text-xs text-zinc-500">{r.derivedFrom}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

export default function DeadlinesPage() {
  return (
    <section>
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">Deadlines</h1>
      <Suspense fallback={<p className="text-sm text-zinc-400">Loading…</p>}>
        <Deadlines />
      </Suspense>
    </section>
  );
}
