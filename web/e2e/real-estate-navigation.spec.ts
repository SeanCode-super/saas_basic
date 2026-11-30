import { expect, test, type Page } from "@playwright/test";
import {resolve} from "node:path";
import {loginRequest,submitMobileLogin} from "./estate-test-login";

test.use({ channel: "chrome", trace: "off" });
test.skip(!process.env.E2E_NAV_PASSWORD, "Requires the disposable RealEstateBrowserSessionTest tenant");

async function openAs(page: Page, username: string, target: string) {
  const login = await loginRequest(page,username);
  const payload = await login.json();
  expect(payload.data?.accessToken, payload.message || "Login must return a session").toBeTruthy();
  await page.goto("/");
  await page.evaluate((account) => {
    localStorage.setItem("sb-access-token", account.accessToken);
    if (account.refreshToken) localStorage.setItem("sb-refresh-token", account.refreshToken);
  }, { accessToken: payload.data.accessToken, refreshToken: payload.data.refreshToken });
  await page.goto(target);
  await expect(page.locator(".estate-job-context")).toBeVisible();
  return String(payload.data.accessToken);
}

test("菜单恢复后刷新原错误页会回到之前的房产业务地址", async ({ page }) => {
  const target = "/apps/real_estate/work/today?tab=agenda";
  await openAs(page, "nav_advisor", target);
  const menuEndpoint = "**/api/iam/menus/current*";
  await page.route(menuEndpoint, route => route.fulfill({
    status: 503,
    contentType: "application/json",
    body: JSON.stringify({ success: false, code: "SERVICE_UNAVAILABLE", message: "工作菜单暂时不可用" })
  }));
  await page.reload();
  await expect(page).toHaveURL(/\/navigation-unavailable\?/);
  await expect(page.getByRole("button", { name: "重新加载" })).toBeEnabled();
  await page.unroute(menuEndpoint);
  await page.reload();
  await expect(page).toHaveURL(url => url.pathname + url.search === target);
  await expect(page.locator(".estate-job-context")).toBeVisible();
});

