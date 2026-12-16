/**
 * I  Question analysis vs ethical walls (M11 step 3). The party list that feeds the
 * query rewrite and the Jev request comes from document profiles; it must respect
 * the same wall as search. Deterministic: no model calls.
 */
import { partiesInScope, rewriteForRetrieval } from "../src/server/answer/analyse";
import { findUser } from "../src/server/security/scope";
import { SEED } from "../seed/ids";

type Check = (label: string, ok: boolean, detail?: string) => void;

export async function analysisChecks(check: Check, section: (t: string) => void) {
  section("I  Question analysis respects ethical walls");
  const jonas = (await findUser(SEED.users.jonas))!; // Cloud Vendor yes, Project Falcon no
  const anna = (await findUser(SEED.users.anna))!;
  const isFalcon = (name: string) => /falcon analytics/i.test(name);

  const forJonas = await partiesInScope(jonas, { kind: "all" });
  check("Jonas, no scope: no party from the walled Falcon NDA", !forJonas.some((p) => isFalcon(p.name)), forJonas.map((p) => p.name).join(", "));
  check("control: Anna (on Falcon) does get the Falcon party", (await partiesInScope(anna, { kind: "all" })).some((p) => isFalcon(p.name)));
  const q = rewriteForRetrieval("What must Falcon Analytics keep secret?", forJonas);
  check("a walled party's name is not rewritten to its defined term for Jonas", q.query === "What must Falcon Analytics keep secret?" && q.mentioned.length === 0, q.query);
  const inScope = await partiesInScope(anna, { kind: "matter", matterId: SEED.matters.cloudVendor });
  check("matter scope: only that matter's parties (Anna, Cloud Vendor)", inScope.length > 0 && !inScope.some((p) => isFalcon(p.name)), inScope.map((p) => p.name).join(", "));
}

/**
 * J  Party roles vs ethical walls (M11 step 2). A role row planted in the walled Falcon matter
 * must never reach Jonas: not on the matter page loader, not in answers' role sources.
 */
export async function roleChecks(check: Check, section: (t: string) => void) {
  section("J  Party roles respect ethical walls");
  const { adminDb, schema } = await import("../src/server/db");
  const { eq } = await import("drizzle-orm");
  const { getPartyRolesFor } = await import("../src/server/security/scope");
  const { usableRoles } = await import("../src/server/profile/roles");
  const jonas = (await findUser(SEED.users.jonas))!;
  const anna = (await findUser(SEED.users.anna))!;
  const [nda] = await adminDb.select({ id: schema.documents.id, orgId: schema.documents.orgId }).from(schema.documents).where(eq(schema.documents.title, "geheimhaltungsvereinbarung"));
  const [dora] = await adminDb.select({ id: schema.documents.id }).from(schema.documents).where(eq(schema.documents.kind, "regulation"));
  // Plant a role in Falcon, as a buggy builder might (Falcon has no regulation of its own).
  const [planted] = await adminDb.insert(schema.partyRoles).values({
    orgId: nda.orgId, matterId: SEED.matters.falcon, contractId: nda.id, party: "Falcon Analytics GmbH", regulationId: dora.id,
    role: "planted test role", ref: "Art. 0", p: 0.99, judgeVersion: "test",
  }).returning({ id: schema.partyRoles.id });
  try {
    check("Jonas: the Falcon matter's roles are not listed", (await getPartyRolesFor(jonas, SEED.matters.falcon)).length === 0);
    check("control: Anna (on Falcon) sees the planted role", (await getPartyRolesFor(anna, SEED.matters.falcon)).some((r) => r.id === planted.id));
    const { partiesInScope } = await import("../src/server/answer/analyse");
    const parties = await partiesInScope(jonas, { kind: "all" });
    const contractIds = [...new Set(parties.flatMap((p) => p.documentIds))];
    check("Jonas: role sources can't reach the Falcon contract (not among his parties' contracts)", !contractIds.includes(nda.id));
    check("usableRoles only returns roles for the contracts it is given", (await usableRoles(jonas.orgId, contractIds)).every((r) => r.contractId !== nda.id));
  } finally {
    await adminDb.delete(schema.partyRoles).where(eq(schema.partyRoles.id, planted.id));
  }
}
