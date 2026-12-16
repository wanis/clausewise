/**
 * document/ingested -> document profile (M11 step 1). Its own function, next to
 * extract-document, because it also runs for regulations (extraction skips them)
 * and a profile failure must not hold up key terms and obligations.
 */
import { NonRetriableError } from "inngest";
import { tracedStep } from "@/server/privacy/lineage";
import { eq } from "drizzle-orm";
import { adminDb, schema } from "@/server/db";
import { buildProfile, PROFILER_VERSION, saveProfile } from "@/server/profile/build";
import { linkAmendments } from "@/server/profile/links";
import { buildPartyRoles } from "@/server/profile/roles";
import { inngest } from "./client";
import { DocumentIngested } from "./extract";

export const profileDocument = inngest.createFunction(
  {
    id: "profile-document",
    triggers: [{ event: "document/ingested" }],
    retries: 3,
    concurrency: [{ key: "event.data.documentId", limit: 1 }],
  },
  async ({ event, step }) => {
    const parsed = DocumentIngested.safeParse(event.data);
    if (!parsed.success) throw new NonRetriableError(`Bad event: ${parsed.error.message}`);
    const { documentId, orgId } = parsed.data;
    const built = await step.run("build-profile", () =>
      tracedStep("build-profile", orgId, [documentId], async () => {
        const { profile, inputTokens } = await buildProfile(orgId, documentId);
        await saveProfile(orgId, documentId, profile);
        return {
          version: PROFILER_VERSION,
          kind: profile.kind,
          parties: profile.kind === "regulation" ? 0 : profile.parties.length,
          roles: profile.kind === "regulation" ? profile.roles.length : 0,
          missingParts: profile.kind === "regulation" ? 0 : profile.missingParts.length,
          inputTokens,
        };
      }),
    );
    // A new document changes the matter's links: which roles its parties have (M11 step 2), and
    // which agreement an amendment amends (either may have arrived first).
    const links = await step.run("matter-links", async () => {
      const [doc] = await adminDb.select({ matterId: schema.documents.matterId }).from(schema.documents).where(eq(schema.documents.id, documentId));
      if (!doc) return { skipped: "document gone" };
      const docIds = (await adminDb.select({ id: schema.documents.id }).from(schema.documents).where(eq(schema.documents.matterId, doc.matterId))).map((d) => d.id);
      const amendments = await tracedStep("link-amendments", orgId, docIds, () => linkAmendments(orgId, doc.matterId));
      const roles = await tracedStep("build-party-roles", orgId, docIds, () => buildPartyRoles(orgId, doc.matterId));
      return { amendments, roles };
    });
    return { ...built, links };
  },
);
