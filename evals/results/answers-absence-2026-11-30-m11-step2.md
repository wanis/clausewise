# answers-absence eval 2026-11-30 (50f4033, uncommitted changes)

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
| Citation precision (verified / all markers) | 100% | 13 |
| Evidence hit (CUAD: verified citation contains the labelled span) | 0% | 0 |
| Faithfulness (judge, 0-1) | 0.91 | 8 |
| Correct / incomplete / incorrect (judge) | 75% / 13% / 13% | 8 |
| Multi-part questions fully correct (judge) | 0% | 0 |
| Latency p50 / p95 (end to end, no streaming) | 2251 / 2667 ms | 14 |
| Model input tokens per answer (answer + quotes) | 2447 | 8 |

## Cases to look at

| id | verdict | expected | disputed | judge | note |
|---|---|---|---|---|---|
| ctl-nimbus-secret | verified | answer |  | mostly_supported, correct | The contract does not say more about secrecy duties beyond clause 9. |
| ctl-nimbus-other-companies | verified | answer |  | mostly_supported, incorrect | The reference answer is narrower: Nimbus may not subcontract any part of the Services supporting critical or important functions without the Customer’s prior wr |
| ctl-nimbus-contract-ends | verified | answer |  | mostly_supported, correct | The answer states that DORA also requires provisions for access, recovery and return of data on termination, but source [3] was not provided among the cited sou |
| ctl-spree-pay-invoices | verified | answer |  | all_supported, incomplete | It omits that late payments bear interest at nine percentage points above the base rate under clause 3.2. |
