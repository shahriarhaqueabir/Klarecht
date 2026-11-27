# Hy-MT3 Local Model Replacement Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` inline for this repo. Do not dispatch subagents; the user chose inline execution and set an explicit cost constraint. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace all stale Local AI model recommendations with the single canonical model `hf.co/tencent/Hy-MT3-1.8B-GGUF:Q4_K_M`, widen translation fallback to all nine app languages, and add transparent local-only setup in onboarding.

**Architecture:** One canonical model constant drives selection, settings copy, onboarding, translation, and local setup. New Next.js route handlers start an already-installed Ollama and pull only the canonical model; a guarded client-side state machine explains, confirms, runs, reports progress, cancels, retries, and verifies each step without persisting onboarding keys. FTS5 remains the search path; vector and hybrid code stay available but are no longer recommended.

**Tech Stack:** Next.js 16 App Router route handlers, React 19, TypeScript strict mode, Vitest 4.1+, Testing Library, better-sqlite3, Ollama REST API, nine-locale i18n.

---

## Ground rules

- Work only in `E:\Projects\repos\private\Klarecht`.
- Run all frontend commands from `E:\Projects\repos\private\Klarecht\nextjs` unless a command says otherwise.
- Do not install Ollama, pull a real model, run a live model smoke test, push, tag, release, deploy, or change repository visibility.
- Do not commit files outside the explicit paths listed in each task. The repo has pre-existing modified and untracked files.
- Do not modify `docs/LLAMA_CPP_MIGRATION.md`; it is a historical migration record.
- Do not modify `model-manager.ts`; it belongs to the separate node-llama-cpp GGUF catalog.
- Do not add persisted onboarding settings keys. Setup progress stays in component state.
- Auto-setup is local only. Hosted requests fail closed with manual instructions.
- Use `errorResponse()` and `successResponse()` from `lib/api-utils.ts` for API responses.
- Every focused test command below is run from `nextjs/`.
- Baseline before implementation: `npm run lint` exits 0, `npx tsc --noEmit` exits 0, `npm test -- --run` reports 239 passing tests.

## File structure

Create:

- `nextjs/src/lib/__tests__/model-constants.test.ts` — canonical constant and aliases.
- `nextjs/src/lib/__tests__/model-selector.test.ts` — Hy-MT3 priority and fallback selection.
- `nextjs/src/lib/__tests__/translate-widen.test.ts` — non-DE/EN Ollama translation fallback.
- `nextjs/src/app/settings/__tests__/settings-local-copy.test.ts` — settings static copy guard.
- `nextjs/src/lib/local-setup-shared.ts` — shared setup header constants and NDJSON progress parser.
- `nextjs/src/lib/__tests__/local-setup-shared.test.ts` — progress parser tests.
- `nextjs/src/lib/local-setup.ts` — server-side loopback, origin, header, JSON body, and model validation.
- `nextjs/src/lib/__tests__/local-setup.test.ts` — local setup guard tests.
- `nextjs/src/lib/local-setup-ollama.ts` — testable PATH lookup, fixed-argument `serve` start, and reachability polling.
- `nextjs/src/lib/__tests__/local-setup-ollama.test.ts` — Ollama detection/start helper tests.
- `nextjs/src/app/api/setup/ollama/start/route.ts` — installed-binary detection and fixed-argument start.
- `nextjs/src/app/api/setup/ollama/start/__tests__/route.test.ts` — start route tests.
- `nextjs/src/app/api/setup/model/pull/route.ts` — canonical-model pull with streamed progress and lock.
- `nextjs/src/app/api/setup/model/pull/__tests__/route.test.ts` — pull route tests.
- `nextjs/src/lib/local-setup-state.ts` — pure setup state reducer.
- `nextjs/src/lib/__tests__/local-setup-state.test.ts` — setup state transition tests.
- `nextjs/src/components/local-model-setup-step.tsx` — guided setup UI.
- `nextjs/src/components/__tests__/local-model-setup-step.test.tsx` — guided setup behavior tests.
- `nextjs/src/lib/i18n/__tests__/key-parity.test.ts` — nine-locale guided-copy key parity.

Modify:

- `nextjs/src/lib/model-constants.ts`
- `nextjs/src/lib/model-selector.ts`
- `nextjs/src/lib/translate-server.ts`
- `nextjs/src/lib/types.ts`
- `nextjs/src/app/settings/page.tsx`
- `nextjs/src/components/onboarding-wizard.tsx`
- all nine files in `nextjs/src/lib/i18n/`
- `README.md`
- `CONTRIBUTING.md`
- `CLAUDE.md`
- `docs/GermaWorkflow.md`
- `.github/copilot-instructions.md`

---

### Task 1: Canonical model constants and selector

**Files:**
- Modify: `nextjs/src/lib/model-constants.ts`
- Modify: `nextjs/src/lib/model-selector.ts`
- Test: `nextjs/src/lib/__tests__/model-constants.test.ts`
- Test: `nextjs/src/lib/__tests__/model-selector.test.ts`

- [ ] **Step 1: Write the failing constants test**

Create `nextjs/src/lib/__tests__/model-constants.test.ts` with this complete content:

```ts
import { describe, it, expect } from "vitest";
import {
  LOCAL_MODEL,
  ANALYSIS_MODEL,
  TRANSLATION_MODEL,
  RECOMMENDED_LOCAL_MODELS,
} from "../model-constants";

describe("model constants", () => {
  it("uses the exact canonical Hy-MT3 tag", () => {
    expect(LOCAL_MODEL).toBe("hf.co/tencent/Hy-MT3-1.8B-GGUF:Q4_K_M");
  });

  it("keeps analysis and translation aliases source-compatible", () => {
    expect(ANALYSIS_MODEL).toBe(LOCAL_MODEL);
    expect(TRANSLATION_MODEL).toBe(LOCAL_MODEL);
  });

  it("recommends exactly one model", () => {
    expect(RECOMMENDED_LOCAL_MODELS).toEqual([LOCAL_MODEL]);
    expect(RECOMMENDED_LOCAL_MODELS).toHaveLength(1);
  });
});
```

- [ ] **Step 2: Run the constants test and verify it fails**

Run:

```bash
npx vitest run src/lib/__tests__/model-constants.test.ts
```

Expected: FAIL because `LOCAL_MODEL` is not exported.

- [ ] **Step 3: Write the failing selector test**

Create `nextjs/src/lib/__tests__/model-selector.test.ts` with this complete content:

```ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { checkOllamaHealth } from "../ollama";
import { LOCAL_MODEL } from "../model-constants";
import { detectModels, invalidateModelCache } from "../model-selector";

vi.mock("../ollama", () => ({
  checkOllamaHealth: vi.fn(),
}));

function setupHealth(models: string[]) {
  vi.mocked(checkOllamaHealth).mockResolvedValue({
    healthy: models.length > 0,
    models,
  });
}

describe("model selector", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    invalidateModelCache();
    delete process.env.OLLAMA_MODEL;
    delete process.env.OLLAMA_TRANSLATE_MODEL;
    delete process.env.OLLAMA_EMBED_MODEL;
  });

  it("prefers hy-mt3 for chat and translation", async () => {
    setupHealth([
      "unused:latest",
      "hf.co/tencent/Hy-MT3-1.8B-GGUF:Q4_K_M",
    ]);

    const detected = await detectModels();
    expect(detected.chat).toBe(LOCAL_MODEL);
    expect(detected.translate).toBe(LOCAL_MODEL);
  });

  it("uses the canonical model as both model fallbacks", async () => {
    setupHealth([]);

    const detected = await detectModels();
    expect(detected.chat).toBe(LOCAL_MODEL);
    expect(detected.translate).toBe(LOCAL_MODEL);
  });

  it("keeps environment overrides active for chat and translation", async () => {
    process.env.OLLAMA_MODEL = "custom-chat:latest";
    process.env.OLLAMA_TRANSLATE_MODEL = "custom-translate:latest";
    setupHealth([]);

    const detected = await detectModels();
    expect(detected.chat).toBe("custom-chat:latest");
    expect(detected.translate).toBe("custom-translate:latest");
  });

  it("keeps the embedding fallback unchanged", async () => {
    setupHealth([]);

    const detected = await detectModels();
    expect(detected.embed).toBe("nomic-embed-text:latest");
  });
});
```

- [ ] **Step 4: Run both focused tests and verify they fail**

Run:

```bash
npx vitest run src/lib/__tests__/model-constants.test.ts src/lib/__tests__/model-selector.test.ts
```

Expected: FAIL because the canonical constant is absent and `hy-mt3` is not preferred.

- [ ] **Step 5: Replace `model-constants.ts` with the canonical model**

Use this complete file content:

```ts
// Recommended model for Local (Ollama) AI mode.
// Users can pick any Ollama-compatible model; this is only the default.
// Hy-MT3 is translation-first: chat and guidance answers are translation-flavoured,
// not deep multi-step legal reasoning. FTS5 searches the full law list.

export const LOCAL_MODEL = "hf.co/tencent/Hy-MT3-1.8B-GGUF:Q4_K_M" as const;

// Aliases keep existing callers source-compatible.
export const ANALYSIS_MODEL = LOCAL_MODEL;
export const TRANSLATION_MODEL = LOCAL_MODEL;

export const RECOMMENDED_LOCAL_MODELS = [LOCAL_MODEL] as const;
export type RecommendedModel = (typeof RECOMMENDED_LOCAL_MODELS)[number];
```

- [ ] **Step 6: Update `model-selector.ts` imports and priority lists**

Replace lines 1 through 30 with this complete block:

```ts
/**
 * Auto-detects available Ollama models and picks the best one for each role.
 *
 * Priority lists are ordered best-first. The first available model wins.
 * Falls back to env vars, then to the canonical Hy-MT3 model.
 */

import { checkOllamaHealth } from "./ollama";
import { LOCAL_MODEL } from "./model-constants";

// Priority lists (best first) — matched by substring against model names.
// "hy-mt3" matches hf.co/tencent/Hy-MT3-1.8B-GGUF:Q4_K_M case-insensitively.
const CHAT_MODEL_PRIORITY = [
  "hy-mt3", // translation-first canonical model; chat is translation-flavoured
  "qwythos", // optional user-installed general model
  "lfm2.5", // optional user-installed general model
  "qwen3", // optional user-installed general model
  "qwen2.5", // optional user-installed general model
];

const EMBED_MODEL_PRIORITY = [
  "nomic-embed-text", // purpose-built embedding model
  "nomic-embed", // variant
  "mxbai-embed", // alternative
  "all-minilm", // fallback
];

const TRANSLATE_MODEL_PRIORITY = [
  "hy-mt3", // canonical translation-first model
  "qwen3", // optional user-installed model
  "qwythos", // optional user-installed model
  "qwen2.5", // optional user-installed model
  "lfm2.5", // optional user-installed model
];
```

Replace lines 98 and 110 in `detectModels()`:

```ts
      LOCAL_MODEL,
```

Use that exact fallback value in both the `chat` and `translate` entries.

The resulting entries are:

```ts
    chat: pickBest(
      available,
      CHAT_MODEL_PRIORITY,
      "OLLAMA_MODEL",
      LOCAL_MODEL,
    ),
    embed: pickBest(
      available,
      EMBED_MODEL_PRIORITY,
      "OLLAMA_EMBED_MODEL",
      "nomic-embed-text:latest",
    ),
    translate: pickBest(
      available,
      TRANSLATE_MODEL_PRIORITY,
      "OLLAMA_TRANSLATE_MODEL",
      LOCAL_MODEL,
    ),
```

- [ ] **Step 7: Run focused tests and verify they pass**

Run:

```bash
npx vitest run src/lib/__tests__/model-constants.test.ts src/lib/__tests__/model-selector.test.ts
```

Expected: PASS, 7 tests total.

- [ ] **Step 8: Commit explicit paths**

Run from `E:\Projects\repos\private\Klarecht`:

```bash
git add nextjs/src/lib/model-constants.ts nextjs/src/lib/model-selector.ts nextjs/src/lib/__tests__/model-constants.test.ts nextjs/src/lib/__tests__/model-selector.test.ts
git commit -m "feat: recommend canonical Hy-MT3 local model"
```

---

### Task 2: Widen Ollama translation to all nine app languages

**Files:**
- Modify: `nextjs/src/lib/translate-server.ts`
- Test: `nextjs/src/lib/__tests__/translate-widen.test.ts`

- [ ] **Step 1: Write the failing translation test**

Create `nextjs/src/lib/__tests__/translate-widen.test.ts` with this complete content:

```ts
import { describe, it, expect, vi, beforeEach } from "vitest";

async function importFreshTranslateServer() {
  vi.resetModules();
  process.env.GERMAN_LAW_DB_PATH = ":memory:";
  return await import("../translate-server");
}

function mockOllama(translation: string) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: unknown) => {
      const url = String(input);
      if (url.includes("/api/tags")) {
        return new Response(JSON.stringify({ models: [] }), { status: 200 });
      }
      if (url.includes("/api/generate")) {
        return new Response(JSON.stringify({ response: translation }), {
          status: 200,
        });
      }
      return new Response("not found", { status: 404 });
    }),
  );
}

describe("translate-server widened Ollama fallback", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("translates Turkish to Arabic through Ollama", async () => {
    mockOllama("MERHABA");
    const mod = await importFreshTranslateServer();

    const result = await mod.translateText("hello", "tr", "ar");
    expect(result).toBe("MERHABA");
  });

  it("translates German to French through Ollama", async () => {
    mockOllama("BONJOUR");
    const mod = await importFreshTranslateServer();

    const result = await mod.translateText(
      "Guten Tag liebe Kollegin",
      "de",
      "fr",
    );
    expect(result).toBe("BONJOUR");
  });

  it("returns the original text when Ollama generation fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: unknown) => {
        const url = String(input);
        if (url.includes("/api/tags")) {
          return new Response(JSON.stringify({ models: [] }), { status: 200 });
        }
        return new Response("failed", { status: 500 });
      }),
    );
    const mod = await importFreshTranslateServer();

    const result = await mod.translateText("hello", "tr", "ar");
    expect(result).toBe("hello");
  });
});
```

- [ ] **Step 2: Run the focused test and verify it fails**

Run:

```bash
npx vitest run src/lib/__tests__/translate-widen.test.ts
```

Expected: FAIL because `translateText("hello", "tr", "ar")` returns the original text without calling Ollama.

- [ ] **Step 3: Update translation comments and `callOllamaTranslate`**

Replace lines 35 through 37 with:

```ts
// ── Ollama Translation ─────────────────────────────────────────────────────
// Uses the canonical Hy-MT3 model for cross-language translation
// when the term map does not cover the text.
```

