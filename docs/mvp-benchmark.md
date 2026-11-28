# MVP translation benchmark

Run date: 2026-11-28
Model: Hy-MT3-1.8B-Q4_K_M.gguf
Sample: 30 norms from data/german-law.db, deterministic ORDER BY id

| Metric | p50 (ms) | p95 (ms) |
| --- | ---: | ---: |
| Uncached translation | not measured | not measured |
| Cached translation | not measured | not measured |

Legal-term spot checks: not run; requires a placed translation model.

Status: skipped with reason: `benchmark skipped: translation model not available`
