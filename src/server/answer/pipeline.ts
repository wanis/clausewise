/**
 * The answer pipeline as separate steps, shared by the streaming chat route and
 * the answer eval (which must test exactly what users get):
 *
 *   rewriteQuestion -> retrieveForAnswer -> gate -> generateAnswer -> checkCitations -> auditAnswer
 *
 * answerOnce() runs all of them without streaming (evals, scripts).
 * Every step is a Langfuse stage; model calls inside are traced by the AI SDK integration.
 */
import { createHash } from "node:crypto";
import { openai } from "@ai-sdk/openai";
import { generateText, Output, streamText } from "ai";
import { z } from "zod";
import { schema, withOrg } from "@/server/db";
import { rerankerConfigured, type Reranker } from "@/server/retrieval/rerank";
import { retrieve, type RetrievedChunk, type Retrieval } from "@/server/retrieval/retrieve";
import type { Scope } from "@/server/retrieval/search.sql";
import type { CurrentUser } from "@/server/security/scope";
import { expandWithGraph, GRAPH_EXPANSION } from "@/server/graph/expand";
import { noteTrace } from "@/server/privacy/lineage";
import { stage } from "@/server/telemetry";
import { RELEVANCE_CONFIDENT_FROM, shouldAbstainBeforeGenerating, verdictFor, type Verdict } from "./policy";
import {
  answerInstructions,
  answerPrompt,
  MODELS,
  NOT_FOUND,
  PROMPT_VERSION,
  QUOTE_INSTRUCTIONS,
  quotePrompt,
  REWRITE_INSTRUCTIONS,
} from "./prompt";
import { absenceText, sweepForAbsence, topicOf, type Absence } from "./absence";
import { analyseQuestion, type Analysis } from "./analyse";
import { calculationSource, needsCalculation } from "./calculate";
import { matterContext } from "./context";
import { compareRequirements } from "./requirements";
import { roleSources } from "./role-sources";
import { pruneGraphMarkers } from "./citation-guard";
import { selectQuotes } from "./select-quotes";
import { markersIn, verifyCitations, type VerifiedCitation } from "./verify-citations";

const Quotes = z.object({ quotes: z.array(z.object({ n: z.number().int(), quote: z.string() })) });

/**
 * Drop retrieved chunks whose Jev relevance is below this before generating (unset = keep all 8).
 * Off by default: at 0.3 it cut answer input tokens 60% with quality within noise, but a
 * question costs ~$0.003 already and completeness is the weak spot (multi-part 3/3 -> 2/3).
 */
export const CONTEXT_MIN_RELEVANCE = process.env.CONTEXT_MIN_RELEVANCE ? Number(process.env.CONTEXT_MIN_RELEVANCE) : null;
const CONTEXT_MIN_KEEP = 2;

/**
 * How citations get their quotes: "jev" (Jev selects a source sentence, default since M9)
 * or "llm" (a second gpt call copies them). A/B on the answer eval: p50 3.8 s -> 2.1 s,
 * p95 5.9 s -> 2.6 s, citation precision and evidence hit unchanged.
 */
export const CITATION_MODE = process.env.CITATION_MODE === "llm" ? "llm" : "jev";

/**
 * M11 layers (question analysis + rewrite, absence sweep, matter context header). On by default;
 * MATTER_CONTEXT=0 runs the pipeline as it was before M11 (graph expansion stays as configured),
 * for the A/B on the context eval set.
 */
export const MATTER_CONTEXT = process.env.MATTER_CONTEXT !== "0";
/** Calculation trigger: below this on the question alone, no second check (governing law: 0.04). */
const CALC_PREFILTER_P = 0.15;
/**
 * Requirement-by-requirement comparison for compliance questions (requirements.ts). OFF by default:
 * on the 8-question comparison set it scored 3/8 and 3/8; without it 5/8, 4/8, then 2/8, 2/8 (the same
 * answers graded by two judges agreed, so that swing is answer variance). Inconclusive, not "worse":
 * better on "no" cases (TLPT participation 2/2 vs 0/4), stricter than the references on "largely yes".
 * Needs a bigger, lawyer-labelled set before it is switched on. COMPARISON=1 switches it on.
 */
export const COMPARISON = process.env.COMPARISON === "1";
const CALC_MIN_P = 0.5;

export const defaultReranker = (): Reranker | null =>
  rerankerConfigured("jev") ? "jev" : rerankerConfigured("cohere") ? "cohere" : null;

export async function rewriteQuestion(turns: { role: string; text: string }[]): Promise<{ question: string; rewritten: boolean }> {
  const latest = [...turns].reverse().find((t) => t.role === "user")?.text ?? "";
  if (turns.filter((t) => t.role === "user").length < 2) return { question: latest, rewritten: false };
  const r = await generateText({
    model: openai(MODELS.rewrite),
    instructions: REWRITE_INSTRUCTIONS,
    prompt: turns.map((t) => `${t.role}: ${t.text}`).join("\n"),
    telemetry: { functionId: "rewrite-question" },
  });
  const q = r.text.trim();
  return q ? { question: q, rewritten: q !== latest } : { question: latest, rewritten: false };
}

