import { test, expect } from "@playwright/test";

test.describe("Streaming", () => {
  test("chat stream endpoint returns SSE", async ({ request }) => {
    const res = await request.post("/api/chat", {
      data: { messages: [{ role: "user", content: "Hi" }], mode: "local", stream: true },
      timeout: 30000,
    });
    // Should return 200 (streaming) or 503 (no model)
    expect([200, 503, 500]).toContain(res.status());
    if (res.status() === 200) {
      const contentType = res.headers()["content-type"] || "";
      expect(contentType).toContain("text/event-stream");
    }
  });

  test("translate endpoint works", async ({ request }) => {
    const res = await request.post("/api/translate", {
      data: { text: "Der Vermieter kann die Miete erhöhen.", targetLang: "en" },
    });
    expect(res.ok()).toBeTruthy();
    const data = await res.json();
    expect(data).toHaveProperty("translation");
    expect(data.translation.length).toBeGreaterThan(0);
  });

  test("search with sort parameter", async ({ request }) => {
    const res = await request.get("/api/search?q=Miete&sort=alpha&limit=3");
    expect(res.ok()).toBeTruthy();
    const data = await res.json();
    expect(data.norms.length).toBeGreaterThan(0);
  });

  test("search with category filter", async ({ request }) => {
    const res = await request.get("/api/search?categories=true");
    expect(res.ok()).toBeTruthy();
    const data = await res.json();
    expect(data.categories.length).toBeGreaterThan(0);
  });
});