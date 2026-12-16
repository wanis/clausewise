/**
 * document/uploaded -> parse -> chunk -> embed (batched) -> ready.
 *
 * Design (D11):
 * - One step.run per stage. Inngest memoises finished steps, so a retry after
 *   an embedding 429 resumes at the failed batch, not at parsing.
 * - Steps write to Postgres and return only small summaries. Step outputs are
 *   stored in Inngest's state; a 50-page contract's text does not belong there.
 * - Every step is idempotent on its own: parse and chunk delete-then-insert for
 *   this document; embed only touches chunks whose embedding is still NULL.
 * - Event id `ingest-<documentId>-<sha256>` dedupes double submits (Inngest
 *   drops a second event with the same id within 24 h).
 * - concurrency keyed by org: one tenant uploading 500 contracts can't starve
 *   the others. And one run per document at a time (two chunkers racing on the
 *   same document's pages would collide).
 * - A document can hold one chunk set per chunker ("clause-v1", "fixed-800"), so
 *   retrieval evals can compare chunkers on identical documents. A run only
 *   replaces its own chunker's set.
 * - The job runs as the RLS-bound app role via withOrg(), same as requests.
 */
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { NonRetriableError } from "inngest";
import { z } from "zod";
import { schema, withOrg } from "@/server/db";
import { chunkDocument, embeddingInput, type Chunker } from "@/server/ingest/chunk";
import {
  EMBED_BATCH_SIZE,
  EMBEDDING_MODEL,
  embeddingsConfigured,
  embedTexts,
} from "@/server/ingest/embed";
import { extOf, parse } from "@/server/ingest/parse";
import { readOriginal } from "@/server/ingest/storage";
import { tracedStep } from "@/server/privacy/lineage";
import { inngest } from "./client";

const { documents, documentPages, chunks, auditLog } = schema;

export const DocumentUploaded = z.object({
  documentId: z.uuid(),
  orgId: z.uuid(),
  sha256: z.string().length(64),
  chunker: z.enum(["clause-v1", "fixed-800"]).default("clause-v1"),
});
export type DocumentUploaded = z.infer<typeof DocumentUploaded>;

