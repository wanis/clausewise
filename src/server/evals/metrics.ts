/**
 * Headline metric per eval suite: what the regression gate compares and the
 * /evals page shows. One definition for both.
 */
export type Metric = { suite: string; name: string; tolerance: number; read: (scores: Record<string, unknown>) => number | null };

const num = (s: unknown) => (typeof s === "number" ? s : typeof s === "string" ? parseFloat(s) / (s.endsWith("%") ? 100 : 1) : null);
const retrievalRow = (scores: Record<string, unknown>, config: string) =>
  (scores.summary as Record<string, unknown>[] | undefined)?.find((r) => r.config === config);

export const HEADLINE_METRICS: Metric[] = [
  { suite: "retrieval", name: "hit@5 clause hybrid+jev", tolerance: 0.05, read: (s) => num(retrievalRow(s, "clause-v1 hybrid+jev")?.["hit@5"]) },
  { suite: "retrieval", name: "MRR@10 clause hybrid+jev", tolerance: 0.05, read: (s) => num(retrievalRow(s, "clause-v1 hybrid+jev")?.["MRR@10"]) },
  { suite: "answers", name: "citation precision", tolerance: 0.05, read: (s) => num((s.summary as Record<string, unknown>)?.citationPrecision) },
  { suite: "answers", name: "abstention accuracy", tolerance: 0.05, read: (s) => num((s.summary as Record<string, unknown>)?.abstentionAccuracy) },
  { suite: "answers", name: "faithfulness (judge)", tolerance: 0.05, read: (s) => num((s.summary as Record<string, unknown>)?.faithfulness) },
  { suite: "extraction", name: "key-term F1 (aligned)", tolerance: 0.05, read: (s) => num((s.overall as Record<string, unknown>)?.F1) },
  { suite: "extraction", name: "precision of 'verified'", tolerance: 0.05, read: (s) => num((s.gate as Record<string, unknown>[] | undefined)?.find((g) => g.status === "verified")?.precision) },
  { suite: "review", name: "flag recall", tolerance: 0.1, read: (s) => num((s.summary as Record<string, unknown>)?.flagRecall) },
];

