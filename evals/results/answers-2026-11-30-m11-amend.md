# answers eval 2026-11-30 (49bd6c7, uncommitted changes)

68 questions: 53 answerable, 15 unanswerable. Answer model gpt-5.4-mini; judge gpt-5.4 (judge-v1, not yet human-calibrated).

| metric | value | n |
|---|---|---|
| Abstention accuracy (answer vs not-found correct) | 84% | 68 |
| False abstention (answerable, said not found) | 9% | 53 |
| False answer (unanswerable, answered anyway) | 40% | 15 |
|   … excluding disputed labels (label-disputes.jsonl) | 10% | 10 |
| Absence answer (unanswerable, said no clause addresses it) | 33% | 15 |
| FALSE ABSENCE (answerable, said no clause addresses it) | 4% | 53 |
|   … excluding disputed labels | 0% | 51 |
| Citation precision (verified / all markers) | 92% | 87 |
| Evidence hit (CUAD: verified citation contains the labelled span) | 93% | 43 |
| Faithfulness (judge, 0-1) | 0.96 | 48 |
| Correct / incomplete / incorrect (judge) | 65% / 21% / 15% | 48 |
| Multi-part questions fully correct (judge) | 100% | 3 |
| Latency p50 / p95 (end to end, no streaming) | 2204 / 2601 ms | 68 |
| Model input tokens per answer (answer + quotes) | 3590 | 54 |

## Cases to look at

| id | verdict | expected | disputed | judge | note |
|---|---|---|---|---|---|
| expiration-date--0 | verified | answer |  | mostly_supported, incomplete | The reference evidence only establishes that the agreement continues for one year following the Launch Date unless earlier terminated. The answer adds renewal a |
| renewal-term--0 | verified | answer |  | mostly_supported, incorrect | The answer says notice must be given 'before the end of the current term,' but the source states notice must be given no less than thirty (30) days before the e |
| termination-for-convenience--0-none | verified | not found | label disputed |  |  |
| notice-period-to-terminate-renewal--1-none | partially_verified | not found |  |  |  |
| termination-for-convenience--1 | verified | answer |  | mostly_supported, incomplete | The answer omits a material qualification from the cited termination clause: termination without cause is 'without liability except, in the case of the Recipien |
| anti-assignment--1 | verified | answer |  | mostly_supported, incorrect | The answer should have stated that Provider may not assign, delegate, or otherwise transfer the Agreement or its rights/interests/obligations without Recipient’ |
| exclusivity--2 | verified | answer |  | all_supported, incomplete | It omits that ADAMS GOLF also receives an exclusive right and license to use CONSULTANT'S endorsement in connection with the manufacture, sale, distribution, ad |
| non-compete--2 | partially_verified | answer |  | all_supported, incorrect | The answer omits the additional restriction reflected in the reference evidence: when endorsing a non-competitive product, the CONSULTANT may not wear, play, us |
| minimum-commitment--2 | not_found | answer |  |  |  |
| audit-rights--3 | verified | answer |  | all_supported, incomplete | The answer correctly states that PivX may inspect and audit Detto’s books and records on reasonable notice to verify statement accuracy, but it omits the additi |
| license-grant--3 | verified | answer |  | all_supported, incomplete | The answer omits the reference evidence that during the term of the agreement Detto also has the right to use and reproduce the Trademarks in connection with ma |
| warranty-duration--3 | verified | answer |  | mostly_supported, incorrect | The answer states that Qwik-Fix Pro must 'substantially conform to the user documentation' during the 30-day period, but the cited source does not expressly tie |
| cap-on-liability--4 | verified | answer |  | all_supported, incorrect | The answer relies on source 2’s statement that ADMA’s aggregate damages liability to Sanofi Pasteur shall not exceed [***], but the reference evidence does not  |
| license-grant--5-none | verified | not found | label disputed |  |  |
| ip-ownership-assignment--5 | verified | answer |  | all_supported, incorrect | The answer omits the reference evidence that the Manufacturer appointed the Customer as the copyright holder of both the English and Chinese versions of the boo |
| warranty-duration--5 | verified_absent | answer | label disputed |  |  |
| expiration-date--5 | verified | answer |  | all_supported, incomplete | The reference evidence only supports that the agreement is for a term of ten (10) years. The answer adds renewal and termination details from the cited sources, |
| expiration-date--6 | verified | answer |  | all_supported, incorrect | The reference evidence only supports that the agreement ends after three years from the Effective Date unless terminated earlier. The answer adds the possible t |
| cap-on-liability--7 | not_found | answer |  |  |  |
| termination-for-convenience--8-none | verified | not found | label disputed |  |  |
| anti-assignment--8 | verified | answer |  | all_supported, incomplete | The answer omits that the Agency may assign the Agreement if it obtains written permission from MICOA or its successors or assigns. The question asks whether ei |
| exclusivity--8 | verified | answer |  | all_supported, incomplete | The answer correctly identifies the Agency’s exclusivity/restriction in Nevada, but it does not mention the reference evidence that an exclusive agency agreemen |
| non-compete--8 | verified | answer |  | all_supported, incomplete | The answer adds a second restriction about serving in a strategic marketing capacity for another insurer, but the reference evidence only identifies the non-com |
| cap-on-liability--9 | verified_absent | answer | label disputed |  |  |
| exclusivity--9 | partially_verified | answer |  | mostly_supported, correct | The answer cites source [7], but no source 7 is provided. |
| exclusivity--10-none | partially_verified | not found | label disputed |  |  |
| non-compete--10 | verified | answer |  | mostly_supported, correct | The answer says the restriction is 'target-specific' and that there is no 'general non-compete covering all competition with the other party,' but the cited sou |
| ip-ownership-assignment--10 | partially_verified | answer |  | all_supported, incomplete | The answer omits the carve-out for a Terminated Scaffold: if a Lead Scaffold is not advanced to first patient dosing within five years of the Selection Notice o |
| warranty-duration--11 | not_found | answer |  |  |  |
| expiration-date--11 | verified | answer |  | mostly_supported, correct | The answer states the proceeding must 'not remove itself within ten (90) days,' but the source text appears inconsistent ('within ten (90) days') and does not c |
| nimbus-tlpt | verified | not found | label disputed |  |  |
