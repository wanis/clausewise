# answers-context eval 2026-11-30 (9784b11, uncommitted changes)

Arm fixed, M11 layers on, graph on.

Good outcomes 17/30 · FALSE ABSENCE 0 · incorrect 5 · citation precision 89% (70 markers) · p50/p95 2232/3657 ms · 2404 LLM input tokens/answer · 1 steps

| outcome | n | share |
|---|---|---|
| correct | 15 | 50% |
| absent | 1 | 3% |
| says not stated | 1 | 3% |
| incomplete | 3 | 10% |
| incorrect | 5 | 17% |
| not found | 4 | 13% |
| unsupported | 1 | 3% |
| FALSE ABSENCE | 0 | 0% |

| category | n | good | outcomes |
|---|---|---|---|
| party alias | 7 | 5 | correct 5, incomplete 1, not found 1 |
| absence | 6 | 2 | absent 1, says not stated 1, incorrect 1, not found 3 |
| absence control | 6 | 4 | correct 4, incorrect 2 |
| applicability | 5 | 4 | correct 4, incorrect 1 |
| contract x regulation | 3 | 1 | correct 1, incomplete 1, incorrect 1 |
| calculation | 3 | 1 | correct 1, incomplete 1, unsupported 1 |

## Every case

| id | outcome | verdict | type | subject | tools | note |
|---|---|---|---|---|---|---|
| alias-nimbus-incident | correct | verified | obligation_of_party | Nimbus Hosting GmbH |  |  |
| alias-nimbus-data-where | incomplete | verified | lookup | Nimbus Hosting GmbH |  | The answer omits the material point from clause 5.1 that Nimbus/Supplier must give at least 30 days' notice of any intended change of processing location. |
| alias-spree-terminate-law | correct | verified | lookup | Spree Capital Bank AG |  |  |
| alias-detto-per-copy | not found | not_found | lookup | Detto Technologies |  |  |
| alias-apollo-shipping | correct | verified | obligation_of_party | Apollo Endosurgery |  | "ESTABLISHMENT arranges the shipping terms" is not expressly stated in the cited sources; the sources only state delivery is Ex Works - ESTABLISHMENT unless oth |
| alias-falcon-penalty | correct | verified | lookup | Falcon Analytics GmbH |  |  |
| alias-falcon-term | correct | verified | lookup | Falcon Analytics GmbH |  |  |
| absent-nimbus-noncompete | absent | verified_absent | obligation_of_party | Nimbus Hosting GmbH |  |  |
| absent-nimbus-bcp | says not stated | verified | obligation_of_party | Nimbus Hosting GmbH |  | "the sources do not state a standalone duty on Nimbus as the Supplier" is a legal characterization not expressly stated in the cited sources, which speak only a |
| absent-adams-insurance | not found | not_found | obligation_of_party | ADAMS GOLF, LTD. |  |  |
| absent-hanover-noncompete | incorrect | verified | lookup |  |  | The reference says the agreement does not contain a non-compete. The answer characterizes exclusivity restrictions in Section 6 as a non-compete, contrary to th |
| absent-newegg-mfn | not found | not_found | applicability | Newegg Inc. |  |  |
| absent-falcon-return | not found | not_found | obligation_of_party | Falcon Analytics GmbH |  |  |
| control-nimbus-security-standard | correct | verified | obligation_of_party | Nimbus Hosting GmbH |  |  |
| control-regulator-inspect | incorrect | verified | lookup | Nimbus Hosting GmbH |  | The reference evidence relies on the contract right in clause 6.1 (and notes clause 6.2 on no charges for competent-authority audits). The answer adds an unnece |
| control-spree-late-payment | correct | verified | lookup | Spree Capital Bank AG |  |  |
| control-spree-money-back | incorrect | verified | lookup | Spree Capital Bank AG |  | "not a cash refund" is not stated in the cited source; "The sources do not say whether those service credits are payable as money back or only as credits" is no |
| control-pivx-liability | correct | verified | applicability | PivX Corporation |  | The answer cites source [3] for Section 5.4 and source [4] for Section 6.5, but the cited-source labels in the answer do not match the provided source numbering |
| control-apollo-pay-invoices | correct | verified | obligation_of_party | Apollo Endosurgery |  |  |
| appl-nimbus-tlpt | correct | verified | applicability | Nimbus Hosting GmbH |  |  |
| appl-spree-financial-entity | correct | partially_verified | applicability | Spree Capital Bank AG |  |  |
| appl-nimbus-ict-provider | correct | partially_verified | applicability | Nimbus Hosting GmbH |  |  |
| appl-art30-applies | incorrect | verified | applicability |  |  | The reference says Article 30 does apply: this is a contractual arrangement for ICT services between a financial entity and an ICT third-party service provider, |
| appl-nimbus-critical | correct | partially_verified | applicability | Nimbus Hosting GmbH |  |  |
| xreg-dora-insurance-nimbus | correct | partially_verified | obligation_of_party | Nimbus Hosting GmbH |  |  |
| xreg-supervisor-access | incorrect | partially_verified | comparison |  |  | The reference evidence indicates the answer should simply be yes as to the access point asked: clause 6.1 matches DORA Art. 30(3)(e) by granting competent autho |
| xreg-exit-terms | incomplete | verified | applicability |  |  | The reference indicates the exit terms are largely compliant on the evidence shown because clause 8.3 provides up to 12 months of transition assistance and retu |
| calc-base-fee-year | unsupported | unsupported | lookup | Spree Capital Bank AG |  |  |
| calc-cap-two-clusters | correct | partially_verified | lookup | Spree Capital Bank AG |  |  |
| calc-nonrenewal-deadline | incomplete | verified | lookup | Spree Capital Bank AG |  | It does not translate the 90-day requirement into the actual deadline for preventing renewal after the initial term: approximately 30 November / 1 December 2028 |
