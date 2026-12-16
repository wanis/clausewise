/**
 * 🟠 M11: whose side is the review on?
 *
 * A playbook is written for one side: "DORA Art. 30" protects the financial entity that
 * buys ICT services; the bank's NDA playbook protects the party disclosing information.
 * A review only makes sense from that side, and the comparing model should know which
 * party in THIS contract "we" are ("the Customer", not "the Supplier").
 *
 *   playbook side   Jev Choice over the playbook's name, description and standard positions
 *                   (stored in playbooks.profile, with the topics its rules cover)
 *   us              code: the contract party whose name matches our organisation's name
 *   mismatch        code: our side in the contract (profile: provider / recipient) differs
 *                   from the side the playbook protects -> a warning on the review, the
 *                   review still runs (a lawyer decides whether the playbook was the right one)
 */
import { choice } from "@typesafe-ai/sdk";
import { and, asc, eq } from "drizzle-orm";
import { schema, withOrg } from "@/server/db";
import type { ContractProfile, Party, PartySide } from "@/server/profile/types";
import { client, RERANK_MODELS, rerankerConfigured } from "@/server/retrieval/rerank";

export const PLAYBOOK_SIDES = {
  recipient: "The party that receives and pays for what the agreement is about: the customer, buyer or licensee, e.g. a bank buying ICT services.",
  provider: "The party that supplies what the agreement is about: the supplier or licensor, or the party disclosing information under a one-way NDA.",
  either: "Neither side in particular: the positions are neutral or mutual.",
} as const;
type PlaybookSide = keyof typeof PLAYBOOK_SIDES;
export type PlaybookProfile = { side: PlaybookSide | null; sideP: number; topics: string[]; version: string };
const SIDE_MIN_P = 0.6;

export async function buildPlaybookProfile(orgId: string, playbookId: string): Promise<PlaybookProfile> {
  const { pb, rules } = await withOrg(orgId, async (tx) => {
    const [pb] = await tx.select().from(schema.playbooks).where(eq(schema.playbooks.id, playbookId));
    const rules = await tx.select({ clauseType: schema.playbookRules.clauseType, standard: schema.playbookRules.standardPosition })
      .from(schema.playbookRules).where(eq(schema.playbookRules.playbookId, playbookId)).orderBy(asc(schema.playbookRules.position));
    return { pb, rules };
  });
  const topics = [...new Set(rules.map((r) => r.clauseType))];
  let side: PlaybookSide | null = null;
  let sideP = 0;
  if (rerankerConfigured("jev")) {
    const res = await client().systemOne({
      state: { playbook: { name: pb.name, description: pb.description, standard_positions: rules.slice(0, 8).map((r) => r.standard) } },
      questions: { side: choice({ question: "Whose interests do the standard positions in `playbook` protect?" }, PLAYBOOK_SIDES) },
      model: RERANK_MODELS.jev,
    });
    const a = res.answers.side as unknown as { choice: PlaybookSide; probabilities: Record<string, number> };
    sideP = Math.round((a.probabilities[a.choice] ?? 0) * 100) / 100;
    side = sideP >= SIDE_MIN_P ? a.choice : null;
  }
  const profile: PlaybookProfile = { side, sideP, topics, version: "playbook-profile-v1" };
  await withOrg(orgId, (tx) => tx.update(schema.playbooks).set({ profile }).where(eq(schema.playbooks.id, playbookId)));
  return profile;
}

/** "Spree Capital Bank" (org) ~ "Spree Capital Bank AG" (party name or one of its aliases). */
function isUs(orgName: string, p: Party): boolean {
  const o = orgName.toLowerCase();
  return [p.name.text, ...p.aliases].some((n) => { const x = n.toLowerCase(); return x === o || x.startsWith(`${o} `) || o.startsWith(`${x} `); });
}

export type Perspective = {
  us: { name: string; definedAs: string | null; side: PartySide | null } | null;
  them: { name: string; definedAs: string | null }[];
  playbookSide: PlaybookSide | null;
  mismatch: boolean;
  line: string; // for the comparing model
  note: string | null; // for the reviewer (shown on the review page)
};

export async function perspectiveFor(orgId: string, playbookId: string, documentId: string): Promise<Perspective> {
  const { org, pb, profile } = await withOrg(orgId, async (tx) => {
    const [org] = await tx.select({ name: schema.orgs.name }).from(schema.orgs).where(eq(schema.orgs.id, orgId));
    const [pb] = await tx.select({ name: schema.playbooks.name, profile: schema.playbooks.profile }).from(schema.playbooks).where(eq(schema.playbooks.id, playbookId));
    const [dp] = await tx.select({ profile: schema.documentProfiles.profile }).from(schema.documentProfiles)
      .where(and(eq(schema.documentProfiles.documentId, documentId)));
    return { org, pb, profile: (dp?.profile ?? null) as ContractProfile | null };
  });
  const pbp = (pb?.profile ?? (await buildPlaybookProfile(orgId, playbookId))) as PlaybookProfile;
  const parties = profile?.parties ?? [];
  const usParty = org ? parties.find((p) => isUs(org.name, p)) ?? null : null;
  const them = parties.filter((p) => p !== usParty).map((p) => ({ name: p.name.text, definedAs: p.definedAs?.text ?? null }));
  const us = usParty ? { name: usParty.name.text, definedAs: usParty.definedAs?.text ?? null, side: usParty.side } : null;
  const mismatch = Boolean(us?.side && pbp.side && pbp.side !== "either" && us.side !== "other" && us.side !== pbp.side);
  const named = (n: string, d: string | null) => `${n}${d ? ` ("the ${d}")` : ""}`;
  const line = us
    ? `We are ${named(us.name, us.definedAs)} in this contract${them.length ? `; the counterparty is ${them.map((t) => named(t.name, t.definedAs)).join(" and ")}` : ""}. Judge the clauses from our side.`
    : `Our organisation (${org?.name ?? "unknown"}) is not named as a party in this contract; judge from the side the playbook protects.`;
  const note = !us
    ? `${org?.name ?? "Our organisation"} is not named as a party in this contract.`
    : mismatch
      ? `This playbook protects the ${pbp.side} side, but in this contract we are the ${us.side} (${named(us.name, us.definedAs)}). Check that it is the right playbook.`
      : null;
  return { us, them, playbookSide: pbp.side, mismatch, line, note };
}
