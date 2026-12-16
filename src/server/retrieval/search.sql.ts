/**
 * 🔴 DEEP DIVE D2: hybrid search in one Postgres query.
 *
 *   permitted  matters this user is a member of (the ethical wall, IN the SQL)
 *   semantic   top-N by cosine distance (pgvector HNSW)
 *   keyword    top-N by ts_rank_cd over the generated tsvector (GIN)
 *   fused      Reciprocal Rank Fusion: sum of 1 / (k + rank) over both lists
 *
 * Why both: vectors miss exact tokens (clause numbers, party names, "€250,000",
 * "Article 30(2)(c)"); keywords miss paraphrase ("cap on damages" vs
 * "limitation of liability"). RRF only uses ranks, so it never has to compare
 * a cosine distance with a ts_rank score: those live on different scales and
 * normalising them is fragile (score distributions shift per query).
 *
 * Access control: org via RLS (we run inside withOrg) AND explicit org_id; matter
 * via the `permitted` CTE. A user sees the matters they are a member of. A
 * background job (userId null, "system") sees every matter of its own org, and
 * nothing outside it: RLS still applies. Never fetch broadly and filter afterwards: a top-50
 * that is mostly walled-off chunks would silently starve the user's results.
 *
 * pgvector notes:
 * - Filtered ANN: HNSW walks the graph first and applies WHERE afterwards, so a
 *   selective filter (one matter out of thousands) can return fewer than N rows.
 *   pgvector >= 0.8 fixes this with iterative index scans (set by the caller:
 *   hnsw.iterative_scan = relaxed_order). "relaxed" may return rows slightly out
 *   of order, hence the outer row_number() re-sort.
 * - <=> is cosine distance. OpenAI embeddings are unit length, so <#> (negative
 *   inner product) would rank identically and is a little cheaper.
 *
 * Keyword notes:
 * - ts_rank_cd is NOT BM25: no IDF, so a common word counts as much as a rare
 *   one. Real BM25 in Postgres: ParadeDB pg_search, or an external engine.
 * - 'simple' config = no stemming and no stopwords, language-neutral. "liability"
 *   won't match "liable"; German compounds (Haftungsbeschränkung) only match whole.
 * - websearch_to_tsquery (the spec's version) ANDs every word, so a natural
 *   question rarely matches anything. We default to OR over content words, and
 *   keep AND as mode "keyword-and" to measure the difference.
 */
import { sql, type SQL } from "drizzle-orm";
import type { Tx } from "@/server/db";
import type { Chunker } from "@/server/ingest/chunk";

export type Scope =
  | { kind: "document"; documentId: string }
  | { kind: "matter"; matterId: string }
  | { kind: "all" };

export type SearchMode = "vector" | "keyword" | "keyword-and" | "hybrid";

export type SearchRow = {
  id: string;
  documentId: string;
  documentTitle: string;
  sectionPath: string | null;
  contextHeader: string | null;
  text: string;
  pageFrom: number | null;
  pageTo: number | null;
  charStart: number | null;
  charEnd: number | null;
  tokenEstimate: number | null;
  vrank: number | null;
  vdist: number | null;
  krank: number | null;
  kscore: number | null;
  rrf: number;
};

const STOPWORDS = new Set(
  (
    "a an and any are as at be been by can do does either for from has have how if in into is it its " +
    "of on or other party parties such that the their there this to under what when where which who will " +
    "with without would agreement contract shall may must one another each " +
    "der die das und oder ist sind ein eine einer zu von mit für auf im in den dem des wie was wer"
  ).split(" "),
);

/** "Can either party transfer the contract?" -> 'transfer' (OR of content words). */
export function orTsQuery(text: string): string | null {
  const terms = (text.toLowerCase().match(/[\p{L}\p{N}]+(?:[.,][\p{N}]+)*/gu) ?? []).filter(
    (t) => t.length > 1 && !STOPWORDS.has(t),
  );
  const unique = [...new Set(terms)];
  return unique.length ? unique.map((t) => `'${t}'`).join(" | ") : null;
}

