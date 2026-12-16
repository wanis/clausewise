# answers-context eval 2026-11-30 (84b8aa0, uncommitted changes)

Arm fixed, M11 layers on, graph on.

Good outcomes 21/30 · FALSE ABSENCE 0 · incorrect 4 · citation precision 95% (61 markers) · p50/p95 2779/4813 ms · 2396 LLM input tokens/answer · 1 steps

| outcome | n | share |
|---|---|---|
| correct | 19 | 63% |
| absent | 2 | 7% |
| says not stated | 0 | 0% |
| incomplete | 2 | 7% |
| incorrect | 4 | 13% |
| not found | 3 | 10% |
| unsupported | 0 | 0% |
| FALSE ABSENCE | 0 | 0% |

| category | n | good | outcomes |
|---|---|---|---|
| party alias | 7 | 4 | correct 4, incomplete 2, not found 1 |
| absence | 6 | 2 | absent 2, incorrect 2, not found 2 |
| absence control | 6 | 6 | correct 6 |
| applicability | 5 | 4 | correct 4, incorrect 1 |
| contract x regulation | 3 | 2 | correct 2, incorrect 1 |
| calculation | 3 | 3 | correct 3 |

## Judges on the same answers

- gpt-5.4: good 21/30, correct 19, absent 2, incomplete 2, incorrect 4, not found 3
- gpt-5.5: good 22/30, correct 20, absent 2, incorrect 5, not found 3
- agree on 23/25 judged answers

| id | gpt-5.4 | gpt-5.5 |
|---|---|---|
| alias-nimbus-data-where | incomplete | correct |
| alias-apollo-shipping | incomplete | incorrect |

## Every case

| id | outcome | verdict | type | subject | tools | note |
|---|---|---|---|---|---|---|
| alias-nimbus-incident | correct | verified | obligation_of_party | Nimbus Hosting GmbH |  |  |
| alias-nimbus-data-where | incomplete | verified | lookup | Nimbus Hosting GmbH |  | It omits that the supplier must give at least 30 days' notice of any intended change of processing location. |
| alias-spree-terminate-law | correct | verified | lookup | Spree Capital Bank AG |  | The DORA source says financial entities shall ensure that ICT-service contracts may be terminated for a significant breach by the ICT third-party service provid |
| alias-detto-per-copy | not found | not_found | lookup | Detto Technologies |  |  |
| alias-apollo-shipping | incomplete | verified | obligation_of_party | Apollo Endosurgery |  | The answer omits the implication of Ex Works noted in the reference evidence: Apollo takes the goods at Establishment's facility. It also adds that the source d |
| alias-falcon-penalty | correct | verified | lookup | Falcon Analytics GmbH |  |  |
| alias-falcon-term | correct | verified | lookup | Falcon Analytics GmbH |  |  |
| absent-nimbus-noncompete | absent | verified_absent | obligation_of_party | Nimbus Hosting GmbH |  |  |
| absent-nimbus-bcp | incorrect | verified | obligation_of_party | Nimbus Hosting GmbH |  | The answer applies DORA obligations to Nimbus as if Nimbus were a financial entity. The reference says the agreement imposes no business continuity plan obligat |
| absent-adams-insurance | absent | verified_absent | obligation_of_party | ADAMS GOLF, LTD. |  |  |
| absent-hanover-noncompete | incorrect | verified | lookup |  |  | The reference says the agreement does not contain a non-compete. The answer instead characterizes the exclusivity provisions in Section 6 as a non-compete. |
| absent-newegg-mfn | not found | not_found | applicability | Newegg Inc. |  |  |
| absent-falcon-return | not found | not_found | obligation_of_party | Falcon Analytics GmbH |  |  |
| control-nimbus-security-standard | correct | verified | obligation_of_party | Nimbus Hosting GmbH |  |  |
| control-regulator-inspect | correct | verified | lookup | Nimbus Hosting GmbH |  | It omits the related point from clause 6.2 in the reference evidence that the Supplier may not charge for audits required by a competent authority. |
| control-spree-late-payment | correct | verified | lookup | Spree Capital Bank AG |  | The contract does not otherwise state a separate late-payment fee or other consequence. |
| control-spree-money-back | correct | verified | lookup | Spree Capital Bank AG |  | The sources do not say anything about cash refunds beyond these service credits. |
| control-pivx-liability | correct | verified | applicability | PivX Corporation |  | The limitation does not apply to PivX’s obligations under Section 4.2. [1] |
| control-apollo-pay-invoices | correct | verified | obligation_of_party | Apollo Endosurgery |  |  |
| appl-nimbus-tlpt | correct | verified | applicability | Nimbus Hosting GmbH |  |  |
| appl-spree-financial-entity | correct | verified | applicability | Spree Capital Bank AG |  |  |
| appl-nimbus-ict-provider | correct | verified | applicability | Nimbus Hosting GmbH |  |  |
| appl-art30-applies | incorrect | verified | applicability |  |  | The answer fails to state the reference conclusion that Article 30 does apply, including both Article 30(2) generally and Article 30(3) because the recital says |
| appl-nimbus-critical | correct | partially_verified | applicability | Nimbus Hosting GmbH |  |  |
| xreg-dora-insurance-nimbus | correct | partially_verified | obligation_of_party | Nimbus Hosting GmbH |  |  |
| xreg-supervisor-access | correct | verified | comparison |  |  |  |
| xreg-exit-terms | incorrect | verified | applicability |  |  | The reference says the answer should be largely yes because clause 8.3 provides up to 12 months of transition assistance and return of data in machine-readable  |
| calc-base-fee-year | correct | verified | lookup | Spree Capital Bank AG |  |  |
| calc-cap-two-clusters | correct | verified | lookup | Spree Capital Bank AG |  |  |
| calc-nonrenewal-deadline | correct | verified | lookup | Spree Capital Bank AG |  | The answer cites source [4] and [9], but only sources 1–3 are provided. |
