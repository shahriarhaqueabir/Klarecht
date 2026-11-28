import { expect, test } from "@playwright/test";

test("captures the MVP search and law-detail surfaces", async ({ page }) => {
  await page.goto("/search?q=Grundgesetz");
  await page.screenshot({ path: "test-results/mvp-search.png", fullPage: true });
  await expect(page.getByText(/Grundgesetz/i).first()).toBeVisible();
});
