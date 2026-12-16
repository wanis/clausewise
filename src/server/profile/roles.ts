/**
 * 🟠 M11 step 2: party roles. For each contract party x each actor a regulation in the
 * same matter defines, one Jev Noul: "does this party fall under this definition?"
 *
 *   p >= 0.7      used in answers (context header, retrieval, role sources), status "proposed"
 *                 until a lawyer confirms or rejects it on the matter page
 *   0.3 - 0.7     stored and shown as "unclear", never used in answers
 *   < 0.3         not stored
 *
 * The evidence is the contract's own beginning (preamble, recitals, first definitions):
 * that's where "the Customer is a credit institution subject to DORA" and "Services
 * means infrastructure-as-a-service …" are. The `false` criterion names the trap: a
 * definition that needs a fact the contract doesn't give (a formal designation, a place
 * of establishment) is not met just because the party is the right kind of company.
 *
 * A human decision (confirmed / rejected) is never overwritten by a re-run.
 */
import { noul, type NoulQuestion } from "@typesafe-ai/sdk";
import { and, asc, eq, inArray, notInArray, sql } from "drizzle-orm";
import { schema, withOrg } from "@/server/db";
import { client, RERANK_MODELS, rerankerConfigured } from "@/server/retrieval/rerank";
import type { ContractProfile, RegulationProfile } from "./types";

export const ROLES_VERSION = "roles-v1";
export const ROLE_USE_P = 0.7;
const ROLE_KEEP_P = 0.3;
const HEAD_CHARS = 3000;

export const ROLE_CHECK = {
  question: "Does `party` fall under this definition from `regulation`?",
  criteria: {
    true: "The contract shows the party is the kind of entity, or does the kind of thing, that the definition describes.",
    false: "The contract shows the party is a different kind of entity, or the definition needs a fact the contract doesn't give, such as a formal designation by an authority or a place of establishment the party doesn't have.",
  },
} as const;

type Row = typeof schema.partyRoles.$inferInsert;

export async function buildPartyRoles(orgId: string, matterId: string): Promise<{ judged: number; used: number; unclear: number }> {
  if (!rerankerConfigured("jev")) return { judged: 0, used: 0, unclear: 0 };
  const docs = await withOrg(orgId, (tx) =>
    tx.select({ id: schema.documents.id, title: schema.documents.title, kind: schema.documents.kind, profile: schema.documentProfiles.profile })
      .from(schema.documents).innerJoin(schema.documentProfiles, eq(schema.documentProfiles.documentId, schema.documents.id))
      .where(eq(schema.documents.matterId, matterId)),
  );
  const regulations = docs.filter((d) => d.kind === "regulation");
  const contracts = docs.filter((d) => d.kind !== "regulation");
  const rows: Row[] = [];
  let judged = 0;

  for (const c of contracts) {
    const profile = c.profile as ContractProfile;
    const parties = profile.parties.filter((p) => /\p{L}/u.test(p.name.text));
    if (!parties.length || !regulations.length) continue;
    const head = await withOrg(orgId, (tx) =>
      tx.select({ text: schema.chunks.text }).from(schema.chunks)
        .where(and(eq(schema.chunks.documentId, c.id), eq(schema.chunks.chunker, "clause-v1"))).orderBy(asc(schema.chunks.ord)).limit(12),
    );
    const contractHead = head.map((h) => h.text).join("\n").slice(0, HEAD_CHARS);

    for (const r of regulations) {
      const roles = (r.profile as RegulationProfile).roles;
      for (const party of parties) {
        const questions: Record<string, NoulQuestion> = {};
        roles.forEach((role, i) => {
          questions[`r${i}`] = noul({ question: ROLE_CHECK.question, role: role.term, definition: role.definition.text.slice(0, 1200) }, ROLE_CHECK.criteria);
        });
        const res = await client().systemOne({
          state: {
            regulation: r.title,
            party: { name: party.name.text, called_in_contract: party.definedAs ? `the ${party.definedAs.text}` : null },
            contract: { title: c.title, beginning: contractHead },
          },
          questions,
          model: RERANK_MODELS.jev,
        });
        judged += roles.length;
        roles.forEach((role, i) => {
          const p = Math.round((res.answers[`r${i}`]?.noul ?? 0) * 100) / 100;
          if (p < ROLE_KEEP_P) return;
          rows.push({ orgId, matterId, contractId: c.id, party: party.name.text, regulationId: r.id, role: role.term, ref: role.ref, definitionChunkId: role.chunkId, p, judgeVersion: ROLES_VERSION });
        });
      }
    }
  }

  await withOrg(orgId, async (tx) => {
    const pr = schema.partyRoles;
    // Proposed rows that no longer reach the keep threshold go; human decisions stay.
    const keepKeys = rows.map((x) => `${x.contractId}|${x.party}|${x.regulationId}|${x.role}`);
    await tx.delete(pr).where(and(
      eq(pr.matterId, matterId), eq(pr.status, "proposed"),
      keepKeys.length ? notInArray(sql`${pr.contractId}::text || '|' || ${pr.party} || '|' || ${pr.regulationId}::text || '|' || ${pr.role}`, keepKeys) : sql`true`,
    ));
    for (const x of rows) {
      await tx.insert(pr).values(x).onConflictDoUpdate({
        target: [pr.contractId, pr.party, pr.regulationId, pr.role],
        set: { p: x.p, ref: x.ref, definitionChunkId: x.definitionChunkId, judgeVersion: x.judgeVersion },
        setWhere: eq(pr.status, "proposed"),
      });
    }
  });
  return { judged, used: rows.filter((x) => x.p >= ROLE_USE_P).length, unclear: rows.filter((x) => x.p < ROLE_USE_P).length };
}

/** Roles answers may use: p >= 0.7 and not rejected, or confirmed by a lawyer, for contracts the caller may see. */
export async function usableRoles(orgId: string, contractIds: string[]) {
  if (!contractIds.length) return [];
  return withOrg(orgId, (tx) =>
    tx.select({
      contractId: schema.partyRoles.contractId, party: schema.partyRoles.party, role: schema.partyRoles.role, ref: schema.partyRoles.ref,
      p: schema.partyRoles.p, status: schema.partyRoles.status, definitionChunkId: schema.partyRoles.definitionChunkId,
      regulationId: schema.partyRoles.regulationId, regulation: schema.documents.title,
    })
      .from(schema.partyRoles).innerJoin(schema.documents, eq(schema.documents.id, schema.partyRoles.regulationId))
      .where(and(
        inArray(schema.partyRoles.contractId, contractIds),
        sql`(${schema.partyRoles.status} = 'confirmed' or (${schema.partyRoles.status} <> 'rejected' and ${schema.partyRoles.p} >= ${ROLE_USE_P}))`,
      ))
      .orderBy(sql`${schema.partyRoles.p} desc`),
  );
}
