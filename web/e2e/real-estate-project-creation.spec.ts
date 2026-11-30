import { expect, test, type Locator, type Page } from "@playwright/test";
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import {loginRequest,submitMobileLogin} from "./estate-test-login";

test.use({channel:"chrome", trace:"off"});
test.skip(!process.env.E2E_NAV_PASSWORD, "在独立的项目验收租户运行");
const path = "/apps/real_estate/projects";
async function signIn(page:Page) {
  const login=await loginRequest(page,"nav_site");
  const {data,message}=await login.json();
  expect(data?.accessToken,message).toBeTruthy();
  await page.goto("/");
  await page.evaluate(({accessToken,refreshToken})=>{
    localStorage.setItem("sb-access-token",accessToken);
    localStorage.setItem("sb-refresh-token",refreshToken);
  },{accessToken:data.accessToken,refreshToken:data.refreshToken});
  await page.goto(path+"/list");
  return { Authorization: "Bearer " + data.accessToken };
}

async function contrastAt(element: Locator) {
  return element.evaluate(node => {
    const ctx = document.createElement("canvas").getContext("2d", {willReadFrequently: true})!;
    const paint = (color: string) => { ctx.fillStyle = color; ctx.fillRect(0, 0, 1, 1); };
    const luminance = () => {
      const channels = Array.from(ctx.getImageData(0, 0, 1, 1).data).slice(0, 3).map(n => {
        const s = n/255; return s <= 0.04045 ? s/12.92 : ((s+0.055)/1.055)**2.4;
      });
      return 0.2126*channels[0] + 0.7152*channels[1] + 0.0722*channels[2];
    };
    const ancestry: Element[] = [];
    for (let parent: Element | null = node; parent; parent = parent.parentElement) ancestry.unshift(parent);
    paint("white");
    ancestry.forEach(el => paint(getComputedStyle(el).backgroundColor));
    const background = luminance();
    paint(getComputedStyle(node).color);
    const foreground = luminance();
    return (Math.max(background,foreground) + 0.05) / (Math.min(background,foreground) + 0.05);
  });
}

test("秦皇岛建盘地图按城市搜索真实住宅和地标，重开不会带入上一个落点", async ({ page }) => {
  await signIn(page);
  const atlas = page.getByRole("region", { name: "城市在售项目地图" });
  await expect(atlas.getByLabel("选择城市")).toHaveValue("秦皇岛市");
  await expect(atlas.locator(".city-map")).toBeVisible();
  await expect(atlas).toContainText("本市尚未登记在售项目");
  await expect(atlas.locator(".map-card")).toHaveCount(0);
  const open = page.getByRole("button", { name: "新建项目", exact: true });
  await open.click();
  const form = page.getByRole("dialog", { name: "新建在售项目" });
  const city = form.getByPlaceholder("城市", { exact: true });
  const keyword = form.getByRole("textbox", { name: "地点关键词" });
  const search = form.getByRole("button", { name: "搜索地点" });
  const results = form.getByRole("group", { name: "地点搜索结果" });
  const name = form.getByPlaceholder("选择小区后可自动带入或手改");
  await expect(city).toHaveValue("秦皇岛市");
  await expect(form.locator(".re-picker-pin")).toHaveCount(0);
  await keyword.fill("玉带湾");
  await keyword.press("Enter");
  await results.getByRole("button").filter({ has: page.getByText("玉带湾", { exact: true }) }).click();
  await expect(name).toHaveValue("玉带湾");
  await expect(form.getByPlaceholder("区域板块")).toHaveValue("海港区");
  await expect(form.locator(".re-coordinates")).toContainText("119.55");
  await expect(form.getByLabel("项目地址", { exact: true })).toHaveValue("");
  await expect(form.getByRole("link", { name: "查看地点来源" })).toHaveAttribute("href", "https://www.openstreetmap.org/way/957169040");
  await expect(form.locator(".re-picker-pin")).toBeVisible();
  await keyword.fill("鸽子窝公园");
  await search.click();
  await results.getByRole("button").filter({ has: page.getByText("鸽子窝公园", { exact: true }) }).first().click();
  await expect(name).toHaveValue("鸽子窝公园");
  await expect(form.getByPlaceholder("区域板块")).toHaveValue("北戴河区");
  await keyword.fill("验收专用无此地名730621");
  await search.click();
  await expect(form.locator(".re-search-feedback")).toContainText("未找到");
  await expect(results).toHaveCount(0);
  await city.fill("杭州市");
  await expect(keyword).toHaveAttribute("placeholder", /杭州/);
  await expect(form.locator(".re-picker-pin")).toHaveCount(0);
  await expect(form.getByText(/验收专用无此地名730621/)).toHaveCount(0);
  await form.getByRole("button", { name: "取消", exact: true }).click();
  await expect(form).toBeHidden();
  await open.click();
  await expect(city).toHaveValue("秦皇岛市");
  await expect(name).toHaveValue("");
  await expect(keyword).toHaveValue("");
  await expect(form.locator(".re-picker-pin")).toHaveCount(0);
});

