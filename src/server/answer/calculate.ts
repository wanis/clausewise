/**
 * 🔴 Calculation step (after M11; the tool loop showed the way). Models get arithmetic
 * wrong (12 x 22,700 came out as 244,200) and a computed figure can't be cited, so
 * "EUR 222,000 a year" was hidden as unsupported. Same rule as everywhere else:
 * the model SELECTS, code computes.
 *
 *   1. plan    the model reads the sources and writes the calculation: the inputs, each
 *              COPIED from a source (or from the question: "two database clusters"), and an
 *              expression over them, or a start date and steps for a deadline
 *   2. check   code: every input text is in its source (or the question), its number is in
 *              that text, every number in the expression is an input or an allowed constant
 *              (12 months, 365 days, ...); one failure and there is no calculation
 *   3. compute code: safeArithmetic, or calendar arithmetic for dates
 *   4. cite    the result becomes a source ("Calculation: 12 x (18,500 + 2 x 2,100) = 272,400")
 *              the answer can cite, and the citation check verifies like any other
 */
import { openai } from "@ai-sdk/openai";
import { noul } from "@typesafe-ai/sdk";
import { generateText, Output } from "ai";
import { z } from "zod";
import { client, RERANK_MODELS, rerankerConfigured } from "@/server/retrieval/rerank";
import type { RetrievedChunk } from "@/server/retrieval/retrieve";
import { MODELS } from "./prompt";

export const CALC_VERSION = "calc-v1";
/** Constants a calculation may use without a source; anything else must be an input. */
export const CONSTANTS: Record<number, string> = { 12: "months in a year", 52: "weeks in a year", 365: "days in a year", 7: "days in a week", 24: "hours in a day", 60: "minutes in an hour", 100: "per cent", 1: "one" };

/**
 * Arithmetic only. Thousands separators out ("272,400"), max/min in; anything other than digits,
 * operators, brackets and argument commas is refused BEFORE evaluation, so the Function can't run code.
 */
export function safeArithmetic(expression: string): number | null {
  const e = expression.replace(/(\d),(?=\d{3}\b)/g, "$1").replace(/\bmax\b/g, "Math.max").replace(/\bmin\b/g, "Math.min");
  if (!/^[\d\s.+\-*/(),]*$/.test(e.replace(/Math\.(max|min)/g, ""))) return null;
  try {
    const r = Number(Function(`"use strict"; return (${e});`)());
    return Number.isFinite(r) ? r : null;
  } catch {
    return null;
  }
}

const WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fourteen: 14, fifteen: 15, twenty: 20, thirty: 30, sixty: 60, ninety: 90, hundred: 100 };
/** Every number a text states: "EUR 18,500" -> 18500, "ninety (90) days" -> 90, "two clusters" -> 2. */
export function numbersIn(text: string): number[] {
  const out = [...text.matchAll(/\d[\d,]*(?:\.\d+)?/g)].map((m) => Number(m[0].replace(/,/g, "")));
  for (const w of text.toLowerCase().match(/\p{L}+/gu) ?? []) if (w in WORDS) out.push(WORDS[w]);
  return out;
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
/** "1 March 2026", "March 1, 2026", "2026-03-01" -> UTC date. */
export function parseDate(text: string): Date | null {
  const t = text.trim().toLowerCase();
  let m = t.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  m = t.match(/(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]+)\s+(\d{4})/);
  if (m && MONTHS.includes(m[2])) return new Date(Date.UTC(+m[3], MONTHS.indexOf(m[2]), +m[1]));
  m = t.match(/([a-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/);
  if (m && MONTHS.includes(m[1])) return new Date(Date.UTC(+m[3], MONTHS.indexOf(m[1]), +m[2]));
  return null;
}
export const formatDate = (d: Date) => `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()][0].toUpperCase()}${MONTHS[d.getUTCMonth()].slice(1)} ${d.getUTCFullYear()}`;

/** Calendar steps: +3 years from 1 March 2026 is 1 March 2029; a month end stays a month end. */
export function shiftDate(d: Date, amount: number, unit: "days" | "months" | "years"): Date {
  if (unit === "days") return new Date(d.getTime() + amount * 86_400_000);
  const months = unit === "years" ? amount * 12 : amount;
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), Math.min(d.getUTCDate(), lastDay)));
}

