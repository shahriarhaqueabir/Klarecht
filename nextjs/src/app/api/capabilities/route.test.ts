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
