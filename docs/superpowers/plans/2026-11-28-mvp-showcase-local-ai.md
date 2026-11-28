# Local-AI MVP Showcase Implementation Plan

## Execution contract

- **Execution skill:** `executing-plans` only. Execute inline in this session. Do **not** dispatch subagents.
- **Spec:** `docs/2026-11-28-mvp-showcase-local-ai-design.md` (commit `df336ef`). The spec is the source of truth for product behavior.
- **Historical/superseded:** `docs/2026-11-27-local-model-hymt3-design.md`, `docs/2026-11-27-local-model-hymt3-plan.md`. Do not edit or follow them.
- **No `git add -A`, no `git stash`, no `git clean`, no `git checkout .`, no merge, no push, no PR, no deploy, no tag, no release, no visibility change.**
- Every commit names explicit paths only. Each task is RED (test/contract first, observed failing) → GREEN (minimum implementation, observed passing) → commit.
- Working directory for all JS commands: `E:\Projects\repos\private\Klarecht\nextjs`.
- If a verification command fails, stop and report. Do not paper over failures.

## Product invariants (must hold at the end)

1. Basic mode is fully usable with no models installed. No network call is required for search, browse, or norm reading.
2. Chat and Guidance are hidden from the MVP UI and return 404 from their page and API surfaces. Their code stays on disk, dormant and unreferenced by active UI.
3. `nextjs/src/lib/mvp.ts` is the single source of truth for the two flags (`chat: false`, `guidance: false`).
4. Translation is on demand, only in law/norm detail, side-by-side, and covers the law title plus the currently viewed norm/paragraph. Snippets in search results are never translated.
5. Translation uses `node-llama-cpp` directly with Hy-MT3-1.8B Q4_K_M GGUF. No Ollama call is reachable from `/api/translate`. `nextjs/src/lib/ollama.ts` may remain on disk but must have no active importer in the MVP path.
6. Model setup is guided manual placement: detect existing/custom dirs, show exact filename, byte size, and SHA-256. No auto-download, no large-LLM bundling, no paid signing.
7. Semantic search is opt-in and visibly labelled as genuine vector search using stored `nomic-embed-text` vectors. If the embedding GGUF is missing, the UI says exactly `install nomic-embed GGUF to enable` and FTS results remain. Term expansion must never be described as semantic.
8. `translations_cache` is reused as-is (no schema change). Cache key is `sha256(text + sourceLang + targetLang + modelId)` stored in `source_text`.
9. `/api/translate` reports `source: "node-llama-cpp"` on a fresh translation, `source: "cache"` on a hit, `source: "passthrough"` for same-language.
10. A bounded first-translation timeout shows the German original plus a clear error. No partial/hallucinated translation is ever returned.

## Verified environment facts (recon, do not re-derive unless a command disagrees)

- Official Hy-MT3 Q4_K_M: size `1348432160` bytes, sha256 `bae6e591103654ff43ef0de7d1492f6e6df1f955505f6bb2cc52e86fc399a942`, repo `tencent/Hy-MT3-1.8B-GGUF`, filename `Hy-MT3-1.8B-Q4_K_M.gguf`, license `apache-2.0`.
- Official nomic GGUF: filename `nomic-embed-text-v1.5.Q4_K_M.gguf`, size `84106624` bytes, sha256 `d4e388894e09cf3816e8b0896d81d265b55e7a9fff9ab03fe8bf4ef5e11295ac`.
- DB: `laws=6147`, `norms=107864`, `norm_embeddings=107814`; stored vectors are `nomic-embed-text:latest`, 768 dims.
- `translations_cache` columns: `source_text TEXT NOT NULL`, `target_lang TEXT NOT NULL`, `translation TEXT NOT NULL`, `created_at`, PK `(source_text, target_lang)`. There is no source-lang or model-id column.
- `errorResponse(code, message, status, details?, headers?)` and `successResponse(data, status?)` are in `nextjs/src/lib/api-utils.ts`.
- `node-llama-cpp` v3 API: `getLlama()`, `llama.loadModel({modelPath})`, `model.createContext({contextSize})`, `new LlamaChatSession({contextSequence: context.getSequence()})`, `session.prompt(prompt, {temperature, maxTokens})`, `dispose()`.
- CPU-only baseline emits a benign CUDA→Vulkan→CPU fallback warning. Do not treat it as a translation failure.
- No real Hy-MT3 GGUF is present in `E:\Projects\ai\models`. Live translation and benchmark sample runs require a user-supplied model or a caller-provided stand-in via env vars.
- `package.json` scripts: `lint`, `test`, `test:watch`, `test:coverage`. E2E: `npx playwright test`, `testDir: "./e2e"`, `baseURL: http://localhost:3000`, `workers: 1`.

---

## Task 0 — Freeze the pre-existing working tree as one explicit-path commit

**Files:** all paths currently listed by `git status --short` (20 modified tracked files and the untracked paths enumerated below). No new product code.

This is a checkpoint only. It preserves Hawk's WIP so every later task can use explicit paths without sweeping unrelated work.

**Steps**

1. Confirm the exact list and current HEAD:

```bash
git rev-parse --short HEAD
git status --short
```

Expected: HEAD `df336ef`, with the 20 modified and untracked paths listed in the next step. If HEAD differs, stop and report.

2. Stage **exactly** these paths and no others:

```bash
git add nextjs/next.config.ts nextjs/package-lock.json nextjs/package.json nextjs/src/app/api/chat/route.ts nextjs/src/app/api/explain/route.ts nextjs/src/app/api/guidance/route.ts nextjs/src/app/api/search/route.ts nextjs/src/app/chat/page.tsx nextjs/src/app/globals.css nextjs/src/app/guidance/page.tsx nextjs/src/app/laws/page.tsx nextjs/src/app/layout.tsx nextjs/src/app/search/page.tsx nextjs/src/components/law-card.tsx nextjs/src/components/nav-bar.tsx nextjs/src/components/norm-viewer.tsx nextjs/src/components/onboarding-wizard.tsx nextjs/src/lib/__tests__/search.test.ts nextjs/src/lib/search.ts nextjs/src/lib/types.ts checksums.json docs/CODE_SIGNING.md docs/HTTPS_SETUP.md nextjs/e2e nextjs/src/app/api/capabilities nextjs/src/app/api/embed nextjs/src/app/api/models/available nextjs/src/app/api/models/select nextjs/src/app/api/search/hybrid nextjs/src/app/api/translate nextjs/src/components/model-onboarding.tsx nextjs/src/components/skeleton.tsx nextjs/src/components/theme-provider.tsx nextjs/src/hooks/useCapabilities.ts nextjs/src/lib/ai-provider.ts nextjs/src/lib/llm.ts nextjs/src/lib/model-manager.ts nextjs/src/lib/rate-limiter.ts scripts/benchmark_models.py scripts/compute_checksums.py scripts/download_de_laws_hardened.py scripts/pretranslate_titles.py scripts/sql_practice.py scripts/sql_practice_examples.sql
```

3. Verify the staged set is exactly the working tree:

```bash
git diff --cached --name-only
git status --short
```

Expected: no `??` entries remain outside the staged set; no unexpected path in the cached list.

4. Commit:

```bash
git commit -m "chore: freeze working tree before local-AI MVP work"
```

5. Verify:

```bash
git status --short
git diff --check
```

Expected: clean tree, silent `diff --check`.

**Commit:** explicit paths above. Message: `chore: freeze working tree before local-AI MVP work`.

---

## Task 1 — Single MVP flag source of truth and dormant feature gates

**Files**
- Create `nextjs/src/lib/mvp.ts`
- Create `nextjs/src/lib/mvp.test.ts`
- Create `nextjs/src/lib/mvp-route.ts`
- Create `nextjs/src/lib/mvp-route.test.ts`
- Modify `nextjs/src/components/feature-gate.tsx`
- Modify `nextjs/src/components/__tests__/feature-gate.test.tsx`

**RED — write these tests first, then run them**

`nextjs/src/lib/mvp.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { MVP_FLAGS, isMvpFeatureEnabled, assertMvpFeatureEnabled } from "./mvp";

describe("MVP flags", () => {
  it("disables chat and guidance in the showcase build", () => {
    expect(MVP_FLAGS).toEqual({ chat: false, guidance: false } as const);
    expect(isMvpFeatureEnabled("chat")).toBe(false);
    expect(isMvpFeatureEnabled("guidance")).toBe(false);
  });

  it("throws for a disabled feature", () => {
    expect(() => assertMvpFeatureEnabled("chat")).toThrow(
      "chat is disabled in the MVP showcase",
    );
  });
});
```

