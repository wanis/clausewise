# answers eval 2026-11-30 (33fa221, uncommitted changes)

68 questions: 53 answerable, 15 unanswerable. Answer model gpt-5.4-mini; judge gpt-5.4 (judge-v1, not yet human-calibrated).

| metric | value | n |
|---|---|---|
| Abstention accuracy (answer vs not-found correct) | 84% | 68 |
| False abstention (answerable, said not found) | 8% | 53 |
| False answer (unanswerable, answered anyway) | 47% | 15 |
|   … excluding disputed labels (label-disputes.jsonl) | 20% | 10 |
| Citation precision (verified / all markers) | 94% | 103 |
| Evidence hit (CUAD: verified citation contains the labelled span) | 95% | 44 |
| Faithfulness (judge, 0-1) | 0.95 | 49 |
| Correct / incomplete / incorrect (judge) | 78% / 18% / 4% | 49 |
| Multi-part questions fully correct (judge) | 100% | 3 |
| Latency p50 / p95 (end to end, no streaming) | 2071 / 2705 ms | 68 |
| Model input tokens per answer (answer + quotes) | 3396 | 56 |

## Cases to look at

| id | verdict | expected | disputed | judge | note |
|---|---|---|---|---|---|
| expiration-date--0 | verified | answer |  | mostly_supported, incomplete | The reference evidence only establishes the basic term: the agreement continues for one year following the Launch Date unless earlier terminated as provided. Th |
| renewal-term--0 | verified | answer |  | mostly_supported, correct | The answer states the agreement renews automatically 'if neither party gives renewal notice' at least 30 days before expiration, but the cited source says autom |
| notice-period-to-terminate-renewal--0 | verified | answer |  | all_supported, incorrect | The answer reverses the contract language. The agreement says a party wishing to renew must give notice at least 30 days before expiration; if no such notice is |
| termination-for-convenience--0-none | verified | not found | label disputed |  |  |
| notice-period-to-terminate-renewal--1-none | partially_verified | not found |  |  |  |
| anti-assignment--1 | verified | answer |  | all_supported, incomplete | The answer correctly states that Provider cannot transfer the agreement without Recipient’s prior written approval, but it adds uncertainty about Recipient rath |
| exclusivity--2 | verified | answer |  | all_supported, incomplete | The answer omits a material exclusivity provision in favor of ADAMS GOLF: the reference states that CONSULTANT grants ADAMS GOLF the exclusive right and license |
| minimum-commitment--2 | not_found | answer |  |  |  |
| exclusivity--3 | partially_verified | answer |  | mostly_supported, correct | They also allow PivX to terminate for convenience on thirty (30) days’ written notice and do not otherwise say either party must transact only with the other. |
| minimum-commitment--4 | verified | answer |  | mostly_supported, correct | The answer states the purchase/production period is 'from Q4 2018 up to Q4 2019,' but the source separately states Sanofi Pasteur agrees to purchase and ADMA to |
| liquidated-damages--4 | verified | answer |  | mostly_supported, correct | The amendment also says the parties’ liability for incidental, indirect, special, consequential, or punitive damages is excluded, and that aggregate damages for |
| cap-on-liability--4 | verified | answer |  | partly_supported, correct | The answer says the cap applies 'except for certain indemnity obligations and excluded claims,' but the cited sources only expressly identify one indemnity exce |
| license-grant--5-none | verified | not found | label disputed |  |  |
| ip-ownership-assignment--5 | verified | answer |  | all_supported, incorrect | The answer omits that, according to the reference evidence, the Manufacturer appointed the Customer as the copyright holder of both the English and Chinese vers |
| warranty-duration--5 | not_found | answer |  |  |  |
| expiration-date--5 | verified | answer |  | all_supported, incomplete | The answer adds discussion of automatic renewal and early termination, but the reference evidence only supports the simpler point that the agreement is for a te |
| expiration-date--6 | verified | answer |  | all_supported, incomplete | The reference evidence only supports that the agreement is in effect for three years from the Effective Date unless terminated earlier. The answer adds renewal  |
| renewal-term--7-none | partially_verified | not found |  |  |  |
| cap-on-liability--7 | verified | answer |  | mostly_supported, incomplete | The answer should more directly state the actual limitation found in the contract: there is no stated overall dollar cap, but there is a categorical exclusion o |
| termination-for-convenience--8-none | partially_verified | not found | label disputed |  |  |
| exclusivity--8 | partially_verified | answer |  | all_supported, incomplete | The answer does not address the separate source/reference evidence stating that an exclusive agency agreement would be negotiated to govern the relationship. Wh |
| non-compete--8 | verified | answer |  | mostly_supported, incomplete | The reference supports only the non-compete during the agreement: Agency may not sell competing professional liability products in Nevada without MICOA’s writte |
| cap-on-liability--9 | not_found | answer |  |  |  |
| exclusivity--10-none | verified | not found | label disputed |  |  |
| ip-ownership-assignment--10 | verified | answer |  | all_supported, incomplete | The answer omits a material carve-out in the reference evidence: if a Lead Scaffold becomes a "Terminated Scaffold," Anixa must assign to OntoChem patents and p |
| warranty-duration--11 | not_found | answer |  |  |  |
| expiration-date--11 | partially_verified | answer |  | mostly_supported, correct | It can be terminated for material breach on one hundred and twenty (120) days’ written notice if the breach is not substantially cured within that period, or if |
| nimbus-tlpt | verified | not found | label disputed |  |  |
