/**
 * Two database connections, on purpose.
 *
 * appDb   - connects as `clausewise_app`. RLS applies. Use it ONLY through
 *           `withOrg()`, which pins the tenant for one transaction.
 * adminDb - connects as the schema owner. Bypasses RLS. Only for migrations,
 *           seeding, and the dev user switcher (which stands in for a real auth
 *           service that would resolve the session -> user -> org for us).
 */
import { sql } from "drizzle-orm";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

type DB = PostgresJsDatabase<typeof schema>;
export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];

function connect(url: string | undefined, name: string): DB {
  if (!url) throw new Error(`${name} is not set. Copy .env.example to .env.`);
  return drizzle({ client: postgres(url, { max: 10, onnotice: () => {} }), schema });
}

// Survive Next.js dev hot reloads without leaking connection pools.
const g = globalThis as unknown as { __cwAppDb?: DB; __cwAdminDb?: DB };

export const appDb = (g.__cwAppDb ??= connect(process.env.DATABASE_URL, "DATABASE_URL"));
export const adminDb = (g.__cwAdminDb ??= connect(
  process.env.DATABASE_ADMIN_URL,
  "DATABASE_ADMIN_URL",
));

/**
 * Run `fn` inside a transaction scoped to one tenant.
 * set_config(..., true) is transaction-local, so the pooled connection is
 * clean again the moment this transaction ends.
 */
export function withOrg<T>(orgId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return appDb.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.org_id', ${orgId}, true)`);
    return fn(tx);
  });
}

export { schema };
