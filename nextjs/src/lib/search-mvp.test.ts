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
