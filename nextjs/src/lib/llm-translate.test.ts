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
