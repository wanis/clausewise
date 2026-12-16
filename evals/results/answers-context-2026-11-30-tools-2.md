# answers-context eval 2026-11-30 (9784b11, uncommitted changes)

Arm tools, M11 layers on, graph on.

Good outcomes 21/30 · FALSE ABSENCE 0 · incorrect 3 · citation precision 87% (53 markers) · p50/p95 5339/8249 ms · 6045 LLM input tokens/answer · 3.6 steps

| outcome | n | share |
|---|---|---|
| correct | 17 | 57% |
| absent | 3 | 10% |
| says not stated | 1 | 3% |
| incomplete | 4 | 13% |
| incorrect | 3 | 10% |
| not found | 1 | 3% |
| unsupported | 1 | 3% |
| FALSE ABSENCE | 0 | 0% |

| category | n | good | outcomes |
|---|---|---|---|
| party alias | 7 | 5 | correct 5, incomplete 1, incorrect 1 |
| absence | 6 | 4 | absent 3, says not stated 1, incorrect 1, not found 1 |
| absence control | 6 | 6 | correct 6 |
| applicability | 5 | 4 | correct 4, incomplete 1 |
| contract x regulation | 3 | 1 | correct 1, incomplete 1, incorrect 1 |
| calculation | 3 | 1 | correct 1, incomplete 1, unsupported 1 |

## Every case

| id | outcome | verdict | type | subject | tools | note |
|---|---|---|---|---|---|---|
| alias-nimbus-incident | correct | verified |  |  | matter_context search(D1) search(D1) search(D2) search(D2) |  |
| alias-nimbus-data-where | incomplete | verified |  |  | matter_context search(D1) | The answer omits that the Supplier must give at least 30 days' notice of any intended change of processing location. |
| alias-spree-terminate-law | correct | verified |  |  | matter_context search(D1) search(D1) check_whole_document(D1) |  |
| alias-detto-per-copy | correct | verified |  |  | matter_context search(D1) search(D1) check_whole_document(D1) |  |
| alias-apollo-shipping | incorrect | verified |  |  | matter_context search(D1) | The answer should state that, unless the purchase order provides otherwise, delivery is Ex Works ESTABLISHMENT (Incoterms 2010), meaning Apollo takes delivery a |
| alias-falcon-penalty | correct | verified |  |  | matter_context search(D1) search(D1) search(D1) |  |
| alias-falcon-term | correct | verified |  |  | matter_context search(D1) |  |
| absent-nimbus-noncompete | absent | verified_absent |  |  | matter_context search(D1) search(D2) check_whole_document(D1) |  |
| absent-nimbus-bcp | says not stated | verified |  |  | matter_context search(D1) search(D2) search(D1) search(D2) |  |
| absent-adams-insurance | absent | verified_absent |  |  | matter_context search(D1) search(D1) outline(D1) check_whole_document(D1) |  |
| absent-hanover-noncompete | incorrect | verified |  |  | matter_context search(D1) search(D1) search(D1) | The reference says the agreement does not contain a non-compete. The answer characterizes Section 6 exclusivity provisions as a non-compete instead of distingui |
| absent-newegg-mfn | absent | verified_absent |  |  | matter_context search(D1) check_whole_document(D1) |  |
| absent-falcon-return | not found | not_found |  |  | matter_context search(D1) check_whole_document(D1) |  |
| control-nimbus-security-standard | correct | verified |  |  | matter_context search(D1) search(D2) |  |
| control-regulator-inspect | correct | verified |  |  | matter_context search(D2) search(D2) search(D2) |  |
| control-spree-late-payment | correct | verified |  |  | matter_context search(D1) |  |
| control-spree-money-back | correct | verified |  |  | matter_context search(D1) check_whole_document(D1) | "not a cash refund" is not stated in the cited source |
| control-pivx-liability | correct | verified |  |  | matter_context search(D1) search(D1) |  |
| control-apollo-pay-invoices | correct | verified |  |  | matter_context search(D1) | The answer states "unless the parties agree otherwise in writing," but the cited source says "Unless otherwise agreed to by ESTABLISHMENT in writing," which is  |
| appl-nimbus-tlpt | correct | verified |  |  | matter_context search(D2) search(D1) search(D2) |  |
| appl-spree-financial-entity | correct | partially_verified |  |  | matter_context search(D2) search(D1) |  |
| appl-nimbus-ict-provider | correct | verified |  |  | matter_context search(D2) read_section(D1 5) search(D1) | The agreement says Nimbus is providing ICT services to Spree Capital Bank AG; the cited excerpt states Spree wishes to procure ICT services from Nimbus, but doe |
| appl-art30-applies | incomplete | partially_verified |  |  | matter_context search(all) search(D2) search(D1) | The answer omits the key reference point that the services support critical or important functions, which is why Article 30(3) applies in addition to Article 30 |
| appl-nimbus-critical | correct | partially_verified |  |  | matter_context search(D2) search(D1) check_whole_document(D2) |  |
| xreg-dora-insurance-nimbus | incomplete | verified |  |  | matter_context search(D2) search(D1) check_whole_document(D2) | The answer correctly says DORA does not generally require insurance for Nimbus and cites Art. 27's TLPT tester requirement, but it omits the additional referenc |
| xreg-supervisor-access | correct | verified |  |  | matter_context search(D1) search(D1) check_whole_document(D2) read_section(D1 6.1) read_section(D2 Art. 30 Key contractual provisions > 3) read_section(D2 Art. 30) |  |
| xreg-exit-terms | incorrect | verified |  |  | matter_context search(D1) search(D2) outline(D1) | The reference indicates the answer should recognize that the exit terms largely do meet DORA because clause 8.3 provides up to 12 months of transition assistanc |
| calc-base-fee-year | unsupported | unsupported |  |  | matter_context search(D1) calculate |  |
| calc-cap-two-clusters | correct | verified |  |  | matter_context search(D1) calculate |  |
| calc-nonrenewal-deadline | incomplete | verified |  |  | matter_context search(D1) search(D1) check_whole_document(D1) | The answer correctly states the 90-day notice requirement, but it omits the concrete deadline for stopping renewal after the initial term: given the initial ter |
