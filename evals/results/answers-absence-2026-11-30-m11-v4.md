# answers-absence eval 2026-11-30 (6d27871, uncommitted changes)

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
| Citation precision (verified / all markers) | 84% | 19 |
| Evidence hit (CUAD: verified citation contains the labelled span) | 0% | 0 |
| Faithfulness (judge, 0-1) | 0.94 | 8 |
| Correct / incomplete / incorrect (judge) | 100% / 0% / 0% | 8 |
| Multi-part questions fully correct (judge) | 0% | 0 |
| Latency p50 / p95 (end to end, no streaming) | 2281 / 2570 ms | 14 |
| Model input tokens per answer (answer + quotes) | 2286 | 8 |

## Cases to look at

| id | verdict | expected | disputed | judge | note |
|---|---|---|---|---|---|
| ctl-nimbus-contract-ends | verified | answer |  | mostly_supported, correct | The contract also says the Customer may terminate immediately in certain cases, but the sources do not state any additional end-of-contract obligations beyond t |
| ctl-nimbus-prices-up | verified | answer |  | mostly_supported, correct | The Customer pays the fees set out in Schedule 2, which are “EUR 18,500 per month” for the base platform fee and “EUR 2,100 per cluster per month” for managed d |
