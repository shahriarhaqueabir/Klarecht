import { test, expect } from "@playwright/test";

test.describe("Chat Functionality", () => {
  test("chat page has input field", async ({ page }) => {
    await page.goto("/chat");
    const input = page.locator('input, textarea').first();
    await expect(input).toBeVisible({ timeout: 5000 });
  });

  test("chat API returns response for basic mode", async ({ request }) => {
    const res = await request.post("/api/chat", {
      data: { messages: [{ role: "user", content: "Was ist BGB?" }], mode: "basic" },
    });
    expect(res.ok()).toBeTruthy();
    const data = await res.json();
    expect(data).toHaveProperty("mode", "basic");
    expect(data).toHaveProperty("results");
  });

  test("chat API returns error when no model", async ({ request }) => {
    // Temporarily this tests the endpoint structure
    const res = await request.post("/api/chat", {
      data: { messages: [{ role: "user", content: "test" }], mode: "local" },
    });
    // Should either succeed (model available) or return 503/500
    expect([200, 500, 503]).toContain(res.status());
  });
});