test("案场从新建楼盘上传玉带湾、校正草模，两个项目的沙盘和可售房号互相独立",async({page},testInfo)=>{
  test.setTimeout(150000);
  await signIn(page);
  await page.getByRole("button",{name:"新建项目",exact:true}).click();
  const form=page.getByRole("dialog",{name:"新建在售项目"});
  await form.getByPlaceholder("选择小区后可自动带入或手改").fill("图片建模验收甲");
  const site = form.getByRole("textbox", {name:"地点关键词"});
  await site.fill("玉带湾");await site.press("Enter");
  await form.getByRole("group",{name:"地点搜索结果"}).getByRole("button",{name:/玉带湾/}).click();
  await expect(form.getByPlaceholder("选择小区后可自动带入或手改")).toHaveValue("图片建模验收甲");
  await form.getByLabel("开发企业", {exact:true}).fill("验收开发企业");
  await form.getByRole("tab",{name:"楼栋与在售房号"}).click();
  await form.getByRole("button",{name:"添加楼栋",exact:true}).click();
  await form.getByPlaceholder("与房表一致，如 3栋").fill("17栋");
  const floorCount = form.locator(".dossier-grid label").filter({hasText:"地上层数"}).getByRole("spinbutton");
  await floorCount.fill("18");
  await floorCount.press("Tab");
  await form.getByRole("button",{name:"添加首批房号"}).click();
  const room=form.locator(".opening-row").first();
  await room.getByLabel("楼栋",{exact:true}).fill("17栋");
  await room.getByLabel("房号",{exact:true}).fill("1203");
  await room.getByLabel("总价（元）").fill("1600000");
  await form.getByRole("tab",{name:"图片建沙盘"}).click();
  const prepared=page.waitForResponse(r=>r.url().includes("/real-estate/project-images") && r.request().method()==="POST");
  await form.locator('input[type=file]').setInputFiles(resolve("../work/visualizations/yudaiwan/reference.jpg"));
  expect((await prepared).ok()).toBeTruthy();
  const canvas=form.locator(".sand-canvas");
  await expect(canvas).toBeVisible();
  const initial=await canvas.screenshot();
  await form.getByRole("button",{name:"右转",exact:true}).click();
  await expect.poll(async()=>(await canvas.screenshot()).equals(initial)).toBe(false);
  await form.getByText("参考图",{exact:true}).click();
  const pins=form.locator(".sand-pin");
  expect(await pins.count()).toBeGreaterThan(1);
  // The source image is 1440 × 1011. Its printed 17 marker is at roughly (523, 665).
  const closest = await pins.evaluateAll(elements => elements.map((el,index) => {
    const style = (el as HTMLElement).style;
    return {index, distance:Math.hypot(parseFloat(style.left)-36.3, parseFloat(style.top)-66.3)};
  }).sort((a,b)=>a.distance-b.distance)[0]);
  expect(closest.distance).toBeLessThan(6);
  await pins.nth(closest.index).click();
  await form.locator(".sand-fields").getByLabel("楼栋编号",{exact:true}).fill("17栋");
  await expect(form.getByRole("checkbox",{name:"楼号和位置已核对"})).toBeEnabled();
  await form.getByText("楼号和位置已核对",{exact:true}).click();
  await expect(form.getByText("18 层，随楼栋档案更新")).toBeVisible();
  const save=page.waitForResponse(r=>/\/api\/real-estate\/projects(?:\?|$)/.test(r.url()) && r.request().method()==="POST");
  await form.getByRole("button",{name:"保存项目"}).click();
  const created=await save;
  expect(created.ok()).toBeTruthy();
  await expect(form).toBeHidden();
  await page.goto(path+"/list");
  const card=page.locator(".map-card").filter({hasText:"图片建模验收甲"});
  await expect(card).toContainText("可售 1");
  await expect(card).toContainText("海港区");
  await expect(card).toContainText("160 万");
  const mapPath = new URL(page.url()).pathname;
  const projectId = await card.getAttribute("data-anchor");
  expect(projectId).toMatch(/^\d+$/);
  const isSelectedInventory = (url:URL) => url.pathname===mapPath && url.searchParams.get("pin")===projectId
    && url.searchParams.get("mapTab")==="inventory";
  await card.click({button:"right"});
  const peek = page.getByLabel("所选楼盘");
  await expect(peek).toContainText("验收开发企业");
  const mapBox = await page.locator(".atlas-stage").boundingBox(), panelBox = await peek.boundingBox();
  expect(mapBox!.x + mapBox!.width).toBeLessThanOrEqual(panelBox!.x + 1);
  expect(mapBox!.width).toBeGreaterThan(panelBox!.width);
  await peek.getByRole("button",{name:"查看房源",exact:true}).click();
  const inventory = peek.getByRole("region",{name:"项目房源"});
  const roomCard = inventory.getByRole("button",{name:/1203/});
  await roomCard.click();
  await expect(inventory).toContainText("最近核验");
  await expect(page).toHaveURL(isSelectedInventory);
  await peek.getByRole("button",{name:"3D 沙盘",exact:true}).click();
  await expect(peek.locator(".sand-canvas")).toBeVisible();
  await peek.getByRole("combobox",{name:"选择沙盘楼栋"}).selectOption({label:"17栋"});
  await expect(peek).toContainText("地上 18 层");
  const cityMap = page.locator(".city-map");
  await expect.poll(async () => {
    const tiles = await cityMap.locator(".leaflet-tile-loaded").count();
    return tiles > 3 || await cityMap.locator(".reference-label:visible").count() > 0;
  }, { timeout: 20000 }).toBe(true);
  await page.locator(".city-atlas").screenshot({path:testInfo.outputPath("project-city-model.png")});
  await peek.getByRole("button",{name:"查看该栋在售房号"}).click();
  await expect(inventory.getByRole("combobox")).toHaveValue("17栋");
  await expect(inventory.getByRole("checkbox",{name:"仅看可售"})).toBeChecked();
  await expect(roomCard).toBeVisible();
  await expect(page).toHaveURL(isSelectedInventory);
  // While the guard is waiting, actions from the destination must not become clickable and disappear again.
  let resume!: () => void;
  const released = new Promise<void>(resolve => { resume = resolve; });
  const gate = "**/api/real-estate/access";
  await page.route(gate, async route => { await released; await route.continue(); }, {times: 1});
  const checking = page.waitForRequest(gate);
  try {
    await peek.getByRole("button",{name:"进入详情",exact:true}).click();
    await checking;
    await expect(card).toBeVisible();
    await expect(page.getByRole("tab",{name:"项目 3D 沙盘"})).toHaveCount(0);
  } finally { resume(); }
  await expect(page).toHaveURL(/\/inventory\/\d+\?/);
  expect(new URL(page.url()).searchParams.get("building")).toBe("17栋");
  await page.getByRole("tab",{name:"项目 3D 沙盘"}).click();
  await page.getByRole("combobox",{name:"选择沙盘楼栋"}).selectOption({label:"17栋"});
  await expect(page.getByText(/地上 18 层（楼栋档案）/)).toBeVisible();
  await page.locator(".re-sandtable:visible").screenshot({path:testInfo.outputPath("project-sandtable.png")});
  await page.getByRole("button",{name:"查看该栋在售房号"}).click();
  await expect(page.locator(".re-floor-cells")).toContainText("1203");
  await page.getByRole("button",{name:"返回城市地图"}).click();
  await expect(peek).toContainText("图片建模验收甲");
  await expect(inventory.getByRole("combobox")).toHaveValue("17栋");
  await expect(roomCard).toBeVisible();
  await page.getByRole("button",{name:"新建项目",exact:true}).click();
  await form.getByPlaceholder("选择小区后可自动带入或手改").fill("无沙盘验收乙");
  await form.getByPlaceholder("城市",{exact:true}).fill("宁波");
  await form.getByRole("button",{name:"保存项目"}).click();
  await expect(form).toBeHidden();
  await page.goto(path+"/list");
  await page.getByLabel("选择城市").selectOption({label:"宁波"});
  await page.locator(".finder-results button").filter({hasText:"无沙盘验收乙"}).click();
  await expect(page.getByLabel("所选楼盘")).toContainText("尚未标注地图位置");
  await page.getByLabel("所选楼盘").getByRole("button",{name:"3D 沙盘",exact:true}).click();
  await expect(page.getByText(/本项目尚未上传沙盘/)).toBeVisible();
  await expect(page.locator(".sand-canvas")).toHaveCount(0);
});

