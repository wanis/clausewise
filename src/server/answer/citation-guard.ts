/**
 * 🟠 M11 step 0: citation guard for sources the clause graph added.
 *
 * M10 found one cost of graph expansion: the model sometimes cites an added
 * clause (a definition, a referenced section) for a fact that only the
 * retrieved clause states: "… lost profits are recoverable for a breach of
 * clause 9 [1][5]." Jev finds no supporting sentence in [5], so the marker is
 * unverified and the whole answer drops to partially_verified, although the
 * claim itself is supported by [1].
 *
 * Rule (decided in code):
 *   marker n is unverified
 *   AND source n was added by the graph (it has a `relation`)
 *   AND the same sentence has another marker that IS verified
 *   -> remove [n] from that sentence.
 *
 * Anything else stays as it is. In particular, an unverified graph marker that is
 * the only citation of its sentence is kept (and shown as unverified): removing
 * it would leave an uncited claim looking clean.
 */

/** Part of the answer-cache key: bump when the rule changes, so old answers aren't replayed. */
export const CITATION_GUARD = "guard-v1";

const MARKER = /\[(\d{1,2})\]/g;

/**
 * Split into sentences, keeping the separators so join("") gives the original back.
 * A sentence ends at . ! ? followed by whitespace, unless the next thing is a marker
 * ("… applies. [1]" keeps [1] with its sentence), or at a line break.
 */
function sentences(answer: string): string[] {
  return answer.split(/((?<=[.!?])\s+(?!\[\d)|\n+)/);
}

export function pruneGraphMarkers(
  answer: string,
  isGraphSource: (n: number) => boolean,
  verified: Set<number>,
): { answer: string; dropped: number[] } {
  const dropped = new Set<number>();
  const out = sentences(answer).map((s) => {
    const markers = [...s.matchAll(MARKER)].map((m) => Number(m[1]));
    if (!markers.some((n) => verified.has(n))) return s; // nothing supports this sentence: leave it visible
    const drop = markers.filter((n) => !verified.has(n) && isGraphSource(n));
    if (!drop.length) return s;
    drop.forEach((n) => dropped.add(n));
    // " [5]" or "[5]": take one preceding space with it, so "x [1] [5]." becomes "x [1]."
    return s.replace(/\s?\[(\d{1,2})\]/g, (m, d: string) => (drop.includes(Number(d)) ? "" : m));
  });
  return { answer: out.join(""), dropped: [...dropped].sort((a, b) => a - b) };
}
