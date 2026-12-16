/**
 * M11: a matter with the Nimbus agreement and its First Amendment (changes 7.2, adds 7.4
 * insurance, 5.3 four hours -> two). Its own matter, so the Cloud Vendor evals (which rely
 * on Nimbus having no insurance clause) don't change.
 *   pnpm seed:amendment        idempotent; uploads through the real pipeline and waits
 */
import "dotenv/config";
import { readFile } from "node:fs/promises";
import { and, eq } from "drizzle-orm";
import { adminDb, schema } from "../src/server/db";
import { registerDocument } from "../src/server/ingest/register";
import { findUser } from "../src/server/security/scope";
import { SEED } from "./ids";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const anna = (await findUser(SEED.users.anna))!;
  await adminDb.insert(schema.matters).values({ id: SEED.matters.amendment, orgId: anna.orgId, name: "Nimbus agreement as amended (M11 test)", clientRef: "EVAL-AMEND" }).onConflictDoNothing();
  for (const userId of [SEED.users.anna, SEED.users.mira]) {
    await adminDb.insert(schema.matterMembers).values({ orgId: anna.orgId, matterId: SEED.matters.amendment, userId }).onConflictDoNothing();
  }
  const files = [
    { file: "seed/contracts/nimbus-cloud-services-agreement.pdf", title: "Nimbus Cloud Services Agreement" },
    { file: "seed/contracts/nimbus-first-amendment.txt", title: "First Amendment to the Nimbus Cloud Services Agreement" },
  ];
  const ids: string[] = [];
  for (const f of files) {
    const res = await registerDocument({ user: anna, matterId: SEED.matters.amendment, filename: f.file.split("/").pop()!, buf: await readFile(f.file), title: f.title, kind: "contract", lang: "en", chunker: "clause-v1" });
    if (res.status === "unsupported") throw new Error(`unsupported: ${f.file}`);
    ids.push(res.documentId);
    console.log(`${f.title}: ${res.status}`);
  }
  // Wait until both are ingested and profiled (the profile job also links the amendment).
  for (let i = 0; i < 90; i++) {
    const ready = await adminDb.select({ id: schema.documents.id }).from(schema.documents)
      .innerJoin(schema.documentProfiles, eq(schema.documentProfiles.documentId, schema.documents.id))
      .where(and(eq(schema.documents.matterId, SEED.matters.amendment), eq(schema.documents.status, "ready")));
    if (ids.every((id) => ready.some((r) => r.id === id))) { console.log("ready"); break; }
    await wait(2000);
  }
  process.exit(0);
}
main();
