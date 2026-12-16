/**
 * 🟠 M11 step 4: the matter context header. A few lines per document, from its
 * profile, sent with the sources:
 *
 *   "Nimbus Cloud Services Agreement": CLOUD SERVICES AGREEMENT. <one-line subject>
 *     Parties: Spree Capital Bank AG = "the Customer" (recipient); Nimbus Hosting GmbH = "the Supplier" (provider)
 *     Not in the document: Schedule 3 (referred to in 5 Data Location and Security > 5.2 … 5.3)
 *
 * Why: the sources say "the Supplier"; the question says "Nimbus". Without this the
 * model can't connect them, or connects them by guessing.
 *
 * Which documents: those the retrieved sources come from, plus the subject party's
 * (at most MAX_DOCS). Read through the same wall as search. The subject line is
 * model-written from document text, so it is untrusted like the sources: it sits in
 * its own tag, the instructions say it is background and never a source to cite.
 */
import { and, eq, inArray, sql } from "drizzle-orm";
import { schema, withOrg } from "@/server/db";
import { noteTrace } from "@/server/privacy/lineage";
import { usableRoles } from "@/server/profile/roles";
import type { ContractProfile, DocumentProfile } from "@/server/profile/types";
import type { CurrentUser } from "@/server/security/scope";

const MAX_DOCS = 6;
const esc = (s: string) => s.replace(/[<>]/g, "");

export async function matterContext(user: CurrentUser, documentIds: string[]): Promise<string | null> {
  const ids = [...new Set(documentIds.filter(Boolean))].slice(0, MAX_DOCS); // never "" (a calculation source)
  if (!ids.length) return null;
  const rows = await withOrg(user.orgId, async (tx) => {
    const { documents, documentProfiles, matterMembers } = schema;
    const permitted = tx.select({ m: matterMembers.matterId }).from(matterMembers).where(eq(matterMembers.userId, user.id));
    const cols = { id: documents.id, title: documents.title, profile: documentProfiles.profile };
    const listed = await tx.select(cols).from(documentProfiles).innerJoin(documents, eq(documents.id, documentProfiles.documentId))
      .where(and(inArray(documents.id, ids), inArray(documents.matterId, permitted)));
    // M11: amendments of the listed documents, even if no clause of theirs was retrieved: the base's
    // clause 7.2 may have been replaced, and the answer must know.
    const amendments = await tx.select(cols).from(documentProfiles).innerJoin(documents, eq(documents.id, documentProfiles.documentId))
      .where(and(inArray(sql`${documentProfiles.profile}->'amends'->>'documentId'`, ids), inArray(documents.matterId, permitted)));
    return [...listed, ...amendments.filter((a) => !listed.some((l) => l.id === a.id))];
  });
  if (!rows.length) return null;
  await noteTrace(user.orgId, rows.map((r) => r.id)); // party names and subjects go into the prompt: lineage for erasure
  const roles = await usableRoles(user.orgId, rows.map((r) => r.id)); // M11 step 2
  return rows
    .sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id))
    .map((row) => {
      const r = row;
      const p = r.profile as DocumentProfile;
      const lines = [`"${esc(r.title)}": ${p.kind}${p.documentType ? `, ${esc(p.documentType.text)}` : ""}.${p.subject ? ` ${esc(p.subject.summary)}` : ""}`];
      if (p.kind !== "regulation") {
        if (p.parties.length) {
          lines.push(`  Parties: ${p.parties.map((x) => `${esc(x.name.text)}${x.definedAs ? ` = "the ${esc(x.definedAs.text)}"` : ""}${x.side ? ` (${x.side})` : ""}`).join("; ")}`);
        }
        for (const r of roles.filter((x) => x.contractId === row.id)) {
          lines.push(`  Under "${esc(r.regulation)}": ${esc(r.party)} is a(n) ${esc(r.role)} (${esc(r.ref)}; ${r.status === "confirmed" ? "confirmed by a lawyer" : "judged from the contract, not yet confirmed"})`);
        }
        const titleOf = (id: string) => rows.find((x) => x.id === id)?.title;
        const changes = (c: ContractProfile) => (c.changes ?? []).map((x) => `clause ${x.clause} ${x.action}`).join(", ") || "changes not itemised";
        if (p.amends?.documentId && titleOf(p.amends.documentId)) {
          lines.push(`  Amends "${esc(titleOf(p.amends.documentId)!)}": ${changes(p)}. Where the two differ, this amendment applies.`);
        }
        for (const a of rows.filter((x) => (x.profile as ContractProfile).amends?.documentId === row.id)) {
          const ap = a.profile as ContractProfile;
          lines.push(`  Amended by "${esc(a.title)}": ${changes(ap)}. Where the two differ, the amendment applies.`);
        }
        if (p.missingParts.length) lines.push(`  Not in the document: ${p.missingParts.map((m) => `${m.label} (referred to in ${esc(m.referencedIn)})`).join("; ")}`);
      }
      return lines.join("\n");
    })
    .join("\n");
}
