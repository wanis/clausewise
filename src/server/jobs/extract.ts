/**
 * document/ingested -> key terms + obligations, verified, stored.
 *
 *   key-terms        one LLM call over the relevant clauses, then quote + Jev + rule checks
 *   reset            delete this document's obligations (a re-run replaces them)
 *   obligations-N    batches of clauses: per-clause LLM calls in parallel, then checks;
 *                    each batch deletes its own clauses' rows first, so a retried
 *                    batch never duplicates
 *   dedupe           the same duty stated twice (body + schedule) -> keep one row
 *   finalize         audit log with counts and tokens
 *
 * Runs as a "system" actor of the document's org: RLS applies, matter ACL doesn't
 * (a job is not a user).
 */
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { NonRetriableError } from "inngest";
import { z } from "zod";
import { schema, withOrg } from "@/server/db";
import {
  checkKeyTerms,
  checkObligations,
  extractKeyTerms,
  extractObligations,
  mayContainObligations,
  type SourceChunk,
} from "@/server/extract/extract";
import { EXTRACT_MODEL } from "@/server/extract/prompts";
import { EXTRACTOR_VERSION } from "@/server/extract/schemas";
import { buildGraph } from "@/server/graph/build";
import { tracedStep } from "@/server/privacy/lineage";
import { inngest } from "./client";

const { documents, chunks, keyTerms, obligations, auditLog } = schema;
const BATCH = 12;

export const DocumentIngested = z.object({ documentId: z.uuid(), orgId: z.uuid() });

