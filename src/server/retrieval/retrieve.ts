/**
 * The retrieval pipeline used by search, chat (M3) and evals:
 *
 *   embed query -> hybrid SQL (top `fuseLimit`) -> re-rank -> top `k`
 *
 * Every stage is timed, so the search page and the eval report can show where
 * the latency goes (D13).
 */
import { sql } from "drizzle-orm";
import { withOrg } from "@/server/db";
import type { Chunker } from "@/server/ingest/chunk";
import { embedQuery } from "@/server/ingest/embed";
import type { CurrentUser } from "@/server/security/scope";
import { stage } from "@/server/telemetry";
import { rerankCandidates, type Reranker } from "./rerank";
import { searchChunks, type Scope, type SearchMode, type SearchRow } from "./search.sql";

export type RetrieveOptions = {
  scope: Scope;
  mode?: SearchMode;
  chunker?: Chunker;
  k?: number; // results returned
  candidates?: number; // per list (vector, keyword) before fusion
  fuseLimit?: number; // fused results handed to the re-ranker
  rerank?: Reranker | null; // which re-ranker, or none
  qvec?: number[]; // precomputed query embedding (evals embed all questions in one batch)
};

/** Who is searching: a signed-in user (matter ACL applies) or a background job of one org. */
export type Actor = CurrentUser | { kind: "system"; orgId: string };

export type RetrievedChunk = SearchRow & { finalRank: number; rerankScore: number | null; relation?: string }; // relation: added by graph expansion (M10)

export type Retrieval = {
  results: RetrievedChunk[];
  reranked: Reranker | null;
  rerankInputTokens: number; // Jev reports billable tokens; Cohere bills per search
  timings: { embedMs: number; sqlMs: number; rerankMs: number; totalMs: number };
};

export async function retrieve(actor: Actor, query: string, o: RetrieveOptions): Promise<Retrieval> {
  const userId = "kind" in actor ? null : actor.id;
  const mode = o.mode ?? "hybrid";
  const k = o.k ?? 8;
  const fuseLimit = o.fuseLimit ?? 30;
  const t0 = performance.now();

  const needsVector = mode === "vector" || mode === "hybrid";
  const qvec = needsVector ? (o.qvec ?? (await embedQuery(query))) : null;
  const t1 = performance.now();

  const rows = await stage("hybrid-search", async (span) => {
    const found = await withOrg(actor.orgId, async (tx) => {
      // Filtered ANN (see search.sql.ts). SET LOCAL lasts until the end of this transaction.
      await tx.execute(sql`SET LOCAL hnsw.ef_search = 100`);
      await tx.execute(sql`SET LOCAL hnsw.iterative_scan = relaxed_order`);
      return searchChunks(tx, {
        userId,
        orgId: actor.orgId,
        scope: o.scope,
        chunker: o.chunker ?? "clause-v1",
        mode,
        qvec,
        qtext: query,
        candidates: o.candidates ?? 50,
        limit: o.rerank ? fuseLimit : Math.max(k, fuseLimit),
      });
    });
    span.update({
      input: { query, mode, scope: o.scope, chunker: o.chunker ?? "clause-v1" },
      output: found.slice(0, 10).map((r) => ({ section: r.sectionPath, vrank: r.vrank, krank: r.krank, rrf: Number(r.rrf.toFixed(4)) })),
      metadata: { candidates: found.length },
    });
    return found;
  }, "retriever");
  const t2 = performance.now();

  let ordered: RetrievedChunk[] = rows.map((r, i) => ({ ...r, finalRank: i + 1, rerankScore: null }));
  let reranked: Reranker | null = null;
  let rerankInputTokens = 0;
  if (o.rerank && rows.length) {
    const reranker = o.rerank;
    const ranking = await stage(`rerank-${reranker}`, async (span) => {
      const out = await rerankCandidates(reranker, query, rows.map((r) => ({ document: r.documentTitle, section: r.sectionPath, text: r.text })), k);
      span.update({
        input: { query, candidates: rows.length },
        output: out?.slice(0, 5).map((x) => ({ section: rows[x.index].sectionPath, score: Number(x.score.toFixed(3)) })),
        metadata: { reranker, inputTokens: out?.usage?.inputTokens ?? null },
      });
      return out;
    }, "retriever");
    if (ranking) {
      reranked = o.rerank;
      rerankInputTokens = ranking.usage?.inputTokens ?? 0;
      ordered = ranking.map((r, i) => ({ ...rows[r.index], finalRank: i + 1, rerankScore: r.score }));
    }
  }
  const t3 = performance.now();

  return {
    results: ordered.slice(0, k),
    reranked,
    rerankInputTokens,
    timings: {
      embedMs: Math.round(t1 - t0),
      sqlMs: Math.round(t2 - t1),
      rerankMs: Math.round(t3 - t2),
      totalMs: Math.round(t3 - t0),
    },
  };
}
