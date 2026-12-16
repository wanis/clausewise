const STYLES: Record<string, string> = {
  uploaded: "bg-zinc-100 text-zinc-700",
  parsing: "bg-amber-100 text-amber-800",
  chunking: "bg-amber-100 text-amber-800",
  embedding: "bg-sky-100 text-sky-800",
  ready: "bg-emerald-100 text-emerald-800",
  failed: "bg-red-100 text-red-800",
};

export const IN_PROGRESS = new Set(["uploaded", "parsing", "chunking", "embedding"]);

export function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STYLES[status] ?? STYLES.uploaded}`}>
      {IN_PROGRESS.has(status) && status !== "uploaded" ? `${status}…` : status}
    </span>
  );
}
