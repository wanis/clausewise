/**
 * Build party roles (M11 step 2) for every matter that holds a regulation and a contract.
 *   pnpm roles:build [--show]
 * New uploads get it automatically (the profile-document job, after the profile).
 */
import "dotenv/config";
import { eq } from "drizzle-orm";
import { adminDb, schema } from "../src/server/db";
import { tracedStep } from "../src/server/privacy/lineage";
import { buildPartyRoles } from "../src/server/profile/roles";
import { flushTelemetry, initTelemetry } from "../src/server/telemetry";

async function main() {
  initTelemetry();
  const matters = await adminDb.selectDistinct({ id: schema.documents.matterId, orgId: schema.documents.orgId }).from(schema.documents).where(eq(schema.documents.kind, "regulation"));
  for (const m of matters) {
    const docIds = (await adminDb.select({ id: schema.documents.id }).from(schema.documents).where(eq(schema.documents.matterId, m.id))).map((d) => d.id);
    const t0 = performance.now();
    const r = await tracedStep("build-party-roles", m.orgId, docIds, () => buildPartyRoles(m.orgId, m.id));
    console.log(`matter ${m.id}: ${r.judged} pairs judged, ${r.used} used (p >= 0.7), ${r.unclear} unclear, ${Math.round(performance.now() - t0)} ms`);
    if (process.argv.includes("--show")) {
      const rows = await adminDb.select().from(schema.partyRoles).where(eq(schema.partyRoles.matterId, m.id));
      for (const x of rows.sort((a, b) => b.p - a.p)) console.log(`  ${x.p.toFixed(2)}  ${x.party.padEnd(24)} ${x.role} [${x.ref}] ${x.status}`);
    }
  }
  await flushTelemetry();
  process.exit(0);
}
main();
