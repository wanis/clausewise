import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AutoRefresh } from "@/components/auto-refresh";
import { IN_PROGRESS, StatusBadge } from "@/components/status-badge";
import { UploadForm } from "@/components/upload-form";
import { getErasureReceipt, getMatterFor, getPartyRolesFor, MAY_DECIDE_ROLES } from "@/server/security/scope";
import { decidePartyRoleAction } from "./actions";
import { getCurrentUser } from "@/server/session";
import { reingestDocument, uploadDocument } from "./actions";

type MatterProps = PageProps<"/matters/[id]">;

async function MatterDetail({ params, searchParams }: Pick<MatterProps, "params" | "searchParams">) {
  const { id } = await params;
  const { erased } = await searchParams;
  const user = await getCurrentUser();
  const matter = await getMatterFor(user, id);
  // Same response for "doesn't exist" and "ethical wall": no existence leak.
  if (!matter) notFound();
  const receipt = typeof erased === "string" ? await getErasureReceipt(user, erased) : null;
  const roles = await getPartyRolesFor(user, id);
  const mayDecide = MAY_DECIDE_ROLES.includes(user.role);

  return (
    <>
      {receipt && (
        <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
          <p className="font-medium">Document erased. Receipt {receipt.erasureId}</p>
          <p className="mt-1">
            {Object.entries(receipt.counts).map(([k, v]) => `${k} ${v}`).join(" · ")} · Langfuse traces {receipt.langfuse.deleted}/
            {receipt.langfuse.requested} deleted
          </p>
          <p className="mt-1 text-emerald-700">{receipt.notReachable.join(" ")}</p>
        </div>
      )}
      <div className="flex items-start justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">{matter.name}</h1>
        <div className="flex shrink-0 gap-2">
          <Link
            href={`/matters/${matter.id}/ask`}
            className="rounded-md bg-zinc-900 px-3 py-1 text-sm text-white hover:bg-zinc-700"
          >
            Ask
          </Link>
          <Link
            href={`/matters/${matter.id}/search`}
            className="rounded-md border border-zinc-300 bg-white px-3 py-1 text-sm hover:bg-zinc-50"
          >
            Search
          </Link>
        </div>
      </div>
      <p className="mb-6 font-mono text-xs text-zinc-500">{matter.clientRef}</p>

      <div className="grid gap-6 md:grid-cols-3">
        <section className="md:col-span-2">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-zinc-500">
            Documents
          </h2>
          <div className="mb-4">
            <UploadForm action={uploadDocument.bind(null, matter.id)} />
          </div>
          <AutoRefresh active={matter.documents.some((d) => IN_PROGRESS.has(d.status))} />
          {matter.documents.length === 0 ? (
            <p className="rounded-lg border border-dashed border-zinc-300 p-6 text-sm text-zinc-500">
              No documents yet.
            </p>
          ) : (
            <ul className="divide-y divide-zinc-200 rounded-lg border border-zinc-200 bg-white">
              {matter.documents.map((d) => (
                <li key={d.id} className="px-4 py-3 text-sm">
                  <div className="flex items-center justify-between gap-3">
                    <Link href={`/matters/${matter.id}/documents/${d.id}`} className="font-medium hover:underline">
                      {d.title}
                    </Link>
                    <div className="flex shrink-0 items-center gap-3">
                      {d.status === "ready" && d.kind !== "regulation" && (
                        <Link href={`/matters/${matter.id}/documents/${d.id}/terms`} className="text-xs text-zinc-600 hover:underline">
                          Key terms
                        </Link>
                      )}
                      <StatusBadge status={d.status} />
                    </div>
                  </div>
                  <p className="mt-1 text-xs text-zinc-500">
                    {d.kind} · {d.lang}
                    {d.pageCount != null && ` · ${d.pageCount} page${d.pageCount === 1 ? "" : "s"}`}
                    {d.chunkCount != null && ` · ${d.chunkCount} chunks`}
                    {d.ingestStartedAt && d.ingestFinishedAt &&
                      ` · ingested in ${((+d.ingestFinishedAt - +d.ingestStartedAt) / 1000).toFixed(1)} s`}
                  </p>
                  {d.status === "failed" && (
                    <div className="mt-2 flex items-start justify-between gap-3 rounded-md bg-red-50 p-2 text-xs text-red-800">
                      <span>{d.error}</span>
                      <form action={reingestDocument.bind(null, matter.id, d.id)}>
                        <button className="shrink-0 rounded border border-red-300 bg-white px-2 py-0.5 hover:bg-red-100">
                          Re-run ingest
                        </button>
                      </form>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          {roles.length > 0 && (
            <>
              <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-zinc-500">Party roles</h2>
              <ul className="mb-6 space-y-2 rounded-lg border border-zinc-200 bg-white p-4 text-sm">
                {roles.map((r) => (
                  <li key={r.id} className={r.status === "rejected" || (r.p < 0.7 && r.status !== "confirmed") ? "text-zinc-400" : ""}>
                    <div>
                      {r.party} is a(n) <span className="font-medium">{r.role}</span>
                    </div>
                    <div className="text-xs text-zinc-500">
                      {r.regulation.split(" – ")[0]} {r.ref} · p {r.p.toFixed(2)} ·{" "}
                      {r.status === "confirmed" ? "confirmed" : r.status === "rejected" ? "rejected, not used" : r.p >= 0.7 ? "proposed, used in answers" : "unclear, not used"}
                    </div>
                    {mayDecide && r.status === "proposed" && (
                      <div className="mt-1 flex gap-2 text-xs">
                        <form action={decidePartyRoleAction.bind(null, matter.id, r.id, "confirmed")}><button className="rounded border border-zinc-300 px-2 hover:bg-zinc-50">Confirm</button></form>
                        <form action={decidePartyRoleAction.bind(null, matter.id, r.id, "rejected")}><button className="rounded border border-zinc-300 px-2 hover:bg-zinc-50">Reject</button></form>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-zinc-500">
            Members
          </h2>
          <ul className="space-y-1 rounded-lg border border-zinc-200 bg-white p-4 text-sm">
            {matter.members.map((m) => (
              <li key={m.id} className="flex justify-between">
                <span>{m.name}</span>
                <span className="text-zinc-500">{m.role}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}

export default function MatterPage(props: PageProps<"/matters/[id]">) {
  return (
    <section>
      <Link href="/matters" className="mb-4 inline-block text-sm text-zinc-500 hover:text-zinc-900">
        ← Matters
      </Link>
      <Suspense fallback={<p className="text-sm text-zinc-400">Loading matter…</p>}>
        <MatterDetail params={props.params} searchParams={props.searchParams} />
      </Suspense>
    </section>
  );
}
