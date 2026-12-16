/**
 * Background jobs registered with Inngest. `system/ping` proves the wiring;
 * `ingest-document` (./ingest.ts) is the M1 pipeline; `extract-document`
 * (./extract.ts) follows it for contracts (M4); `profile-document` (./profile.ts)
 * builds the document profile for every kind (M11).
 */
import { sql } from "drizzle-orm";
import { adminDb } from "@/server/db";
import { inngest } from "./client";
import { extractDocument } from "./extract";
import { ingestDocument } from "./ingest";
import { profileDocument } from "./profile";
import { runReview } from "./review";
import { approvalSla, openApprovalJob } from "./approvals";

export const ping = inngest.createFunction(
  { id: "system-ping", triggers: [{ event: "system/ping" }] },
  async ({ event, step }) => {
    const orgs = await step.run("count-orgs", async () => {
      const [row] = await adminDb.execute<{ n: number }>(sql`select count(*)::int as n from orgs`);
      return row.n;
    });
    return { pong: true, orgs, receivedAt: event.ts };
  },
);

export const functions = [ping, ingestDocument, extractDocument, profileDocument, runReview, openApprovalJob, approvalSla];