export async function searchChunks(
  tx: Tx,
  p: {
    userId: string | null; // null = system job (extraction), org-wide within RLS
    orgId: string;
    scope: Scope;
    chunker: Chunker;
    mode: SearchMode;
    qvec: number[] | null; // required for vector/hybrid
    qtext: string;
    candidates: number; // N per list before fusion
    limit: number; // rows returned
    rrfK?: number;
  },
): Promise<SearchRow[]> {
  const rrfK = p.rrfK ?? 60;
  const useVector = p.mode === "vector" || p.mode === "hybrid";
  const useKeyword = p.mode !== "vector";

  const scopeFilter =
    p.scope.kind === "document"
      ? sql`AND c.document_id = ${p.scope.documentId}`
      : p.scope.kind === "matter"
        ? sql`AND c.matter_id = ${p.scope.matterId}`
        : sql``;
  const where = sql`c.org_id = ${p.orgId}
    AND c.chunker = ${p.chunker}
    AND c.matter_id IN (SELECT matter_id FROM permitted)
    ${scopeFilter}`;

  const vec = p.qvec ? JSON.stringify(p.qvec) : null;
  const semantic: SQL =
    useVector && vec
      ? sql`SELECT id, dist, row_number() OVER (ORDER BY dist) AS rank FROM (
              SELECT c.id, c.embedding <=> ${vec}::vector AS dist
              FROM chunks c
              WHERE ${where} AND c.embedding IS NOT NULL
              ORDER BY c.embedding <=> ${vec}::vector
              LIMIT ${p.candidates}) s`
      : sql`SELECT NULL::uuid AS id, NULL::float8 AS dist, NULL::bigint AS rank WHERE false`;

  const orQuery = orTsQuery(p.qtext);
  const tsq =
    p.mode === "keyword-and"
      ? sql`websearch_to_tsquery('simple', ${p.qtext})`
      : sql`to_tsquery('simple', ${orQuery ?? ""})`;
  const keyword: SQL =
    useKeyword && (p.mode === "keyword-and" || orQuery)
      ? sql`SELECT id, score, row_number() OVER (ORDER BY score DESC) AS rank FROM (
              SELECT c.id, ts_rank_cd(c.tsv, q) AS score
              FROM chunks c, ${tsq} q
              WHERE ${where} AND c.tsv @@ q
              ORDER BY score DESC
              LIMIT ${p.candidates}) k`
      : sql`SELECT NULL::uuid AS id, NULL::float4 AS score, NULL::bigint AS rank WHERE false`;

  const order =
    p.mode === "vector"
      ? sql`f.vrank ASC`
      : p.mode === "hybrid"
        ? sql`f.rrf DESC, f.vrank ASC NULLS LAST`
        : sql`f.krank ASC`;
  const modeFilter =
    p.mode === "vector" ? sql`f.vrank IS NOT NULL` : p.mode === "hybrid" ? sql`true` : sql`f.krank IS NOT NULL`;

  const rows = await tx.execute(sql`
    WITH permitted AS (${
      p.userId
        ? sql`SELECT matter_id FROM matter_members WHERE user_id = ${p.userId}`
        : sql`SELECT id AS matter_id FROM matters WHERE org_id = ${p.orgId}`
    }),
    semantic AS (${semantic}),
    keyword AS (${keyword}),
    fused AS (
      SELECT coalesce(s.id, k.id) AS id,
             s.rank AS vrank, s.dist AS vdist, k.rank AS krank, k.score AS kscore,
             coalesce(1.0 / (${rrfK}::int + s.rank), 0) + coalesce(1.0 / (${rrfK}::int + k.rank), 0) AS rrf
      FROM semantic s FULL OUTER JOIN keyword k ON k.id = s.id
    )
    SELECT f.id, f.vrank, f.vdist, f.krank, f.kscore, f.rrf,
           c.document_id, d.title AS document_title, c.section_path, c.context_header, c.text,
           c.page_from, c.page_to, c.char_start, c.char_end, c.token_estimate
    FROM fused f
    JOIN chunks c ON c.id = f.id
    JOIN documents d ON d.id = c.document_id
    WHERE ${modeFilter}
    ORDER BY ${order}
    LIMIT ${p.limit}
  `);

  return rows.map((r) => ({
    id: r.id as string,
    documentId: r.document_id as string,
    documentTitle: r.document_title as string,
    sectionPath: r.section_path as string | null,
    contextHeader: r.context_header as string | null,
    text: r.text as string,
    pageFrom: r.page_from as number | null,
    pageTo: r.page_to as number | null,
    charStart: r.char_start as number | null,
    charEnd: r.char_end as number | null,
    tokenEstimate: r.token_estimate as number | null,
    vrank: r.vrank == null ? null : Number(r.vrank),
    vdist: r.vdist == null ? null : Number(r.vdist),
    krank: r.krank == null ? null : Number(r.krank),
    kscore: r.kscore == null ? null : Number(r.kscore),
    rrf: Number(r.rrf),
  }));
}