Replace the body of `callOllamaTranslate` from line 140 through its closing brace with this complete function:

```ts
async function callOllamaTranslate(
  text: string,
  sourceLang: string,
  targetLang: string,
): Promise<string | null> {
  if (sourceLang === targetLang) return text;

  const sourceName = OLLAMA_LANG_NAMES[sourceLang];
  const targetName = OLLAMA_LANG_NAMES[targetLang];
  if (!sourceName || !targetName) return null;

  if (!(await probeOllama())) return null;

  const prompt = `Translate the following legal text from ${sourceName} to ${targetName}. Return only the translation, no explanations.

${sourceName}: ${text}

${targetName}:`;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      OLLAMA_TRANSLATE_TIMEOUT_MS,
    );

    const res = await fetch(`${OLLAMA_URL}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: TRANSLATION_MODEL,
        prompt,
        stream: false,
      }),
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!res.ok) return null;
    const data = await res.json();
    const translated = typeof data.response === "string" ? data.response : "";
    return translated.trim() ? translated.trim() : null;
  } catch {
    return null;
  }
}
```

- [ ] **Step 4: Route cross-language pairs through the widened fallback**

Replace `translateText()` at lines 909 through 926 with this complete function:

```ts
export async function translateText(
  text: string,
  sourceLanguage: AppLanguage | "auto",
  targetLanguage: AppLanguage,
): Promise<string> {
  if (!text.trim() || sourceLanguage === targetLanguage) return text;

  if (sourceLanguage === "en" && targetLanguage === "de") {
    return translateQueryToGerman(text);
  }
  if (sourceLanguage === "de") {
    return translateFromGerman(text, targetLanguage);
  }

  const ollamaResult = await callOllamaTranslate(
    text,
    sourceLanguage,
    targetLanguage,
  );
  return ollamaResult || text;
}
```

- [ ] **Step 5: Replace stale fallback comments and log labels**

Apply these exact replacements:

```text
  // Ollama TranslateGemma:4b fallback (higher quality than LibreTranslate)
```
becomes:
```text
  // Ollama Hy-MT3 fallback (cross-language translation)
```

```text
      `[Translate] Ollama TranslateGemma EN→DE: "${query}" → "${ollamaResult}"`,
```
becomes:
```text
      `[Translate] Ollama Hy-MT3 EN→DE: "${query}" → "${ollamaResult}"`,
```

```text
        `[Translate] Ollama TranslateGemma DE→EN: "${text.slice(0, 40)}..."`,
```
becomes:
```text
        `[Translate] Ollama Hy-MT3 DE→EN: "${text.slice(0, 40)}..."`,
```

- [ ] **Step 6: Run focused test and verify it passes**

Run:

```bash
npx vitest run src/lib/__tests__/translate-widen.test.ts
```

Expected: PASS, 3 tests.

- [ ] **Step 7: Commit explicit paths**

Run from `E:\Projects\repos\private\Klarecht`:

```bash
git add nextjs/src/lib/translate-server.ts nextjs/src/lib/__tests__/translate-widen.test.ts
git commit -m "feat: widen local translation fallback to nine languages"
```

---

### Task 3: Honest Local AI mode and Settings copy

**Files:**
- Modify: `nextjs/src/lib/types.ts`
- Modify: `nextjs/src/app/settings/page.tsx`
- Test: `nextjs/src/lib/__tests__/types.test.ts`
- Test: `nextjs/src/app/settings/__tests__/settings-local-copy.test.ts`

- [ ] **Step 1: Write failing mode-label and settings-copy tests**

Add this test to `nextjs/src/lib/__tests__/types.test.ts` inside the existing `describe("MODE_LABELS", ...)` block:

```ts
  it("describes one translation-first local model honestly", () => {
    const description = MODE_LABELS.local.description;
    expect(description).toContain("localhost:11434");
    expect(description).toContain(
      "hf.co/tencent/Hy-MT3-1.8B-GGUF:Q4_K_M",
    );
    expect(description).toContain("translation-first");
    expect(description).toContain("translation-flavoured");
    expect(description).toContain("FTS5");
    expect(description).not.toContain("german-legal");
    expect(description).not.toContain("qwen2.5:1.5b-translate");
  });
```

Create `nextjs/src/app/settings/__tests__/settings-local-copy.test.ts` with this complete content:

```ts
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "path";

const settingsSource = readFileSync(
  path.resolve(process.cwd(), "src/app/settings/page.tsx"),
  "utf8",
);

describe("settings local model copy", () => {
  it("recommends only the canonical Hy-MT3 tag and pull command", () => {
    expect(settingsSource).toContain(
      "hf.co/tencent/Hy-MT3-1.8B-GGUF:Q4_K_M (~1.35 GB)",
    );
    expect(settingsSource).toContain(
      "ollama pull hf.co/tencent/Hy-MT3-1.8B-GGUF:Q4_K_M",
    );
    expect(settingsSource).toContain("Recommended — Translation-first Local AI");
    expect(settingsSource).toContain(
      "chat/guidance answers are translation-flavoured",
    );
    expect(settingsSource).toContain("law search stays local FTS5");
  });

  it("does not advertise stale models or an embed-model requirement", () => {
    expect(settingsSource).not.toContain("german-legal");
    expect(settingsSource).not.toContain("qwen2.5:1.5b-translate");
    expect(settingsSource).not.toContain(
      "ollama pull nomic-embed-text:latest",
    );
    expect(settingsSource).not.toContain("Recommended — Analysis");
  });
});
```

- [ ] **Step 2: Run focused tests and verify they fail**

Run:

```bash
npx vitest run src/lib/__tests__/types.test.ts src/app/settings/__tests__/settings-local-copy.test.ts
```

Expected: FAIL because the description and settings page still advertise stale models.

- [ ] **Step 3: Replace Local AI mode description**

Replace the `local.description` value at `nextjs/src/lib/types.ts:46-47` with this exact string:

```ts
      "Connects to local Ollama at localhost:11434. One recommended model: hf.co/tencent/Hy-MT3-1.8B-GGUF:Q4_K_M. Translation-first and strongest for translation; chat/guidance answers are translation-flavoured, not deep legal reasoning. Search works over the full law list via FTS5. Fully offline.",
```

- [ ] **Step 4: Replace Settings local limitation copy**

Replace `MODE_LIMITATIONS.local` in `nextjs/src/app/settings/page.tsx:30-35` with:

```ts
const MODE_LIMITATIONS: Record<ChatMode, string[]> = {
  local: [
    "Requires Ollama running on your machine (ollama serve)",
    "Direct Ollama connection on port 11434 — no broker needed",
    "One recommended model: hf.co/tencent/Hy-MT3-1.8B-GGUF:Q4_K_M (~1.35 GB); translation-first, with translation-flavoured chat/guidance",
    "Law search uses local FTS5 over the full law list; vector search stays optional",
  ],
  basic: [
    "No AI analysis or reasoning — shows raw legal text excerpts",
    "Best for quick lookups or when you prefer to read the law directly",
  ],
};
```

- [ ] **Step 5: Replace Settings recommendation cards**

Replace `nextjs/src/app/settings/page.tsx:474-508` with this complete block:

```tsx
            {/* Recommended model info */}
            <div className="grid grid-cols-1 gap-4">
              <div className="p-4 border border-white/10 bg-white/[0.02]">
                <p className="text-xs font-black text-accent-gold-bright uppercase tracking-[0.2em] mb-1">
                  Recommended — Translation-first Local AI
                </p>
                <p className="text-xs font-bold font-mono text-zinc-300 mb-2">
                  hf.co/tencent/Hy-MT3-1.8B-GGUF:Q4_K_M (~1.35 GB)
                </p>
                <p className="text-xs text-zinc-500 leading-relaxed">
                  Best for DE↔X and cross-language translation across all nine
                  app languages. Also used for chat/guidance, where answers are
                  translation-flavoured rather than deep legal reasoning; law
                  search stays local FTS5. Pull with:
                  <code className="block mt-1 text-accent-gold-body font-mono">
                    ollama pull hf.co/tencent/Hy-MT3-1.8B-GGUF:Q4_K_M
                  </code>
                </p>
              </div>
            </div>
```

- [ ] **Step 6: Replace the Settings connection pull command**

Replace `nextjs/src/app/settings/page.tsx:547-550` with:

```tsx
                  Pull your model:
                  <code className="block mt-0.5 ml-4 text-accent-gold-body font-mono">
                    ollama pull hf.co/tencent/Hy-MT3-1.8B-GGUF:Q4_K_M
                  </code>
```

- [ ] **Step 7: Remove the unused constants import**

Replace `nextjs/src/app/settings/page.tsx:22`:

```ts
import { RECOMMENDED_LOCAL_MODELS } from "../../lib/model-constants";
```

with an empty line. Keep the "Use Any Ollama Model" note and all environment override behavior unchanged.

- [ ] **Step 8: Run focused tests and verify they pass**

Run:

```bash
npx vitest run src/lib/__tests__/types.test.ts src/app/settings/__tests__/settings-local-copy.test.ts
```

Expected: PASS, 16 tests total (14 in `types.test.ts`, 2 in `settings-local-copy.test.ts`).

- [ ] **Step 9: Commit explicit paths**

Run from `E:\Projects\repos\private\Klarecht`:

```bash
git add nextjs/src/lib/types.ts nextjs/src/app/settings/page.tsx nextjs/src/lib/__tests__/types.test.ts nextjs/src/app/settings/__tests__/settings-local-copy.test.ts
git commit -m "docs: make local AI model guidance honest"
```

---

### Task 4: Local setup shared helpers and server guard

**Files:**
- Create: `nextjs/src/lib/local-setup-shared.ts`
- Create: `nextjs/src/lib/__tests__/local-setup-shared.test.ts`
- Create: `nextjs/src/lib/local-setup.ts`
- Create: `nextjs/src/lib/__tests__/local-setup.test.ts`

- [ ] **Step 1: Write failing shared progress tests**

Create `nextjs/src/lib/__tests__/local-setup-shared.test.ts` with this complete content:

```ts
import { describe, it, expect } from "vitest";
import {
  LOCAL_SETUP_HEADER,
  LOCAL_SETUP_HEADER_VALUE,
  formatPullProgress,
  parsePullProgressLine,
} from "../local-setup-shared";

describe("local setup shared helpers", () => {
  it("uses the required setup header", () => {
    expect(LOCAL_SETUP_HEADER).toBe("x-klarecht-local-setup");
    expect(LOCAL_SETUP_HEADER_VALUE).toBe("1");
  });

  it("parses percentage progress", () => {
    expect(parsePullProgressLine('{"status":"pulling","completed":50,"total":100}')).toEqual({
      status: "pulling",
      completed: 50,
      total: 100,
      percent: 50,
    });
  });

  it("parses byte-only progress", () => {
    expect(parsePullProgressLine('{"status":"pulling","completed":2048}')).toEqual({
      status: "pulling",
      completed: 2048,
      total: undefined,
      percent: undefined,
    });
  });

  it("parses success and error states", () => {
    expect(parsePullProgressLine('{"status":"success"}')).toEqual({
      status: "success",
      completed: undefined,
      total: undefined,
      percent: undefined,
    });
    expect(parsePullProgressLine('{"error":"pull failed"}')).toEqual({
      status: "error",
      completed: undefined,
      total: undefined,
      percent: undefined,
      error: "pull failed",
    });
  });

  it("rejects malformed lines and formats readable progress", () => {
    expect(parsePullProgressLine("not json")).toBeNull();
    expect(
      formatPullProgress({
        status: "pulling",
        completed: 50,
        total: 100,
        percent: 50,
      }),
    ).toBe("pulling — 50% of 100");
    expect(
      formatPullProgress({
        status: "pulling",
        completed: 2048,
        total: undefined,
        percent: undefined,
      }),
    ).toBe("pulling — 2048 bytes downloaded");
    expect(
      formatPullProgress({
        status: "success",
        completed: undefined,
        total: undefined,
        percent: undefined,
      }),
    ).toBe("success");
  });
});
```

- [ ] **Step 2: Run the shared test and verify it fails**

Run:

```bash
npx vitest run src/lib/__tests__/local-setup-shared.test.ts
```

Expected: FAIL because the shared module does not exist.

- [ ] **Step 3: Create the shared helper module**

Create `nextjs/src/lib/local-setup-shared.ts` with this complete content:

```ts
export const LOCAL_SETUP_HEADER = "x-klarecht-local-setup";
export const LOCAL_SETUP_HEADER_VALUE = "1";

export interface PullProgress {
  status: string;
  completed?: number;
  total?: number;
  percent?: number;
  error?: string;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export function parsePullProgressLine(line: string): PullProgress | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(line);
  } catch {
    return null;
  }

  const record = asRecord(parsed);
  if (!record) return null;

  const status =
    typeof record.status === "string"
      ? record.status
      : typeof record.error === "string"
        ? "error"
        : "";
  if (!status) return null;

  const completed =
    typeof record.completed === "number" && Number.isFinite(record.completed)
      ? record.completed
      : undefined;
  const total =
    typeof record.total === "number" && Number.isFinite(record.total)
      ? record.total
      : undefined;
  const percent =
    completed !== undefined && total !== undefined && total > 0
      ? Math.min(100, Math.max(0, Math.round((completed / total) * 100)))
      : undefined;
  const error = typeof record.error === "string" ? record.error : undefined;

  return { status, completed, total, percent, error };
}

export function formatPullProgress(progress: PullProgress): string {
  if (progress.error) return `${progress.status} — ${progress.error}`;
  if (progress.percent !== undefined && progress.total !== undefined) {
    return `${progress.status} — ${progress.percent}% of ${progress.total}`;
  }
  if (progress.completed !== undefined) {
    return `${progress.status} — ${progress.completed} bytes downloaded`;
  }
  return progress.status;
}
```

- [ ] **Step 4: Write failing server guard tests**

Create `nextjs/src/lib/__tests__/local-setup.test.ts` with this complete content:

```ts
import { describe, it, expect } from "vitest";
import {
  isLocalSetupRequest,
  readLocalSetupJson,
  resolveSetupBrokerUrl,
  validatePullModel,
} from "../local-setup";
import { resolveBrokerUrl } from "../ollama";
import { LOCAL_MODEL } from "../model-constants";
import {
  LOCAL_SETUP_HEADER,
  LOCAL_SETUP_HEADER_VALUE,
} from "../local-setup-shared";

