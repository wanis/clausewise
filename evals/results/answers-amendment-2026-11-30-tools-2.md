# answers-amendment eval 2026-11-30 (9784b11, uncommitted changes)

Arm tools, M11 layers on, graph on.

Good outcomes 2/7 · FALSE ABSENCE 1 · incorrect 1 · citation precision 75% (8 markers) · p50/p95 4734/6468 ms · 3716 LLM input tokens/answer · 3 steps

| outcome | n | share |
|---|---|---|
| correct | 2 | 29% |
| absent | 0 | 0% |
| says not stated | 0 | 0% |
| incomplete | 2 | 29% |
| incorrect | 1 | 14% |
| not found | 0 | 0% |
| unsupported | 1 | 14% |
| FALSE ABSENCE | 1 | 14% |

| category | n | good | outcomes |
|---|---|---|---|
| amendment | 5 | 2 | correct 2, incomplete 2, unsupported 1 |
| amendment (base document scope) | 2 | 0 | incorrect 1, FALSE ABSENCE 1 |

## Every case

| id | outcome | verdict | type | subject | tools | note |
|---|---|---|---|---|---|---|
| amend-insurance | correct | verified |  |  | matter_context search(D1) search(D2) |  |
| amend-cap | incomplete | verified |  |  | matter_context search(D1) search(D2) search(D1) search(D2) | It omits that the cap applies per contract year and is subject to the unlimited liabilities in clause 7.1. |
| amend-incident | correct | partially_verified |  |  | matter_context search(D1) search(D2) search(D1) search(D2) | "and the amendment applies" is not fully supported by the cited sources as stated, because source 3 only says the amendment takes effect on 1 September 2026 and |
| amend-what-changed | unsupported | unsupported |  |  | matter_context |  |
| amend-unchanged-data | incomplete | verified |  |  | matter_context search(D1) search(D2) check_whole_document(D1) check_whole_document(D2) | The answer correctly states the permitted storage locations, but it omits the clause 5.1 requirement that Nimbus must give at least 30 days’ notice of any inten |
| amend-base-scope-insurance | FALSE ABSENCE | verified_absent |  |  | matter_context search(D1) outline(D1) check_whole_document(D1) |  |
| amend-base-scope-incident | incorrect | verified |  |  | matter_context search(D1) | The answer omits that clause 5.3 was amended by the First Amendment, replacing four (4) hours with two (2) hours. The correct answer is that Nimbus must report  |