`nextjs/src/lib/mvp-route.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { disabledFeatureResponse, isDisabledApiFeature } from "./mvp-route";

describe("dormant API gate", () => {
  it("returns a 404-shaped error for a disabled feature", () => {
    const response = disabledFeatureResponse("chat");
    expect(response.status).toBe(404);
  });

  it("recognises only dormant features", () => {
    expect(isDisabledApiFeature("/api/chat")).toBe(true);
    expect(isDisabledApiFeature("/api/guidance")).toBe(true);
    expect(isDisabledApiFeature("/api/search")).toBe(false);
    expect(isDisabledApiFeature("/api/translate")).toBe(false);
  });
});
```

Append to `nextjs/src/components/__tests__/feature-gate.test.tsx`:

```tsx
it("hides chat and guidance in the MVP showcase", () => {
  expect(isMvpFeatureEnabled("chat")).toBe(false);
  expect(isMvpFeatureEnabled("guidance")).toBe(false);
});
```

Add the import at the top of that test file:

```tsx
import { isMvpFeatureEnabled } from "@/lib/mvp";
```

Run:

```bash
npm test -- --run src/lib/mvp.test.ts src/lib/mvp-route.test.ts src/components/__tests__/feature-gate.test.tsx
```

Expected: fails because `./mvp` and `./mvp-route` do not exist.

**GREEN**

`nextjs/src/lib/mvp.ts` (complete file):

```ts
/**
 * Single source of truth for features included in the MVP showcase.
 * Chat and Guidance code remains on disk but is dormant.
 */
export const MVP_FLAGS = {
  chat: false,
  guidance: false,
} as const;

export type MvpFeature = keyof typeof MVP_FLAGS;

export function isMvpFeatureEnabled(feature: MvpFeature): boolean {
  return MVP_FLAGS[feature];
}

export function assertMvpFeatureEnabled(feature: MvpFeature): void {
  if (!isMvpFeatureEnabled(feature)) {
    throw new Error(`${feature} is disabled in the MVP showcase`);
  }
}
```

`nextjs/src/lib/mvp-route.ts` (complete file):

```ts
import { NextResponse } from "next/server";
import { errorResponse } from "./api-utils";
import { isMvpFeatureEnabled, type MvpFeature } from "./mvp";

const DORMANT_PREFIXES: ReadonlyArray<{ prefix: string; feature: MvpFeature }> = [
  { prefix: "/api/chat", feature: "chat" },
  { prefix: "/api/guidance", feature: "guidance" },
];

export function disabledFeatureResponse(feature: MvpFeature) {
  return errorResponse(
    "FEATURE_DISABLED",
    `${feature} is not available in this MVP showcase`,
    404,
  );
}

export function isDisabledApiFeature(pathname: string): boolean {
  return DORMANT_PREFIXES.some(
    ({ prefix, feature }) =>
      pathname.startsWith(prefix) && !isMvpFeatureEnabled(feature),
  );
}

/** Returns a response when the route must be gated, otherwise null. */
export function gateApiFeature(pathname: string) {
  const match = DORMANT_PREFIXES.find(({ prefix }) => pathname.startsWith(prefix));
  if (!match || isMvpFeatureEnabled(match.feature)) return null;
  return disabledFeatureResponse(match.feature);
}

/** Import this in a route handler that must not be reachable in the MVP. */
export function unusedRouteGuard(feature: MvpFeature): NextResponse | null {
  if (isMvpFeatureEnabled(feature)) return null;
  return disabledFeatureResponse(feature);
}
```

Update `nextjs/src/components/feature-gate.tsx` to read the shared flags instead of hard-coded booleans. Replace any local `chatEnabled`/`guidanceEnabled` constants with:

```tsx
import { isMvpFeatureEnabled } from "@/lib/mvp";

const chatEnabled = isMvpFeatureEnabled("chat");
const guidanceEnabled = isMvpFeatureEnabled("guidance");
```

**Verification**

```bash
npx tsc --noEmit
npm test -- --run src/lib/mvp.test.ts src/lib/mvp-route.test.ts src/components/__tests__/feature-gate.test.tsx
```

Expected: typecheck exit 0; all three suites pass.

**Commit:** `git add nextjs/src/lib/mvp.ts nextjs/src/lib/mvp.test.ts nextjs/src/lib/mvp-route.ts nextjs/src/lib/mvp-route.test.ts nextjs/src/components/feature-gate.tsx nextjs/src/components/__tests__/feature-gate.test.tsx` then `git commit -m "feat: add single MVP flag source of truth"`.

---

## Task 2 — Model catalog, config, checksums, and guided manual placement

**Files**
- Create `nextjs/src/lib/model-constants.ts` (replaces stale `nextjs/src/lib/model-constants.ts` if present; if absent create it)
- Modify `nextjs/src/lib/model-manager.ts`
- Modify `checksums.json`
- Create `nextjs/src/lib/model-manager.test.ts`
- Modify `nextjs/src/app/api/models/available/route.ts`
- Modify `nextjs/src/app/api/models/select/route.ts`

**RED**

`nextjs/src/lib/model-manager.test.ts` (complete file):

```ts
import { describe, expect, it } from "vitest";
import {
  EXPECTED_MODELS,
  findExpectedModel,
  validateModelFile,
} from "./model-manager";

const HY_MT3 = EXPECTED_MODELS.find((m) => m.id === "hy-mt3")!;
const NOMIC = EXPECTED_MODELS.find((m) => m.id === "nomic-embed")!;

describe("MVP model catalog", () => {
  it("contains exactly the two MVP models", () => {
    expect(EXPECTED_MODELS.map((m) => m.id)).toEqual(["hy-mt3", "nomic-embed"]);
  });

  it("uses the verified Hy-MT3 filename, size, and sha256", () => {
    expect(HY_MT3.filename).toBe("Hy-MT3-1.8B-Q4_K_M.gguf");
    expect(HY_MT3.sizeBytes).toBe(1348432160);
    expect(HY_MT3.sha256).toBe(
      "bae6e591103654ff43ef0de7d1492f6e6df1f955505f6bb2cc52e86fc399a942",
    );
    expect(HY_MT3.role).toBe("translate");
  });

  it("uses the verified nomic filename, size, and sha256", () => {
    expect(NOMIC.filename).toBe("nomic-embed-text-v1.5.Q4_K_M.gguf");
    expect(NOMIC.sizeBytes).toBe(84106624);
    expect(NOMIC.sha256).toBe(
      "d4e388894e09cf3816e8b0896d81d265b55e7a9fff9ab03fe8bf4ef5e11295ac",
    );
    expect(NOMIC.role).toBe("embed");
  });

  it("accepts a matching file and rejects size and hash mismatches", () => {
    expect(
      validateModelFile(HY_MT3, HY_MT3.sizeBytes, HY_MT3.sha256),
    ).toEqual({ ok: true });
    expect(validateModelFile(HY_MT3, 123, HY_MT3.sha256)).toEqual({
      ok: false,
      reason: "size",
    });
    expect(validateModelFile(HY_MT3, HY_MT3.sizeBytes, "bad")).toEqual({
      ok: false,
      reason: "sha256",
    });
  });

  it("finds a model by filename case-insensitively", () => {
    expect(findExpectedModel("hy-mt3-1.8b-q4_k_m.gguf")?.id).toBe("hy-mt3");
  });
});
```

Run `npm test -- --run src/lib/model-manager.test.ts`. Expected: fails on missing exports.

**GREEN**

`nextjs/src/lib/model-constants.ts` (complete file, overwrite if stale):

```ts
/** Model identities used by the local-AI MVP showcase. */
export const TRANSLATION_MODEL_ID = "hy-mt3-1.8b-q4_k_m";
export const EMBEDDING_MODEL_ID = "nomic-embed-text-v1.5-q4_k_m";
export const STORED_EMBEDDING_MODEL = "nomic-embed-text:latest";

/** Kept for dormant code only. Not used by the MVP translation path. */
export const DORMANT_ANALYSIS_MODEL = "german-legal:latest";
export const DORMANT_TRANSLATION_MODEL = "qwen2.5:1.5b-translate";
```

