/**
 * M11 step 1: are the profile's parties right? Checked against CUAD's lawyer-labelled
 * "Parties" spans for the corpus contracts (names and defined terms as they appear).
 *
 *   name precision        an extracted legal name matches a labelled span
 *   defined-as precision  an extracted defined term ("Supplier") matches a labelled span
 *   label coverage        share of labelled spans matched by a name, defined term or alias
 *                         (labels also mark repeated mentions, so 100% isn't expected)
 *
 *   pnpm tsx evals/run-profiles.ts
 */
import "dotenv/config";
import { readFile, writeFile } from "node:fs/promises";
import { eq } from "drizzle-orm";
import { adminDb, schema } from "../src/server/db";
import type { ContractProfile } from "../src/server/profile/types";
import { SEED } from "../seed/ids";

type CuadDoc = { title: string; paragraphs: { qas: { question: string; answers: { text: string }[] }[] }[] };
const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** Same entity: one contains the other (labels are sometimes "Nimbus", sometimes "Nimbus Hosting GmbH"). */
const same = (a: string, b: string) => { const x = norm(a), y = norm(b); return x.length >= 3 && y.length >= 3 && (x.includes(y) || y.includes(x)); };

async function main() {
  const cuad = (JSON.parse(await readFile("data/cuad/CUAD_v1.json", "utf8")) as { data: CuadDoc[] }).data;
  const rows = await adminDb.select({ filename: schema.documents.filename, title: schema.documents.title, profile: schema.documentProfiles.profile })
    .from(schema.documentProfiles).innerJoin(schema.documents, eq(schema.documents.id, schema.documentProfiles.documentId))
    .where(eq(schema.documents.matterId, SEED.matters.corpus));

  const t = { names: 0, namesOk: 0, defined: 0, definedOk: 0, labels: 0, labelsHit: 0, docs: 0 };
  const lines: string[] = [];
  for (const r of rows) {
    const stem = key((r.filename ?? "").replace(/\.txt$/, ""));
    const doc = cuad.find((d) => stem && key(d.title).startsWith(stem));
    if (!doc) continue;
    const gold = [...new Set(doc.paragraphs[0].qas.filter((q) => q.question.includes('"Parties"')).flatMap((q) => q.answers.map((a) => a.text.trim())))];
    const p = r.profile as ContractProfile;
    t.docs++;
    const bad: string[] = [];
    for (const x of p.parties) {
      t.names++;
      if (gold.some((g) => same(g, x.name.text))) t.namesOk++; else bad.push(`name "${x.name.text}"`);
      if (x.definedAs) { t.defined++; if (gold.some((g) => same(g, x.definedAs!.text))) t.definedOk++; else bad.push(`defined "${x.definedAs.text}"`); }
    }
    const ours = p.parties.flatMap((x) => [x.name.text, x.definedAs?.text ?? "", ...x.aliases]).filter(Boolean);
    const missed = gold.filter((g) => !ours.some((o) => same(g, o)));
    t.labels += gold.length;
    t.labelsHit += gold.length - missed.length;
    lines.push(`| ${r.title.slice(0, 45)} | ${p.parties.length} | ${gold.length} | ${bad.join("; ") || "-"} | ${missed.slice(0, 4).map((m) => `"${m.slice(0, 40)}"`).join(", ") || "-"} |`);
  }
  const pct = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)}%` : "-");
  const summary = [
    `Documents: ${t.docs}`,
    `Name precision: ${pct(t.namesOk, t.names)} (${t.namesOk}/${t.names})`,
    `Defined-as precision: ${pct(t.definedOk, t.defined)} (${t.definedOk}/${t.defined})`,
    `Label coverage: ${pct(t.labelsHit, t.labels)} (${t.labelsHit}/${t.labels})`,
  ];
  console.log(summary.join("\n"));
  const out = `# Profile parties vs CUAD "Parties" labels, ${new Date().toISOString().slice(0, 10)}\n\n${summary.map((s) => `- ${s}`).join("\n")}\n\n| Document | parties | labels | not in labels | labels we didn't match |\n|---|---|---|---|---|\n${lines.join("\n")}\n`;
  await writeFile(`evals/results/profiles-${new Date().toISOString().slice(0, 10)}.md`, out);
  console.log(lines.join("\n"));
  process.exit(0);
}
main();
