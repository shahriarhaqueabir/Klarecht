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

  it("never returns the legacy remote provider as a source", async () => {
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