const NO_ANALYSIS = (question: string): Analysis => ({ type: null, typeP: null, subject: null, subjectMethod: null, subjectP: null, mentioned: [], documentRefs: [], retrievalQuery: question });

export type Prepared = {
  analysis: Analysis;
  retrieval: Retrieval;
  chunks: RetrievedChunk[];
  topRelevance: number | null;
  abstain: boolean;
  absence: Absence | null; // M11: set when the sweep checked every clause and none addresses the question
  context: string | null; // M11: matter context header for the prompt
};

export async function retrieveForAnswer(user: CurrentUser, question: string, scope: Scope, reranker = defaultReranker()): Promise<Prepared> {
  // M11: who is the question about, and what kind is it? Search with the defined terms the clauses use.
  const analysis = !MATTER_CONTEXT ? NO_ANALYSIS(question) : await stage("question-analysis", async (span) => {
    const a = await analyseQuestion(user, question, scope);
    span.update({ input: { question }, output: { type: a.type, typeP: a.typeP, subject: a.subject?.name ?? null, subjectMethod: a.subjectMethod, retrievalQuery: a.retrievalQuery } });
    return a;
  }, "chain");
  const retrieval = await retrieve(user, analysis.retrievalQuery, { scope, mode: "hybrid", k: 8, rerank: reranker });
  // M9 lever: send the model only what the re-ranker judged relevant (always the top 2).
  // Measured: Jev scores 71% of the 8 retrieved chunks below 0.3.
  const relevant = retrieval.reranked === "jev" && CONTEXT_MIN_RELEVANCE != null
    ? retrieval.results.filter((c, i) => i < CONTEXT_MIN_KEEP || (c.rerankScore ?? 0) >= CONTEXT_MIN_RELEVANCE)
    : retrieval.results;
  // M10: add the clauses that change the meaning of the top ones (exceptions, definitions, references).
  let chunks = GRAPH_EXPANSION ? await stage("graph-expand", async (span) => {
    const out = await expandWithGraph(user, relevant, scope);
    span.update({ output: { added: out.slice(relevant.length).map((c) => c.relation) } });
    return out;
  }, "retriever") : relevant;
  // M11 step 2: for "does rule X apply to party P" questions, add P's role under the regulation
  // (the role's definition and the contract preamble it was judged from).
  const roles = MATTER_CONTEXT ? await stage("role-sources", async (span) => {
    const r = await roleSources(user, analysis, question, scope, chunks);
    span.update({ output: { added: r.map((c) => c.relation) } });
    return r;
  }, "retriever") : [];
  chunks = [...chunks, ...roles];
  // "Does the contract meet the regulation?": one requirement, its clause, one judgment each (requirements.ts).
  const compared = MATTER_CONTEXT && COMPARISON && analysis.asksCompliance ? await stage("requirements", async (span) => {
    const r = await compareRequirements(user, question, analysis, scope);
    span.update({ output: "skipped" in r ? r : { requirements: r.results.map((x) => `${x.ref}: ${x.outcome}${x.p != null ? ` ${x.p}` : ""}`) } });
    return "skipped" in r ? [] : r.chunks;
  }, "tool") : [];
  const have = new Set(chunks.map((c) => c.id));
  chunks = [...chunks, ...compared.filter((c) => !have.has(c.id))];
  // Calculation step: the model plans, code checks every input against its source and computes;
  // the result becomes a source the answer can cite (calculate.ts).
  // Trigger: the question type says so, or (when the question alone isn't clearly "no") Jev, looking at
  // the sources, says the answer isn't stated as it is.
  if (MATTER_CONTEXT && chunks.length && (analysis.needsCalculation || (analysis.calculationP ?? 0) >= CALC_PREFILTER_P)) {
    const calc = await stage("calculation", async (span) => {
      const p = analysis.needsCalculation ? 1 : await needsCalculation(question, chunks);
      if (p < CALC_MIN_P) { span.update({ output: { skipped: "stated in the sources", p } }); return { skipped: "stated" }; }
      const r = await calculationSource(question, chunks);
      span.update({ output: "chunk" in r ? { text: r.chunk.text, p } : { ...r, p } });
      return r;
    }, "tool");
    if ("chunk" in calc) chunks = [...chunks, calc.chunk];
  }
  // Lineage: this trace now carries these documents' text (for erasure).
  await noteTrace(user.orgId, chunks.map((c) => c.documentId));
  let topRelevance = retrieval.reranked === "jev" ? (chunks[0]?.rerankScore ?? 0) : null;
  let abstain = await stage("abstention-gate", async (span) => {
    // Role sources are evidence search can't score against the question: with them, the model decides (needs review).
    const a = chunks.length === 0 || (shouldAbstainBeforeGenerating(topRelevance) && !roles.length && !compared.length);
    span.update({ input: { topRelevance, chunks: chunks.length, roleSources: roles.length, comparison: compared.length }, output: { abstain: a } });
    return a;
  }, "guardrail");

  // M11: before saying "not found", check every clause of the contract(s) the question is about.
  let absence: Absence | null = null;
  if (MATTER_CONTEXT && abstain && retrieval.reranked === "jev") {
    const sweep = await stage("absence-sweep", async (span) => {
      const r = await sweepForAbsence(user, analysis.retrievalQuery, analysis, scope);
      span.update({ output: r.kind === "found" ? { kind: r.kind, found: r.chunks.map((c) => c.sectionPath) } : r.kind === "absent" ? { kind: r.kind, documents: r.absence.documents } : r });
      return r;
    }, "retriever");
    if (sweep.kind === "found") {
      chunks = sweep.chunks; // they deal with the subject; whether they answer it is the model's call
      topRelevance = Math.min(chunks[0].rerankScore ?? 0, RELEVANCE_CONFIDENT_FROM - 0.01); // a topic score, not an answer score: always needs review
      abstain = false;
    } else if (sweep.kind === "absent") absence = sweep.absence;
  }
  const context = abstain || !MATTER_CONTEXT ? null : await matterContext(user, [...chunks.map((c) => c.documentId).filter(Boolean), ...(analysis.subject?.documentIds ?? [])]); // a calculation source has no document
  return { analysis, retrieval, chunks, topRelevance, abstain, absence, context };
}

