/**
 * 🔴 D5: LLM-as-judge for answers.
 *
 * Practices:
 * - A stronger model than the one under test (answers: gpt-5.4-mini; judge: gpt-5.4).
 * - A rubric with named levels, not "rate 1-10".
 * - Two separate judgments, because they fail independently:
 *     faithfulness  is every claim backed by the cited sources? (hallucination)
 *     correctness   does it answer the question, completely, compared with the reference?
 * - The judge sees the sources the answer cited, the reference evidence, and the
 *   question; it never sees which configuration produced the answer.
 * - Calibrate before trusting it: write 20 judged cases to a file, label them by
 *   hand, measure agreement (pnpm eval:judge-agreement). Until then the judge's
 *   numbers are indicative, not ground truth.
 * Known biases to watch: verbosity (longer answers look better), self-preference
 * (same model family), position (not relevant here: one answer at a time).
 */
import { openai } from "@ai-sdk/openai";
import { generateText, Output } from "ai";
import { z } from "zod";

export const JUDGE_MODEL = process.env.JUDGE_MODEL ?? "gpt-5.4";
export const JUDGE_VERSION = "judge-v1";

export const Judgement = z.object({
  faithfulness: z.enum(["all_supported", "mostly_supported", "partly_supported", "unsupported"]),
  unsupportedClaims: z.array(z.string()).describe("Claims in the answer that the sources do not state"),
  correctness: z.enum(["correct", "incomplete", "incorrect"]),
  missing: z.string().nullable().describe("What the answer leaves out compared with the reference, or null"),
});
export type Judgement = z.infer<typeof Judgement>;

const INSTRUCTIONS = `You grade answers produced by a legal research assistant.
You get: the question, the answer (with [n] citation markers), the source passages it cited, and reference evidence written or labelled by lawyers.

Faithfulness (only against the cited sources, not your own knowledge):
- all_supported: every factual claim is stated in the cited sources.
- mostly_supported: one minor claim is not stated in the sources (a detail, not the core answer).
- partly_supported: an important claim is not stated in the sources.
- unsupported: the core answer is not stated in the sources.

Correctness (against the reference evidence):
- correct: answers the question; consistent with the reference; nothing material missing.
- incomplete: what it says is right, but it leaves out a material part (for example one half of a two-part question).
- incorrect: contradicts the reference, or answers a different question.

Judge substance, not style: a longer answer is not better. Grade only what is written.`;

export async function judge(p: { question: string; answer: string; citedSources: string[]; reference: string }, model = JUDGE_MODEL): Promise<Judgement> {
  const { output } = await generateText({
    model: openai(model),
    instructions: INSTRUCTIONS,
    prompt: [
      `Question: ${p.question}`,
      `Answer:\n${p.answer}`,
      `Cited sources:\n${p.citedSources.map((s, i) => `<source ${i + 1}>\n${s}\n</source>`).join("\n") || "(none)"}`,
      `Reference evidence:\n${p.reference}`,
    ].join("\n\n"),
    output: Output.object({ schema: Judgement }),
    telemetry: { functionId: "judge-answer" },
  });
  return output;
}

export const FAITHFULNESS_SCORE: Record<Judgement["faithfulness"], number> = {
  all_supported: 1,
  mostly_supported: 0.75,
  partly_supported: 0.4,
  unsupported: 0,
};
