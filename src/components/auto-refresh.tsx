"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Poll the server while something is in progress. Spec says polling is fine
 * for M1; SSE or Inngest Realtime would push instead.
 */
export function AutoRefresh({ active, everyMs = 1500 }: { active: boolean; everyMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => router.refresh(), everyMs);
    return () => clearInterval(t);
  }, [active, everyMs, router]);
  return null;
}
