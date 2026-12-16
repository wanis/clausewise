# answers eval 2026-11-30 (9784b11, uncommitted changes)

68 questions: 53 answerable, 15 unanswerable. Answer model gpt-5.4-mini; judge gpt-5.4 (judge-v1, not yet human-calibrated).

| metric | value | n |
|---|---|---|
| Abstention accuracy (answer vs not-found correct) | 84% | 68 |
| False abstention (answerable, said not found) | 6% | 53 |
| False answer (unanswerable, answered anyway) | 53% | 15 |
|   … excluding disputed labels (label-disputes.jsonl) | 30% | 10 |
| Absence answer (unanswerable, said no clause addresses it) | 33% | 15 |
| FALSE ABSENCE (answerable, said no clause addresses it) | 4% | 53 |
|   … excluding disputed labels | 0% | 51 |
| Citation precision (verified / all markers) | 94% | 80 |
| Evidence hit (CUAD: verified citation contains the labelled span) | 91% | 45 |
| Faithfulness (judge, 0-1) | 0.90 | 50 |
| Correct / incomplete / incorrect (judge) | 52% / 34% / 14% | 50 |
| Multi-part questions fully correct (judge) | 100% | 3 |
| Latency p50 / p95 (end to end, no streaming) | 4622 / 6891 ms | 68 |
| Model input tokens per answer (answer + quotes) | 4987 | 58 |

## Cases to look at

| id | verdict | expected | disputed | judge | note |
|---|---|---|---|---|---|
| expiration-date--0 | verified | answer |  | partly_supported, incomplete | The answer correctly states the initial one-year term following the Launch Date, but adds an inaccurate/unsupported description of renewal. The reference eviden |
| renewal-term--0 | verified | answer |  | partly_supported, incorrect | A party that wants renewal must give notice at least thirty (30) days before the then-current term expires, and any renewal is for successive one (1) year terms |
| notice-period-to-terminate-renewal--0 | verified | answer |  | partly_supported, incorrect | The clause says 30 days' notice is required to renew the agreement, and if neither party gives that notice, the agreement automatically renews. It does not prov |
| termination-for-convenience--0-none | verified | not found | label disputed |  |  |
| termination-for-convenience--1 | verified | answer |  | mostly_supported, correct | It also says the Agreement otherwise terminates on December 31, 2020 unless terminated earlier under that section. |
| anti-assignment--1 | verified | answer |  | all_supported, incomplete | The answer omits that the cited contract language expressly states only that Recipient may freely assign its rights to receive the Services to affiliates, and t |
| governing-law--1 | not_found | answer |  |  |  |
| change-of-control--2-none | verified | not found |  |  |  |
| exclusivity--2 | partially_verified | answer |  | all_supported, incomplete | The answer correctly identifies the consultant-side exclusivity and the lack of a reciprocal obligation on Adams Golf, but it omits another material exclusivity |
| non-compete--2 | verified | answer |  | mostly_supported, incomplete | The answer omits the additional restriction reflected in the reference evidence: when endorsing a non-competitive product, the CONSULTANT may not wear, play, us |
| minimum-commitment--2 | verified | answer |  | mostly_supported, incorrect | The reference evidence shows a minimum annual play requirement: the consultant must achieve a satisfactory record of play in a minimum number of SPGA/PGA events |
| audit-rights--3 | verified | answer |  | all_supported, incomplete | The answer correctly notes that PivX may inspect and audit Detto’s books and records on reasonable notice, but it omits the additional inspection right in the r |
| exclusivity--3 | verified | answer |  | mostly_supported, incomplete | The cited/reference text supports only that Detto received an exclusive license to distribute Qwik-Fix Pro within North America. It does not establish a broader |
| license-grant--3 | verified | answer |  | all_supported, incomplete | The answer omits another licence/right reflected in the reference evidence: during the term of the agreement, Detto also has the right to use and reproduce the  |
| warranty-duration--3 | verified | answer |  | mostly_supported, incomplete | The answer correctly identifies the 30-day duration for the CD-Rom media warranty, but it adds a separate conformity warranty without clarifying its duration. T |
| post-termination-services--4 | verified | answer |  | all_supported, incorrect | The answer addresses a general survival clause in Amendment #3, but the reference indicates the continuing post-termination obligation at issue is that the rema |
| liquidated-damages--4 | verified | answer |  | all_supported, incomplete | The answer omits a second fixed-damages provision: if ADMA delivers the Minimum Volume but fails to meet the Updated Supply Plan, it must pay $[***] USD for eac |
| cap-on-liability--4 | verified | answer |  | mostly_supported, incorrect | The answer omits that, under the reference evidence, the operative limitation language shown includes only the exclusion of incidental/indirect/special/conseque |
| license-grant--5-none | verified | not found | label disputed |  |  |
| ip-ownership-assignment--5 | verified | answer |  | all_supported, incomplete | The answer omits the conditional language in section 14.10: the Customer’s appointment as copyright holder is valid only so long as the Customer fulfills and ma |
| warranty-duration--5 | verified_absent | answer | label disputed |  |  |
| expiration-date--5 | verified | answer |  | all_supported, incorrect |  |
| warranty-duration--6-none | verified | not found |  |  |  |
| expiration-date--6 | partially_verified | answer |  | all_supported, incomplete | The reference evidence only supports that the agreement is in effect for three years from the Effective Date unless terminated earlier. The answer adds the poss |
| renewal-term--7-none | verified | not found |  |  |  |
| termination-for-convenience--7 | verified | answer |  | partly_supported, incorrect | The reference only supports that each party may terminate for convenience after Contract Year 2 with at least 60 days' written notice. The answer adds unsupport |
| termination-for-convenience--8-none | verified | not found | label disputed |  |  |
| non-compete--8 | verified | answer |  | all_supported, incomplete | The answer correctly identifies the non-compete restrictions, but the reference evidence only supports the in-term restriction: Agency may not sell competing pr |
| cap-on-liability--9 | verified_absent | answer | label disputed |  |  |
| audit-rights--9 | verified | answer |  | mostly_supported, correct | The agreement does not give the Company a reciprocal right to inspect HDI’s books and records; it only provides for HDI’s inspection right. |
| non-compete--9 | verified | answer |  | mostly_supported, incomplete | The answer omits the express exception in Section 6.2 allowing the Company to establish a website to offer closeout merchandise identified as 'Deerskin' branded |
| exclusivity--10-none | verified | not found | label disputed |  |  |
| license-grant--10 | verified | answer |  | mostly_supported, incomplete | The answer leaves out what the license permits Anixa to do: make, have made, use, sell, offer for sale, and import the Lead Scaffold(s) and products incorporati |
| ip-ownership-assignment--10 | verified | answer |  | all_supported, incomplete | The answer omits an important carveout: although Anixa initially owns inventions other than OntoChem Inventions, including Lead Scaffolds, a Lead Scaffold can l |
| minimum-commitment--11 | verified | answer |  | all_supported, incomplete | The reference evidence supports a minimum yearly purchase commitment only. The answer adds the separate point that the first three months of each rolling foreca |
| warranty-duration--11 | partially_verified | answer |  | mostly_supported, incomplete | The answer omits the 30-business-day period in which APOLLO may inspect shipments and reject product that fails any warranty, which is the key timing language r |
| nimbus-liability-cap | verified | answer |  | mostly_supported, correct | It does not apply to liability for death or personal injury caused by negligence, fraud, or wilful misconduct. |
| nimbus-tlpt | verified | not found | label disputed |  |  |
