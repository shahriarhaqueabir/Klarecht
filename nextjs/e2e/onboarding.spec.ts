import { expect, test } from "@playwright/test";

test("missing-model onboarding never attempts a download", async ({ page }) => {
  const downloadCalls: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/models/download")) {
      downloadCalls.push(request.url());
    }
  });

  await page.goto("/settings");
  await expect(page.getByText(/place the file manually/i)).toBeVisible();
  await expect(page.getByText("Hy-MT3-1.8B-Q4_K_M.gguf").first()).toBeVisible();
  expect(downloadCalls).toEqual([]);
});