export const ingestDocument = inngest.createFunction(
  {
    id: "ingest-document",
    triggers: [{ event: "document/uploaded" }],
    retries: 3,
    concurrency: [
      { key: "event.data.orgId", limit: 2 },
      { key: "event.data.documentId", limit: 1 },
    ],
    onFailure: async ({ event, error }) => {
      const data = DocumentUploaded.safeParse(event.data.event.data);
      if (!data.success) return;
      await withOrg(data.data.orgId, (tx) =>
        tx
          .update(documents)
          .set({ status: "failed", error: error.message.slice(0, 1000) })
          .where(eq(documents.id, data.data.documentId)),
      );
    },
  },
  async ({ event, step }) => {
    // Event payloads are input like any other: validate.
    const parsedEvent = DocumentUploaded.safeParse(event.data);
    if (!parsedEvent.success) throw new NonRetriableError(`Bad event: ${parsedEvent.error.message}`);
    const { documentId, orgId, chunker } = parsedEvent.data;
    const db = <T>(fn: Parameters<typeof withOrg<T>>[1]) => withOrg(orgId, fn);

    // 1. Parse ---------------------------------------------------------------
    const parsed = await step.run("parse", async () => {
      const doc = await db(async (tx) => {
        const [d] = await tx.select().from(documents).where(eq(documents.id, documentId));
        if (d) {
          await tx
            .update(documents)
            .set({ status: "parsing", error: null, ingestStartedAt: new Date(), ingestFinishedAt: null })
            .where(eq(documents.id, documentId));
        }
        return d;
      });
      if (!doc?.storagePath || !doc.filename) throw new NonRetriableError("Document or file missing");
      const ext = extOf(doc.filename);
      if (!ext) throw new NonRetriableError(`Unsupported file type: ${doc.filename}`);

      const { fullText, pages } = await parse(await readOriginal(doc.storagePath), ext);
      // A scanned PDF parses "successfully" into nothing. Fail loudly instead of
      // marking an empty document as ready.
      if (fullText.trim().length < 50) {
        throw new NonRetriableError("No text layer found (scanned PDF?). OCR is not set up.");
      }

      await db(async (tx) => {
        await tx.delete(documentPages).where(eq(documentPages.documentId, documentId));
        await tx.insert(documentPages).values(
          pages.map((p) => ({ orgId, documentId, pageNo: p.pageNo, charStart: p.charStart, text: p.text })),
        );
        await tx.update(documents).set({ pageCount: pages.length }).where(eq(documents.id, documentId));
      });
      return { pages: pages.length, chars: fullText.length };
    });

    // 2. Structure + chunk ------------------------------------------------------
    const chunked = await step.run("chunk", async () => {
      return db(async (tx) => {
        await tx.update(documents).set({ status: "chunking" }).where(eq(documents.id, documentId));
        const [doc] = await tx.select().from(documents).where(eq(documents.id, documentId));
        const pages = await tx
          .select()
          .from(documentPages)
          .where(eq(documentPages.documentId, documentId))
          .orderBy(asc(documentPages.pageNo));
        // Rebuild exactly the text that parse produced (same separator, same offsets).
        const fullText = pages.map((p) => p.text).join("\n\n");
        const drafts = chunkDocument(fullText, pages, doc.title, chunker as Chunker);

        await tx.delete(chunks).where(and(eq(chunks.documentId, documentId), eq(chunks.chunker, chunker)));
        if (drafts.length) {
          await tx.insert(chunks).values(
            drafts.map((c) => ({ ...c, orgId, matterId: doc.matterId, documentId })),
          );
        }
        await tx.update(documents).set({ chunkCount: drafts.length }).where(eq(documents.id, documentId));
        return { chunks: drafts.length };
      });
    });

    // 3. Embed, one step per batch ----------------------------------------------
    if (!embeddingsConfigured()) {
      throw new NonRetriableError("OPENAI_API_KEY is not set. Add it to .env, then click Re-run ingest.");
    }
    const toEmbed = await step.run("list-unembedded", async () => {
      return db(async (tx) => {
        await tx.update(documents).set({ status: "embedding" }).where(eq(documents.id, documentId));
        const rows = await tx
          .select({ id: chunks.id })
          .from(chunks)
          .where(and(eq(chunks.documentId, documentId), eq(chunks.chunker, chunker), isNull(chunks.embedding)))
          .orderBy(asc(chunks.ord));
        return rows.map((r) => r.id);
      });
    });

    let embeddingTokens = 0;
    for (let i = 0; i < toEmbed.length; i += EMBED_BATCH_SIZE) {
      const ids = toEmbed.slice(i, i + EMBED_BATCH_SIZE);
      const res = await step.run(`embed-batch-${i / EMBED_BATCH_SIZE}`, () => tracedStep("ingest-embed", orgId, [documentId], async () => {
        const rows = await db((tx) =>
          tx
            .select({ id: chunks.id, contextHeader: chunks.contextHeader, text: chunks.text })
            .from(chunks)
            .where(and(inArray(chunks.id, ids), isNull(chunks.embedding))),
        );
        if (!rows.length) return { embedded: 0, tokens: 0 };
        const { embeddings, tokens } = await embedTexts(
          rows.map((r) => embeddingInput({ contextHeader: r.contextHeader ?? "", text: r.text })),
        );
        await db(async (tx) => {
          for (const [j, row] of rows.entries()) {
            await tx
              .update(chunks)
              .set({ embedding: embeddings[j], embeddingModel: EMBEDDING_MODEL })
              .where(eq(chunks.id, row.id));
          }
        });
        return { embedded: rows.length, tokens };
      }));
      embeddingTokens += res.tokens;
    }

    // 4. Done ---------------------------------------------------------------------
    await step.run("finalize", async () => {
      await db(async (tx) => {
        await tx
          .update(documents)
          .set({ status: "ready", ingestFinishedAt: new Date() })
          .where(eq(documents.id, documentId));
        await tx.insert(auditLog).values({
          orgId,
          actorType: "system",
          actorId: "ingest-document",
          action: "document.ingested",
          subjectType: "document",
          subjectId: documentId,
          model: EMBEDDING_MODEL,
          output: { ...parsed, ...chunked, chunker, embeddingTokens },
        });
      });
    });

    // 5. Hand over to extraction (M4). Only the clause chunk set feeds it; the event
    //    id dedupes so a retried finalize doesn't extract twice.
    if (chunker === "clause-v1") {
      await step.sendEvent("emit-ingested", {
        id: `extract-${documentId}-${event.id ?? Date.now()}`,
        name: "document/ingested",
        data: { documentId, orgId },
      });
    }

    return { ...parsed, ...chunked, embeddingTokens };
  },
);