test("版本过低和未开通分别提示，恢复后原项目页可以建盘", async ({ page }) => {
  const target = "/apps/real_estate/projects/list";
  await openAs(page, "nav_site", target);
  await expect(page.getByRole("button", { name: "新建项目" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  let projectReads = 0;
  const gate = "**/api/real-estate/access";
  page.on("request", request => {
    if (new URL(request.url()).pathname === "/api/real-estate/projects") projectReads++;
  });
  for (const [status, code, title] of [
    [503, "TENANT_APP_VERSION_UNAVAILABLE", "房产服务版本需要更新"],
    [400, "TENANT_FEATURE_NOT_SUBSCRIBED", "当前空间未开通房地产销售平台"]
  ] as const) {
    await page.route(gate, route => route.fulfill({
      status, contentType: "application/json", body: JSON.stringify({ success: false, code, message: title })
    }));
    await page.goto(target);
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await expect(page.getByRole("button", { name: "新建项目" })).toHaveCount(0);
    await expect(page.getByText("暂无符合条件的在售项目")).toHaveCount(0);
    expect(projectReads).toBe(0);
    await page.unroute(gate);
  }
  await page.getByRole("button", { name: "重新打开" }).click();
  await expect(page).toHaveURL(url => url.pathname === target);
  await expect(page.getByRole("button", { name: "新建项目" })).toBeVisible();
});

test("a sales advisor sees the same menu and record link in a second Chrome tab and on reload", async ({ page, context }) => {
  const token = await openAs(page,"nav_advisor","/apps/real_estate/work/today");
  const title = "西店陈女士购房档案";
  const create = await page.request.post("/api/real-estate/opportunities", {
    headers: {Authorization:"Bearer " + token,"Idempotency-Key":"nav-browser-advisor-family"},
    data: {customerSalutation:"陈女士",title,sourceType:"SELF_DEVELOPED",budgetMax:1800000}
  });
  const saved = await create.json();
  expect(saved.data?.id, saved.message).toBeTruthy();
  const target = "/apps/real_estate/customers/opportunities/" + saved.data.id + "?status=open";
  await page.goto(target);
  const recordUrl = new RegExp("opportunities/" + saved.data.id + "\\?status=open$");
  await expect(page).toHaveURL(recordUrl);
  await expect(page.getByRole("dialog",{name:new RegExp(title)})).toBeVisible();
  const first = await page.locator('nav[aria-label="主导航"]').innerText();
  const second = await context.newPage();
  await second.goto(target);
  await expect(second.locator(".estate-job-context")).toContainText("销售顾问");
  await expect(second.locator('nav[aria-label="主导航"]')).toHaveText(first,{useInnerText:true});
  await second.reload();
  await expect(second).toHaveURL(recordUrl);
  await expect(second.getByRole("dialog",{name:new RegExp(title)})).toBeVisible();
  await expect(second.locator(".estate-job-context")).toContainText("销售顾问");
  await second.goto("/apps/real_estate/funds/receipts");
  await expect(second).not.toHaveURL(/funds\/receipts$/);
});

test("cashier and advisor paths are distinct and a combined account changes the active job in both tabs", async ({ page, context, browser }) => {
  const cashier = await browser.newContext({baseURL:process.env.E2E_BASE_URL});
  try {
    const p = await cashier.newPage();
    await openAs(p,"nav_cashier","/apps/real_estate/funds/receipts");
    await expect(p.locator(".estate-job-context")).toContainText("出纳");
    await p.goto("/apps/real_estate/commissions/payments");
    await expect(p).not.toHaveURL(/commissions\/payments$/);
  } finally { await cashier.close(); }
  await openAs(page,"nav_dual","/apps/real_estate/work/today");
  const other = await context.newPage();
  await other.goto("/apps/real_estate/funds/receipts");
  await expect(other.locator(".estate-job-context")).toBeVisible();
  const select = page.getByLabel("岗位视图");
  await select.selectOption({label:"销售顾问"});
  await expect(other).not.toHaveURL(/funds\/receipts$/);
  await page.goto("/apps/real_estate/funds/receipts");
  await expect(page).not.toHaveURL(/funds\/receipts$/);
  await page.goto("/apps/real_estate/work/today");
  await page.getByLabel("岗位视图").selectOption({label:"出纳"});
  await other.goto("/apps/real_estate/funds/receipts");
  await expect(other.locator(".estate-job-context")).toBeVisible();
  await expect(other).toHaveURL(/funds\/receipts$/);
  await other.reload();
  await expect(other.getByLabel("岗位视图").locator("option:checked")).toHaveText("出纳");
});

test("顾问从企业登录页进入首页，通过菜单搜索打开三级页面", async ({ page }) => {
  const target = "/apps/real_estate/work/today";
  await page.goto("/login?tenantCode=nav_demo&redirect=" + encodeURIComponent(target));
  await page.locator('input[autocomplete="username"]').fill("nav_advisor");
  await page.locator('input[autocomplete="current-password"]').fill(process.env.E2E_NAV_PASSWORD!);
  await page.locator("button.cyber-submit-btn").click();
  await expect(page).toHaveURL(/real_estate\/work\/today$/, { timeout: 25000 });
  await page.keyboard.press(process.platform === "darwin" ? "Meta+k" : "Control+k");
  const palette = page.locator(".command-palette-dialog");
  const input = palette.getByPlaceholder(/搜索页面/);
  await input.fill("我的客户与家庭");
  await palette.getByRole("button", {name:"我的客户与家庭", exact:true}).click();
  await expect(page).toHaveURL(/customers\/families$/);
  await page.keyboard.press(process.platform === "darwin" ? "Meta+k" : "Control+k");
  await input.fill("收付款与核销");
  await expect(palette.getByRole("button", {name:"收付款与核销", exact:true})).toHaveCount(0);
});

test("资金复核在多法人对账单中逐笔查看原收款并在刷新后找回批次", async ({page}) => {
  await openAs(page,"nav_reviewer","/apps/real_estate/funds/reconciliation");
  const batch = "PW-SOURCES-" + Date.now();
  await page.getByLabel("批次号",{exact:true}).fill(batch);
  await page.getByRole("button",{name:"生成对账单",exact:true}).click();
  await expect(page.getByRole("status").filter({hasText:batch})).toContainText("家法人");
  await page.getByRole("row").filter({hasText:"测试法人"}).getByRole("button",{name:"查看来源单据"}).first().click();
  const sources = page.getByRole("dialog",{name:"对账来源单据"});
  await expect(sources).toContainText(batch);
  const receipt = sources.getByRole("row").filter({hasText:"PW-IN"});
  await expect(receipt).toContainText("实收");
  await expect(receipt).toContainText("CNY 2,300.00");
  await sources.getByRole("button",{name:"关闭",exact:true}).last().click();
  await page.reload();
  const saved = page.getByRole("row").filter({hasText:batch});
  await saved.getByRole("button",{name:"查看来源单据"}).click();
  await expect(page.getByRole("dialog",{name:"对账来源单据"})).toContainText("PW-IN");
});

for (const [username, role, approved, denied] of [
  ["nav_manager","店长与团队经理","team/roster","funds/receipts"],
  ["nav_commission","佣金财务","commissions/payments","funds/receipts"],
  ["nav_service","售后客服","aftersales/tickets","commissions/payments"],
  ["nav_group","集团经营","analytics/group","settings/privacy"],
  ["nav_reviewer","资金复核员","funds/reconciliation","funds/receipts"],
  ["nav_governance","房产应用管理员","settings/privacy","funds/receipts"]
]) {
  test(role + "的办理页和授权范围", async ({page}) => {
    const prefix = "/apps/real_estate/";
    await openAs(page,username,prefix+approved);
    await expect(page.locator(".estate-job-context")).toContainText(role);
    await expect(page).toHaveURL(new RegExp(approved + "$"));
    await page.goto(prefix + denied);
    await expect(page).not.toHaveURL(new RegExp(denied + "$"));
  });
}

test("经理核对赴约率与自然到访，按房号向本店员工指派核查",async ({page})=>{
  await openAs(page,"nav_manager","/apps/real_estate/analytics/conversion");
  const rate=page.locator(".totals div").filter({has:page.getByText("邀约赴约率",{exact:true})});
  await expect(rate).toContainText("50");
  await expect(rate).toContainText("实到 1 组 / 到期已接受 2 组");
  await expect(page.locator(".totals div").filter({hasText:"自然到访"})).toContainText("1 组");
  const room=page.getByRole("row").filter({hasText:"核查楼501"});
  await expect(room).toContainText("价格 1");
  await room.getByRole("button",{name:"派资料核查"}).click();
  const dialog=page.getByRole("dialog",{name:"指派资料核查"});
  await dialog.locator(".el-select").click();
  await page.getByRole("option",{name:/nav_site/}).click();
  await dialog.getByRole("button",{name:"加入负责人工作计划"}).click();
  await expect(page.getByText("已加入负责人的工作计划")).toBeVisible();
});

test("管理员登记生效政策后可按业务日期回查该版本",async ({page})=>{
  await openAs(page,"nav_governance","/apps/real_estate/settings/policies");
  await page.getByRole("button",{name:"新增集团政策"}).click();
  const dialog=page.getByRole("dialog",{name:"登记集团政策"});
  await dialog.getByRole("button",{name:"提交",exact:true}).click();
  await expect(dialog).not.toBeVisible();
  await page.getByRole("button",{name:"查询当日有效规则"}).click();
  await expect(page.getByText(/当日采用集团规则/)).toBeVisible();
  await expect(page.getByRole("row").filter({hasText:"FILING_PROTECTION_DAYS"})).toContainText("已核准");
});

test("店长从手机全部业务查到访样本与原因",async ({browser})=>{
  const {preview}=await import("vite");
  const server=await preview({root:resolve("../mobile"),configFile:false,build:{outDir:process.env.E2E_H5_BUILD_DIR || "dist/build/h5"},preview:{
    host:"127.0.0.1",port:0,proxy:{"/api":{target:process.env.E2E_BASE_URL!,changeOrigin:true}}
  }});
  const address=server.httpServer.address();
  if(!address || typeof address==="string") throw new Error("手机工作台启动失败");
  const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  try {
    const page=await context.newPage();
    await page.goto("http://127.0.0.1:"+address.port+"/?tenantCode=nav_demo#/pages/login/login?tenantCode=nav_demo");
    await page.locator(".input-cell uni-input input").nth(0).fill("nav_manager");
    await page.locator(".input-cell uni-input input").nth(1).fill(process.env.E2E_NAV_PASSWORD!);
    await submitMobileLogin(page);
    await page.getByText("房产业务",{exact:true}).first().click();
    await page.locator(".estate-directory:visible uni-input input").fill("客户与带看转化");
    await page.locator(".estate-directory:visible .domain-page").filter({hasText:"客户与带看转化"}).first().click();
    await expect(page.getByText("实到 1 组 / 到期已接受 2 组",{exact:true})).toBeVisible();
    await expect(page.getByText(/带看 2 组 · 改选 1 组 · 原因待核 1 组/)).toBeVisible();
  } finally {
    await context.close();
    await new Promise<void>(done=>server.httpServer.close(()=>done()));
  }
});

test("顾问在电脑和手机查看长跟进历史、补录详情并在断网后继续", async ({page,browser}) => {
  test.setTimeout(120000);
  const title="跟进翻页验收家庭";
  const token=await openAs(page,"nav_advisor","/apps/real_estate/visits/followups");
  const headers={Authorization:"Bearer "+token};
  const account=await (await page.request.post("/api/real-estate/opportunities",{
    headers:{...headers,"Idempotency-Key":"pw-family-long-history"},data:{customerSalutation:"黄女士",title,sourceType:"SELF_DEVELOPED"}
  })).json();
  expect(account.success,account.message).toBe(true);
  const id=account.data.id;
  for(let index=1;index<=27;index++) {
    const saved=await (await page.request.post("/api/real-estate/follow-ups",{
      headers:{...headers,"Idempotency-Key":"pw-long-history-"+index},
      data:{opportunityId:id,channel:"PHONE",occurredAt:"2026-09-08T17:00:00",quoteOrSummary:"历史沟通第"+index+"条",
        isBackfill:true,interestsAndObjections:"客户关注晚高峰车流",intentLevel:4,intentBasis:"家人已约定复看"}
    })).json();
    expect(saved.success,saved.message).toBe(true);
  }
  await page.goto("/apps/real_estate/visits/followups/"+id);
  const history=page.getByRole("region",{name:"跟进记录"});
  await expect(history.getByText("已显示 25 条")).toBeVisible();
  const row=history.getByRole("row").filter({hasText:"历史沟通第27条"});
  await expect(row.getByText("客户关注晚高峰车流")).toBeHidden();
  await row.getByText("查看详情").click();
  await expect(row.getByText("客户关注晚高峰车流")).toBeVisible();
  await expect(row.getByText("补录时间")).toBeVisible();
  await page.route(/\/follow-ups\/history(?:\?|$)/,r=>r.abort("internetdisconnected"),{times:1});
  await history.getByRole("button",{name:"查看更早记录"}).click();
  await expect(history.getByRole("alert")).toHaveText(/读取失败/);
  await expect(row).toBeVisible();
  await history.getByRole("button",{name:"重新读取"}).click();
  await expect(history.getByText("共 27 条")).toBeVisible();
  await expect(history.getByRole("row").filter({hasText:"历史沟通第1条"})).toHaveCount(1);

  const {preview}=await import("vite");
  const server=await preview({root:resolve("../mobile"),configFile:false,build:{outDir:process.env.E2E_H5_BUILD_DIR || "dist/build/h5"},
    preview:{host:"127.0.0.1",port:0,proxy:{"/api":{target:process.env.E2E_BASE_URL!,changeOrigin:true}}}});
  const address=server.httpServer.address();
  if(!address || typeof address==="string") throw new Error("手机跟进工作台未启动");
  const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  try {
    const phone=await context.newPage();
    await phone.goto("http://127.0.0.1:"+address.port+"/?tenantCode=nav_demo#/pages/login/login?tenantCode=nav_demo");
    await phone.locator(".input-cell uni-input input").nth(0).fill("nav_advisor");
    await phone.locator(".input-cell uni-input input").nth(1).fill(process.env.E2E_NAV_PASSWORD!);
    await submitMobileLogin(phone);
    await phone.getByText("房产业务",{exact:true}).first().click();
    await phone.locator(".estate-directory:visible uni-input input").fill("跟进记录");
    await phone.locator(".estate-directory:visible .domain-page").filter({hasText:"跟进记录"}).first().click();
    const selector=phone.locator(".trade-choice").filter({has:phone.locator(".choice-value").filter({hasText:/选择客户/})}).first();
    await selector.locator(".choice-value").click();
    await selector.locator(".choice-row").filter({hasText:title}).click();
    const mobileHistory=phone.locator(".follow-history");
    await expect(mobileHistory.getByText("已显示 25 条")).toBeVisible();
    const entry=mobileHistory.locator(".entry").filter({hasText:"历史沟通第27条"});
    await expect(entry.getByText("家人已约定复看")).toHaveCount(0);
    await entry.getByText("查看详情").click();
    await expect(entry.getByText("家人已约定复看")).toBeVisible();
    await mobileHistory.getByText("查看更早记录").click();
    await expect(mobileHistory.getByText("共 27 条")).toBeVisible();
    await expect(mobileHistory.getByText("历史沟通第1条",{exact:true})).toHaveCount(1);
  } finally {
    await context.close();
    await new Promise<void>(done=>server.httpServer.close(()=>done()));
  }
});
