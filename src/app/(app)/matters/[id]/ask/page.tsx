import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AskChat } from "@/components/ask-chat";
import { getMatterFor } from "@/server/security/scope";
import { getCurrentUser } from "@/server/session";

type Props = PageProps<"/matters/[id]/ask">;

async function Ask({ params }: Pick<Props, "params">) {
  const { id } = await params;
  const user = await getCurrentUser();
  const matter = await getMatterFor(user, id);
  if (!matter) notFound();
  const ready = matter.documents.filter((d) => d.status === "ready");
  return (
    <>
      <Link href={`/matters/${matter.id}`} className="mb-4 inline-block text-sm text-zinc-500 hover:text-zinc-900">
        ← {matter.name}
      </Link>
      <h1 className="mb-4 text-2xl font-semibold tracking-tight">Ask</h1>
      {/* key: a different user (switcher) gets a fresh conversation */}
      <AskChat key={user.id} matterId={matter.id} documents={ready.map((d) => ({ id: d.id, title: d.title }))} />
    </>
  );
}

export default function AskPage(props: Props) {
  return (
    <section>
      <Suspense fallback={<p className="text-sm text-zinc-400">Loading…</p>}>
        <Ask params={props.params} />
      </Suspense>
    </section>
  );
}
