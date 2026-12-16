# answers-context eval 2026-11-30 (f8cb4b2, uncommitted changes)

Arm fixed, M11 layers on, graph on.

Good outcomes 21/30 · FALSE ABSENCE 0 · incorrect 3 · citation precision 94% (68 markers) · p50/p95 2544/4149 ms · 2420 LLM input tokens/answer · 1 steps

| outcome | n | share |
|---|---|---|
| correct | 18 | 60% |
| absent | 2 | 7% |
| says not stated | 1 | 3% |
| incomplete | 4 | 13% |
| incorrect | 3 | 10% |
| not found | 2 | 7% |
| unsupported | 0 | 0% |
| FALSE ABSENCE | 0 | 0% |

| category | n | good | outcomes |
|---|---|---|---|
| party alias | 7 | 6 | correct 6, incomplete 1 |
| absence | 6 | 3 | absent 2, says not stated 1, incorrect 1, not found 2 |
| absence control | 6 | 5 | correct 5, incorrect 1 |
| applicability | 5 | 4 | correct 4, incomplete 1 |
| contract x regulation | 3 | 1 | correct 1, incomplete 1, incorrect 1 |
| calculation | 3 | 2 | correct 2, incomplete 1 |

## Every case

| id | outcome | verdict | type | subject | tools | note |
|---|---|---|---|---|---|---|
| alias-nimbus-incident | correct | verified | obligation_of_party | Nimbus Hosting GmbH |  |  |
| alias-nimbus-data-where | incomplete | verified | lookup | Nimbus Hosting GmbH |  | It omits that the supplier must give at least 30 days' notice of any intended change of processing location. |
| alias-spree-terminate-law | correct | verified | lookup | Spree Capital Bank AG |  | The answer says the DORA source "also refers to termination for a significant breach by the ICT third-party service provider," but source 2 states that contract |
| alias-detto-per-copy | correct | verified | lookup | Detto Technologies |  |  |
| alias-apollo-shipping | correct | verified | obligation_of_party | Apollo Endosurgery |  |  |
| alias-falcon-penalty | correct | verified | lookup | Falcon Analytics GmbH |  |  |
| alias-falcon-term | correct | verified | lookup | Falcon Analytics GmbH |  |  |
| absent-nimbus-noncompete | absent | verified_absent | obligation_of_party | Nimbus Hosting GmbH |  |  |
| absent-nimbus-bcp | says not stated | verified | obligation_of_party | Nimbus Hosting GmbH |  |  |
| absent-adams-insurance | absent | verified_absent | obligation_of_party | ADAMS GOLF, LTD. |  |  |
| absent-hanover-noncompete | incorrect | verified | lookup |  |  | The reference states the agreement does not contain a non-compete; the answer characterizes exclusivity restrictions as a non-compete and therefore reaches the  |
| absent-newegg-mfn | not found | not_found | applicability | Newegg Inc. |  |  |
| absent-falcon-return | not found | not_found | obligation_of_party | Falcon Analytics GmbH |  |  |
| control-nimbus-security-standard | correct | verified | obligation_of_party | Nimbus Hosting GmbH |  |  |
| control-regulator-inspect | incorrect | verified | lookup | Nimbus Hosting GmbH |  | The answer wrongly limits inspection rights to DORA/Lead Overseer inspections, while the reference says competent authorities (including BaFin and the ECB) also |
| control-spree-late-payment | correct | verified | lookup | Spree Capital Bank AG |  |  |
| control-spree-money-back | correct | verified | lookup | Spree Capital Bank AG |  |  |
| control-pivx-liability | correct | verified | applicability | PivX Corporation |  | The answer says Section 5.4 says that if termination occurs under Section 5.1, PivX is not liable to Detto for compensation, reimbursement, or damages tied to l |
| control-apollo-pay-invoices | correct | verified | obligation_of_party | Apollo Endosurgery |  |  |
| appl-nimbus-tlpt | correct | verified | applicability | Nimbus Hosting GmbH |  |  |
| appl-spree-financial-entity | correct | verified | applicability | Spree Capital Bank AG |  |  |
| appl-nimbus-ict-provider | correct | verified | applicability | Nimbus Hosting GmbH |  |  |
| appl-art30-applies | incomplete | partially_verified | applicability |  |  | The answer correctly says Article 30 applies, but it omits the material point from the reference that because the agreement supports critical or important funct |
| appl-nimbus-critical | correct | verified | applicability | Nimbus Hosting GmbH |  |  |
| xreg-dora-insurance-nimbus | correct | partially_verified | obligation_of_party | Nimbus Hosting GmbH |  | The reference also notes that Article 30’s contract terms contain no insurance requirement and that the Nimbus agreement itself has no insurance clause, which t |
| xreg-supervisor-access | incorrect | verified | comparison |  |  | The agreement text you provided expressly mentions the Customer, its auditors and any competent authority, but it does not expressly mention an appointed third  |
| xreg-exit-terms | incomplete | verified | applicability |  |  | The reference indicates the answer should have recognized that the exit terms largely satisfy the cited DORA exit requirement: clause 8.3 provides up to 12 mont |
| calc-base-fee-year | correct | verified | lookup | Spree Capital Bank AG |  |  |
| calc-cap-two-clusters | incomplete | verified | lookup | Spree Capital Bank AG |  | The answer does not calculate the actual 12-month total and resulting cap. Based on the cited fees and clause 7.2, the cap is EUR 272,400 (12 × (18,500 + 2 × 2, |
| calc-nonrenewal-deadline | correct | verified | lookup | Spree Capital Bank AG |  | Citation markers [4] and [9] do not match the provided cited sources; the specific statement 'The calculated notice deadline is 1 December 2028' is only support |
