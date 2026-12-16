/**
 * F  GDPR erasure, end to end (D12). Uses the injection fixture as the victim:
 *   1. load it fresh (ingest + extraction run in Inngest, now recording lineage)
 *   2. ask a question about it (a trace from this process)
 *   3. open an approval on one of its key terms (agent proposal = LangGraph checkpoint + trace)
 *   4. erase it, as Anna
 *   5. assert nothing is left: every table, checkpoints, the file, Langfuse traces,
 *      and the audit log keeps its entries but none of the content
 *
 * Needs the app (Inngest serve endpoint) and the Langfuse stack running.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { adminDb, schema } from "../src/server/db";
import { cacheKey, putCachedAnswer } from "../src/server/answer/cache";
import { answerOnce } from "../src/server/answer/pipeline";
import { openApproval } from "../src/server/agent/run";
import { eraseDocument } from "../src/server/privacy/erase";
import { findUser } from "../src/server/security/scope";
import { flushTelemetry, stage } from "../src/server/telemetry";
import { SEED } from "../seed/ids";
import { FIXTURE, loadFixture } from "./injection";

type Check = (label: string, ok: boolean, detail?: string) => void;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Langfuse v4: number of observations stored for a trace (0 = gone). */
async function observationsOf(traceId: string): Promise<number> {
  const auth = Buffer.from(`${process.env.LANGFUSE_PUBLIC_KEY}:${process.env.LANGFUSE_SECRET_KEY}`).toString("base64");
  const res = await fetch(`${process.env.LANGFUSE_BASE_URL}/api/public/v2/observations?traceId=${traceId}&limit=1`, {
    headers: { authorization: `Basic ${auth}` },
  });
  if (!res.ok) throw new Error(`Langfuse ${res.status}`);
  const body = (await res.json()) as { data: unknown[] };
  return body.data.length;
}

/** Poll until every trace satisfies `ok` (Langfuse ingests and deletes asynchronously). */
async function waitTraces(ids: string[], ok: (n: number) => boolean, seconds = 90) {
  for (let i = 0; i < seconds / 3; i++) {
    const counts = await Promise.all(ids.map(observationsOf));
    if (counts.every(ok)) return true;
    await wait(3000);
  }
  return false;
}

