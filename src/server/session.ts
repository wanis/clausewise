import "server-only";
import { cookies } from "next/headers";
import { findUser, listAllUsersForSwitcher, type CurrentUser } from "@/server/security/scope";

/**
 * Fake auth, for local use only: the "session" is just a user id in a
 * cookie, set by the header user switcher. Everything downstream only ever
 * sees a CurrentUser, so swapping in real auth later touches this file only.
 */
export const SESSION_COOKIE = "cw_user";

export async function getCurrentUser(): Promise<CurrentUser> {
  const id = (await cookies()).get(SESSION_COOKIE)?.value;
  const user = id ? await findUser(id) : null;
  if (user) return user;
  const [first] = await listAllUsersForSwitcher();
  if (!first) throw new Error("No users in the database. Run `pnpm db:seed`.");
  return first;
}
