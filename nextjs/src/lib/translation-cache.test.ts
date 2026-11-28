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
