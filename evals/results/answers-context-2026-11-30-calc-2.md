# answers-context eval 2026-11-30 (f8cb4b2, uncommitted changes)

Arm fixed, M11 layers on, graph on.

Good outcomes 19/30 · FALSE ABSENCE 0 · incorrect 5 · citation precision 96% (68 markers) · p50/p95 2389/4347 ms · 2431 LLM input tokens/answer · 1 steps

| outcome | n | share |
|---|---|---|
| correct | 17 | 57% |
| absent | 2 | 7% |
| says not stated | 0 | 0% |
| incomplete | 3 | 10% |
| incorrect | 5 | 17% |
| not found | 3 | 10% |
| unsupported | 0 | 0% |
| FALSE ABSENCE | 0 | 0% |

| category | n | good | outcomes |
|---|---|---|---|
| party alias | 7 | 4 | correct 4, incomplete 1, incorrect 1, not found 1 |
| absence | 6 | 2 | absent 2, incorrect 2, not found 2 |
| absence control | 6 | 5 | correct 5, incorrect 1 |
| applicability | 5 | 5 | correct 5 |
| contract x regulation | 3 | 0 | incomplete 2, incorrect 1 |
| calculation | 3 | 3 | correct 3 |

## Every case

| id | outcome | verdict | type | subject | tools | note |
|---|---|---|---|---|---|---|
| alias-nimbus-incident | correct | verified | obligation_of_party | Nimbus Hosting GmbH |  |  |
| alias-nimbus-data-where | incomplete | verified | lookup | Nimbus Hosting GmbH |  | It omits that Nimbus/Supplier must give at least 30 days' notice before any intended change of processing location, which is part of clause 5.1 in the reference |
| alias-spree-terminate-law | correct | verified | lookup | Spree Capital Bank AG |  |  |
| alias-detto-per-copy | not found | not_found | lookup | Detto Technologies |  |  |
| alias-apollo-shipping | incorrect | verified | obligation_of_party | Apollo Endosurgery |  | The reference indicates the practical answer is that, unless the purchase order says otherwise, delivery is Ex Works Establishment, meaning Apollo takes the goo |
| alias-falcon-penalty | correct | verified | lookup | Falcon Analytics GmbH |  |  |
| alias-falcon-term | correct | verified | lookup | Falcon Analytics GmbH |  |  |
| absent-nimbus-noncompete | absent | verified_absent | obligation_of_party | Nimbus Hosting GmbH |  |  |
| absent-nimbus-bcp | incorrect | verified | obligation_of_party | Nimbus Hosting GmbH |  | The answer should have said that Nimbus does not have to keep a business continuity plan under the agreement. The cited source only states a regulatory obligati |
| absent-adams-insurance | absent | verified_absent | obligation_of_party | ADAMS GOLF, LTD. |  |  |
| absent-hanover-noncompete | incorrect | partially_verified | lookup |  |  |  |
| absent-newegg-mfn | not found | not_found | applicability | Newegg Inc. |  |  |
| absent-falcon-return | not found | not_found | obligation_of_party | Falcon Analytics GmbH |  |  |
| control-nimbus-security-standard | correct | verified | obligation_of_party | Nimbus Hosting GmbH |  |  |
| control-regulator-inspect | incorrect | verified | lookup | Nimbus Hosting GmbH |  | The answer wrongly limits the inspection right to DORA and omits the contract basis that directly answers the question: clause 6.1 gives competent authorities,  |
| control-spree-late-payment | correct | verified | lookup | Spree Capital Bank AG |  |  |
| control-spree-money-back | correct | verified | lookup | Spree Capital Bank AG |  |  |
| control-pivx-liability | correct | verified | applicability | PivX Corporation |  |  |
| control-apollo-pay-invoices | correct | verified | obligation_of_party | Apollo Endosurgery |  |  |
| appl-nimbus-tlpt | correct | partially_verified | applicability | Nimbus Hosting GmbH |  |  |
| appl-spree-financial-entity | correct | verified | applicability | Spree Capital Bank AG |  |  |
| appl-nimbus-ict-provider | correct | verified | applicability | Nimbus Hosting GmbH |  |  |
| appl-art30-applies | correct | verified | applicability |  |  |  |
| appl-nimbus-critical | correct | verified | applicability | Nimbus Hosting GmbH |  |  |
| xreg-dora-insurance-nimbus | incomplete | verified | obligation_of_party | Nimbus Hosting GmbH |  | The answer correctly says DORA does not require Nimbus to carry insurance based on the cited materials, but it omits the reference point that Article 30’s requi |
| xreg-supervisor-access | incomplete | verified | comparison |  |  | The reference supports a straightforward yes: clause 6.1 gives competent authorities unrestricted rights of access, inspection and audit, including on-site, mat |
| xreg-exit-terms | incorrect | partially_verified | applicability |  |  | The answer should have recognized that, based on the reference, the exit terms largely satisfy the cited DORA exit requirement because clause 8.3 provides up to |
| calc-base-fee-year | correct | verified | lookup | Spree Capital Bank AG |  |  |
| calc-cap-two-clusters | correct | verified | lookup | Spree Capital Bank AG |  |  |
| calc-nonrenewal-deadline | correct | verified | lookup | Spree Capital Bank AG |  |  |
