import Link from "next/link";

export default function MatterNotFound() {
  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-6">
      <h1 className="text-lg font-semibold">Matter not found</h1>
      <p className="mt-1 text-sm text-zinc-500">
        It doesn&apos;t exist, or you don&apos;t have access to it.
      </p>
      <Link href="/matters" className="mt-4 inline-block text-sm underline">
        Back to your matters
      </Link>
    </div>
  );
}
