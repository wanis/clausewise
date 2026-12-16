# answers-graph eval 2026-11-30 (dae373e, uncommitted changes)

10 questions: 10 answerable, 0 unanswerable. Answer model gpt-5.4-mini; judge gpt-5.4 (judge-v1, not yet human-calibrated).

| metric | value | n |
|---|---|---|
| Abstention accuracy (answer vs not-found correct) | 100% | 10 |
| False abstention (answerable, said not found) | 0% | 10 |
| False answer (unanswerable, answered anyway) | 0% | 0 |
|   … excluding disputed labels (label-disputes.jsonl) | 0% | 0 |
| Citation precision (verified / all markers) | 86% | 22 |
| Evidence hit (CUAD: verified citation contains the labelled span) | 0% | 0 |
| Faithfulness (judge, 0-1) | 0.85 | 10 |
| Correct / incomplete / incorrect (judge) | 70% / 10% / 20% | 10 |
| Multi-part questions fully correct (judge) | 100% | 1 |
| Latency p50 / p95 (end to end, no streaming) | 2243 / 2780 ms | 10 |
| Model input tokens per answer (answer + quotes) | 3379 | 10 |

## Cases to look at

| id | verdict | expected | disputed | judge | note |
|---|---|---|---|---|---|
| graph-nimbus-data-location-liability | partially_verified | answer |  | mostly_supported, correct | The statement that the cited support comes from sources [11] and [10]; only sources 1–5 are provided, so those citations are unsupported as presented. |
| graph-nimbus-confidentiality-loss | partially_verified | answer |  | mostly_supported, incomplete | It omits that, according to the reference, the clause 7.2 aggregate cap still applies even though clause 7.3’s exclusion does not. |
| graph-apollo-confidentiality-damages | verified | answer |  | all_supported, incorrect | The answer should say that lost profits are not barred by the limitation-of-liability clause for breaches of Article 9, because Section 8.4 expressly exempts br |
| graph-pivx-indemnity-cap | verified | answer |  | unsupported, incorrect | Yes, it is capped by Section 4.3’s liability limitation.; The sources do not state any separate cap specifically for that indemnity beyond Section 4.3. |
