# answers-graph eval 2026-11-30 (33fa221, uncommitted changes)

10 questions: 10 answerable, 0 unanswerable. Answer model gpt-5.4-mini; judge gpt-5.4 (judge-v1, not yet human-calibrated).

| metric | value | n |
|---|---|---|
| Abstention accuracy (answer vs not-found correct) | 100% | 10 |
| False abstention (answerable, said not found) | 0% | 10 |
| False answer (unanswerable, answered anyway) | 0% | 0 |
|   … excluding disputed labels (label-disputes.jsonl) | 0% | 0 |
| Citation precision (verified / all markers) | 95% | 20 |
| Evidence hit (CUAD: verified citation contains the labelled span) | 0% | 0 |
| Faithfulness (judge, 0-1) | 0.92 | 10 |
| Correct / incomplete / incorrect (judge) | 70% / 10% / 20% | 10 |
| Multi-part questions fully correct (judge) | 100% | 1 |
| Latency p50 / p95 (end to end, no streaming) | 2165 / 2528 ms | 10 |
| Model input tokens per answer (answer + quotes) | 3424 | 10 |

## Cases to look at

| id | verdict | expected | disputed | judge | note |
|---|---|---|---|---|---|
| graph-nimbus-confidentiality-loss | partially_verified | answer |  | all_supported, incomplete | It omits that, although clause 7.3’s exclusion for indirect/consequential loss including lost profits does not apply to confidentiality breaches, the clause 7.2 |
| graph-apollo-confidentiality-damages | verified | answer |  | mostly_supported, incorrect | It omits the key point that the limitation of liability expressly carves out breaches or violations of Article 9, so lost profits are not barred for a breach of |
| graph-pivx-indemnity-cap | verified | answer |  | partly_supported, incorrect | The answer should state that the IP infringement indemnity in Section 4.2 is not subject to the Section 4.3 liability cap, because Section 4.3 expressly exclude |
