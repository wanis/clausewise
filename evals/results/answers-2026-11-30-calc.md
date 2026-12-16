# answers eval 2026-11-30 (f8cb4b2, uncommitted changes)

68 questions: 53 answerable, 15 unanswerable. Answer model gpt-5.4-mini; judge gpt-5.4 (judge-v1, not yet human-calibrated).

| metric | value | n |
|---|---|---|
| Abstention accuracy (answer vs not-found correct) | 85% | 68 |
| False abstention (answerable, said not found) | 8% | 53 |
| False answer (unanswerable, answered anyway) | 40% | 15 |
|   … excluding disputed labels (label-disputes.jsonl) | 10% | 10 |
| Absence answer (unanswerable, said no clause addresses it) | 33% | 15 |
| FALSE ABSENCE (answerable, said no clause addresses it) | 4% | 53 |
|   … excluding disputed labels | 0% | 51 |
| Citation precision (verified / all markers) | 89% | 93 |
| Evidence hit (CUAD: verified citation contains the labelled span) | 93% | 44 |
| Faithfulness (judge, 0-1) | 0.95 | 49 |
| Correct / incomplete / incorrect (judge) | 67% / 24% / 8% | 49 |
| Multi-part questions fully correct (judge) | 67% | 3 |
| Latency p50 / p95 (end to end, no streaming) | 2233 / 3497 ms | 68 |
| Model input tokens per answer (answer + quotes) | 3652 | 55 |

## Cases to look at

| id | verdict | expected | disputed | judge | note |
|---|---|---|---|---|---|
| expiration-date--0 | partially_verified | answer |  | mostly_supported, incomplete | The reference evidence only supports that the agreement continues for one year following the Launch Date unless earlier terminated as provided in the agreement. |
| renewal-term--0 | verified | answer |  | partly_supported, incorrect | If neither party gives notice of renewal, the term is automatically renewed for another one (1) year.; A party that wants to renew must give notice “no less tha |
| notice-period-to-terminate-renewal--0 | verified | answer |  | all_supported, incorrect | The answer reverses the effect of the notice. The agreement requires notice at least 30 days before expiration if a party wishes to renew; if no such notice is  |
| termination-for-convenience--0-none | verified | not found | label disputed |  |  |
| notice-period-to-terminate-renewal--1-none | verified | not found |  |  |  |
| termination-for-convenience--1 | partially_verified | answer |  | mostly_supported, correct | The answer omits that termination without cause is 'without liability' except that the Recipient remains liable for payment for services rendered and reimbursem |
| anti-assignment--1 | verified | answer |  | all_supported, incomplete | The answer correctly states that Provider cannot transfer the agreement without Recipient’s prior written approval and notes Recipient may assign its rights to  |
| minimum-commitment--2 | not_found | answer |  |  |  |
| audit-rights--3 | verified | answer |  | all_supported, incomplete | The answer correctly states that PivX may inspect and audit Detto’s books and records, and that the cited source does not give Detto a reciprocal books-and-reco |
| exclusivity--3 | partially_verified | answer |  | mostly_supported, correct | It does not otherwise state that either party must deal exclusively with the other. [1][3] |
| license-grant--3 | verified | answer |  | all_supported, incomplete | The answer omits that, during the term of the agreement, Detto also has the right to use and reproduce the Trademarks in connection with its marketing, advertis |
| post-termination-services--4 | verified | answer |  | all_supported, incomplete | The answer omits that these post-termination consequences apply only in the specified scenario: if ADMA’s FDA Warning Letter compliance status is escalated and  |
| cap-on-liability--4 | verified | answer |  | mostly_supported, incomplete | The answer omits that Section 6.5 also limits types of damages recoverable (no incidental, indirect, special, consequential, or punitive damages), includes an e |
| license-grant--5-none | verified | not found | label disputed |  |  |
| ip-ownership-assignment--5 | verified | answer |  | mostly_supported, incorrect | The answer omits that, according to the reference evidence, the Manufacturer appointed the Customer as the copyright holder of the English and Chinese versions  |
| warranty-duration--5 | verified_absent | answer | label disputed |  |  |
| expiration-date--5 | verified | answer |  | mostly_supported, incomplete | The reference evidence only supports that the agreement is for a term of ten (10) years. The answer adds renewal and termination mechanics instead of directly s |
| expiration-date--6 | verified | answer |  | all_supported, incomplete | The reference evidence only supports that the agreement is in effect for three years from the Effective Date unless terminated earlier. The answer adds renewal  |
| termination-for-convenience--8-none | verified | not found | label disputed |  |  |
| exclusivity--8 | partially_verified | answer |  | all_supported, incomplete | The answer does not clearly state the bottom-line exclusivity conclusion reflected in the reference evidence: this was an exclusive agency arrangement, at least |
| non-compete--8 | verified | answer |  | all_supported, incomplete | The answer adds the SC&W strategic-marketing restriction, but the reference evidence supports only the agency non-compete: Agency may not sell competing profess |
| cap-on-liability--9 | verified_absent | answer | label disputed |  |  |
| exclusivity--10-none | verified | not found | label disputed |  |  |
| non-compete--10 | partially_verified | answer |  | mostly_supported, incomplete | The answer should more directly state that the agreement imposes a target-specific exclusivity restriction on OntoChem and its affiliates during the term, and t |
| ip-ownership-assignment--10 | partially_verified | answer |  | all_supported, incomplete | The answer omits the agreement’s exception for a Terminated Scaffold: if a Lead Scaffold becomes a “Terminated Scaffold” under Section 4.3, Anixa must assign to |
| warranty-duration--11 | not_found | answer |  |  |  |
| nimbus-liability-cap | verified | answer |  | mostly_supported, incorrect | The answer conflates the liability cap in clause 7.2 with the separate exclusion of indirect/consequential loss in clause 7.3. The reference says the cap is the |
| nimbus-tlpt | verified | not found | label disputed |  |  |
