/**
 * 🔴 DEEP DIVE D4: citation verification.
 *
 * "The model cites chunk 3" is not enough: models cite the wrong chunk,
 * paraphrase, or invent quotes that read plausibly. So every citation carries
 * a quote, and code checks that the quote really is in the cited chunk:
 *
 *   1. exact      same words in the same order; whitespace, case, curly quotes
 *                 and dashes don't matter.
 *   2. fuzzy      the best window of the chunk has word-level similarity >= 0.9
 *                 (tolerates a dropped or changed word, e.g. "4 hours" vs "four (4) hours").
 *   3. otherwise  unverified. The citation is shown as such, never silently trusted.
 *
 * PDF line wraps: pdf.js text can break a word across lines ("th\ne", "writt\nen")
 * and the parser also drops the space before real line breaks ("month,\nmeasured").
 * The two look the same, so at each bare line break we try BOTH readings: two
 * words, or one word broken by the wrap.
 *
 * A verified quote gets character offsets into the original document text
 * (chunk.charStart + offset inside the chunk), so the viewer can highlight it.
 * We never normalise the stored text itself: offsets must point at what the
 * user sees.
 */

export type ChunkForVerification = {
  id: string;
  documentId: string;
  text: string;
  charStart: number | null;
  pageFrom: number | null;
};

export type VerifiedCitation = {
  n: number; // the [n] marker in the answer
  chunkId: string;
  documentId: string;
  quote: string;
  verified: boolean;
  method: "exact" | "fuzzy" | "none";
  similarity: number; // 1 for exact
  charStart: number | null; // absolute offsets in the document text
  charEnd: number | null;
  page: number | null;
};

const FUZZY_MIN = 0.9;

/** Make typographic variants equal: “ ” ‘ ’ -> " ', – — -> -, ellipsis, case. */
function canon(s: string): string {
  return s
    .normalize("NFKC")
    .replace(/[“”„«»]/g, '"')
    .replace(/[‘’‚]/g, "'")
    .replace(/[–—‑]/g, "-")
    .replace(/…/g, "...")
    .toLowerCase();
}

type Token = { w: string; start: number; end: number; breakAfter: boolean };

/** Words with their [start, end) offsets in the ORIGINAL string, and whether a bare "\n" follows. */
function wordsWithOffsets(s: string): Token[] {
  const out: Token[] = [];
  for (const m of s.matchAll(/[\p{L}\p{N}]+(?:['.,][\p{L}\p{N}]+)*/gu)) {
    const end = m.index! + m[0].length;
    out.push({ w: canon(m[0]), start: m.index!, end, breakAfter: s[end] === "\n" && /[\p{L}\p{N}]/u.test(s[end + 1] ?? "") });
  }
  return out;
}

/** Exact match of quote words q starting at text token i; a quote word may span a wrapped pair. */
function exactFrom(t: Token[], i: number, q: string[]): number | null {
  for (let j = 0; j < q.length; j++) {
    if (i >= t.length) return null;
    if (t[i].w === q[j]) i++;
    else if (t[i].breakAfter && i + 1 < t.length && t[i].w + t[i + 1].w === q[j]) i += 2;
    else return null;
  }
  return i - 1; // index of the last text token used
}

/** The same tokens with every wrapped pair joined (the other reading, for fuzzy matching). */
function joinWraps(t: Token[]): Token[] {
  const out: Token[] = [];
  for (let i = 0; i < t.length; i++) {
    if (t[i].breakAfter && i + 1 < t.length) {
      out.push({ w: t[i].w + t[i + 1].w, start: t[i].start, end: t[i + 1].end, breakAfter: t[i + 1].breakAfter });
      i++;
    } else out.push(t[i]);
  }
  return out;
}

function editDistance(a: string[], b: string[]): number {
  const dp = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length];
}

/** Find `quote` in `text`. Returns offsets into `text` and how it matched. */
export function locateQuote(
  text: string,
  quote: string,
): { start: number; end: number; method: "exact" | "fuzzy"; similarity: number } | null {
  const q = wordsWithOffsets(quote).map((x) => x.w);
  const t = wordsWithOffsets(text);
  if (q.length === 0 || t.length === 0) return null;
  // Very short "quotes" ("the Supplier") match almost anywhere and prove nothing.
  if (q.length < 4) return null;

  // 1. Exact word sequence (a quote word may match a word broken by a line wrap).
  for (let i = 0; i < t.length; i++) {
    const last = exactFrom(t, i, q);
    if (last !== null) return { start: t[i].start, end: t[last].end, method: "exact", similarity: 1 };
  }

  // 2. Fuzzy: best window of length |q|-2 .. |q|+2, word-level edit distance,
  //    over both readings of the line wraps.
  let best: { start: number; end: number; similarity: number } | null = null;
  for (const tokens of [t, joinWraps(t)]) {
    for (let len = Math.max(1, q.length - 2); len <= q.length + 2; len++) {
      for (let i = 0; i + len <= tokens.length; i++) {
        const window = tokens.slice(i, i + len);
        const sim = 1 - editDistance(q, window.map((x) => x.w)) / Math.max(q.length, len);
        if (!best || sim > best.similarity) best = { start: window[0].start, end: window[len - 1].end, similarity: sim };
      }
    }
  }
  return best && best.similarity >= FUZZY_MIN ? { ...best, method: "fuzzy" } : null;
}

export function verifyCitations(
  claimed: { n: number; quote: string }[],
  sources: ChunkForVerification[], // index n-1 = source [n]
): VerifiedCitation[] {
  return claimed.map(({ n, quote }) => {
    const chunk = sources[n - 1];
    const base = { n, quote, chunkId: chunk?.id ?? "", documentId: chunk?.documentId ?? "" };
    const hit = chunk ? locateQuote(chunk.text, quote) : null;
    if (!chunk || !hit) {
      return { ...base, verified: false, method: "none", similarity: 0, charStart: null, charEnd: null, page: chunk?.pageFrom ?? null };
    }
    const offset = chunk.charStart ?? 0;
    return {
      ...base,
      verified: true,
      method: hit.method,
      similarity: Math.round(hit.similarity * 100) / 100,
      charStart: offset + hit.start,
      charEnd: offset + hit.end,
      page: chunk.pageFrom,
    };
  });
}

/** The [n] markers the answer actually uses, in order of first appearance. */
export function markersIn(answer: string): number[] {
  const seen = new Set<number>();
  for (const m of answer.matchAll(/\[(\d{1,2})\]/g)) seen.add(Number(m[1]));
  return [...seen];
}