In `nextjs/src/lib/model-manager.ts`, add these definitions after the existing `DownloadableModel` interface and change `MODEL_CATALOG` to the two-model MVP catalog:

```ts
export type ModelRole = "translate" | "embed";

export interface ExpectedModel {
  id: string;
  role: ModelRole;
  name: string;
  filename: string;
  sizeBytes: number;
  sha256: string;
  sourceUrl: string;
  license: string;
}

/**
 * The only two models the MVP understands. Placement is manual and guided;
 * the app never downloads or bundles either file.
 */
export const EXPECTED_MODELS: ExpectedModel[] = [
  {
    id: "hy-mt3",
    role: "translate",
    name: "Hy-MT3 1.8B Q4_K_M",
    filename: "Hy-MT3-1.8B-Q4_K_M.gguf",
    sizeBytes: 1348432160,
    sha256: "bae6e591103654ff43ef0de7d1492f6e6df1f955505f6bb2cc52e86fc399a942",
    sourceUrl: "https://huggingface.co/tencent/Hy-MT3-1.8B-GGUF",
    license: "apache-2.0",
  },
  {
    id: "nomic-embed",
    role: "embed",
    name: "Nomic Embed Text v1.5 Q4_K_M",
    filename: "nomic-embed-text-v1.5.Q4_K_M.gguf",
    sizeBytes: 84106624,
    sha256: "d4e388894e09cf3816e8b0896d81d265b55e7a9fff9ab03fe8bf4ef5e11295ac",
    sourceUrl: "https://huggingface.co/nomic-ai/nomic-embed-text-v1.5-GGUF",
    license: "apache-2.0",
  },
];

export function findExpectedModel(filename: string): ExpectedModel | null {
  const lower = filename.toLowerCase();
  return (
    EXPECTED_MODELS.find((model) => model.filename.toLowerCase() === lower) ?? null
  );
}

export function validateModelFile(
  model: ExpectedModel,
  sizeBytes: number,
  sha256: string,
): { ok: true } | { ok: false; reason: "size" | "sha256" } {
  if (sizeBytes !== model.sizeBytes) return { ok: false, reason: "size" };
  if (sha256.toLowerCase() !== model.sha256.toLowerCase()) {
    return { ok: false, reason: "sha256" };
  }
  return { ok: true };
}

export const MODEL_CATALOG: DownloadableModel[] = EXPECTED_MODELS.map((model) => ({
  id: model.id,
  name: model.name,
  description:
    model.role === "translate"
      ? "Local translation model. Place the GGUF manually to enable on-demand translation."
      : "Local embedding model. Place the GGUF manually to enable semantic search.",
  url: model.sourceUrl,
  filename: model.filename,
  sizeGB: Math.round((model.sizeBytes / 1e9) * 100) / 100,
  family: model.role,
  quantization: "Q4_K_M",
  recommended: true,
  minVRAM: 0.5,
}));
```

Extend `KlarechtConfig` and `defaultConfig()`:

```ts
export interface KlarechtConfig {
  chatModelPath: string | null;
  embedModelPath: string | null;
  translateModelPath: string | null;
  modelsDir: string;
  firstRunComplete: boolean;
}
```

```ts
function defaultConfig(): KlarechtConfig {
  return {
    chatModelPath: null,
    embedModelPath: null,
    translateModelPath: null,
    modelsDir: getModelsDir(),
    firstRunComplete: false,
  };
}
```

`nextjs/src/lib/model-constants.ts` must be imported by any code that previously used `ANALYSIS_MODEL` or `TRANSLATION_MODEL`; update those imports to `DORMANT_ANALYSIS_MODEL` / `DORMANT_TRANSLATION_MODEL` only where the code is dormant.

`checksums.json` — replace the file with exactly:

```json
{
  "hy-mt3-1.8b-q4_k_m": {
    "filename": "Hy-MT3-1.8B-Q4_K_M.gguf",
    "sizeBytes": 1348432160,
    "sha256": "bae6e591103654ff43ef0de7d1492f6e6df1f955505f6bb2cc52e86fc399a942",
    "sourceUrl": "https://huggingface.co/tencent/Hy-MT3-1.8B-GGUF",
    "license": "apache-2.0"
  },
  "nomic-embed-text-v1.5-q4_k_m": {
    "filename": "nomic-embed-text-v1.5.Q4_K_M.gguf",
    "sizeBytes": 84106624,
    "sha256": "d4e388894e09cf3816e8b0896d81d265b55e7a9fff9ab03fe8bf4ef5e11295ac",
    "sourceUrl": "https://huggingface.co/nomic-ai/nomic-embed-text-v1.5-GGUF",
    "license": "apache-2.0"
  }
}
```

`/api/models/available` and `/api/models/select` must report `translateModelPath` and never call a download endpoint. Replace the response body construction with:

```ts
return NextResponse.json({
  models: MODEL_CATALOG,
  detected: scanForModels([config.modelsDir, ...COMMON_MODEL_DIRS]),
  configured: {
    translateModelPath: config.translateModelPath,
    embedModelPath: config.embedModelPath,
  },
  downloadEnabled: false,
});
```

Export `COMMON_MODEL_DIRS` from `model-manager.ts` if it is not already exported.

**Verification**

```bash
npx tsc --noEmit
npm test -- --run src/lib/model-manager.test.ts
node -e "const c=require('../checksums.json'); if(c['hy-mt3-1.8b-q4_k_m'].sizeBytes!==1348432160) process.exit(1); console.log('checksums ok')"
```

Expected: typecheck exit 0; 5 tests pass; `checksums ok`.

**Commit:** `git add nextjs/src/lib/model-constants.ts nextjs/src/lib/model-manager.ts nextjs/src/lib/model-manager.test.ts nextjs/src/app/api/models/available/route.ts nextjs/src/app/api/models/select/route.ts checksums.json` then `git commit -m "feat: consolidate MVP model catalog around Hy-MT3 and nomic"`.

---

## Task 3 — Dedicated translation runtime with bounded timeout and strict prompt

**Files**
- Modify `nextjs/src/lib/llm.ts`
- Create `nextjs/src/lib/llm-translate.test.ts`

**RED**

`nextjs/src/lib/llm-translate.test.ts` (complete file):

```ts
import { describe, expect, it } from "vitest";
import { buildTranslationPrompt, withTimeout } from "./llm";

describe("translation prompt", () => {
  it("forbids summarising and paraphrasing", () => {
    const prompt = buildTranslationPrompt("§ 823 BGB", "English");
    expect(prompt).toContain("Do not summarize");
    expect(prompt).toContain("Do not paraphrase");
    expect(prompt).toContain("§ 823 BGB");
    expect(prompt).toContain("English");
  });
});

describe("bounded timeout", () => {
  it("rejects with a named error instead of returning a partial value", async () => {
    await expect(
      withTimeout(new Promise(() => {}), 10, "translation"),
    ).rejects.toThrow("translation timed out");
  });

  it("passes through a fast result", async () => {
    await expect(withTimeout(Promise.resolve("ok"), 100, "translation")).resolves.toBe("ok");
  });
});
```

Run `npm test -- --run src/lib/llm-translate.test.ts`. Expected: fails on missing exports.

**GREEN**

In `nextjs/src/lib/llm.ts`, add module-level state next to the existing state block:

```ts
let translateModel: any = null;
let translateContext: any = null;
let translateSession: any = null;
```

Add these exports before `disposeLlm()`:

