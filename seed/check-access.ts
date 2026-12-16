/**
 * Access-control smoke test (grows into the M8 ethical-wall test).
 *   pnpm test:rls
 * Runs every check, exits non-zero if any failed.
 */
import "dotenv/config";
import { sql } from "drizzle-orm";
import { appDb, schema, withOrg } from "../src/server/db";
import { findUser, getMatterFor, listMattersFor } from "../src/server/security/scope";
import { SEED } from "./ids";

let failed = 0;
function expect(label: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${ok ? "" : `  (got ${JSON.stringify(actual)}, want ${JSON.stringify(expected)})`}`);
}

async function main() {
  const { users: U, matters: M, orgs: O } = SEED;

  // --- Layer 1: RLS (org isolation) -------------------------------------
  const noOrg = await appDb.select().from(schema.matters);
  expect("RLS: app role with no org set sees 0 matters (fail closed)", noOrg.length, 0);

  const orgA = await withOrg(O.spree, (tx) => tx.select().from(schema.matters));
  expect("RLS: org A sees only its 3 matters", orgA.length, 3);

  const orgB = await withOrg(O.nordlicht, (tx) => tx.select().from(schema.matters));
  expect("RLS: org B sees only its 1 matter", orgB.length, 1);

  const crossInsert = await withOrg(O.nordlicht, (tx) =>
    tx
      .insert(schema.matters)
      .values({ orgId: O.spree, name: "smuggled" })
      .then(() => "inserted")
      .catch(() => "blocked"),
  ).catch(() => "blocked");
  expect("RLS: org B cannot insert a row into org A", crossInsert, "blocked");

  const leaked = await appDb.execute(sql`select current_setting('app.org_id', true) as v`);
  expect("RLS: org setting does not leak outside the transaction", [null, ""].includes(leaked[0].v as string | null), true);

  // --- Layer 2: matter ACL (ethical wall) --------------------------------
  const anna = (await findUser(U.anna))!;
  const jonas = (await findUser(U.jonas))!;
  const tom = (await findUser(U.tom))!;

  expect("ACL: Anna sees 3 matters", (await listMattersFor(anna)).length, 3);
  expect("ACL: Jonas sees 1 matter (walled from Falcon)", (await listMattersFor(jonas)).length, 1);
  expect("ACL: Jonas cannot open Falcon by id", await getMatterFor(jonas, M.falcon), null);
  expect("ACL: Tom (org B) cannot open org A's matter by id", await getMatterFor(tom, M.cloudVendor), null);
  expect("ACL: Anna can open Falcon", (await getMatterFor(anna, M.falcon))?.id, M.falcon);

  console.log(failed ? `\n${failed} check(s) failed` : "\nAll access checks passed");
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
