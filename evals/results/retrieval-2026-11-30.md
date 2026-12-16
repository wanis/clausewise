# Retrieval eval 2026-11-30 (54f02a4, uncommitted changes)

48 CUAD questions, each scoped to its own contract. Embeddings: text-embedding-3-small. Re-rank: rerank-v3.5.

| config | hit@1 | hit@3 | hit@5 | hit@10 | hit@2k | MRR@10 | ctx@5 tokens | sql p50/p95 ms |
|---|---|---|---|---|---|---|---|---|
| clause-v1 vector | 50% | 69% | 83% | 92% | 81% | 0.625 | 1725 | 4/7 |
| clause-v1 keyword-and | 0% | 0% | 0% | 0% | 0% | 0.000 | 7 | 2/2 |
| clause-v1 keyword | 52% | 67% | 69% | 71% | 67% | 0.595 | 1053 | 2/2 |
| clause-v1 hybrid | 60% | 77% | 90% | 92% | 90% | 0.709 | 1790 | 3/4 |
| clause-v1 hybrid+rerank | 67% | 79% | 90% | 94% | 88% | 0.753 | 1959 | 25/35 |
| fixed-800 vector | 54% | 77% | 92% | 100% | 75% | 0.701 | 3815 | 3/9 |
| fixed-800 keyword-and | 0% | 0% | 0% | 0% | 0% | 0.000 | 17 | 2/2 |
| fixed-800 keyword | 52% | 65% | 71% | 73% | 63% | 0.599 | 1999 | 2/3 |
| fixed-800 hybrid | 67% | 90% | 92% | 100% | 81% | 0.785 | 3817 | 3/4 |
| fixed-800 hybrid+rerank | 60% | 85% | 96% | 98% | 75% | 0.739 | 3851 | 28/49 |

Misses beyond top 5 for **fixed-800 hybrid**: Exclusivity, Ip Ownership Assignment, Expiration Date, Exclusivity
