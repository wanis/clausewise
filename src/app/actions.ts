"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { findUser } from "@/server/security/scope";
import { SESSION_COOKIE } from "@/server/session";

export async function switchUser(formData: FormData) {
  const userId = String(formData.get("userId") ?? "");
  // Never trust the posted id blindly, even in a fake-auth switcher.
  if (!(await findUser(userId))) return;
  (await cookies()).set(SESSION_COOKIE, userId, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
  });
  // The current page may be a matter the new user is walled off from.
  redirect("/matters");
}
