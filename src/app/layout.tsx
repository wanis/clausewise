import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { Suspense } from "react";
import { UserSwitcher } from "@/components/user-switcher";
import { listAllUsersForSwitcher } from "@/server/security/scope";
import { getCurrentUser } from "@/server/session";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Clausewise",
  description: "AI contract & compliance platform",
};

async function CurrentUserSwitcher() {
  const [users, current] = await Promise.all([listAllUsersForSwitcher(), getCurrentUser()]);
  return (
    <div className="flex items-center gap-3">
      <span className="hidden text-xs text-zinc-500 sm:inline">{current.orgName}</span>
      <UserSwitcher key={current.id} users={users} currentId={current.id} />
    </div>
  );
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-zinc-50 text-zinc-900">
        <header className="border-b border-zinc-200 bg-white">
          <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-3">
            <nav className="flex items-center gap-5 text-sm">
              <Link href="/matters" className="font-semibold tracking-tight">
                Clausewise
              </Link>
              <Link href="/matters" className="text-zinc-600 hover:text-zinc-900">
                Matters
              </Link>
              <Link href="/deadlines" className="text-zinc-600 hover:text-zinc-900">
                Deadlines
              </Link>
              <Link href="/inbox" className="text-zinc-600 hover:text-zinc-900">
                Inbox
              </Link>
              <Link href="/evals" className="text-zinc-600 hover:text-zinc-900">
                Evals
              </Link>
            </nav>
            <Suspense fallback={<span className="text-sm text-zinc-400">Loading user…</span>}>
              <CurrentUserSwitcher />
            </Suspense>
          </div>
        </header>
        <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-8">{children}</main>
      </body>
    </html>
  );
}
