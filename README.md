# Clausewise

AI contract review that shows its evidence. Ask questions about a contract, extract key terms
and obligations, and review it against a playbook. Answers cite the source text, and code
checks every citation against the document.

> **Status:** a working reference project, not a product. Sign-in is a fake user switcher and
> the Docker setup uses default passwords, so run it locally only. Nothing here is legal advice.

## What it does

- **Answers with verified citations.** Hybrid search (pgvector + full text) and re-ranking find
  the clauses. Each quote is checked against the document; click one to see it highlighted.
- **Says when a contract doesn't cover something.** If search finds nothing, the rest of
  the contract is checked clause by clause before it says "no clause addresses this".
- **Key terms, obligations and deadlines.** Values need a source quote and pass separate checks,
  or they are marked as proposals. Deadlines are computed in code, not by the model.
- **Playbook review.** Compares clauses with a standard (DORA Art. 30 and a bank NDA are
  included) and proposes redlines that a lawyer accepts, edits or rejects.
- **Human approval.** A LangGraph agent pauses until a person decides, and escalates when nobody
  does.
- **Access control and erasure.** Row-level security per organisation, ethical walls per matter,
  an append-only audit log, and document erasure across the database, files, checkpoints and traces.

## Stack

TypeScript, Next.js 16, React 19, Postgres with pgvector, Drizzle, Inngest, LangGraph,
AI SDK (OpenAI), TypeSafe Jev, Langfuse.

## Run it

You need Node.js (developed on 24), pnpm, Docker and an OpenAI API key.

```bash
pnpm install
cp .env.example .env     # then add OPENAI_API_KEY and TYPESAFE_API_KEY
pnpm db:reset            # deletes and recreates the local database, then migrates and seeds it
docker compose up -d     # Postgres and the Inngest dev server (http://localhost:8288)
pnpm dev                 # http://localhost:3000
```

Playbook review needs `TYPESAFE_API_KEY`, and the key is also used for re-ranking and most
checks. `COHERE_API_KEY` is an optional alternative re-ranker. For traces, run
`docker compose --profile observability up -d` and open Langfuse on http://localhost:3001.

## What the evals say

Measured on 30 November 2026 on small sets, so read these as signals, not benchmarks.

| What | Result | Set |
|---|---|---|
| Right clause ranked first | 60% with hybrid search, 90% with Jev re-ranking | 48 questions on CUAD contracts |
| Key-term extraction | F1 0.87 | 84 contract and category pairs from CUAD |
| Playbook review, issues flagged | 8 of 9 found, 1 false alarm | 2 fictional contracts |
| Answers, graded by an LLM judge | 66% correct, 22% incomplete, 12% incorrect | 50 answers on CUAD and sample contracts |
| Harder questions (absence, applicability, calculation) | 17 to 21 of 30 good outcomes, 0 false "not in the contract" | 30 questions, repeated runs of the latest version |
| Estimated cost | about $0.27 per 25,000-token contract, $0.0015 per question | Langfuse usage data |

**Known limits**

- The LLM judge has not been calibrated against human labels yet.
- Of 15 questions labelled as unanswerable, the app answered 6 anyway. Five of those 15 labels are
  disputed; without them it is 1 of 10.
- Many question labels were drafted by Claude and still need a human check.
- An agent that chooses its own tools was also tested. It was no better than the fixed pipeline
  and about twice as slow, so the app keeps the fixed pipeline.

Full reports are in [`evals/results/`](evals/results).

## Checks

```bash
pnpm typecheck
pnpm lint
pnpm test:rls                  # organisation isolation and ethical walls
pnpm test:security             # add --llm for prompt injection, --erasure for GDPR erasure
pnpm eval                      # all eval suites plus a regression gate (calls paid APIs)
```

The evals need the CUAD dataset, which is not included. Setup is in the
[build notes](docs/build-notes.md), which also describe each part and where its code lives.

## Licence

[Apache 2.0](LICENSE). Contract excerpts in `evals/` come from
[CUAD](https://www.atticusprojectai.org/cuad) by The Atticus Project and stay under CC BY 4.0.
See [NOTICE](NOTICE).
