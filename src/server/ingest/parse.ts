/**
 * Parse an original file into text WITH page numbers and character offsets.
 *
 * Output invariant (citations in M3 depend on it):
 *   fullText.slice(page.charStart, page.charStart + page.text.length) === page.text
 * Every chunk later stores [charStart, charEnd) into fullText, so we can map a
 * quote back to its page and highlight it.
 *
 * Known gaps (talk about these, don't fix them here):
 * - Scanned PDFs have no text layer -> 0 chars. Needs OCR (Azure Document
 *   Intelligence EU region, Docling self-hosted, LlamaParse).
 * - Two-column layouts and tables come out in pdf.js reading order, which can
 *   interleave columns.
 * - DOCX has no pages (layout happens in Word), so it's one "page". Tracked
 *   changes: mammoth takes the document as if all changes were accepted.
 * - HTML (regulations from EUR-Lex, policies from an intranet) is one "page".
 */
import mammoth from "mammoth";
import { parse as parseHtml } from "node-html-parser";
import { extractText, getDocumentProxy } from "unpdf";

export type ParsedPage = { pageNo: number; charStart: number; text: string };
export type Parsed = { fullText: string; pages: ParsedPage[] };

export const PAGE_SEPARATOR = "\n\n";

export const SUPPORTED = {
  ".pdf": "application/pdf",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".txt": "text/plain",
  ".md": "text/markdown",
  ".html": "text/html",
} as const;
export type SupportedExt = keyof typeof SUPPORTED;

export function extOf(filename: string): SupportedExt | null {
  const ext = filename.slice(filename.lastIndexOf(".")).toLowerCase();
  return ext in SUPPORTED ? (ext as SupportedExt) : null;
}

export async function parse(buf: Buffer, ext: SupportedExt): Promise<Parsed> {
  let pageTexts: string[];
  switch (ext) {
    case ".pdf": {
      const pdf = await getDocumentProxy(new Uint8Array(buf));
      pageTexts = (await extractText(pdf, { mergePages: false })).text;
      break;
    }
    case ".docx":
      pageTexts = [(await mammoth.extractRawText({ buffer: buf })).value];
      break;
    case ".txt":
    case ".md":
      // Form feed is the plain-text page break.
      pageTexts = buf.toString("utf8").split("\f");
      break;
    case ".html":
      pageTexts = [htmlToText(buf.toString("utf8"))];
      break;
  }
  return assemble(pageTexts.map(normalize));
}

function assemble(pageTexts: string[]): Parsed {
  const pages: ParsedPage[] = [];
  let offset = 0;
  for (const [i, text] of pageTexts.entries()) {
    pages.push({ pageNo: i + 1, charStart: offset, text });
    offset += text.length + PAGE_SEPARATOR.length;
  }
  return { fullText: pageTexts.join(PAGE_SEPARATOR), pages };
}

/** Light normalisation only: anything heavier breaks quote matching later. */
function normalize(s: string): string {
  return s
    .replace(/\r\n?/g, "\n")
    .replace(/ /g, " ") // non-breaking space
    .replace(/[ \t]+\n/g, "\n") // trailing spaces
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Which page does a character offset fall on? Pages are sorted by charStart. */
export function pageAt(pages: Pick<ParsedPage, "pageNo" | "charStart">[], offset: number): number {
  let lo = 0;
  let hi = pages.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (pages[mid].charStart <= offset) lo = mid;
    else hi = mid - 1;
  }
  return pages[lo]?.pageNo ?? 1;
}

/**
 * HTML -> text with one block element per line. EUR-Lex lays lists out as a
 * table: "(a)" in one cell, the point's text in the next, so the label ends up
 * alone on its line. Join such lone labels with the line that follows, so the
 * structure step sees "(a) a clear and complete description ...".
 */
function htmlToText(html: string): string {
  const root = parseHtml(html);
  root.querySelectorAll("script, style, nav, header, footer").forEach((n) => n.remove());
  const lines = root.structuredText.split("\n").map((l) => l.replace(/\u00a0/g, " ").trim());
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const isLoneLabel = /^(\([a-z]{1,2}\)|\([ivxl]{1,5}\)|\(\d{1,2}\)|\d{1,3}\.)$/.test(lines[i]);
    if (isLoneLabel && lines[i + 1]) {
      out.push(`${lines[i]} ${lines[i + 1]}`);
      i++;
    } else {
      out.push(lines[i]);
    }
  }
  return out.join("\n");
}
