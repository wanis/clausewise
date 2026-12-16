/** Export a review as Markdown: the issues list a lawyer sends to the counterparty or the business. */
import { getReviewFor } from "@/server/security/scope";
import { getCurrentUser } from "@/server/session";

const LABEL: Record<string, string> = {
  missing: "Missing",
  deviates: "Deviates",
  needs_judgement: "Needs judgement",
  fallback: "Fallback position",
  compliant: "Compliant",
};

export async function GET(_req: Request, ctx: RouteContext<"/matters/[id]/reviews/[reviewId]/export">) {
  const { id, reviewId } = await ctx.params;
  const user = await getCurrentUser();
  const r = await getReviewFor(user, id, reviewId);
  if (!r) return new Response("Not found", { status: 404 });

  const lines = [
    `# Playbook review: ${r.documentTitle}`,
    "",
    `Playbook: ${r.playbook}  `,
    `Reviewed: ${r.review.finishedAt?.toISOString().slice(0, 16).replace("T", " ") ?? "running"} (AI-assisted; decisions by ${user.name})`,
    "",
    "| # | Rule | Ref | Outcome | Severity | Decision |",
    "|---|---|---|---|---|---|",
    ...r.findings.map((x, i) => `| ${i + 1} | ${x.rule.title} | ${x.rule.ref ?? ""} | ${LABEL[x.finding.outcome]} | ${x.finding.severity} | ${x.finding.decision ?? "open"} |`),
    "",
  ];
  for (const [i, x] of r.findings.entries()) {
    if (x.finding.outcome === "compliant") continue;
    const redline = x.finding.decision === "edit" ? x.finding.editedRedline : x.finding.suggestedRedline;
    lines.push(
      `## ${i + 1}. ${x.rule.title}${x.rule.ref ? ` (${x.rule.ref})` : ""}`,
      "",
      `**${LABEL[x.finding.outcome]}**, severity ${x.finding.severity}. ${x.finding.reason}`,
      "",
      ...(x.finding.evidenceQuote ? [`> ${x.finding.evidenceQuote.replace(/\s*\n\s*/g, " ")}`, ""] : []),
      ...(redline && x.finding.decision !== "reject" ? [`Proposed wording${x.finding.decision === "edit" ? " (edited by lawyer)" : ""}:`, "", "```", redline, "```", ""] : []),
      ...(x.finding.comment ? [`Comment: ${x.finding.comment}`, ""] : []),
    );
  }
  const name = r.documentTitle.replace(/[^\w.-]+/g, "_").slice(0, 60);
  return new Response(lines.join("\n"), {
    headers: { "content-type": "text/markdown; charset=utf-8", "content-disposition": `attachment; filename="review-${name}.md"` },
  });
}
