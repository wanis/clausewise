import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ScrollToHighlight } from "@/components/scroll-to-highlight";
import { getDocumentTextFor } from "@/server/security/scope";
import { getCurrentUser } from "@/server/session";

/**
 * Document viewer: the parsed text, page by page, with ?start=&end= (character
 * offsets into the full document text, as stored on chunks and returned by
 * citation verification) highlighted and scrolled into view.
 */
type Props = PageProps<"/matters/[id]/documents/[docId]/view">;

async function Viewer({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const { id, docId } = await params;
  const sp = await searchParams;
  const start = Number(Array.isArray(sp.start) ? sp.start[0] : sp.start);
  const end = Number(Array.isArray(sp.end) ? sp.end[0] : sp.end);
  const hasRange = Number.isFinite(start) && Number.isFinite(end) && end > start;

  const user = await getCurrentUser();
  const doc = await getDocumentTextFor(user, id, docId);
  if (!doc) notFound();

  // The first page that contains part of the range carries id="hl" (scroll target).
  const firstHit = hasRange ? doc.pages.findIndex((p) => start < p.charStart + p.text.length && end > p.charStart) : -1;
  return (
    <>
      <Link href={`/matters/${id}/documents/${doc.id}`} className="mb-4 inline-block text-sm text-zinc-500 hover:text-zinc-900">
        ← Chunks of this document
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight">{doc.title}</h1>
      <p className="mb-6 text-xs text-zinc-500">
        {doc.filename} · {doc.pages.length} page{doc.pages.length === 1 ? "" : "s"}
        {hasRange && ` · highlighting characters ${start}–${end}`}
      </p>
      {hasRange && <ScrollToHighlight />}
      <div className="space-y-6">
        {doc.pages.map((p, idx) => {
          const pStart = p.charStart;
          const pEnd = p.charStart + p.text.length;
          const overlaps = hasRange && start < pEnd && end > pStart;
          let body: React.ReactNode = p.text;
          if (overlaps) {
            const a = Math.max(start, pStart) - pStart;
            const b = Math.min(end, pEnd) - pStart;
            body = (
              <>
                {p.text.slice(0, a)}
                <mark id={idx === firstHit ? "hl" : undefined} className="rounded bg-yellow-200 px-0.5">
                  {p.text.slice(a, b)}
                </mark>
                {p.text.slice(b)}
              </>
            );
          }
          return (
            <article key={p.pageNo} className="rounded-lg border border-zinc-200 bg-white p-5">
              <p className="mb-2 text-xs font-medium text-zinc-400">Page {p.pageNo}</p>
              <p className="whitespace-pre-wrap text-sm leading-relaxed">{body}</p>
            </article>
          );
        })}
      </div>
    </>
  );
}

export default function ViewPage(props: Props) {
  return (
    <section>
      <Suspense fallback={<p className="text-sm text-zinc-400">Loading document…</p>}>
        <Viewer params={props.params} searchParams={props.searchParams} />
      </Suspense>
    </section>
  );
}
