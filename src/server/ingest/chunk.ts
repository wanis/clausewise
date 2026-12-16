/**
 * 🔴 DEEP DIVE D1 (part 2): sections -> retrieval chunks.
 *
 * Two strategies, so M2 can measure the difference on the same documents:
 *
 *   clause-v1   One chunk per clause. Heading-only sections (a "7. Liability"
 *               line followed directly by 7.1) become no chunk of their own;
 *               their title lives on in the children's section path. Tiny
 *               sibling clauses are merged; huge ones are split with overlap.
 *   fixed-800   The naive baseline: 800-token windows, 100-token overlap,
 *               blind to structure. Cuts clauses in half.
 *
 * Every chunk gets a context header ("<doc title> / 7 Limitation of Liability > 7.2")
 * that is prepended to the text BEFORE embedding. A clause like "The cap shall
 * not apply to clause 7.1" means little alone; with its header it says which
 * document and topic it belongs to. That is the core of "contextual retrieval".
 *
 * Token counts are estimated as chars / 4 (fine for English, low for German
 * compounds). Use a real tokenizer if you need exact budgets.
 */
import { pageAt, type ParsedPage } from "./parse";
import { detectSections, sectionPath, type Section } from "./structure";

export type Chunker = "clause-v1" | "fixed-800";

export type ChunkDraft = {
  ord: number;
  sectionPath: string | null;
  contextHeader: string;
  text: string;
  charStart: number;
  charEnd: number;
  pageFrom: number;
  pageTo: number;
  tokenEstimate: number;
  chunker: Chunker;
};

const MIN_TOKENS = 40; // smaller than this: try to merge with the next sibling
const MAX_TOKENS = 800; // larger than this: split
const SPLIT_TARGET = 500;
const SPLIT_OVERLAP = 80;

export const estimateTokens = (s: string) => Math.ceil(s.length / 4);

type Span = { start: number; end: number; section: Section | null; lastNumber?: string };

export function chunkDocument(
  fullText: string,
  pages: Pick<ParsedPage, "pageNo" | "charStart">[],
  docTitle: string,
  chunker: Chunker,
): ChunkDraft[] {
  const spans = chunker === "fixed-800" ? fixedSpans(fullText) : clauseSpans(fullText);

  return spans
    .map((s) => trimSpan(fullText, s))
    .filter((s) => s.end > s.start)
    .map((s, ord) => {
      const text = fullText.slice(s.start, s.end);
      let path = s.section ? sectionPath(s.section) : null;
      if (path && s.lastNumber) path += ` … ${s.lastNumber}`;
      return {
        ord,
        sectionPath: path,
        contextHeader: path ? `${docTitle} / ${path}` : docTitle,
        text,
        charStart: s.start,
        charEnd: s.end,
        pageFrom: pageAt(pages, s.start),
        pageTo: pageAt(pages, s.end - 1),
        tokenEstimate: estimateTokens(text),
        chunker,
      };
    });
}

// ---------------------------------------------------------------------------
// clause-v1
// ---------------------------------------------------------------------------
function clauseSpans(text: string): Span[] {
  const sections = detectSections(text);

  // 1. One span per section, covering its own text only (heading to next heading).
  //    Drop sections with nothing but a heading line.
  const units: Span[] = sections
    .map((s) => ({ start: s.start, end: s.end, section: s }))
    .filter((u) => text.slice(u.section.bodyStart, u.end).trim().length > 0);

  // 2. Merge, in two cases:
  //    a) Children into their parent: "4.2 ... credits as follows:" + (a) (b) (c).
  //       A list item without its lead-in sentence loses its meaning.
  //    b) Tiny siblings below top level: "1.4 'Effective Date' means ..." + "1.5 ...".
  //       Never across top-level clauses: "10 Subcontracting" and "11 Governing Law"
  //       are different topics even when both are short.
  const merged: (Span & { last: Section })[] = [];
  for (const u of units) {
    const s = u.section!;
    const prev = merged.at(-1);
    if (prev) {
      const fits = estimateTokens(text.slice(prev.start, u.end)) <= MAX_TOKENS;
      const isChildOfPrev = isDescendant(s, prev.last);
      const isTinySibling =
        s.depth >= 2 &&
        s.ancestors.at(-1)?.number === prev.last.ancestors.at(-1)?.number &&
        estimateTokens(text.slice(prev.start, prev.end)) < MIN_TOKENS;
      if (fits && (isChildOfPrev || isTinySibling)) {
        prev.end = u.end;
        if (isTinySibling || s.depth === prev.last.depth) prev.lastNumber = s.number;
        if (!isChildOfPrev) prev.last = s;
        continue;
      }
    }
    merged.push({ ...u, last: s });
  }

  // 3. Split anything still too big (long definitions clauses, recitals, statute articles).
  return merged.flatMap((s) =>
    estimateTokens(text.slice(s.start, s.end)) > MAX_TOKENS ? splitSpan(text, s) : [s],
  );
}

/** Is `s` inside `parent` (direct child or deeper)? Compares the ancestor chain. */
function isDescendant(s: Section, parent: Section): boolean {
  if (s.depth <= parent.depth) return false;
  const a = s.ancestors[parent.ancestors.length];
  return a?.number === parent.number && parent.ancestors.every((p, i) => s.ancestors[i]?.number === p.number);
}

/** Split on paragraph, then sentence boundaries, into ~SPLIT_TARGET windows with overlap. */
function splitSpan(text: string, span: Span): Span[] {
  const out: Span[] = [];
  const targetChars = SPLIT_TARGET * 4;
  const overlapChars = SPLIT_OVERLAP * 4;
  let start = span.start;
  while (start < span.end) {
    let end = Math.min(start + targetChars, span.end);
    if (end < span.end) end = bestBreak(text, start + targetChars / 2, end);
    out.push({ start, end, section: span.section });
    if (end >= span.end) break;
    start = Math.max(end - overlapChars, start + 1);
    start = nextWordStart(text, start);
  }
  return out;
}

/** Latest paragraph break in [min, max), else sentence end, else whitespace. */
function bestBreak(text: string, min: number, max: number): number {
  const window = text.slice(min, max);
  for (const re of [/\n\n/g, /[.;]\s/g, /\s/g]) {
    let last = -1;
    for (const m of window.matchAll(re)) last = m.index! + m[0].length;
    if (last > 0) return min + last;
  }
  return max;
}

function nextWordStart(text: string, i: number): number {
  while (i < text.length && !/\s/.test(text[i])) i++;
  while (i < text.length && /\s/.test(text[i])) i++;
  return i;
}

// ---------------------------------------------------------------------------
// fixed-800 (baseline)
// ---------------------------------------------------------------------------
function fixedSpans(text: string): Span[] {
  const size = 800 * 4;
  const overlap = 100 * 4;
  const out: Span[] = [];
  for (let start = 0; start < text.length; ) {
    let end = Math.min(start + size, text.length);
    if (end < text.length) end = bestBreak(text, end - 200, end); // only snap to whitespace-ish
    out.push({ start, end, section: null });
    if (end >= text.length) break;
    start = nextWordStart(text, end - overlap);
  }
  return out;
}

function trimSpan(text: string, s: Span): Span {
  let { start, end } = s;
  while (start < end && /\s/.test(text[start])) start++;
  while (end > start && /\s/.test(text[end - 1])) end--;
  return { ...s, start, end };
}

/** What actually gets embedded. Keep in sync with M2's query-side formatting. */
export const embeddingInput = (c: Pick<ChunkDraft, "contextHeader" | "text">) =>
  `${c.contextHeader}\n\n${c.text}`;