test.describe("城市地图主题", () => {
  test.use({ locale: "zh-CN" });
  test("地图项目按钮、标牌和查价随四套平台主题及明暗变化", async ({page}, testInfo) => {
    test.setTimeout(90000);
    page.setDefaultTimeout(12000);
    const headers = await signIn(page);
    const projectName = "地图配色验收楼盘";
    const response = await page.request.post("/api/real-estate/projects", {headers, data:{
      projectCode:"THEME-QHD", projectName, city:"秦皇岛市", district:"海港区", developerName:"验收开发企业",
      longitude:119.589, latitude:39.941, coordSystem:"WGS84", registration:{
        createOnly:true, openingUnits:[
          {buildingCode:"1栋",roomNo:"401",currency:"CNY",totalPrice:1500000},
          {buildingCode:"1栋",roomNo:"402",currency:"USD",totalPrice:200000}
        ]
      }
    }});
    expect(response.ok()).toBe(true);
    await page.reload();
    const atlas = page.getByRole("region",{name:"城市在售项目地图"});
    await atlas.getByLabel("选择城市").selectOption({label:"秦皇岛市"});
    await atlas.getByRole("textbox",{name:"搜索本市在售项目"}).fill(projectName);
    const marker = atlas.locator(".map-card").filter({hasText:projectName});
    await marker.click();
    await expect(marker).toHaveAttribute("aria-current","true");
    const panel = atlas.getByLabel("所选楼盘");
    const create = atlas.getByRole("button",{name:"新建项目",exact:true});
    const enter = panel.getByRole("button",{name:"进入详情",exact:true});
    const activeTab = panel.locator(".peek-tabs [aria-pressed=true]");
    const price = panel.getByRole("button",{name:"按房号查价"});
    const title = marker.locator(".pin-heading strong");
    const cityMap = atlas.locator(".city-map");
    await expect.poll(async () => (await cityMap.locator(".leaflet-tile-loaded").count()) > 3 ||
      (await cityMap.locator(".reference-label:visible").count()) > 0, {timeout:20000}).toBe(true);
    await price.click();
    await expect(panel.getByRole("region",{name:"项目房源"})).toContainText("USD");
    await panel.getByRole("button",{name:"项目资料",exact:true}).click();

    const hub = page.getByRole("button",{name:/^(快捷中枢|Hub)$/});
    const choices = page.locator(".launchpad-popover-panel:visible");
    const results: Array<{preset:string; mode:string; primary:string; onPrimary:string; contrast:Record<string,number>}> = [];
    for (const [preset, label] of Object.entries({obsidian:"曜石", cobalt:"极光", titanium:"钛金", emerald:"松石"})) {
      for (const [mode, modeLabel] of [["light","浅色"],["dark","深色"]]) {
        await hub.click();
        await choices.getByRole("button",{name:new RegExp("^("+label+"|"+preset+")$","i")}).click();
        await choices.getByRole("button",{name:new RegExp("^("+modeLabel+"|"+mode+")$","i")}).click();
        await hub.click();
        const html = page.locator("html");
        await expect(html).toHaveAttribute("data-preset",preset);
        await expect.poll(() => html.evaluate(el => el.classList.contains("dark"))).toBe(mode === "dark");
        const palette = await html.evaluate(el => {
          const probe = document.createElement("span");
          el.append(probe);
          probe.style.color = "var(--sb-primary-color)";
          const primary = getComputedStyle(probe).color;
          probe.style.color = "var(--sb-on-primary)";
          const onPrimary = getComputedStyle(probe).color;
          probe.style.color = "var(--sb-border-subtle)";
          const divider = getComputedStyle(probe).color;
          probe.remove();
          return {primary,onPrimary,divider};
        });
        for (const button of [create, enter]) {
          await expect(button).toHaveCSS("background-color",palette.primary);
          await expect(button).toHaveCSS("color",palette.onPrimary);
        }
        await expect(marker).toHaveCSS("background-color",palette.primary);
        await expect(title).toHaveCSS("color",palette.onPrimary);
        await expect(activeTab).toHaveCSS("border-bottom-color",palette.primary);
        await expect(activeTab).toHaveCSS("color",palette.primary);
        await expect(price).toHaveCSS("color",palette.primary);
        await expect(panel.locator(".dossier-section").first()).toHaveCSS("border-bottom-color",palette.divider);
        await create.hover();
        await expect(create).not.toHaveCSS("background-color",palette.primary);
        const hoverColor = await create.evaluate(async el => {
          await Promise.allSettled(el.getAnimations().map(animation => animation.finished));
          return getComputedStyle(el).backgroundColor;
        });
        await enter.hover();
        await expect(enter).toHaveCSS("background-color",hoverColor);
        const hoverContrast = await contrastAt(enter);
        await page.mouse.move(1,1);
        await page.keyboard.press("Tab");
        for (const control of [create, marker, activeTab, price, enter]) {
          await control.focus();
          await expect.poll(() => control.evaluate(el => el.matches(":focus-visible"))).toBe(true);
          await expect(control).toHaveCSS("outline-style","solid");
          await expect(control).toHaveCSS("outline-color",palette.primary);
        }
        const elements = {create, enter, markerTitle:title, activeTab, priceLink:price,
          markerStock:marker.locator(".pin-stock"), availableCount:panel.locator(".peek-numbers strong").first()};
        const measured = await Promise.all(Object.entries(elements).map(async ([label,control]) => [label,await contrastAt(control)] as const));
        const contrast: Record<string,number> = {...Object.fromEntries(measured), hoveredButton:hoverContrast};
        for (const [label, ratio] of Object.entries(contrast)) {
          expect.soft(ratio, preset+" "+mode+" "+label+" 文字对比度").toBeGreaterThanOrEqual(4.5);
        }
        results.push({preset,mode,...palette,contrast});
        if ((preset === "obsidian" && mode === "light") || (preset === "cobalt" && mode === "dark")) {
          await enter.evaluate(el => (el as HTMLElement).blur());
          await page.screenshot({path:testInfo.outputPath("project-map-"+preset+"-"+mode+".png"),fullPage:true});
        }
      }
    }
    expect(new Set(results.map(row => row.primary)).size).toBe(8);
    const evidence = testInfo.outputPath("project-map-theme-contrast.json");
    await writeFile(evidence,JSON.stringify(results,null,2));
    await testInfo.attach("地图主题计算色与对比度",{path:evidence,contentType:"application/json"});
  });
});

