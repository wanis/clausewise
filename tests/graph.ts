/**
 * H  Graph expansion vs ethical walls (M10). An edge may point anywhere in the org
 * (a bad extractor, a future cross-document edge). Expansion must still only return
 * clauses the user may see. Deterministic: a planted edge, no model calls.
 */
import { and, eq } from "drizzle-orm";
import { adminDb, schema } from "../src/server/db";
import { pruneGraphMarkers } from "../src/server/answer/citation-guard";
import { expandWithGraph } from "../src/server/graph/expand";
import type { RetrievedChunk } from "../src/server/retrieval/retrieve";
import { findUser } from "../src/server/security/scope";
import { SEED } from "../seed/ids";

type Check = (label: string, ok: boolean, detail?: string) => void;

export async function graphChecks(check: Check, section: (t: string) => void) {
  section("H  Graph expansion respects ethical walls");
  const jonas = (await findUser(SEED.users.jonas))!; // member of Cloud Vendor, not of Falcon
  const anna = (await findUser(SEED.users.anna))!;
  const chunkOf = async (title: string) => {
    const [r] = await adminDb.select({ c: schema.chunks, title: schema.documents.title }).from(schema.chunks)
      .innerJoin(schema.documents, eq(schema.documents.id, schema.chunks.documentId))
      .where(and(eq(schema.documents.title, title), eq(schema.chunks.chunker, "clause-v1"))).limit(1);
    return r.c;
  };
  const seed = await chunkOf("Nimbus Cloud Services Agreement");
  const walled = await chunkOf("geheimhaltungsvereinbarung"); // in Project Falcon
  const asRetrieved = { ...seed, documentTitle: "Nimbus", vrank: 1, vdist: 0, krank: 1, kscore: 1, rrf: 1, finalRank: 1, rerankScore: 0.9 } as unknown as RetrievedChunk;

  // Plant an edge into the walled matter, as a buggy extractor might.
  await adminDb.insert(schema.clauseEdges).values({
    orgId: seed.orgId, documentId: seed.documentId, srcChunkId: seed.id, dstChunkId: walled.id, type: "references",
    label: "planted", evidence: "test", confidence: 1, method: "rule", extractorVersion: "test",
  }).onConflictDoNothing();
  try {
    // Unscoped question: only the permission filter (matter membership) stands between Jonas and the NDA.
    const forJonas = await expandWithGraph(jonas, [asRetrieved], { kind: "all" });
    check("an edge into a walled matter is not followed (Jonas, no scope: the wall alone)", !forJonas.some((c) => c.id === walled.id));
    const forAnna = await expandWithGraph(anna, [asRetrieved], { kind: "all" });
    check("control: the same edge IS followed for Anna, who is on Falcon (so the test can fail)", forAnna.some((c) => c.id === walled.id));
    const forAnnaOtherScope = await expandWithGraph(anna, [asRetrieved], { kind: "matter", matterId: SEED.matters.cloudVendor });
    check("an edge out of the question's scope is not followed (Anna, scope = Cloud Vendor)", !forAnnaOtherScope.some((c) => c.id === walled.id));
  } finally {
    await adminDb.delete(schema.clauseEdges).where(and(eq(schema.clauseEdges.srcChunkId, seed.id), eq(schema.clauseEdges.dstChunkId, walled.id)));
  }

  // M11 step 0: the citation guard may only hide a marker when the claim stays supported.
  section("H2 Citation guard for graph-added sources");
  const graph = (n: number) => n >= 5; // sources 5+ were added by the graph
  const prune = (a: string, verified: number[]) => pruneGraphMarkers(a, graph, new Set(verified)).answer;
  check("unverified graph marker next to a verified one is removed", prune("Lost profits are recoverable [1][5].", [1]) === "Lost profits are recoverable [1].");
  check("an unverified graph marker that is a sentence's only citation is kept", prune("Only the graph source says this [5].", []) === "Only the graph source says this [5].");
  check("an unverified marker of a retrieved (non-graph) source is never removed", prune("Retrieved but unverified [2][1].", [1]) === "Retrieved but unverified [2][1].");
  check("removal is per sentence: the same marker stays where it stands alone", prune("A [1][5]. B [5].", [1]) === "A [1]. B [5].");
  check("a verified graph marker is kept", prune("Clause 7.3 applies [1][6].", [1, 6]) === "Clause 7.3 applies [1][6].");
}
