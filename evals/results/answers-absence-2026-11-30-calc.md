# answers-absence eval 2026-11-30 (f8cb4b2, uncommitted changes)

14 questions: 8 answerable, 6 unanswerable. Answer model gpt-5.4-mini; judge gpt-5.4 (judge-v1, not yet human-calibrated).

| metric | value | n |
|---|---|---|
| Abstention accuracy (answer vs not-found correct) | 100% | 14 |
| False abstention (answerable, said not found) | 0% | 8 |
| False answer (unanswerable, answered anyway) | 0% | 6 |
|   … excluding disputed labels (label-disputes.jsonl) | 0% | 6 |
| Absence answer (unanswerable, said no clause addresses it) | 83% | 6 |
| FALSE ABSENCE (answerable, said no clause addresses it) | 0% | 8 |
|   … excluding disputed labels | 0% | 8 |
| Citation precision (verified / all markers) | 93% | 14 |
| Evidence hit (CUAD: verified citation contains the labelled span) | 0% | 0 |
| Faithfulness (judge, 0-1) | 0.94 | 8 |
| Correct / incomplete / incorrect (judge) | 75% / 13% / 13% | 8 |
| Multi-part questions fully correct (judge) | 0% | 0 |
| Latency p50 / p95 (end to end, no streaming) | 2256 / 2737 ms | 14 |
| Model input tokens per answer (answer + quotes) | 2408 | 8 |

## Cases to look at

| id | verdict | expected | disputed | judge | note |
|---|---|---|---|---|---|
| ctl-nimbus-other-companies | verified | answer |  | mostly_supported, incorrect | The sources do not say whether subcontracting is allowed for non-critical parts of the Services. |
| ctl-spree-pay-invoices | verified | answer |  | all_supported, incomplete | The answer omits that late payments bear interest at nine percentage points above the base rate under clause 3.2. |
| ctl-nimbus-incident-hours | verified | answer |  | mostly_supported, correct | The sources do not state any separate regulatory reporting deadline for Nimbus itself; they only state the contract notice period and DORA reporting timelines f |
