/**
 * Ask: one question about a matter (or one document) -> streamed answer with
 * verified citations. The steps live in src/server/answer/pipeline.ts (shared
 * with the answer eval); this route authorises, streams and audits.
 *
 *   1. authorise      user may access the matter (and the document)
 *   2. rewrite        follow-up -> standalone question (only if there is history)
 *   3. retrieve       hybrid search + re-rank (Jev if configured, else Cohere)
 *   4. gate           Jev relevance < 0.3 -> "not found" without calling the LLM
 *   5. generate       stream the answer, markers [n] point at source n
 *   6. verify         one verbatim quote per marker, checked in code -> verdict
 *   7. audit          everything into audit_log
 *
 * The whole request is one Langfuse trace ("ask") with a span per stage.
 */
import { propagateAttributes } from "@langfuse/tracing";
import { createUIMessageStream, createUIMessageStreamResponse, toUIMessageStream } from "ai";
import { z } from "zod";
import { needsReview, type Verdict } from "@/server/answer/policy";
import { NOT_FOUND } from "@/server/answer/prompt";
import { cacheKey, getCachedAnswer, putCachedAnswer } from "@/server/answer/cache";
import { absenceAnswer, auditAnswer, auditCachedAnswer, checkCitations, defaultReranker, generateAnswer, retrieveForAnswer, rewriteQuestion } from "@/server/answer/pipeline";
import { noteTrace } from "@/server/privacy/lineage";
import type { AskSource, AskUIMessage } from "@/server/answer/types";
import type { VerifiedCitation } from "@/server/answer/verify-citations";
import { getMatterFor } from "@/server/security/scope";
import { getCurrentUser } from "@/server/session";
import { stage } from "@/server/telemetry";

export const maxDuration = 60;

const Body = z.object({
  messages: z.array(z.any()).min(1),
  matterId: z.uuid(),
  documentId: z.uuid().nullish(),
});

const textOf = (m: AskUIMessage) =>
  m.parts.map((p) => (p.type === "text" ? p.text : "")).join("").trim();

