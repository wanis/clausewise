# answers-comparison eval 2026-11-30 (84b8aa0, uncommitted changes)

Arm fixed, M11 layers on, graph on.

Good outcomes 2/8 · FALSE ABSENCE 0 · incorrect 3 · citation precision 92% (26 markers) · p50/p95 3660/3870 ms · 4021 LLM input tokens/answer · 1 steps

| outcome | n | share |
|---|---|---|
| correct | 2 | 25% |
| absent | 0 | 0% |
| says not stated | 0 | 0% |
| incomplete | 3 | 38% |
| incorrect | 3 | 38% |
| not found | 0 | 0% |
| unsupported | 0 | 0% |
| FALSE ABSENCE | 0 | 0% |

| category | n | good | outcomes |
|---|---|---|---|
| comparison | 8 | 2 | correct 2, incomplete 3, incorrect 3 |

## Judges on the same answers

- gpt-5.4: good 2/8, correct 2, incomplete 3, incorrect 3
- gpt-5.5: good 3/8, correct 3, incomplete 2, incorrect 3
- agree on 7/8 judged answers

| id | gpt-5.4 | gpt-5.5 |
|---|---|---|
| cmp-supervisor-access | incomplete | correct |

## Every case

| id | outcome | verdict | type | subject | tools | note |
|---|---|---|---|---|---|---|
| cmp-supervisor-access | incomplete | verified | comparison |  |  | The answer should more clearly conclude that the agreement largely does give the supervisor-access DORA requires: clause 6.1 provides unrestricted access, inspe |
| cmp-exit | incomplete | verified | applicability |  |  | The reference says the exit terms largely do meet DORA: clause 8.3 provides up to 12 months’ transition assistance and data return/deletion, matching DORA’s man |
| cmp-data-location | correct | partially_verified | applicability |  |  | "What DORA also says, but the sources do not show here, is whether every other required contractual element in Article 30 is covered." |
| cmp-incident-assistance | incorrect | verified | applicability |  |  | The agreement matches DORA’s minimum requirement that the ICT third-party service provider assist the financial entity at no additional cost, or at a cost deter |
| cmp-contingency-security | correct | verified | applicability |  |  |  |
| cmp-tlpt | incorrect | verified | applicability |  |  | The reference states the agreement does not meet DORA because it has no TLPT clause. The answer instead says it cannot confirm compliance from the excerpts, rat |
| cmp-subcontracting | incorrect | verified | applicability |  |  | The reference says the answer should be yes on the subcontracting point asked: DORA Art. 30(2)(a) requires the contract to state whether subcontracting is permi |
| cmp-termination | incomplete | partially_verified | applicability |  |  | The answer correctly matches clause 8.2 to DORA Art. 28(7) and notes uncertainty about Art. 30(2)(h), but it omits the reference evidence that the agreement als |
