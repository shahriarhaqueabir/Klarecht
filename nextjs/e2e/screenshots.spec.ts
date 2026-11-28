import { test } from "@playwright/test";
import path from "path";

const SCREENSHOT_DIR = "e2e-results/screenshots";

test.describe("Screenshots", () => {
  test("homepage", async ({ page }) => {
    await page.goto("/");
    await page.waitForTimeout(2000);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "01-homepage.png"), fullPage: true });
  });

  test("search page", async ({ page }) => {
    await page.goto("/search");
    await page.waitForTimeout(1000);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "02-search.png"), fullPage: true });
  });

  test("search with results", async ({ page }) => {
    await page.goto("/search?q=Miete");
    await page.waitForTimeout(2000);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "03-search-results.png"), fullPage: true });
  });

  test("chat page", async ({ page }) => {
    await page.goto("/chat");
    await page.waitForTimeout(1000);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "04-chat.png"), fullPage: true });
  });

  test("guidance page", async ({ page }) => {
    await page.goto("/guidance");
    await page.waitForTimeout(1000);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "05-guidance.png"), fullPage: true });
  });

  test("laws page", async ({ page }) => {
    await page.goto("/laws");
    await page.waitForTimeout(1000);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "06-laws.png"), fullPage: true });
  });

  test("settings page", async ({ page }) => {
    await page.goto("/settings");
    await page.waitForTimeout(1000);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "07-settings.png"), fullPage: true });
  });
});