test("手机尺寸下从员工首页进房产业务，查沙盘房号并同步案场房态",async({browser,page:desktop},testInfo)=>{
  test.setTimeout(100000);
  const {preview}=await import("vite");
  const server=await preview({root:resolve("../mobile"),configFile:false,build:{outDir:process.env.E2E_H5_BUILD_DIR || "dist/build/h5"},preview:{
    host:"127.0.0.1",port:0,proxy:{"/api":{target:process.env.E2E_BASE_URL!,changeOrigin:true}}
  }});
  const address=server.httpServer.address();
  if(!address || typeof address==="string")throw new Error("H5 未绑定端口");
  const origin="http://127.0.0.1:"+address.port;
  const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  try{
    const page=await context.newPage();
    await page.goto(origin+"/?tenantCode=nav_demo#/pages/login/login?tenantCode=nav_demo");
    await page.locator(".input-cell uni-input input").nth(0).fill("nav_advisor");
    await page.locator(".input-cell uni-input input").nth(1).fill(process.env.E2E_NAV_PASSWORD!);
    await submitMobileLogin(page);
    await page.getByText("房产业务",{exact:true}).first().click();
    await page.locator(".estate-directory:visible uni-input input").fill("在售项目");
    await page.locator(".estate-directory:visible .domain-page").filter({hasText:"在售项目"}).first().click();
    await expect(page).toHaveURL(/pages\/real-estate\/projects/);
    const atlas=page.locator(".project-atlas");
    const mapUrl=page.url();
    await atlas.locator(".project-choice").filter({hasText:"图片建模验收甲"}).click();
    const panel=atlas.locator(".inline-project");
    await expect(panel.locator(".preview-tabs")).toBeVisible();
    await panel.getByRole("tab",{name:"3D 沙盘"}).click();
    await expect(page).toHaveURL(mapUrl);
    await expect(atlas.locator(".map-surface")).toBeVisible();
    const canvas=panel.locator(".model-host canvas");
    await expect(canvas).toBeVisible();
    await canvas.scrollIntoViewIfNeeded();
    const nameplate=panel.locator(".model-host").getByText("17栋",{exact:true});
    await expect(nameplate).toBeVisible();
    const plate=await nameplate.boundingBox();
    if(!plate)throw new Error("17栋楼号未在三维视图内定位");
    await page.touchscreen.tap(plate.x+plate.width/2,plate.y+plate.height+10);
    await expect(panel.getByText(/地上 18 层（楼栋档案）/)).toBeVisible();
    await panel.getByText("查看该栋在售房号",{exact:true}).click();
    const room=panel.locator(".map-room-row").filter({hasText:"1203"});
    await expect(panel.locator(".building-filter")).toContainText("17栋");
    await expect(room.locator(".room-state")).toHaveText("可售");
    await room.locator(".room-choice").click();
    await expect(room.locator(".room-facts")).toContainText("1203");
    await expect(page).toHaveURL(mapUrl);
    await atlas.locator(".open-project-details").click();
    const detail=page.locator(".estate-navbar:visible").last();
    await expect(detail).toContainText("楼栋房号");
    await expect(page).toHaveURL(/recordId=\d+.*unitId=\d+/);
    await detail.getByLabel("返回地图").click();
    await expect(room.locator(".room-facts")).toContainText("1203");
    await panel.locator(".stock-filter").click();
    await expect(panel.locator(".stock-filter")).toHaveAttribute("aria-pressed","false");
    await signIn(desktop);
    const projectCard = desktop.locator(".map-card").filter({hasText:"图片建模验收甲"});
    await projectCard.click();
    await desktop.getByLabel("所选楼盘").getByRole("button",{name:"查看房源"}).click();
    await desktop.getByLabel("所选楼盘").getByRole("button",{name:"进入详情",exact:true}).click();
    const cell=desktop.locator(".re-unit-cell").filter({hasText:"1203"});
    await cell.click();
    await desktop.getByRole("button",{name:"停售下架",exact:true}).click();
    const confirm=desktop.locator(".el-message-box");
    await confirm.locator("input").fill("案场已书面确认，暂停销售");
    const stopped=desktop.waitForResponse(r=>/\/units\/\d+\/status$/.test(r.url()) && r.request().method()==="POST");
    await confirm.locator(".el-button--primary").click();
    expect((await stopped).ok()).toBeTruthy();
    const start=Date.now();
    await expect(room.locator(".room-state")).toHaveText("已停售",{timeout:15000});
    testInfo.annotations.push({type:"房态传播",description:String(Date.now()-start)+" 毫秒，案场 PC 到顾问 H5"});
    await desktop.goto(path+"/list");
    await expect(projectCard).toContainText("可售 0");
    await context.setOffline(true);
    await projectCard.click();
    await desktop.getByLabel("所选楼盘").getByRole("button",{name:"查看房源"}).click();
    await desktop.getByLabel("所选楼盘").getByRole("button",{name:"进入详情",exact:true}).click();
    await cell.click();
    await desktop.getByRole("button",{name:"恢复开售",exact:true}).click();
    await confirm.locator("input").fill("案场重新出具可售回执");
    const reopened=desktop.waitForResponse(r=>/\/units\/\d+\/status$/.test(r.url()) && r.request().method()==="POST");
    await confirm.locator(".el-button--primary").click();
    expect((await reopened).ok()).toBeTruthy();
    await context.setOffline(false);
    await expect(room.locator(".room-state")).toHaveText("可售",{timeout:18000});
    await expect(atlas.locator(".map-surface")).toBeVisible();
  }finally{
    await context.close();
    await new Promise<void>(done=>server.httpServer.close(()=>done()));
  }
});
