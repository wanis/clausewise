# answers eval 2026-11-30 (a21f5bb, uncommitted changes)

68 questions: 53 answerable, 15 unanswerable. Answer model gpt-5.4-mini; judge gpt-5.4 (judge-v1, not yet human-calibrated).

| metric | value | n |
|---|---|---|
| Abstention accuracy (answer vs not-found correct) | 85% | 68 |
| False abstention (answerable, said not found) | 6% | 53 |
| False answer (unanswerable, answered anyway) | 47% | 15 |
|   … excluding disputed labels (label-disputes.jsonl) | 20% | 10 |
| Absence answer (unanswerable, said no clause addresses it) | 40% | 15 |
| FALSE ABSENCE (answerable, said no clause addresses it) | 2% | 53 |
| Citation precision (verified / all markers) | 90% | 100 |
| Evidence hit (CUAD: verified citation contains the labelled span) | 93% | 45 |
| Faithfulness (judge, 0-1) | 0.92 | 50 |
| Correct / incomplete / incorrect (judge) | 68% / 22% / 10% | 50 |
| Multi-part questions fully correct (judge) | 67% | 3 |
| Latency p50 / p95 (end to end, no streaming) | 2302 / 2691 ms | 68 |
| Model input tokens per answer (answer + quotes) | 3511 | 57 |

## Cases to look at

| id | verdict | expected | disputed | judge | note |
|---|---|---|---|---|---|
| expiration-date--0 | partially_verified | answer |  | mostly_supported, correct | The answer states earlier termination rights are set out in Sections 8.2, 8.3, 8.4, and 2.2/2.3/12.4, but source 1 actually cross-references Sections 2.2, 2.4,  |
| renewal-term--0 | verified | answer |  | mostly_supported, incorrect | The answer says the agreement renews automatically 'if neither party gives notice of renewal,' but the cited source states automatic renewal occurs if either pa |
| notice-period-to-terminate-renewal--0 | verified | answer |  | partly_supported, incorrect | The answer reverses the direction of the notice requirement. Under the cited/reference text, notice is required to renew, and if no notice is given, the agreeme |
| termination-for-convenience--0-none | partially_verified | not found | label disputed |  |  |
| notice-period-to-terminate-renewal--1-none | partially_verified | not found |  |  |  |
| termination-for-convenience--1 | verified | answer |  | mostly_supported, correct | The sources do not say whether any other termination rights or conditions apply beyond Section 3.2’s without-cause termination. |
| anti-assignment--1 | verified | answer |  | all_supported, incomplete | The answer omits that the reference evidence only establishes the Provider-side restriction: Provider cannot assign, delegate, or otherwise transfer the Agreeme |
| change-of-control--2-none | verified | not found |  |  |  |
| exclusivity--2 | verified | answer |  | all_supported, incomplete | The answer omits that the agreement also gives ADAMS GOLF the exclusive right and license to use CONSULTANT'S endorsement in connection with the manufacture, sa |
| non-compete--2 | partially_verified | answer |  | all_supported, incomplete | The answer captures the limited exclusivity/non-compete restrictions, but it omits the reference point that when endorsing a non-competitive product, the consul |
| minimum-commitment--2 | not_found | answer |  |  |  |
| audit-rights--3 | verified | answer |  | all_supported, incomplete | The answer correctly notes PivX’s audit right over Detto’s books and records and that the cited source does not provide a reciprocal right for Detto. However, c |
| exclusivity--3 | verified | answer |  | mostly_supported, incorrect | The answer should say that the cited provision grants Detto an exclusive license to distribute within North America, but it does not establish that either party |
| license-grant--3 | verified | answer |  | all_supported, incomplete | The answer omits another license/right reflected in the reference evidence: during the term of the agreement, Detto also has the right to use and reproduce the  |
| post-termination-services--4 | verified | answer |  | mostly_supported, incomplete | The reference evidence supports the continuing obligation, upon termination in that case, to immediately return the remaining Source Plasma to Sanofi Pasteur at |
| cap-on-liability--4 | verified | answer |  | all_supported, incomplete | The answer omits that Amendment #3 specifically amends the Section 6.5 liability cap to a new amount ([***] instead of [***]). It also does not clearly explain  |
| license-grant--5-none | verified | not found | label disputed |  |  |
| ip-ownership-assignment--5 | partially_verified | answer |  | partly_supported, incorrect | It omits the key point that, for the book, the Customer is appointed the copyright holder, which qualifies or contradicts the statement that the Manufacturer ow |
| warranty-duration--5 | verified_absent | answer |  |  |  |
| expiration-date--5 | verified | answer |  | mostly_supported, incomplete | The reference evidence states simply that the agreement is for a term of ten (10) years. The answer adds renewal and termination details instead of directly giv |
| expiration-date--6 | verified | answer |  | all_supported, incomplete | The reference evidence only supports that the agreement ends after three (3) years from the Effective Date unless terminated earlier. The answer adds renewal an |
| termination-for-convenience--8-none | verified | not found | label disputed |  |  |
| exclusivity--8 | partially_verified | answer |  | mostly_supported, correct | The sources do not state a general mutual exclusivity obligation covering all dealings between the parties. |
| non-compete--8 | verified | answer |  | all_supported, incomplete | The answer adds discussion of SC&W’s separate strategic-marketing restriction and the absence of a reciprocal restriction on MICOA, but the reference evidence o |
| exclusivity--10-none | verified | not found | label disputed |  |  |
| ip-ownership-assignment--10 | verified | answer |  | all_supported, incomplete | The answer omits a material carveback in the reference: for a Lead Scaffold that becomes a “Terminated Scaffold” under Section 4.3, Anixa must assign to OntoChe |
| warranty-duration--11 | not_found | answer |  |  |  |
| nimbus-incident-and-location | verified | answer |  | unsupported, correct | The answer swaps the cited sources: the 4-hour incident notification rule is in source 1, not [2]; the data-location statement is in source 2, not [1]. |
| nimbus-liability-cap | verified | answer |  | mostly_supported, incorrect | "the cap also does not cover indirect or consequential loss, including loss of profits, where that loss arises from a breach of clause 5 (Data Location and Secu |
| nimbus-tlpt | verified | not found | label disputed |  |  |
