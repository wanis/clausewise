/** pnpm playbooks:seed — upsert the DORA Art. 30 and NDA playbooks for every org. Idempotent. */
import "dotenv/config";
import { adminDb, schema } from "../src/server/db";
import { seedPlaybooks } from "../src/server/review/playbooks";

async function main() {
  const orgs = await adminDb.select({ id: schema.orgs.id, name: schema.orgs.name }).from(schema.orgs);
  for (const o of orgs) await seedPlaybooks(adminDb, o.id);
  const rows = await adminDb.select({ name: schema.playbooks.name, orgId: schema.playbooks.orgId }).from(schema.playbooks);
  console.log(`Playbooks: ${rows.length} (${orgs.length} orgs)`);
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
