import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/search", () => ({
  searchLaws: vi.fn(() => []),
  searchNorms: vi.fn(() => []),
  hybridSearch: vi.fn(() => []),
  extractLawKeys: vi.fn(() => []),
  getCategories: vi.fn(() => []),
  countNormsMatching: vi.fn(() => 7),
  semanticAvailability: vi.fn((available: boolean) => ({
    enabled: available,
    note: available ? null : "install nomic-embed GGUF to enable",
  })),
}));

vi.mock("@/lib/llm", () => ({
  embedWithLlm: vi.fn(async () => [1, 0, 0]),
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