function setupRequest(
  body: unknown,
  overrides: Record<string, string> = {},
): Request {
  const headers: Record<string, string> = {
    host: "localhost:3000",
    "content-type": "application/json",
    [LOCAL_SETUP_HEADER]: LOCAL_SETUP_HEADER_VALUE,
  };
  Object.assign(headers, overrides);
  return new Request("http://localhost:3000/api/setup/model/pull", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

describe("local setup guard", () => {
  it("accepts loopback requests with required headers", () => {
    expect(isLocalSetupRequest(setupRequest({ brokerUrl: "http://localhost:11434" }))).toBe(true);
  });

  it("rejects a non-loopback Host", () => {
    expect(isLocalSetupRequest(setupRequest({}, { host: "example.com" }))).toBe(false);
  });

  it("rejects a non-loopback Origin", () => {
    expect(
      isLocalSetupRequest(
        setupRequest({}, { origin: "https://example.com" }),
      ),
    ).toBe(false);
  });

  it("rejects an Origin that does not match the request host", () => {
    expect(
      isLocalSetupRequest(
        setupRequest({}, { origin: "http://127.0.0.1:3000" }),
      ),
    ).toBe(false);
  });

  it("rejects missing JSON content type and setup header", () => {
    expect(
      isLocalSetupRequest(
        setupRequest({}, { "content-type": "text/plain" }),
      ),
    ).toBe(false);
    expect(isLocalSetupRequest(setupRequest({}, { [LOCAL_SETUP_HEADER]: "0" }))).toBe(false);
  });

  it("reads valid JSON and rejects invalid bodies", async () => {
    expect(await readLocalSetupJson(setupRequest({ brokerUrl: "http://127.0.0.1:11434" }))).toEqual({
      brokerUrl: "http://127.0.0.1:11434",
    });
    expect(await readLocalSetupJson(setupRequest([]))).toBeNull();
  });

  it("allows only the canonical model field", () => {
    expect(validatePullModel({})).toBe(true);
    expect(validatePullModel({ model: LOCAL_MODEL })).toBe(true);
    expect(validatePullModel({ model: "other:latest" })).toBe(false);
  });

  it("accepts only loopback broker URLs and falls back to the default", () => {
    expect(
      resolveSetupBrokerUrl({ brokerUrl: "http://127.0.0.1:11434" }),
    ).toBe("http://127.0.0.1:11434");
    expect(resolveSetupBrokerUrl({ brokerUrl: "https://example.com" })).toBeNull();
    expect(resolveSetupBrokerUrl({})).toBe(resolveBrokerUrl());
  });
});
```

- [ ] **Step 5: Run both new tests and verify they fail**

Run:

```bash
npx vitest run src/lib/__tests__/local-setup-shared.test.ts src/lib/__tests__/local-setup.test.ts
```

Expected: FAIL because `local-setup.ts` does not exist.

- [ ] **Step 6: Create the server guard module**

Create `nextjs/src/lib/local-setup.ts` with this complete content:

```ts
import { LOCAL_MODEL } from "./model-constants";
import { isValidBrokerUrl, resolveBrokerUrl } from "./ollama";
import {
  LOCAL_SETUP_HEADER,
  LOCAL_SETUP_HEADER_VALUE,
} from "./local-setup-shared";

function normalizeHostname(value: string): string {
  return value.trim().toLowerCase().replace(/^\[/, "").replace(/\]$/, "");
}

function hostnameFromHostHeader(host: string): string {
  if (host.startsWith("[")) {
    const end = host.indexOf("]");
    return end === -1 ? host : host.slice(1, end);
  }
  return host.split(":")[0];
}

function isLoopbackHostname(hostname: string): boolean {
  const normalized = normalizeHostname(hostname);
  return (
    normalized === "localhost" ||
    normalized === "127.0.0.1" ||
    normalized === "::1"
  );
}

export function isLocalSetupRequest(request: Request): boolean {
  if (request.method !== "POST") return false;

  const host = request.headers.get("host");
  if (!host) return false;
  const requestHostname = normalizeHostname(hostnameFromHostHeader(host));
  if (!isLoopbackHostname(requestHostname)) return false;

  const origin = request.headers.get("origin");
  if (origin) {
    try {
      const originUrl = new URL(origin);
      if (!isLoopbackHostname(originUrl.hostname)) return false;
      if (normalizeHostname(originUrl.hostname) !== requestHostname) {
        return false;
      }
    } catch {
      return false;
    }
  }

  const contentType = (request.headers.get("content-type") || "").toLowerCase();
  if (!contentType.includes("application/json")) return false;

  return request.headers.get(LOCAL_SETUP_HEADER) === LOCAL_SETUP_HEADER_VALUE;
}

export async function readLocalSetupJson(
  request: Request,
): Promise<Record<string, unknown> | null> {
  if (!isLocalSetupRequest(request)) return null;
  try {
    const value: unknown = await request.json();
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return null;
    }
    return value as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function validatePullModel(body: Record<string, unknown>): boolean {
  return !("model" in body) || body.model === LOCAL_MODEL;
}

export function resolveSetupBrokerUrl(
  body: Record<string, unknown>,
): string | null {
  const candidate = body.brokerUrl;
  if (candidate === undefined || candidate === null || candidate === "") {
    return resolveBrokerUrl();
  }
  if (typeof candidate !== "string" || !isValidBrokerUrl(candidate)) {
    return null;
  }
  return candidate;
}
```

- [ ] **Step 7: Run focused tests and verify they pass**

Run:

```bash
npx vitest run src/lib/__tests__/local-setup-shared.test.ts src/lib/__tests__/local-setup.test.ts
```

Expected: PASS, 13 tests total.

- [ ] **Step 8: Commit explicit paths**

Run from `E:\Projects\repos\private\Klarecht`:

```bash
git add nextjs/src/lib/local-setup-shared.ts nextjs/src/lib/local-setup.ts nextjs/src/lib/__tests__/local-setup-shared.test.ts nextjs/src/lib/__tests__/local-setup.test.ts
git commit -m "feat: add guarded local setup helpers"
```

### Task 5: Ollama start helper and setup route

**Files:**
- Create: `nextjs/src/lib/local-setup-ollama.ts`
- Create: `nextjs/src/lib/__tests__/local-setup-ollama.test.ts`
- Create: `nextjs/src/app/api/setup/ollama/start/route.ts`
- Create: `nextjs/src/app/api/setup/ollama/start/__tests__/route.test.ts`

- [ ] **Step 1: Write failing Ollama helper tests**

Create `nextjs/src/lib/__tests__/local-setup-ollama.test.ts` with this complete content:

```ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { execFile, spawn } from "node:child_process";
import {
  lookupOllamaBinary,
  startLocalOllama,
  startOllamaBinary,
} from "../local-setup-ollama";

vi.mock("node:child_process", () => ({
  execFile: vi.fn(),
  spawn: vi.fn(),
}));

function mockLookupOutput(stdout: string) {
  vi.mocked(execFile).mockImplementation(
    ((_command: string, _args: string[], _options: unknown, callback: any) => {
      callback(null, stdout, "");
    }) as any,
  );
}

function fakeChildProcess() {
  return {
    on: vi.fn(),
    unref: vi.fn(),
  } as unknown as ReturnType<typeof spawn>;
}

describe("local Ollama setup helper", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("uses where on Windows and which elsewhere", async () => {
    mockLookupOutput("C:\\Program Files\\Ollama\\ollama.exe\nsecond-line\n");

    await expect(lookupOllamaBinary("win32")).resolves.toBe(
      "C:\\Program Files\\Ollama\\ollama.exe",
    );
    expect(execFile).toHaveBeenCalledWith(
      "where",
      ["ollama"],
      expect.any(Object),
      expect.any(Function),
    );

    vi.clearAllMocks();
    mockLookupOutput("/usr/local/bin/ollama\n");
    await expect(lookupOllamaBinary("linux")).resolves.toBe(
      "/usr/local/bin/ollama",
    );
    expect(execFile).toHaveBeenCalledWith(
      "which",
      ["ollama"],
      expect.any(Object),
      expect.any(Function),
    );
  });

  it("starts the resolved binary with fixed serve arguments and no shell", () => {
    vi.mocked(spawn).mockReturnValue(fakeChildProcess());

    startOllamaBinary("C:\\Program Files\\Ollama\\ollama.exe");

    expect(spawn).toHaveBeenCalledTimes(1);
    const [binary, args, options] = vi.mocked(spawn).mock.calls[0];
    expect(binary).toBe("C:\\Program Files\\Ollama\\ollama.exe");
    expect(args).toEqual(["serve"]);
    expect(options).toEqual({
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    });
    expect((options as { shell?: unknown }).shell).toBeUndefined();
  });

  it("reports reachable Ollama without starting it", async () => {
    const lookup = vi.fn().mockResolvedValue("/usr/local/bin/ollama");
    const start = vi.fn();
    const isReachable = vi.fn().mockResolvedValue(true);

    const result = await startLocalOllama("http://localhost:11434", {
      platform: "linux",
      lookup,
      start,
      isReachable,
    });

    expect(result).toEqual({ installed: true, running: true });
    expect(isReachable).toHaveBeenCalledWith("http://localhost:11434");
    expect(lookup).toHaveBeenCalledWith("linux");
    expect(start).not.toHaveBeenCalled();
  });

  it("reports not installed without starting a process", async () => {
    const lookup = vi.fn().mockRejectedValue(new Error("not found"));
    const start = vi.fn();
    const isReachable = vi.fn().mockResolvedValue(false);

    const result = await startLocalOllama("http://localhost:11434", {
      platform: "linux",
      lookup,
      start,
      isReachable,
    });

    expect(result.installed).toBe(false);
    expect(result.running).toBe(false);
    expect(result.reason).toContain("not installed");
    expect(start).not.toHaveBeenCalled();
  });

  it("starts an installed binary and polls until Ollama is reachable", async () => {
    const lookup = vi.fn().mockResolvedValue("/usr/local/bin/ollama");
    const start = vi.fn();
    let reachabilityChecks = 0;
    const isReachable = vi.fn(async () => {
      reachabilityChecks += 1;
      return reachabilityChecks >= 2;
    });
    const sleep = vi.fn().mockResolvedValue(undefined);

    const result = await startLocalOllama("http://localhost:11434", {
      platform: "linux",
      lookup,
      start,
      isReachable,
      sleep,
      now: () => 0,
    });

    expect(result).toEqual({ installed: true, running: true });
    expect(start).toHaveBeenCalledWith("/usr/local/bin/ollama");
    expect(isReachable).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(500);
  });

  it("returns a sanitized timeout reason when Ollama never becomes reachable", async () => {
    const now = vi
      .fn()
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(20_000);

    const result = await startLocalOllama("http://localhost:11434", {
      platform: "linux",
      lookup: vi.fn().mockResolvedValue("/usr/local/bin/ollama"),
      start: vi.fn(),
      isReachable: vi.fn().mockResolvedValue(false),
      sleep: vi.fn().mockResolvedValue(undefined),
      now,
    });

    expect(result.installed).toBe(true);
    expect(result.running).toBe(false);
    expect(result.reason).toContain("15 seconds");
    expect(result.reason).not.toContain("/usr/local/bin/ollama");
  });

  it("rejects a non-loopback broker URL", async () => {
    const result = await startLocalOllama("https://example.com", {
      platform: "linux",
      lookup: vi.fn(),
      start: vi.fn(),
      isReachable: vi.fn(),
    });

    expect(result).toEqual({
      installed: false,
      running: false,
      reason: "Only local Ollama URLs are supported.",
    });
  });
});
```

- [ ] **Step 2: Run the helper test and verify it fails**

Run:

```bash
npx vitest run src/lib/__tests__/local-setup-ollama.test.ts
```

Expected: FAIL because `local-setup-ollama.ts` does not exist.

- [ ] **Step 3: Create the Ollama helper**

Create `nextjs/src/lib/local-setup-ollama.ts` with this complete content:

```ts
import { execFile, spawn } from "node:child_process";
import { isValidBrokerUrl } from "./ollama";

export interface OllamaStartResult {
  installed: boolean;
  running: boolean;
  reason?: string;
}

export interface OllamaStartDeps {
  platform?: NodeJS.Platform;
  lookup?: (platform: NodeJS.Platform) => Promise<string>;
  start?: (binary: string) => void;
  isReachable?: (brokerUrl: string) => Promise<boolean>;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

const LOOKUP_TIMEOUT_MS = 5_000;
const START_WAIT_MS = 15_000;
const POLL_INTERVAL_MS = 500;

const NOT_INSTALLED_REASON =
  "Ollama is not installed or is not on PATH. Install it from https://ollama.com/download, then retry.";
const START_FAILED_REASON =
  "Ollama was found but could not be started. Start it manually with ollama serve.";
const NOT_REACHABLE_REASON =
  "Ollama was found but did not become reachable at the local URL within 15 seconds.";
const INVALID_URL_REASON = "Only local Ollama URLs are supported.";

export function lookupOllamaBinary(
  platform: NodeJS.Platform = process.platform,
): Promise<string> {
  const command = platform === "win32" ? "where" : "which";

  return new Promise((resolve, reject) => {
    execFile(
      command,
      ["ollama"],
      { timeout: LOOKUP_TIMEOUT_MS, windowsHide: true },
      (error, stdout) => {
        if (error) {
          reject(error);
          return;
        }
        const binary = stdout
          .split(/\r?\n/)
          .map((line) => line.trim())
          .find(Boolean);
        if (!binary) {
          reject(new Error("Ollama was not found on PATH"));
          return;
        }
        resolve(binary);
      },
    );
  });
}

export function startOllamaBinary(binary: string): void {
  const child = spawn(binary, ["serve"], {
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  });
  if (typeof child.on === "function") {
    child.on("error", () => {});
  }
  if (typeof child.unref === "function") {
    child.unref();
  }
}

async function defaultReachability(brokerUrl: string): Promise<boolean> {
  try {
    const response = await fetch(`${brokerUrl}/api/tags`, {
      signal: AbortSignal.timeout(2_000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function startLocalOllama(
  brokerUrl: string,
  deps: OllamaStartDeps = {},
): Promise<OllamaStartResult> {
  if (!isValidBrokerUrl(brokerUrl)) {
    return { installed: false, running: false, reason: INVALID_URL_REASON };
  }

  const platform = deps.platform ?? process.platform;
  const lookup = deps.lookup ?? lookupOllamaBinary;
  const start = deps.start ?? startOllamaBinary;
  const isReachable = deps.isReachable ?? defaultReachability;
  const sleep = deps.sleep ?? defaultSleep;
  const now = deps.now ?? Date.now;

  if (await isReachable(brokerUrl)) {
    let installed = true;
    try {
      await lookup(platform);
    } catch {
      installed = false;
    }
    return { installed, running: true };
  }

  let binary: string;
  try {
    binary = await lookup(platform);
  } catch {
    return {
      installed: false,
      running: false,
      reason: NOT_INSTALLED_REASON,
    };
  }

  try {
    start(binary);
  } catch {
    return {
      installed: true,
      running: false,
      reason: START_FAILED_REASON,
    };
  }

  const deadline = now() + START_WAIT_MS;
  while (now() < deadline) {
    if (await isReachable(brokerUrl)) {
      return { installed: true, running: true };
    }
    await sleep(POLL_INTERVAL_MS);
  }

  return {
    installed: true,
    running: false,
    reason: NOT_REACHABLE_REASON,
  };
}
```

- [ ] **Step 4: Write failing start-route tests**

Create `nextjs/src/app/api/setup/ollama/start/__tests__/route.test.ts` with this complete content:

```ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { POST } from "../route";
import { startLocalOllama } from "@/lib/local-setup-ollama";
import { LOCAL_SETUP_HEADER } from "@/lib/local-setup-shared";

vi.mock("@/lib/local-setup-ollama", () => ({
  startLocalOllama: vi.fn(),
}));

function setupRequest(
  body: unknown,
  overrides: Record<string, string> = {},
): Request {
  const headers: Record<string, string> = {
    host: "localhost:3000",
    "content-type": "application/json",
    [LOCAL_SETUP_HEADER]: "1",
  };
  Object.assign(headers, overrides);
  return new Request("http://localhost:3000/api/setup/ollama/start", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

describe("POST /api/setup/ollama/start", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects a cross-site setup request", async () => {
    const response = await POST(
      setupRequest({}, { origin: "https://example.com" }),
    );

    expect(response.status).toBe(403);
    const body = await response.json();
    expect(body.error.code).toBe("FORBIDDEN");
    expect(startLocalOllama).not.toHaveBeenCalled();
  });

  it("rejects a non-loopback broker URL", async () => {
    const response = await POST(
      setupRequest({ brokerUrl: "https://example.com" }),
    );

    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.code).toBe("VALIDATION_ERROR");
    expect(startLocalOllama).not.toHaveBeenCalled();
  });

  it("returns the installed and running result", async () => {
    vi.mocked(startLocalOllama).mockResolvedValue({
      installed: true,
      running: true,
    });

    const response = await POST(
      setupRequest({ brokerUrl: "http://127.0.0.1:11434" }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      data: { installed: true, running: true },
    });
    expect(startLocalOllama).toHaveBeenCalledWith("http://127.0.0.1:11434");
  });

  it("returns an unavailable result without leaking process details", async () => {
    vi.mocked(startLocalOllama).mockResolvedValue({
      installed: false,
      running: false,
      reason:
        "Ollama is not installed or is not on PATH. Install it from https://ollama.com/download, then retry.",
    });

    const response = await POST(setupRequest({}));

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.data.installed).toBe(false);
    expect(body.data.running).toBe(false);
    expect(body.data.reason).not.toContain("C:\\");
    expect(body.data.reason).not.toContain("/usr/local/bin");
  });
});
```

- [ ] **Step 5: Run both focused suites and verify they fail**

Run:

```bash
npx vitest run src/lib/__tests__/local-setup-ollama.test.ts src/app/api/setup/ollama/start/__tests__/route.test.ts
```

Expected: FAIL because the helper module and start route do not exist.

- [ ] **Step 6: Create the start route**

Create `nextjs/src/app/api/setup/ollama/start/route.ts` with this complete content:

```ts
import { errorResponse, successResponse } from "@/lib/api-utils";
import {
  isLocalSetupRequest,
  readLocalSetupJson,
  resolveSetupBrokerUrl,
} from "@/lib/local-setup";
import { startLocalOllama } from "@/lib/local-setup-ollama";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!isLocalSetupRequest(request)) {
    return errorResponse(
      "FORBIDDEN",
      "Local setup is only available from the local app.",
      403,
    );
  }

  const body = await readLocalSetupJson(request);
  if (!body) {
    return errorResponse("VALIDATION_ERROR", "Invalid JSON body.", 400);
  }

  const brokerUrl = resolveSetupBrokerUrl(body);
  if (!brokerUrl) {
    return errorResponse(
      "VALIDATION_ERROR",
      "Only local Ollama URLs are supported.",
      400,
    );
  }

  const result = await startLocalOllama(brokerUrl);
  return successResponse(result);
}
```

- [ ] **Step 7: Run focused tests and verify they pass**

Run:

```bash
npx vitest run src/lib/__tests__/local-setup-ollama.test.ts src/app/api/setup/ollama/start/__tests__/route.test.ts
```

Expected: PASS, 11 tests total.

- [ ] **Step 8: Commit explicit paths**

Run from `E:\Projects\repos\private\Klarecht`:

```bash
git add nextjs/src/lib/local-setup-ollama.ts nextjs/src/lib/__tests__/local-setup-ollama.test.ts nextjs/src/app/api/setup/ollama/start/route.ts nextjs/src/app/api/setup/ollama/start/__tests__/route.test.ts
git commit -m "feat: add guarded local Ollama start helper"
```

---

### Task 6: Canonical model pull route with guarded streaming progress

**Files:**
- Create: `nextjs/src/app/api/setup/model/pull/route.ts`
- Create: `nextjs/src/app/api/setup/model/pull/__tests__/route.test.ts`

- [ ] **Step 1: Write the failing pull route tests**

Create `nextjs/src/app/api/setup/model/pull/__tests__/route.test.ts` with this complete content:

```ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { POST, resetPullLockForTests } from "../route";
import { LOCAL_MODEL } from "@/lib/model-constants";
import { LOCAL_SETUP_HEADER } from "@/lib/local-setup-shared";

function setupRequest(
  body: unknown,
  overrides: Record<string, string> = {},
  init: RequestInit = {},
): Request {
  const headers: Record<string, string> = {
    host: "localhost:3000",
    "content-type": "application/json",
    [LOCAL_SETUP_HEADER]: "1",
  };
  Object.assign(headers, overrides);
  return new Request("http://localhost:3000/api/setup/model/pull", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    ...init,
  });
}

function upstreamStream(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
}

async function readResponseText(response: Response): Promise<string> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

describe("POST /api/setup/model/pull", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    resetPullLockForTests();
  });

  it("rejects a cross-site setup request", async () => {
    const response = await POST(
      setupRequest({}, { origin: "https://example.com" }),
    );

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "FORBIDDEN" },
    });
  });

  it("rejects a non-loopback broker URL", async () => {
    const response = await POST(
      setupRequest({ brokerUrl: "https://example.com" }),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "VALIDATION_ERROR" },
    });
  });

  it("ignores arbitrary model names and pulls only LOCAL_MODEL", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(upstreamStream(['{"status":"success"}\n']), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const response = await POST(setupRequest({ model: "other:latest" }));
    expect(response.status).toBe(200);
    await readResponseText(response);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({ name: LOCAL_MODEL });
  });

  it("streams Ollama NDJSON progress lines", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          upstreamStream([
            '{"status":"pulling","completed":50,"total":100}\n{"status":"',
            'success"}\n',
          ]),
          { status: 200 },
        ),
      ),
    );

    const response = await POST(setupRequest({}));
    const text = await readResponseText(response);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/x-ndjson");
    expect(text).toContain('{"status":"pulling","completed":50,"total":100}');
    expect(text).toContain('{"status":"success"}');
  });

  it("returns 409 while another pull owns the lock", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(
                new TextEncoder().encode('{"status":"pulling"}\n'),
              );
            },
          }),
          { status: 200 },
        ),
      ),
    );

    const first = await POST(setupRequest({}));
    const reader = first.body?.getReader();
    const second = await POST(setupRequest({}));

    expect(second.status).toBe(409);
    await expect(second.json()).resolves.toMatchObject({
      error: { code: "PULL_IN_PROGRESS" },
    });
    await reader?.cancel();
  });

  it("reports cancellation without leaking upstream details", async () => {
    const controller = new AbortController();
    controller.abort();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: unknown, init: unknown) => {
        const signal = (init as RequestInit).signal;
        if (signal?.aborted) throw new DOMException("aborted", "AbortError");
        throw new Error("unexpected fetch");
      }),
    );

    const response = await POST(setupRequest({}, {}, { signal: controller.signal }));
    const body = await response.json();

    expect(response.status).toBe(499);
    expect(body.error.code).toBe("CANCELLED");
    expect(body.error.message).toBe("Model pull cancelled.");
    expect(JSON.stringify(body)).not.toContain("unexpected fetch");
  });
});
```

- [ ] **Step 2: Run the pull route test and verify it fails**

Run:

```bash
npx vitest run src/app/api/setup/model/pull/__tests__/route.test.ts
```

Expected: FAIL because `route.ts` does not exist.

- [ ] **Step 3: Create the pull route**

Create `nextjs/src/app/api/setup/model/pull/route.ts` with this complete content:

```ts
import { errorResponse } from "@/lib/api-utils";
import { LOCAL_MODEL } from "@/lib/model-constants";
import {
  isLocalSetupRequest,
  readLocalSetupJson,
  resolveSetupBrokerUrl,
  validatePullModel,
} from "@/lib/local-setup";

