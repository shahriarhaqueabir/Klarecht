import { expect, test } from "@playwright/test";

test("MVP enums: search works, chat and guidance do not", async ({ page }) => {
  await page.goto("/search?q=Grundgesetz");
  await expect(page.getByRole("heading", { name: /search/i }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: /chat/i })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /guidance/i })).toHaveCount(0);

  for (const path of ["/chat", "/guidance"]) {
    const response = await page.goto(path);
    expect(response?.status()).toBe(404);
  }
});
