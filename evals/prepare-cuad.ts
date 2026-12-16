/**
 * Build the practice corpus and the retrieval golden set from CUAD.
 *
 *   pnpm eval:prepare        (needs data/cuad/CUAD_v1.json)
 *
 * CUAD (Atticus Project, CC BY 4.0): 510 commercial contracts, each labelled by
 * lawyers with the text spans for 41 clause categories. We take 12 contracts of
 * different types and, per contract, up to 4 categories that have a label.
 *
 * Golden case = a question a lawyer would ask + the labelled span(s) as the
 * expected evidence. A retrieved chunk is a "hit" if it contains (the start of)
 * an expected span. Matching on text, not chunk ids, means the same golden set
 * grades every chunker, and survives re-ingestion (chunk ids change each run).
 *
 * Questions are paraphrased on purpose ("Which law applies?" not "Governing
 * Law"), so keyword search doesn't get the category name handed to it.
 *
 * Also writes the key-term golden set for M4: for each picked contract and each
 * CUAD category we extract as a key term, the lawyers' spans (empty = "not in
 * this contract").
 *
 * Writes: data/cuad/txt/*.txt, evals/golden/retrieval.jsonl, evals/golden/extraction.jsonl
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const N_CONTRACTS = 12;
const CATEGORIES_PER_CONTRACT = 4;
const MIN_CHARS = 15_000;
const MAX_CHARS = 60_000;
const MIN_ANSWER_CHARS = 25;

export const QUESTIONS: Record<string, string> = {
  "Governing Law": "Which country's or state's law applies to this agreement?",
  "Expiration Date": "When does this agreement end?",
  "Renewal Term": "Does the agreement renew automatically, and for how long?",
  "Notice Period To Terminate Renewal": "How much notice is needed to stop the agreement from renewing?",
  "Termination For Convenience": "Can a party end the contract without cause?",
  "Anti-Assignment": "Can either party transfer the contract to someone else?",
  "Change Of Control": "What happens if one party is acquired or merges with another company?",
  "Cap On Liability": "Is there a maximum amount a party can be liable for?",
  "Uncapped Liability": "Which liabilities are excluded from the limitation of liability?",
  "Audit Rights": "Can a party inspect the other party's books and records?",
  "Insurance": "What insurance does a party have to carry?",
  "Exclusivity": "Is either party bound to deal exclusively with the other?",
  "Non-Compete": "Is a party restricted from competing with the other?",
  "Minimum Commitment": "Is there a minimum purchase or sales volume?",
  "Revenue/Profit Sharing": "How are revenues or profits shared between the parties?",
  "License Grant": "What licence does one party grant to the other?",
  "Ip Ownership Assignment": "Who owns intellectual property created under the agreement?",
  "Post-Termination Services": "What obligations continue after termination?",
  "Warranty Duration": "How long does the warranty last?",
  "Liquidated Damages": "Are there fixed damages or penalties for breach?",
};

type Qa = { question: string; answers: { text: string; answer_start: number }[] };
type CuadDoc = { title: string; paragraphs: { context: string; qas: Qa[] }[] };

/** CUAD category -> our key term(s). "Expiration Date" covers both a fixed end date and a term length. */
export const KEY_TERM_CATEGORIES: Record<string, string[]> = {
  Parties: ["parties"],
  "Effective Date": ["effectiveDate"],
  "Expiration Date": ["expirationDate", "initialTerm"],
  "Renewal Term": ["renewal"],
  "Notice Period To Terminate Renewal": ["noticePeriod"],
  "Governing Law": ["governingLaw"],
  "Cap On Liability": ["liabilityCap"],
};

export type ExtractionCase = { file: string; doc: string; category: string; terms: string[]; answers: string[] };

export type GoldenCase = {
  id: string;
  doc: string; // document title as ingested
  file: string; // data/cuad/txt/<file>
  category: string;
  question: string;
  answers: string[];
  answerable: boolean;
};

const categoryOf = (q: string) => q.match(/related to "([^"]+)"/)?.[1] ?? "";
const typeOf = (title: string) => title.split("-").at(-1)!.trim().toUpperCase();
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

