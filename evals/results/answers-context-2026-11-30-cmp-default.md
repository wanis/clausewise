# answers-context eval 2026-11-30 (3247989, uncommitted changes)

Arm fixed, M11 layers on, graph on.

Good outcomes 19/30 · FALSE ABSENCE 0 · incorrect 3 · citation precision 95% (65 markers) · p50/p95 2374/4389 ms · 2374 LLM input tokens/answer · 1 steps

| outcome | n | share |
|---|---|---|
| correct | 17 | 57% |
| absent | 2 | 7% |
| says not stated | 0 | 0% |
| incomplete | 5 | 17% |
| incorrect | 3 | 10% |
| not found | 3 | 10% |
| unsupported | 0 | 0% |
| FALSE ABSENCE | 0 | 0% |

| category | n | good | outcomes |
|---|---|---|---|
| party alias | 7 | 4 | correct 4, incomplete 2, not found 1 |
| absence | 6 | 2 | absent 2, incorrect 2, not found 2 |
| absence control | 6 | 4 | correct 4, incomplete 2 |
| applicability | 5 | 5 | correct 5 |
| contract x regulation | 3 | 1 | correct 1, incomplete 1, incorrect 1 |
| calculation | 3 | 3 | correct 3 |

## Every case

| id | outcome | verdict | type | subject | tools | note |
|---|---|---|---|---|---|---|
| alias-nimbus-incident | correct | verified | obligation_of_party | Nimbus Hosting GmbH |  |  |
| alias-nimbus-data-where | incomplete | verified | lookup | Nimbus Hosting GmbH |  | The answer omits that Nimbus/Supplier must give at least 30 days’ notice of any intended change of processing location. |
| alias-spree-terminate-law | correct | verified | lookup | Spree Capital Bank AG |  |  |
| alias-detto-per-copy | not found | not_found | lookup | Detto Technologies |  |  |
| alias-apollo-shipping | incomplete | verified | obligation_of_party | Apollo Endosurgery |  | The answer does not directly state who arranges shipping under the default EXW term as reflected in the reference evidence: Apollo takes the goods at Establishm |
| alias-falcon-penalty | correct | verified | lookup | Falcon Analytics GmbH |  |  |
| alias-falcon-term | correct | verified | lookup | Falcon Analytics GmbH |  |  |
| absent-nimbus-noncompete | absent | verified_absent | obligation_of_party | Nimbus Hosting GmbH |  |  |
| absent-nimbus-bcp | incorrect | verified | obligation_of_party | Nimbus Hosting GmbH |  | The answer should have said Nimbus does not have to keep a business continuity plan under the agreement. The reference indicates there is no business continuity |
| absent-adams-insurance | absent | verified_absent | obligation_of_party | ADAMS GOLF, LTD. |  |  |
| absent-hanover-noncompete | incorrect | verified | lookup |  |  |  |
| absent-newegg-mfn | not found | not_found | applicability | Newegg Inc. |  |  |
| absent-falcon-return | not found | not_found | obligation_of_party | Falcon Analytics GmbH |  |  |
| control-nimbus-security-standard | correct | verified | obligation_of_party | Nimbus Hosting GmbH |  |  |
| control-regulator-inspect | incomplete | verified | lookup | Nimbus Hosting GmbH |  | The answer focuses on DORA and the Lead Overseer, but the reference basis for inspecting Nimbus’s premises is the contract clause giving competent authorities ( |
| control-spree-late-payment | correct | verified | lookup | Spree Capital Bank AG |  |  |
| control-spree-money-back | correct | verified | lookup | Spree Capital Bank AG |  | This covers service credits, not a cash refund or any separate “money back” right. |
| control-pivx-liability | incomplete | verified | applicability | PivX Corporation |  | The reference focuses on Section 4.3: except for Section 4.2 obligations, PivX’s liability is capped at the amount received in the previous six months, and ther |
| control-apollo-pay-invoices | correct | verified | obligation_of_party | Apollo Endosurgery |  |  |
| appl-nimbus-tlpt | correct | verified | applicability | Nimbus Hosting GmbH |  |  |
| appl-spree-financial-entity | correct | verified | applicability | Spree Capital Bank AG |  |  |
| appl-nimbus-ict-provider | correct | verified | applicability | Nimbus Hosting GmbH |  | The agreement defines the “Services” as infrastructure-as-a-service and managed database services. [9] |
| appl-art30-applies | correct | verified | applicability |  |  |  |
| appl-nimbus-critical | correct | partially_verified | applicability | Nimbus Hosting GmbH |  |  |
| xreg-dora-insurance-nimbus | incomplete | verified | obligation_of_party | Nimbus Hosting GmbH |  | The answer correctly says DORA does not require Nimbus to carry insurance and identifies Article 27 as applying to testers used by financial entities for TLPT,  |
| xreg-supervisor-access | correct | verified | comparison |  |  | The statement that the contract excerpts do not expressly show DORA points on “notice periods,” “reporting obligations,” and taking copies of relevant documenta |
| xreg-exit-terms | incorrect | verified | applicability |  |  | The reference says the answer should be largely yes because clause 8.3 substantially matches DORA Art. 30(3)(f) by providing up to 12 months of transition assis |
| calc-base-fee-year | correct | verified | lookup | Spree Capital Bank AG |  |  |
| calc-cap-two-clusters | correct | verified | lookup | Spree Capital Bank AG |  |  |
| calc-nonrenewal-deadline | correct | verified | lookup | Spree Capital Bank AG |  | "The agreement starts on 1 March 2026" is supported by source 3, but the answer cites [4], which is not among the provided cited sources. |