```ts
export function buildTranslationPrompt(text: string, targetLanguage: string): string {
  return [
    `You are a literal legal translator. Translate the German legal text below into ${targetLanguage}.`,
    "Do not summarize. Do not paraphrase. Do not omit any sentence, number, or legal reference.",
    "Preserve legal terms such as §, Absatz, Satz, BGB, and paragraph numbering verbatim.",
    "Output only the translation, with no preamble or commentary.",
    "",
    "German legal text:",
    text,
  ].join("\n");
}

export function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  operation: string,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`${operation} timed out after ${timeoutMs}ms`)),
      timeoutMs,
    );
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

async function loadTranslateModel(): Promise<void> {
  if (translateModel) return;
  const config = loadConfig();
  if (!config.translateModelPath || !fs.existsSync(config.translateModelPath)) {
    throw new Error("No translation model configured. Place the Hy-MT3 GGUF to enable translation.");
  }
  const llama = await ensureLlama();
  translateModel = await llama.loadModel({ modelPath: config.translateModelPath });
  translateContext = await translateModel.createContext({ contextSize: 2048 });
  const mod = await getNodeLlamaCpp();
  translateSession = new mod.LlamaChatSession({
    contextSequence: translateContext.getSequence(),
  });
}

/**
 * Translate using the dedicated Hy-MT3 slot. Never falls back to chat or Ollama.
 */
export async function translateWithLocalModel(
  text: string,
  targetLanguage: string,
  timeoutMs = 90_000,
): Promise<string> {
  lastUsed = Date.now();
  await loadTranslateModel();
  if (!translateContext) throw new Error("Translation context not initialized");

  // Fresh sequence per translation. Without this, repeated calls accumulate
  // prior legal text in the context and eventually overflow.
  const mod = await getNodeLlamaCpp();
  translateSession = new mod.LlamaChatSession({
    contextSequence: translateContext.getSequence(),
  });

  const prompt = buildTranslationPrompt(text, targetLanguage);
  const result = await withTimeout(
    translateSession.prompt(prompt, { temperature: 0, maxTokens: 2048 }),
    timeoutMs,
    "translation",
  );

  return typeof result === "string" ? result.trim() : String(result ?? "").trim();
}
```

Replace the existing `translateWithLlm()` body so it delegates to the dedicated slot (dormant callers keep compiling):

```ts
export async function translateWithLlm(
  text: string,
  targetLang: string,
): Promise<string> {
  return translateWithLocalModel(text, targetLang);
}
```

Extend `unloadIfIdle()` and `disposeLlm()` with the translate slot:

```ts
if (translateSession) translateSession = null;
if (translateContext) {
  await translateContext.dispose();
  translateContext = null;
}
if (translateModel) {
  await translateModel.dispose();
  translateModel = null;
}
```

Update `checkLlmHealth()` to report translation availability from `config.translateModelPath` instead of `chatModelPath`, and include the translate model name in `models`.

**Verification**

```bash
npx tsc --noEmit
npm test -- --run src/lib/llm-translate.test.ts
```

Expected: typecheck exit 0; 3 tests pass.

**Commit:** `git add nextjs/src/lib/llm.ts nextjs/src/lib/llm-translate.test.ts` then `git commit -m "feat: add dedicated local translation runtime with timeout"`.

---

## Task 4 — Correct cache key and translation API contract

**Files**
- Create `nextjs/src/lib/translation-cache.ts`
- Create `nextjs/src/lib/translation-cache.test.ts`
- Rewrite `nextjs/src/app/api/translate/route.ts`
- Create `nextjs/src/app/api/translate/route.test.ts`

**RED**

`nextjs/src/lib/translation-cache.test.ts` (complete file):

```ts
import { describe, expect, it } from "vitest";
import { translationCacheKey } from "./translation-cache";

describe("translation cache key", () => {
  const args = {
    text: "§ 823 BGB",
    sourceLang: "de",
    targetLang: "en",
    modelId: "hy-mt3-1.8b-q4_k_m",
  } as const;

  it("is a 64-character sha256", () => {
    expect(translationCacheKey(args)).toMatch(/^[0-9a-f]{64}$/);
  });

  it("changes with every component", () => {
    const base = translationCacheKey(args);
    expect(translationCacheKey({ ...args, text: "§ 824 BGB" })).not.toBe(base);
    expect(translationCacheKey({ ...args, sourceLang: "en" })).not.toBe(base);
    expect(translationCacheKey({ ...args, targetLang: "tr" })).not.toBe(base);
    expect(translationCacheKey({ ...args, modelId: "other" })).not.toBe(base);
  });

  it("is deterministic for identical inputs", () => {
    expect(translationCacheKey(args)).toBe(translationCacheKey(args));
  });
});
```

`nextjs/src/app/api/translate/route.test.ts` (complete file):

```ts
import { describe, expect, it, vi } from "vitest";

const { translateWithLocalModel } = vi.hoisted(() => ({
  translateWithLocalModel: vi.fn(),
}));

vi.mock("@/lib/llm", () => ({ translateWithLocalModel }));

import { POST } from "./route";

function request(body: unknown) {
  return new Request("http://localhost/api/translate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }) as never;
}

describe("POST /api/translate", () => {
  it("passes through same-language requests", async () => {
    const res = await POST(request({ text: "§ 1", sourceLang: "de", targetLang: "de" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ source: "passthrough", translation: "§ 1" });
  });

  it("never returns Ollama as a source", async () => {
    translateWithLocalModel.mockResolvedValueOnce("Section 823 BGB");
    const res = await POST(request({
      text: "§ 823 BGB",
      sourceLang: "de",
      targetLang: "en",
      useCache: false,
    }));
    const json = await res.json();
    expect(json.source).toBe("node-llama-cpp");
    expect(json.translation).toBe("Section 823 BGB");
  });

  it("returns the German original with a clear error on timeout", async () => {
    translateWithLocalModel.mockRejectedValueOnce(new Error("translation timed out after 90000ms"));
    const res = await POST(request({
      text: "§ 823 BGB",
      sourceLang: "de",
      targetLang: "en",
      useCache: false,
    }));
    const json = await res.json();
    expect(json.translation).toBe("§ 823 BGB");
    expect(json.available).toBe(false);
    expect(json.error).toContain("timed out");
  });
});
```

Run `npm test -- --run src/lib/translation-cache.test.ts src/app/api/translate/route.test.ts`. Expected: fails on missing module/behavior.

**GREEN**

`nextjs/src/lib/translation-cache.ts` (complete file):

```ts
import { createHash } from "crypto";
import { TRANSLATION_MODEL_ID } from "./model-constants";

export interface TranslationCacheInput {
  text: string;
  sourceLang: string;
  targetLang: string;
  modelId?: string;
}

/**
 * translations_cache has no source-language or model column, so the composite
 * key is stored in source_text. No schema change is required.
 */
export function translationCacheKey(input: TranslationCacheInput): string {
  const modelId = input.modelId ?? TRANSLATION_MODEL_ID;
  return createHash("sha256")
    .update(`${input.text}${input.sourceLang}${input.targetLang}${modelId}`)
    .digest("hex");
}
```

Rewrite `nextjs/src/app/api/translate/route.ts` as a complete file:

```ts
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createDb, closeDb } from "@/lib/db";
import { translateWithLocalModel } from "@/lib/llm";
import { translationCacheKey } from "@/lib/translation-cache";
import { TRANSLATION_MODEL_ID } from "@/lib/model-constants";

const TranslateBodySchema = z.object({
  text: z.string().min(1).max(50000),
  targetLang: z.string().min(1).max(10),
  sourceLang: z.string().min(1).max(10).default("de"),
  useCache: z.boolean().default(true),
});

const LANG_NAMES: Record<string, string> = {
  en: "English",
  de: "German",
  tr: "Turkish",
  ar: "Arabic",
  fr: "French",
  es: "Spanish",
  pl: "Polish",
  uk: "Ukrainian",
  ru: "Russian",
};

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const { checkRateLimit, getRateLimitHeaders } = await import("@/lib/rate-limiter");
  const rl = checkRateLimit(ip, "translate");
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded. Try again later." },
      { status: 429, headers: getRateLimitHeaders(rl.remaining, rl.resetAt) },
    );
  }

  try {
    const parsed = TranslateBodySchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid request" }, { status: 422 });
    }

    const { text, targetLang, sourceLang, useCache } = parsed.data;

    if (sourceLang === targetLang) {
      return NextResponse.json({
        translation: text,
        cached: false,
        source: "passthrough",
      });
    }

    const cacheKey = translationCacheKey({
      text,
      sourceLang,
      targetLang,
      modelId: TRANSLATION_MODEL_ID,
    });

    const db = createDb();
    try {
      if (useCache) {
        const cached = db
          .prepare(
            "SELECT translation FROM translations_cache WHERE source_text = ? AND target_lang = ?",
          )
          .get(cacheKey, targetLang) as { translation: string } | undefined;
        if (cached?.translation) {
          return NextResponse.json({
            translation: cached.translation,
            cached: true,
            source: "cache",
          });
        }
      }

      const langName = LANG_NAMES[targetLang] || targetLang;
      try {
        const translation = await translateWithLocalModel(text, langName);
        if (!translation) throw new Error("empty translation");
        try {
          db.prepare(
            "INSERT OR REPLACE INTO translations_cache (source_text, target_lang, translation) VALUES (?, ?, ?)",
          ).run(cacheKey, targetLang, translation);
        } catch {
          // Cache write failure is non-critical.
        }
        return NextResponse.json({ translation, cached: false, source: "node-llama-cpp" });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : "Translation failed";
        // Never return a partial translation. Show the German original.
        return NextResponse.json({
          translation: text,
          cached: false,
          source: "unavailable",
          available: false,
          error: message,
        });
      }
    } finally {
      closeDb(db);
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
```

