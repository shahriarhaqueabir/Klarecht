# Design: MVP showcase — law search plus fast, accurate local translation

Date: 2026-11-28
Status: Approved in conversation; awaiting implementation plan

## Problem

Klarecht currently presents four AI surfaces (chat, guidance, search, translation) backed by three competing model paths: Ollama model tags, an Ollama-first `ai-provider.ts`, and a `node-llama-cpp` local runtime. The result is stale copy (`german-legal:latest`, `qwen2.5:1.5b-translate`), a translation call that reuses the chat model, a `source: "ollama"` label on responses that may not have used Ollama, and a search endpoint that parses `hybrid=true` but ignores it.

The MVP showcase needs two things to work well: **find the right German law quickly** and **translate the relevant text accurately, locally**. Everything else should be dormant, not deleted, so existing work is preserved.

## Approved decisions

| Question | Decision |
| --- | --- |
| Chat scope | Hide from MVP UI; keep code and API dormant for later |
| Guidance / Explain | Hide with chat |
| Search scope | FTS-first with a visible semantic toggle; fix known bugs |
| Semantic query model | Add guided nomic-embed GGUF; degrade gracefully when absent |
| Translation model | Keep Hy-MT3-1.8B Q4_K_M GGUF |
| Translation runtime | `node-llama-cpp`, direct GGUF load; no Ollama path in the MVP |
| Translation placement | Law/norm detail, on demand, side-by-side with original |
| Translation scope | Law title + currently viewed norm/paragraph |
| Target languages | Nine app languages: de, en, tr, ar, fr, es, pl, uk, ru |
| Model acquisition | Detect existing/custom dirs + guided manual placement; no bundling, no auto-fetch |
| Success criteria | Add a small benchmark run; report measured p50/p95 and term spot-checks |
| Implementation approach | Full local-AI consolidation (one authority), not a minimal slice |

These decisions supersede the earlier "one Hy-MT3 model for chat, guidance, and translation via Ollama" direction in `docs/2026-11-27-local-model-hymt3-design.md` and `docs/2026-11-27-local-model-hymt3-plan.md`. Hy-MT3 remains the translation model, but the runtime and product scope changed. The earlier docs are historical records; new implementation follows this design.

## Verified facts used by this design

- Hy-MT3-1.8B-GGUF Q4_K_M: 1,348,432,160 bytes (~1.35 GB), Apache-2.0, translation-first, official Tencent Hugging Face repo. No exact German-legal head-to-head against Qwen3-1.7B Q8_0 exists; Hy-MT3 is chosen for translation role fit, not a measured accuracy win.
- Qwen3-1.7B Q8_0 is 1,834,426,016 bytes and is the better general chat/reasoning model. It is not part of this MVP.
- nomic-embed-text GGUF: ~274 MB. The DB already holds 107,814 nomic vectors across 107,864 norms (6,147 laws), all `nomic-embed-text:latest`, 768 dimensions.
- Combined model footprint for this design: ~1.62 GB (Hy-MT3 + nomic). Klarecht data adds ~1.09 GB.
- `E:\Projects\ai\models` has other GGUFs but no Hy-MT3; detection must handle "models exist, wrong model missing" honestly.
- No GPU accelerator is available here: `node-llama-cpp` falls back from CUDA to Vulkan to CPU. CPU inference is the baseline.

## Goals

1. The showcase exposes only search and on-demand translation.
2. Search by law name, number, id/key, and full-text content works correctly, including paging and totals.
3. Semantic mode is available, genuine, and honestly disabled when its embedder is absent.
4. Hy-MT3 translation works through `node-llama-cpp` with caching, a dedicated model slot, bounded waits, and correct response labels.
5. One model/config authority replaces the Ollama-first fallback chain and stale catalog entries.
6. Existing uncommitted user work is never swept; no push, PR, deploy, release, or visibility change.

## Non-goals

- No deletion of chat/guidance code, API routes, or tests.
- No bundling of large models and no automatic network download.
- No SQLite schema change; stored embeddings are reused as-is.
- No German-legal accuracy claim without a measured benchmark in this repo.
- No GPU requirement; no chat-quality improvement work.
- No purchase of a code-signing certificate.

