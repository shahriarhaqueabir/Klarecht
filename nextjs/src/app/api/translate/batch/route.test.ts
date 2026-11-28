import { describe, expect, it, vi } from "vitest";

const { translateWithLocalModel, translate } = vi.hoisted(() => ({
  translateWithLocalModel: vi.fn(),
  translate: vi.fn(),
}));

vi.mock("@/lib/llm", () => ({ translateWithLocalModel }));
vi.mock("@/lib/ai-provider", () => ({ translate }));

import { POST } from "./route";

function request(body: unknown) {
  return new Request("http://localhost/api/translate/batch", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }) as never;
}

describe("POST /api/translate/batch", () => {
  it("passes through same-language requests", async () => {
    const res = await POST(request({
      texts: ["§ 1 BGB"],
      sourceLang: "de",
      targetLang: "de",
    }));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      source: "passthrough",
      translations: ["§ 1 BGB"],
    });
  });

  it("never reports the legacy remote provider as a source", async () => {
    translate.mockResolvedValueOnce("legacy provider translation");
    translateWithLocalModel.mockResolvedValueOnce("Section 823 BGB");
    const res = await POST(request({
      texts: ["§ 823 BGB batch contract § unique"],
      sourceLang: "de",
      targetLang: "en",
    }));
    const json = await res.json();
    expect(json.source).toBe("node-llama-cpp");
    expect(json.translations[0]).toBe("Section 823 BGB");
  });
});
