# answers eval 2026-11-30 (50f4033, uncommitted changes)

68 questions: 53 answerable, 15 unanswerable. Answer model gpt-5.4-mini; judge gpt-5.4 (judge-v1, not yet human-calibrated).

| metric | value | n |
|---|---|---|
| Abstention accuracy (answer vs not-found correct) | 87% | 68 |
| False abstention (answerable, said not found) | 6% | 53 |
| False answer (unanswerable, answered anyway) | 40% | 15 |
|   … excluding disputed labels (label-disputes.jsonl) | 10% | 10 |
| Absence answer (unanswerable, said no clause addresses it) | 40% | 15 |
| FALSE ABSENCE (answerable, said no clause addresses it) | 2% | 53 |
|   … excluding disputed labels | 0% | 51 |
| Citation precision (verified / all markers) | 97% | 93 |
| Evidence hit (CUAD: verified citation contains the labelled span) | 96% | 45 |
| Faithfulness (judge, 0-1) | 0.96 | 50 |
| Correct / incomplete / incorrect (judge) | 80% / 12% / 8% | 50 |
| Multi-part questions fully correct (judge) | 100% | 3 |
| Latency p50 / p95 (end to end, no streaming) | 2419 / 2908 ms | 68 |
| Model input tokens per answer (answer + quotes) | 3454 | 56 |

## Cases to look at

| id | verdict | expected | disputed | judge | note |
|---|---|---|---|---|---|
| expiration-date--0 | verified | answer |  | mostly_supported, incomplete | The reference answer is simply that the agreement continues for one year following the Launch Date unless earlier terminated as provided. The response adds term |
| renewal-term--0 | verified | answer |  | mostly_supported, incorrect | A party that wants to renew must give notice “no less than thirty (30) days before the expiration of the term then in effect” |
| notice-period-to-terminate-renewal--0 | verified | answer |  | all_supported, incorrect | The answer reverses the question. The question asks how much notice is needed to stop automatic renewal. Under the clause, if either party does not give notice  |
| termination-for-convenience--0-none | verified | not found | label disputed |  |  |
| anti-assignment--1 | verified | answer |  | mostly_supported, incomplete | The answer omits that the cited contract language only expressly restricts the Provider’s transfer rights; it does not state a general rule on whether the Recip |
| change-of-control--2-none | verified | not found |  |  |  |
| minimum-commitment--2 | not_found | answer |  |  |  |
| exclusivity--3 | partially_verified | answer |  | mostly_supported, correct | The answer says the agreement 'does not state an exclusive dealing obligation,' but the cited sources do not expressly discuss exclusive dealing generally; they |
| warranty-duration--3 | verified | answer |  | all_supported, incorrect | The answer should state that the warranty lasts 30 days following delivery to Detto, as shown in the reference. It instead adds an unsupported distinction about |
| post-termination-services--4 | verified | answer |  | mostly_supported, correct | They also say the Agreement’s other terms remain in force except as superseded by Amendment #3, but they do not specify any broader post-termination obligations |
| liquidated-damages--4 | verified | answer |  | all_supported, incomplete | The answer correctly identifies the two fixed liquidated-damages provisions, but it adds discussion of the limitation-of-liability clause, consequential-damages |
| license-grant--5-none | verified | not found | label disputed |  |  |
| ip-ownership-assignment--5 | verified | answer |  | all_supported, incorrect | The answer omits that, according to the reference evidence, the Manufacturer appointed the Customer as the copyright holder of both the English and Chinese vers |
| warranty-duration--5 | verified_absent | answer | label disputed |  |  |
| expiration-date--5 | verified | answer |  | all_supported, incomplete | The reference evidence only supports that the agreement is for a term of ten (10) years. The answer adds renewal and termination details instead of directly and |
| expiration-date--6 | verified | answer |  | all_supported, incomplete | The answer adds the possible automatic two-year extension, but the reference evidence only supports that the agreement is in effect for three years from the Eff |
| termination-for-convenience--8-none | verified | not found | label disputed |  |  |
| cap-on-liability--9 | not_found | answer | label disputed |  |  |
| exclusivity--10-none | verified | not found | label disputed |  |  |
| ip-ownership-assignment--10 | partially_verified | answer |  | all_supported, incomplete | The answer omits the agreement’s carve-back for a Terminated Scaffold: although Lead Scaffold inventions are generally owned by Anixa, if a Lead Scaffold become |
| expiration-date--11 | verified | answer |  | mostly_supported, correct | The answer says the other party must remove itself from bankruptcy, insolvency, reorganization, liquidation, or receivership proceedings within 'ten (90) days,' |
| nimbus-liability-cap | verified | answer |  | mostly_supported, correct | It also does not apply to indirect or consequential loss, including loss of profits, where that loss arises from a breach of clause 9 (Confidentiality) or claus |
| nimbus-tlpt | verified | not found | label disputed |  |  |