async function main() {
  const raw = JSON.parse(await readFile("data/cuad/CUAD_v1.json", "utf8")) as { data: CuadDoc[] };
  const docs = [...raw.data].sort((a, b) => a.title.localeCompare(b.title));

  // 1. Pick contracts: mid-length, one per agreement type, enough labelled categories.
  const picked: CuadDoc[] = [];
  const types = new Set<string>();
  for (const d of docs) {
    const ctx = d.paragraphs[0].context;
    const type = typeOf(d.title);
    const labelled = d.paragraphs[0].qas.filter(
      (q) => QUESTIONS[categoryOf(q.question)] && q.answers.some((a) => a.text.length >= MIN_ANSWER_CHARS),
    );
    if (ctx.length < MIN_CHARS || ctx.length > MAX_CHARS || types.has(type) || labelled.length < 5) continue;
    types.add(type);
    picked.push(d);
    if (picked.length === N_CONTRACTS) break;
  }

  // 2. Write texts and golden cases. Rotate the starting category per contract so
  //    the set covers many categories instead of "Governing Law" twelve times.
  await mkdir("data/cuad/txt", { recursive: true });
  const cats = Object.keys(QUESTIONS);
  const cases: GoldenCase[] = [];
  for (const [i, d] of picked.entries()) {
    const file = `${slug(d.title)}.txt`;
    const docTitle = d.title.replace(/_/g, " ");
    await writeFile(path.join("data/cuad/txt", file), d.paragraphs[0].context);

    const byCat = new Map(d.paragraphs[0].qas.map((q) => [categoryOf(q.question), q]));
    const rotated = [...cats.slice((i * 3) % cats.length), ...cats.slice(0, (i * 3) % cats.length)];
    let answerable = 0;
    let unanswerable = 0;
    for (const cat of rotated) {
      const qa = byCat.get(cat);
      if (!qa) continue;
      const answers = [...new Set(qa.answers.map((a) => a.text.trim()))].filter(
        (t) => t.length >= MIN_ANSWER_CHARS,
      );
      if (answers.length && answerable < CATEGORIES_PER_CONTRACT) {
        answerable++;
        cases.push({ id: `${slug(cat)}--${i}`, doc: docTitle, file, category: cat, question: QUESTIONS[cat], answers, answerable: true });
      } else if (!qa.answers.length && unanswerable < 1) {
        // Lawyers labelled "nothing in this contract": used for abstention evals in M3.
        unanswerable++;
        cases.push({ id: `${slug(cat)}--${i}-none`, doc: docTitle, file, category: cat, question: QUESTIONS[cat], answers: [], answerable: false });
      }
    }
  }

  await writeFile("evals/golden/retrieval.jsonl", cases.map((c) => JSON.stringify(c)).join("\n") + "\n");

  const extraction: ExtractionCase[] = [];
  for (const d of picked) {
    const byCat = new Map(d.paragraphs[0].qas.map((q) => [categoryOf(q.question), q]));
    for (const [category, terms] of Object.entries(KEY_TERM_CATEGORIES)) {
      const qa = byCat.get(category);
      if (!qa) continue;
      extraction.push({
        file: `${slug(d.title)}.txt`,
        doc: d.title.replace(/_/g, " "),
        category,
        terms,
        answers: [...new Set(qa.answers.map((a) => a.text.trim()))].filter(Boolean),
      });
    }
  }
  await writeFile("evals/golden/extraction.jsonl", extraction.map((c) => JSON.stringify(c)).join("\n") + "\n");
  console.log(`Extraction cases: ${extraction.length} (${extraction.filter((c) => c.answers.length).length} with a labelled span)`);
  console.log(`Contracts: ${picked.length}`);
  for (const d of picked) console.log(`  ${d.title} (${d.paragraphs[0].context.length.toLocaleString("en")} chars)`);
  const ans = cases.filter((c) => c.answerable);
  console.log(`Golden cases: ${ans.length} answerable, ${cases.length - ans.length} unanswerable`);
  console.log(`Categories covered: ${new Set(ans.map((c) => c.category)).size}`);
}

main();
