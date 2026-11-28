#!/usr/bin/env python3
"""Benchmark on-demand local translation for the Klarecht MVP.

The benchmark reads 30 deterministic norms from data/german-law.db, asks
/api/translate for an uncached and a cached translation of each norm, and
prints p50/p95 latency plus a non-judgmental legal-term spot-check table.

Environment:
    KLARECHT_BENCH_MODEL       Path to the placed Hy-MT3 GGUF. Required.
    KLARECHT_BENCH_BASE_URL    API base URL. Defaults to http://localhost:3000.

Usage:
    python scripts/benchmark_models.py
"""

import json
import math
import os
import sqlite3
import time
import urllib.request
from pathlib import Path
from typing import Iterable, Sequence

DEFAULT_BASE_URL = "http://localhost:3000"
SAMPLE_SIZE = 30
SOURCE_LANG = "de"
TARGET_LANG = "en"
LEGAL_TERMS = ("§", "Absatz", "BGB", "GG", "Art.")
SKIP_MESSAGE = "benchmark skipped: translation model not available"


def percentile(values: Sequence[float], pct: float) -> float:
    """Return the nearest-rank percentile for a non-empty sequence."""
    if not values:
        return 0
    ordered = sorted(values)
    rank = math.ceil((pct / 100) * len(ordered))
    rank = max(1, min(len(ordered), rank))
    return ordered[rank - 1]


def spot_check_terms(pairs: Iterable[tuple[str, str]]) -> dict:
    """Record literal legal-term presence without asserting translation accuracy."""
    terms = []
    for source, target in pairs:
        terms.append(
            {
                "source": source,
                "target": target,
                "markers": {
                    term: {
                        "source": term in source,
                        "target": term in target,
                    }
                    for term in LEGAL_TERMS
                },
            }
        )
    return {"checked": len(terms), "terms": terms}


def configured_model_path() -> Path | None:
    raw = os.environ.get("KLARECHT_BENCH_MODEL", "").strip()
    if not raw:
        return None
    candidate = Path(raw).expanduser()
    return candidate if candidate.is_file() else None


def api_base_url() -> str:
    return os.environ.get("KLARECHT_BENCH_BASE_URL", DEFAULT_BASE_URL).rstrip("/")


def post_json(endpoint: str, payload: dict) -> dict:
    request = urllib.request.Request(
        f"{api_base_url()}{endpoint}",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=120) as response:
        return json.loads(response.read().decode("utf-8"))


def load_samples(db_path: Path, limit: int = SAMPLE_SIZE) -> list[dict]:
    if not db_path.is_file():
        raise FileNotFoundError(f"database not found: {db_path.name}")
    with sqlite3.connect(db_path) as connection:
        rows = connection.execute(
            """
            SELECT id, law_key, norm_id, content
            FROM norms
            WHERE content IS NOT NULL AND TRIM(content) <> ''
            ORDER BY id
            LIMIT ?
            """,
            (limit,),
        ).fetchall()
    return [
        {
            "id": row[0],
            "law_key": row[1],
            "norm_id": row[2],
            "text": row[3],
        }
        for row in rows
    ]


def translate_once(text: str, use_cache: bool) -> tuple[float, dict]:
    started = time.perf_counter()
    result = post_json(
        "/api/translate",
        {
            "text": text,
            "sourceLang": SOURCE_LANG,
            "targetLang": TARGET_LANG,
            "useCache": use_cache,
        },
    )
    elapsed_ms = round((time.perf_counter() - started) * 1000, 2)
    if result.get("error"):
        raise RuntimeError(str(result["error"]))
    if result.get("source") == "unavailable":
        raise RuntimeError("translation unavailable on the running server")
    return elapsed_ms, result


def print_spot_checks(report: dict) -> None:
    print("\nLegal-term spot checks (literal presence only; not an accuracy verdict):")
    for item in report["terms"]:
        source_preview = item["source"].replace("\n", " ")[:64]
        target_preview = item["target"].replace("\n", " ")[:64]
        markers = ", ".join(
            f"{term}={int(data['source'])}/{int(data['target'])}"
            for term, data in item["markers"].items()
        )
        print(f"  {source_preview!r} -> {target_preview!r} [{markers}]")


def main() -> int:
    model_path = configured_model_path()
    if model_path is None:
        print(SKIP_MESSAGE)
        return 0

    db_path = Path(__file__).resolve().parent.parent / "data" / "german-law.db"
    samples = load_samples(db_path)
    if not samples:
        print("benchmark skipped: no non-empty norms found")
        return 0

    uncached: list[float] = []
    cached: list[float] = []
    checked_pairs: list[tuple[str, str]] = []

    for sample in samples:
        uncached_ms, uncached_result = translate_once(sample["text"], False)
        cached_ms, cached_result = translate_once(sample["text"], True)
        uncached.append(uncached_ms)
        cached.append(cached_ms)
        checked_pairs.append(
            (sample["text"], str(cached_result.get("translation", "")))
        )

    report = spot_check_terms(checked_pairs)
    print(f"Model: {model_path.name}")
    print(f"Sample: {len(samples)} deterministic norms")
    print(f"uncached_p50_ms: {percentile(uncached, 50)}")
    print(f"uncached_p95_ms: {percentile(uncached, 95)}")
    print(f"cached_p50_ms: {percentile(cached, 50)}")
    print(f"cached_p95_ms: {percentile(cached, 95)}")
    print_spot_checks(report)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
