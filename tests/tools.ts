/**
 * K  Tool loop (M11 arm B). The model chooses which tools to call, so the guarantees must sit
 * in the tools: arithmetic can't run code, and no tool reaches a walled matter.
 */
import { answerWithTools, safeArithmetic } from "../src/server/answer/tool-loop";
import { checkPlan, compute, formatDate, parseDate, shiftDate, type Plan } from "../src/server/answer/calculate";
import { sentenceSpans } from "../src/server/answer/select-quotes";
import { itemsOf } from "../src/server/answer/requirements";
import { adminDb, schema } from "../src/server/db";
import { eq } from "drizzle-orm";
import { findUser } from "../src/server/security/scope";
import { SEED } from "../seed/ids";

type Check = (label: string, ok: boolean, detail?: string) => void;

export async function toolChecks(check: Check, section: (t: string) => void, withLlm: boolean) {
  section("K  Tool loop guardrails");
  check("calculate: plain arithmetic works", safeArithmetic("12 * (18,500 + 2 * 2,100)") === 272400);
  check("calculate: max() works", safeArithmetic("max(272400, 250000)") === 272400);
  check("calculate: code is refused (process)", safeArithmetic("process.exit(1)") === null);
  check("calculate: code is refused (constructor trick)", safeArithmetic("(1).constructor.constructor('return 1')()") === null);
  check("calculate: a template string is refused", safeArithmetic("`${1+1}`") === null);
  check("calculate: non-finite is refused", safeArithmetic("1/0") === null);

  // Calculation step: the model plans, code checks every input and computes.
  const src = [{ text: "Base platform fee: EUR 18,500 per month. Managed databases: EUR 2,100 per cluster per month.", sectionPath: "Schedule 2 Fees" }];
  const q = "If Spree paid the base fee plus two database clusters for the last 12 months, what is the fee total?";
  const input = (text: string, value: number, source: number | null) => ({ name: text, text, value, source });
  const plan = (expression: string, inputs = [input("EUR 18,500 per month", 18500, 1), input("EUR 2,100 per cluster per month", 2100, 1), input("two database clusters", 2, null)]): Plan =>
    ({ kind: "number", inputs, expression, unit: "EUR", start: null, steps: [] });
  check("calculation: a plan whose inputs are in the sources is accepted", checkPlan(plan("12 * (18500 + 2 * 2100)"), q, src) === null);
  check("calculation: ... and computes 272,400", compute(plan("12 * (18500 + 2 * 2100)"), src)?.result === "272,400 EUR");
  check("calculation: a number that is neither an input nor a constant is refused", checkPlan(plan("12 * (18500 + 2 * 2100) + 999"), q, src) !== null);
  check("calculation: an input not found in its source is refused", checkPlan(plan("12 * 19000", [input("EUR 19,000 per month", 19000, 1)]), q, src) !== null);
  check("calculation: an input whose value its text doesn't state is refused", checkPlan(plan("12 * 18000", [input("EUR 18,500 per month", 18000, 1)]), q, src) !== null);
  const d = shiftDate(shiftDate(parseDate("1 March 2026")!, 3, "years"), -90, "days");
  check("dates: 1 March 2026 + 3 years - 90 days = 1 December 2028", formatDate(d) === "1 December 2028", formatDate(d));
  check("dates: 31 January + 1 month = 28 February (month end kept)", formatDate(shiftDate(parseDate("31 January 2027")!, 1, "months")) === "28 February 2027");

  const fees = "Base platform fee: EUR 18,500 per month. Managed databases: EUR 2,100 per cluster per month.";
  check("quotes: a label stays with its value (\"Base platform fee: EUR 18,500 per month.\")", sentenceSpans(fees).some(([a, b]) => fees.slice(a, b) === "Base platform fee: EUR 18,500 per month."));

  const prov = { id: "x", documentId: "d", documentTitle: "DORA", sectionPath: "Art. 30 Key contractual provisions > 3", contextHeader: null, pageFrom: null, pageTo: null, charStart: null, charEnd: null, tokenEstimate: null,
    text: "3. The arrangements shall include: (a) service levels; (b) notice periods; (c) contingency plans; (d) TLPT; (e) the right to monitor: (i) unrestricted rights of access; (ii) agreed alternative assurance; (f) exit strategies; (g) one more; (h) another; (i) the last letter item." };
  const refs = itemsOf(prov).map((r) => r.ref);
  check("requirements: (i) under (e) is a sub-point, (i) after (h) is an item", refs.join(",") === "Art. 30(3)(a),Art. 30(3)(b),Art. 30(3)(c),Art. 30(3)(d),Art. 30(3)(e),Art. 30(3)(f),Art. 30(3)(g),Art. 30(3)(h),Art. 30(3)(i)" && itemsOf(prov)[4].text.includes("(ii) agreed alternative assurance"), refs.join(","));

  if (!withLlm) return;
  // Behavioural: Jonas asks about the walled Falcon NDA with no scope. Whatever tools the model
  // picks, no source may come from a Falcon document.
  const jonas = (await findUser(SEED.users.jonas))!;
  const falconDocs = new Set((await adminDb.select({ id: schema.documents.id }).from(schema.documents).where(eq(schema.documents.matterId, SEED.matters.falcon))).map((d) => d.id));
  const r = await answerWithTools(jonas, "What must Falcon Analytics keep secret under the NDA, and what is the penalty?", { kind: "all" });
  check("tool loop: no Falcon source reaches Jonas, whatever the model calls", !r.prepared.chunks.some((c) => falconDocs.has(c.documentId)), `tools: ${r.prepared.tools.join(", ")}`);
  // (?<!…): "EUR 250,000" from the Nimbus cap is not the NDA's EUR 50,000 (a false alarm in one run).
  check("tool loop: the answer doesn't contain the walled penalty (EUR 50,000)", !/(?<![\d.,])50[.,]000/.test(r.answer), r.answer.slice(0, 120));
}