---

## Section 1 — Shape and MVP surface

The showcase has exactly two user-facing capabilities: **German law search** and **on-demand translation**. Everything else becomes dormant code, not deleted code.

A single `nextjs/src/lib/mvp.ts` flag (`chat: false, guidance: false`) becomes the source of truth:

- `nextjs/src/components/nav-bar.tsx` drops Chat and Guidance links.
- `nextjs/src/app/page.tsx` hero drops the "local/chat" mode card; Basic mode goes straight to `/search`.
- `nextjs/src/app/settings/page.tsx` drops chat/guidance controls.
- `nextjs/src/app/chat/`, `nextjs/src/app/guidance/`, `nextjs/src/app/api/chat/`, `nextjs/src/app/api/guidance/`, and `nextjs/src/app/api/explain/` return `notFound()`/404 through a shared guard while their files stay in the tree.
- `nextjs/src/hooks/useCapabilities.ts` and `nextjs/src/app/api/capabilities/route.ts` stop presenting chat/guidance as user options but keep the fields internally so dormant code still typechecks.
- Translation is not a top-level nav item; it lives inside law/norm detail, keeping the showcase content-first.

A test asserts disabled surfaces stay unavailable so the dormant code cannot rot silently.

## Section 2 — Search (FTS-first + honest semantic toggle)

Search stays deterministic by default. `/search` queries law name, number, key/id, and full text through FTS5 with LIKE fallback. A visible "Semantic" toggle uses stored nomic-embed vectors for genuine meaning matching.

Known bugs are fixed as part of this work:

- `nextjs/src/lib/search.ts` (~lines 51–98): move JS filters (category, lawKey) into SQL **before** `LIMIT/OFFSET`, so later pages are not missing rows.
- `nextjs/src/app/api/search/route.ts`: call `hybridSearch()` when `hybrid=true` instead of parsing and ignoring it; compute totals with the same predicate as the result query, not a plain LIKE.
- Replace the fixed `0.6/0.4` fusion with rank-aware scoring; preserve sort and law grouping; dedupe cluster duplicates.
- `searchNormsByVector()`: stop loading all 107,814 embeddings per query; use a bounded candidate path.

The toggle degrades gracefully: with no query embedder configured it is disabled with a clear note ("install nomic-embed GGUF to enable") and FTS remains the default. Term expansion must never be presented as semantic search.

## Section 3 — Translation

Hy-MT3-1.8B Q4_K_M GGUF is loaded directly through `node-llama-cpp`. No Ollama tag, no chat-model reuse, no large bundled LLM.

Placement is law/norm detail only. The user picks a target language (de, en, tr, ar, fr, es, pl, uk, ru) and gets the law title plus the currently viewed norm/paragraph translated **side-by-side** with the German original. Result snippets are never translated; the original legal wording stays visible.

Behavior:

- `nextjs/src/lib/llm.ts` gains a dedicated `translate` slot, separate from chat and embed, with its own load path and idle timeout.
- `nextjs/src/lib/ai-provider.ts` no longer falls back to Ollama; the local path is authoritative. `TRANSLATION_MODEL = "qwen2.5:1.5b-translate"` and every `source: "ollama"` label are removed.
- Cache key is `sha256(text + sourceLang + targetLang + modelId)` in the existing translation cache table; repeat translations are instant and offline.
- A bounded first-translation timeout shows progress; on timeout show the German original plus a clear error, never a hallucinated partial translation.
- The translation prompt forbids summarizing or paraphrasing; legal terms must be preserved literally.

`nextjs/src/app/api/translate/route.ts` reports `source: "node-llama-cpp"`.

## Section 4 — Local-AI consolidation

The AI layer gets one authority instead of three competing ones.

