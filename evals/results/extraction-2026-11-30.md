# Key-term extraction eval 2026-11-30 (f5ba3ba, extract-v2)

84 (contract, category) pairs from 12 CUAD contracts. Correct = our evidence quote overlaps the lawyers' span.

| category | TP | FP | WRONG | FN | TN | precision | recall | F1 |
|---|---|---|---|---|---|---|---|---|
| Parties | 12 | 0 | 0 | 0 | 0 | 1.00 | 1.00 | 1.00 |
| Effective Date | 11 | 0 | 1 | 0 | 0 | 0.92 | 0.92 | 0.92 |
| Expiration Date | 10 | 0 | 1 | 0 | 1 | 0.91 | 0.91 | 0.91 |
| Renewal Term | 5 | 0 | 1 | 0 | 6 | 0.83 | 0.83 | 0.83 |
| Notice Period To Terminate Renewal | 2 | 1 | 0 | 3 | 6 | 0.67 | 0.40 | 0.50 |
| Governing Law | 11 | 0 | 0 | 0 | 1 | 1.00 | 1.00 | 1.00 |
| Cap On Liability | 3 | 0 | 1 | 4 | 4 | 0.75 | 0.38 | 0.50 |
| Notice Period (raw) | 5 | 7 | 0 | 0 | 0 | 0.42 | 1.00 | 0.59 |
| ALL (aligned) | 54 | 1 | 4 | 7 | 18 | 0.92 | 0.83 | 0.87 |
| ALL (raw, no alignment) | 57 | 7 | 4 | 4 | 12 | 0.84 | 0.88 | 0.86 |

## Verified vs proposed

| status | predictions | correct | precision |
|---|---|---|---|
| verified | 48 | 46 | 0.96 |
| proposed | 11 | 8 | 0.73 |
