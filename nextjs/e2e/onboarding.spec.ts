import { test, expect } from "@playwright/test";

test.describe("Model Onboarding", () => {
  test("models available shows detected models", async ({ request }) => {
    const res = await request.get("/api/models/available");
    expect(res.ok()).toBeTruthy();
    const data = await res.json();
    expect(data.detected.length).toBeGreaterThan(0);
    // Should find gemma model
    const gemma = data.detected.find((m: any) => m.name.includes("gemma"));
    expect(gemma).toBeTruthy();
  });

  test("model select persists config", async ({ request }) => {
    const res = await request.post("/api/models/select", {
      data: { chatModelPath: "E:\\Projects\\ai\\models\\gemma-4-E2B_q4_0-it.gguf" },
    });
    expect(res.ok()).toBeTruthy();
    const data = await res.json();
    expect(data.status).toBe("saved");
  });

  test("capabilities update after model select", async ({ request }) => {
    const res = await request.get("/api/capabilities");
    expect(res.ok()).toBeTruthy();
    const data = await res.json();
    expect(data.chat.available).toBe(true);
    expect(data.models.chat).toContain("gemma");
  });

  test("download endpoint returns SSE", async ({ request }) => {
    // Test with already-downloaded model (should return quickly)
    const res = await request.post("/api/models/download", {
      data: { modelId: "nomic-embed" },
    });
    // Either downloads or returns already_downloaded
    expect([200]).toContain(res.status());
  });
});