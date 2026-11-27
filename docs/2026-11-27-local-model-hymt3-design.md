# Design: Replace stale Local AI model recommendations with one Hy-MT3 model

Date: 2026-11-27
Status: Approved in conversation; awaiting spec review and implementation plan

## Problem

The Local AI mode asks users to install two models that are not usable today:

- `german-legal:latest` (advertised as 6.6 GB) is a custom Modelfile that is not publicly pullable.
- `qwen2.5:1.5b-translate` (advertised as 1 GB) does not exist on Ollama. The real community translator is `lauchacarro/qwen2.5-translator`; the advertised tag only appears in this repo's own copy.

`ollama list` on the target machine returned no models at all, so these strings are purely aspirational. Stale references are spread across model constants, the model selector, settings, onboarding, translation code, i18n copy, and project docs. The user wants one simple, current model that handles translation and search over the complete German law list.

## Verified model choice

Single recommended model:

```
hf.co/tencent/Hy-MT3-1.8B-GGUF:Q4_K_M
```

Verified facts (2026-11-27):

- Source: <https://huggingface.co/tencent/Hy-MT3-1.8B-GGUF> — the official Tencent repo on Hugging Face.
- Licence: Apache-2.0.
- Size: ~1.35 GB for the Q4_K_M quantisation.
- Hugging Face documents `ollama run hf.co/tencent/Hy-MT3-1.8B-GGUF:Q4_K_M`, so Ollama can pull and run the HF tag directly.
- Supports all nine app languages: `de`, `en`, `tr`, `ar`, `fr`, `es`, `pl`, `uk`, `ru`.
- Released three days before this design — current, not stale.

It is a translation-first model. Using it for chat and guidance is an explicit, accepted trade-off: those answers will be translation-flavoured and will not provide genuine multi-step legal reasoning. That limitation must be stated in the UI copy rather than hidden.

Search over the full law list remains FTS5. Embeddings are optional plumbing, not the recommended search path; vector/hybrid endpoints stay available but are no longer pushed on users.

## Goals

1. One recommended, publicly pullable model for the generative Local AI roles: chat, guidance, and translation. Embedding code stays available but no embed model is recommended or pushed in setup.
2. All user-facing copy names only that model and is honest about its strengths and limits.
3. Translation fallback works between any two of the nine supported app languages, matching what the model can actually do.
4. Existing callers keep compiling; no unrelated user work is swept.

## Non-goals

- No model pull, install, download, or live model smoke test.
- No changes to the SQLite schema, FTS5 search, `/api/embed`, or `/api/search/hybrid`.
- No changes to `model-manager.ts` (the separate node-llama-cpp GGUF download catalog).
- No removal of the chat/guidance features; they stay available with the honest caveat.
- No commits beyond the spec commit in this phase; no push, tag, release, or deploy.

## Changes

### `nextjs/src/lib/model-constants.ts`

- Add one canonical constant:
  `export const LOCAL_MODEL = "hf.co/tencent/Hy-MT3-1.8B-GGUF:Q4_K_M" as const;`
- Keep `ANALYSIS_MODEL` and `TRANSLATION_MODEL` exported as aliases pointing to `LOCAL_MODEL`. Their current importers (`guidance.ts`, `useChatStrategy.ts`, `guidance/page.tsx`, `translate-server.ts`, `explain/route.ts`) stay source-compatible.
- `RECOMMENDED_LOCAL_MODELS` becomes a single-entry tuple: `[LOCAL_MODEL]`.
- `RecommendedModel` remains derived from that tuple.
- Rewrite the header comment to describe one translation-first model instead of a 6.6 GB analysis model plus a 1 GB translator.

### `nextjs/src/lib/model-selector.ts`

- Prepend `"hy-mt3"` to `CHAT_MODEL_PRIORITY` and `TRANSLATE_MODEL_PRIORITY`. The substring match is case-insensitive, so it matches `hf.co/tencent/Hy-MT3-1.8B-GGUF:Q4_K_M`.
- Replace the hardcoded chat fallback (`hf.co/empero-ai/Qwythos-9B-Claude-Mythos-5-1M-GGUF:Q4_K_M`) and translate fallback (`hf.co/empero-ai/Qwen3.8-4B-Distill-GGUF:Q4_K_M`) with `LOCAL_MODEL`.
- Leave env overrides (`OLLAMA_MODEL`, `OLLAMA_TRANSLATE_MODEL`) and `EMBED_MODEL_PRIORITY` / `OLLAMA_EMBED_MODEL` untouched. Users may still override any role; the embed fallback stays `nomic-embed-text:latest` because embed code is kept, only no longer recommended.
- Update the comments on the priority lists so they describe the new first choice.

### `nextjs/src/lib/translate-server.ts`

- Replace the four stale `TranslateGemma:4b` comments/strings (lines ~36, ~145, ~735, ~889) with Hy-MT3 wording.
- Widen `callOllamaTranslate` from the DE↔EN-only gate:
  - Remove `const supported = new Set(["de", "en"])` and its early return.
  - Keep the `sourceLang === targetLang` short-circuit.
  - Replace the hardcoded `direction` with names from the existing `OLLAMA_LANG_NAMES` map (`Record<string, string>` already contains all nine languages).
  - Build the prompt from `OLLAMA_LANG_NAMES[sourceLang]` and `OLLAMA_LANG_NAMES[targetLang]`, preserving the "return only the translation" instruction.
  - Unknown/unsupported codes fall back to `null` (no call), rather than sending a malformed prompt.
- Keep the existing `/api/generate` call, 3 s translate timeout, probe check, and cache behaviour unchanged.
- Keep term-map fast paths and LibreTranslate/stop-word fallbacks unchanged.

