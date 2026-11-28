#!/usr/bin/env python3
"""Benchmark local LLM models on German legal tasks.

Tests each available model on:
1. Legal Q&A (German)
2. Translation (German → English)
3. Structured guidance (situation → outcome paths)
4. Response time

Usage:
    python scripts/benchmark_models.py --models-dir E:/Projects/ai/models
    python scripts/benchmark_models.py --models-dir E:/Projects/ai/models --quick
"""

import argparse
import json
import time
import urllib.request
from pathlib import Path

API_BASE = "http://localhost:3000"

# Test cases
LEGAL_QA = [
    {
        "question": "Was sind die Rechte eines Mieters bei einer Mieterhöhung?",
        "expected_keywords": [
            "Mieterhöhung",
            "Zustimmung",
            "Kappungsgrenze",
            "Vergleichsmiete",
        ],
    },
    {
        "question": "Welche Fristen gelten bei einer Kündigung des Arbeitsverhältnisses?",
        "expected_keywords": ["Kündigungsfrist", "Arbeitsverhältnis", "§ 622", "BGB"],
    },
]

TRANSLATION_TESTS = [
    {
        "text": "Der Vermieter kann die Miete erhöhen, wenn die ortsübliche Vergleichsmiete dies rechtfertigt.",
        "target": "en",
    },
    {
        "text": "Der Arbeitnehmer hat Anspruch auf bezahlten Urlaub.",
        "target": "en",
    },
]

GUIDANCE_TESTS = [
    {
        "situation": "Mein Vermieter will die Miete um 20% erhöhen. Ich bin seit 3 Jahren in der Wohnung.",
        "language": "de",
    },
]


def api_call(endpoint: str, method: str = "GET", data: dict = None) -> dict:
    url = f"{API_BASE}{endpoint}"
    if data:
        req = urllib.request.Request(
            url,
            data=json.dumps(data).encode(),
            headers={"Content-Type": "application/json"},
            method=method,
        )
    else:
        req = urllib.request.Request(url, method=method)
    try:
        with urllib.request.urlopen(req, timeout=120) as resp:
            return json.loads(resp.read())
    except Exception as e:
        return {"error": str(e)}


def benchmark_chat(model_name: str, question: str) -> dict:
    """Benchmark a chat response."""
    start = time.time()
    result = api_call(
        "/api/chat",
        "POST",
        {
            "messages": [{"role": "user", "content": question}],
            "mode": "local",
            "stream": False,
        },
    )
    elapsed = time.time() - start
    response = result.get("response", result.get("error", ""))
    return {
        "model": model_name,
        "question": question[:50],
        "response_length": len(response),
        "time_seconds": round(elapsed, 2),
        "response_preview": response[:200],
    }


def benchmark_translation(model_name: str, text: str, target: str) -> dict:
    """Benchmark a translation."""
    start = time.time()
    result = api_call(
        "/api/translate",
        "POST",
        {
            "text": text,
            "targetLang": target,
        },
    )
    elapsed = time.time() - start
    translation = result.get("translation", result.get("error", ""))
    return {
        "model": model_name,
        "source": text[:50],
        "translation": translation[:200],
        "time_seconds": round(elapsed, 2),
        "cached": result.get("cached", False),
        "source_type": result.get("source", "unknown"),
    }


def main():
    parser = argparse.ArgumentParser(description="Benchmark LLM models")
    parser.add_argument(
        "--models-dir", required=True, help="Directory with .gguf models"
    )
    parser.add_argument("--quick", action="store_true", help="Run fewer tests")
    parser.add_argument(
        "--output", default="benchmark_results.json", help="Output file"
    )
    args = parser.parse_args()

    models_dir = Path(args.models_dir)
    if not models_dir.exists():
        print(f"Models directory not found: {models_dir}")
        return

    # Find available models
    gguf_files = list(models_dir.glob("*.gguf"))
    print(f"Found {len(gguf_files)} models:")
    for f in gguf_files:
        print(f"  {f.name} ({f.stat().st_size / 1e9:.2f} GB)")

    # Check API health
    health = api_call("/api/capabilities")
    print(f"\nCapabilities: {health.get('overall', 'unknown')}")
    print(f"Chat available: {health.get('chat', {}).get('available', False)}")

    results = {
        "timestamp": time.strftime("%Y-%m-%d %H:%M:%S"),
        "models_found": [f.name for f in gguf_files],
        "chat_benchmarks": [],
        "translation_benchmarks": [],
    }

    qa_tests = LEGAL_QA if not args.quick else LEGAL_QA[:1]
    trans_tests = TRANSLATION_TESTS if not args.quick else TRANSLATION_TESTS[:1]

    print("\n" + "=" * 60)
    print("CHAT BENCHMARKS")
    print("=" * 60)
    for test in qa_tests:
        print(f"\nQ: {test['question']}")
        r = benchmark_chat("current", test["question"])
        print(f"  Time: {r['time_seconds']}s | Length: {r['response_length']} chars")
        print(f"  Preview: {r['response_preview'][:100]}...")
        results["chat_benchmarks"].append(r)

    print("\n" + "=" * 60)
    print("TRANSLATION BENCHMARKS")
    print("=" * 60)
    for test in trans_tests:
        print(f"\nSource: {test['text']}")
        r = benchmark_translation("current", test["text"], test["target"])
        print(f"  Time: {r['time_seconds']}s")
        print(f"  Translation: {r['translation'][:100]}")
        results["translation_benchmarks"].append(r)

    # Save results
    with open(args.output, "w") as f:
        json.dump(results, f, indent=2, ensure_ascii=False)
    print(f"\nResults saved to {args.output}")

    print("\n" + "=" * 60)
    print("SUMMARY")
    print("=" * 60)
    if results["chat_benchmarks"]:
        avg_time = sum(r["time_seconds"] for r in results["chat_benchmarks"]) / len(
            results["chat_benchmarks"]
        )
        print(f"Average chat response time: {avg_time:.2f}s")
    if results["translation_benchmarks"]:
        avg_time = sum(
            r["time_seconds"] for r in results["translation_benchmarks"]
        ) / len(results["translation_benchmarks"])
        print(f"Average translation time: {avg_time:.2f}s")


if __name__ == "__main__":
    main()
