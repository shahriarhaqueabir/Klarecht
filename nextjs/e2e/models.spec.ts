import { expect, test } from "@playwright/test";

test("model onboarding lists exact guided-placement metadata", async ({ page }) => {
  await page.goto("/settings");
  await expect(page.getByText("Hy-MT3-1.8B-Q4_K_M.gguf").first()).toBeVisible();
  await expect(page.getByText("1348432160").first()).toBeVisible();
  await expect(page.getByText("bae6e591103654ff43ef0de7d1492f6e6df1f955505f6bb2cc52e86fc399a942").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /download/i })).toHaveCount(0);
});

test("capabilities expose search and translation only", async ({ request }) => {
  const response = await request.get("/api/capabilities");
  expect(response.ok()).toBeTruthy();
  const json = await response.json();
  const payload = json.data ?? json;
  expect(payload.chat).toBeUndefined();
  expect(payload.guidance).toBeUndefined();
});
