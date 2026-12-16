/**
 * 🟠 D13: answer cache. The cheapest model call is the one you don't make.
 *
 * Key = sha256 of everything the answer depends on:
 *   - pipeline version: prompt version, models, citation mode, context cut, graph, re-ranker. A prompt
 *     or model change is a cache miss, no manual flush.
 *   - the normalised standalone question (after the follow-up rewrite)
 *   - the scope: this document, or this matter
 *   - the version of every document in that scope (id, sha256, last ingest). A new
 *     upload, a re-upload, or a re-ingest changes the key.
 * Never the question alone: the same question about another matter (or one the
 * user is walled off from) must never hit. The route authorises BEFORE the lookup,
 * and walls are per matter, so everyone who passes the check for a scope may see
 * the same answer for it.
 *
 * What gets cached: verified, partially verified and "not found" answers. An
 * unsupported answer is not cached: the next try may come out better.
 * Erasure deletes every row listing the document (rows hold quotes).
 */
import { createHash } from "node:crypto";
import { and, asc, eq, gt, sql, inArray } from "drizzle-orm";
import { schema, withOrg } from "@/server/db";
import { RERANK_MODELS } from "@/server/retrieval/rerank";
import type { Scope } from "@/server/retrieval/search.sql";
import type { CurrentUser } from "@/server/security/scope";
import type { Verdict } from "./policy";
import { GRAPH_EXPANSION } from "@/server/graph/expand";
import { ABSENCE_VERSION } from "./absence";
import { ANALYSIS_VERSION } from "./analyse";
import { CITATION_GUARD } from "./citation-guard";
import { ROLES_VERSION } from "@/server/profile/roles";
import { CITATION_MODE, COMPARISON, CONTEXT_MIN_RELEVANCE, MATTER_CONTEXT } from "./pipeline";
import { REQUIREMENTS_VERSION } from "./requirements";
import { MODELS, PROMPT_VERSION } from "./prompt";
import type { AskDataParts } from "./types";

const TTL_DAYS = 7;
const CACHEABLE: Verdict[] = ["verified", "partially_verified", "not_found", "verified_absent"];

export type CachedAnswer = {
  retrieval: AskDataParts["retrieval"];
  answer: string;
  verdict: Verdict;
  citations: NonNullable<AskDataParts["citations"]["items"]>;
};

/** Lower case, single spaces, no trailing punctuation: "What is the cap? " = "what is the cap". */
export const normaliseQuestion = (q: string) => q.toLowerCase().replace(/\s+/g, " ").trim().replace(/[\s?.!]+$/, "");

export async function cacheKey(user: CurrentUser, question: string, scope: Scope, reranker: string | null): Promise<string> {
  const { documents } = schema;
  const docs = await withOrg(user.orgId, (tx) =>
    tx
      .select({ id: documents.id, sha: documents.sha256, at: documents.ingestFinishedAt })
      .from(documents)
      .where(scope.kind === "document" ? eq(documents.id, scope.documentId) : scope.kind === "matter" ? eq(documents.matterId, scope.matterId) : sql`false`)
      .orderBy(asc(documents.id)),
  );
  // M11 step 2: a lawyer confirming or rejecting a party role changes answers about it.
  const roles = docs.length ? await withOrg(user.orgId, (tx) =>
    tx.select({ k: sql<string>`${schema.partyRoles.id}::text || ':' || ${schema.partyRoles.status} || ':' || ${schema.partyRoles.p}` })
      .from(schema.partyRoles).where(inArray(schema.partyRoles.contractId, docs.map((d) => d.id))).orderBy(asc(schema.partyRoles.id)),
  ) : [];
  const material = {
    pipeline: [PROMPT_VERSION, MODELS.answer, MODELS.quotes, CITATION_MODE, CONTEXT_MIN_RELEVANCE, GRAPH_EXPANSION, CITATION_GUARD, ANALYSIS_VERSION, ABSENCE_VERSION, ROLES_VERSION, REQUIREMENTS_VERSION, COMPARISON, MATTER_CONTEXT, reranker, reranker ? RERANK_MODELS[reranker as keyof typeof RERANK_MODELS] : null],
    question: normaliseQuestion(question),
    scope,
    documents: docs.map((d) => `${d.id}:${d.sha}:${d.at?.toISOString() ?? "-"}`),
    roles: roles.map((r) => r.k),
  };
  return createHash("sha256").update(JSON.stringify(material)).digest("hex");
}

export async function getCachedAnswer(user: CurrentUser, key: string): Promise<CachedAnswer | null> {
  const { answerCache: c } = schema;
  return withOrg(user.orgId, async (tx) => {
    const [row] = await tx
      .update(c)
      .set({ hits: sql`${c.hits} + 1` })
      .where(and(eq(c.key, key), gt(c.expiresAt, new Date())))
      .returning({ value: c.value });
    return (row?.value as CachedAnswer) ?? null;
  });
}

export async function putCachedAnswer(user: CurrentUser, key: string, scope: Scope, value: CachedAnswer) {
  if (!CACHEABLE.includes(value.verdict)) return;
  const sourceDocs = (value.retrieval.sources ?? []).map((s) => s.documentId).filter(Boolean); // a calculation source has no document
  const documentIds = [...new Set([...(scope.kind === "document" ? [scope.documentId] : []), ...sourceDocs])];
  const expiresAt = new Date(Date.now() + TTL_DAYS * 86_400_000);
  await withOrg(user.orgId, (tx) =>
    tx
      .insert(schema.answerCache)
      .values({ orgId: user.orgId, key, documentIds, value, expiresAt })
      .onConflictDoUpdate({ target: [schema.answerCache.orgId, schema.answerCache.key], set: { value, documentIds, expiresAt, hits: 0 } }),
  );
}
