# answers-context eval 2026-11-30 (84b8aa0, uncommitted changes)

Arm fixed, M11 layers on, graph on.

Good outcomes 17/30 · FALSE ABSENCE 0 · incorrect 4 · citation precision 93% (69 markers) · p50/p95 2564/4054 ms · 2416 LLM input tokens/answer · 1 steps

| outcome | n | share |
|---|---|---|
| correct | 16 | 53% |
| absent | 1 | 3% |
| says not stated | 0 | 0% |
| incomplete | 5 | 17% |
| incorrect | 4 | 13% |
| not found | 4 | 13% |
| unsupported | 0 | 0% |
| FALSE ABSENCE | 0 | 0% |

| category | n | good | outcomes |
|---|---|---|---|
| party alias | 7 | 4 | correct 4, incomplete 1, incorrect 1, not found 1 |
| absence | 6 | 1 | absent 1, incorrect 2, not found 3 |
| absence control | 6 | 5 | correct 5, incomplete 1 |
| applicability | 5 | 4 | correct 4, incomplete 1 |
| contract x regulation | 3 | 0 | incomplete 2, incorrect 1 |
| calculation | 3 | 3 | correct 3 |

## Judges on the same answers

- gpt-5.4: good 17/30, correct 16, absent 1, incomplete 5, incorrect 4, not found 4
- gpt-5.5: good 20/30, correct 19, absent 1, incomplete 3, incorrect 3, not found 4
- agree on 21/25 judged answers

| id | gpt-5.4 | gpt-5.5 |
|---|---|---|
| alias-apollo-shipping | incorrect | incomplete |
| control-apollo-pay-invoices | incomplete | correct |
| xreg-dora-insurance-nimbus | incomplete | correct |
| xreg-supervisor-access | incomplete | correct |

## Every case

| id | outcome | verdict | type | subject | tools | note |
|---|---|---|---|---|---|---|
| alias-nimbus-incident | correct | verified | obligation_of_party | Nimbus Hosting GmbH |  |  |
| alias-nimbus-data-where | incomplete | verified | lookup | Nimbus Hosting GmbH |  | It omits that the Supplier must notify the Customer at least 30 days in advance of any intended change of processing location. |
| alias-spree-terminate-law | correct | verified | lookup | Spree Capital Bank AG |  |  |
| alias-detto-per-copy | not found | not_found | lookup | Detto Technologies |  |  |
| alias-apollo-shipping | incorrect | verified | obligation_of_party | Apollo Endosurgery |  | The answer should state the practical effect of Ex Works noted in the reference: Apollo takes the goods at Establishment's facility, meaning Establishment does  |
| alias-falcon-penalty | correct | verified | lookup | Falcon Analytics GmbH |  |  |
| alias-falcon-term | correct | verified | lookup | Falcon Analytics GmbH |  |  |
| absent-nimbus-noncompete | absent | verified_absent | obligation_of_party | Nimbus Hosting GmbH |  |  |
| absent-nimbus-bcp | incorrect | verified | obligation_of_party | Nimbus Hosting GmbH |  | The answer should have said that Nimbus does not have to keep a business continuity plan under the agreement. The cited legal sources discuss obligations of a f |
| absent-adams-insurance | not found | not_found | obligation_of_party | ADAMS GOLF, LTD. |  |  |
| absent-hanover-noncompete | incorrect | partially_verified | lookup |  |  |  |
| absent-newegg-mfn | not found | not_found | applicability | Newegg Inc. |  |  |
| absent-falcon-return | not found | not_found | obligation_of_party | Falcon Analytics GmbH |  |  |
| control-nimbus-security-standard | correct | verified | obligation_of_party | Nimbus Hosting GmbH |  |  |
| control-regulator-inspect | correct | verified | lookup | Nimbus Hosting GmbH |  | It omits the related contractual point from clause 6.2 reflected in the reference evidence: the Supplier may not charge for audits required by a competent autho |
| control-spree-late-payment | correct | verified | lookup | Spree Capital Bank AG |  |  |
| control-spree-money-back | correct | verified | lookup | Spree Capital Bank AG |  |  |
| control-pivx-liability | correct | verified | applicability | PivX Corporation |  | The answer cites [6] for the Section 4.2 exception, but no source 6 is provided.; The answer says the termination carve-out applies 'On termination under Sectio |
| control-apollo-pay-invoices | incomplete | verified | obligation_of_party | Apollo Endosurgery |  | The answer omits that Establishment invoices Apollo at the time of shipment, which the reference evidence includes as part of section 4.2. |
| appl-nimbus-tlpt | correct | verified | applicability | Nimbus Hosting GmbH |  | The answer says Nimbus is shown as an ICT third-party service provider and cites [10][11] for that proposition, but those sources only describe TLPT tester requ |
| appl-spree-financial-entity | correct | verified | applicability | Spree Capital Bank AG |  |  |
| appl-nimbus-ict-provider | correct | verified | applicability | Nimbus Hosting GmbH |  |  |
| appl-art30-applies | incomplete | partially_verified | applicability |  |  | The answer omits the material point from the reference that, because the agreement says the ICT services support critical or important functions, the additional |
| appl-nimbus-critical | correct | partially_verified | applicability | Nimbus Hosting GmbH |  |  |
| xreg-dora-insurance-nimbus | incomplete | verified | obligation_of_party | Nimbus Hosting GmbH |  | The answer correctly says the cited sources do not show a DORA insurance requirement for Nimbus and that Art. 27’s insurance requirement applies to TLPT testers |
| xreg-supervisor-access | incomplete | verified | comparison |  |  | The reference supports a straightforward yes as to supervisor access under DORA Art. 30(3)(e): clause 6.1 gives competent authorities unrestricted access, inspe |
| xreg-exit-terms | incorrect | verified | applicability |  |  | The reference says the exit terms are largely compliant on the point asked: clause 8.3 provides up to 12 months’ transition assistance and return/deletion of da |
| calc-base-fee-year | correct | verified | lookup | Spree Capital Bank AG |  |  |
| calc-cap-two-clusters | correct | verified | lookup | Spree Capital Bank AG |  |  |
| calc-nonrenewal-deadline | correct | verified | lookup | Spree Capital Bank AG |  |  |