const Input = z.object({
  name: z.string().describe("short name, e.g. 'base fee per month'"),
  text: z.string().describe("the words that state it, copied exactly from the source or the question, e.g. 'EUR 18,500 per month'"),
  source: z.number().int().nullable().describe("the source block number it is copied from; null if from the question"),
  value: z.number().describe("its number"),
});
export const Plan = z.object({
  kind: z.enum(["number", "date", "none"]).describe("none when the sources don't give what the calculation needs"),
  inputs: z.array(Input),
  expression: z.string().nullable().describe("for kind number: arithmetic over the input values and allowed constants, e.g. '12 * (18500 + 2 * 2100)' or 'max(272400, 250000)'"),
  unit: z.string().nullable().describe("e.g. 'EUR', copied from an input"),
  start: Input.nullable().describe("for kind date: the start date"),
  steps: z.array(z.object({ op: z.enum(["add", "subtract"]), amount: Input, unit: z.enum(["days", "months", "years"]) })).describe("for kind date: steps from the start date, in order"),
});
export type Plan = z.infer<typeof Plan>;

const INSTRUCTIONS = `You plan a calculation that answers a question about a contract. You do not compute it: code does.
Copy every input exactly as written (amount with its words, e.g. "EUR 18,500 per month" or "ninety (90) days"), give the number of the source block you copied it from (or null if it is in the question), and its value.
For an amount: write an expression over the input values, using only + - * / ( ) and max/min, and only these constants besides the inputs: ${Object.entries(CONSTANTS).map(([v, m]) => `${v} (${m})`).join(", ")}.
For a date: give the start date and the steps (add or subtract days, months or years), each amount copied like an input.
If the sources don't state what the calculation needs, answer kind "none". Never use a number that isn't an input or an allowed constant.`;

