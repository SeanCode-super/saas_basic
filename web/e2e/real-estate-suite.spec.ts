import { expect, test, type Page } from "@playwright/test";

const BASE_URL = (process.env.E2E_BASE_URL || "http://127.0.0.1:9528").replace(/\/$/, "");
const E2E_USER = process.env.E2E_USERNAME || "admin";
const E2E_PASS = process.env.E2E_PASSWORD || "Admin@123456";

function attachErrorCollectors(page: Page) {
  const pageErrors: string[] = [];
  const serverErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));
  page.on("response", (res) => {
    if (res.status() >= 500) {
      serverErrors.push(`${res.status()} ${res.url()}`);
    }
  });
  return {
    pageErrors,
    serverErrors,
    assertClean() {
      expect(pageErrors, `Uncaught JS pageerrors: ${pageErrors.join(" | ")}`).toEqual([]);
      expect(serverErrors, `HTTP 5xx responses: ${serverErrors.join(" | ")}`).toEqual([]);
    }
  };
}

async function assertNoHorizontalOverflow(page: Page, contextLabel: string) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth
  }));
  expect(
    metrics.scrollWidth,
    `Horizontal overflow detected on ${contextLabel}: scrollWidth=${metrics.scrollWidth} > clientWidth=${metrics.clientWidth}`
  ).toBeLessThanOrEqual(metrics.clientWidth + 2);
}

async function loginThroughUi(page: Page) {
  await page.goto(`${BASE_URL}/login`, { waitUntil: "domcontentloaded" });
  const submitBtn = page.locator("button.cyber-submit-btn");
  await expect(submitBtn).toBeVisible({ timeout: 15_000 });

  await page.locator('input[autocomplete="username"]').fill(E2E_USER);
  await page.locator('input[autocomplete="current-password"]').fill(E2E_PASS);

  const shieldHint = page.locator(".smart-shield-card, .shield-status-text");
  if ((await shieldHint.count()) > 0) {
    await expect(page.locator(".shield-verified, .smart-shield-card.is-verified").first())
      .toBeVisible({ timeout: 15_000 })
      .catch(() => {
        // Fallback: submit click handles pending verification
      });
  }

  await submitBtn.click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 25_000 });
}

