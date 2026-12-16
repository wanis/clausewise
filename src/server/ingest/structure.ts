/**
 * 🔴 DEEP DIVE D1 (part 1): find the clause structure of a contract.
 *
 * Input:  the full document text.
 * Output: a flat, ordered list of sections. Each knows its number, title,
 *         depth, ancestors, and the [start, end) character span it covers.
 *
 * Approach: heading detection plus a numbering-sequence check. Contracts are
 * numbered on purpose, so the numbering IS the structure. The hard part is not
 * matching "7.2" but rejecting text that merely starts with a number
 * ("30 days after receipt of the invoice ...").
 *
 * The text is never modified: we only find offsets. Citations (M3) depend on
 * offsets into the exact parsed text.
 *
 * Supported heading styles:
 *   1.  /  1.1  /  1.1.1  /  Section 5.1      numeric (depth = number of segments)
 *   § 5                                         German contracts and statutes
 *   Article 30 / Artikel 30 / ARTICLE V         EU regulations, US contracts
 *   Schedule 1 / Annex A / Anlage 2 / Exhibit B / Appendix 3
 *   (a)  (b)  /  (i)  (ii)  /  (1)              sub-clauses at the start of a line
 *   Titles on the heading line, inline ("4.1 Confidentiality. During ..."), or on
 *   the next line (EUR-Lex: "Article 30" / "Key contractual provisions").
 *
 * Real-world lessons baked in (CUAD):
 *   - Text extraction often merges lines: "4. Confidentiality. 4.1 Confidentiality.
 *     During ..." So clause numbers are also looked for mid-line, right after a
 *     sentence end or an ALL-CAPS heading.
 *   - One missed number must not derail the rest, so the sequence check accepts
 *     a gap of up to 2 (3 -> 5).
 *
 * Not handled:
 *   - Inline sub-clauses: "... as follows: (a) foo; (b) bar." stay in one clause.
 *   - Unnumbered ALL-CAPS headings ("LIMITATION OF LIABILITY").
 *   - Chapters/Titles/Sections above articles in regulations.
 */

export type SectionKind = "preamble" | "part" | "article" | "numeric" | "sub";

export type Section = {
  kind: SectionKind;
  number: string; // "7.2", "§ 5", "Art. 30", "Schedule 1", "(a)"
  title: string | null; // "Limitation of Liability", or null if the heading is body text
  depth: number; // 0 = part (Schedule), 1 = top clause / article, 2 = 7.1, ...
  ancestors: { number: string; title: string | null }[];
  start: number; // offset of the heading
  bodyStart: number; // offset where this section's own text starts
  end: number; // offset where the next section starts (exclusive)
};