export const runtime = "nodejs";

let pullInProgress = false;

export function resetPullLockForTests(): void {
  pullInProgress = false;
}

export async function POST(request: Request) {
  if (!isLocalSetupRequest(request)) {
    return errorResponse(
      "FORBIDDEN",
      "Local setup is only available from the local app.",
      403,
    );
  }

  const body = await readLocalSetupJson(request);
  if (!body || !validatePullModel(body)) {
    return errorResponse("VALIDATION_ERROR", "Invalid setup request.", 400);
  }

  const brokerUrl = resolveSetupBrokerUrl(body);
  if (!brokerUrl) {
    return errorResponse(
      "VALIDATION_ERROR",
      "Only local Ollama URLs are supported.",
      400,
    );
  }

  if (pullInProgress) {
    return errorResponse(
      "PULL_IN_PROGRESS",
      "A model pull is already running.",
      409,
    );
  }

  pullInProgress = true;

  try {
    const upstream = await fetch(`${brokerUrl}/api/pull`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: LOCAL_MODEL }),
      signal: request.signal,
    });

    if (!upstream.ok || !upstream.body) {
      pullInProgress = false;
      return errorResponse(
        "UPSTREAM_ERROR",
        "The model pull could not be started.",
        502,
      );
    }

    const reader = upstream.body.getReader();
    const decoder = new TextDecoder();
    const encoder = new TextEncoder();
    let buffer = "";
    let released = false;

    const release = () => {
      if (!released) {
        released = true;
        pullInProgress = false;
      }
    };

    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop() ?? "";
            for (const line of lines) {
              if (line.trim()) controller.enqueue(encoder.encode(`${line}\n`));
            }
          }
          if (buffer.trim()) controller.enqueue(encoder.encode(`${buffer}\n`));
          controller.close();
        } catch {
          if (!request.signal.aborted) {
            controller.error(new Error("The model pull was interrupted."));
          } else {
            controller.close();
          }
        } finally {
          release();
        }
      },
      cancel() {
        release();
        void reader.cancel().catch(() => {});
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Accel-Buffering": "no",
      },
    });
  } catch {
    pullInProgress = false;
    if (request.signal.aborted) {
      return errorResponse("CANCELLED", "Model pull cancelled.", 499);
    }
    return errorResponse(
      "UPSTREAM_ERROR",
      "The model pull could not be started.",
      502,
    );
  }
}
```

- [ ] **Step 4: Run the pull route test and verify it passes**

Run:

```bash
npx vitest run src/app/api/setup/model/pull/__tests__/route.test.ts
```

Expected: PASS, 6 tests.

- [ ] **Step 5: Commit explicit paths**

Run from `E:\Projects\repos\private\Klarecht`:

```bash
git add nextjs/src/app/api/setup/model/pull/route.ts nextjs/src/app/api/setup/model/pull/__tests__/route.test.ts
git commit -m "feat: add guarded canonical model pull route"
```

---

### Task 7: Pure guided setup state reducer

**Files:**
- Create: `nextjs/src/lib/local-setup-state.ts`
- Create: `nextjs/src/lib/__tests__/local-setup-state.test.ts`

- [ ] **Step 1: Write the failing reducer tests**

Create `nextjs/src/lib/__tests__/local-setup-state.test.ts` with this complete content:

```ts
import { describe, it, expect } from "vitest";
import {
  initialLocalSetupState,
  isSetupRunning,
  localSetupReducer,
  type SetupTask,
} from "../local-setup-state";

describe("local setup state", () => {
  it("starts every task in the explain state", () => {
    const state = initialLocalSetupState("http://localhost:11434");

    expect(state.brokerUrl).toBe("http://localhost:11434");
    expect((["check", "start", "pull", "verify"] as SetupTask[]).map(
      (task) => state.tasks[task].status,
    )).toEqual(["explain", "explain", "explain", "explain"]);
    expect(state.cancelRequested).toBe(false);
    expect(state.degraded).toBe(false);
  });

  it("moves a task from explain to confirm to running to success", () => {
    let state = initialLocalSetupState("http://localhost:11434");
    state = localSetupReducer(state, { type: "EXPLAIN", task: "check" });
    expect(state.tasks.check.status).toBe("explain");
    state = localSetupReducer(state, { type: "CONFIRM", task: "check" });
    expect(state.tasks.check.status).toBe("confirm");
    state = localSetupReducer(state, { type: "RUNNING", task: "check" });
    expect(state.tasks.check.status).toBe("running");
    expect(isSetupRunning(state)).toBe(true);
    state = localSetupReducer(state, {
      type: "SUCCEED",
      task: "check",
      message: "reachable",
    });
    expect(state.tasks.check).toEqual({ status: "success", message: "reachable" });
    expect(isSetupRunning(state)).toBe(false);
  });

  it("marks failures degraded and retry returns to confirm", () => {
    let state = initialLocalSetupState("http://localhost:11434");
    state = localSetupReducer(state, {
      type: "FAIL",
      task: "start",
      message: "not installed",
    });

    expect(state.tasks.start).toEqual({
      status: "failure",
      message: "not installed",
    });
    expect(state.degraded).toBe(true);

    state = localSetupReducer(state, { type: "RETRY", task: "start" });
    expect(state.tasks.start.status).toBe("confirm");
    expect(state.degraded).toBe(true);
  });

  it("records a cancellation request before the verified cancelled state", () => {
    let state = initialLocalSetupState("http://localhost:11434");
    state = localSetupReducer(state, { type: "RUNNING", task: "pull" });
    state = localSetupReducer(state, {
      type: "REQUEST_CANCEL",
      message: "cancel requested",
    });

    expect(state.cancelRequested).toBe(true);
    expect(state.tasks.pull.message).toBe("cancel requested");

    state = localSetupReducer(state, {
      type: "CANCELLED",
      task: "pull",
      message: "cancelled",
    });
    expect(state.cancelRequested).toBe(false);
    expect(state.tasks.pull).toEqual({
      status: "cancelled",
      message: "cancelled",
    });
  });

  it("stores progress only on the pull task", () => {
    let state = initialLocalSetupState("http://localhost:11434");
    state = localSetupReducer(state, {
      type: "PROGRESS",
      task: "pull",
      progress: "pulling — 50% of 100",
    });

    expect(state.tasks.pull).toEqual({
      status: "running",
      progress: "pulling — 50% of 100",
    });
  });

  it("updates the broker URL without touching task state", () => {
    const initial = initialLocalSetupState("http://localhost:11434");
    const next = localSetupReducer(initial, {
      type: "SET_BROKER_URL",
      url: "http://127.0.0.1:11434",
    });

    expect(next.brokerUrl).toBe("http://127.0.0.1:11434");
    expect(next.tasks).toBe(initial.tasks);
  });
});
```

- [ ] **Step 2: Run the reducer test and verify it fails**

Run:

```bash
npx vitest run src/lib/__tests__/local-setup-state.test.ts
```

Expected: FAIL because `local-setup-state.ts` does not exist.

- [ ] **Step 3: Create the reducer module**

Create `nextjs/src/lib/local-setup-state.ts` with this complete content:

```ts
export type SetupTask = "check" | "start" | "pull" | "verify";

