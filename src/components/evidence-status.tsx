import Link from "next/link";

const REASON_TEXT: Record<string, string> = {
  quote_not_found: "quote not found in source",
  low_support: "evidence doesn't clearly state it",
  no_support_check: "not independently checked",
  date_unparseable: "date doesn't parse",
  amount_not_in_quote: "amount not in quote",
  currency_without_amount: "currency without amount",
};

export function EvidenceStatus({
  status,
  support,
  reasons,
}: {
  status: string;
  support: number | null;
  reasons: unknown;
}) {
  const list = Array.isArray(reasons) ? (reasons as string[]) : [];
  const tone =
    status === "verified" || status === "confirmed"
      ? "bg-emerald-100 text-emerald-800"
      : status === "rejected"
        ? "bg-zinc-200 text-zinc-600"
        : "bg-amber-100 text-amber-900";
  return (
    <span className="inline-flex flex-wrap items-center gap-1 text-xs">
      <span className={`rounded-full px-2 py-0.5 font-medium ${tone}`}>{status === "proposed" ? "needs review" : status}</span>
      {support != null && <span className="font-mono text-zinc-500">support {support.toFixed(2)}</span>}
      {list.length > 0 && <span className="text-amber-800">{list.map((r) => REASON_TEXT[r] ?? r).join(" · ")}</span>}
    </span>
  );
}

export function EvidenceLink({
  matterId,
  documentId,
  charStart,
  charEnd,
  quote,
}: {
  matterId: string;
  documentId: string;
  charStart: number | null;
  charEnd: number | null;
  quote: string | null;
}) {
  if (!quote) return null;
  const href =
    charStart != null && charEnd != null
      ? `/matters/${matterId}/documents/${documentId}/view?start=${charStart}&end=${charEnd}`
      : `/matters/${matterId}/documents/${documentId}/view`;
  return (
    <Link href={href} className="block text-xs italic text-zinc-500 hover:text-zinc-900 hover:underline">
      “{quote.length > 220 ? `${quote.slice(0, 220)}…` : quote}”
    </Link>
  );
}