test.describe("Real Estate Flagship E2E & Multi-Viewport Craftsmanship Suite", () => {
  test("1. C-end public floor plan renders cleanly with 0 overflow on Desktop (1440px) & Mobile (390px)", async ({
    page
  }) => {
    const errors = attachErrorCollectors(page);

    for (const vp of [
      { name: "desktop-1440", width: 1440, height: 900 },
      { name: "mobile-390", width: 390, height: 844 }
    ]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto(`${BASE_URL}/public/re-floor-plan/2`, { waitUntil: "networkidle" });

      await expect(page.locator(".pfp-hero h1")).toBeVisible({ timeout: 15_000 });
      await expect(page.locator(".pfp-stock")).toContainText(/当前在售 [1-9]\d* 套/, { timeout: 10_000 });
      await expect(page.locator(".pfp-img")).toBeVisible();
      await expect(page.locator(".pfp-specs strong").first()).toBeVisible();
      await expect(page.getByRole("button", { name: /预约看房并获取精准一房一价/ })).toBeVisible();

      await assertNoHorizontalOverflow(page, `/public/re-floor-plan/2 (${vp.name})`);
    }

    errors.assertClean();
  });

  test("2. Management AI Chief of Staff (SSE Briefing, Loss Attribution, Risk Radar) & Data Screen", async ({
    page
  }) => {
    test.setTimeout(90_000);
    const errors = attachErrorCollectors(page);
    await loginThroughUi(page);

    await page.goto(`${BASE_URL}/dashboard`, { waitUntil: "domcontentloaded" });
    const mgmtPanel = page.locator(".mgmt-ai-panel");
    await expect(mgmtPanel).toBeVisible({ timeout: 15_000 });

    // Trigger SSE streaming management briefing
    await mgmtPanel.getByRole("button", { name: /流式生成简报/ }).click();
    const briefingPre = mgmtPanel.locator("pre.ma-briefing-pre");
    await expect(briefingPre).toBeVisible({ timeout: 35_000 });
    await expect(briefingPre).not.toHaveText("", { timeout: 35_000 });

    // Switch to Loss Attribution tab
    await mgmtPanel.getByText("丢单与卡点归因").click();
    await expect(mgmtPanel.locator(".ma-kpi-strip")).toBeVisible({ timeout: 20_000 });
    await expect(mgmtPanel.locator(".ma-diag-box")).toBeVisible();

    // Switch to Risk Radar tab
    await mgmtPanel.getByText(/风控雷达/).click();
    await expect(mgmtPanel.locator(".ma-risk-list, .ma-empty-hint").first()).toBeVisible({ timeout: 15_000 });

    // Full-screen executive data screen with spring KPI numbers & live micro-motion badge
    await page.goto(`${BASE_URL}/real-estate-screen`, { waitUntil: "domcontentloaded" });
    await expect(page.locator(".re-kpi-grid .re-kpi-card").first()).toBeVisible({ timeout: 20_000 });
    await expect(page.locator(".re-clock-pill")).toContainText("LIVE");
    await assertNoHorizontalOverflow(page, "/real-estate-screen (1440px)");

    errors.assertClean();
  });

  test("3. Advisor AI Copilot: Natural-Language Tool-Calling Agent & SSE Reply Copilot with RAG Citations", async ({
    page
  }) => {
    test.setTimeout(90_000);
    const errors = attachErrorCollectors(page);
    await loginThroughUi(page);

    await page.goto(`${BASE_URL}/apps/real_estate/work/today`, { waitUntil: "domcontentloaded" });
    const dailyCard = page.locator(".ai-daily-card");
    await expect(dailyCard).toBeVisible({ timeout: 20_000 });

    // Open Advisor AI Copilot Drawer on Agent tab
    await dailyCard.getByRole("button", { name: /一句话 AI 代办/ }).click();
    const drawer = page.locator('.el-drawer.open[aria-label*="顾问 AI 实战副驾驶"]');
    await expect(drawer).toBeVisible({ timeout: 10_000 });
    await expect(drawer.locator(".kb-bar")).toContainText(/已挂载企业 RAG 知识库/, { timeout: 15_000 });

    // Plan multi-step Tool-Calling actions from sample 1
    await drawer.getByRole("button", { name: "场景示例1" }).click();
    await drawer.getByRole("button", { name: /解析并生成执行方案/ }).click();
    await expect(drawer.locator(".agent-action-list")).toBeVisible({ timeout: 30_000 });
    await expect(drawer.getByRole("button", { name: /一键确认执行/ })).toBeVisible();

    // Switch to SSE Reply Copilot and verify Enterprise RAG policy citations
    await drawer.getByText("秒回外挂", { exact: true }).click();
    await drawer.getByRole("button", { name: "示例2" }).click();
    await drawer.getByRole("button", { name: /流式生成 3 版回复/ }).click();
    await expect(drawer.locator(".rag-cite-list")).toBeVisible({ timeout: 35_000 });
    await expect(drawer.locator(".reply-stack .tk-card").first()).toBeVisible({ timeout: 35_000 });

    errors.assertClean();
  });

  test("4. Konva Floor Plan Interactive Annotator & gifenc 3-Frame Dynamic Selling-Point GIF Card", async ({
    page
  }) => {
    test.setTimeout(90_000);
    const errors = attachErrorCollectors(page);
    await loginThroughUi(page);

    // Open project #2 (颐海澐颂) directly and switch to floor plans tab
    await page.goto(`${BASE_URL}/apps/real_estate/projects/list/2`, { waitUntil: "domcontentloaded" });
    const floorPlansTab = page.getByRole("tab", { name: /户型图库与讲盘/ });
    await expect(floorPlansTab).toBeVisible({ timeout: 20_000 });
    await floorPlansTab.click();

    const firstCard = page.locator(".fp-card").first();
    await expect(firstCard).toBeVisible({ timeout: 15_000 });

    // 4A. Open Konva Interactive Annotator
    await firstCard.getByRole("button", { name: /画笔标注/ }).click();
    const annotatorCanvas = page.locator(".fp-annotator canvas").first();
    await expect(annotatorCanvas).toBeVisible({ timeout: 15_000 });
    const box = await annotatorCanvas.boundingBox();
    expect(box?.width || 0, "Konva canvas width should be > 200px").toBeGreaterThan(200);
    expect(box?.height || 0, "Konva canvas height should be > 150px").toBeGreaterThan(150);

    // Add a draggable selling-point sticker onto Konva canvas
    await page.locator(".fp-annotator .fpa-chip").first().click();
    await expect(page.locator(".el-dialog")).toBeVisible();

    // Close annotator lightbox
    await page.keyboard.press("Escape");
    await expect(page.locator(".fp-annotator")).toBeHidden({ timeout: 10_000 });

    // 4B. Open Poster Dialog & synthesize 3-frame Dynamic Selling-Point GIF in browser via gifenc
    await firstCard.getByRole("button", { name: /海报 \/ 动态GIF/ }).click();
    const pngImg = page.locator('img[alt="客户专属海报预览"]');
    await expect(pngImg).toBeVisible({ timeout: 15_000 });
    await expect(pngImg).toHaveAttribute("src", /^data:image\/png/);

    // Switch to 3-frame animated GIF mode
    await page.getByText("动态卖点 GIF（3帧）").click();
    const gifImg = page.locator('img[alt="动态卖点 GIF 卡片预览"]');
    await expect(gifImg).toBeVisible({ timeout: 25_000 });
    await expect(gifImg).toHaveAttribute("src", /^blob:/);
    await expect(page.locator(".gif-size-tag")).toContainText("KB");

    errors.assertClean();
  });
});
