# answers-amendment eval 2026-11-30 (9784b11, uncommitted changes)

Arm tools, M11 layers on, graph on.

Good outcomes 2/7 · FALSE ABSENCE 0 · incorrect 2 · citation precision 78% (9 markers) · p50/p95 4419/4687 ms · 3445 LLM input tokens/answer · 2.9 steps

| outcome | n | share |
|---|---|---|
| correct | 2 | 29% |
| absent | 0 | 0% |
| says not stated | 0 | 0% |
| incomplete | 2 | 29% |
| incorrect | 2 | 29% |
| not found | 0 | 0% |
| unsupported | 1 | 14% |
| FALSE ABSENCE | 0 | 0% |

| category | n | good | outcomes |
|---|---|---|---|
| amendment | 5 | 1 | correct 1, incomplete 2, incorrect 1, unsupported 1 |
| amendment (base document scope) | 2 | 1 | correct 1, incorrect 1 |

## Every case

| id | outcome | verdict | type | subject | tools | note |
|---|---|---|---|---|---|---|
| amend-insurance | incomplete | verified |  |  | matter_context search(D1) search(D2) | The answer omits that Nimbus/Supplier must provide the Customer with a certificate of insurance on request. |
| amend-cap | correct | verified |  |  | matter_context search(D1) search(D2) search(D1) search(D2) |  |
| amend-incident | incorrect | verified |  |  | matter_context search(D1) | The answer relies on the pre-amendment clause. The reference says clause 5.3 was amended by the First Amendment to require notice without undue delay and in any |
| amend-what-changed | unsupported | unsupported |  |  | matter_context |  |
| amend-unchanged-data | incomplete | verified |  |  | matter_context search(D1) search(D1) | The answer correctly states that Nimbus may store and process Spree’s data only in EU data centres in Frankfurt am Main and Amsterdam, but it omits the clause 5 |
| amend-base-scope-insurance | correct | verified |  |  | matter_context search(D1) search(D2) |  |
| amend-base-scope-incident | incorrect | partially_verified |  |  | matter_context search(D1) search(D2) search(D1) search(D2) | The reference only supports that clause 5.3's reporting deadline was changed from four hours to two hours by the First Amendment. The answer adds 'without undue |