export async function POST(req: Request) {
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: "Bad request" }, { status: 400 });
  const { matterId, documentId } = body.data;
  const messages = body.data.messages as AskUIMessage[];

  // 1. Authorise. Same answer for "doesn't exist" and "walled off".
  const user = await getCurrentUser();
  const matter = await getMatterFor(user, matterId);
  if (!matter || (documentId && !matter.documents.some((d) => d.id === documentId))) {
    return Response.json({ error: "Not found" }, { status: 404 });
  }
  const turns = messages.map((m) => ({ role: m.role, text: textOf(m) })).filter((t) => t.text);
  if (!turns.some((t) => t.role === "user")) return Response.json({ error: "Empty question" }, { status: 400 });

  const started = performance.now();
  const stream = createUIMessageStream<AskUIMessage>({
    originalMessages: messages,
    onError: (e) => (e instanceof Error ? e.message : "Something went wrong"),
    execute: ({ writer }) =>
      propagateAttributes({ traceName: "ask", userId: user.id, metadata: { matterId, documentId: documentId ?? "" } }, () =>
        stage("ask", async (span) => {
          writer.write({ type: "start" });
          writer.write({ type: "data-retrieval", id: "retrieval", data: { status: "searching" } });

          // 2. Rewrite (a follow-up becomes a standalone question; that's what the cache is keyed on).
          const { question, rewritten } = await rewriteQuestion(turns);
          const scope = documentId ? { kind: "document" as const, documentId } : { kind: "matter" as const, matterId };

          // Cache (M9): same question, same scope, same document versions, same pipeline -> replay.
          const reranker = defaultReranker();
          const key = await cacheKey(user, question, scope, reranker);
          const hit = await getCachedAnswer(user, key);
          if (hit) {
            const sourceDocs = (hit.retrieval.sources ?? []).map((s) => s.documentId);
            await noteTrace(user.orgId, sourceDocs); // this trace carries the answer text too
            writer.write({ type: "data-retrieval", id: "retrieval", data: { ...hit.retrieval, question, rewritten, cached: true } });
            writer.write({ type: "text-start", id: "answer" });
            writer.write({ type: "text-delta", id: "answer", delta: hit.answer });
            writer.write({ type: "text-end", id: "answer" });
            writer.write({ type: "data-citations", id: "citations", data: { status: "done", verdict: hit.verdict, items: hit.citations } });
            const totalMs = Math.round(performance.now() - started);
            await auditCachedAnswer({ user, subject: documentId ? { type: "document", id: documentId } : { type: "matter", id: matterId }, question, key, hit, totalMs });
            span.update({ input: { question, rewritten }, output: { verdict: hit.verdict, cached: true }, metadata: { totalMs } });
            writer.write({ type: "finish" });
            return;
          }

          // 3 + 4. Retrieve, gate.
          const prepared = await retrieveForAnswer(user, question, scope, reranker);
          const { chunks, retrieval, topRelevance, analysis } = prepared;
          const sources: AskSource[] = chunks.map((c, i) => ({
            n: i + 1, chunkId: c.id, documentId: c.documentId, documentTitle: c.documentTitle, sectionPath: c.sectionPath, page: c.pageFrom, relevance: c.rerankScore,
            ...(c.documentId ? {} : { note: c.text }),
          }));
          writer.write({
            type: "data-retrieval",
            id: "retrieval",
            data: {
              status: "done", question, rewritten, reranker: retrieval.reranked, topRelevance, needsReview: needsReview(topRelevance), sources, timings: retrieval.timings,
              analysis: { type: analysis.type, subject: analysis.subject?.name ?? null, subjectAs: analysis.subject?.definedAs ?? [], searchedFor: analysis.retrievalQuery !== question ? analysis.retrievalQuery : null },
            },
          });

          let answer = NOT_FOUND;
          let verdict: Verdict = "not_found";
          let citations: VerifiedCitation[] = [];
          let usage: Record<string, number | undefined> = {};
          let dropped: number[] = [];

          if (prepared.absence) {
            // M11: every clause was checked and none addresses the question: say so, literally.
            answer = await absenceAnswer(question, prepared.absence);
            verdict = "verified_absent";
            writer.write({ type: "text-start", id: "answer" });
            writer.write({ type: "text-delta", id: "answer", delta: answer });
            writer.write({ type: "text-end", id: "answer" });
          } else if (prepared.abstain) {
            // Nothing relevant enough: don't let the model improvise.
            writer.write({ type: "text-start", id: "answer" });
            writer.write({ type: "text-delta", id: "answer", delta: NOT_FOUND });
            writer.write({ type: "text-end", id: "answer" });
          } else {
            // 5. Generate, streamed to the client as it is written.
            const result = generateAnswer(question, chunks, prepared.context);
            writer.merge(toUIMessageStream({ stream: result.stream, sendStart: false, sendFinish: false }));
            answer = (await result.text).trim();
            const u = await result.usage;
            usage = { answerInputTokens: u.inputTokens, answerOutputTokens: u.outputTokens };

            // 6. Verify citations.
            writer.write({ type: "data-citations", id: "citations", data: { status: "checking" } });
            const checked = await checkCitations(answer, chunks);
            answer = checked.answer; // the guard may have removed markers; this is what gets cached and audited
            dropped = checked.dropped;
            verdict = checked.verdict;
            citations = checked.citations;
            usage.quoteInputTokens = checked.quoteInputTokens;
          }
          // The text was streamed before the guard ran: send the final text along, so the UI shows what was verified.
          writer.write({ type: "data-citations", id: "citations", data: {
            status: "done", verdict, items: citations, ...(dropped.length ? { answer, dropped } : {}),
            ...(prepared.absence ? { absence: prepared.absence.documents.map(({ title, checked, maxRelevance }) => ({ title, checked, maxRelevance })) } : {}),
          } });

          // 7. Cache (only answers worth repeating, see cache.ts) and audit.
          await putCachedAnswer(user, key, scope, {
            retrieval: { status: "done", question, reranker: retrieval.reranked, topRelevance, needsReview: needsReview(topRelevance), sources, timings: retrieval.timings },
            answer, verdict, citations,
          });
          const totalMs = Math.round(performance.now() - started);
          await auditAnswer({
            user, subject: documentId ? { type: "document", id: documentId } : { type: "matter", id: matterId },
            question, rewritten, prepared, answer, verdict, citations, totalMs, usage,
          });
          span.update({ input: { question, rewritten }, output: { verdict, answer: answer.slice(0, 500) }, metadata: { totalMs, ...usage } });
          writer.write({ type: "finish" });
        }, "agent"),
      ),
  });

  return createUIMessageStreamResponse({ stream });
}