export const extractDocument = inngest.createFunction(
  {
    id: "extract-document",
    triggers: [{ event: "document/ingested" }],
    retries: 3,
    concurrency: [
      { key: "event.data.orgId", limit: 2 },
      { key: "event.data.documentId", limit: 1 },
    ],
  },
  async ({ event, step }) => {
    const parsed = DocumentIngested.safeParse(event.data);
    if (!parsed.success) throw new NonRetriableError(`Bad event: ${parsed.error.message}`);
    const { documentId, orgId } = parsed.data;
    const db = <T>(fn: Parameters<typeof withOrg<T>>[1]) => withOrg(orgId, fn);

    const loaded = await step.run("load", () =>
      db(async (tx) => {
        const [doc] = await tx.select({ kind: documents.kind }).from(documents).where(eq(documents.id, documentId));
        if (!doc) return null;
        const rows = await tx
          .select({ id: chunks.id, ord: chunks.ord, text: chunks.text })
          .from(chunks)
          .where(and(eq(chunks.documentId, documentId), eq(chunks.chunker, "clause-v1")))
          .orderBy(asc(chunks.ord));
        return {
          kind: doc.kind,
          firstChunkId: rows[0]?.id ?? null,
          // Cheap prefilter: only clauses with obligation language go to the LLM.
          candidates: rows.filter((r) => mayContainObligations(r.text)).map((r) => r.id),
          total: rows.length,
        };
      }),
    );
    if (!loaded) throw new NonRetriableError("Document not found");
    if (loaded.kind === "regulation") return { skipped: "regulation" };

    const loadChunks = (ids: string[]) =>
      db((tx) =>
        tx
          .select({ id: chunks.id, ord: chunks.ord, text: chunks.text, contextHeader: chunks.contextHeader, charStart: chunks.charStart })
          .from(chunks)
          .where(inArray(chunks.id, ids))
          .orderBy(asc(chunks.ord)),
      ) as Promise<SourceChunk[]>;

    // 1. Key terms ---------------------------------------------------------------
    const terms = await step.run("key-terms", () => tracedStep("extract-key-terms", orgId, [documentId], async () => {
      const [first] = loaded.firstChunkId ? await loadChunks([loaded.firstChunkId]) : [];
      const { out, sources, inputTokens } = await extractKeyTerms(orgId, documentId, first ?? null);
      const checked = (await checkKeyTerms(out, sources)).filter((t) => t.evidence);
      await db(async (tx) => {
        await tx.delete(keyTerms).where(eq(keyTerms.documentId, documentId));
        if (checked.length) {
          await tx.insert(keyTerms).values(
            checked.map((t) => ({ orgId, documentId, term: t.term, value: t.value, normalized: t.normalized, ...t.evidence! })),
          );
        }
      });
      return { stated: checked.length, verified: checked.filter((t) => t.evidence!.status === "verified").length, inputTokens };
    }));

    // Key terms that failed their checks feed deadlines: a person must verify them (M6 inbox).
    const proposedTerms = await step.run("select-terms-for-approval", () =>
      db((tx) => tx.select({ id: keyTerms.id }).from(keyTerms).where(and(eq(keyTerms.documentId, documentId), eq(keyTerms.status, "proposed")))),
    );
    if (proposedTerms.length) {
      await step.sendEvent(
        "request-term-approvals",
        proposedTerms.map((k) => ({ name: "approval/requested", data: { orgId, subjectType: "key_term", subjectId: k.id } })),
      );
    }

    // 2. Obligations, in batches of clauses -----------------------------------------
    await step.run("reset-obligations", () => db((tx) => tx.delete(obligations).where(eq(obligations.documentId, documentId))));

    let found = 0;
    let verified = 0;
    let obligationTokens = 0;
    for (let i = 0; i < loaded.candidates.length; i += BATCH) {
      const ids = loaded.candidates.slice(i, i + BATCH);
      const r = await step.run(`obligations-${i / BATCH}`, () => tracedStep("extract-obligations", orgId, [documentId], async () => {
        const batch = await loadChunks(ids);
        const perChunk = await Promise.all(batch.map(async (chunk) => ({ chunk, ...(await extractObligations(chunk)) })));
        const items = perChunk.flatMap(({ chunk, items }) => items.map((item) => ({ chunk, item })));
        const checked = await checkObligations(items);
        await db(async (tx) => {
          await tx.delete(obligations).where(inArray(obligations.chunkId, ids));
          if (checked.length) {
            await tx.insert(obligations).values(
              checked.map(({ item, evidence }) => ({
                orgId,
                documentId,
                party: item.party,
                obligation: item.obligation,
                kind: item.kind,
                trigger: item.trigger,
                dueDate: item.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(item.dueDate) ? item.dueDate : null,
                amount: item.amount != null ? String(item.amount) : null,
                currency: item.currency,
                confidence: item.confidence,
                ...evidence,
                evidenceQuote: item.evidenceQuote,
              })),
            );
          }
        });
        return {
          found: checked.length,
          verified: checked.filter((c) => c.evidence.status === "verified").length,
          inputTokens: perChunk.reduce((n, p) => n + p.inputTokens, 0),
        };
      }));
      found += r.found;
      verified += r.verified;
      obligationTokens += r.inputTokens;
    }

    // 3. Dedupe: the same duty in the body and again in a schedule ------------------
    const removed = await step.run("dedupe", () =>
      db(async (tx) => {
        const res = await tx.execute(sql`
          DELETE FROM obligations o USING obligations keep
          WHERE o.document_id = ${documentId} AND keep.document_id = ${documentId}
            AND lower(o.party) = lower(keep.party)
            AND regexp_replace(lower(o.evidence_quote), '\\s+', ' ', 'g') = regexp_replace(lower(keep.evidence_quote), '\\s+', ' ', 'g')
            AND (o.created_at, o.id) > (keep.created_at, keep.id)
          RETURNING o.id`);
        return res.length;
      }),
    );

    // 3b. Clause graph (M10): cross-references, exceptions, definitions. Rules + one Jev request.
    const graph = await step.run("clause-graph", () => tracedStep("build-graph", orgId, [documentId], () => buildGraph(orgId, documentId)));

    // 4. Audit (counts from the database, after dedupe) -----------------------------------
    void found;
    void verified;
    const summary = await step.run("finalize", () =>
      db(async (tx) => {
        const [c] = await tx
          .select({
            total: sql<number>`count(*)::int`,
            verified: sql<number>`count(*) filter (where ${obligations.status} = 'verified')::int`,
          })
          .from(obligations)
          .where(eq(obligations.documentId, documentId));
        const summary = {
          keyTermsStated: terms.stated,
          keyTermsVerified: terms.verified,
          clauses: loaded.total,
          graph,
          clausesScanned: loaded.candidates.length,
          obligations: c.total,
          obligationsVerified: c.verified,
          duplicatesRemoved: removed,
          inputTokens: terms.inputTokens + obligationTokens,
        };
        await tx.insert(auditLog).values({
          orgId,
          actorType: "ai",
          actorId: "extract-document",
          action: "document.extracted",
          subjectType: "document",
          subjectId: documentId,
          model: EXTRACT_MODEL,
          promptVersion: EXTRACTOR_VERSION,
          output: summary,
        });
        return summary;
      }),
    );
    return summary;
  },
);
