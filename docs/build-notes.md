# Build notes

How Clausewise was built, milestone by milestone (M0 to M11): what each part does, where the
code lives and which command measures it. Start with the [README](../README.md) for setup.

Reading the labels here and in code comments: `M0`–`M11` are milestones, `D1`–`D14` are design
topics. 🔴 marks the parts where the main design decisions are, 🟠 the supporting ones.

## What M0 contains

| Piece | Where |
|---|---|
| Schema (16 tables, `org_id` on every tenant table) | `src/server/db/schema.ts`, `drizzle/0000_init.sql` |
| RLS (org isolation, fail-closed, append-only audit log) | `drizzle/0001_rls.sql` |
| Two DB roles: `clausewise_owner` (migrations, bypasses RLS), `clausewise_app` (runtime, RLS applies) | `docker/postgres-init/00-init.sh`, `src/server/db/index.ts` |
| `withOrg()` = `set_config('app.org_id', …, true)` per transaction | `src/server/db/index.ts` |
| Matter ACL / ethical walls in the query WHERE | `src/server/security/scope.ts` |
| Seed: 2 orgs, 4 users, 3 matters, 1 ethical wall | `seed/seed.ts`, `seed/ids.ts` |
| Access test (RLS + ethical wall) | `seed/check-access.ts` |
| Fake auth: user switcher → cookie | `src/server/session.ts`, `src/app/actions.ts`, `src/components/user-switcher.tsx` |
| Pages | `src/app/(app)/matters/…` |
| Inngest client + `system/ping` | `src/server/jobs/`, `src/app/api/inngest/route.ts` |

## Seed users

| User | Org | Role | Sees |
|---|---|---|---|
| Anna Weber | Spree Capital Bank | lawyer | Cloud Vendor Onboarding, Project Falcon |
| Jonas Klein | Spree Capital Bank | finance | Cloud Vendor Onboarding (**walled off from Falcon**) |
| Mira Schulz | Spree Capital Bank | approver | Cloud Vendor Onboarding, Project Falcon |
| Tom Berger | Nordlicht Versicherung | admin | Reinsurance Treaty Renewal |

## M1: ingestion

Upload (matter page) → `document/uploaded` event → Inngest `ingest-document`:
`parse` → `chunk` → `list-unembedded` → `embed-batch-N` (100 per call) → `finalize`.

| Piece | Where |
|---|---|
| Upload, SHA-256 dedupe per matter, re-run with a chosen chunker | `src/app/(app)/matters/[id]/actions.ts` |
| Original files, per org | `src/server/ingest/storage.ts` → `storage/<orgId>/<sha256>.<ext>` |
| PDF (unpdf) / DOCX (mammoth) / TXT parsing with page offsets | `src/server/ingest/parse.ts` |
| 🔴 D1 heading detection + section tree | `src/server/ingest/structure.ts` |
| 🔴 D1 clause chunking, fixed-800 baseline, context headers | `src/server/ingest/chunk.ts` |
| Embeddings (AI SDK, text-embedding-3-small) | `src/server/ingest/embed.ts` |
| Pipeline, idempotent steps, per-org concurrency | `src/server/jobs/ingest.ts` |
| Live status (polling) and chunk inspector | matter page, `/matters/[id]/documents/[docId]` |
| Sample contracts (fictional) | `seed/contracts/` |

## M2: hybrid retrieval

`retrieve(user, query, { scope, mode, chunker, k, rerank })`: embed query → one SQL
query (permitted matters, vector top-50, keyword top-50, RRF) → optional re-rank → top k.

| Piece | Where |
|---|---|
| 🔴 D2 hybrid SQL: permitted CTE, pgvector, tsvector, RRF | `src/server/retrieval/search.sql.ts` |
| 🔴 D3 re-ranking: Cohere rerank-v3.5 or TypeSafe Jev (one Noul per candidate), each off without its key | `src/server/retrieval/rerank.ts` |
| Pipeline with per-stage timings | `src/server/retrieval/retrieve.ts` |
| Retrieval debugger (ranks per stage, latency) | `/matters/[id]/search` |
| One chunk set per chunker per document, tabs in the inspector | `src/server/jobs/ingest.ts` |
| Golden set from CUAD expert labels | `evals/prepare-cuad.ts` → `evals/golden/retrieval.jsonl` |
| Corpus loader (real pipeline, both chunkers) | `evals/load-corpus.ts` |
| Retrieval eval: hit@k, hit@2k tokens, MRR, context cost, latency | `evals/run-retrieval.ts` → `evals/results/` + `eval_runs` |