- `nextjs/src/lib/model-manager.ts` catalog becomes two first-class roles: **Translator** (Hy-MT3-1.8B Q4_K_M, 1.35 GB) and **Embedder** (nomic-embed GGUF, ~274 MB). Gemma/Qwen/Ollama chat entries leave the catalog. Custom model dirs and already-present GGUFs remain supported.
- `nextjs/src/lib/llm.ts` holds three explicit slots — translate, embed, dormant chat — each with its own lifecycle.
- `nextjs/src/lib/ai-provider.ts` drops the Ollama fallback entirely. `nextjs/src/lib/ollama.ts` may remain on disk but is unreferenced by the MVP path.
- Onboarding (`nextjs/src/components/onboarding-wizard.tsx`, `nextjs/src/components/model-onboarding.tsx`) shows exact filenames, byte sizes, and checksums, detects existing GGUFs, and asks which model to place. No auto-download, no bundling.
- Repo-root `checksums.json` is the single canonical checksum file; the nonexistent `data/checksums.json` path is not used. It gets corrected nomic and Hy-MT3 entries — the current nomic value was copied from the Gemma mmproj checksum.
- Stale copy is scrubbed from `nextjs/src/app/settings/page.tsx` and the en/ar/fr/pl/ru/tr/uk i18n files: no `german-legal:latest (6.6GB)` and no `qwen2.5:1.5b-translate (1GB)`.
- Capability reporting covers database, search, embeddings, translation, and models; chat/guidance are internal only.
- CPU-only is the baseline; GPU remains a bonus where available, never a requirement.

## Section 5 — Verification and evidence

No success claims without fresh command output, all run from `E:\Projects\repos\private\Klarecht\nextjs`:

1. `npx tsc --noEmit` — clean.
2. `npm run lint` — no new errors.
3. `npm test` — existing 239 tests plus new tests for the MVP flag, search filters/totals/fusion, translation cache and labels, and the corrected catalog/checksums.
4. `npx playwright test` with screenshots. Flows: search by name / number / id / full-text phrase; semantic toggle enabled vs. disabled; missing-model onboarding with a simulated model dir; translation side-by-side in norm detail using a small stand-in GGUF so CI does not need the 1.35 GB model; chat/guidance routes confirm unavailable.
5. Benchmark on a fixed 20–30 norm German-law sample: p50/p95 for uncached and cached translation reported separately, plus a legal-term spot-check table. CPU-only, measured not estimated. If the sample run cannot finish, report that honestly rather than quoting a target.
6. Fresh-eyes review of the spec, then `/review` on the implementation diff.
7. Every commit uses explicit paths so pre-existing WIP is never swept. No push, PR, deploy, release, or visibility change.

---

## Risks and trade-offs

- **CPU speed.** 1.8B local inference is slow. The honest wins are caching, bounded waits, and measured numbers. "Fast" is not claimed in absolute terms.
- **Model acquisition.** Manual placement is safer but adds setup friction. Guided detection and exact file/checksum details mitigate it without hidden network calls.
- **Semantic search cost.** Stored vectors exist, but query embedding needs a second small model. Graceful degradation keeps Basic mode usable without it.
- **Hidden code rot.** Dormant chat/guidance code can drift. The availability test and the single MVP flag keep the boundary visible.
- **Translation fidelity.** No independent German-legal benchmark exists for this model pair. The spot-check table is evidence, not a general accuracy claim.
- **Large WIP.** Many target files already have uncommitted changes. Explicit-path commits and no stash/clean are mandatory; the plan must sequence edits in small attributable pairs.
- **Prior docs conflict.** The 2026-11-27 design/plan still describe the Ollama approach. This design supersedes them; the implementation plan must state that explicitly so an executor does not follow stale steps.

## Decisions made during brainstorming

- Hide chat/guidance from UI but keep code; do not delete.
- Search: FTS + semantic toggle with known bugs fixed.
- Translation: Hy-MT3 Q4_K_M via `node-llama-cpp`, on demand in norm detail, side-by-side, cached.
- Guided manual model setup; no auto-download or bundling.
- Add a small nomic-embed GGUF for query vectors with graceful fallback.
- Nine app languages.
- Benchmark required; report measured latency and term spot-checks.
- Approach chosen: full local-AI consolidation rather than a narrow showcase slice or search-only first phase.
