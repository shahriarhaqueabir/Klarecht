# MVP translation benchmark

Run date: 2026-11-29
Model: Hy-MT3-1.8B-Q4_K_M.gguf
Command: `KLARECHT_BENCH_MODEL="E:\Projects\ai\models\Hy-MT3-1.8B-Q4_K_M.gguf" python scripts/benchmark_models.py`
Sample: 30 norms from `data/german-law.db`, deterministic `ORDER BY id`; each norm translated uncached, then cached.

| Metric | p50 (ms) | p95 (ms) |
| --- | ---: | ---: |
| Uncached translation | 900.06 | 1728.42 |
| Cached translation | 27.05 | 47.47 |

Legal-term spot checks: 30 source/target pairs, literal presence only. `§` was preserved in every sampled source that contained it; `Absatz` was usually rendered as `(n)` and `BGB` was preserved when present. This is not an accuracy verdict.

## Targeted translation examples (uncached, real model)

- `Art. 1 GG: Die Würde des Menschen ist unantastbar.`
  → `Article 1 of the Basic Law: Human dignity is inviolable.`
- `§ 823 Abs. 1 BGB: Wer vorsätzlich oder fahrlässig ... verletzt, ist dem anderen zum Schadensersatz verpflichtet.`
  → `\u0015 823 Abs. 1 BGB: Any person who, intentionally or negligently, unlawfully infringes the life, body, health, freedom, property, or any other right of another is liable to the other for damages.`
- `§ 125 BGB: Ein Rechtsgeschäft, das die gesetzlich vorgeschriebene Form nicht beachtet, ist nichtig.`
  → `\u0015 125 BGB: A legal transaction that fails to observe the legally prescribed form is void.`
- `Art. 2 Abs. 1 GG: Jeder hat das Recht auf die freie Entfaltung seiner Persönlichkeit ...`
  → `Article 2(1) of the Basic Law: Every person has the right to the free development of their personality, insofar as they do not violate the rights of others and do not contravene the constitutional order or the law of morality.`

Observation: in two longer outputs the section sign was emitted as U+0015 (`\u0015`) rather than `§`. The benchmark does not measure legal-translation accuracy.
