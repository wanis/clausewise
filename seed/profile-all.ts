/**
 * Build the document profile (M11 step 1) for every document with clause chunks.
 *   pnpm profile:build                 all documents
 *   pnpm profile:build --only nimbus   titles containing "nimbus" (case-insensitive)
 *   pnpm profile:build --show          print each profile in short form
 * New uploads get it automatically (the profile-document job).
 */
import "dotenv/config";
import { adminDb, schema } from "../src/server/db";
import { tracedStep } from "../src/server/privacy/lineage";
import { buildProfile, saveProfile } from "../src/server/profile/build";
import { linkAmendments } from "../src/server/profile/links";
import { buildPlaybookProfile } from "../src/server/review/perspective";
import type { DocumentProfile } from "../src/server/profile/types";
import { flushTelemetry, initTelemetry } from "../src/server/telemetry";

function short(p: DocumentProfile): string {
  const lines = [`  type: ${p.documentType?.text ?? "-"} | structured: ${p.structured} | outline: ${p.outline.length} parts`, `  subject: ${p.subject?.summary ?? "-"}`];
  if (p.kind === "regulation") {
    lines.push(`  roles (${p.roles.length}): ${p.roles.map((r) => `${r.term} [${r.ref}, ${r.p}]`).join("; ")}`);
  } else {
    if (p.amends) lines.push(`  amends: ${p.amends.agreement.text} -> ${p.amends.documentId ?? "(not in this matter)"}; changes: ${(p.changes ?? []).map((c) => `${c.clause} ${c.action}`).join(", ") || "-"}`);
    for (const x of p.parties) lines.push(`  party: ${x.name.text} | as "${x.definedAs?.text ?? "-"}" | ${x.side ?? "?"} (${x.sideP}) | aliases: ${x.aliases.join(", ")} | addr: ${x.address?.text ?? "-"}`);
    if (p.missingParts.length) lines.push(`  missing: ${p.missingParts.map((m) => `${m.label} (in ${m.referencedIn})`).join("; ")}`);
  }
  return lines.join("\n");
}

async function main() {
  initTelemetry();
  const only = process.argv.includes("--only") ? process.argv[process.argv.indexOf("--only") + 1].toLowerCase() : null;
  const docs = (await adminDb.select({ id: schema.documents.id, orgId: schema.documents.orgId, matterId: schema.documents.matterId, title: schema.documents.title }).from(schema.documents))
    .filter((d) => !only || d.title.toLowerCase().includes(only));
  let tokens = 0;
  for (const d of docs) {
    const started = performance.now();
    const { profile, inputTokens } = await tracedStep("build-profile", d.orgId, [d.id], () => buildProfile(d.orgId, d.id));
    await saveProfile(d.orgId, d.id, profile);
    tokens += inputTokens;
    console.log(`${d.title.slice(0, 60)}  (${Math.round(performance.now() - started)} ms, ${inputTokens} input tokens)`);
    if (process.argv.includes("--show")) console.log(short(profile));
  }
  console.log(`\n${docs.length} documents, ${tokens} LLM input tokens`);
  // M11: playbook profiles (which side each protects, its topics).
  for (const pb of await adminDb.select({ id: schema.playbooks.id, orgId: schema.playbooks.orgId, name: schema.playbooks.name }).from(schema.playbooks)) {
    const p = await buildPlaybookProfile(pb.orgId, pb.id);
    console.log(`playbook ${pb.name.slice(0, 50)}: side ${p.side ?? "unclear"} (${p.sideP}), ${p.topics.length} topics`);
  }
  // M11: link amendments to their base agreements, per matter (rebuilds the amendment's graph).
  for (const m of [...new Map(docs.map((d) => [d.matterId, d.orgId])).entries()]) {
    const r = await tracedStep("link-amendments", m[1], docs.filter((d) => d.matterId === m[0]).map((d) => d.id), () => linkAmendments(m[1], m[0]));
    if (r.amendments) console.log(`matter ${m[0]}: ${r.amendments} amendment(s), ${r.linked} linked, ${r.rebuilt} graph(s) rebuilt`);
  }
  await flushTelemetry();
  process.exit(0);
}
main();
