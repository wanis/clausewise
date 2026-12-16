/**
 * 🟠 M11: link an amendment to the agreement it amends, in the same matter.
 *
 *   candidates   other contracts in the matter that share at least one party (code)
 *   judgment     one Jev Noul per candidate: "is this the agreement the amendment amends?",
 *                from the amendment's own words ("the Cloud Services Agreement between the
 *                parties dated 1 March 2026") and the candidate's title, type and preamble
 *   link         best candidate with p >= 0.7; otherwise none (the base isn't in this matter)
 *
 * Runs for the whole matter whenever a document is profiled, so the order of uploads
 * doesn't matter (amendment first, base later still links). A changed link rebuilds the
 * amendment's clause graph, whose "clause 7.2 of the Agreement" edges point into the base.
 */
import { noul, type NoulQuestion } from "@typesafe-ai/sdk";
import { and, asc, eq } from "drizzle-orm";
import { schema, withOrg } from "@/server/db";
import { buildGraph } from "@/server/graph/build";
import { client, RERANK_MODELS, rerankerConfigured } from "@/server/retrieval/rerank";
import type { ContractProfile } from "./types";

export const AMENDS_CHECK = {
  question: "Is `candidate` the agreement that `amendment` says it amends?",
  criteria: {
    true: "The candidate's title, parties and date fit the agreement the amendment names.",
    false: "The candidate is a different agreement: another title or subject, other parties, or a date that doesn't fit.",
  },
} as const;
const LINK_MIN_P = 0.7;

export async function linkAmendments(orgId: string, matterId: string): Promise<{ amendments: number; linked: number; rebuilt: number }> {
  if (!rerankerConfigured("jev")) return { amendments: 0, linked: 0, rebuilt: 0 };
  const docs = await withOrg(orgId, (tx) =>
    tx.select({ id: schema.documents.id, title: schema.documents.title, profile: schema.documentProfiles.profile })
      .from(schema.documents).innerJoin(schema.documentProfiles, eq(schema.documentProfiles.documentId, schema.documents.id))
      .where(and(eq(schema.documents.matterId, matterId), eq(schema.documents.kind, "contract"))),
  );
  const amendments = docs.filter((d) => (d.profile as ContractProfile).amends);
  let linked = 0;
  let rebuilt = 0;
  for (const a of amendments) {
    const ap = a.profile as ContractProfile;
    const names = new Set(ap.parties.map((p) => p.name.text.toLowerCase()));
    const candidates = docs.filter((d) => d.id !== a.id && (d.profile as ContractProfile).parties.some((p) => names.has(p.name.text.toLowerCase())));
    let best: { id: string; p: number } | null = null;
    if (candidates.length) {
      const preambles = await withOrg(orgId, (tx) => Promise.all(candidates.map((c) =>
        tx.select({ text: schema.chunks.text }).from(schema.chunks)
          .where(and(eq(schema.chunks.documentId, c.id), eq(schema.chunks.chunker, "clause-v1"))).orderBy(asc(schema.chunks.ord)).limit(1),
      )));
      const questions: Record<string, NoulQuestion> = {};
      candidates.forEach((c, i) => {
        const cp = c.profile as ContractProfile;
        questions[`c${i}`] = noul({
          question: AMENDS_CHECK.question,
          candidate: { title: c.title, document_type: cp.documentType?.text ?? null, parties: cp.parties.map((p) => p.name.text), beginning: (preambles[i][0]?.text ?? "").slice(0, 800) },
        }, AMENDS_CHECK.criteria);
      });
      const res = await client().systemOne({
        state: { amendment: { title: a.title, amends: ap.amends!.agreement.text, dated: ap.amends!.date?.text ?? null, parties: ap.parties.map((p) => p.name.text) } },
        questions,
        model: RERANK_MODELS.jev,
      });
      candidates.forEach((c, i) => {
        const p = Math.round((res.answers[`c${i}`]?.noul ?? 0) * 100) / 100;
        if (p >= LINK_MIN_P && (!best || p > best.p)) best = { id: c.id, p };
      });
    }
    const link = best as { id: string; p: number } | null;
    const next = { ...ap.amends!, documentId: link?.id ?? null, p: link?.p ?? null };
    if (link) linked++;
    if (next.documentId !== ap.amends!.documentId || next.p !== ap.amends!.p) {
      await withOrg(orgId, (tx) => tx.update(schema.documentProfiles).set({ profile: { ...ap, amends: next } }).where(eq(schema.documentProfiles.documentId, a.id)));
      if (next.documentId !== ap.amends!.documentId) { await buildGraph(orgId, a.id); rebuilt++; }
    }
  }
  return { amendments: amendments.length, linked, rebuilt };
}