const norm = (s: string) => s.toLowerCase().replace(/[“”"']/g, "").replace(/\s+/g, " ").trim();
const unwrap = (s: string) => s.replace(/(?<=[A-Za-z])\n(?=[a-z])/g, "");

/** Step 2: is every input really where the plan says, with the number it says? Returns the first problem. */
export function checkPlan(plan: Plan, question: string, sources: { text: string }[]): string | null {
  const where = (i: z.infer<typeof Input>) => (i.source == null ? question : sources[i.source - 1]?.text);
  const all = plan.kind === "date" ? [plan.start, ...plan.steps.map((s) => s.amount)].filter(Boolean) as z.infer<typeof Input>[] : plan.inputs;
  // An allowed constant listed as an input ("12", months in a year) is a constant, wherever it says it's from.
  const isConstant = (i: z.infer<typeof Input>) => plan.kind === "number" && i.value in CONSTANTS && !norm(unwrap(where(i) ?? "")).includes(norm(i.text));
  const inputs = all.filter((i) => !isConstant(i));
  if (!inputs.length) return "no inputs";
  for (const i of inputs) {
    const text = where(i);
    if (text == null) return `input "${i.name}": source ${i.source} doesn't exist`;
    if (!norm(unwrap(text)).includes(norm(i.text))) return `input "${i.name}": "${i.text}" is not in ${i.source == null ? "the question" : `source ${i.source}`}`;
    if (plan.kind === "date" && i === plan.start) {
      const d = parseDate(i.text);
      if (!d) return `start "${i.text}" is not a date`;
    } else if (!numbersIn(i.text).includes(i.value)) return `input "${i.name}": ${i.value} is not stated in "${i.text}"`;
  }
  if (plan.kind === "number") {
    if (!plan.expression) return "no expression";
    const allowed = new Set([...inputs.map((i) => i.value), ...Object.keys(CONSTANTS).map(Number)]);
    const used = [...plan.expression.replace(/(\d),(?=\d{3}\b)/g, "$1").matchAll(/\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));
    const stray = used.find((n) => !allowed.has(n));
    if (stray !== undefined) return `the expression uses ${stray}, which is neither an input nor an allowed constant`;
  }
  return null;
}

export type Calculation = { text: string; result: string; plan: Plan };

/** Step 3: compute a checked plan. */
export function compute(plan: Plan, sources: { sectionPath: string | null }[]): Calculation | null {
  const from = (i: z.infer<typeof Input>) => (i.source == null ? "the question" : sources[i.source - 1]?.sectionPath ?? `source ${i.source}`);
  if (plan.kind === "number") {
    const r = safeArithmetic(plan.expression!);
    if (r === null) return null;
    const result = `${r.toLocaleString("en-US", { maximumFractionDigits: 2 })}${plan.unit ? ` ${plan.unit}` : ""}`;
    const inputs = plan.inputs.map((i) => `${i.text} (${from(i)})`).join("; ");
    return { result, plan, text: `Calculation (done by code): ${plan.expression} = ${result}.\nInputs: ${inputs}.` };
  }
  if (plan.kind === "date") {
    let d = parseDate(plan.start!.text)!;
    const trail: string[] = [formatDate(d)];
    for (const s of plan.steps) {
      d = shiftDate(d, s.op === "add" ? s.amount.value : -s.amount.value, s.unit);
      trail.push(`${s.op === "add" ? "+" : "-"} ${s.amount.value} ${s.unit} = ${formatDate(d)}`);
    }
    const inputs = [plan.start!, ...plan.steps.map((s) => s.amount)].map((i) => `${i.text} (${from(i)})`).join("; ");
    return { result: formatDate(d), plan, text: `Date calculation (done by code): ${trail.join(" ")}.\nInputs: ${inputs}.` };
  }
  return null;
}

/**
 * The trigger, with the sources in view. From the question alone Jev can't know that "per year"
 * isn't stated (the contract says "per month"), so this asks the sources.
 */
export const STATED_CHECK = {
  question: "Do `sources` state the answer to `question` as it is, without arithmetic or counting dates?",
  criteria: {
    true: "A source gives the asked amount, period or date directly; reading it is enough.",
    false: "The answer has to be worked out from figures in the sources: multiplied over a period, added up, compared, or counted from a date.",
  },
} as const;

export async function needsCalculation(question: string, chunks: RetrievedChunk[]): Promise<number> {
  if (!rerankerConfigured("jev")) return 0;
  const res = await client().systemOne({
    state: { question, sources: chunks.slice(0, 5).map((c) => ({ section: c.sectionPath, text: c.text.slice(0, 1200) })) },
    questions: { stated: noul({ question: STATED_CHECK.question }, STATED_CHECK.criteria) },
    model: RERANK_MODELS.jev,
  });
  return 1 - (res.answers.stated?.noul ?? 1); // P(needs calculation)
}

/** The whole step. Returns a source to append, or why there is none. */
export async function calculationSource(question: string, chunks: RetrievedChunk[]): Promise<{ chunk: RetrievedChunk } | { skipped: string }> {
  const blocks = chunks.map((c, i) => `<source n="${i + 1}" section="${(c.sectionPath ?? "").replace(/"/g, "'")}">\n${c.text}\n</source>`).join("\n\n");
  const { output } = await generateText({
    model: openai(MODELS.answer),
    instructions: INSTRUCTIONS,
    prompt: `${blocks}\n\nQuestion: ${question}`,
    output: Output.object({ schema: Plan }),
    telemetry: { functionId: "calculation-plan" },
  });
  if (output.kind === "none") return { skipped: "the sources don't give the inputs" };
  const problem = checkPlan(output, question, chunks);
  if (problem) return { skipped: problem };
  const calc = compute(output, chunks);
  if (!calc) return { skipped: "the expression didn't compute" };
  return {
    chunk: {
      id: `calc:${CALC_VERSION}`, documentId: "", documentTitle: "Calculation", sectionPath: null, contextHeader: null, text: calc.text,
      pageFrom: null, pageTo: null, charStart: null, charEnd: null, tokenEstimate: null,
      vrank: null, vdist: null, krank: null, kscore: null, rrf: 0, finalRank: chunks.length + 1, rerankScore: null,
      relation: "calculation: done by code from inputs copied from the other sources",
    } as RetrievedChunk,
  };
}
