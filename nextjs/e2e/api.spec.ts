import { test, expect } from "@playwright/test";

test.describe("API Endpoints", () => {
  test("translate single text", async ({ request }) => {
    const res = await request.post("/api/translate", {
      data: { text: "Der Vermieter kann die Miete erhöhen.", targetLang: "en" },
    });
    expect(res.ok()).toBeTruthy();
    const data = await res.json();
    expect(data).toHaveProperty("translation");
    expect(data).toHaveProperty("source");
  });

  test("translate batch", async ({ request }) => {
    const res = await request.post("/api/translate/batch", {
      data: {
        texts: ["Der Vermieter kann die Miete erhöhen.", "Der Arbeitnehmer hat Urlaub."],
        targetLang: "en",
      },
    });
    expect(res.ok()).toBeTruthy();
    const data = await res.json();
    expect(data.translations).toHaveLength(2);
    expect(data.cached).toHaveLength(2);
  });

  test("translate same language passthrough", async ({ request }) => {
    const res = await request.post("/api/translate", {
      data: { text: "Hello world", targetLang: "en", sourceLang: "en" },
    });
    expect(res.ok()).toBeTruthy();
    const data = await res.json();
    expect(data.translation).toBe("Hello world");
    expect(data.source).toBe("passthrough");
  });

  test("embed endpoint", async ({ request }) => {
    const res = await request.post("/api/embed", {
      data: { text: "German legal text about tenant rights" },
    });
    // May fail if no embedding model, but should return structured response
    const data = await res.json();
    expect(data).toHaveProperty("available");
  });

  test("diagnostics endpoint", async ({ request }) => {
    const res = await request.get("/api/diagnostics");
    expect(res.ok()).toBeTruthy();
    const data = await res.json();
    expect(data).toHaveProperty("checks");
    expect(data).toHaveProperty("overall");
  });

  test("models available endpoint", async ({ request }) => {
    const res = await request.get("/api/models/available");
    expect(res.ok()).toBeTruthy();
    const data = await res.json();
    expect(data.detected).toBeInstanceOf(Array);
    expect(data.catalog).toBeInstanceOf(Array);
    expect(data).toHaveProperty("hasChatModel");
  });

  test("model select endpoint", async ({ request }) => {
    const res = await request.post("/api/models/select", {
      data: { chatModelPath: "E:\\Projects\\ai\\models\\gemma-4-E2B_q4_0-it.gguf" },
    });
    expect(res.ok()).toBeTruthy();
    const data = await res.json();
    expect(data.status).toBe("saved");
  });
});