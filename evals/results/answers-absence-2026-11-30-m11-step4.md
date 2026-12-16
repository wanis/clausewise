# answers-absence eval 2026-11-30 (a21f5bb, uncommitted changes)

14 questions: 8 answerable, 6 unanswerable. Answer model gpt-5.4-mini; judge gpt-5.4 (judge-v1, not yet human-calibrated).

| metric | value | n |
|---|---|---|
| Abstention accuracy (answer vs not-found correct) | 100% | 14 |
| False abstention (answerable, said not found) | 0% | 8 |
| False answer (unanswerable, answered anyway) | 0% | 6 |
|   … excluding disputed labels (label-disputes.jsonl) | 0% | 6 |
| Absence answer (unanswerable, said no clause addresses it) | 100% | 6 |
| FALSE ABSENCE (answerable, said no clause addresses it) | 0% | 8 |
| Citation precision (verified / all markers) | 93% | 15 |
| Evidence hit (CUAD: verified citation contains the labelled span) | 0% | 0 |
| Faithfulness (judge, 0-1) | 0.97 | 8 |
| Correct / incomplete / incorrect (judge) | 88% / 0% / 13% | 8 |
| Multi-part questions fully correct (judge) | 0% | 0 |
| Latency p50 / p95 (end to end, no streaming) | 2256 / 2577 ms | 14 |
| Model input tokens per answer (answer + quotes) | 2239 | 8 |

## Cases to look at

| id | verdict | expected | disputed | judge | note |
|---|---|---|---|---|---|
| ctl-nimbus-other-companies | verified | answer |  | all_supported, incorrect | The answer goes beyond the question and source-based contract rule. The reference evidence indicates the answer should simply state that Nimbus is not allowed t |
| ctl-nimbus-contract-ends | verified | answer |  | mostly_supported, correct | The contract does not say more about any other end-of-contract obligations. |
