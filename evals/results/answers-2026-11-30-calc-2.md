# answers eval 2026-11-30 (f8cb4b2, uncommitted changes)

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
| Citation precision (verified / all markers) | 100% | 86 |
| Evidence hit (CUAD: verified citation contains the labelled span) | 93% | 45 |
| Faithfulness (judge, 0-1) | 0.93 | 50 |
| Correct / incomplete / incorrect (judge) | 66% / 22% / 12% | 50 |
| Multi-part questions fully correct (judge) | 67% | 3 |
| Latency p50 / p95 (end to end, no streaming) | 2305 / 3737 ms | 68 |
| Model input tokens per answer (answer + quotes) | 3572 | 56 |

## Cases to look at

| id | verdict | expected | disputed | judge | note |
|---|---|---|---|---|---|
| expiration-date--0 | verified | answer |  | mostly_supported, incorrect | The reference evidence only supports that the agreement continues for one year following the Launch Date unless earlier terminated. The answer adds renewal and  |
| renewal-term--0 | verified | answer |  | mostly_supported, correct | The answer states notice must be given 'of renewal' at least thirty (30) days before expiration; the source says a party wishing to renew must give notice, and  |
| termination-for-convenience--0-none | verified | not found | label disputed |  |  |
| termination-for-convenience--1 | verified | answer |  | mostly_supported, correct | The answer states simply 'Yes' without noting the source's qualification that termination without cause is 'without liability except, in the case of the Recipie |
| anti-assignment--1 | verified | answer |  | partly_supported, incorrect | The reference only supports that Provider cannot assign, delegate, or transfer the agreement or its rights/interests/obligations without Recipient's prior writt |
| change-of-control--2-none | verified | not found |  |  |  |
| exclusivity--2 | verified | answer |  | all_supported, incomplete | The answer omits a material exclusivity provision in the reference evidence: CONSULTANT also grants ADAMS GOLF the exclusive right and license to use CONSULTANT |
| minimum-commitment--2 | not_found | answer |  |  |  |
| license-grant--3 | verified | answer |  | all_supported, incomplete | The answer omits that, during the term of the agreement, Detto also has the right to use and reproduce the Trademarks in connection with its marketing, advertis |
| warranty-duration--3 | verified | answer |  | all_supported, incomplete | The answer adds discussion of a separate conformity-to-documentation warranty instead of directly answering that the warranty lasts thirty (30) days following d |
| post-termination-services--4 | verified | answer |  | mostly_supported, incomplete | The key referenced post-termination obligation is that the remaining Source Plasma must be immediately returned to Sanofi Pasteur at ADMA's liability and expens |
| cap-on-liability--4 | verified | answer |  | mostly_supported, incomplete | The answer does not mention the additional limitation in the reference that all claims by Sanofi Pasteur for breach or default under the Agreement must be broug |
| license-grant--5-none | verified | not found | label disputed |  |  |
| ip-ownership-assignment--5 | verified | answer |  | mostly_supported, incorrect | The answer omits that the reference evidence states the Manufacturer appointed the Customer as the copyright holder of both the English and Chinese versions of  |
| warranty-duration--5 | verified_absent | answer | label disputed |  |  |
| expiration-date--5 | verified | answer |  | all_supported, incomplete | The answer omits that the agreement commences upon execution of the document. It also adds renewal/termination details rather than directly stating the agreemen |
| expiration-date--6 | verified | answer |  | all_supported, incorrect | The answer adds termination and renewal details, but the reference evidence only supports that the agreement is in effect for three years from the Effective Dat |
| cap-on-liability--7 | verified | answer |  | all_supported, incomplete | The answer correctly says there is no overall liability cap stated, but it omits the material limitation that Section 12.2 bars indirect, special, incidental, e |
| termination-for-convenience--8-none | verified | not found | label disputed |  |  |
| anti-assignment--8 | verified | answer |  | all_supported, incomplete | The answer does not directly state the full bottom line reflected in the reference: Agency may not assign the agreement without MICOA’s written permission. It a |
| non-compete--8 | verified | answer |  | all_supported, incomplete | The answer omits the exception in source 1: if a particular risk is submitted to MICOA and MICOA declines it, the Agency may search appropriate markets and plac |
| exclusivity--10-none | verified | not found | label disputed |  |  |
| non-compete--10 | verified | answer |  | mostly_supported, incomplete | The answer focuses on OntoChem's restrictions, but the reference evidence only supports the target-exclusivity restriction on OntoChem and its affiliates during |
| ip-ownership-assignment--10 | verified | answer |  | all_supported, incomplete | The answer omits the agreement’s carve-out for a “Terminated Scaffold”: if a Lead Scaffold is not advanced to first patient dosing within five years of the Sele |
| warranty-duration--11 | not_found | answer |  |  |  |
| expiration-date--11 | verified | answer |  | partly_supported, incorrect | The agreement does not have a fixed end date in the cited contract language. It began on December 5, 2014, ran for five years, and then renews automatically for |
| nimbus-liability-cap | verified | answer |  | partly_supported, incorrect | "the cap does not apply to indirect or consequential loss, including loss of profits, where that loss arises from a breach of clause 5 (Data Location and Securi |
| nimbus-tlpt | verified | not found | label disputed |  |  |