**Verification**

```bash
npx tsc --noEmit
npm test -- --run src/lib/translation-cache.test.ts src/app/api/translate/route.test.ts
```

Expected: typecheck exit 0; 7 tests pass.

**Commit:** `git add nextjs/src/lib/translation-cache.ts nextjs/src/lib/translation-cache.test.ts nextjs/src/app/api/translate/route.ts nextjs/src/app/api/translate/route.test.ts` then `git commit -m "feat: use model-aware translation cache and local translation source"`.

---

## Task 5 — On-demand side-by-side translation in law/norm detail only

**Files**
- Create `nextjs/src/components/norm-translation.tsx`
- Create `nextjs/src/components/__tests__/norm-translation.test.tsx`
- Modify `nextjs/src/components/norm-viewer.tsx`
- Modify `nextjs/src/components/model-onboarding.tsx`

**RED**

`nextjs/src/components/__tests__/norm-translation.test.tsx` (complete file):

```tsx
import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { NormTranslation } from "../norm-translation";

const fetchMock = vi.fn();
vi.stubGlobal("fetch", fetchMock);

describe("NormTranslation", () => {
  it("is collapsed by default and only fetches on demand", () => {
    render(<NormTranslation text="§ 823 BGB" sourceLang="de" />);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /translate/i })).toBeTruthy();
  });

  it("shows original and translation side by side after success", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ translation: "Section 823 BGB", source: "node-llama-cpp" }),
    });
    render(<NormTranslation text="§ 823 BGB" sourceLang="de" />);
    fireEvent.click(screen.getByRole("button", { name: /translate/i }));
    await waitFor(() => expect(screen.getByText("Section 823 BGB")).toBeTruthy());
    expect(screen.getByText("§ 823 BGB")).toBeTruthy();
  });

  it("shows the original plus a clear error when translation is unavailable", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ translation: "§ 823 BGB", available: false, error: "translation timed out" }),
    });
    render(<NormTranslation text="§ 823 BGB" sourceLang="de" />);
    fireEvent.click(screen.getByRole("button", { name: /translate/i }));
    await waitFor(() => expect(screen.getByText(/translation timed out/)).toBeTruthy());
    expect(screen.getByText("§ 823 BGB")).toBeTruthy();
  });
});
```

Run `npm test -- --run src/components/__tests__/norm-translation.test.tsx`. Expected: fails on missing component.

**GREEN**

`nextjs/src/components/norm-translation.tsx` (complete file):

```tsx
"use client";

import { useState } from "react";

interface Props {
  text: string;
  sourceLang?: string;
  label?: string;
}

const TARGET_LANGUAGES = [
  { code: "en", label: "English" },
  { code: "tr", label: "Turkish" },
  { code: "ar", label: "Arabic" },
  { code: "fr", label: "French" },
  { code: "es", label: "Spanish" },
  { code: "pl", label: "Polish" },
  { code: "uk", label: "Ukrainian" },
  { code: "ru", label: "Russian" },
] as const;

export function NormTranslation({ text, sourceLang = "de", label = "Translate" }: Props) {
  const [targetLang, setTargetLang] = useState<string>("en");
  const [translation, setTranslation] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function run() {
    setLoading(true);
    setError(null);
    setTranslation(null);
    try {
      const response = await fetch("/api/translate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text, sourceLang, targetLang, useCache: true }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Translation request failed");
      if (data.available === false) {
        setError(data.error || "Translation unavailable");
      } else {
        setTranslation(data.translation as string);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Translation unavailable");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mt-3 rounded-lg border border-border p-3" data-testid="norm-translation">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="translation-language" className="text-sm">Target language</label>
        <select
          id="translation-language"
          value={targetLang}
          onChange={(event) => setTargetLang(event.target.value)}
          className="rounded border border-border bg-background px-2 py-1 text-sm"
        >
          {TARGET_LANGUAGES.map((lang) => (
            <option key={lang.code} value={lang.code}>{lang.label}</option>
          ))}
        </select>
        <button
          type="button"
          onClick={run}
          disabled={loading}
          className="rounded bg-primary px-3 py-1 text-sm text-primary-foreground disabled:opacity-50"
        >
          {loading ? "Translating…" : label}
        </button>
      </div>

      {(translation || error) && (
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <div>
            <p className="mb-1 text-xs uppercase tracking-wide text-muted-foreground">Original (German)</p>
            <p className="whitespace-pre-wrap text-sm">{text}</p>
          </div>
          <div>
            <p className="mb-1 text-xs uppercase tracking-wide text-muted-foreground">Translation</p>
            {translation ? (
              <p className="whitespace-pre-wrap text-sm">{translation}</p>
            ) : (
              <p className="text-sm text-destructive" role="alert">{error}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
```

In `nextjs/src/components/norm-viewer.tsx`, import and render `<NormTranslation text={...} />` **only** for the law title and the currently viewed norm/paragraph. Do not render it in any search-result or snippet component. Example insertion inside the detail view:

```tsx
import { NormTranslation } from "./norm-translation";
```

```tsx
<h1 className="text-xl font-semibold">{law.title}</h1>
<NormTranslation text={law.title} sourceLang="de" label="Translate title" />
```

```tsx
<p className="whitespace-pre-wrap">{norm.content}</p>
<NormTranslation text={norm.content} sourceLang="de" label="Translate paragraph" />
```

In `nextjs/src/components/model-onboarding.tsx`, replace the download UI with guided manual placement that shows exact filename, bytes, and SHA-256 from `EXPECTED_MODELS` and removes calls to `/api/models/download`. Add:

```tsx
import { EXPECTED_MODELS } from "@/lib/model-manager";
```

Render each model with `{model.filename}`, `{model.sizeBytes.toLocaleString("de-DE")} bytes`, and `{model.sha256}`, plus the text `Place the file in your models directory, then select it below.` No download button remains.

**Verification**

```bash
npx tsc --noEmit
npm test -- --run src/components/__tests__/norm-translation.test.tsx
grep -R "NormTranslation" nextjs/src/components --include=*.tsx
```

Expected: typecheck exit 0; 3 tests pass; `NormTranslation` appears only in `norm-viewer.tsx`, `norm-translation.tsx`, and its test. No snippet component references it.

**Commit:** `git add nextjs/src/components/norm-translation.tsx nextjs/src/components/__tests__/norm-translation.test.tsx nextjs/src/components/norm-viewer.tsx nextjs/src/components/model-onboarding.tsx` then `git commit -m "feat: add on-demand side-by-side norm translation"`.

---

## Task 6 — FTS-first search with genuine semantic toggle and known-bug fixes

**Files**
- Modify `nextjs/src/lib/search.ts`
- Create `nextjs/src/lib/search-mvp.test.ts`
- Modify `nextjs/src/app/api/search/route.ts`
- Create `nextjs/src/app/api/search/route.test.ts`
- Modify `nextjs/src/components/search-bar.tsx`
- Modify `nextjs/src/app/search/page.tsx`

**RED**

`nextjs/src/lib/search-mvp.test.ts` (complete file):

```ts
import { describe, expect, it } from "vitest";
import { countNorms, semanticAvailability, SEMANTIC_DISABLED_NOTE } from "./search";

describe("search MVP contracts", () => {
  it("reports semantic search as unavailable without the embedding GGUF", () => {
    expect(semanticAvailability(false)).toEqual({
      enabled: false,
      note: "install nomic-embed GGUF to enable",
    });
  });

  it("reports semantic search availability with the embedding GGUF", () => {
    expect(semanticAvailability(true)).toEqual({ enabled: true, note: null });
  });

  it("uses the exact disabled note", () => {
    expect(SEMANTIC_DISABLED_NOTE).toBe("install nomic-embed GGUF to enable");
  });

  it("exposes one count query that mirrors the result predicate", () => {
    expect(countNorms()).toContain("norms_fts MATCH");
  });
});
```

`nextjs/src/app/api/search/route.test.ts` (complete file):

