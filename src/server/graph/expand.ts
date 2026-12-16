/**
 * 🟠 D14: graph expansion at question time. Retrieval finds the clauses that match
 * the question; the graph adds the clauses that CHANGE their meaning:
 *
 *   excepts (either direction)  the carve-out or override ("save that clause 7.3 shall not apply to ...")
 *   defines                     the definition of a capitalised term the clause uses
 *   references                  the section the clause points to ("as set out in Section 4.3")
 *
 * Seeds: the top re-ranked chunks Jev judged relevant (>= 0.5; at 0.3 a weak match pulled in noise). At most MAX_EXTRA
 * neighbours, exceptions first. Neighbours go through the same permission and scope
 * filter as search: an edge must never pull in a clause from a matter the user is
 * walled off from. Each added source carries a `relation` the prompt shows.
 */
import { sql } from "drizzle-orm";
import { withOrg } from "@/server/db";
import type { RetrievedChunk } from "@/server/retrieval/retrieve";
import type { Scope } from "@/server/retrieval/search.sql";
import type { CurrentUser } from "@/server/security/scope";

/** On by default since M11 step 0 (with the citation guard); GRAPH_EXPANSION=0 switches it off. */
export const GRAPH_EXPANSION = process.env.GRAPH_EXPANSION !== "0";
const SEEDS = 4;
const MIN_SEED_RELEVANCE = 0.5;
const MAX_EXTRA = 4;
const PRIORITY = { excepts: 0, defines: 1, references: 2 } as const;

type Neighbour = {
  id: string; document_id: string; document_title: string; section_path: string | null; context_header: string | null;
  text: string; page_from: number | null; page_to: number | null; char_start: number | null; char_end: number | null;
  token_estimate: number | null; seed_id: string; type: keyof typeof PRIORITY; label: string; incoming: boolean;
};

export async function expandWithGraph(user: CurrentUser, chunks: RetrievedChunk[], scope: Scope): Promise<RetrievedChunk[]> {
  const seeds = chunks.slice(0, SEEDS).filter((c) => (c.rerankScore ?? 0) >= MIN_SEED_RELEVANCE);
  if (!seeds.length) return chunks;
  const seedIds = seeds.map((c) => c.id);
  // M11: an amendment's clause follows its edge even when the question is scoped to the base document
  // (the user wants the agreement's current terms); the permission filter still applies.
  const viaAmendment = sql`(h.type = 'excepts' AND h.label LIKE 'amended by%')`;
  const scopeFilter =
    scope.kind === "document" ? sql`AND (c.document_id = ${scope.documentId} OR ${viaAmendment})` : scope.kind === "matter" ? sql`AND c.matter_id = ${scope.matterId}` : sql``;

  const rows = (await withOrg(user.orgId, (tx) =>
    tx.execute(sql`
      WITH permitted AS (SELECT matter_id FROM matter_members WHERE user_id = ${user.id}),
      hops AS (
        -- outgoing: what the seed refers to, the terms it uses, what it limits
        SELECT e.src_chunk_id AS seed_id, e.dst_chunk_id AS id, e.type, e.label, false AS incoming
        FROM clause_edges e WHERE e.src_chunk_id IN ${seedIds}
        UNION ALL
        -- incoming exceptions only: the clause that limits or overrides the seed
        SELECT e.dst_chunk_id, e.src_chunk_id, e.type, e.label, true
        FROM clause_edges e WHERE e.dst_chunk_id IN ${seedIds} AND e.type = 'excepts'
      )
      SELECT c.id, c.document_id, d.title AS document_title, c.section_path, c.context_header, c.text,
             c.page_from, c.page_to, c.char_start, c.char_end, c.token_estimate,
             h.seed_id, h.type, h.label, h.incoming
      FROM hops h
      JOIN chunks c ON c.id = h.id
      JOIN documents d ON d.id = c.document_id
      WHERE c.chunker = 'clause-v1'
        AND c.matter_id IN (SELECT matter_id FROM permitted)
        ${scopeFilter}`),
  )) as unknown as Neighbour[];

  const have = new Set(chunks.map((c) => c.id));
  const seedNo = new Map(chunks.map((c, i) => [c.id, i + 1]));
  const picked: RetrievedChunk[] = [];
  const sorted = rows.sort((a, b) => PRIORITY[a.type] - PRIORITY[b.type] || seedNo.get(a.seed_id)! - seedNo.get(b.seed_id)!);
  for (const r of sorted) {
    if (picked.length >= MAX_EXTRA) break;
    if (have.has(r.id)) continue;
    have.add(r.id);
    const n = seedNo.get(r.seed_id);
    const relation =
      r.type === "excepts" && r.label.startsWith("amended by")
        ? r.incoming ? `an amendment that changes source ${n} (${r.label}); where they differ, the amendment applies` : `the clause of the original agreement that source ${n} changes`
        : r.type === "excepts"
        ? r.incoming ? `makes an exception or limitation that applies to source ${n}` : `source ${n} makes an exception or limitation that concerns it`
        : r.type === "defines" ? `defines ${r.label}, used in source ${n}` : `${r.label}, referred to by source ${n}`;
    picked.push({
      id: r.id, documentId: r.document_id, documentTitle: r.document_title, sectionPath: r.section_path, contextHeader: r.context_header,
      text: r.text, pageFrom: r.page_from, pageTo: r.page_to, charStart: r.char_start, charEnd: r.char_end, tokenEstimate: r.token_estimate,
      vrank: null, vdist: null, krank: null, kscore: null, rrf: 0, finalRank: chunks.length + picked.length + 1, rerankScore: null, relation,
    });
  }
  return [...chunks, ...picked];
}
