/**
 * Queue approvals for items that existed before M6: high-severity open findings
 * and unverified key terms, skipping anything that already had an approval.
 *   pnpm approvals:backfill [--sla 1m]     (--sla applies to the first item only: SLA demo)
 */
import "dotenv/config";
import { sql } from "drizzle-orm";
import { adminDb } from "../src/server/db";
import { inngest } from "../src/server/jobs/client";

async function main() {
  const slaArg = process.argv.indexOf("--sla");
  const sla = slaArg > -1 ? process.argv[slaArg + 1] : undefined;
  const rows = await adminDb.execute(sql`
    select f.org_id, 'finding' as type, f.id from findings f
    where f.severity = 'high' and f.outcome in ('missing','deviates','needs_judgement')
      and not exists (select 1 from approvals a where a.subject_id = f.id)
    union all
    select k.org_id, 'key_term', k.id from key_terms k
    where k.status = 'proposed' and not exists (select 1 from approvals a where a.subject_id = k.id)`);
  await inngest.send(
    rows.map((r, i) => ({
      name: "approval/requested",
      data: { orgId: r.org_id, subjectType: r.type, subjectId: r.id, ...(i === 0 && sla ? { sla } : {}) },
    })),
  );
  console.log(`Queued ${rows.length} approval request(s)${sla ? `; the first with SLA ${sla}` : ""}.`);
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