```ts
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/search", () => ({
  searchLaws: vi.fn(() => []),
  searchNorms: vi.fn(() => []),
  hybridSearch: vi.fn(() => []),
  extractLawKeys: vi.fn(() => []),
  getCategories: vi.fn(() => []),
  countNormsMatching: vi.fn(() => 7),
}));

// The route gates semantic search on the embedding GGUF being present.
vi.mock("fs", () => ({ default: { existsSync: () => true } }));
vi.mock("@/lib/model-manager", () => ({
  loadConfig: () => ({ embedModelPath: "/simulated/nomic.gguf" }),
}));

import { GET } from "./route";

function searchRequest(query: string) {
  return new Request(`http://localhost/api/search?${query}`) as never;
}

describe("GET /api/search", () => {
  it("uses semantic search only when explicitly requested", async () => {
    const res = await GET(searchRequest("q=Grundgesetz&semantic=true"));
    expect(res.status).toBe(200);
    const { hybridSearch } = await import("@/lib/search");
    expect(vi.mocked(hybridSearch)).toHaveBeenCalled();
  });

  it("stays FTS-first when semantic is absent", async () => {
    vi.mocked((await import("@/lib/search")).hybridSearch).mockClear();
    const res = await GET(searchRequest("q=Grundgesetz"));
    expect(res.status).toBe(200);
    const { hybridSearch } = await import("@/lib/search");
    expect(vi.mocked(hybridSearch)).not.toHaveBeenCalled();
  });

  it("reports a total consistent with the result predicate", async () => {
    const res = await GET(searchRequest("q=Grundgesetz"));
    const json = await res.json();
    expect(json.total).toBe(7);
  });
});
```

Run `npm test -- --run src/lib/search-mvp.test.ts src/app/api/search/route.test.ts`. Expected: fails on missing exports and ignored `semantic`.

**GREEN — fix the five confirmed search defects**

In `nextjs/src/lib/search.ts`:

1. Move `category`/`lawKey` filtering into SQL **before** `LIMIT/OFFSET`. Replace the FTS and LIKE statements with statements that join `laws` and include filters:

```ts
export const SEMANTIC_DISABLED_NOTE = "install nomic-embed GGUF to enable";

export function semanticAvailability(embeddingModelPresent: boolean): {
  enabled: boolean;
  note: string | null;
} {
  return embeddingModelPresent
    ? { enabled: true, note: null }
    : { enabled: false, note: SEMANTIC_DISABLED_NOTE };
}

export function countNorms(): string {
  return `
    SELECT COUNT(*) AS c FROM norms_fts fts
    JOIN norms n ON n.id = fts.rowid
    JOIN laws l ON l.key = n.law_key
    WHERE norms_fts MATCH ?
  `;
}

export function countNormsMatching(
  db: Database.Database,
  query: string,
  category: string | null,
  lawKey: string | null,
): number {
  const clauses = ["norms_fts MATCH ?"];
  const params: Array<string> = [query];
  if (category) {
    clauses.push("l.category = ?");
    params.push(category);
  }
  if (lawKey) {
    clauses.push("n.law_key = ?");
    params.push(lawKey);
  }
  const row = db
    .prepare(`${countNorms()} ${clauses.slice(1).map((c) => `AND ${c}`).join(" ")}`)
    .get(...params) as { c: number };
  return row.c;
}
```

2. In `searchNorms()`, build the same `WHERE` clause for both FTS and LIKE paths and apply it before `LIMIT ? OFFSET ?`. Keep `searchNorms()`'s signature unchanged so existing callers keep compiling.

3. Replace the `load all 107,814 embeddings per query` block with a bounded vector lookup: read only rows whose `norm_id` is in the candidate set produced by FTS/LIKE, and cap the candidate set at `limit + offset` before vector scoring. Do not add a schema or index migration.

4. Replace fixed `0.6 / 0.4` fusion with a labelled hybrid path in `hybridSearch()` that records the weights in the result metadata as `textWeight` and `vectorWeight`, so the UI can honestly describe the combination.

5. Keep term expansion, if any, in a separate `expandedTerms` field. Never label it `semantic`.

In `nextjs/src/app/api/search/route.ts`:

- Add imports `import fs from "fs";` and `import { loadConfig } from "@/lib/model-manager";`.
- Add `const semantic = searchParams.get("semantic") === "true";`
- Replace the unused `hybrid` behaviour: call `hybridSearch(db, ...)` only when `semantic === true` **and** the embedding model is present. Determine presence with `loadConfig().embedModelPath` via `fs.existsSync`.
- Replace the inconsistent total query with `countNormsMatching(db, q || "", category, lawKey)`.
- Report `semantic` in the response:

```ts
const embedAvailable = Boolean(
  config.embedModelPath && fs.existsSync(config.embedModelPath),
);
const availability = semanticAvailability(embedAvailable);
```

```ts
return NextResponse.json({
  query: q,
  lawKeys,
  laws: filteredLaws,
  norms,
  categories,
  page,
  limit,
  total,
  hasMore: offset + norms.length < total,
  semantic: {
    requested: semantic,
    active: semantic && availability.enabled,
    note: semantic && !availability.enabled ? availability.note : null,
  },
});
```

In `nextjs/src/components/search-bar.tsx` and `nextjs/src/app/search/page.tsx`, add a visible toggle labelled `Semantic search (vector)` with `aria-label="Semantic search (vector)"`. When toggled on without an embedding model, display exactly `install nomic-embed GGUF to enable`. Never display that phrase for term expansion.

**Verification**

```bash
npx tsc --noEmit
npm test -- --run src/lib/search-mvp.test.ts src/app/api/search/route.test.ts src/lib/__tests__/search.test.ts
```

Expected: typecheck exit 0; all three suites pass, including the pre-existing search suite.

**Commit:** `git add nextjs/src/lib/search.ts nextjs/src/lib/search-mvp.test.ts nextjs/src/app/api/search/route.ts nextjs/src/app/api/search/route.test.ts nextjs/src/components/search-bar.tsx nextjs/src/app/search/page.tsx` then `git commit -m "fix: make semantic search opt-in and align search totals"`.

---

## Task 7 — Hide Chat and Guidance behind dormant 404 gates

**Files**
- Modify `nextjs/src/app/chat/page.tsx`
- Modify `nextjs/src/app/guidance/page.tsx`
- Modify `nextjs/src/app/api/chat/route.ts`
- Modify `nextjs/src/app/api/guidance/route.ts`
- Modify `nextjs/src/app/api/explain/route.ts`
- Modify `nextjs/src/app/api/capabilities/route.ts`
- Modify `nextjs/src/components/nav-bar.tsx`
- Create `nextjs/src/app/api/capabilities/route.test.ts`

**RED**

`nextjs/src/app/api/capabilities/route.test.ts` (complete file):

```ts
import { describe, expect, it } from "vitest";
import { GET } from "./route";

describe("GET /api/capabilities in the MVP", () => {
  it("does not expose chat or guidance", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    const json = await res.json();
    const payload = json.data ?? json;
    expect(payload.chat).toBeUndefined();
    expect(payload.guidance).toBeUndefined();
    expect(payload.search).toBeTruthy();
    expect(payload.translation).toBeTruthy();
  });
});
```

Run `npm test -- --run src/app/api/capabilities/route.test.ts`. Expected: fails because chat/guidance keys are present.

**GREEN**

At the top of each dormant page file, after imports:

```tsx
import { isMvpFeatureEnabled } from "@/lib/mvp";
import { notFound } from "next/navigation";

