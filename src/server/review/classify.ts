/**
 * Classify every clause of a document into the taxonomy with Jev: one request
 * per batch of clauses, one Choice question per clause (the clause inside its
 * own question). Choice returns a calibrated probability per label, so a clause
 * covering two topics keeps both (p >= TYPE_MIN_P).
 *
 * This is the "cheap model, fixed enum" step of the spec: ~$0.04 per million
 * tokens, and the probabilities are usable directly in code.
 */
import { choice, type ChoiceQuestion } from "@typesafe-ai/sdk";
import { client, RERANK_MODELS, rerankerConfigured } from "@/server/retrieval/rerank";
import { CLAUSE_TYPES, TYPE_MIN_P, type ClauseType } from "./taxonomy";

const BATCH = 30;

export type Classified = { chunkId: string; type: ClauseType; probs: Partial<Record<ClauseType, number>> };

export async function classifyClauses(clauses: { id: string; section: string | null; text: string }[]): Promise<Classified[]> {
  if (!rerankerConfigured("jev")) throw new Error("Clause classification needs TYPESAFE_API_KEY (Jev).");
  const out: Classified[] = [];
  for (let i = 0; i < clauses.length; i += BATCH) {
    const batch = clauses.slice(i, i + BATCH);
    const questions: Record<string, ChoiceQuestion<typeof CLAUSE_TYPES>> = {};
    batch.forEach((c, j) => {
      questions[`clause_${j}`] = choice(
        {
          question: "What is this contract clause mainly about?",
          clause: { section: c.section ?? "(no heading)", text: c.text.slice(0, 6000) },
        },
        CLAUSE_TYPES,
      );
    });
    const res = await client().systemOne({
      state: { document: "A commercial contract (ICT services agreement or non-disclosure agreement), split into clauses." },
      questions,
      model: RERANK_MODELS.jev,
    });
    batch.forEach((c, j) => {
      const a = res.answers[`clause_${j}`];
      if (!a) throw new Error(`Jev returned no answer for clause_${j}`);
      const probs = Object.fromEntries(
        Object.entries(a.probabilities as Record<string, number>)
          .filter(([, p]) => p >= TYPE_MIN_P)
          .map(([k, p]) => [k, Math.round(p * 100) / 100]),
      ) as Partial<Record<ClauseType, number>>;
      out.push({ chunkId: c.id, type: a.choice as ClauseType, probs });
    });
  }
  return out;
}
