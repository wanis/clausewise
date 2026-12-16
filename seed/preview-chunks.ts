/**
 * See what parsing + chunking does to a file, without the DB or Inngest.
 *   pnpm chunk:preview seed/contracts/nimbus-cloud-services-agreement.pdf [clause-v1|fixed-800]
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { chunkDocument, type Chunker } from "../src/server/ingest/chunk";
import { extOf, parse } from "../src/server/ingest/parse";
import { detectSections, sectionPath } from "../src/server/ingest/structure";

async function main() {
  const [file, chunker = "clause-v1"] = process.argv.slice(2);
  const ext = file && extOf(file);
  if (!ext) throw new Error("usage: preview-chunks <file.pdf|docx|txt|md> [clause-v1|fixed-800]");
  const { fullText, pages } = await parse(await readFile(file), ext);
  console.log(`${pages.length} page(s), ${fullText.length} chars\n`);

  console.log("SECTIONS");
  for (const s of detectSections(fullText)) console.log(`  ${"  ".repeat(Math.max(0, s.depth - 1))}${sectionPath(s)}`);

  const chunks = chunkDocument(fullText, pages, path.basename(file), chunker as Chunker);
  console.log(`\nCHUNKS (${chunker}): ${chunks.length}`);
  for (const c of chunks) {
    const preview = c.text.replace(/\s+/g, " ").slice(0, 90);
    console.log(`  #${c.ord} p${c.pageFrom}${c.pageTo !== c.pageFrom ? `-${c.pageTo}` : ""} ~${c.tokenEstimate}t  [${c.sectionPath ?? "-"}]\n      ${preview}…`);
  }
}
main();
