# cost eval 2026-11-30 (7ff4ebc, uncommitted changes)

Window: since 2026-11-30T12:42:47.700Z. Prices: OpenAI from Langfuse's model table; Jev $0.042 per million input tokens (src/server/cost.ts).

## Per document (ingest → extraction → review)
| document | tokens | ingest | extract | review | extract wall | review wall |
|---|---|---|---|---|---|---|
| apollo-endosurgery-manufacturing-and-sup | 11908 | $0.0002 | $0.096 | $0.091 | 34.71 s | 27.96 s |
| adianutrition-inc-04-01-2005-ex-10-d2-re | 6956 | $0.0001 | $0.072 | $0.087 | 30.73 s | 32.72 s |
| 2themartcominc-19990826-10-12g-ex-10-10- | 7375 | $0.0001 | $0.058 | $0.086 | 23.34 s | 27.33 s |
| americasshoppingmallinc-12-10-1999-ex-10 | 4260 | $0.0001 | $0.041 | – | 16.50 s | – |
| alliedesportsentertainmentinc-20190815-8 | 9723 | $0.0002 | $0.070 | – | 23.75 s | – |
| americanphysicianscapitalinc-03-31-2003- | 5319 | $0.0001 | $0.046 | – | 21.18 s | – |

Per 1,000 contract tokens: ingest $0.0000, extraction $0.0084. DORA review (15 rules), mean per contract: $0.088 (scales with the rule count more than with contract length).

## Per question
41 questions, 33 answered (the rest abstained before generation). Cost of an answered question: p50 $0.0032, p95 $0.0048; all questions: mean $0.0026.
Cost by model: gpt-5.4-mini 85%, jev-1.14.0 15%, text-embedding-3-small 0%.

| stage | n | p50 | p95 |
|---|---|---|---|
| embed query | 41 | 0.20 s | 0.25 s |
| SQL (hybrid) | 41 | 0.02 s | 0.04 s |
| Jev re-rank | 40 | 0.20 s | 0.23 s |
| abstention gate | 41 | 0.00 s | 0.00 s |
| generate answer | 33 | 1.39 s | 2.02 s |
| verify citations | 33 | 1.96 s | 2.97 s |
| total | 41 | 3.72 s | 5.08 s |

## Where the tokens go (stage × model)
| stage | model | calls | input tokens | tokens/call | cost |
|---|---|---|---|---|---|
| extract-obligations | gpt-5.4-mini | 127 | 94390 | 743 | $0.318 |
| review-rules | gpt-5.4 | 26 | 30372 | 1168 | $0.234 |
| answer | gpt-5.4-mini | 64 | 72642 | 1135 | $0.092 |
| extract-key-terms | gpt-5.4-mini | 6 | 29992 | 4999 | $0.038 |
| review-rules | jev-1.14.0 | 71 | 597344 | 8413 | $0.025 |
| extract-key-terms | jev-1.14.0 | 54 | 545552 | 10103 | $0.023 |
| answer | jev-1.14.0 | 40 | 385433 | 9636 | $0.016 |
| review-classify | jev-1.14.0 | 4 | 98300 | 24575 | $0.0041 |
| extract-obligations | jev-1.14.0 | 18 | 93862 | 5215 | $0.0039 |
| ingest-embed | text-embedding-3-small | 6 | 45541 | 7590 | $0.0009 |
| review-rules | text-embedding-3-small | 45 | 1890 | 42 | $0.0000 |
| extract-key-terms | text-embedding-3-small | 48 | 450 | 9 | $0.0000 |
| answer | text-embedding-3-small | 41 | 427 | 10 | $0.0000 |

## Prompt caching (OpenAI caches prompt prefixes ≥ 1,024 tokens automatically)
| pipeline | input tokens | cached | share |
|---|---|---|---|
| ask | 458502 | 42112 | 9% |
| review | 727906 | 0 | 0% |
| extract | 764246 | 0 | 0% |
| ingest | 45541 | 0 | 0% |

## Back of the envelope
A 25,000-token contract (~40 pages): ingest $0.0005 + extraction $0.210 + DORA review $0.088 = **$0.299**. A question: **$0.0032** (p50), p95 latency **5.08 s** (p50 3.72 s).