export type SetupStatus =
  | "explain"
  | "confirm"
  | "running"
  | "success"
  | "failure"
  | "cancelled";

export interface TaskState {
  status: SetupStatus;
  message?: string;
  progress?: string;
}

export interface LocalSetupState {
  brokerUrl: string;
  tasks: Record<SetupTask, TaskState>;
  cancelRequested: boolean;
  degraded: boolean;
}

export type SetupAction =
  | { type: "SET_BROKER_URL"; url: string }
  | { type: "EXPLAIN"; task: SetupTask }
  | { type: "CONFIRM"; task: SetupTask }
  | { type: "RUNNING"; task: SetupTask; message?: string }
  | { type: "PROGRESS"; task: "pull"; progress: string }
  | { type: "SUCCEED"; task: SetupTask; message?: string }
  | { type: "FAIL"; task: SetupTask; message: string }
  | { type: "REQUEST_CANCEL"; message?: string }
  | { type: "CANCELLED"; task: SetupTask; message?: string }
  | { type: "RETRY"; task: SetupTask }
  | { type: "DEGRADE" };

const TASKS: SetupTask[] = ["check", "start", "pull", "verify"];

export function initialLocalSetupState(brokerUrl: string): LocalSetupState {
  const tasks = {} as Record<SetupTask, TaskState>;
  for (const task of TASKS) {
    tasks[task] = { status: "explain" };
  }
  return {
    brokerUrl,
    tasks,
    cancelRequested: false,
    degraded: false,
  };
}

export function isSetupRunning(state: LocalSetupState): boolean {
  return TASKS.some((task) => state.tasks[task].status === "running");
}

export function localSetupReducer(
  state: LocalSetupState,
  action: SetupAction,
): LocalSetupState {
  switch (action.type) {
    case "SET_BROKER_URL":
      return { ...state, brokerUrl: action.url };
    case "EXPLAIN":
      return {
        ...state,
        tasks: { ...state.tasks, [action.task]: { status: "explain" } },
      };
    case "CONFIRM":
      return {
        ...state,
        tasks: { ...state.tasks, [action.task]: { status: "confirm" } },
      };
    case "RUNNING":
      return {
        ...state,
        tasks: {
          ...state.tasks,
          [action.task]: { status: "running", message: action.message },
        },
      };
    case "PROGRESS":
      return {
        ...state,
        tasks: {
          ...state.tasks,
          pull: { status: "running", progress: action.progress },
        },
      };
    case "SUCCEED":
      return {
        ...state,
        tasks: {
          ...state.tasks,
          [action.task]: { status: "success", message: action.message },
        },
      };
    case "FAIL":
      return {
        ...state,
        degraded: true,
        tasks: {
          ...state.tasks,
          [action.task]: { status: "failure", message: action.message },
        },
      };
    case "REQUEST_CANCEL":
      return {
        ...state,
        cancelRequested: true,
        tasks: {
          ...state.tasks,
          ...(TASKS.find((task) => state.tasks[task].status === "running")
            ? {
                [TASKS.find(
                  (task) => state.tasks[task].status === "running",
                ) as SetupTask]: {
                  ...state.tasks[
                    TASKS.find(
                      (task) => state.tasks[task].status === "running",
                    ) as SetupTask
                  ],
                  message: action.message,
                },
              }
            : {}),
        },
      };
    case "CANCELLED":
      return {
        ...state,
        cancelRequested: false,
        tasks: {
          ...state.tasks,
          [action.task]: { status: "cancelled", message: action.message },
        },
      };
    case "RETRY":
      return {
        ...state,
        tasks: { ...state.tasks, [action.task]: { status: "confirm" } },
      };
    case "DEGRADE":
      return { ...state, degraded: true };
    default:
      return state;
  }
}
```

- [ ] **Step 4: Run the reducer test and verify it passes**

Run:

```bash
npx vitest run src/lib/__tests__/local-setup-state.test.ts
```

Expected: PASS, 6 tests.

- [ ] **Step 5: Commit explicit paths**

Run from `E:\Projects\repos\private\Klarecht`:

```bash
git add nextjs/src/lib/local-setup-state.ts nextjs/src/lib/__tests__/local-setup-state.test.ts
git commit -m "feat: add pure local setup state reducer"
```

---

### Task 8: Guided setup component and interaction tests

**Files:**
- Create: `nextjs/src/components/local-model-setup.tsx`
- Create: `nextjs/src/components/__tests__/local-model-setup.test.tsx`

- [ ] **Step 1: Write the failing component tests**

Create `nextjs/src/components/__tests__/local-model-setup.test.tsx` with this complete content:

```tsx
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { LocalModelSetup, MANUAL_PULL_COMMAND } from "../local-model-setup";
import { LOCAL_MODEL } from "@/lib/model-constants";

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function ndjsonResponse(lines: string[]): Response {
  const encoder = new TextEncoder();
  return new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (const line of lines) controller.enqueue(encoder.encode(line + "\n"));
        controller.close();
      },
    }),
    { status: 200 },
  );
}

function renderSetup() {
  const refreshCapabilities = vi.fn(async () => {});
  const onContinue = vi.fn();
  const utils = render(
    <LocalModelSetup
      brokerUrl="http://localhost:11434"
      refreshCapabilities={refreshCapabilities}
      onContinue={onContinue}
    />,
  );
  return { ...utils, refreshCapabilities, onContinue };
}

function confirm(task: string) {
  const card = screen.getByTestId("setup-" + task);
  fireEvent.click(within(card).getByRole("button", { name: "Do this" }));
}

describe("LocalModelSetup", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("explains every step and exposes the manual command before any action", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    renderSetup();

    for (const task of ["check", "start", "pull", "verify"]) {
      const card = screen.getByTestId("setup-" + task);
      expect(card).toBeInTheDocument();
      expect(within(card).getByRole("button", { name: "Do this" })).toBeEnabled();
    }
    expect(screen.getByTestId("check-body")).toHaveTextContent("http://localhost:11434/api/tags");
    expect(screen.getByTestId("pull-body")).toHaveTextContent(LOCAL_MODEL);
    expect(screen.getByTestId("manual-command")).toHaveTextContent(MANUAL_PULL_COMMAND);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("confirms before checking and reports a verified result", async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ models: [] }));
    vi.stubGlobal("fetch", fetchMock);
    renderSetup();

    confirm("check");

    await waitFor(() => {
      expect(within(screen.getByTestId("setup-check")).getByText(/verified/i)).toBeInTheDocument();
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("http://localhost:11434/api/tags");
  });

  it("shows live progress and pulls only the canonical model", async () => {
    const fetchMock = vi.fn(async () =>
      ndjsonResponse([
        '{"status":"pulling","completed":50,"total":100}',
        '{"status":"success"}',
      ]),
    );
    vi.stubGlobal("fetch", fetchMock);
    renderSetup();

    confirm("pull");

    await waitFor(() => {
      expect(screen.getByTestId("setup-progress")).toHaveTextContent("pulling — 50% of 100");
    });
    await waitFor(() => {
      expect(within(screen.getByTestId("setup-pull")).getByText(/verified/i)).toBeInTheDocument();
    });
    expect(fetchMock.mock.calls[0][0]).toBe("/api/setup/model/pull");
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.method).toBe("POST");
    expect(init.headers).toMatchObject({
      "Content-Type": "application/json",
      "x-klarecht-local-setup": "1",
    });
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body).toEqual({ brokerUrl: "http://localhost:11434" });
    expect(body).not.toHaveProperty("model");
  });

  it("offers retry after a failed start step", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ error: { code: "UPSTREAM_ERROR" } }, 500)));
    renderSetup();

    confirm("start");

    const card = screen.getByTestId("setup-start");
    await waitFor(() => {
      expect(within(card).getByText(/not completed/i)).toBeInTheDocument();
    });
    fireEvent.click(within(card).getByRole("button", { name: "Retry" }));
    expect(within(card).getByRole("button", { name: "Do this" })).toBeInTheDocument();
  });

  it("reports cancellation as requested and verifies actual state", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url: unknown, init: unknown) =>
          new Promise<Response>((_resolve, reject) => {
            (init as RequestInit).signal?.addEventListener("abort", () => {
              reject(new DOMException("aborted", "AbortError"));
            });
          }),
      ),
    );
    const { refreshCapabilities } = renderSetup();

    confirm("check");
    fireEvent.click(within(screen.getByTestId("setup-check")).getByRole("button", { name: "Cancel" }));

    await waitFor(() => {
      expect(
        within(screen.getByTestId("setup-check")).getByText(/cancellation requested/i),
      ).toBeInTheDocument();
    });
    expect(refreshCapabilities).toHaveBeenCalledTimes(1);
  });

  it("keeps the degraded continue path and copy command available", async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    const { onContinue } = renderSetup();

    fireEvent.click(screen.getByRole("button", { name: "Copy command" }));
    expect(writeText).toHaveBeenCalledWith(MANUAL_PULL_COMMAND);

    fireEvent.click(screen.getByRole("button", { name: "Continue with degraded setup" }));
    await waitFor(() => expect(onContinue).toHaveBeenCalledTimes(1));
    expect(screen.getByText(/continue anyway/i)).toBeInTheDocument();
  });

  it("copies the exact documented pull command", () => {
    expect(MANUAL_PULL_COMMAND).toBe(
      "ollama pull hf.co/tencent/Hy-MT3-1.8B-GGUF:Q4_K_M",
    );
  });
});
```

- [ ] **Step 2: Run the component test and verify it fails**

Run:

```bash
npx vitest run src/components/__tests__/local-model-setup.test.tsx
```

Expected: FAIL because `local-model-setup.tsx` does not exist.

- [ ] **Step 3: Create the guided setup component**

Create `nextjs/src/components/local-model-setup.tsx` with this complete content:

```tsx
"use client";

import { useCallback, useEffect, useReducer, useRef } from "react";
import { useLanguage } from "@/hooks/useLanguage";
import { LOCAL_MODEL } from "@/lib/model-constants";
import {
  LOCAL_SETUP_HEADER,
  LOCAL_SETUP_HEADER_VALUE,
  formatPullProgress,
  parsePullProgressLine,
} from "@/lib/local-setup-shared";
import {
  initialLocalSetupState,
  localSetupReducer,
  type SetupTask,
} from "@/lib/local-setup-state";

export const MANUAL_PULL_COMMAND = "ollama pull " + LOCAL_MODEL;

const TASK_COPY: Record<SetupTask, { title: string; body: string }> = {
  check: { title: "setup.check_title", body: "setup.check_body" },
  start: { title: "setup.start_title", body: "setup.start_body" },
  pull: { title: "setup.pull_title", body: "setup.pull_body" },
  verify: { title: "setup.verify_title", body: "setup.verify_body" },
};

const FALLBACK_COPY: Record<SetupTask, { title: string; body: string }> = {
  check: {
    title: "Check Ollama",
    body: "I will call {url} to check whether an already-installed Ollama service is reachable. Nothing is downloaded or changed.",
  },
  start: {
    title: "Start Ollama",
    body: "I will launch the already-installed `ollama` binary with `ollama serve`. I will not install Ollama. Expected endpoint: {url}/api/tags.",
  },
  pull: {
    title: "Download the recommended model",
    body: "I will pull only {model} (~1.35 GB) from Ollama. This is a translation-first model: chat and guidance answers are translation-flavoured, not deep legal reasoning.",
  },
  verify: {
    title: "Verify local capabilities",
    body: "I will re-check the app capability list so chat, translation, and search reflect the actual local setup.",
  },
};

const FALLBACK_TEXT: Record<string, string> = {
  "setup.confirm": "Do this",
  "setup.cancel": "Cancel",
  "setup.retry": "Retry",
  "setup.status_running": "Working now — live status appears below.",
  "setup.result_success": "Verified",
  "setup.result_failure": "Not completed. Reason: {reason}",
  "setup.result_cancelled": "Cancellation requested; I checked the actual state.",
  "setup.copy_command": "Copy command",
  "setup.continue_degraded": "Continue with degraded setup",
  "setup.degraded_notice":
    "Continuing anyway. FTS5 search remains available; chat and translation stay degraded until the model is installed.",
};

const TASK_ORDER: SetupTask[] = ["check", "start", "pull", "verify"];

interface LocalModelSetupProps {
  brokerUrl: string;
  refreshCapabilities: () => Promise<void> | void;
  onContinue: () => void;
}

