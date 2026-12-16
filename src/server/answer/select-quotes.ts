/**
 * 🟠 D13 latency lever: let Jev SELECT the supporting sentence instead of asking
 * an LLM to COPY a quote ("select instead of generate").
 *
 * Before (llm): after the answer, a second gpt call copies one passage per [n]
 * marker; code then checks the copy is verbatim. ~2 s, and "verbatim" says
 * nothing about whether the passage supports the claim.
 *
 * Now (jev): code splits each cited source into sentences (exact substrings, so a
 * quote can't be misquoted), and one Jev request scores every (answer sentence,
 * source sentence) pair: does this source sentence state a fact the answer
 * sentence gives? The best sentence per marker becomes its quote if Jev says yes
 * (≥ 0.5); otherwise the marker gets no quote and stays unverified.
 *
 * So "verified" now means: located exactly AND judged to support the claim.
 * Default since the A/B (answer eval, 68 questions): p50 3.8 s -> 2.1 s, p95 5.9 s -> 2.6 s,
 * citation precision 97% -> 95-97%, evidence hit 98%. CITATION_MODE=llm switches back.
 */
import { noul, type NoulQuestion } from "@typesafe-ai/sdk";
import { client, RERANK_MODELS } from "@/server/retrieval/rerank";
import type { RetrievedChunk } from "@/server/retrieval/retrieve";

export const QUOTE_SUPPORT = {
  question: "Does `source_sentence` state a fact that `answer_sentence` gives?",
  criteria: {
    true: "The source sentence states at least one term, right, obligation, amount, period, date, party or place that the answer sentence gives, with the same values.",
    false: "The source sentence is about another point, only mentions the topic, or gives different values (a different amount, period, date or party).",
  },
} as const;
const MIN_SUPPORT = 0.5;
const MIN_SENTENCE = 25; // characters; shorter pieces are headings or list numbers

/** Sentences of a clause as [start, end) offsets into its text, so quotes are exact substrings. */
export function sentenceSpans(text: string): [number, number][] {
  const spans: [number, number][] = [];
  // A sentence ends at . ; or : followed by whitespace, or at a blank line.
  const re = /[.;:](?=\s)|\n\s*\n/g;
  let start = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const end = m.index + (m[0].startsWith("\n") ? 0 : 1);
    spans.push([start, end]);
    start = m.index + m[0].length;
  }
  spans.push([start, text.length]);
  const trimmed = spans.map(([s, e]) => {
    while (s < e && /\s/.test(text[s])) s++; // trim, keeping offsets exact
    while (e > s && /\s/.test(text[e - 1])) e--;
    return [s, e] as [number, number];
  });
  // Short pieces are joined, not dropped. "Base platform fee:" + "EUR 18,500 per month." used to be two
  // pieces under 25 characters, so no sentence could ever support "the fee is EUR 18,500 per month".
  //   1. a piece ending in ":" is a label: join it to the piece after it
  //   2. a piece still too short joins the piece before it (or, first in the clause, the one after)
  const labelled: [number, number][] = [];
  for (let i = 0; i < trimmed.length; i++) {
    const s = trimmed[i][0];
    let e = trimmed[i][1];
    while (text[e - 1] === ":" && i + 1 < trimmed.length) e = trimmed[++i][1];
    if (e > s) labelled.push([s, e]);
  }
  const merged: [number, number][] = [];
  let pending: number | null = null; // start of short pieces at the beginning, waiting for a long one
  for (const [s, e] of labelled) {
    if (e - s >= MIN_SENTENCE || merged.length === 0) {
      const from: number = pending ?? s;
      if (e - from >= MIN_SENTENCE) { merged.push([from, e]); pending = null; } else pending = from;
    } else merged[merged.length - 1][1] = e;
  }
  return merged.filter(([s, e]) => e - s >= MIN_SENTENCE);
}

/** The answer sentences that carry marker [n], markers removed. */
export function claimFor(answer: string, n: number): string {
  return answer
    // Models often put the marker after the full stop ("… applies. [1]"): move it in front,
    // or the split below leaves "[1]" as a sentence of its own and the claim is empty.
    .replace(/([.!?])\s*((?:\[\d+\]\s*)+)/g, (_, p: string, m: string) => `${m.trim()}${p} `)
    .split(/(?<=[.!?])\s+|\n+/)
    .filter((s) => s.includes(`[${n}]`))
    .map((s) => s.replace(/\[\d+\]/g, "").trim())
    .join(" ");
}

export async function selectQuotes(answer: string, chunks: RetrievedChunk[], markers: number[]): Promise<{ n: number; quote: string }[]> {
  const questions: Record<string, NoulQuestion> = {};
  const candidates = new Map<string, { n: number; quote: string }>();
  for (const n of markers) {
    const chunk = chunks[n - 1];
    const claim = claimFor(answer, n);
    if (!chunk || !claim) continue;
    sentenceSpans(chunk.text).forEach(([s, e], i) => {
      const id = `m${n}_s${i}`;
      candidates.set(id, { n, quote: chunk.text.slice(s, e) });
      questions[id] = noul({ question: QUOTE_SUPPORT.question, answer_sentence: claim, source_sentence: chunk.text.slice(s, e) }, QUOTE_SUPPORT.criteria);
    });
  }
  if (!candidates.size) return [];
  const res = await client().systemOne({
    state: { context: "An answer about a contract, and sentences from the contract clause the answer cites." },
    questions,
    model: RERANK_MODELS.jev,
  });

  // Best sentence per marker, if Jev says it supports the claim.
  const best = new Map<number, { quote: string; p: number }>();
  for (const [id, c] of candidates) {
    const p = res.answers[id]?.noul ?? 0;
    if (p >= MIN_SUPPORT && p > (best.get(c.n)?.p ?? -1)) best.set(c.n, { quote: c.quote, p });
  }
  return [...best.entries()].map(([n, b]) => ({ n, quote: b.quote }));
}