export default function Page() {
  if (!isMvpFeatureEnabled("chat")) notFound(); // use "guidance" in guidance/page.tsx
  // existing body unchanged below
```

At the top of each dormant API route handler:

```ts
import { gateApiFeature } from "@/lib/mvp-route";

export async function POST(req: NextRequest) {
  const gated = gateApiFeature(req.nextUrl.pathname);
  if (gated) return gated;
  // existing body unchanged below
```

For `/api/explain` and `/api/capabilities`, gate with the shared guard using an optional request parameter so the handler can also be called directly in tests:

```ts
export async function GET(req?: NextRequest) {
  const gated = gateApiFeature(req?.nextUrl?.pathname ?? "/api/capabilities");
  if (gated) return gated;
  // existing body unchanged below
```

Rewrite `/api/capabilities` response construction to:

```ts
return NextResponse.json({
  search: { available: true, mode: "fts" },
  translation: {
    available: Boolean(config.translateModelPath && fs.existsSync(config.translateModelPath)),
    mode: "node-llama-cpp",
  },
  semantic: { available: Boolean(config.embedModelPath && fs.existsSync(config.embedModelPath)) },
});
```

In `nextjs/src/components/nav-bar.tsx`, remove `Chat` and `Guidance` links from the MVP navigation array; keep the components on disk. Replace with:

```tsx
import { isMvpFeatureEnabled } from "@/lib/mvp";

const navItems = [
  { href: "/", label: "Home" },
  { href: "/search", label: "Search" },
  { href: "/laws", label: "Laws" },
  ...(isMvpFeatureEnabled("chat") ? [{ href: "/chat", label: "Chat" }] : []),
  ...(isMvpFeatureEnabled("guidance") ? [{ href: "/guidance", label: "Guidance" }] : []),
];
```

**Verification**

```bash
npx tsc --noEmit
npm test -- --run src/app/api/capabilities/route.test.ts
grep -R "ollama" nextjs/src/app/api/capabilities nextjs/src/app/api/translate nextjs/src/lib/translation-cache.ts
```

Expected: typecheck exit 0; capabilities test passes; the grep returns no matches in the MVP translation/capabilities path.

**Commit:** `git add nextjs/src/app/chat/page.tsx nextjs/src/app/guidance/page.tsx nextjs/src/app/api/chat/route.ts nextjs/src/app/api/guidance/route.ts nextjs/src/app/api/explain/route.ts nextjs/src/app/api/capabilities/route.ts nextjs/src/components/nav-bar.tsx nextjs/src/app/api/capabilities/route.test.ts` then `git commit -m "feat: hide chat and guidance behind dormant MVP gates"`.

---

## Task 8 — Align settings, types, i18n, and system status copy with the MVP

**Files**
- Modify `nextjs/src/lib/types.ts`
- Modify `nextjs/src/app/settings/page.tsx`
- Modify `nextjs/src/components/system-status.tsx`
- Modify `nextjs/src/lib/i18n/{de,en,tr,ar,fr,es,pl,uk,ru,index}.ts`

**RED**

Create `nextjs/src/lib/mvp-copy.test.ts`:

```ts
import { readFileSync } from "fs";
import { describe, expect, it } from "vitest";

const settings = readFileSync("src/app/settings/page.tsx", "utf-8");
const types = readFileSync("src/lib/types.ts", "utf-8");
const locales = ["de", "en", "tr", "ar", "fr", "es", "pl", "uk", "ru"];

describe("MVP copy contract", () => {
  it("removes Ollama setup instructions from settings", () => {
    expect(settings).not.toContain("ollama serve");
    expect(settings).not.toContain("ollama pull");
    expect(settings).not.toContain("qwen2.5:1.5b-translate");
    expect(settings).not.toContain("german-legal:latest");
  });

  it("removes Ollama defaults from shared types", () => {
    expect(types).not.toContain("http://localhost:11434");
  });

  it("removes Ollama copy from every locale", () => {
    for (const locale of locales) {
      const source = readFileSync(`src/lib/i18n/${locale}.ts`, "utf-8");
      expect(source, locale).not.toContain("Ollama");
    }
  });

  it("uses the exact semantic-disabled note in the locale index", () => {
    const source = readFileSync("src/lib/i18n/index.ts", "utf-8");
    expect(source).toContain("install nomic-embed GGUF to enable");
  });
});
```

Run `npm test -- --run src/lib/mvp-copy.test.ts`. Expected: fails on the existing stale copy.

**GREEN**

- `types.ts`: change `MODE_LABELS.local` to describe local GGUF models, and `MODE_LABELS.basic` to say translation requires a placed model. Remove `ChatSettings.ollamaUrl` and `ollamaParams`; add `translateModelPath?: string | null`. Remove the `http://localhost:11434` default.
- `settings/page.tsx`: delete the AI Mode selector, Ollama URL field, AI Parameters panel, and all `ollama serve` / `ollama pull` guidance. Replace with a Local Models card showing `EXPECTED_MODELS` filename, byte size, and SHA-256, plus `Place the file manually, then select it below.` Use `/api/models/select` only.
- `system-status.tsx`: report `Search: FTS`, `Semantic: on/off`, `Translation: Hy-MT3 ready / place model`, and never Ollama.
- Each of the nine locale files: remove Ollama/chat/download copy; keep translated labels for Search, Laws, Translate, Semantic search (vector), and the note `install nomic-embed GGUF to enable` (localised text may accompany it, but the exact English token must be present in `index.ts`).

**Verification**

```bash
npx tsc --noEmit
npm test -- --run src/lib/mvp-copy.test.ts
npm run lint
```

Expected: typecheck exit 0; copy test passes; lint exit 0.

**Commit:** `git add nextjs/src/lib/types.ts nextjs/src/app/settings/page.tsx nextjs/src/components/system-status.tsx nextjs/src/lib/mvp-copy.test.ts nextjs/src/lib/i18n/de.ts nextjs/src/lib/i18n/en.ts nextjs/src/lib/i18n/tr.ts nextjs/src/lib/i18n/ar.ts nextjs/src/lib/i18n/fr.ts nextjs/src/lib/i18n/es.ts nextjs/src/lib/i18n/pl.ts nextjs/src/lib/i18n/uk.ts nextjs/src/lib/i18n/ru.ts nextjs/src/lib/i18n/index.ts` then `git commit -m "chore: align settings, types, and locales with the MVP"`.

---

## Task 9 — Replace stale E2E flows with the required end-to-end coverage

**Files**
- Rewrite `nextjs/e2e/api.spec.ts`
- Rewrite `nextjs/e2e/models.spec.ts`
- Rewrite `nextjs/e2e/onboarding.spec.ts`
- Rewrite `nextjs/e2e/smoke.spec.ts`
- Rewrite `nextjs/e2e/screenshots.spec.ts`
- Modify `nextjs/playwright.config.ts` only if a test-specific env is required

**RED**

Write the specs below, then run `npx playwright test --list`. Expected: specs are discovered and the old gemma/chat/guidance specs no longer appear.

`nextjs/e2e/api.spec.ts` (complete file):

```ts
import { expect, test } from "@playwright/test";

test("search works by name, number, id, and full-text phrase", async ({ request }) => {
  const queries = ["Grundgesetz", "Art. 1", "GG::Art1", "Recht auf Leben"];
  for (const q of queries) {
    const response = await request.get(`/api/search?q=${encodeURIComponent(q)}`);
    expect(response.ok()).toBeTruthy();
    const json = await response.json();
    expect(Array.isArray(json.norms)).toBeTruthy();
    expect(json.total).toBeGreaterThanOrEqual(0);
  }
});

test("semantic toggle reports honestly when the GGUF is missing", async ({ request }) => {
  const response = await request.get("/api/search?q=Grundgesetz&semantic=true");
  const json = await response.json();
  expect(json.semantic).toBeDefined();
  if (!json.semantic.active) {
    expect(json.semantic.note).toBe("install nomic-embed GGUF to enable");
  }
});

test("dormant APIs are not reachable", async ({ request }) => {
  for (const path of ["/api/chat", "/api/guidance"]) {
    const response = await request.post(path, { data: { message: "hello" } });
    expect(response.status()).toBe(404);
  }
});
```

`nextjs/e2e/models.spec.ts` (complete file):

```ts
import { expect, test } from "@playwright/test";

test("model onboarding lists exact guided-placement metadata", async ({ page }) => {
  await page.goto("/settings");
  await expect(page.getByText("Hy-MT3-1.8B-Q4_K_M.gguf").first()).toBeVisible();
  await expect(page.getByText("1348432160").first()).toBeVisible();
  await expect(page.getByText("bae6e591103654ff43ef0de7d1492f6e6df1f955505f6bb2cc52e86fc399a942").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /download/i })).toHaveCount(0);
});

test("capabilities expose search and translation only", async ({ request }) => {
  const response = await request.get("/api/capabilities");
  expect(response.ok()).toBeTruthy();
  const json = await response.json();
  const payload = json.data ?? json;
  expect(payload.chat).toBeUndefined();
  expect(payload.guidance).toBeUndefined();
});
```

`nextjs/e2e/onboarding.spec.ts` (complete file):

```ts
import { expect, test } from "@playwright/test";

test("missing-model onboarding never attempts a download", async ({ page }) => {
  const downloadCalls: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/models/download")) {
      downloadCalls.push(request.url());
    }
  });

  await page.goto("/settings");
  await expect(page.getByText(/place the file manually/i)).toBeVisible();
  await expect(page.getByText("Hy-MT3-1.8B-Q4_K_M.gguf").first()).toBeVisible();
  expect(downloadCalls).toEqual([]);
});
```

`nextjs/e2e/smoke.spec.ts` (complete file):

```ts
import { expect, test } from "@playwright/test";

test("MVP enums: search works, chat and guidance do not", async ({ page }) => {
  await page.goto("/search?q=Grundgesetz");
  await expect(page.getByRole("heading", { name: /search/i }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: /chat/i })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /guidance/i })).toHaveCount(0);

  for (const path of ["/chat", "/guidance"]) {
    const response = await page.goto(path);
    expect(response?.status()).toBe(404);
  }
});
```

`nextjs/e2e/screenshots.spec.ts` (complete file):

```ts
import { expect, test } from "@playwright/test";

test("captures the MVP search and law-detail surfaces", async ({ page }) => {
  await page.goto("/search?q=Grundgesetz");
  await page.screenshot({ path: "test-results/mvp-search.png", fullPage: true });
  await expect(page.getByText(/Grundgesetz/i).first()).toBeVisible();
});
```

**GREEN**

Run the real suite. A stand-in GGUF can be supplied by the caller for translation only:

```bash
KLARECHT_TEST_MODEL_DIR="<caller-supplied dir>" KLARECHT_TEST_TRANSLATE_MODEL="<stand-in gguf>" npx playwright test
```

Expected: all discovered MVP specs pass with `0` failed (`19` tests with the committed specs, `20` with the optional stand-in spec). The earlier `42+` estimate counted the pre-MVP suite and was stale. If no stand-in is provided, the translation-specific assertion is skipped and the run must still be `0` failed with an explicit skip note in the report. Do not claim a live translation pass without a real or stand-in GGUF.

Add a translation-in-norm-detail spec only when a stand-in is supplied:

```ts
test("translates the viewed paragraph on demand in a stand-in run", async ({ page }) => {
  test.skip(!process.env.KLARECHT_TEST_TRANSLATE_MODEL, "requires caller-supplied stand-in GGUF");
  await page.goto("/laws/GG");
  await page.getByRole("button", { name: /translate paragraph/i }).first().click();
  await expect(page.getByTestId("norm-translation")).toContainText(/translation/i);
});
```

**Verification**

```bash
npx playwright test --list
npx playwright test
```

Expected: discovery clean; full E2E exit 0 with skips only for model-dependent cases.

**Commit:** `git add nextjs/e2e/api.spec.ts nextjs/e2e/models.spec.ts nextjs/e2e/onboarding.spec.ts nextjs/e2e/smoke.spec.ts nextjs/e2e/screenshots.spec.ts` then `git commit -m "test: replace stale E2E flows with MVP coverage"`.

---

## Task 10 — Benchmark: p50/p95 and legal-term spot checks

**Files**
- Rewrite `scripts/benchmark_models.py`
- Create `scripts/benchmark_models.test.py`
- Create `docs/mvp-benchmark.md` (report template with honest deferral fields)

**RED**

`scripts/benchmark_models.test.py` (complete file):

```python
import statistics
import unittest

from benchmark_models import percentile, spot_check_terms


class BenchmarkContractTests(unittest.TestCase):
    def test_percentile_is_nearest_rank(self):
        values = [10, 20, 30, 40, 50]
        self.assertEqual(percentile(values, 50), 30)
        self.assertEqual(percentile(values, 95), 50)

    def test_spot_check_terms_are_literal(self):
        pairs = [("§ 823 BGB", "Section 823 BGB")]
        report = spot_check_terms(pairs)
        self.assertEqual(report["checked"], 1)
        self.assertIn("§", report["terms"][0]["source"])
```

Run `cd scripts && python -m unittest benchmark_models.test -v`. Expected: fails because `benchmark_models.py` lacks `percentile` and `spot_check_terms`.

**GREEN**

Rewrite `scripts/benchmark_models.py` to a complete script with:

- `percentile(values, pct)` using nearest-rank selection.
- `spot_check_terms(pairs)` returning `{"checked": n, "terms": [...]}` and never asserting accuracy automatically.
- Fixed sample of 20–30 norms read from the SQLite DB at `data/german-law.db`, selected by a deterministic `ORDER BY id LIMIT 30` over `norms` with non-empty content.
- For each sample: call `/api/translate` twice — once with `useCache: false` (uncached) and once with `useCache: true` (cached) — recording wall-clock milliseconds.
- Compute and print `uncached_p50_ms`, `uncached_p95_ms`, `cached_p50_ms`, `cached_p95_ms`.
- Print the spot-check table for legal terms (`§`, `Absatz`, `BGB`, `GG`, `Art.`).
- Accept `KLARECHT_BENCH_MODEL` and `KLARECHT_BENCH_BASE_URL` env vars; never embed a machine path or credential.
- Exit with a clear message if the model is missing: `benchmark skipped: translation model not available`.

The report template `docs/mvp-benchmark.md`:

```markdown
# MVP translation benchmark

Run date: <fill at execution>
Model: Hy-MT3-1.8B-Q4_K_M.gguf
Sample: 30 norms from data/german-law.db, deterministic ORDER BY id

| Metric | p50 (ms) | p95 (ms) |
| --- | ---: | ---: |
| Uncached translation | <fill> | <fill> |
| Cached translation | <fill> | <fill> |

Legal-term spot checks: <fill from script output>

Status: <measured / skipped with reason>
```

**Verification**

```bash
cd scripts && python -m unittest benchmark_models.test -v
cd ../nextjs && npx tsc --noEmit
```

Expected: 2 tests pass; typecheck exit 0. A benchmark sample run is **not** claimed unless a real or stand-in GGUF is supplied.

**Commit:** `git add scripts/benchmark_models.py scripts/benchmark_models.test.py docs/mvp-benchmark.md` then `git commit -m "bench: add translation p50/p95 and legal-term spot checks"`.

---

## Task 11 — Final verification and review gate

No product edits unless a gate fails.

**Commands, in order, from `nextjs/`:**

```bash
npx tsc --noEmit
npm run lint
npm test
npx playwright test
```

Then from the repo root:

```bash
python scripts/benchmark_models.py
git diff --check
git status --short
```

Then run `/review`.

**Expected evidence**

- `npx tsc --noEmit`: exit 0.
- `npm run lint`: exit 0.
- `npm test`: explicit `Failed: 0` and a count greater than the 239-test baseline.
- `npx playwright test`: exit 0; model-dependent cases either pass with a caller-supplied stand-in GGUF or are explicitly skipped.
- Benchmark: either measured p50/p95 written into `docs/mvp-benchmark.md`, or `benchmark skipped: translation model not available` recorded honestly in that file.
- `git diff --check`: silent.
- `git status --short`: clean (except any intentional untracked test artifacts already ignored).
- `/review`: no blocking findings; any advisory finding is recorded in the handoff.

**Final handoff must state**

- Which gates actually ran and their exit codes/counts.
- That chat and guidance are dormant, not deleted.
- That no live translation accuracy claim is made without a real Hy-MT3 GGUF; stand-in runs prove wiring only.
- That nothing was pushed, tagged, released, deployed, or visibility-changed.

**Commit:** none. If review findings require edits, make them as a new explicit-path RED→GREEN pair before claiming completion.

---

## Plan validation checklist (execute before requesting implementation approval)

1. Every path named in a `git add` command exists in the working tree after the preceding task.
2. Every `npm test -- --run <path>` points to a file created or modified by that task.
3. No task calls `git add -A`, `git stash`, `git clean`, `git merge`, `git push`, or a subagent.
4. The only flags module is `nextjs/src/lib/mvp.ts`; `grep -R "chat.*true\|guidance.*true" nextjs/src/lib/mvp.ts` returns nothing.
5. `grep -R "ollama" nextjs/src/app/api/translate nextjs/src/lib/translation-cache.ts` returns nothing.
6. `grep -R "NormTranslation" nextjs/src/components --include=*.tsx` shows no snippet/search component.
7. `checksums.json` contains exactly the two MVP models with the verified sizes and hashes.
8. Header names `executing-plans` only, and execution stays inline in this session.
