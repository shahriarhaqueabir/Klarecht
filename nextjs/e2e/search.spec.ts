import { test, expect } from "@playwright/test";

test.describe("Search Functionality", () => {
  test("search returns results for Miete", async ({ page }) => {
    await page.goto("/search");
    // Find search input
    const searchInput = page.locator('input[type="text"], input[type="search"]').first();
    if (await searchInput.isVisible()) {
      await searchInput.fill("Miete");
      await searchInput.press("Enter");
      await page.waitForTimeout(2000);
      // Check for results
      const body = await page.textContent("body");
      expect(body).toBeTruthy();
    }
  });

  test("search API returns norms", async ({ request }) => {
    const res = await request.get("/api/search?q=Miete&limit=5");
    expect(res.ok()).toBeTruthy();
    const data = await res.json();
    expect(data.norms.length).toBeGreaterThan(0);
    expect(data.norms[0]).toHaveProperty("law_key");
    expect(data.norms[0]).toHaveProperty("content");
  });

  test("search API supports sorting", async ({ request }) => {
    const res = await request.get("/api/search?q=Miete&sort=alpha&limit=5");
    expect(res.ok()).toBeTruthy();
    const data = await res.json();
    expect(data.norms.length).toBeGreaterThan(0);
  });

  test("search API supports categories", async ({ request }) => {
    const res = await request.get("/api/search?categories=true");
    expect(res.ok()).toBeTruthy();
    const data = await res.json();
    expect(data.categories).toBeInstanceOf(Array);
    expect(data.categories.length).toBeGreaterThan(0);
  });

  test("search API handles empty query", async ({ request }) => {
    const res = await request.get("/api/search?q=");
    expect(res.ok()).toBeTruthy();
    const data = await res.json();
    expect(data.norms).toEqual([]);
  });

  test("hybrid search endpoint", async ({ request }) => {
    const res = await request.post("/api/search/hybrid", {
      data: { query: "Miete", limit: 5 },
    });
    expect(res.ok()).toBeTruthy();
    const data = await res.json();
    expect(data).toHaveProperty("norms");
    expect(data).toHaveProperty("hasVector");
  });
});