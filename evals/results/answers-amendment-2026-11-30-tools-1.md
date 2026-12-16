# answers-amendment eval 2026-11-30 (9784b11, uncommitted changes)

Arm tools, M11 layers on, graph on.

Good outcomes 1/7 · FALSE ABSENCE 1 · incorrect 1 · citation precision 80% (5 markers) · p50/p95 5222/7870 ms · 4235 LLM input tokens/answer · 3.4 steps

| outcome | n | share |
|---|---|---|
| correct | 1 | 14% |
| absent | 0 | 0% |
| says not stated | 0 | 0% |
| incomplete | 2 | 29% |
| incorrect | 1 | 14% |
| not found | 1 | 14% |
| unsupported | 1 | 14% |
| FALSE ABSENCE | 1 | 14% |

| category | n | good | outcomes |
|---|---|---|---|
| amendment | 5 | 1 | correct 1, incomplete 2, not found 1, unsupported 1 |
| amendment (base document scope) | 2 | 0 | incorrect 1, FALSE ABSENCE 1 |

## Every case

| id | outcome | verdict | type | subject | tools | note |
|---|---|---|---|---|---|---|
| amend-insurance | correct | verified |  |  | matter_context search(D1) search(D2) outline(D1) outline(D2) |  |
| amend-cap | incomplete | verified |  |  | matter_context search(D2) search(D1) | It omits that the cap is expressly subject to clause 7.1's unlimited liabilities. |
| amend-incident | not found | not_found |  |  | matter_context search(D1) read_section(D2 7.2) read_section(D2 7.4) read_section(D2 5.3) read_section(D1 5.3) |  |
| amend-what-changed | unsupported | unsupported |  |  | matter_context |  |
| amend-unchanged-data | incomplete | verified |  |  | matter_context search(D1) search(D1) search(D1) | It omits that Nimbus must give at least 30 days’ advance notice of any intended change of processing location. |
| amend-base-scope-insurance | FALSE ABSENCE | verified_absent |  |  | matter_context search(D1) search(D1) check_whole_document(D1) |  |
| amend-base-scope-incident | incorrect | verified |  |  | matter_context search(D1) search(D1) check_whole_document(D1) | The answer relies on the original clause 5.3, but the reference shows that the First Amendment changed the deadline from four hours to two hours. It therefore m |
