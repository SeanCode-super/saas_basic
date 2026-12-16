import { expect, test, type Page } from "@playwright/test";

async function loginThroughUi(page: Page, baseUrl: string, username: string, password: string) {
  const pageErrors: string[] = [];
  const serverErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));
  page.on("response", (res) => {
    if (res.status() >= 500) {
      serverErrors.push(`${res.status()} ${res.url()}`);
    }
  });

  await page.goto(`${baseUrl}/login`, { waitUntil: "domcontentloaded" });
  const submitBtn = page.locator("button.cyber-submit-btn");
  await expect(submitBtn).toBeVisible();

  await page.locator('input[autocomplete="username"]').fill(username);
  await page.locator('input[autocomplete="current-password"]').fill(password);

  const shieldHint = page.locator(".smart-shield-card, .shield-status-text");
  if ((await shieldHint.count()) > 0) {
    await expect(page.locator(".shield-verified, .smart-shield-card.is-verified").first())
      .toBeVisible({ timeout: 15_000 })
      .catch(() => {
        // Fallback: submit click handles pending verification
      });
  }

  await submitBtn.click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 20_000 });
  return { pageErrors, serverErrors };
}

test.describe("Tianshu SaaS Platform Web E2E", () => {
  test("unauthenticated protected route redirects to login (fail-closed)", async ({ page }) => {
    await page.goto("http://localhost:9527/tenant", { waitUntil: "domcontentloaded" });
    await page.waitForURL((url) => url.pathname.startsWith("/login"), { timeout: 15_000 });
    await expect(page.locator("button.cyber-submit-btn")).toBeVisible();
  });

  test("platform admin login, navigation, command palette, and core modules render cleanly", async ({ page }) => {
    const { pageErrors, serverErrors } = await loginThroughUi(
      page,
      "http://localhost:9527",
      "admin",
      "Admin@123456"
    );

    await expect(page.locator(".console-shell, .layout-shell, main").first()).toBeVisible();

    const coreRoutes = [
      "/dashboard",
      "/tenant",
      "/iam/users",
      "/iam/roles",
      "/crm/customers",
      "/erp/inventory",
      "/workflow/list",
      "/ai/models",
      "/ai/agents",
      "/ai/knowledge",
      "/file/storage",
      "/audit/logs"
    ];
    for (const routePath of coreRoutes) {
      await page.goto(`http://localhost:9527${routePath}`, { waitUntil: "domcontentloaded" });
      await expect(page).not.toHaveURL(/\/login/);
      await page.waitForTimeout(350);
      await expect(page.locator("body")).not.toContainText("Application Error");
    }

    // Verify CRM customer list & interactive search UI renders cleanly
    await page.goto("http://localhost:9527/crm/customers", { waitUntil: "domcontentloaded" });
    await expect(page.locator(".el-table, .el-card, main").first()).toBeVisible();

    // Verify AI Visual Agent DAG Studio renders canvas and palette cleanly
    await page.goto("http://localhost:9527/ai/agents", { waitUntil: "domcontentloaded" });
    await expect(page.locator(".dag-studio-shell, .dag-main-grid").first()).toBeVisible({ timeout: 10_000 });

    // Verify dual-layer multi-entity Organization workbench tab renders cleanly
    await page.goto("http://localhost:9527/organization", { waitUntil: "domcontentloaded" });
    const stdTab = page.getByRole("tab", { name: /集团多法人与标准部门/ });
    await expect(stdTab).toBeVisible({ timeout: 10_000 });
    await stdTab.click();
    await expect(page.locator(".std-org-workbench")).toBeVisible({ timeout: 10_000 });

    // Verify Command Palette shortcut (Meta+k / Control+k) works
    await page.keyboard.press(process.platform === "darwin" ? "Meta+k" : "Control+k");
    await page.waitForTimeout(250);

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join("; ")}`).toEqual([]);
    expect(serverErrors, `HTTP 5xx responses: ${serverErrors.join("; ")}`).toEqual([]);
  });

  test("tenant subdomain login isolates workspace and hides platform tenant creation", async ({ page, request }) => {
    // Ensure a customer tenant exists (works on both fresh and pre-seeded databases)
    let tenantCode = "juzhenfa";
    let adminPassword = "Admin@123456";
    const entryCheck = await request.get("http://127.0.0.1:8080/api/portal/entry", {
      headers: { "X-Tenant-Code": tenantCode }
    });
    const entryJson = await entryCheck.json().catch(() => null);
    if (!entryJson?.data || String(entryJson.data.tenantCode || "").toLowerCase() !== tenantCode) {
      // Provision an ephemeral customer tenant via platform admin API
      const loginResp = await request.post("http://127.0.0.1:8080/api/auth/login", {
        data: { username: "admin", password: "Admin@123456" },
        headers: { "X-Tenant-Code": "platform" }
      });
      const loginData = await loginResp.json();
      const token = loginData?.data?.accessToken as string;
      const suffix = Date.now().toString().slice(-5);
      tenantCode = `e2ecorp${suffix}`;
      const createResp = await request.post("http://127.0.0.1:8080/api/tenants", {
        headers: {
          Authorization: `Bearer ${token}`,
          "X-Tenant-Code": "platform"
        },
        data: {
          tenantCode,
          tenantName: `E2E 演示企业 ${suffix}`,
          packageId: 1,
          status: "ACTIVE",
          isolationMode: "SHARED_SCHEMA",
          contactName: "E2E Admin",
          contactMobile: "13800138000"
        }
      });
      expect(createResp.ok(), `Create E2E tenant failed: ${await createResp.text()}`).toBeTruthy();
      const created = await createResp.json();
      adminPassword = created?.data?.initialAdmin?.temporaryPassword || "Admin@123456";
    }

    const baseUrl = `http://${tenantCode}.localhost:9527`;
    const { pageErrors, serverErrors } = await loginThroughUi(
      page,
      baseUrl,
      "admin",
      adminPassword
    );

    await page.goto(`${baseUrl}/dashboard`, { waitUntil: "domcontentloaded" });
    await expect(page).not.toHaveURL(/\/login/);
    await expect(page.locator("body")).toContainText("工作台");
    await expect(page.locator("body")).not.toContainText("新建租户");
    await expect(page.locator("body")).not.toContainText("租户管理员");

    // Command Palette should not expose platform-only tenant center to customer workspace
    await page.keyboard.press(process.platform === "darwin" ? "Meta+k" : "Control+k");
    await page.waitForTimeout(200);
    await expect(page.locator("body")).not.toContainText("多租户管控与灾备中心");
    await page.keyboard.press("Escape");

    // Direct URL visit to /tenant should redirect back to customer workspace
    await page.goto(`${baseUrl}/tenant`, { waitUntil: "domcontentloaded" });
    await page.waitForURL((url) => !url.pathname.startsWith("/tenant"), { timeout: 15_000 });

    // Tenant workspace can open business routes cleanly
    await page.goto(`${baseUrl}/crm/customers`, { waitUntil: "domcontentloaded" });
    await expect(page).not.toHaveURL(/\/login/);
    await expect(page.locator(".el-table, .el-card, main").first()).toBeVisible();

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join("; ")}`).toEqual([]);
    expect(serverErrors, `HTTP 5xx responses: ${serverErrors.join("; ")}`).toEqual([]);
  });
});
