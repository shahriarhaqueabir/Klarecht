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
