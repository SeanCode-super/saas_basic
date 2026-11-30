import { expect, test } from "@playwright/test";

test.describe("Real Estate Platform E2E Guards", () => {
  test("protected real-estate workbench redirects unauthenticated user to login", async ({ page }) => {
    await page.goto("/apps/real_estate", { waitUntil: "domcontentloaded" });
    await page.waitForURL((url) => url.pathname.startsWith("/login"), { timeout: 15_000 });
    await expect(page.locator("button.cyber-submit-btn")).toBeVisible();
  });

  test("public guest family share route opens without employee login and prompts phoneLast4 check", async ({ page }) => {
    await page.goto("/public/re-share/demo-token-001", { waitUntil: "domcontentloaded" });
    await expect(page).not.toHaveURL(/\/login/);
    await expect(page.locator("body")).toContainText("天枢受邀家庭选房单");
    await expect(page.locator("body")).toContainText("最后 4 位");
  });
});
