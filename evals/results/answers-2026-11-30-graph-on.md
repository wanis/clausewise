# answers eval 2026-11-30 (dae373e, uncommitted changes)

68 questions: 53 answerable, 15 unanswerable. Answer model gpt-5.4-mini; judge gpt-5.4 (judge-v1, not yet human-calibrated).

| metric | value | n |
|---|---|---|
| Abstention accuracy (answer vs not-found correct) | 90% | 68 |
| False abstention (answerable, said not found) | 4% | 53 |
| False answer (unanswerable, answered anyway) | 33% | 15 |
|   … excluding disputed labels (label-disputes.jsonl) | 0% | 10 |
| Citation precision (verified / all markers) | 96% | 103 |
| Evidence hit (CUAD: verified citation contains the labelled span) | 98% | 46 |
| Faithfulness (judge, 0-1) | 0.95 | 51 |
| Correct / incomplete / incorrect (judge) | 65% / 27% / 8% | 51 |
| Multi-part questions fully correct (judge) | 100% | 3 |
| Latency p50 / p95 (end to end, no streaming) | 2214 / 3412 ms | 68 |
| Model input tokens per answer (answer + quotes) | 3388 | 56 |

## Cases to look at

| id | verdict | expected | disputed | judge | note |
|---|---|---|---|---|---|
| expiration-date--0 | verified | answer |  | mostly_supported, correct | The agreement can renew for successive one (1) year terms by 'mutual written agreement or automatic renewal' as a single formulation is imprecise; the source sa |
| renewal-term--0 | verified | answer |  | mostly_supported, incorrect | A party wishing to renew must give at least thirty (30) days’ notice before the then-current term expires. |
| termination-for-convenience--0-none | verified | not found | label disputed |  |  |
| anti-assignment--1 | verified | answer |  | all_supported, incomplete | The answer correctly states that Provider cannot transfer the agreement or its rights/interests/obligations without Recipient’s prior written approval, and that |
| exclusivity--2 | verified | answer |  | mostly_supported, incomplete | The answer omits other exclusivity obligations shown in the reference: ADAMS GOLF has the exclusive right and license to use CONSULTANT'S endorsement, and CONSU |
| minimum-commitment--2 | verified | answer |  | all_supported, incomplete | The answer correctly notes there is no stated minimum purchase or sales volume, but it does not clearly state the contractual minimum obligation that does exist |
| audit-rights--3 | verified | answer |  | all_supported, incomplete | The answer correctly states that PivX may inspect/audit Detto’s books and records and that the cited source does not grant Detto a reciprocal books-and-records  |
| license-grant--3 | verified | answer |  | all_supported, incomplete | The answer omits that during the term of the agreement Detto also has the right to use and reproduce the trademarks in connection with marketing, advertising, p |
| warranty-duration--3 | verified | answer |  | all_supported, incomplete | The answer adds discussion of a separate software-conformity warranty with no stated duration, but the reference answer is simply that the warranty lasts thirty |
| post-termination-services--4 | verified | answer |  | all_supported, incomplete | The answer correctly identifies the post-termination obligation shown in the cited text—immediate return of the remaining Source Plasma at ADMA’s liability and  |
| license-grant--5-none | verified | not found | label disputed |  |  |
| ip-ownership-assignment--5 | verified | answer |  | all_supported, incomplete | The answer does not clearly resolve the tension in the agreement for the book: while it says the Manufacturer owns the intellectual property, the reference spec |
| warranty-duration--5 | not_found | answer |  |  |  |
| expiration-date--5 | verified | answer |  | partly_supported, incorrect | The statement that renewal may continue indefinitely if not terminated and if the customer fulfills the minimum annual purchase requirement is not supported by  |
| expiration-date--6 | verified | answer |  | all_supported, incomplete | The answer adds a conditional two-year automatic extension, but the reference evidence only gives the initial rule: the agreement is in effect for three years f |
| expiration-date--7 | verified | answer |  | all_supported, incomplete | The direct answer is that the agreement ends on January 31, 2024 unless terminated earlier under Section 14. The answer adds Section 14 termination details, but |
| cap-on-liability--7 | verified | answer |  | mostly_supported, incorrect | The answer should state that the agreement does not provide a maximum dollar amount of liability; it only excludes certain categories of damages (except Section |
| termination-for-convenience--8-none | verified | not found | label disputed |  |  |
| non-compete--8 | verified | answer |  | all_supported, incomplete | The answer correctly identifies the non-compete restriction during the agreement and the two-year post-termination restriction, both supported by the cited sour |
| exclusivity--9 | verified | answer |  | mostly_supported, incomplete | The answer should more directly state the key exclusivity actually identified in the reference: HDI has the exclusive right to use the 'Deerskin' brand for a se |
| exclusivity--10-none | verified | not found | label disputed |  |  |
| non-compete--10 | verified | answer |  | mostly_supported, incorrect | The answer overstates the provision as if it restricts both parties from competing. The reference shows the restriction applies only to OntoChem and its Affilia |
| ip-ownership-assignment--10 | verified | answer |  | all_supported, incomplete | The answer omits the material carve-back for Terminated Scaffolds: if a Lead Scaffold becomes a Terminated Scaffold under Section 4.3, Anixa must assign to Onto |
| warranty-duration--11 | not_found | answer |  |  |  |
| expiration-date--11 | verified | answer |  | mostly_supported, correct | The answer states the party in bankruptcy/insolvency proceedings must 'not remove itself within ten (90) days.' The source contains the same inconsistent phrasi |
| nimbus-exit | partially_verified | answer |  | mostly_supported, incomplete | The answer adds DORA requirements not needed by the question/reference and does not clearly state the core contractual outcome as the full answer: on terminatio |
| nimbus-tlpt | verified | not found | label disputed |  |  |
