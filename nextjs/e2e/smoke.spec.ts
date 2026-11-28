import { test, expect } from "@playwright/test";

test.describe("Smoke Tests", () => {
  test("homepage loads", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/Klarecht|German Law/i);
    // Check for main content
    await expect(page.locator("body")).not.toBeEmpty();
  });

  test("search page loads", async ({ page }) => {
    await page.goto("/search");
    await expect(page.locator("body")).not.toBeEmpty();
  });

  test("chat page loads", async ({ page }) => {
    await page.goto("/chat");
    await expect(page.locator("body")).not.toBeEmpty();
  });

  test("guidance page loads", async ({ page }) => {
    await page.goto("/guidance");
    await expect(page.locator("body")).not.toBeEmpty();
  });

  test("laws page loads", async ({ page }) => {
    await page.goto("/laws");
    await expect(page.locator("body")).not.toBeEmpty();
  });

  test("API capabilities endpoint", async ({ request }) => {
    const res = await request.get("/api/capabilities");
    expect(res.ok()).toBeTruthy();
    const data = await res.json();
    expect(data).toHaveProperty("database");
    expect(data).toHaveProperty("search");
    expect(data).toHaveProperty("overall");
  });

  test("API search endpoint", async ({ request }) => {
    const res = await request.get("/api/search?q=Miete");
    expect(res.ok()).toBeTruthy();
    const data = await res.json();
    expect(data).toHaveProperty("norms");
    expect(data).toHaveProperty("laws");
  });

  test("API models available endpoint", async ({ request }) => {
    const res = await request.get("/api/models/available");
    expect(res.ok()).toBeTruthy();
    const data = await res.json();
    expect(data).toHaveProperty("detected");
    expect(data).toHaveProperty("catalog");
  });
});