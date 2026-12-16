/**
 * 🔴 D6: deadlines are computed in code, never by the LLM.
 *
 * The model reports the parts it read (effective date, initial term in months,
 * auto-renewal and renewal months, notice days, a fixed expiry date). This file
 * turns them into dates. Date arithmetic is exactly what LLMs get wrong, and
 * here it must be testable and explainable to a finance user.
 *
 *   term end         = expirationDate ?? effectiveDate + initialTerm
 *   if auto-renews:  roll the end forward by renewalMonths until it is >= today
 *   notice deadline  = (current) term end - notice days
 *                      ("last day to send notice of non-renewal / termination")
 */
export type TermParts = {
  effectiveDate: string | null;
  expirationDate: string | null;
  initialTermMonths: number | null;
  autoRenews: boolean | null;
  renewalMonths: number | null;
  noticeDays: number | null;
};

export type Deadline = {
  kind: "term_end" | "renewal" | "notice_deadline";
  date: string; // YYYY-MM-DD
  label: string;
  derivedFrom: string; // human-readable arithmetic, shown in the UI
};

export function parseIsoDate(s: string | null | undefined): Date | null {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s ? null : d;
}

const iso = (d: Date) => d.toISOString().slice(0, 10);

function addMonths(d: Date, months: number): Date {
  const r = new Date(d);
  const day = r.getUTCDate();
  r.setUTCDate(1);
  r.setUTCMonth(r.getUTCMonth() + months);
  // 31 Jan + 1 month = 28/29 Feb, not 3 Mar
  const last = new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth() + 1, 0)).getUTCDate();
  r.setUTCDate(Math.min(day, last));
  return r;
}

const addDays = (d: Date, days: number) => new Date(d.getTime() + days * 86_400_000);

export function computeDeadlines(p: TermParts, today = new Date()): Deadline[] {
  const out: Deadline[] = [];
  const start = parseIsoDate(p.effectiveDate);
  let end = parseIsoDate(p.expirationDate);
  let derived = end ? `stated end date ${p.expirationDate}` : "";
  if (!end && start && p.initialTermMonths && p.initialTermMonths > 0) {
    end = addMonths(start, p.initialTermMonths);
    derived = `${p.effectiveDate} + ${p.initialTermMonths} months`;
  }
  if (!end) return out;
  out.push({ kind: "term_end", date: iso(end), label: "End of initial term", derivedFrom: derived });

  let current = end;
  if (p.autoRenews && p.renewalMonths && p.renewalMonths > 0) {
    let periods = 0;
    while (current < today && periods < 200) {
      current = addMonths(current, p.renewalMonths);
      periods++;
    }
    if (periods > 0) {
      out.push({
        kind: "renewal",
        date: iso(current),
        label: "End of current renewal period",
        derivedFrom: `${iso(end)} + ${periods} × ${p.renewalMonths} months`,
      });
    }
  }
  if (p.noticeDays && p.noticeDays > 0) {
    out.push({
      kind: "notice_deadline",
      date: iso(addDays(current, -p.noticeDays)),
      label: p.autoRenews ? "Last day to give notice of non-renewal" : "Last day to give notice of termination",
      derivedFrom: `${iso(current)} − ${p.noticeDays} days`,
    });
  }
  return out;
}

/** Stored key-term rows (term + normalized jsonb) -> the parts computeDeadlines needs. */
export function termPartsFrom(rows: { term: string; normalized: unknown }[]): TermParts {
  const n = (term: string) => (rows.find((r) => r.term === term)?.normalized ?? {}) as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const str = (v: unknown) => (typeof v === "string" ? v : null);
  return {
    effectiveDate: str(n("effectiveDate").date),
    expirationDate: str(n("expirationDate").date),
    initialTermMonths: num(n("initialTerm").months),
    autoRenews: typeof n("renewal").autoRenews === "boolean" ? (n("renewal").autoRenews as boolean) : null,
    renewalMonths: num(n("renewal").renewalMonths),
    noticeDays: num(n("noticePeriod").days),
  };
}

/** Which key terms a deadline depends on, so the UI can say "based on unverified terms". */
export const DEADLINE_INPUTS = ["effectiveDate", "expirationDate", "initialTerm", "renewal", "noticePeriod"] as const;
