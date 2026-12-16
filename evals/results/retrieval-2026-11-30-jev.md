# Retrieval eval 2026-11-30 (f5ba3ba, uncommitted changes)

48 CUAD questions, each scoped to its own contract. Embeddings: text-embedding-3-small. Re-rankers: cohere (rerank-v3.5), jev (jev-1.14.0).

| config | hit@1 | hit@3 | hit@5 | hit@10 | hit@2k | MRR@10 | ctx@5 tokens | sql p50/p95 ms | rerank p50/p95 ms | jev tokens/q |
|---|---|---|---|---|---|---|---|---|---|---|
| clause-v1 hybrid | 60% | 77% | 90% | 92% | 90% | 0.709 | 1790 | 6/10 |  |  |
| clause-v1 hybrid+jev | 90% | 100% | 100% | 100% | 100% | 0.948 | 1883 | 14/27 | 218/256 | 10723 |
| fixed-800 hybrid | 67% | 90% | 92% | 100% | 81% | 0.785 | 3817 | 4/11 |  |  |
| fixed-800 hybrid+jev | 90% | 100% | 100% | 100% | 100% | 0.948 | 3855 | 12/28 | 208/236 | 9193 |

Misses beyond top 5 for **clause-v1 hybrid+jev**: none
