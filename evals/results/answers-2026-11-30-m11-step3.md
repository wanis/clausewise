# answers eval 2026-11-30 (95d84fe, uncommitted changes)

68 questions: 53 answerable, 15 unanswerable. Answer model gpt-5.4-mini; judge gpt-5.4 (judge-v1, not yet human-calibrated).

| metric | value | n |
|---|---|---|
| Abstention accuracy (answer vs not-found correct) | 84% | 68 |
| False abstention (answerable, said not found) | 8% | 53 |
| False answer (unanswerable, answered anyway) | 47% | 15 |
|   … excluding disputed labels (label-disputes.jsonl) | 20% | 10 |
| Citation precision (verified / all markers) | 99% | 96 |
| Evidence hit (CUAD: verified citation contains the labelled span) | 95% | 44 |
| Faithfulness (judge, 0-1) | 0.91 | 49 |
| Correct / incomplete / incorrect (judge) | 61% / 31% / 8% | 49 |
| Multi-part questions fully correct (judge) | 67% | 3 |
| Latency p50 / p95 (end to end, no streaming) | 2237 / 2913 ms | 68 |
| Model input tokens per answer (answer + quotes) | 3399 | 56 |

## Cases to look at

| id | verdict | expected | disputed | judge | note |
|---|---|---|---|---|---|
| expiration-date--0 | verified | answer |  | mostly_supported, incorrect | The agreement renews for successive one-year terms unless a party gives notice at least thirty (30) days before the term expires. |
| renewal-term--0 | verified | answer |  | mostly_supported, correct | The answer states that the agreement is automatically renewed if neither party gives notice of renewal at least thirty (30) days before expiration, but the cite |
| termination-for-convenience--0-none | verified | not found | label disputed |  |  |
| notice-period-to-terminate-renewal--1-none | verified | not found |  |  |  |
| termination-for-convenience--1 | verified | answer |  | mostly_supported, correct | The answer omits the source’s qualifier that termination without cause is “without liability except, in the case of the Recipient, for required payment for serv |
| anti-assignment--1 | verified | answer |  | all_supported, incomplete | The answer omits the key point from the reference that Provider cannot transfer the agreement or its rights/interests/obligations without Recipient’s prior writ |
| exclusivity--2 | verified | answer |  | all_supported, incomplete | The answer omits that CONSULTANT also grants ADAMS GOLF an exclusive right and license to use CONSULTANT'S endorsement in connection with the manufacture, sale, |
| minimum-commitment--2 | not_found | answer |  |  |  |
| audit-rights--3 | verified | answer |  | all_supported, incomplete | The answer omits the additional inspection right shown in the reference evidence: Detto must make its offices and equipment available to PivX, on reasonable not |
| exclusivity--3 | partially_verified | answer |  | mostly_supported, correct | The sources do not say that either party must deal exclusively with the other for all business generally. |
| license-grant--3 | verified | answer |  | all_supported, incomplete | The answer omits that, during the term of the agreement, Detto also has the right to use and reproduce the Trademarks in connection with its marketing, advertis |
| warranty-duration--3 | verified | answer |  | mostly_supported, incomplete | The answer should specify that the 30-day period applies to the warranty that the CD-ROM media will be free from defects in materials and workmanship during nor |
| minimum-commitment--4 | verified | answer |  | all_supported, incomplete | The answer correctly identifies a minimum supply volume and a purchase commitment, but it omits the additional material point from the reference that if ADMA me |
| post-termination-services--4 | verified | answer |  | mostly_supported, incomplete | The answer correctly identifies the express post-termination obligation shown in the cited/reference text—remaining Source Plasma must be immediately returned t |
| liquidated-damages--4 | verified | answer |  | mostly_supported, correct | The sources do not disclose the exact capped amount because the cap is redacted. |
| cap-on-liability--4 | verified | answer |  | partly_supported, incomplete | The answer does not mention that Section 6.5 also provides that neither party is liable for incidental, indirect, special, consequential, or punitive damages, a |
| license-grant--5-none | verified | not found | label disputed |  |  |
| ip-ownership-assignment--5 | verified | answer |  | all_supported, incorrect | The answer omits that, according to the reference evidence, the Manufacturer appointed the Customer as the copyright holder of both the English and Chinese vers |
| warranty-duration--5 | not_found | answer |  |  |  |
| expiration-date--5 | verified | answer |  | all_supported, incomplete | The reference evidence only supports that the agreement is for a term of ten (10) years. The answer adds renewal and early termination details from the cited so |
| governing-law--6 | verified | answer |  | mostly_supported, correct | The agreement says that the Northern District of California courts have exclusive jurisdiction. |
| expiration-date--6 | verified | answer |  | all_supported, incomplete | The core answer should simply state that the agreement is in effect for three years from the Effective Date unless terminated earlier. The answer adds renewal a |
| expiration-date--7 | verified | answer |  | all_supported, incorrect | The question asks when the agreement ends, and the reference evidence gives the direct answer: it is valid through January 31, 2024 unless terminated earlier un |
| renewal-term--7-none | verified | not found |  |  |  |
| termination-for-convenience--8-none | verified | not found | label disputed |  |  |
| non-compete--8 | verified | answer |  | all_supported, incomplete | The answer adds a post-termination non-solicitation/non-compete point, but the reference evidence only supports the in-term restriction: Agency agrees not to se |
| cap-on-liability--9 | not_found | answer |  |  |  |
| exclusivity--10-none | verified | not found | label disputed |  |  |
| non-compete--10 | verified | answer |  | partly_supported, incorrect | The answer incorrectly frames the restriction as applying to both parties. The cited and reference text only impose the non-compete on OntoChem and its Affiliat |
| ip-ownership-assignment--10 | verified | answer |  | all_supported, incomplete | The answer omits the agreement’s carve-out for a "Terminated Scaffold": if specified development milestones are not met or Anixa terminates a Lead Scaffold unde |
| warranty-duration--11 | not_found | answer |  |  |  |
| expiration-date--11 | verified | answer |  | mostly_supported, incomplete | The core end date/term answer is correct, but the question asks when the agreement ends, and the reference focuses on the term provision: five years from the Ef |
| nimbus-liability-cap | verified | answer |  | mostly_supported, incomplete | The answer correctly gives the cap and the uncapped liabilities in clause 7.1, but it conflates the separate indirect/consequential loss carve-out with exclusio |
| nimbus-exit | verified | answer |  | mostly_supported, incomplete | It omits that on termination the Supplier must also provide transition assistance for up to twelve months. |
| nimbus-renewal-notice | verified | answer |  | mostly_supported, correct | The Agreement then will not renew automatically for the next twelve (12) months. |
| nimbus-tlpt | verified | not found | label disputed |  |  |