export function LocalModelSetup({
  brokerUrl,
  refreshCapabilities,
  onContinue,
}: LocalModelSetupProps) {
  const { t } = useLanguage();
  const [state, dispatch] = useReducer(
    localSetupReducer,
    brokerUrl,
    initialLocalSetupState,
  );
  const abortRef = useRef<AbortController | null>(null);

  const tx = (
    key: string,
    fallback: string,
    vars?: Record<string, string | number>,
  ) => {
    const resolved = t(key, vars);
    if (resolved !== key) return resolved;
    return fallback.replace(/\{(\w+)\}/g, (_match, name: string) =>
      String(vars?.[name] ?? ""),
    );
  };

  useEffect(() => {
    dispatch({ type: "SET_BROKER_URL", url: brokerUrl });
  }, [brokerUrl]);

  const runTask = useCallback(
    async (task: SetupTask, work: (signal: AbortSignal) => Promise<void>) => {
      const controller = new AbortController();
      abortRef.current = controller;
      dispatch({ type: "RUNNING", task });
      try {
        await work(controller.signal);
      } catch {
        if (controller.signal.aborted) {
          dispatch({ type: "CANCELLED", task, message: "cancelled" });
          await refreshCapabilities();
        } else {
          dispatch({
            type: "FAIL",
            task,
            message: "The step could not be completed. Check the URL and retry.",
          });
        }
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
      }
    },
    [refreshCapabilities],
  );

  const setupHeaders: Record<string, string> = {
    "Content-Type": "application/json",
    [LOCAL_SETUP_HEADER]: LOCAL_SETUP_HEADER_VALUE,
  };

  const checkOllama = () =>
    runTask("check", async (signal) => {
      const response = await fetch(`${state.brokerUrl}/api/tags`, { signal });
      if (!response.ok) throw new Error("unreachable");
      dispatch({ type: "SUCCEED", task: "check", message: "reachable" });
    });

  const startOllama = () =>
    runTask("start", async (signal) => {
      const response = await fetch("/api/setup/ollama/start", {
        method: "POST",
        headers: setupHeaders,
        body: JSON.stringify({ brokerUrl: state.brokerUrl }),
        signal,
      });
      const payload = (await response.json()) as {
        data?: { running?: boolean; reason?: string };
      };
      const result = payload.data ?? {};
      if (result.running) {
        dispatch({ type: "SUCCEED", task: "start", message: "reachable" });
      } else {
        dispatch({
          type: "FAIL",
          task: "start",
          message: result.reason ?? "Ollama could not be started.",
        });
      }
    });

  const pullModel = () =>
    runTask("pull", async (signal) => {
      const response = await fetch("/api/setup/model/pull", {
        method: "POST",
        headers: setupHeaders,
        body: JSON.stringify({ brokerUrl: state.brokerUrl }),
        signal,
      });
      if (!response.ok || !response.body) throw new Error("pull failed");

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      const handleLine = (line: string) => {
        const progress = parsePullProgressLine(line.trim());
        if (!progress) return;
        dispatch({
          type: "PROGRESS",
          task: "pull",
          progress: formatPullProgress(progress),
        });
        if (progress.status === "error") throw new Error("pull failed");
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) handleLine(line);
      }
      if (buffer.trim()) handleLine(buffer);
      dispatch({ type: "SUCCEED", task: "pull", message: "model ready" });
    });

  const verifySetup = () =>
    runTask("verify", async () => {
      await refreshCapabilities();
      dispatch({ type: "SUCCEED", task: "verify", message: "capabilities refreshed" });
    });

  const actions: Record<SetupTask, () => void> = {
    check: checkOllama,
    start: startOllama,
    pull: pullModel,
    verify: verifySetup,
  };

  const cancel = () => {
    dispatch({ type: "REQUEST_CANCEL", message: "cancel requested" });
    abortRef.current?.abort();
  };

  const copyCommand = () => {
    void navigator.clipboard?.writeText?.(MANUAL_PULL_COMMAND);
  };

  return (
    <div className="space-y-4" data-testid="guided-local-setup">
      {TASK_ORDER.map((task) => {
        const item = state.tasks[task];
        const copy = TASK_COPY[task];
        return (
          <section
            key={task}
            data-testid={"setup-" + task}
            className="border border-white/10 bg-white/[0.02] p-4"
          >
            <h3 className="text-sm font-bold text-white">
              {tx(copy.title, FALLBACK_COPY[task].title)}
            </h3>
            <p
              data-testid={task + "-body"}
              className="mt-1 text-xs leading-relaxed text-zinc-400"
            >
              {tx(copy.body, FALLBACK_COPY[task].body, {
                url: state.brokerUrl,
                model: LOCAL_MODEL,
                size: "~1.35 GB",
              })}
            </p>

            {item.status === "running" && (
              <div className="mt-3 space-y-2">
                <p className="text-xs text-zinc-300">
                  {tx(
                    "setup.status_running",
                    FALLBACK_TEXT["setup.status_running"],
                  )}
                </p>
                {item.progress && (
                  <p data-testid="setup-progress" className="text-xs text-zinc-400">
                    {item.progress}
                  </p>
                )}
                <button
                  type="button"
                  onClick={cancel}
                  className="px-3 py-2 border border-white/10 text-xs font-bold text-zinc-400"
                >
                  {tx("setup.cancel", FALLBACK_TEXT["setup.cancel"])}
                </button>
              </div>
            )}

            {(item.status === "explain" ||
              item.status === "confirm" ||
              item.status === "failure" ||
              item.status === "cancelled") && (
              <button
                type="button"
                onClick={() => actions[task]()}
                className="mt-3 px-3 py-2 bg-accent-gold text-black text-xs font-bold"
              >
                {tx("setup.confirm", FALLBACK_TEXT["setup.confirm"])}
              </button>
            )}

            {item.status === "success" && (
              <p className="mt-2 text-xs text-green-400">
                {tx("setup.result_success", FALLBACK_TEXT["setup.result_success"])}:{" "}
                {item.message}
              </p>
            )}

            {item.status === "failure" && (
              <div className="mt-2 space-y-2">
                <p className="text-xs text-red-400">
                  {tx("setup.result_failure", FALLBACK_TEXT["setup.result_failure"], {
                    reason: item.message ?? "",
                  })}
                </p>
                <button
                  type="button"
                  onClick={() => dispatch({ type: "RETRY", task })}
                  className="px-3 py-2 border border-white/10 text-xs font-bold text-zinc-300"
                >
                  {tx("setup.retry", FALLBACK_TEXT["setup.retry"])}
                </button>
              </div>
            )}

            {item.status === "cancelled" && (
              <div className="mt-2 space-y-2">
                <p className="text-xs text-yellow-400">
                  {tx(
                    "setup.result_cancelled",
                    FALLBACK_TEXT["setup.result_cancelled"],
                  )}
                </p>
                <button
                  type="button"
                  onClick={() => dispatch({ type: "RETRY", task })}
                  className="px-3 py-2 border border-white/10 text-xs font-bold text-zinc-300"
                >
                  {tx("setup.retry", FALLBACK_TEXT["setup.retry"])}
                </button>
              </div>
            )}
          </section>
        );
      })}

      <code
        data-testid="manual-command"
        className="block break-all text-xs text-zinc-400"
      >
        {MANUAL_PULL_COMMAND}
      </code>
      <button
        type="button"
        onClick={copyCommand}
        className="px-3 py-2 border border-white/10 text-xs font-bold text-zinc-300"
      >
        {tx("setup.copy_command", FALLBACK_TEXT["setup.copy_command"])}
      </button>
      <button
        type="button"
        onClick={() => {
          dispatch({ type: "DEGRADE" });
          onContinue();
        }}
        className="px-3 py-2 border border-white/10 text-xs font-bold text-zinc-300"
      >
        {tx(
          "setup.continue_degraded",
          FALLBACK_TEXT["setup.continue_degraded"],
        )}
      </button>
      {state.degraded && (
        <p data-testid="degraded-notice" className="text-xs text-yellow-400">
          {tx("setup.degraded_notice", FALLBACK_TEXT["setup.degraded_notice"])}
        </p>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Run the component test and verify it passes**

Run:

```bash
npx vitest run src/components/__tests__/local-model-setup.test.tsx
```

Expected: PASS, 7 tests.

- [ ] **Step 5: Commit explicit paths**

Run from `E:\Projects\repos\private\Klarecht`:

```bash
git add nextjs/src/components/local-model-setup.tsx nextjs/src/components/__tests__/local-model-setup.test.tsx
git commit -m "feat: add guided local model setup component"
```

---

### Task 9: Wire guided setup into onboarding

**Files:**
- Modify: `nextjs/src/components/onboarding-wizard.tsx`
- Create: `nextjs/src/components/__tests__/onboarding-local-wiring.test.ts`

- [ ] **Step 1: Write the failing wiring test**

Create `nextjs/src/components/__tests__/onboarding-local-wiring.test.ts` with this complete content:

```ts
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "path";

const source = readFileSync(
  path.resolve(process.cwd(), "src/components/onboarding-wizard.tsx"),
  "utf8",
);

describe("onboarding guided local setup wiring", () => {
  it("imports and renders the guided setup component", () => {
    expect(source).toContain('import { LocalModelSetup } from "./local-model-setup";');
    expect(source).toContain("<LocalModelSetup");
  });

  it("passes the existing capability refresh into the setup step", () => {
    expect(source).toContain("refresh: refreshCapabilities");
    expect(source).toContain("refreshCapabilities={refreshCapabilities}");
  });

  it("no longer advertises stale local model names", () => {
    expect(source).not.toContain("german-legal:latest");
    expect(source).not.toContain("qwen2.5:1.5b-translate");
  });

  it("describes vector search as optional", () => {
    expect(source).toContain("Vector Search (optional)");
    expect(source).toContain("Vector search is optional; FTS5 works without an embedding model.");
  });

  it("keeps the broker URL input and connection test", () => {
    expect(source).toContain('t("onboarding.local_broker_label")');
    expect(source).toContain("/api/tags");
  });
});
```

- [ ] **Step 2: Run the wiring test and verify it fails**

Run:

```bash
npx vitest run src/components/__tests__/onboarding-local-wiring.test.ts
```

Expected: FAIL because `onboarding-wizard.tsx` still has the passive model line.

- [ ] **Step 3: Add the import**

In `nextjs/src/components/onboarding-wizard.tsx`, replace:

```ts
import { useCapabilities } from "../hooks/useCapabilities";
```

with:

```ts
import { useCapabilities } from "../hooks/useCapabilities";
import { LocalModelSetup } from "./local-model-setup";
```

- [ ] **Step 4: Pass refresh into LocalConfig and render the guided setup**

Replace the `LocalConfig` signature block:

```tsx
function LocalConfig({
  onContinue,
  capabilities,
}: {
  onContinue: () => void;
  capabilities: ReturnType<typeof useCapabilities>["capabilities"];
}) {
```

with:

```tsx
function LocalConfig({
  onContinue,
  capabilities,
  refreshCapabilities,
}: {
  onContinue: () => void;
  capabilities: ReturnType<typeof useCapabilities>["capabilities"];
  refreshCapabilities: () => Promise<void> | void;
}) {
```

Replace the static model-info block:

```tsx
        {/* Model info */}
        <div>
          <label className="block text-xs font-bold text-zinc-400 mb-2 uppercase tracking-wider">
            {t("onboarding.local_model_label")}
          </label>
          <p className="text-sm text-zinc-500 bg-white/[0.02] border border-white/5 px-4 py-3">
            german-legal:latest + qwen2.5:1.5b-translate
          </p>
        </div>
```

with:

```tsx
        {/* Guided local model setup */}
        <LocalModelSetup
          brokerUrl={brokerUrl}
          refreshCapabilities={refreshCapabilities}
          onContinue={handleContinue}
        />
```

- [ ] **Step 5: Make the capability hint honest about embeddings**

Replace:

```tsx
                  { label: "Vector Search", ok: capabilities.embeddings.available },
```

with:

```tsx
                  {
                    label: "Vector Search (optional)",
                    ok: capabilities.embeddings.available,
                  },
```

Replace:

```tsx
              <p className="text-xs text-yellow-500 mt-2">
                Ollama not detected. Start it with: ollama serve
              </p>
```

with:

```tsx
              <p className="text-xs text-yellow-500 mt-2">
                Vector search is optional; FTS5 works without an embedding model.
              </p>
```

- [ ] **Step 6: Forward refresh through ConfigStep and the main wizard**

Replace the `ConfigStep` signature block:

```tsx
function ConfigStep({
  onContinue,
  capabilities,
}: {
  onContinue: () => void;
  capabilities: ReturnType<typeof useCapabilities>["capabilities"];
}) {
```

with:

```tsx
function ConfigStep({
  onContinue,
  capabilities,
  refreshCapabilities,
}: {
  onContinue: () => void;
  capabilities: ReturnType<typeof useCapabilities>["capabilities"];
  refreshCapabilities: () => Promise<void> | void;
}) {
```

Replace:

```tsx
      return <LocalConfig onContinue={onContinue} capabilities={capabilities} />;
```

with:

```tsx
      return (
        <LocalConfig
          onContinue={onContinue}
          capabilities={capabilities}
          refreshCapabilities={refreshCapabilities}
        />
      );
```

Replace:

```tsx
  const { capabilities } = useCapabilities();
```

with:

```tsx
  const { capabilities, refresh: refreshCapabilities } = useCapabilities();
```

Replace:

```tsx
                <ConfigStep onContinue={advance} capabilities={capabilities} />
```

with:

```tsx
                <ConfigStep
                  onContinue={advance}
                  capabilities={capabilities}
                  refreshCapabilities={refreshCapabilities}
                />
```

- [ ] **Step 7: Run the wiring test and verify it passes**

Run:

```bash
npx vitest run src/components/__tests__/onboarding-local-wiring.test.ts
```

Expected: PASS, 5 tests.

- [ ] **Step 8: Commit explicit paths**

Run from `E:\Projects\repos\private\Klarecht`:

```bash
git add nextjs/src/components/onboarding-wizard.tsx nextjs/src/components/__tests__/onboarding-local-wiring.test.ts
git commit -m "feat: wire guided local setup into onboarding"
```

---

### Task 10: Localize guided setup, refresh docs, and verify the plan end to end

**Files:**
- Modify: `nextjs/src/lib/i18n/de.ts`
- Modify: `nextjs/src/lib/i18n/en.ts`
- Modify: `nextjs/src/lib/i18n/tr.ts`
- Modify: `nextjs/src/lib/i18n/ar.ts`
- Modify: `nextjs/src/lib/i18n/fr.ts`
- Modify: `nextjs/src/lib/i18n/es.ts`
- Modify: `nextjs/src/lib/i18n/pl.ts`
- Modify: `nextjs/src/lib/i18n/uk.ts`
- Modify: `nextjs/src/lib/i18n/ru.ts`
- Create: `nextjs/src/lib/i18n/__tests__/key-parity.test.ts`
- Modify: `README.md`
- Modify: `CLAUDE.md`
- Modify: `CONTRIBUTING.md`
- Modify: `docs/GermaWorkflow.md`
- Modify: `.github/copilot-instructions.md`

- [ ] **Step 1: Write the failing locale parity test**

Create `nextjs/src/lib/i18n/__tests__/key-parity.test.ts` with this complete content:

```ts
import { describe, expect, it } from "vitest";
import { LANGUAGE_MAP } from "..";
import { EN } from "../en";

const setupKeys = Object.keys(EN).filter((key) => key.startsWith("setup."));

describe("i18n key parity", () => {
  it("has every English guided setup key in all nine languages", () => {
    expect(setupKeys.length).toBe(19);

    for (const [locale, dictionary] of Object.entries(LANGUAGE_MAP)) {
      for (const key of setupKeys) {
        expect(dictionary[key], `${locale} missing ${key}`).toBeTruthy();
      }
    }
  });

  it("maps all nine languages", () => {
    expect(Object.keys(LANGUAGE_MAP)).toEqual([
      "de",
      "en",
      "tr",
      "ar",
      "fr",
      "es",
      "pl",
      "uk",
      "ru",
    ]);
  });
});
```

- [ ] **Step 2: Run the parity test and verify it fails**

Run:

```bash
npx vitest run src/lib/i18n/__tests__/key-parity.test.ts
```

Expected: FAIL because the `setup.*` keys do not exist yet.

- [ ] **Step 3: Add the English guided setup copy**

In `nextjs/src/lib/i18n/en.ts`, add these entries just before the final `};`:

```ts
  "setup.check_title": "Check Ollama",
  "setup.check_body": "I will call {url} to check whether an already-installed Ollama service is reachable. Nothing is downloaded or changed.",
  "setup.start_title": "Start Ollama",
  "setup.start_body": "I will launch the already-installed `ollama` binary with `ollama serve`. I will not install Ollama. Expected endpoint: {url}/api/tags.",
  "setup.pull_title": "Download the recommended model",
  "setup.pull_body": "I will pull only {model} (~1.35 GB) from Ollama. This is a translation-first model: chat and guidance answers are translation-flavoured, not deep legal reasoning.",
  "setup.verify_title": "Verify local capabilities",
  "setup.verify_body": "I will re-check the app capability list so chat, translation, and search reflect the actual local setup.",
  "setup.confirm": "Do this",
  "setup.cancel": "Cancel",
  "setup.retry": "Retry",
  "setup.status_running": "Working now — live status appears below.",
  "setup.result_success": "Verified",
  "setup.result_failure": "Not completed. Reason: {reason}",
  "setup.result_cancelled": "Cancellation requested; I checked the actual state.",
  "setup.copy_command": "Copy command",
  "setup.continue_degraded": "Continue with degraded setup",
  "setup.degraded_notice": "Continuing anyway. FTS5 search remains available; chat and translation stay degraded until the model is installed.",
  "setup.status_running_progress": "{progress}",
```

- [ ] **Step 4: Add the same keys translated into the other eight languages**

Append these blocks just before the final `};` in each locale file. Preserve the existing file's Unicode and quotation style; do not change any existing keys.

`de.ts`:

```ts
  "setup.check_title": "Ollama prüfen",
  "setup.check_body": "Ich rufe {url} auf, um zu prüfen, ob ein bereits installierter Ollama-Dienst erreichbar ist. Dabei wird nichts heruntergeladen oder geändert.",
  "setup.start_title": "Ollama starten",
  "setup.start_body": "Ich starte die bereits installierte `ollama`-Binärdatei mit `ollama serve`. Ollama wird nicht installiert. Erwarteter Endpunkt: {url}/api/tags.",
  "setup.pull_title": "Empfohlenes Modell herunterladen",
  "setup.pull_body": "Ich lade nur {model} (~1,35 GB) über Ollama herunter. Dieses Modell ist auf Übersetzung ausgerichtet: Chat- und Beratungsantworten sind übersetzungsbetont und keine tiefe juristische Begründung.",
  "setup.verify_title": "Lokale Funktionen prüfen",
  "setup.verify_body": "Ich prüfe die Funktionsliste der App erneut, damit Chat, Übersetzung und Suche dem tatsächlichen lokalen Setup entsprechen.",
  "setup.confirm": "Das tun",
  "setup.cancel": "Abbrechen",
  "setup.retry": "Erneut versuchen",
  "setup.status_running": "Arbeit läuft – der aktuelle Status erscheint unten.",
  "setup.result_success": "Geprüft",
  "setup.result_failure": "Nicht abgeschlossen. Grund: {reason}",
  "setup.result_cancelled": "Abbruch angefordert; ich habe den tatsächlichen Zustand geprüft.",
  "setup.copy_command": "Befehl kopieren",
  "setup.continue_degraded": "Mit eingeschränktem Setup fortfahren",
  "setup.degraded_notice": "Es wird trotzdem fortgefahren. Die FTS5-Suche bleibt verfügbar; Chat und Übersetzung bleiben eingeschränkt, bis das Modell installiert ist.",
  "setup.status_running_progress": "{progress}",
```

`tr.ts`:

```ts
  "setup.check_title": "Ollama'yı kontrol et",
  "setup.check_body": "Zaten kurulu bir Ollama servisinin erişilebilir olup olmadığını kontrol etmek için {url} adresini çağıracağım. Hiçbir şey indirilmez veya değiştirilmez.",
  "setup.start_title": "Ollama'yı başlat",
  "setup.start_body": "Zaten kurulu olan `ollama` ikilisini `ollama serve` ile başlatacağım. Ollama'yı kurmayacağım. Beklenen uç nokta: {url}/api/tags.",
  "setup.pull_title": "Önerilen modeli indir",
  "setup.pull_body": "Yalnızca {model} (~1,35 GB) modelini Ollama üzerinden indireceğim. Bu model çeviri odaklıdır: sohbet ve rehber yanıtları çeviri ağırlıklıdır, derin hukuki gerekçe değildir.",
  "setup.verify_title": "Yerel yetenekleri doğrula",
  "setup.verify_body": "Sohbet, çeviri ve aramanın gerçek yerel kurulumu yansıtması için uygulama yetenek listesini yeniden kontrol edeceğim.",
  "setup.confirm": "Bunu yap",
  "setup.cancel": "İptal",
  "setup.retry": "Tekrar dene",
  "setup.status_running": "Çalışıyor — canlı durum aşağıda görünecek.",
  "setup.result_success": "Doğrulandı",
  "setup.result_failure": "Tamamlanmadı. Sebep: {reason}",
  "setup.result_cancelled": "İptal istendi; gerçek durumu kontrol ettim.",
  "setup.copy_command": "Komutu kopyala",
  "setup.continue_degraded": "Kısıtlı kurulumla devam et",
  "setup.degraded_notice": "Yine de devam ediliyor. FTS5 araması kullanılabilir kalır; model kurulana kadar sohbet ve çeviri kısıtlıdır.",
  "setup.status_running_progress": "{progress}",
```

`ar.ts`:

```ts
  "setup.check_title": "التحقق من Ollama",
  "setup.check_body": "سأستدعي {url} للتحقق مما إذا كانت خدمة Ollama المثبتة بالفعل قابلة للوصول. لن يتم تنزيل أي شيء أو تغييره.",
  "setup.start_title": "تشغيل Ollama",
  "setup.start_body": "سأشغّل الملف التنفيذي المثبت بالفعل `ollama` باستخدام `ollama serve`. لن أثبّت Ollama. نقطة النهاية المتوقعة: {url}/api/tags.",
  "setup.pull_title": "تنزيل النموذج الموصى به",
  "setup.pull_body": "سأقوم بسحب {model} فقط (~1.35 GB) من Ollama. هذا النموذج موجه للترجمة: إجابات المحادثة والإرشادات ذات طابع ترجمي وليست تحليلاً قانونياً عميقاً.",
  "setup.verify_title": "التحقق من القدرات المحلية",
  "setup.verify_body": "سأعيد فحص قائمة قدرات التطبيق حتى تعكس المحادثة والترجمة والبحث الإعداد المحلي الفعلي.",
  "setup.confirm": "افعل هذا",
  "setup.cancel": "إلغاء",
  "setup.retry": "إعادة المحاولة",
  "setup.status_running": "جارٍ العمل — ستظهر الحالة المباشرة أدناه.",
  "setup.result_success": "تم التحقق",
  "setup.result_failure": "لم يكتمل. السبب: {reason}",
  "setup.result_cancelled": "تم طلب الإلغاء؛ تحققت من الحالة الفعلية.",
  "setup.copy_command": "نسخ الأمر",
  "setup.continue_degraded": "المتابعة بإعداد محدود",
  "setup.degraded_notice": "المتابعة على أي حال. يظل بحث FTS5 متاحاً؛ تظل المحادثة والترجمة محدودتين حتى تثبيت النموذج.",
  "setup.status_running_progress": "{progress}",
```

`fr.ts`:

```ts
  "setup.check_title": "Vérifier Ollama",
  "setup.check_body": "Je vais appeler {url} pour vérifier si un service Ollama déjà installé est accessible. Rien n'est téléchargé ni modifié.",
  "setup.start_title": "Démarrer Ollama",
  "setup.start_body": "Je vais lancer le binaire `ollama` déjà installé avec `ollama serve`. Je n'installe pas Ollama. Point de terminaison attendu : {url}/api/tags.",
  "setup.pull_title": "Télécharger le modèle recommandé",
  "setup.pull_body": "Je vais récupérer uniquement {model} (~1,35 Go) via Ollama. Ce modèle est axé sur la traduction : les réponses de discussion et de conseil sont orientées traduction, pas un raisonnement juridique approfondi.",
  "setup.verify_title": "Vérifier les capacités locales",
  "setup.verify_body": "Je vais revérifier la liste des capacités de l'application afin que la discussion, la traduction et la recherche reflètent la configuration locale réelle.",
  "setup.confirm": "Faire ceci",
  "setup.cancel": "Annuler",
  "setup.retry": "Réessayer",
  "setup.status_running": "Travail en cours — l'état en direct apparaîtra ci-dessous.",
  "setup.result_success": "Vérifié",
  "setup.result_failure": "Non terminé. Raison : {reason}",
  "setup.result_cancelled": "Annulation demandée ; j'ai vérifié l'état réel.",
  "setup.copy_command": "Copier la commande",
  "setup.continue_degraded": "Continuer avec une configuration dégradée",
  "setup.degraded_notice": "Continuation malgré tout. La recherche FTS5 reste disponible ; la discussion et la traduction restent dégradées jusqu'à l'installation du modèle.",
  "setup.status_running_progress": "{progress}",
```

`es.ts`:

```ts
  "setup.check_title": "Comprobar Ollama",
  "setup.check_body": "Llamaré a {url} para comprobar si un servicio de Ollama ya instalado está accesible. No se descarga ni se cambia nada.",
  "setup.start_title": "Iniciar Ollama",
  "setup.start_body": "Iniciaré el binario `ollama` ya instalado con `ollama serve`. No instalaré Ollama. Endpoint esperado: {url}/api/tags.",
  "setup.pull_title": "Descargar el modelo recomendado",
  "setup.pull_body": "Descargaré solo {model} (~1,35 GB) desde Ollama. Este modelo está orientado a la traducción: las respuestas de chat y orientación tienen un cariz traductor, no un razonamiento jurídico profundo.",
  "setup.verify_title": "Verificar capacidades locales",
  "setup.verify_body": "Volveré a comprobar la lista de capacidades de la aplicación para que chat, traducción y búsqueda reflejen la configuración local real.",
  "setup.confirm": "Hacer esto",
  "setup.cancel": "Cancelar",
  "setup.retry": "Reintentar",
  "setup.status_running": "Trabajando ahora — el estado en vivo aparecerá abajo.",
  "setup.result_success": "Verificado",
  "setup.result_failure": "No se completó. Motivo: {reason}",
  "setup.result_cancelled": "Cancelación solicitada; comprobé el estado real.",
  "setup.copy_command": "Copiar comando",
  "setup.continue_degraded": "Continuar con una configuración limitada",
  "setup.degraded_notice": "Se continúa de todos modos. La búsqueda FTS5 sigue disponible; el chat y la traducción siguen limitados hasta que se instale el modelo.",
  "setup.status_running_progress": "{progress}",
```

`pl.ts`:

```ts
  "setup.check_title": "Sprawdź Ollama",
  "setup.check_body": "Wywołam {url}, aby sprawdzić, czy już zainstalowana usługa Ollama jest osiągalna. Nic nie jest pobierane ani zmieniane.",
  "setup.start_title": "Uruchom Ollamę",
  "setup.start_body": "Uruchomię już zainstalowany plik wykonywalny `ollama` poleceniem `ollama serve`. Nie zainstaluję Ollamy. Oczekiwany punkt końcowy: {url}/api/tags.",
  "setup.pull_title": "Pobierz zalecany model",
  "setup.pull_body": "Pobiorę tylko {model} (~1,35 GB) przez Ollamę. Ten model jest nastawiony na tłumaczenie: odpowiedzi czatu i wskazówek mają charakter translatorski, nie są pogłębioną analizą prawną.",
  "setup.verify_title": "Sprawdź lokalne możliwości",
  "setup.verify_body": "Ponownie sprawdzę listę możliwości aplikacji, aby czat, tłumaczenie i wyszukiwanie odzwierciedlały rzeczywistą konfigurację lokalną.",
  "setup.confirm": "Zrób to",
  "setup.cancel": "Anuluj",
  "setup.retry": "Ponów",
  "setup.status_running": "Praca w toku — na żywo pojawi się poniżej.",
  "setup.result_success": "Sprawdzono",
  "setup.result_failure": "Nie ukończono. Przyczyna: {reason}",
  "setup.result_cancelled": "Poproszono o anulowanie; sprawdziłem rzeczywisty stan.",
  "setup.copy_command": "Kopiuj polecenie",
  "setup.continue_degraded": "Kontynuuj z ograniczoną konfiguracją",
  "setup.degraded_notice": "Kontynuowanie mimo wszystko. Wyszukiwanie FTS5 pozostaje dostępne; czat i tłumaczenie pozostają ograniczone do czasu zainstalowania modelu.",
  "setup.status_running_progress": "{progress}",
```

`uk.ts`:

```ts
  "setup.check_title": "Перевірити Ollama",
  "setup.check_body": "Я викличу {url}, щоб перевірити, чи доступна вже встановлена служба Ollama. Нічого не завантажується або не змінюється.",
  "setup.start_title": "Запустити Ollama",
  "setup.start_body": "Я запущу вже встановлений виконуваний файл `ollama` за допомогою `ollama serve`. Я не встановлюю Ollama. Очікувана кінцева точка: {url}/api/tags.",
  "setup.pull_title": "Завантажити рекомендовану модель",
  "setup.pull_body": "Я завантажу лише {model} (~1,35 ГБ) через Ollama. Ця модель орієнтована на переклад: відповіді чату та порад мають перекладацький характер, а не глибоку юридичну аргументацію.",
  "setup.verify_title": "Перевірити локальні можливості",
  "setup.verify_body": "Я повторно перевірю список можливостей застосунку, щоб чат, переклад і пошук відображали фактичне локальне налаштування.",
  "setup.confirm": "Зробити це",
  "setup.cancel": "Скасувати",
  "setup.retry": "Повторити",
  "setup.status_running": "Виконується — поточний статус з'явиться нижче.",
  "setup.result_success": "Перевірено",
  "setup.result_failure": "Не завершено. Причина: {reason}",
  "setup.result_cancelled": "Запитано скасування; я перевірив фактичний стан.",
  "setup.copy_command": "Копіювати команду",
  "setup.continue_degraded": "Продовжити з обмеженим налаштуванням",
  "setup.degraded_notice": "Продовжуємо попри це. Пошук FTS5 залишається доступним; чат і переклад залишатимуться обмеженими, поки модель не встановлено.",
  "setup.status_running_progress": "{progress}",
```

`ru.ts`:

```ts
  "setup.check_title": "Проверить Ollama",
  "setup.check_body": "Я вызову {url}, чтобы проверить, доступен ли уже установленный сервис Ollama. Ничего не загружается и не изменяется.",
  "setup.start_title": "Запустить Ollama",
  "setup.start_body": "Я запущу уже установленный исполняемый файл `ollama` командой `ollama serve`. Я не устанавливаю Ollama. Ожидаемая конечная точка: {url}/api/tags.",
  "setup.pull_title": "Загрузить рекомендуемую модель",
  "setup.pull_body": "Я загружу только {model} (~1,35 ГБ) через Ollama. Эта модель ориентирована на перевод: ответы чата и рекомендаций носят переводческий характер, а не глубокое юридическое обоснование.",
  "setup.verify_title": "Проверить локальные возможности",
  "setup.verify_body": "Я повторно проверю список возможностей приложения, чтобы чат, перевод и поиск отражали фактическую локальную конфигурацию.",
  "setup.confirm": "Сделать это",
  "setup.cancel": "Отмена",
  "setup.retry": "Повторить",
  "setup.status_running": "Работа выполняется — текущий статус появится ниже.",
  "setup.result_success": "Проверено",
  "setup.result_failure": "Не завершено. Причина: {reason}",
  "setup.result_cancelled": "Запрошена отмена; я проверил фактическое состояние.",
  "setup.copy_command": "Копировать команду",
  "setup.continue_degraded": "Продолжить с ограниченной настройкой",
  "setup.degraded_notice": "Продолжаем несмотря на это. Поиск FTS5 остаётся доступным; чат и перевод останутся ограниченными, пока модель не будет установлена.",
  "setup.status_running_progress": "{progress}",
```

- [ ] **Step 5: Update the stale mode detail copy**

In each listed locale file, replace only the existing local mode description value with the translation of:

> Translation-first local model. Chat and guidance answers are translation-flavoured, not deep legal reasoning.

In each listed locale file, find the existing `"onboarding.mode_local_detail"` entry and replace the whole entry (including any wrapped value line) with the matching exact entry below. Do not rely on line numbers; several entries span two lines.

```text
// en.ts
  "onboarding.mode_local_detail": "Translation-first local model. Chat and guidance answers are translation-flavoured, not deep legal reasoning.",
// ar.ts
  "onboarding.mode_local_detail": "نموذج محلي يركز على الترجمة. إجابات المحادثة والإرشادات ذات طابع ترجمي وليست تحليلاً قانونياً عميقاً.",
// es.ts
  "onboarding.mode_local_detail": "Modelo local orientado a la traducción. Las respuestas de chat y orientación tienen un cariz traductor, no un razonamiento jurídico profundo.",
// fr.ts
  "onboarding.mode_local_detail": "Modèle local axé sur la traduction. Les réponses de discussion et de conseil sont orientées traduction, pas un raisonnement juridique approfondi.",
// pl.ts
  "onboarding.mode_local_detail": "Model lokalny nastawiony na tłumaczenie. Odpowiedzi czatu i wskazówek mają charakter translatorski, nie są pogłębioną analizą prawną.",
// ru.ts
  "onboarding.mode_local_detail": "Локальная модель, ориентированная на перевод. Ответы чата и рекомендаций носят переводческий характер, а не глубокое юридическое обоснование.",
// tr.ts
  "onboarding.mode_local_detail": "Çeviri odaklı yerel model. Sohbet ve rehber yanıtları çeviri ağırlıklıdır, derin hukuki gerekçe değildir.",
// uk.ts
  "onboarding.mode_local_detail": "Локальна модель, орієнтована на переклад. Відповіді чату та порад мають перекладацький характер, а не глибоку юридичну аргументацію.",
```

`de.ts` is already generic; leave its `onboarding.mode_local_detail` entry unchanged.

- [ ] **Step 6: Run the parity test and verify it passes**

Run:

```bash
npx vitest run src/lib/i18n/__tests__/key-parity.test.ts
```

Expected: PASS, 2 tests.

- [ ] **Step 7: Refresh documentation**

Apply these exact replacements in `README.md`:

```text
12. Vector search via nomic-embed-text.
```
becomes:
```text
12. (Optional) Vector search via Ollama embeddings.
```

```text
| 🔍 Search    | FTS5 (BM25 trigram) + Ollama vectors | Hybrid recall         |
| 🤖 AI        | Ollama (chat, embed, translate)      | 100% local            |
```
becomes:
```text
| 🔍 Search    | FTS5 (BM25 trigram), optional Ollama vectors | Hybrid recall         |
| 🤖 AI        | hf.co/tencent/Hy-MT3-1.8B-GGUF:Q4_K_M | 100% local, translation-first |
```

```text
# Prereqs: Node.js 20+, Python 3.10+ (for ingest scripts), Ollama
ollama pull nomic-embed-text:latest
ollama pull qwen2.5:1.5b-translate
```
becomes:
```text
# Prereqs: Node.js 20+, Python 3.10+ (for ingest scripts), Ollama
ollama pull hf.co/tencent/Hy-MT3-1.8B-GGUF:Q4_K_M
```

```text
# 3. Pull Ollama models
ollama pull nomic-embed-text:latest
ollama pull qwen2.5:1.5b-translate
```
becomes:
```text
# 3. Pull the recommended Ollama model
ollama pull hf.co/tencent/Hy-MT3-1.8B-GGUF:Q4_K_M
```

Apply these exact replacements in `CLAUDE.md`:

```text
- **Search**: FTS5 (BM25 trigram) + Ollama vector embeddings (nomic-embed-text).
- **AI**: Ollama (local) only. Chat: german-legal; translation: qwen2.5:1.5b-translate.
```
becomes:
```text
- **Search**: FTS5 (BM25 trigram) with optional Ollama vector embeddings.
- **AI**: Ollama (local) only. One recommended model: hf.co/tencent/Hy-MT3-1.8B-GGUF:Q4_K_M. Translation-first; chat/guidance answers are translation-flavoured, not deep legal reasoning.
```

Apply these exact replacements in `CONTRIBUTING.md`:

```text
- **Search**: FTS5 (BM25 trigram) + Ollama nomic-embed-text (vector similarity)
```
becomes:
```text
- **Search**: FTS5 (BM25 trigram) with optional Ollama vector embeddings
```

```text
- **AI**: Ollama (chat, embeddings, translation) — fully local, no cloud APIs
```
becomes:
```text
- **AI**: Ollama (localhost:11434) — one recommended model: hf.co/tencent/Hy-MT3-1.8B-GGUF:Q4_K_M (translation-first; chat/guidance answers are translation-flavoured), fully local, no cloud APIs
```

```text
# 3. Set up Ollama models
ollama pull nomic-embed-text:latest
```
becomes:
```text
# 3. Set up the recommended Ollama model
ollama pull hf.co/tencent/Hy-MT3-1.8B-GGUF:Q4_K_M
```

```text
- **Chat/Guidance**: Any 7B+ model (e.g., Qwythos 9B, Llama 3, Mistral)
- **Embeddings**: `nomic-embed-text` (required for semantic search)
- **Translation**: Any 1.5B+ model (e.g., Qwen 1.5B, Phi-3 Mini)
```
becomes:
```text
- **Chat/Guidance/Translation**: hf.co/tencent/Hy-MT3-1.8B-GGUF:Q4_K_M (translation-first; chat/guidance answers are translation-flavoured)
- **Embeddings**: optional; pull an embedding model separately only if you enable vector/hybrid search
```

Apply these exact replacements in `docs/GermaWorkflow.md`:

```text
4. Optional vector search (Ollama `nomic-embed-text`) adds semantic recall.
```
becomes:
```text
4. Optional vector search (Ollama embeddings) adds semantic recall; pull an embedding model separately if you enable it.
```

```text
2. `explain` route calls local Ollama (`qwen2.5:1.5b-translate`) to translate German text.
```
becomes:
```text
2. `explain` route calls local Ollama (`hf.co/tencent/Hy-MT3-1.8B-GGUF:Q4_K_M`) to translate German text.
```

```text
3. Local Ollama chat model (`german-legal`) generates an answer with citations.
```
becomes:
```text
3. Local Ollama chat model (`hf.co/tencent/Hy-MT3-1.8B-GGUF:Q4_K_M`) generates an answer with citations; translation-flavoured, not deep legal reasoning.
```

Apply these exact replacements in `.github/copilot-instructions.md`:

```text
- **Search**: FTS5 (BM25 trigram) + Ollama nomic-embed-text (vector similarity)
```
becomes:
```text
- **Search**: FTS5 (BM25 trigram) with optional Ollama vector embeddings
```

```text
- **AI**: Ollama (localhost:11434) — chat, embeddings, translation
```
becomes:
```text
- **AI**: Ollama (localhost:11434) — one recommended model: hf.co/tencent/Hy-MT3-1.8B-GGUF:Q4_K_M (translation-first; chat/guidance answers are translation-flavoured)
```

Do not change historical names in `docs/LLAMA_CPP_MIGRATION.md`.

- [ ] **Step 8: Run the static documentation check**

Run from `E:\Projects\repos\private\Klarecht`:

```bash
$paths = @(
  "README.md",
  "CLAUDE.md",
  "CONTRIBUTING.md",
  "docs/GermaWorkflow.md",
  ".github/copilot-instructions.md",
  "nextjs/src/lib/model-constants.ts",
  "nextjs/src/lib/model-selector.ts",
  "nextjs/src/lib/translate-server.ts",
  "nextjs/src/app/settings/page.tsx",
  "nextjs/src/components/onboarding-wizard.tsx",
  "nextjs/src/lib/i18n/de.ts",
  "nextjs/src/lib/i18n/en.ts",
  "nextjs/src/lib/i18n/tr.ts",
  "nextjs/src/lib/i18n/ar.ts",
  "nextjs/src/lib/i18n/fr.ts",
  "nextjs/src/lib/i18n/es.ts",
  "nextjs/src/lib/i18n/pl.ts",
  "nextjs/src/lib/i18n/uk.ts",
  "nextjs/src/lib/i18n/ru.ts"
)
$stale = Select-String -Path $paths -Pattern 'german-legal:latest|qwen2\.5:1\.5b-translate|nomic-embed-text:latest|Qwythos-9B|Qwen3\.8-4B'
$stale | ForEach-Object { "$($_.Path):$($_.LineNumber): $($_.Line)" }
if ($stale) { exit 1 }
$recommended = Select-String -Path $paths -SimpleMatch 'hf.co/tencent/Hy-MT3-1.8B-GGUF:Q4_K_M'
if (-not $recommended) { exit 1 }
```

Expected: no stale lines, exit 0.

- [ ] **Step 9: Run all focused gates**

Run from `E:\Projects\repos\private\Klarecht\nextjs`:

```bash
npx vitest run \
  src/lib/__tests__/model-constants.test.ts \
  src/lib/__tests__/model-selector.test.ts \
  src/lib/__tests__/translate-server.test.ts \
  src/app/api/setup/ollama/start/__tests__/route.test.ts \
  src/app/api/setup/model/pull/__tests__/route.test.ts \
  src/lib/__tests__/local-setup-state.test.ts \
  src/components/__tests__/local-model-setup.test.tsx \
  src/components/__tests__/onboarding-local-wiring.test.ts \
  src/lib/i18n/__tests__/key-parity.test.ts
```

Expected: PASS, all focused tests.

- [ ] **Step 10: Run the canonical gates**

Run from `E:\Projects\repos\private\Klarecht\nextjs`:

```bash
npm run lint
npx tsc --noEmit
npm test -- --run
```

Expected:
- `npm run lint`: exit 0, no new errors.
- `npx tsc --noEmit`: exit 0, no type errors.
- `npm test -- --run`: PASS, all tests.

- [ ] **Step 11: Run the review gate**

Run from `E:\Projects\repos\private\Klarecht`:

```bash
review
```

Expected: exit 0 with no unresolved findings.

- [ ] **Step 12: Commit explicit paths**

Run from `E:\Projects\repos\private\Klarecht`:

```bash
git add \
  nextjs/src/lib/i18n/de.ts \
  nextjs/src/lib/i18n/en.ts \
  nextjs/src/lib/i18n/tr.ts \
  nextjs/src/lib/i18n/ar.ts \
  nextjs/src/lib/i18n/fr.ts \
  nextjs/src/lib/i18n/es.ts \
  nextjs/src/lib/i18n/pl.ts \
  nextjs/src/lib/i18n/uk.ts \
  nextjs/src/lib/i18n/ru.ts \
  nextjs/src/lib/i18n/__tests__/key-parity.test.ts \
  README.md \
  CLAUDE.md \
  CONTRIBUTING.md \
  docs/GermaWorkflow.md \
  .github/copilot-instructions.md
git commit -m "docs: localize guided local model setup"
```

---

## Execution handoff

This plan is complete and ready for inline execution only.

- Do not dispatch subagents.
- Do not install Ollama.
- Do not pull a model or perform a live smoke until the user explicitly authorizes it.
- Do not push, deploy, tag, release, or change repository visibility.
- Commit only the explicit paths listed in each task; many files in this repository already contain unrelated user work.
- After each task, rerun the task's focused gate before moving on.
- After the final task, rerun all canonical gates and the review gate before reporting completion.
- Leave `docs/LLAMA_CPP_MIGRATION.md` historical content unchanged.
- Leave `nextjs/src/lib/model-manager.ts` unchanged.
- Keep vector/hybrid search code available; promote FTS5 and never ask users for an embedding model.
- Hosted deployments must fail closed and show the manual command; guided auto-setup is local single-instance Next.js only.
- Guided setup state must stay in component/reducer state; add no persisted onboarding keys.
- Any cancellation message must say cancellation was requested and then verify actual state.
- Report live behavior as unverified until a real local smoke is explicitly authorized and performed.
