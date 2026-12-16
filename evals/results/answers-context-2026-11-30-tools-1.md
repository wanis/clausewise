# answers-context eval 2026-11-30 (9784b11, uncommitted changes)

Arm tools, M11 layers on, graph on.

Good outcomes 15/30 · FALSE ABSENCE 0 · incorrect 2 · citation precision 84% (43 markers) · p50/p95 4704/8874 ms · 5912 LLM input tokens/answer · 3.6 steps

| outcome | n | share |
|---|---|---|
| correct | 12 | 40% |
| absent | 2 | 7% |
| says not stated | 1 | 3% |
| incomplete | 6 | 20% |
| incorrect | 2 | 7% |
| not found | 5 | 17% |
| unsupported | 2 | 7% |
| FALSE ABSENCE | 0 | 0% |

| category | n | good | outcomes |
|---|---|---|---|
| party alias | 7 | 4 | correct 4, incomplete 1, incorrect 1, not found 1 |
| absence | 6 | 3 | absent 2, says not stated 1, incorrect 1, not found 2 |
| absence control | 6 | 5 | correct 5, incomplete 1 |
| applicability | 5 | 2 | correct 2, incomplete 1, not found 1, unsupported 1 |
| contract x regulation | 3 | 0 | incomplete 2, not found 1 |
| calculation | 3 | 1 | correct 1, incomplete 1, unsupported 1 |

## Every case

| id | outcome | verdict | type | subject | tools | note |
|---|---|---|---|---|---|---|
| alias-nimbus-incident | correct | verified |  |  | matter_context search(D1) search(D2) search(D1) search(D2) |  |
| alias-nimbus-data-where | incomplete | verified |  |  | matter_context search(D1) search(D1) | The answer omits that the Supplier must give at least 30 days' notice of any intended change of processing location. |
| alias-spree-terminate-law | correct | verified |  |  | matter_context search(D1) search(D1) search(D1) |  |
| alias-detto-per-copy | not found | not_found |  |  | matter_context search(D1) read_section(D1 Exhibit 10d 2 > 3 PRICE AND PAYMENT; SHIPMENT AND DELIVERY > 3.2 PER COPY FEES) search(D1) |  |
| alias-apollo-shipping | incorrect | verified |  |  | matter_context search(D1) | The cited clause only states that delivery is Ex Works - ESTABLISHMENT (Incoterms 2010) unless the purchase order says otherwise, and that shipment uses a shipp |
| alias-falcon-penalty | correct | verified |  |  | matter_context search(D1) |  |
| alias-falcon-term | correct | verified |  |  | matter_context search(D1) search(D1) search(D1) |  |
| absent-nimbus-noncompete | absent | verified_absent |  |  | matter_context search(D1) check_whole_document(D1) |  |
| absent-nimbus-bcp | says not stated | partially_verified |  |  | matter_context search(D1) search(D2) search(D2) check_whole_document(D1) check_whole_document(D2) | The answer does not directly state the contract-level conclusion supported by the reference evidence: the agreement itself imposes no business continuity plan o |
| absent-adams-insurance | absent | verified_absent |  |  | matter_context search(D1) check_whole_document(D1) |  |
| absent-hanover-noncompete | incorrect | verified |  |  | matter_context search(D1) | The reference says the agreement does not contain a non-compete. The answer characterizes Section 6.3 as a non-compete-type restriction instead of answering tha |
| absent-newegg-mfn | not found | not_found |  |  | matter_context search(D1) |  |
| absent-falcon-return | not found | not_found |  |  | matter_context search(D1) search(D1) check_whole_document(D1) |  |
| control-nimbus-security-standard | correct | verified |  |  | matter_context search(D1) |  |
| control-regulator-inspect | correct | verified |  |  | matter_context search(D2) |  |
| control-spree-late-payment | correct | verified |  |  | matter_context search(D1) search(D1) |  |
| control-spree-money-back | correct | verified |  |  | matter_context search(D1) check_whole_document(D1) |  |
| control-pivx-liability | correct | verified |  |  | matter_context search(D1) |  |
| control-apollo-pay-invoices | incomplete | verified |  |  | matter_context search(D1) | The answer omits that Establishment invoices Apollo at the time of shipment, which is part of section 4.2 and included in the reference evidence. |
| appl-nimbus-tlpt | correct | verified |  |  | matter_context search(D2) search(D1) read_section(D2 Art. 27) search(D2) | It also says that when financial entities use internal testers, the threat intelligence provider must be external, and that financial entities must contract ext |
| appl-spree-financial-entity | unsupported | unsupported |  |  | matter_context search(D2) search(D2) search(D2) search(D2) check_whole_document(D2) |  |
| appl-nimbus-ict-provider | correct | verified |  |  | matter_context search(D2) search(D2) search(D1) |  |
| appl-art30-applies | incomplete | verified |  |  | matter_context search(D2) search(D1) read_section(D1 5 Data Location and Security > 5.1) search(D1) | The answer omits the material point from the reference that, because the services support critical or important functions, the additional requirements in Articl |
| appl-nimbus-critical | not found | not_found |  |  | matter_context search(D2) search(D2) search(D2) |  |
| xreg-dora-insurance-nimbus | incomplete | verified |  |  | matter_context search(D2) check_whole_document(D2) | The answer correctly says DORA does not generally require Nimbus to carry insurance and identifies Article 27(1)(e) as the only express insurance requirement in |
| xreg-supervisor-access | not found | not_found |  |  | matter_context search(D2) search(D1) read_section(D2 Art. 30 Key contractual provisions > 3) read_section(D1 6 Audit and Access Rights > 6.1) read_section(D1 6 Audit and Access Rights > 6.2) read_section(D2 Art. 30) read_section(D1 6) search(D2) |  |
| xreg-exit-terms | incomplete | partially_verified |  |  | matter_context search(DORA) search(Nimbus) outline(D1) search(D1) search(D2) check_whole_document(D1) | The answer omits the key reference point that DORA Art. 30(3)(f) specifically requires exit strategies to include a mandatory adequate transition period, which  |
| calc-base-fee-year | unsupported | unsupported |  |  | matter_context search(D1) calculate |  |
| calc-cap-two-clusters | correct | verified |  |  | matter_context search(D1) search(D1) calculate | [7] citation marker is unsupported because source 7 is not provided; the calculation is supported by source 3, not source 7. |
| calc-nonrenewal-deadline | incomplete | verified |  |  | matter_context search(D1) | The answer states the contractual notice period but omits the concrete deadline for the initial term. Based on the reference, because the initial term runs thre |
