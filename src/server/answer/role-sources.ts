/**
 * 🟠 M11 step 2: role sources. "Is Nimbus a TLPT tester under DORA?" and "Does DORA
 * require Nimbus to carry insurance?" need two things search doesn't fetch by the
 * question's words: what Nimbus IS under DORA, and the definition that makes it so.
 *
 * When (truth table, in code):
 *   no subject party and no contract named              -> nothing
 *   "the Nimbus agreement" named (no subject)           -> the roles of every party of that contract
 *   type applicability, or the question names a regulation in scope
 *     and the subject has usable roles (p >= 0.7 or confirmed, not rejected)
 *                                                       -> add, per role (at most 2): the role's
 *                                                          definition; once: the contract's preamble
 *                                                          the role was judged from
 *   otherwise                                           -> nothing (a plain contract question
 *                                                          doesn't need DORA's definitions)
 *
 *   the question names a regulation in scope           -> also: the regulation's provisions that deal with
 *                                                          the subject (TOPIC_CHECK over all its clauses, top 4)
 *
 * The added sources carry a `relation` saying what they are, and the gate doesn't
 * abstain on them: whether they answer the question is the model's call, its citations
 * are verified like any other, and the answer gets the review flag.
 */
import { and, asc, eq, inArray } from "drizzle-orm";
import { schema, withOrg } from "@/server/db";
import { usableRoles } from "@/server/profile/roles";
import type { RetrievedChunk } from "@/server/retrieval/retrieve";
import type { Scope } from "@/server/retrieval/search.sql";
import type { CurrentUser } from "@/server/security/scope";
import { ABSENCE_BELOW } from "./policy";
import { docsInScope, namedRegulation, topicScores } from "./absence";
import type { Analysis } from "./analyse";

const MAX_ROLES = 3;
const MAX_REGULATION_HITS = 4;

export async function roleSources(user: CurrentUser, analysis: Analysis, question: string, scope: Scope, have: RetrievedChunk[]): Promise<RetrievedChunk[]> {
  // Whose roles: the subject party; or, for "the Nimbus agreement", every party of that contract.
  const contractsOf = analysis.subject ? analysis.subject.documentIds : analysis.documentRefs.flatMap((p) => p.documentIds);
  if (!contractsOf.length) return [];
  const docs = await docsInScope(user, scope); // the wall: only documents this user may see
  if (analysis.type !== "applicability" && !namedRegulation(question, docs)) return [];
  const visible = new Set(docs.map((d) => d.id));
  const contracts = [...new Set(contractsOf)].filter((id) => visible.has(id));
  const roles = (await usableRoles(user.orgId, contracts))
    .filter((r) => (!analysis.subject || r.party === analysis.subject.name) && visible.has(r.regulationId) && r.definitionChunkId)
    .slice(0, MAX_ROLES);
  if (!roles.length) return [];

  const ids = new Set(have.map((c) => c.id));
  const chunkIds = roles.map((r) => r.definitionChunkId!);
  const rows = await withOrg(user.orgId, async (tx) => {
    const cols = {
      id: schema.chunks.id, documentId: schema.chunks.documentId, documentTitle: schema.documents.title, sectionPath: schema.chunks.sectionPath,
      contextHeader: schema.chunks.contextHeader, text: schema.chunks.text, pageFrom: schema.chunks.pageFrom, pageTo: schema.chunks.pageTo,
      charStart: schema.chunks.charStart, charEnd: schema.chunks.charEnd, tokenEstimate: schema.chunks.tokenEstimate,
    };
    const defs = await tx.select(cols).from(schema.chunks).innerJoin(schema.documents, eq(schema.documents.id, schema.chunks.documentId)).where(inArray(schema.chunks.id, chunkIds));
    const preamble = await tx.select(cols).from(schema.chunks).innerJoin(schema.documents, eq(schema.documents.id, schema.chunks.documentId))
      .where(and(eq(schema.chunks.documentId, roles[0].contractId), eq(schema.chunks.chunker, "clause-v1"))).orderBy(asc(schema.chunks.ord)).limit(1);
    return { defs, preamble };
  });

  const out: RetrievedChunk[] = [];
  const add = (c: (typeof rows.defs)[number], relation: string) => {
    if (ids.has(c.id)) return;
    ids.add(c.id);
    out.push({ ...c, vrank: null, vdist: null, krank: null, kscore: null, rrf: 0, finalRank: have.length + out.length + 1, rerankScore: null, relation } as RetrievedChunk);
  };
  for (const r of roles) {
    const def = rows.defs.find((d) => d.id === r.definitionChunkId);
    const how = r.status === "confirmed" ? "confirmed by a lawyer" : `judged from the contract, p ${r.p.toFixed(2)}, not yet confirmed`;
    if (def) add(def, `role: defines "${r.role}" (${r.ref}); ${r.party} falls under it (${how})`);
  }
  if (rows.preamble[0]) add(rows.preamble[0], `role: the preamble of the contract these roles were judged from`);

  // The question names the regulation ("Does DORA require Nimbus to carry insurance?"): search ranks
  // provisions by "does this answer it?", and DORA's only insurance rule (testers, Art. 27) doesn't.
  // So check the whole regulation for the subject, like the absence sweep does for a contract.
  const reg = namedRegulation(question, docs);
  if (reg) {
    const regChunks = await withOrg(user.orgId, (tx) =>
      tx.select({ id: schema.chunks.id, documentId: schema.chunks.documentId, documentTitle: schema.documents.title, sectionPath: schema.chunks.sectionPath,
        contextHeader: schema.chunks.contextHeader, text: schema.chunks.text, pageFrom: schema.chunks.pageFrom, pageTo: schema.chunks.pageTo,
        charStart: schema.chunks.charStart, charEnd: schema.chunks.charEnd, tokenEstimate: schema.chunks.tokenEstimate })
        .from(schema.chunks).innerJoin(schema.documents, eq(schema.documents.id, schema.chunks.documentId))
        .where(and(eq(schema.chunks.documentId, reg.id), eq(schema.chunks.chunker, "clause-v1"))).orderBy(asc(schema.chunks.ord)),
    );
    const scores = await topicScores(question, regChunks, new Map([[reg.id, reg.title]]));
    regChunks.map((c, i) => ({ c, s: scores[i] })).filter((x) => x.s >= ABSENCE_BELOW).sort((a, b) => b.s - a.s).slice(0, MAX_REGULATION_HITS)
      .forEach(({ c, s }) => add(c, `role: a provision of ${reg.title} that deals with the subject of the question (whole-regulation check, p ${s.toFixed(2)})`));
  }
  return out;
}