/** Streamed generation; the caller decides whether to stream it to a client or just await .text. */
export function generateAnswer(question: string, chunks: RetrievedChunk[], context: string | null = null) {
  return streamText({
    model: openai(MODELS.answer),
    instructions: answerInstructions({ graph: chunks.some((c) => c.relation), roles: chunks.some((c) => c.relation?.startsWith("role:")), calc: chunks.some((c) => c.relation?.startsWith("calculation:")), compare: chunks.some((c) => c.relation?.startsWith("comparison:")) }),
    prompt: answerPrompt(question, chunks, context),
    telemetry: { functionId: "generate-answer" },
  });
}

/**
 * Verify the answer's citations. Returns the answer as it should be shown and stored:
 * the citation guard (M11) may remove unverified markers of graph-added sources
 * from sentences that another verified marker already supports.
 */
export async function checkCitations(
  answer: string,
  chunks: RetrievedChunk[],
): Promise<{ answer: string; dropped: number[]; verdict: Verdict; citations: VerifiedCitation[]; quoteInputTokens: number }> {
  return stage("verify-citations", async (span) => {
    const modelSaidNotFound = answer.startsWith(NOT_FOUND);
    const markers = modelSaidNotFound ? [] : markersIn(answer);
    const valid = markers.filter((n) => n >= 1 && n <= chunks.length);
    let claimed: { n: number; quote: string }[] = [];
    let quoteInputTokens = 0;
    if (valid.length && CITATION_MODE === "jev" && rerankerConfigured("jev")) {
      claimed = await selectQuotes(answer, chunks, valid); // M9: Jev selects, code copies (~0.2 s)
    } else if (valid.length) {
      const q = await generateText({
        model: openai(MODELS.quotes),
        instructions: QUOTE_INSTRUCTIONS,
        prompt: quotePrompt(answer, chunks, valid),
        output: Output.object({ schema: Quotes }),
        telemetry: { functionId: "extract-quotes" },
      });
      claimed = q.output.quotes.filter((x) => valid.includes(x.n));
      quoteInputTokens = q.usage.inputTokens ?? 0;
    }
    // A marker without any quote (or pointing at a source that doesn't exist) stays unverified.
    for (const n of markers) if (!claimed.some((c) => c.n === n)) claimed.push({ n, quote: "" });
    const all = verifyCitations(claimed, chunks);
    const verifiedMarkers = new Set(all.filter((c) => c.verified).map((c) => c.n));
    const guarded = pruneGraphMarkers(answer, (n) => !!chunks[n - 1]?.relation, verifiedMarkers);
    // A dropped marker may still be used in another sentence; only markers left in the text count.
    const kept = new Set(markersIn(guarded.answer));
    const citations = all.filter((c) => kept.has(c.n));
    const verdict = verdictFor({ modelSaidNotFound, markers: kept.size, verified: [...kept].filter((n) => verifiedMarkers.has(n)).length });
    span.update({
      input: { markers },
      output: { verdict, dropped: guarded.dropped, citations: citations.map((c) => ({ n: c.n, verified: c.verified, method: c.method, similarity: c.similarity })) },
    });
    return { answer: guarded.answer, dropped: guarded.dropped, verdict, citations, quoteInputTokens };
  }, "guardrail");
}