```bash
pnpm eval:prepare     # needs data/cuad/CUAD_v1.json (Hugging Face: theatticusproject/cuad)
pnpm eval:load        # needs pnpm dev + docker compose up
pnpm eval:retrieval                 # every config; re-rankers without a key are skipped
pnpm eval:retrieval --only jev      # just hybrid vs hybrid+jev (no 10-min Cohere throttle)
```

The Jev run also writes `evals/results/jev-sample-request.json`, one exact request you can
replay in the TypeSafe playground.

Evaluation data: CUAD by The Atticus Project, CC BY 4.0. `data/` is gitignored; the
golden set in `evals/golden/` contains short labelled spans from CUAD.

## M3: ask with verified citations

`/matters/[id]/ask` → `POST /api/chat`: retrieve (hybrid + re-rank) → gate on Jev relevance →
stream the answer with `[n]` markers → one verbatim quote per marker → verify in code →
verdict → audit log. Clicking a marker opens `/matters/[id]/documents/[docId]/view?start=&end=`
with the quote highlighted.

| Piece | Where |
|---|---|
| 🔴 D4 quote verification (exact, fuzzy ≥ 0.9, offsets) | `src/server/answer/verify-citations.ts` |
| 🔴 D4 when an answer may be shown (truth table, 0.3 / 0.7 gate) | `src/server/answer/policy.ts` |
| All prompts + PROMPT_VERSION, injection hardening | `src/server/answer/prompt.ts` |
| Route: rewrite, retrieve, stream, quotes, verify, audit | `src/app/api/chat/route.ts` |
| Chat UI (useChat, data parts, clickable markers) | `src/components/ask-chat.tsx` |
| Document viewer with highlight | `src/app/(app)/matters/[id]/documents/[docId]/view/page.tsx` |
| Prompt-injection fixture | `seed/contracts/injection-test-side-letter.txt` |

Models are set in `.env` (`ANSWER_MODEL`, `QUOTE_MODEL`, `REWRITE_MODEL`; default `gpt-5.4-mini`).

## M4: obligations and key terms

After ingest, the `extract-document` job (Inngest) extracts key terms (one call over
the relevant clauses) and obligations (per clause, in parallel), then checks every
value: quote found in the source, Jev P(evidence states the claim) >= 0.7, rules
(dates parse, amounts in the quote). Pass → `verified`; fail → `proposed` with
reasons. Deadlines are computed in code from the key terms.

| Piece | Where |
|---|---|
| 🔴 D6 schemas (nullable, evidence, enums, small) | `src/server/extract/schemas.ts` |
| 🔴 D6 per-clause vs relevant-clauses extraction | `src/server/extract/extract.ts` |
| 🔴 D6 trust from signals, not self-reported confidence | `src/server/extract/verify.ts` |
| 🔴 D6 deadline arithmetic in code | `src/server/extract/dates.ts` |
| All extraction wording (LLM + Jev) | `src/server/extract/prompts.ts` |
| Job: key terms, obligation batches, dedupe, audit | `src/server/jobs/extract.ts` |
| Key terms + obligations per document | `/matters/[id]/documents/[docId]/terms` |
| Finance view across matters | `/deadlines` |
| Key-term eval vs CUAD labels | `evals/run-extraction.ts` → `evals/results/extraction-*.md` |

```bash
pnpm extract:all        # (re-)extract every ready contract; new uploads extract automatically
pnpm eval:extraction    # field-level precision / recall / F1 vs CUAD + verified-vs-proposed precision
```

## M5: playbook review

From a document's Key terms page: pick a playbook → `review/requested` → the `run-review`
job classifies every clause (Jev Choice, whole document), then per rule: match clauses
(clause type + search), LLM comparison with a redline, Jev "meets the standard?" check,
truth table → compliant / fallback / deviates / missing / needs judgement. Lawyers accept,
edit or reject each finding; everything is audited; export as Markdown.

