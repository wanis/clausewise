# answers-amendment eval 2026-11-30 (9784b11, uncommitted changes)

Arm tools, M11 layers on, graph on.

Good outcomes 4/7 · FALSE ABSENCE 0 · incorrect 0 · citation precision 90% (10 markers) · p50/p95 4609/4886 ms · 3656 LLM input tokens/answer · 2.9 steps

| outcome | n | share |
|---|---|---|
| correct | 4 | 57% |
| absent | 0 | 0% |
| says not stated | 0 | 0% |
| incomplete | 2 | 29% |
| incorrect | 0 | 0% |
| not found | 0 | 0% |
| unsupported | 1 | 14% |
| FALSE ABSENCE | 0 | 0% |

| category | n | good | outcomes |
|---|---|---|---|
| amendment | 5 | 2 | correct 2, incomplete 2, unsupported 1 |
| amendment (base document scope) | 2 | 2 | correct 2 |

## Every case

| id | outcome | verdict | type | subject | tools | note |
|---|---|---|---|---|---|---|
| amend-insurance | incomplete | verified |  |  | matter_context search(D1) search(D2) | It omits that Nimbus must provide the Customer with a certificate of insurance on request. |
| amend-cap | incomplete | verified |  |  | matter_context search(D1) search(D2) search(D1) search(D2) | It omits that the cap applies per contract year and is subject to the unlimited liabilities in clause 7.1. |
| amend-incident | correct | verified |  |  | matter_context search(D1) search(D2) search(D1) |  |
| amend-what-changed | unsupported | unsupported |  |  | matter_context |  |
| amend-unchanged-data | correct | verified |  |  | matter_context search(D1) search(D1) search(D1) |  |
| amend-base-scope-insurance | correct | verified |  |  | matter_context search(D1) search(D2) |  |
| amend-base-scope-incident | correct | verified |  |  | matter_context search(D1) search(D2) search(D1) search(D2) |  |
