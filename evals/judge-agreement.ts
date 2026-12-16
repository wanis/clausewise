/**
 * How far can the LLM judge be trusted? Compare its labels with yours.
 *   1. pnpm eval:answers writes evals/golden/judge-calibration.jsonl (20 cases, once)
 *   2. Fill "human": {"faithfulness": ..., "correctness": ...} on each line
 *   3. pnpm eval:judge-agreement
 * Report agreement per dimension and the cases where you and the judge differ.
 * Rule of thumb: below ~80% agreement, fix the rubric before using the judge as a gate.
 */
import { readFile } from "node:fs/promises";

type Row = { id: string; judge: Record<string, string>; human: Record<string, string | null> };

async function main() {
  const rows = (await readFile("evals/golden/judge-calibration.jsonl", "utf8")).trim().split("\n").map((l) => JSON.parse(l) as Row);
  const labelled = rows.filter((r) => r.human.faithfulness && r.human.correctness);
  if (!labelled.length) {
    console.log(`No human labels yet (0/${rows.length}). Fill "human" in evals/golden/judge-calibration.jsonl first.`);
    return;
  }
  for (const dim of ["faithfulness", "correctness"]) {
    const agree = labelled.filter((r) => r.judge[dim] === r.human[dim]).length;
    console.log(`${dim}: ${agree}/${labelled.length} agree (${Math.round((100 * agree) / labelled.length)}%)`);
  }
  const diff = labelled.filter((r) => r.judge.faithfulness !== r.human.faithfulness || r.judge.correctness !== r.human.correctness);
  if (diff.length) console.table(diff.map((r) => ({ id: r.id, judge: `${r.judge.faithfulness}, ${r.judge.correctness}`, human: `${r.human.faithfulness}, ${r.human.correctness}` })));
}
main();
