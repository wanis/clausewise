import Link from "next/link";
import { Suspense } from "react";
import { listMattersFor } from "@/server/security/scope";
import { getCurrentUser } from "@/server/session";

async function MatterList() {
  const user = await getCurrentUser();
  const matters = await listMattersFor(user);

  return (
    <>
      <p className="mb-4 text-sm text-zinc-500">
        {user.name} · {user.role} · {user.orgName} · {matters.length} matter
        {matters.length === 1 ? "" : "s"} visible
      </p>
      {matters.length === 0 ? (
        <p className="rounded-lg border border-dashed border-zinc-300 p-6 text-sm text-zinc-500">
          You are not a member of any matter.
        </p>
      ) : (
        <ul className="divide-y divide-zinc-200 overflow-hidden rounded-lg border border-zinc-200 bg-white">
          {matters.map((m) => (
            <li key={m.id}>
              <Link
                href={`/matters/${m.id}`}
                className="flex items-center justify-between px-4 py-3 hover:bg-zinc-50"
              >
                <span className="font-medium">{m.name}</span>
                <span className="font-mono text-xs text-zinc-500">{m.clientRef}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export default function MattersPage() {
  return (
    <section>
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">Matters</h1>
      <Suspense fallback={<p className="text-sm text-zinc-400">Loading matters…</p>}>
        <MatterList />
      </Suspense>
    </section>
  );
}
