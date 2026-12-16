# answers eval 2026-11-30 (95d84fe, uncommitted changes)

68 questions: 53 answerable, 15 unanswerable. Answer model gpt-5.4-mini; judge gpt-5.4 (judge-v1, not yet human-calibrated).

| metric | value | n |
|---|---|---|
| Abstention accuracy (answer vs not-found correct) | 85% | 68 |
| False abstention (answerable, said not found) | 8% | 53 |
| False answer (unanswerable, answered anyway) | 40% | 15 |
|   … excluding disputed labels (label-disputes.jsonl) | 10% | 10 |
| Citation precision (verified / all markers) | 93% | 97 |
| Evidence hit (CUAD: verified citation contains the labelled span) | 95% | 44 |
| Faithfulness (judge, 0-1) | 0.93 | 49 |
| Correct / incomplete / incorrect (judge) | 71% / 16% / 12% | 49 |
| Multi-part questions fully correct (judge) | 67% | 3 |
| Latency p50 / p95 (end to end, no streaming) | 2298 / 2744 ms | 68 |
| Model input tokens per answer (answer + quotes) | 3410 | 55 |

## Cases to look at

| id | verdict | expected | disputed | judge | note |
|---|---|---|---|---|---|
| expiration-date--0 | verified | answer |  | mostly_supported, incorrect | The reference evidence only supports that the agreement continues for one year following the Launch Date unless earlier terminated. The answer adds renewal mech |
| renewal-term--0 | verified | answer |  | mostly_supported, incorrect | The answer says the agreement renews automatically 'if neither party gives notice of renewal' at least 30 days before the end of the term, but the cited source  |
| termination-for-convenience--0-none | verified | not found | label disputed |  |  |
| anti-assignment--1 | verified | answer |  | all_supported, incomplete | The answer correctly states that Provider cannot transfer the agreement or its rights/interests/obligations without Recipient’s prior written approval, and that |
| exclusivity--2 | verified | answer |  | all_supported, incomplete | The answer omits that CONSULTANT also grants ADAMS GOLF the exclusive right and license to use CONSULTANT'S endorsement in connection with the manufacture, sale |
| non-compete--2 | partially_verified | answer |  | mostly_supported, correct | The statement that the restrictions are stated in the Agreement is supported, but the lead answer cites [1][3][6] while the quoted exclusivity-of-use restrictio |
| minimum-commitment--2 | not_found | answer |  |  |  |
| exclusivity--3 | partially_verified | answer |  | mostly_supported, correct | The answer cites source [5], but no source 5 is provided. |
| license-grant--3 | verified | answer |  | mostly_supported, incomplete | The answer omits that the reference evidence also gives Detto the right during the term of the agreement to use and reproduce the Trademarks in connection with  |
| warranty-duration--3 | verified | answer |  | mostly_supported, incorrect | The answer states that Qwik-Fix Pro must substantially conform to the user documentation 'during that period,' but the cited source does not expressly tie that  |
| post-termination-services--4 | partially_verified | answer |  | mostly_supported, incomplete | The answer should identify the continuing obligation expressly stated in the cited text: upon that termination scenario, ADMA must immediately return the remain |
| license-grant--5-none | verified | not found | label disputed |  |  |
| ip-ownership-assignment--5 | partially_verified | answer |  | partly_supported, incorrect | It omits the material qualification that, while source 1 says the Manufacturer is owner of the intellectual property pertaining to the book, source 3 specifical |
| warranty-duration--5 | not_found | answer |  |  |  |
| expiration-date--5 | verified | answer |  | all_supported, incorrect | The answer should have stated simply that the agreement is for a term of ten (10) years. Instead, it added renewal and exclusivity language and concluded there  |
| expiration-date--6 | verified | answer |  | all_supported, incorrect | The reference evidence only supports that the agreement lasts three years from the Effective Date unless terminated earlier. The answer adds renewal and termina |
| renewal-term--7-none | verified | not found |  |  |  |
| termination-for-convenience--8-none | verified | not found | label disputed |  |  |
| insurance--8 | partially_verified | answer |  | mostly_supported, correct | The answer says the fidelity and electronic crime policy must have minimum limits of "$1,000,000 per incident," but the cited source states that minimum only fo |
| non-compete--8 | verified | answer |  | all_supported, incomplete | The answer correctly identifies the restriction on the Agency, but the reference evidence only supports that point. The answer adds discussion of a post-termina |
| cap-on-liability--9 | not_found | answer |  |  |  |
| exclusivity--10-none | verified | not found | label disputed |  |  |
| ip-ownership-assignment--10 | verified | answer |  | mostly_supported, incomplete | The answer omits the agreement’s carve-out for a Terminated Scaffold: if a Lead Scaffold becomes a Terminated Scaffold under Section 4.3, Anixa must assign to O |
| warranty-duration--11 | not_found | answer |  |  |  |
| expiration-date--11 | partially_verified | answer |  | mostly_supported, correct | The answer says the agreement ends if a party in bankruptcy/insolvency-type proceedings 'fails to remove itself within ten (90) days,' but the source itself con |
| nimbus-incident-and-location | verified | answer |  | all_supported, incomplete | The answer correctly states the 4-hour / without undue delay notification requirement, but it omits the actual storage location from the reference: data is stor |
| nimbus-exit | verified | answer |  | mostly_supported, incomplete | The answer omits that, on termination, the Supplier must also provide transition assistance for up to twelve months. |
| nimbus-tlpt | verified | not found | label disputed |  |  |
