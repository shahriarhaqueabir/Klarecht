import { expect, test } from "@playwright/test";

test("dormant conversation pages return not found", async ({ page }) => {
  for (const path of ["/chat", "/guidance"]) {
    const response = await page.goto(path);
    expect(response?.status()).toBe(404);
  }
});

test("dormant conversation APIs return not found", async ({ request }) => {
  for (const path of ["/api/chat", "/api/guidance"]) {
    const response = await request.post(path, { data: { message: "hello" } });
    expect(response.status()).toBe(404);
  }
});
