import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { RERANKERS, rerankerConfigured, type Reranker } from "@/server/retrieval/rerank";
import { retrieve } from "@/server/retrieval/retrieve";
import type { SearchMode } from "@/server/retrieval/search.sql";
import { getMatterFor } from "@/server/security/scope";
import { getCurrentUser } from "@/server/session";

/**
 * Retrieval debugger: one query, every stage visible. Shows each result's rank
 * in the vector list, the keyword list, the fused RRF score and the re-rank
 * score, plus per-stage latency. This is the page to demo D2/D3 with.
 */
type Props = PageProps<"/matters/[id]/search">;
const MODES: SearchMode[] = ["hybrid", "vector", "keyword", "keyword-and"];
const field = "rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm";

async function Search({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const { id } = await params;
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const q = one(sp.q).trim();
  const mode = (MODES as string[]).includes(one(sp.mode)) ? (one(sp.mode) as SearchMode) : "hybrid";
  const chunker = one(sp.chunker) === "fixed-800" ? "fixed-800" : "clause-v1";
  const docId = one(sp.doc);
  const rerankParam = one(sp.rerank) === "1" ? "cohere" : one(sp.rerank); // "1" = old checkbox links
  const reranker = (RERANKERS as string[]).includes(rerankParam) ? (rerankParam as Reranker) : null;

  const user = await getCurrentUser();
  const matter = await getMatterFor(user, id);
  if (!matter) notFound();
  const doc = matter.documents.find((d) => d.id === docId);

  const result = q
    ? await retrieve(user, q, {
        scope: doc ? { kind: "document", documentId: doc.id } : { kind: "matter", matterId: matter.id },
        mode,
        chunker,
        k: 10,
        rerank: reranker,
      })
    : null;

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Search · {matter.name}</h1>
      <form className="my-4 flex flex-wrap items-center gap-2 rounded-lg border border-zinc-200 bg-white p-3">
        <input name="q" defaultValue={q} placeholder="Ask about these documents…" className={`${field} min-w-72 flex-1`} />
        <select name="mode" defaultValue={mode} className={field} aria-label="Mode">
          {MODES.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
        <select name="chunker" defaultValue={chunker} className={field} aria-label="Chunker">
          <option value="clause-v1">clause-v1</option>
          <option value="fixed-800">fixed-800</option>
        </select>
        <select name="doc" defaultValue={docId} className={`${field} max-w-56`} aria-label="Scope">
          <option value="">Whole matter</option>
          {matter.documents.map((d) => (
            <option key={d.id} value={d.id}>
              {d.title}
            </option>
          ))}
        </select>
        <select name="rerank" defaultValue={reranker ?? ""} className={field} aria-label="Re-rank">
          <option value="">No re-rank</option>
          {RERANKERS.map((r) => (
            <option key={r} value={r} disabled={!rerankerConfigured(r)}>
              Re-rank: {r}
              {rerankerConfigured(r) ? "" : " (no API key)"}
            </option>
          ))}
        </select>
        <button className="rounded-md bg-zinc-900 px-3 py-1 text-sm text-white">Search</button>
      </form>

      {result && (
        <>
          <p className="mb-3 text-xs text-zinc-500">
            embed {result.timings.embedMs} ms · sql {result.timings.sqlMs} ms · re-rank{" "}
            {result.reranked ? `${result.timings.rerankMs} ms (${result.reranked})` : "off"} · total {result.timings.totalMs} ms ·{" "}
            {result.results.length} results
          </p>
          {result.results.length === 0 && (
            <p className="rounded-lg border border-dashed border-zinc-300 p-6 text-sm text-zinc-500">
              Nothing found. In keyword modes this usually means none of the query&apos;s words appear verbatim.
            </p>
          )}
          <ol className="space-y-2">
            {result.results.map((r) => (
              <li key={r.id} className="rounded-lg border border-zinc-200 bg-white p-3">
                <div className="mb-1 flex flex-wrap gap-x-3 text-xs text-zinc-500">
                  <span className="font-mono font-semibold text-zinc-900">#{r.finalRank}</span>
                  <Link href={`/matters/${matter.id}/documents/${r.documentId}?chunker=${chunker}`} className="hover:underline">
                    {r.documentTitle}
                  </Link>
                  <span className="text-zinc-800">{r.sectionPath ?? "(no section)"}</span>
                  <span>p.{r.pageFrom}</span>
                  <span className="font-mono">vector #{r.vrank ?? "–"}</span>
                  <span className="font-mono">keyword #{r.krank ?? "–"}</span>
                  <span className="font-mono">rrf {r.rrf.toFixed(4)}</span>
                  {r.rerankScore != null && (
                    <span className="font-mono">
                      {result.reranked === "jev" ? "P(answers)" : "rerank"} {r.rerankScore.toFixed(3)}
                    </span>
                  )}
                </div>
                <p className="line-clamp-3 text-sm">{r.text}</p>
              </li>
            ))}
          </ol>
        </>
      )}
    </>
  );
}

export default function SearchPage(props: Props) {
  return (
    <section>
      <Suspense fallback={<p className="text-sm text-zinc-400">Searching…</p>}>
        <Search params={props.params} searchParams={props.searchParams} />
      </Suspense>
    </section>
  );
}
