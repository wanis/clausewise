/**
 * review/requested -> classify every clause, review every playbook rule, store findings.
 *
 *   classify      Jev Choice per clause -> chunks.clause_type (+ probabilities)
 *   rules-N       5 rules at a time in parallel (each: match, LLM, Jev, truth table);
 *                 each batch replaces its own rules' findings, so a retry is safe
 *   finalize      severity counts -> reviews.summary, status done, audit log
 */
import { and, asc, eq, inArray } from "drizzle-orm";
import { NonRetriableError } from "inngest";
import { z } from "zod";
import { schema, withOrg } from "@/server/db";
import { classifyClauses } from "@/server/review/classify";
import { reviewRule, type Clause, type Rule } from "@/server/review/compare";
import { REVIEW_MODEL, REVIEW_VERSION } from "@/server/review/prompts";
import type { ClauseType } from "@/server/review/taxonomy";
import { tracedStep } from "@/server/privacy/lineage";
import { perspectiveFor } from "@/server/review/perspective";
import { inngest } from "./client";

const { reviews, playbookRules, chunks, findings, auditLog, documents } = schema;
const BATCH = 5;

export const ReviewRequested = z.object({ reviewId: z.uuid(), orgId: z.uuid() });

export const runReview = inngest.createFunction(
  {
    id: "run-review",
    triggers: [{ event: "review/requested" }],
    retries: 2,
    concurrency: [{ key: "event.data.orgId", limit: 2 }],
    onFailure: async ({ event, error }) => {
      const d = ReviewRequested.safeParse(event.data.event.data);
      if (!d.success) return;
      await withOrg(d.data.orgId, (tx) =>
        tx.update(reviews).set({ status: "failed", error: error.message.slice(0, 1000), finishedAt: new Date() }).where(eq(reviews.id, d.data.reviewId)),
      );
    },
  },
  async ({ event, step }) => {
    const parsed = ReviewRequested.safeParse(event.data);
    if (!parsed.success) throw new NonRetriableError(`Bad event: ${parsed.error.message}`);
    const { reviewId, orgId } = parsed.data;
    const db = <T>(fn: Parameters<typeof withOrg<T>>[1]) => withOrg(orgId, fn);

    const meta = await step.run("load", () =>
      db(async (tx) => {
        const [r] = await tx.select().from(reviews).where(eq(reviews.id, reviewId));
        if (!r) return null;
        const rules = await tx.select({ id: playbookRules.id }).from(playbookRules).where(eq(playbookRules.playbookId, r.playbookId)).orderBy(asc(playbookRules.position));
        return { documentId: r.documentId, ruleIds: rules.map((x) => x.id), startedAt: Date.now() };
      }),
    );
    if (!meta) throw new NonRetriableError("Review not found");
    const { documentId } = meta;

    // M11: which party "we" are in this contract, and whether the playbook protects that side.
    const perspective = await step.run("perspective", async () => {
      const [r] = await db((tx) => tx.select({ playbookId: reviews.playbookId }).from(reviews).where(eq(reviews.id, reviewId)));
      return perspectiveFor(orgId, r.playbookId, documentId);
    });

    // 1. Whole-document clause map.
    await step.run("classify", () => tracedStep("review-classify", orgId, [documentId], async () => {
      const rows = await db((tx) =>
        tx.select({ id: chunks.id, section: chunks.sectionPath, text: chunks.text }).from(chunks)
          .where(and(eq(chunks.documentId, documentId), eq(chunks.chunker, "clause-v1"))).orderBy(asc(chunks.ord)),
      );
      const classified = await classifyClauses(rows);
      await db(async (tx) => {
        for (const c of classified) {
          await tx.update(chunks).set({ clauseType: c.type, clauseTypeProbs: c.probs }).where(eq(chunks.id, c.chunkId));
        }
      });
      return { clauses: classified.length };
    }));

    const loadClauses = () =>
      db((tx) =>
        tx.select({ id: chunks.id, ord: chunks.ord, sectionPath: chunks.sectionPath, text: chunks.text, charStart: chunks.charStart, probs: chunks.clauseTypeProbs })
          .from(chunks).where(and(eq(chunks.documentId, documentId), eq(chunks.chunker, "clause-v1"))).orderBy(asc(chunks.ord)),
      ).then((rows) => rows.map((r) => ({ ...r, probs: (r.probs ?? {}) as Partial<Record<ClauseType, number>> })) as Clause[]);

    // 2. Rules, in parallel batches.
    let inputTokens = 0;
    for (let i = 0; i < meta.ruleIds.length; i += BATCH) {
      const ids = meta.ruleIds.slice(i, i + BATCH);
      const r = await step.run(`rules-${i / BATCH}`, () => tracedStep("review-rules", orgId, [documentId], async () => {
        const clauses = await loadClauses();
        const rules = (await db((tx) => tx.select().from(playbookRules).where(inArray(playbookRules.id, ids)))) as unknown as Rule[];
        const drafts = await Promise.all(rules.map((rule) => reviewRule(rule, clauses, orgId, documentId, perspective.line)));
        await db(async (tx) => {
          await tx.delete(findings).where(and(eq(findings.reviewId, reviewId), inArray(findings.ruleId, ids)));
          await tx.insert(findings).values(
            drafts.map(({ inputTokens: _t, ...d }) => { void _t; return { ...d, orgId, reviewId }; }),
          );
        });
        return { inputTokens: drafts.reduce((n, d) => n + d.inputTokens, 0) };
      }));
      inputTokens += r.inputTokens;
    }

    // 3. Summary.
    const summary = await step.run("finalize", () =>
      db(async (tx) => {
        const rows = await tx.select({ outcome: findings.outcome, severity: findings.severity }).from(findings).where(eq(findings.reviewId, reviewId));
        const count = (f: (r: (typeof rows)[number]) => boolean) => rows.filter(f).length;
        const summary = {
          rules: rows.length,
          high: count((r) => r.severity === "high"),
          medium: count((r) => r.severity === "medium"),
          low: count((r) => r.severity === "low"),
          compliant: count((r) => r.outcome === "compliant"),
          missing: count((r) => r.outcome === "missing"),
          needsJudgement: count((r) => r.outcome === "needs_judgement"),
          inputTokens,
          seconds: Math.round((Date.now() - meta.startedAt) / 1000),
          perspective: { us: perspective.us?.name ?? null, playbookSide: perspective.playbookSide, mismatch: perspective.mismatch, note: perspective.note },
        };
        await tx.update(reviews).set({ status: "done", summary, finishedAt: new Date() }).where(eq(reviews.id, reviewId));
        const [doc] = await tx.select({ title: documents.title }).from(documents).where(eq(documents.id, documentId));
        await tx.insert(auditLog).values({
          orgId, actorType: "ai", actorId: "run-review", action: "review.completed", subjectType: "review", subjectId: reviewId,
          model: REVIEW_MODEL, promptVersion: REVIEW_VERSION, output: { document: doc?.title, ...summary },
        });
        return summary;
      }),
    );

    // 4. High-risk open findings go to the approval inbox (M6).
    const toApprove = await step.run("select-for-approval", () =>
      db((tx) =>
        tx.select({ id: findings.id }).from(findings).where(
          and(eq(findings.reviewId, reviewId), eq(findings.severity, "high"), inArray(findings.outcome, ["missing", "deviates", "needs_judgement"])),
        ),
      ),
    );
    if (toApprove.length) {
      await step.sendEvent(
        "request-approvals",
        toApprove.map((f) => ({ name: "approval/requested", data: { orgId, subjectType: "finding", subjectId: f.id } })),
      );
    }
    return { ...summary, approvalsRequested: toApprove.length };
  },
);