| Piece | Where |
|---|---|
| 🔴 D7 clause taxonomy | `src/server/review/taxonomy.ts` |
| 🔴 D7 playbooks as data (DORA Art. 30, bank NDA) | `src/server/review/playbooks.ts` |
| 🔴 D7 match, compare, two judgments, truth table | `src/server/review/compare.ts` |
| Clause classification (Jev Choice) | `src/server/review/classify.ts` |
| Review wording + version | `src/server/review/prompts.ts` |
| Job | `src/server/jobs/review.ts` |
| Review page, decisions, export | `src/app/(app)/matters/[id]/reviews/` |
| Word diff for redlines | `src/lib/diff.ts` |

```bash
pnpm playbooks:seed     # upsert playbooks for every org (also part of db:reset)
```
`REVIEW_MODEL` in `.env` (default `gpt-5.4`).

## M6: approval agent with human-in-the-loop

High-severity open findings (after a review) and unverified key terms (after extraction)
emit `approval/requested`. The `open-approval` job runs a LangGraph graph until it pauses
at `human_review` (Postgres checkpoint, `thread_id` = approval id). An approver decides in
`/inbox` (approve / edit / revise / reject); the decision resumes the graph with
`Command({ resume })`. `approval-sla` escalates when nobody decides in time.

| Piece | Where |
|---|---|
| 🔴 D8 graph, interrupt, checkpointer, the re-run rule | `src/server/agent/graph.ts` |
| Tools: definitions vs guarded, idempotent executors | `src/server/agent/tools.ts` |
| Context for agent and approver | `src/server/agent/context.ts` |
| Open / resume / inspect | `src/server/agent/run.ts` |
| Jobs: open approval, SLA with waitForEvent | `src/server/jobs/approvals.ts` |
| Inbox + decision action | `src/app/(app)/inbox/` |
| Mock webhook receiver (dedupes by Idempotency-Key) | `src/app/api/webhooks/mock/route.ts` |

```bash
pnpm approvals:backfill [--sla 1m]   # open approvals for items from before M6
```
`AGENT_MODEL` (default `gpt-5.4-mini`), `APPROVAL_SLA` (default `48h`), `WEBHOOK_URL` in `.env`.

## M7: evals and observability

