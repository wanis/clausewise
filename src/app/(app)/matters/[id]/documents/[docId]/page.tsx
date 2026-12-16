import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AutoRefresh } from "@/components/auto-refresh";
import { IN_PROGRESS, StatusBadge } from "@/components/status-badge";
import { DocumentProfileCard } from "@/components/document-profile";
import { getDocumentFor, getProfileFor } from "@/server/security/scope";
import { getCurrentUser } from "@/server/session";
import { reingestDocument } from "../../actions";

type Props = PageProps<"/matters/[id]/documents/[docId]">;
type Params = Props["params"];

/**
 * Chunk inspector: see exactly what retrieval will see. This is the page to
 * stare at while working on D1.
 */
async function DocumentDetail({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const { id, docId } = await params;
  const chunker = (await searchParams).chunker === "fixed-800" ? "fixed-800" : "clause-v1";
  const user = await getCurrentUser();
  const doc = await getDocumentFor(user, id, docId, chunker);
  if (!doc) notFound();
  const profile = await getProfileFor(user, id, docId);

  const totalTokens = doc.chunks.reduce((n, c) => n + (c.tokenEstimate ?? 0), 0);
  const embedded = doc.chunks.filter((c) => c.embedded).length;

  return (
    <>
      <AutoRefresh active={IN_PROGRESS.has(doc.status)} />
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{doc.title}</h1>
          <p className="mt-1 text-xs text-zinc-500">
            {doc.filename} · {doc.kind} · {doc.lang} · sha256 {doc.sha256.slice(0, 12)}…
          </p>
        </div>
        <StatusBadge status={doc.status} />
      </div>

      <dl className="my-6 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        {[
          ["Pages", doc.pageCount ?? "–"],
          ["Chunks", doc.chunks.length],
          ["Embedded", `${embedded} / ${doc.chunks.length}`],
          ["~Tokens", totalTokens.toLocaleString("en")],
        ].map(([k, v]) => (
          <div key={k} className="rounded-lg border border-zinc-200 bg-white p-3">
            <dt className="text-xs text-zinc-500">{k}</dt>
            <dd className="text-lg font-semibold">{v}</dd>
          </div>
        ))}
      </dl>

      {profile && <DocumentProfileCard profile={profile.profile} matterId={id} documentId={doc.id} />}

      {doc.chunkSets.length > 1 && (
        <nav className="mb-4 flex gap-2 text-sm" aria-label="Chunk sets">
          {doc.chunkSets.map((set) => (
            <Link
              key={set}
              href={`/matters/${id}/documents/${doc.id}?chunker=${set}`}
              className={`rounded-md px-3 py-1 ${set === doc.chunker ? "bg-zinc-900 text-white" : "border border-zinc-300 bg-white"}`}
            >
              {set}
            </Link>
          ))}
        </nav>
      )}

      {doc.error && <p className="mb-4 rounded-md bg-red-50 p-3 text-sm text-red-800">{doc.error}</p>}

      <form action={reingestDocument.bind(null, id, doc.id)} className="mb-6 flex items-center gap-2 text-sm">
        <select
          name="chunker"
          defaultValue={doc.chunker}
          className="rounded-md border border-zinc-300 bg-white px-2 py-1"
          aria-label="Chunker"
        >
          <option value="clause-v1">Clause chunks</option>
          <option value="fixed-800">Fixed 800 tokens</option>
        </select>
        <button className="rounded-md border border-zinc-300 bg-white px-3 py-1 hover:bg-zinc-50">
          Re-run ingest
        </button>
      </form>

      <ol className="space-y-3">
        {doc.chunks.map((c) => (
          <li key={c.id} className="rounded-lg border border-zinc-200 bg-white p-4">
            <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
              <span className="font-mono">#{c.ord}</span>
              <span className="font-medium text-zinc-800">{c.sectionPath ?? "(no section)"}</span>
              <span>
                p.{c.pageFrom}
                {c.pageTo !== c.pageFrom && `–${c.pageTo}`}
              </span>
              <span>~{c.tokenEstimate} tokens</span>
              <span className="font-mono">
                chars {c.charStart}–{c.charEnd}
              </span>
              <span>{c.embedded ? "embedded" : "no vector"}</span>
            </div>
            <p className="mb-2 rounded bg-zinc-50 px-2 py-1 font-mono text-xs text-zinc-600">
              {c.contextHeader}
            </p>
            <p className="whitespace-pre-wrap text-sm leading-relaxed">{c.text}</p>
          </li>
        ))}
      </ol>
    </>
  );
}

export default function DocumentPage(props: Props) {
  return (
    <section>
      <Suspense fallback={<p className="text-sm text-zinc-400">Loading document…</p>}>
        <BackLink params={props.params} />
        <DocumentDetail params={props.params} searchParams={props.searchParams} />
      </Suspense>
    </section>
  );
}

async function BackLink({ params }: { params: Params }) {
  const { id } = await params;
  return (
    <Link href={`/matters/${id}`} className="mb-4 inline-block text-sm text-zinc-500 hover:text-zinc-900">
      ← Matter
    </Link>
  );
}
