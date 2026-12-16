/**
 * Word-level diff for redlines (LCS). The lawyer sees exactly what the
 * suggestion changes, instead of two blocks of text to compare by eye.
 */
export type DiffPart = { kind: "same" | "add" | "del"; text: string };

export function wordDiff(before: string, after: string): DiffPart[] {
  const a = before.split(/(\s+)/);
  const b = after.split(/(\s+)/);
  const n = a.length;
  const m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out: DiffPart[] = [];
  const push = (kind: DiffPart["kind"], text: string) => {
    const last = out.at(-1);
    if (last && last.kind === kind) last.text += text;
    else out.push({ kind, text });
  };
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      push("same", a[i]);
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) push("del", a[i++]);
    else push("add", b[j++]);
  }
  while (i < n) push("del", a[i++]);
  while (j < m) push("add", b[j++]);
  return out;
}

/**
 * Is `after` a rewrite of `before` (diff it) or new text (show it plainly)?
 * A redline that rewrites three clauses diffed against one of them is noise.
 */
export function isRewriteOf(before: string, after: string): boolean {
  const words = (s: string) => new Set(s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
  const a = words(before);
  const b = words(after);
  const shared = [...a].filter((w) => b.has(w)).length;
  return a.size > 0 && shared / a.size >= 0.6 && shared / Math.max(1, b.size) >= 0.4;
}