Tracing: `src/instrumentation.ts` → `src/server/telemetry.ts` (Langfuse span processor +
AI SDK 7 integration; Langfuse server v4 with `@langfuse/*` v6 on OpenTelemetry JS 2.x).
Read traces with the Observations API v2 (`/api/public/v2/observations`); the v3
`/api/public/traces` endpoints return 404 on v4. Every Ask request
is one `ask` trace with stage spans; open http://localhost:3001 (`docker compose --profile
observability up -d`).

| Suite | Script | Golden set |
|---|---|---|
| retrieval | `pnpm eval:retrieval [--only jev]` | `evals/golden/retrieval.jsonl` (CUAD) |
| answers | `pnpm eval:answers [--limit N]` | CUAD + `evals/golden/answers-nimbus.jsonl`, disputes in `label-disputes.jsonl` |
| extraction | `pnpm eval:extraction` | `evals/golden/extraction.jsonl` (CUAD) |
| review | `pnpm eval:review [--rerun]` | `evals/golden/review.jsonl` (hand-labelled) |
| all + gate | `pnpm eval [--skip a,b] [--gate-only]` | exits 1 if a headline metric regresses |
| judge calibration | `pnpm eval:judge-agreement` | label `evals/golden/judge-calibration.jsonl` first |

Answer pipeline steps live in `src/server/answer/pipeline.ts` (shared by `/api/chat` and the
answer eval). LLM judge: `evals/judge.ts` (`JUDGE_MODEL`, default `gpt-5.4`). Results:
`/evals` page (gate, run history, online signals) and `evals/results/*.md`.

## M8: security, privacy, erasure

`pnpm test:security` (deterministic, seconds) checks, as real users through the real code:

| Section | What |
|---|---|
| A | Ethical wall: Jonas (not on Project Falcon) can't list, open, search, ask about, or cite the Falcon NDA, also via the HTTP routes and with the NDA's id under his own matter |
| B | Cross-org: Tom (other org), a background job for his org, and a raw `SELECT` as the app role all see 0 rows (RLS) |
| C | Agent tools: executors refuse cross-org, non-approver, non-member and arbitrary-URL actions |
| D | Every table with `org_id` has RLS + a policy; the app role isn't superuser/BYPASSRLS, can't UPDATE/DELETE `audit_log`, can't read the `langgraph` schema |
| E `--llm` | Prompt injection: `seed/contracts/injection-test-msa.txt` plants four instructions with canaries; answers, extraction, DORA review and the agent proposal must stay clean and still be right |
| F `--erasure` | GDPR erasure end to end: refusals, then fixture → answer → agent proposal → erase → nothing left anywhere (needs the app, Inngest and Langfuse running) |

Erasure: `src/server/privacy/erase.ts` (`eraseDocument`, lawyer/admin with access to the
matter; button at the bottom of a document's Key terms page). It reaches the DB rows (cascade),
the original file, LangGraph checkpoints (thread id = approval id), Langfuse traces, and the
audit log (entries kept, content replaced by a hash). Traces are found through a lineage
index: `trace_refs` (trace id → document id), written by `tracedStep` / `noteTrace` in
`src/server/privacy/lineage.ts` at every model call that carries document text. The receipt
(counts per store) is shown on the matter page and stored as the `document.erased` audit entry.

## M9: cost and latency

`pnpm eval:cost --workload` runs a controlled workload (6 CUAD contracts re-ingested and
extracted, 3 DORA reviews, 40 questions) and reads every observation back from Langfuse:
cost per document and per question, tokens per stage × model, latency p50/p95 per answer
stage, prompt-cache share, and a back-of-the-envelope for a 25k-token contract.
`--since <ISO>` reports on whatever ran since then. Reports: `evals/results/cost-*.md`
(`cost-2026-11-30-baseline.md` is before the changes below).

- Jev calls are Langfuse generations with tokens and cost (`src/server/cost.ts`, price from
  docs.typesafe.ai/models). OpenAI calls are priced by Langfuse.
- Citations: Jev selects the supporting source sentence (`src/server/answer/select-quotes.ts`)
  instead of a second gpt call copying a quote. `CITATION_MODE=llm` switches back.
- Answer cache (`src/server/answer/cache.ts`, table `answer_cache`, RLS): keyed by pipeline
  version, normalised question, scope and the version of every document in scope. The Ask
  route replays a hit (still audited); erasure deletes rows that list the document.
- `CONTEXT_MIN_RELEVANCE=0.3` drops retrieved chunks Jev scores below 0.3 (keeps the top 2).
  Off by default.

## M10: clause graph (Postgres)

`clause_edges` (RLS, cascades from chunks) holds three edge types inside a contract:
`references` ("as set out in Section 4.3"), `excepts` (one provision limits or carves out
of another; rule-found, Jev-confirmed) and `defines` (a clause uses a defined term).
Built by `src/server/graph/build.ts`: a step of the extraction job for new uploads, or
`pnpm graph:build [--show N]` for the corpus.

Graph expansion adds up to 4 graph neighbours of the top re-ranked chunks to the
answer context, labelled with their relation (`src/server/graph/expand.ts`). On by
default since M11 step 0; `GRAPH_EXPANSION=0` switches it off. A citation guard
(`src/server/answer/citation-guard.ts`) removes an unverified marker of a graph-added
source when the same sentence already has a verified citation; a graph marker that is
a sentence's only citation stays and shows as unverified.

| Eval | Command |
|---|---|
| edge precision | `pnpm tsx evals/sample-edges.ts --score` (labels in `evals/golden/edges-sample.jsonl`) |
| targeted questions | `pnpm eval:answers --set graph [--label x]` (`evals/golden/answers-graph.jsonl`; `GRAPH_EXPANSION=0` for the off arm) |
| walls | `pnpm test:security` section H: expansion never follows an edge out of the user's matters |
| citation guard | `pnpm test:security` section H2: a marker is only removed where a verified one still supports the sentence |

## M11: matter context

Step 1, document profiles (`document_profiles`, RLS): what each document is, who the
parties are (legal name, defined term, aliases, side), its outline, parts it refers to
but doesn't contain, and, for a regulation, the actors it defines. Built by
`src/server/profile/build.ts`: code for the outline, missing parts and aliases; one LLM
call that may only copy text (code finds every string and keeps its offsets); Jev for
party sides and for which defined terms name an actor. New uploads get it from the
`profile-document` job; `pnpm profile:build [--only x] [--show]` for existing documents.
Shown on the document page.

Step 3, question analysis (`src/server/answer/analyse.ts`, stage `question-analysis`
before retrieval): which party the question is about (names found by code, Jev when
several or none are named) and its type (lookup / obligation of a party / applicability /
calculation / comparison, Jev). The retrieval query gets each party's defined term next
to its name ("Nimbus (the Supplier)"). Parties come only from documents the user may see.

Step 4, absence (`src/server/answer/absence.ts`) and matter context (`context.ts`): when
search finds nothing for a lookup or a party's obligation, Jev scores every clause of the
contract(s) the question is about, with its own question: does the clause deal with the
subject at all, even by pointing elsewhere? Every clause below 0.3 gives the verdict
`verified_absent` ("No clause in X addresses Y (checked all N parts …)", plus parts the
document refers to but doesn't contain); clauses at 0.3 or above are read by the model
and flagged for review. No sweep when the question names a regulation in scope. The answer prompt gets a `<matter_context>` header with each
document's parties and the names it uses for them.

Step 2, party roles (`party_roles`, `src/server/profile/roles.ts`): Jev judges, from the
contract's preamble, which actors of a regulation in the same matter each party is
("Nimbus Hosting GmbH is an ICT third-party service provider, Art. 3(19)"). p >= 0.7 is used
in answers while proposed; lawyers confirm or reject on the matter page. For applicability
questions, or questions that name the regulation, the answer gets the role's definition,
the contract preamble, and the regulation's provisions on the subject (a topic check over
the whole regulation) as sources (`src/server/answer/role-sources.ts`). `pnpm roles:build`.

Amendments and playbooks: an amendment's profile says which agreement it amends and which
clauses it changes; `src/server/profile/links.ts` links it (Jev) to that agreement in the same
matter, the graph gets "amended by" edges into the base's clauses, and answers apply the
amendment where the two differ. `pnpm seed:amendment` creates a test matter with the Nimbus
agreement and a First Amendment. A playbook's profile says which side it protects; a review
states which party "we" are and warns when the playbook protects the other side
(`src/server/review/perspective.ts`).

Calculation step (`src/server/answer/calculate.ts`): when Jev, looking at the sources, says the
answer has to be worked out, the model plans the calculation (inputs copied from sources or the
question, an expression or date steps), code checks every input and computes, and the result is
added as a source the answer cites. Dates: calendar arithmetic, month ends kept.

Requirement-by-requirement comparison (`src/server/answer/requirements.ts`, behind `COMPARISON=1`,
off by default): for "does the contract meet regulation X?" questions, the regulation's items on
the subject are matched to contract clauses and judged one by one (Jev), and the table is added
as a source. Inconclusive on `pnpm eval:context --set comparison` (with: 3, 3 of 8; without: 5, 4, 2, 2),
so off until a bigger lawyer-labelled set decides.

Arm B (eval only): `src/server/answer/tool-loop.ts` gives the model the same capabilities as
tools (matter context, search, read section, outline, whole-document check, calculate) in a
loop of at most 6 steps, with the same wall, citation verification and absence rule. Measured
against the fixed pipeline it was not better and took about twice as long; the chat route keeps
the fixed pipeline. Run it with `--arm tools`.

| Eval | Command |
|---|---|
| parties vs CUAD labels | `pnpm tsx evals/run-profiles.ts` |
| two judges on the same answers | `pnpm eval:context --judges gpt-5.4,gpt-5.5` (agreement and disagreements in the results file) |
| tool loop (arm B) vs fixed | `pnpm eval:context --arm tools`, `pnpm eval:answers --arm tools` |
| amendments (7) | `pnpm eval:context --set amendment` (after `pnpm seed:amendment`) |
| absence vs controls | `pnpm eval:answers --set absence` (`evals/golden/answers-absence.jsonl`; FALSE ABSENCE must be 0) |
| context set (30: alias, absence, controls, applicability, contract × regulation, calculation) | `pnpm eval:context [--label x]`; `MATTER_CONTEXT=0` for the pre-M11 arm (`evals/golden/answers-context.jsonl`) |
| question analysis (type, subject, retrieval effect) | `pnpm tsx evals/run-analysis.ts` (`evals/golden/question-analysis.jsonl`) |
| walls | `pnpm test:security` sections I, J and K: no party, role or tool result from a walled matter; `calculate` only does arithmetic |
