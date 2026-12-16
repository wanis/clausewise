/**
 * Seed: 2 orgs, 4 users, 3 matters, 1 ethical wall.
 *
 *   Spree Capital Bank (org A, Berlin, DORA-regulated)
 *     Anna Weber   lawyer    -> Cloud Vendor Onboarding, Project Falcon
 *     Jonas Klein  finance   -> Cloud Vendor Onboarding only
 *                               ETHICAL WALL: no membership in Project Falcon
 *     Mira Schulz  approver  -> Cloud Vendor Onboarding, Project Falcon
 *
 *   Nordlicht Versicherung (org B, Hamburg)
 *     Tom Berger   admin     -> Reinsurance Treaty Renewal
 *
 * Fixed UUIDs so tests and bookmarks stay stable across re-seeds.
 * Runs as the owner role (bypasses RLS) and is idempotent: it wipes and refills.
 */
import "dotenv/config";
import { sql } from "drizzle-orm";
import { adminDb, schema } from "../src/server/db";
import { SEED } from "./ids";

const ORG_A = SEED.orgs.spree;
const ORG_B = SEED.orgs.nordlicht;

async function main() {
  const { orgs, users, matters, matterMembers } = schema;
  const u = SEED.users;
  const m = SEED.matters;

  await adminDb.transaction(async (tx) => {
    // orgs cascades to everything tenant-owned.
    await tx.execute(sql`truncate table orgs cascade`);

    await tx.insert(orgs).values([
      { id: ORG_A, name: "Spree Capital Bank", region: "eu-central-1" },
      { id: ORG_B, name: "Nordlicht Versicherung", region: "eu-central-1" },
    ]);

    await tx.insert(users).values([
      { id: u.anna, orgId: ORG_A, name: "Anna Weber", email: "anna@spree.test", role: "lawyer" },
      { id: u.jonas, orgId: ORG_A, name: "Jonas Klein", email: "jonas@spree.test", role: "finance" },
      { id: u.mira, orgId: ORG_A, name: "Mira Schulz", email: "mira@spree.test", role: "approver" },
      { id: u.tom, orgId: ORG_B, name: "Tom Berger", email: "tom@nordlicht.test", role: "admin" },
    ]);

    await tx.insert(matters).values([
      { id: m.cloudVendor, orgId: ORG_A, name: "Cloud Vendor Onboarding (DORA Art. 30)", clientRef: "SCB-ICT-2026-014" },
      { id: m.falcon, orgId: ORG_A, name: "Project Falcon (M&A, restricted)", clientRef: "SCB-MA-2026-003" },
      { id: m.reinsurance, orgId: ORG_B, name: "Reinsurance Treaty Renewal 2027", clientRef: "NLV-RE-2027" },
      { id: m.corpus, orgId: ORG_A, name: "Contract corpus (CUAD practice set)", clientRef: "EVAL-CUAD" },
      { id: m.amendment, orgId: ORG_A, name: "Nimbus agreement as amended (M11 test)", clientRef: "EVAL-AMEND" },
    ]);

    await tx.insert(matterMembers).values([
      { orgId: ORG_A, matterId: m.cloudVendor, userId: u.anna },
      { orgId: ORG_A, matterId: m.cloudVendor, userId: u.jonas },
      { orgId: ORG_A, matterId: m.cloudVendor, userId: u.mira },
      { orgId: ORG_A, matterId: m.falcon, userId: u.anna },
      { orgId: ORG_A, matterId: m.falcon, userId: u.mira },
      { orgId: ORG_A, matterId: m.corpus, userId: u.anna },
      { orgId: ORG_A, matterId: m.corpus, userId: u.mira },
      { orgId: ORG_A, matterId: m.amendment, userId: u.anna },
      { orgId: ORG_A, matterId: m.amendment, userId: u.mira },
      // Ethical wall: Jonas is deliberately NOT a member of Project Falcon.
      { orgId: ORG_B, matterId: m.reinsurance, userId: u.tom },
    ]);
  });

  const counts = await adminDb.execute<{ orgs: number; users: number; matters: number; members: number }>(sql`
    select (select count(*)::int from orgs) as orgs,
           (select count(*)::int from users) as users,
           (select count(*)::int from matters) as matters,
           (select count(*)::int from matter_members) as members`);
  console.log("Seeded:", counts[0]);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
