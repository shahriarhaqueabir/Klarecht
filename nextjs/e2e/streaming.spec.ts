import { test, expect } from "@playwright/test";

test.describe("Translation and search endpoints", () => {
  test("translate endpoint returns a structured response", async ({ request }) => {
    const res = await request.post("/api/translate", {
      data: { text: "Der Vermieter kann die Miete erhöhen.", targetLang: "en" },
    });
    expect(res.ok()).toBeTruthy();
    const data = await res.json();
    expect(data).toHaveProperty("translation");
    expect(data.translation.length).toBeGreaterThan(0);
    expect(data).toHaveProperty("source");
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
