# review eval 2026-11-30 (49bd6c7, uncommitted changes)

Flag recall **89%** (8/9), precision **89%** (8/9). Labels: one person's practice set; 6 arguable rules excluded.

| document | rule | expected | outcome | result |
|---|---|---|---|---|
| Nimbus Cloud Services Agreemen | service-description | ok | fallback | TN |
| Nimbus Cloud Services Agreemen | subcontracting | ok | compliant | TN |
| Nimbus Cloud Services Agreemen | data-location | ok | fallback | TN |
| Nimbus Cloud Services Agreemen | data-protection | ok | fallback | TN |
| Nimbus Cloud Services Agreemen | data-return | flag | fallback | FN |
| Nimbus Cloud Services Agreemen | service-levels | flag | deviates | TP |
| Nimbus Cloud Services Agreemen | incident-assistance | flag | deviates | TP |
| Nimbus Cloud Services Agreemen | cooperation-authorities | either | deviates | excluded |
| Nimbus Cloud Services Agreemen | termination-rights | either | needs_judgement | excluded |
| Nimbus Cloud Services Agreemen | security-training | flag | missing | TP |
| Nimbus Cloud Services Agreemen | reporting-developments | flag | deviates | TP |
| Nimbus Cloud Services Agreemen | business-continuity | flag | missing | TP |
| Nimbus Cloud Services Agreemen | tlpt | flag | missing | TP |
| Nimbus Cloud Services Agreemen | audit-access | either | deviates | excluded |
| Nimbus Cloud Services Agreemen | exit-strategy | ok | fallback | TN |
| geheimhaltungsvereinbarung | ci-definition | ok | needs_judgement | FP |
| geheimhaltungsvereinbarung | exclusions | ok | fallback | TN |
| geheimhaltungsvereinbarung | purpose | ok | compliant | TN |
| geheimhaltungsvereinbarung | permitted-disclosure | flag | missing | TP |
| geheimhaltungsvereinbarung | duration | either | deviates | excluded |
| geheimhaltungsvereinbarung | return-destruction | flag | missing | TP |
| geheimhaltungsvereinbarung | remedies | either | deviates | excluded |
| geheimhaltungsvereinbarung | governing-law | either | needs_judgement | excluded |
| geheimhaltungsvereinbarung | no-non-solicit | ok | compliant | TN |
