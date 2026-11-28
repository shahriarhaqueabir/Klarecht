import { test, expect } from "@playwright/test";

test.describe("Model Management", () => {
  test("model select saves path", async ({ request }) => {
    const res = await request.post("/api/models/select", {
      data: { chatModelPath: "E:\\Projects\\ai\\models\\gemma-4-E2B_q4_0-it.gguf" },
    });
    expect(res.ok()).toBeTruthy();
    const data = await res.json();
    expect(data.status).toBe("saved");
  });

  test("capabilities reflect model selection", async ({ request }) => {
    const res = await request.get("/api/capabilities");
    expect(res.ok()).toBeTruthy();
    const data = await res.json();
    expect(data.chat.available).toBe(true);
    expect(data.models.chat).toContain("gemma");
  });

  test("model catalog has entries", async ({ request }) => {
    const res = await request.get("/api/models/available");
    expect(res.ok()).toBeTruthy();
    const data = await res.json();
    expect(data.catalog.length).toBeGreaterThan(0);
    expect(data.catalog[0]).toHaveProperty("id");
    expect(data.catalog[0]).toHaveProperty("name");
    expect(data.catalog[0]).toHaveProperty("sizeGB");
  });
});