// A "heading title" is short and does not read like a sentence. Length alone is
// not enough: PDFs hard-wrap body text, so "1.1 "Confidential Information" means
// all information disclosed by one party to t" arrives as a short line.
const MAX_TITLE_LEN = 70;
const MAX_TITLE_WORDS = 8;
const CLAUSE_VERBS = /\b(shall|means|will|may|must|is|are|has|have|ist|sind|wird|werden|hat|gilt)\b/i;
const looksLikeTitle = (s: string) =>
  s.length > 0 &&
  s.length <= MAX_TITLE_LEN &&
  s.split(/\s+/).length <= MAX_TITLE_WORDS &&
  !CLAUSE_VERBS.test(s) &&
  !/[.;:,]$/.test(s) &&
  /^[\p{Lu}\d"'(]/u.test(s);

const RE = {
  part: /^(Schedule|Annex|Appendix|Exhibit|Anlage|Anhang)\s+([A-Z0-9]{1,4})\b[\s.:–-]*(.*)$/i,
  article: /^(Article|Artikel|Art\.)\s*(\d+[a-z]?|[IVXLC]{1,6})\b[\s.:–-]*(.*)$/i,
  paragraph: /^§\s*(\d+[a-z]?)\b[\s.:–-]*(.*)$/,
  numeric: /^(?:(?:Section|SECTION|Clause|CLAUSE)\s+)?(\d{1,3}(?:\.\d{1,3})*)(\.?)\s+(\S.*)$/,
  sub: /^\(([a-z]{1,2}|[ivxl]{1,5}|\d{1,2})\)\s+(\S.*)$/,
};

// A clause number in the middle of a line: after a sentence end or an ALL-CAPS
// word, followed by a capitalised word. "... thereafter. 4.1 Confidentiality."
const INLINE_START = /(?<=[.;:]\s{1,6}|\b\p{Lu}{3,}\s{1,6})(?:\d{1,3}(?:\.\d{1,3})+\.?|\d{1,3}\.)\s+(?=["(]?\p{Lu})/gu;

type Heading = Omit<Section, "ancestors" | "end">;

/** A piece of text that might start with a heading: a line, or part of one. */
type Segment = { at: number; text: string; next: { at: number; text: string } | null };

function segmentsOf(text: string): Segment[] {
  const lines: { at: number; text: string }[] = [];
  let offset = 0;
  for (const raw of text.split("\n")) {
    const t = raw.trim();
    if (t) lines.push({ at: offset + raw.indexOf(t), text: t });
    offset += raw.length + 1;
  }
  const segs: Segment[] = [];
  for (const [i, line] of lines.entries()) {
    const cuts = [0, ...[...line.text.matchAll(INLINE_START)].map((m) => m.index!)];
    for (const [j, cut] of cuts.entries()) {
      const end = cuts[j + 1] ?? line.text.length;
      const isLast = j === cuts.length - 1;
      segs.push({
        at: line.at + cut,
        text: line.text.slice(cut, end).trim(),
        next: isLast ? (lines[i + 1] ?? null) : null,
      });
    }
  }
  return segs;
}

/** Is `next` a plausible successor of the numbering seen so far? */
function fitsSequence(next: number[], last: number[] | null): boolean {
  if (!last) return next.length === 1 ? next[0] <= 2 : next.every((n) => n === 1 || n === 0);
  // Child of the last heading: 7.2 -> 7.2.1
  if (next.length === last.length + 1 && last.every((n, i) => n === next[i]) && next.at(-1) === 1)
    return true;
  // Next sibling of the last heading or one of its ancestors: 7.2 -> 7.3, 7.2.4 -> 8.
  // A gap of 2 is tolerated (a missed "4." must not reject 5, 6, 7 ...).
  for (let d = Math.min(next.length, last.length); d >= 1; d--) {
    if (next.length !== d) continue;
    const prefixMatches = next.slice(0, d - 1).every((n, i) => n === last[i]);
    const step = next[d - 1] - last[d - 1];
    if (prefixMatches && (step === 1 || step === 2)) return true;
  }
  return false;
}

const ROMAN: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100 };
function toInt(s: string): number | null {
  if (/^\d+/.test(s)) return parseInt(s, 10);
  const up = s.toUpperCase();
  let n = 0;
  for (let i = 0; i < up.length; i++) {
    const v = ROMAN[up[i]];
    const nextV = ROMAN[up[i + 1]] ?? 0;
    if (!v) return null;
    n += v < nextV ? -v : v;
  }
  return n;
}

function detectHeadings(text: string): Heading[] {
  const headings: Heading[] = [];
  let lastNumeric: number[] | null = null;
  // After an Article/Schedule heading, numbering may restart at 1 inside it
  // (DORA: "Article 30" then "1.", "2."). Those paragraphs sit one level deeper.
  let restartAllowed = false;
  let relativeBase = 0;
  let containerDepth = 0;
  let lastSubKind: "alpha" | "roman" | "digit" | null = null;
  let lastAlpha = "";

  for (const seg of segmentsOf(text)) {
    const { at, text: line } = seg;
    let m: RegExpMatchArray | null;

    if ((m = line.match(RE.part))) {
      headings.push(heading("part", `${cap(m[1])} ${m[2]}`, m[3], 0, seg));
      lastNumeric = null;
      restartAllowed = true;
      relativeBase = 0;
      containerDepth = 0;
    } else if ((m = line.match(RE.article)) || (m = line.match(RE.paragraph))) {
      const isParagraph = line.startsWith("§");
      const num = isParagraph ? m[1] : m[2];
      headings.push(heading("article", isParagraph ? `§ ${num}` : `Art. ${num}`, isParagraph ? m[2] : m[3], 1, seg));
      const n = toInt(num);
      lastNumeric = n ? [n, 0] : null; // "ARTICLE 5" followed by "5.1" continues the sequence
      restartAllowed = true;
      relativeBase = 0;
      containerDepth = 1;
    } else if ((m = line.match(RE.numeric))) {
      const nums = m[1].split(".").map(Number);
      // "1 Definitions" without a dot is ambiguous with "30 days ...": demand a dot
      // or a title-looking rest for single-segment numbers.
      const singleOk = nums.length > 1 || m[2] === "." || looksLikeTitle(m[3]);
      if (!singleOk) continue;
      const continues = fitsSequence(nums, lastNumeric);
      const restarts = !continues && restartAllowed && fitsSequence(nums, null);
      if (!continues && !restarts) continue;
      if (restarts) relativeBase = containerDepth;
      restartAllowed = false;
      lastNumeric = nums;
      lastSubKind = null;
      lastAlpha = "";
      headings.push(heading("numeric", m[1], m[3], relativeBase + nums.length, seg));
    } else if ((m = line.match(RE.sub))) {
      const label = m[1];
      // Roman or letter? "(i)" right after "(a)" starts a roman list; "(i)" after "(h)"
      // is just the letter i. Once in a roman list, "(ii)", "(iv)" ... stay roman.
      const romanish = /^[ivxl]+$/.test(label);
      const startsRoman: boolean = label === "i" && lastSubKind === "alpha" && lastAlpha !== "h";
      const kind: "alpha" | "roman" | "digit" = /^\d+$/.test(label)
        ? "digit"
        : romanish && (lastSubKind === "roman" || startsRoman)
          ? "roman"
          : "alpha";
      lastSubKind = kind;
      if (kind === "alpha") lastAlpha = label;
      const parentDepth = lastHeadingDepth(headings, ["numeric", "article"]);
      const depth = parentDepth + (kind === "roman" ? 2 : 1);
      // Sub-clauses rarely have titles; their text IS the clause.
      headings.push({ kind: "sub", number: `(${label})`, title: null, depth, start: at, bodyStart: at });
    }
  }
  return headings;
}

/**
 * Work out the title, if any. Three layouts:
 *   "7. Limitation of Liability"                     title = rest, body on the next line
 *   "4.1 Confidentiality. During the term ..."       title = text before the first ". "
 *   "Article 30" + next line "Key contractual ..."   title = next line (EUR-Lex, statutes)
 * A clause that starts straight with body text ("7.2 The Supplier shall ...") has no title.
 */
function heading(kind: SectionKind, number: string, rest: string, depth: number, seg: Segment): Heading {
  const r = rest.trim();
  const base = { kind, number, depth, start: seg.at };

  if (looksLikeTitle(r)) return { ...base, title: r, bodyStart: seg.at + seg.text.length };

  const inline = r.match(/^([^.]{2,70}?)\.(?:\s+\S|$)/);
  if (inline && looksLikeTitle(inline[1])) return { ...base, title: inline[1], bodyStart: seg.at };

  const caps = r.match(/^([\p{Lu}\d][\p{Lu}\d\s,&/'’-]{2,60}?)(?=\s+[\p{Lu}][\p{Ll}]|\s+\d|$)/u);
  if (caps && caps[1].trim().split(/\s+/).length >= 1 && /\p{Lu}{3,}/u.test(caps[1]) && looksLikeTitle(caps[1].trim()))
    return { ...base, title: caps[1].trim(), bodyStart: seg.at };

  if (!r && seg.next && looksLikeTitle(seg.next.text) && kind !== "numeric")
    return { ...base, title: seg.next.text, bodyStart: seg.next.at + seg.next.text.length };

  return { ...base, title: null, bodyStart: seg.at };
}

function lastHeadingDepth(hs: Heading[], kinds: SectionKind[]): number {
  for (let i = hs.length - 1; i >= 0; i--) if (kinds.includes(hs[i].kind)) return hs[i].depth;
  return 0;
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1).toLowerCase();

/** Headings -> sections with spans and ancestor chains. */
export function detectSections(text: string): Section[] {
  const hs = detectHeadings(text);
  const sections: Section[] = [];

  // Everything before the first heading: parties, recitals, "WHEREAS ...".
  const firstStart = hs[0]?.start ?? text.length;
  if (text.slice(0, firstStart).trim()) {
    sections.push({
      kind: "preamble", number: "Preamble", title: null, depth: 1, ancestors: [],
      start: 0, bodyStart: 0, end: firstStart,
    });
  }

  const stack: Heading[] = []; // open ancestors, by depth
  for (const [i, h] of hs.entries()) {
    while (stack.length && stack.at(-1)!.depth >= h.depth) stack.pop();
    sections.push({
      ...h,
      ancestors: stack.map((a) => ({ number: a.number, title: a.title })),
      end: hs[i + 1]?.start ?? text.length,
    });
    stack.push(h);
  }
  return sections;
}

/** "Schedule 1 > 7 Limitation of Liability > 7.2" */
export function sectionPath(s: Pick<Section, "ancestors" | "number" | "title">): string {
  return [...s.ancestors, { number: s.number, title: s.title }]
    .map((a) => (a.title ? `${a.number} ${a.title}` : a.number))
    .join(" > ");
}