### `nextjs/src/lib/types.ts`

- Replace the `MODE_LABELS.local.description` string at line 47. New copy must say: connects to local Ollama at `localhost:11434`; one recommended model `hf.co/tencent/Hy-MT3-1.8B-GGUF:Q4_K_M`; translation-first and strongest for translation; chat/guidance answers are translation-flavoured, not deep legal reasoning; search works over the full law list via FTS5; fully offline.

### `nextjs/src/app/settings/page.tsx`

- Replace the two recommendation cards (lines ~474-508) with one card: "Recommended — Translation-first Local AI", model tag `hf.co/tencent/Hy-MT3-1.8B-GGUF:Q4_K_M (~1.35 GB)`, and `ollama pull hf.co/tencent/Hy-MT3-1.8B-GGUF:Q4_K_M` as the only pull command.
- Card copy: best for DE↔X and cross-language translation across all nine app languages; also used for chat/guidance; chat/guidance answers are translation-flavoured rather than deep legal reasoning; law search stays local FTS5.
- Update the connection-steps "Pull your model(s)" command (line ~549) to the same single pull command.
- Remove the unused `RECOMMENDED_LOCAL_MODELS` import at line 22 if it is still unused after the edit.
- Keep the "Use Any Ollama Model" note and env-override behaviour intact.

### `nextjs/src/components/onboarding-wizard.tsx`

- Replace the hardcoded model line at line 324 (`german-legal:latest + qwen2.5:1.5b-translate`) with the single Hy-MT3 tag.
- Leave the capability chips as-is; they are driven by `/api/capabilities` and honestly show vector search as unavailable until real embeddings exist.

### i18n copy

Update `onboarding.mode_local_detail` in `nextjs/src/lib/i18n/en.ts` (line 107), `ar.ts` (~128), `es.ts` (~139), `fr.ts` (~142), `pl.ts` (~130), `ru.ts` (~128), `tr.ts` (~150), and `uk.ts` (~141). Each locale gets one-model copy naming the Hy-MT3 tag, its ~1.35 GB size, all-nine-language translation, the translation-flavoured chat caveat, and FTS5 search over the full law list. Preserve each file's existing language and tone; do not touch the unrelated `~1GB` Browser-AI strings. `de.ts` already has generic copy with no stale model names, so leave it unchanged.

### Project docs

- `CLAUDE.md`: update the Search line to describe FTS5 with optional Ollama vector embeddings (no fixed embed model as the recommendation) and the AI line to name `hf.co/tencent/Hy-MT3-1.8B-GGUF:Q4_K_M` as the single local model.
- `README.md`: replace `ollama pull qwen2.5:1.5b-translate` commands (lines ~172, ~187) with the Hy-MT3 pull command; remove `ollama pull nomic-embed-text:latest` from the required setup steps (lines ~171, ~186) and describe vector search as optional, with a note that anyone enabling it must pull an embedding model separately; update the feature bullet at line ~120 accordingly.
- `CONTRIBUTING.md`: remove `ollama pull nomic-embed-text:latest` from setup (line ~33); change the chat/guidance recommendation at line ~60 to the single Hy-MT3 model; mark embeddings optional at line ~61.
- `docs/GermaWorkflow.md`: update lines ~28 and ~36 from `qwen2.5:1.5b-translate` and `german-legal` to the Hy-MT3 tag; keep the optional-vector-search note at line ~21 but drop the fixed `nomic-embed-text` name.
- `.github/copilot-instructions.md`: drop the fixed `nomic-embed-text` name from the Search line (~11) in favour of optional vector embeddings.
- `docs/LLAMA_CPP_MIGRATION.md` is a historical migration record. Leave its old model names untouched.

## Verification

After implementation, in `E:\Projects\repos\private\Klarecht\nextjs`:

1. `npm run lint` — no new errors.
2. `npx tsc --noEmit` — clean.
3. `npm test -- --run` — all existing suites pass.
4. Add focused tests where they already exist for model selection/translation, or add a small test file if none covers it: assert that chat/translate selection prefers `hy-mt3`, that both fallbacks equal `LOCAL_MODEL`, and that `callOllamaTranslate`/prompt construction accepts a non-DE/EN pair such as `tr` → `ar`.
5. Grep the repo for `german-legal`, `qwen2.5:1.5b-translate`, `TranslateGemma`, and `ollama pull nomic-embed-text` — only intentional historical references in `docs/LLAMA_CPP_MIGRATION.md` may remain.
6. `git diff --check` and a status check confirming only intended paths changed. No push.

## Risks and trade-offs

- **Chat/guidance quality.** Hy-MT3 is translation-tuned. Answers may be terse or translation-like. Accepted by the user and disclosed in copy; no second general model will be recommended.
- **Third-party HF tag.** `hf.co/...` depends on Ollama's Hugging Face namespace and the Tencent repo staying available. Verified today; if it disappears, users still get the "use any Ollama model" path and env overrides.
- **Widened translation.** All nine languages now go through the Ollama fallback rather than only DE↔EN. Term-map and stop-word fallbacks remain first, so behaviour only changes when Ollama is present. The 3 s timeout is unchanged and failures still return the original text.
- **Embeddings.** Vector/hybrid search remains callable but no model is recommended for it. Capability reporting already keys off stored embeddings, so it stays honest.

## Decisions made during brainstorming

- Approach: single model only; drop the embed-model ask but keep embed code.
- Exact model supplied by the user: `hf.co/tencent/Hy-MT3-1.8B-GGUF:Q4_K_M`.
- Handling of the translation-only nature: use Hy-MT3 for every role, accept translation-flavoured chat/guidance, and say so in the UI.
- Widen translation fallback from DE↔EN to all nine app languages: approved.
