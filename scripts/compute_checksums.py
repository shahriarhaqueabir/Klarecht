#!/usr/bin/env python3
"""Compute SHA256 checksums for model files.

Usage:
    python scripts/compute_checksums.py --models-dir E:/Projects/ai/models
    python scripts/compute_checksums.py --file path/to/model.gguf

Output can be pasted into MODEL_CHECKSUMS in src/app/api/models/download/route.ts
"""

import argparse
import hashlib
import json
from pathlib import Path


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(8192), b""):
            h.update(chunk)
    return h.hexdigest()


def main():
    parser = argparse.ArgumentParser(
        description="Compute SHA256 checksums for GGUF models"
    )
    parser.add_argument("--models-dir", help="Directory containing .gguf files")
    parser.add_argument("--file", help="Single file to checksum")
    parser.add_argument("--output", default="checksums.json", help="Output JSON file")
    args = parser.parse_args()

    results = {}

    if args.file:
        p = Path(args.file)
        if p.exists():
            results[p.name] = sha256_file(p)
            print(f"{p.name}: {results[p.name]}")
    elif args.models_dir:
        d = Path(args.models_dir)
        for f in sorted(d.glob("*.gguf")):
            h = sha256_file(f)
            results[f.name] = h
            print(f"{f.name}: {h}")
    else:
        print("Provide --models-dir or --file")
        return

    with open(args.output, "w") as f:
        json.dump(results, f, indent=2)
    print(f"\nSaved to {args.output}")


if __name__ == "__main__":
    main()