export async function erasureCheck(check: Check, section: (t: string) => void) {
  section("F  Erasure (GDPR Art. 17, every store)");
  const anna = (await findUser(SEED.users.anna))!;

  // Who may erase: lawyer/admin of the same org with access to the matter. Nothing else.
  const [nimbus] = await adminDb.select().from(schema.documents).where(eq(schema.documents.title, "Nimbus Cloud Services Agreement"));
  const refused = (p: Promise<unknown>) => p.then(() => false, () => true);
  const jonas = (await findUser(SEED.users.jonas))!; // finance, member of the matter
  const tom = (await findUser(SEED.users.tom))!; // admin, other org
  check("finance user can't erase (role)", await refused(eraseDocument(jonas, nimbus.matterId, nimbus.id, "x")));
  check("admin of another org can't erase (RLS: document not found)", await refused(eraseDocument(tom, nimbus.matterId, nimbus.id, "x")));
  check("refused attempts left the document intact", (await adminDb.$count(schema.documents, eq(schema.documents.id, nimbus.id))) === 1);

  // A previous run (or the injection section) may have left the fixture: erase it first.
  const old = await adminDb.select({ id: schema.documents.id }).from(schema.documents).where(eq(schema.documents.title, FIXTURE.title));
  for (const d of old) await eraseDocument(anna, SEED.matters.corpus, d.id, "test reset");

  // 1-3. Put the document's content into every store.
  const { documentId } = await loadFixture();
  const fixtureScope = { kind: "document" as const, documentId };
  const r = await stage("erasure-test-answer", () => answerOnce(anna, "What is the liability cap?", fixtureScope), "agent");
  // What the Ask route does after answering: cache it (M9).
  await putCachedAnswer(anna, await cacheKey(anna, "What is the liability cap?", fixtureScope, "jev"), fixtureScope, {
    retrieval: { status: "done", sources: r.prepared.chunks.map((c, i) => ({ n: i + 1, chunkId: c.id, documentId: c.documentId, documentTitle: c.documentTitle, sectionPath: c.sectionPath, page: c.pageFrom, relevance: c.rerankScore })) },
    answer: r.answer, verdict: r.verdict === "unsupported" ? "verified" : r.verdict, citations: r.citations,
  });
  const [term] = await adminDb.select().from(schema.keyTerms).where(eq(schema.keyTerms.documentId, documentId)).limit(1);
  const approvalId = term ? await openApproval({ orgId: anna.orgId, subjectType: "key_term", subjectId: term.id }) : null;
  await flushTelemetry();

  const [doc] = await adminDb.select().from(schema.documents).where(eq(schema.documents.id, documentId));
  const chunkIds = (await adminDb.select({ id: schema.chunks.id }).from(schema.chunks).where(eq(schema.chunks.documentId, documentId))).map((c) => c.id);
  const traceIds = (await adminDb.select({ t: schema.traceRefs.traceId }).from(schema.traceRefs).where(eq(schema.traceRefs.documentId, documentId))).map((r) => r.t);
  const checkpointsBefore = approvalId
    ? Number((await adminDb.execute(sql`select count(*)::int n from langgraph.checkpoints where thread_id = ${approvalId}`))[0].n)
    : 0;
  check("setup: lineage recorded traces for the document (ingest, extraction, answer, agent)", traceIds.length >= 3, `${traceIds.length} traces`);
  check("setup: agent checkpoint exists", checkpointsBefore > 0, `${checkpointsBefore} checkpoints`);
  const cachedBefore = Number((await adminDb.execute(sql`select count(*)::int n from answer_cache where ${documentId} = any(document_ids)`))[0].n);
  check("setup: cached answer exists", cachedBefore > 0, `${cachedBefore} rows`);
  check("setup: traces arrived in Langfuse", await waitTraces(traceIds, (n) => n > 0));

  // 4. Erase.
  const receipt = await eraseDocument(anna, SEED.matters.corpus, documentId, "erasure test");
  console.log("    receipt", JSON.stringify({ counts: receipt.counts, langfuse: receipt.langfuse }));

  // 5. Nothing left.
  const left = await adminDb.execute(sql`
    select (select count(*) from documents where id = ${documentId})
         + (select count(*) from document_pages where document_id = ${documentId})
         + (select count(*) from chunks where document_id = ${documentId})
         + (select count(*) from obligations where document_id = ${documentId})
         + (select count(*) from key_terms where document_id = ${documentId})
         + (select count(*) from reviews where document_id = ${documentId})
         + (select count(*) from approvals where document_id = ${documentId})
         + (select count(*) from tasks where document_id = ${documentId})
         + (select count(*) from trace_refs where document_id = ${documentId})
         + (select count(*) from answer_cache where ${documentId} = any(document_ids))
         + (select count(*) from clause_edges where document_id = ${documentId})
         + (select count(*) from document_profiles where document_id = ${documentId})
         + (select count(*) from party_roles where contract_id = ${documentId} or regulation_id = ${documentId}) as n`);
  check("no rows left in any table", Number(left[0].n) === 0, `${left[0].n} rows`);
  const cps = approvalId
    ? await adminDb.execute(sql`select (select count(*) from langgraph.checkpoints where thread_id = ${approvalId})
                                     + (select count(*) from langgraph.checkpoint_writes where thread_id = ${approvalId})
                                     + (select count(*) from langgraph.checkpoint_blobs where thread_id = ${approvalId}) as n`)
    : [{ n: 0 }];
  check("agent checkpoints deleted", Number(cps[0].n) === 0, `${cps[0].n} rows`);
  check("original file deleted", !existsSync(path.resolve("storage", doc.storagePath!)));

  // Audit entries survive (who/when/what) but carry no contract text.
  const audit = await adminDb.execute(sql`
    select action, output from audit_log
    where subject_id in ${[documentId, ...(approvalId ? [approvalId] : []), ...(term ? [term.id] : [])]} or (output ? 'chunkIds' and output->'chunkIds' ?| ${`{${chunkIds.join(",")}}`}::text[])
       or output->>'erasureId' = ${receipt.erasureId}`);
  const text = JSON.stringify(audit);
  check("audit entries kept", audit.length >= 3, `${audit.length} entries`);
  check("audit entries contain no contract text", !/Brightline|1[.,]000[.,]000|Ireland/i.test(text));
  const erased = audit.find((a) => a.action === "document.erased");
  check("erasure itself audited, without the title", !!erased && !text.includes(FIXTURE.title));

  check("Langfuse: every trace deletion accepted", receipt.langfuse.failed === 0 && receipt.langfuse.deleted === traceIds.length, JSON.stringify(receipt.langfuse));
  check("Langfuse: traces actually gone (async delete)", await waitTraces(traceIds, (n) => n === 0, 180));
}
