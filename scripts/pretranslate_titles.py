#!/usr/bin/env python3
"""Pre-translate law titles into English (and optionally other languages).

Uses the /api/translate/batch endpoint to translate law titles in batches.
Results are cached in the translations_cache table for instant offline access.

Usage:
    python scripts/pretranslate_titles.py [--lang en] [--batch-size 50] [--dry-run]
"""

import argparse
import json
import sqlite3
import sys
import time
from pathlib import Path

DB_PATH = Path(__file__).parent.parent / "data" / "german-law.db"
API_BASE = "http://localhost:3000"


def get_untranslated_laws(
    db: sqlite3.Connection, lang: str, limit: int = 1000
) -> list[dict]:
    """Get laws whose titles haven't been translated yet."""
    rows = db.execute(
        "SELECT key, title FROM laws WHERE title_en IS NULL LIMIT ?",
        (limit,),
    ).fetchall()
    return [{"key": r[0], "title": r[1]} for r in rows]


def translate_batch(texts: list[str], target_lang: str) -> list[str]:
    """Call the batch translation API."""
    import urllib.request

    data = json.dumps({"texts": texts, "targetLang": target_lang}).encode()
    req = urllib.request.Request(
        f"{API_BASE}/api/translate/batch",
        data=data,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=120) as resp:
            result = json.loads(resp.read())
            return result.get("translations", texts)
    except Exception as e:
        print(f"  API error: {e}", file=sys.stderr)
        return texts


def main():
    parser = argparse.ArgumentParser(description="Pre-translate law titles")
    parser.add_argument("--lang", default="en", help="Target language code")
    parser.add_argument("--batch-size", type=int, default=50, help="Batch size")
    parser.add_argument(
        "--dry-run", action="store_true", help="Show what would be done"
    )
    parser.add_argument(
        "--limit", type=int, default=0, help="Max laws to process (0=all)"
    )
    args = parser.parse_args()

    if not DB_PATH.exists():
        print(f"Database not found: {DB_PATH}", file=sys.stderr)
        sys.exit(1)

    db = sqlite3.connect(str(DB_PATH))
    db.row_factory = sqlite3.Row

    total = db.execute("SELECT COUNT(*) FROM laws WHERE title_en IS NULL").fetchone()[0]
    print(f"Laws needing translation: {total}")

    if args.dry_run:
        sample = db.execute(
            "SELECT key, title FROM laws WHERE title_en IS NULL LIMIT 5"
        ).fetchall()
        for r in sample:
            print(f"  {r['key']}: {r['title']}")
        print(f"\nWould translate {total} titles to {args.lang}")
        return

    limit = args.limit if args.limit > 0 else total
    processed = 0
    errors = 0

    while processed < limit:
        laws = get_untranslated_laws(db, args.lang, args.batch_size)
        if not laws:
            break

        texts = [l["title"] for l in laws]
        print(
            f"Translating batch {processed // args.batch_size + 1} ({len(texts)} titles)..."
        )

        translations = translate_batch(texts, args.lang)

        for law, translation in zip(laws, translations):
            if translation and translation != law["title"]:
                db.execute(
                    "UPDATE laws SET title_en = ? WHERE key = ?",
                    (translation, law["key"]),
                )
            processed += 1

        db.commit()
        time.sleep(0.5)  # Rate limit

        if processed % 500 == 0:
            print(f"  Progress: {processed}/{limit}")

    db.close()
    print(f"Done. Translated {processed} titles. Errors: {errors}")


if __name__ == "__main__":
    main()