export async function auditAnswer(p: {
  user: CurrentUser;
  subject: { type: "document" | "matter"; id: string };
  question: string;
  rewritten: boolean;
  prepared: Prepared;
  answer: string;
  verdict: Verdict;
  citations: VerifiedCitation[];
  totalMs: number;
  usage: Record<string, number | undefined>;
}) {
  const { user, prepared } = p;
  await withOrg(user.orgId, (tx) =>
    tx.insert(schema.auditLog).values({
      orgId: user.orgId,
      actorType: "ai",
      actorId: user.id,
      action: "answer.generated",
      subjectType: p.subject.type,
      subjectId: p.subject.id,
      model: MODELS.answer,
      promptVersion: PROMPT_VERSION,
      inputHash: createHash("sha256").update(p.question + prepared.chunks.map((c) => c.id).join(",")).digest("hex"),
      output: {
        question: p.question,
        rewritten: p.rewritten,
        reranker: prepared.retrieval.reranked,
        topRelevance: prepared.topRelevance,
        chunkIds: [...prepared.chunks.map((c) => c.id), ...(prepared.absence?.chunkIds ?? [])],
        absence: prepared.absence ? prepared.absence.documents.map(({ title, checked, maxRelevance, parts }) => ({ title, checked, maxRelevance, parts })) : undefined,
        answer: p.answer,
        verdict: p.verdict,
        citations: p.citations.map(({ n, chunkId, verified, method, similarity, quote }) => ({ n, chunkId, verified, method, similarity, quote })),
        timings: { ...prepared.retrieval.timings, totalMs: p.totalMs },
        usage: p.usage,
      },
    }),
  );
}

/** A cached answer was shown: still audited (who saw what, when), with chunk ids so erasure can scrub it. */
export async function auditCachedAnswer(p: {
  user: CurrentUser;
  subject: { type: "document" | "matter"; id: string };
  question: string;
  key: string;
  hit: { answer: string; verdict: Verdict; citations: VerifiedCitation[]; retrieval: { sources?: { chunkId: string }[] } };
  totalMs: number;
}) {
  await withOrg(p.user.orgId, (tx) =>
    tx.insert(schema.auditLog).values({
      orgId: p.user.orgId,
      actorType: "ai",
      actorId: p.user.id,
      action: "answer.served_from_cache",
      subjectType: p.subject.type,
      subjectId: p.subject.id,
      model: MODELS.answer,
      promptVersion: PROMPT_VERSION,
      inputHash: p.key,
      output: {
        question: p.question,
        chunkIds: (p.hit.retrieval.sources ?? []).map((s) => s.chunkId),
        answer: p.hit.answer,
        verdict: p.hit.verdict,
        citations: p.hit.citations.map(({ n, chunkId, verified, quote }) => ({ n, chunkId, verified, quote })),
        timings: { totalMs: p.totalMs },
      },
    }),
  );
}

/** M11: the absence answer. Code writes it; the model only selects the topic phrase from the question. */
export async function absenceAnswer(question: string, absence: Absence): Promise<string> {
  absence.topic = await stage("absence-topic", () => topicOf(question), "chain");
  return absenceText(absence);
}

/** Whole pipeline, not streamed. Used by the answer eval (which does not write to the audit log). */
export async function answerOnce(user: CurrentUser, question: string, scope: Scope) {
  // One trace per answer, so every step (and the lineage note) shares one trace id.
  return stage("answer", () => answerOnceInner(user, question, scope), "agent");
}

async function answerOnceInner(user: CurrentUser, question: string, scope: Scope) {
  const started = performance.now();
  const prepared = await retrieveForAnswer(user, question, scope);
  if (prepared.absence) {
    const answer = await absenceAnswer(question, prepared.absence);
    return { prepared, answer, verdict: "verified_absent" as Verdict, citations: [] as VerifiedCitation[], usage: {}, totalMs: Math.round(performance.now() - started) };
  }
  if (prepared.abstain) {
    return { prepared, answer: NOT_FOUND, verdict: "not_found" as Verdict, citations: [] as VerifiedCitation[], usage: {}, totalMs: Math.round(performance.now() - started) };
  }
  const gen = generateAnswer(question, prepared.chunks, prepared.context);
  const u = await gen.usage;
  const { answer, verdict, citations, quoteInputTokens } = await checkCitations((await gen.text).trim(), prepared.chunks);
  const usage = { answerInputTokens: u.inputTokens, answerOutputTokens: u.outputTokens, quoteInputTokens };
  return { prepared, answer, verdict, citations, usage, totalMs: Math.round(performance.now() - started) };
}
