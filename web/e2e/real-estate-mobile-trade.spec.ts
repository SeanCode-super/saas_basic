import {expect,test,type Browser,type Page} from "@playwright/test";
import {resolve} from "node:path";
import {writeFile} from "node:fs/promises";
import {verifyMobileBuyerEvidence} from "./buyer-evidence-flow";
import {submitMobileLogin} from "./estate-test-login";
test.use({channel:"chrome",trace:"off",actionTimeout:12000});
test.skip(!process.env.E2E_NAV_PASSWORD,"Needs the isolated sales tenant");
async function mobile(browser:Browser,user:string,entry:string,flow:(page:Page,paths:string[])=>Promise<void>) {
  const {preview}=await import("vite");
  const server=await preview({root:resolve("../mobile"),configFile:false,build:{outDir:process.env.E2E_H5_BUILD_DIR || "dist/build/h5"},
    preview:{host:"127.0.0.1",port:0,proxy:{"/api":{target:process.env.E2E_BASE_URL!,changeOrigin:true}}}});
  const address=server.httpServer.address();
  if(!address || typeof address==="string")throw new Error("H5 未启动");
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const page=await context.newPage();
  try {
    await page.goto("http://127.0.0.1:"+address.port+"/?tenantCode=nav_demo#/pages/login/login?tenantCode=nav_demo");
    await page.locator(".input-cell uni-input input").nth(0).fill(user);
    await page.locator(".input-cell uni-input input").nth(1).fill(process.env.E2E_NAV_PASSWORD!);
    await submitMobileLogin(page);
    await page.getByText("房产业务",{exact:true}).first().click();
    await page.locator(".estate-directory:visible uni-input input").fill(entry);
    const paths:string[]=[];
    page.on("request",r=>{const path=new URL(r.url()).pathname;if(path.startsWith("/api/real-estate/"))paths.push(path);});
    await page.locator(".estate-directory:visible .domain-page").filter({hasText:entry}).first().click();
    await flow(page,paths);
  } catch (error) {
    await page.screenshot({path:test.info().outputPath("mobile-trade-failure.png")});
    await writeFile(test.info().outputPath("mobile-trade-failure.txt"),page.url()+"\n"+await page.locator("body").innerText());
    throw error;
  } finally {await context.close();await new Promise<void>(done=>server.httpServer.close(()=>done()));}
}
async function choose(page:Page,label:string,value:string){
  const choice=page.locator(".trade-choice").filter({has:page.locator("uni-text").filter({hasText:new RegExp("^"+label+"$")})});
  await choice.locator(".choice-value").click();
  await choice.locator(".choice-row").filter({hasText:value}).click();
}
test("手机开出住宅与车位报价，登记两位买受人并在组合认购间跳转",async({browser},testInfo)=>{
  test.setTimeout(90000);
  await mobile(browser,"nav_manager","报价与折扣审批",async page=>{
    async function quote(room:string){
      await page.getByText("新建报价",{exact:true}).first().click();
      await choose(page,"购房机会","浏览器跨店家庭");
      await choose(page,"在售项目","手机签约测试盘");
      await choose(page,"可售房号",room);
      await page.getByText("保存报价单",{exact:true}).click();
      await expect(page.getByText("用此报价办理认购",{exact:true})).toBeVisible();
    }
    await quote("地库P18");
    await quote("一栋601");
    await page.getByText("用此报价办理认购",{exact:true}).click();
    await page.locator(".buyer-block").first().locator("uni-input input").first().fill("陈明");
    await page.getByText("添加共有人或代理人",{exact:true}).click();
    await page.locator(".buyer-block").nth(1).locator("uni-input input").first().fill("林静");
    await page.locator(".trade-form uni-switch").click();
    await choose(page,"车位报价","地库P18");
    await page.getByText("确认住宅和车位认购",{exact:true}).click();
    await expect(page.getByText(/住宅和车位组合 · 凭证/)).toBeVisible();
    await expect(page.getByText(/合同主体\s+陈明、林静/)).toBeVisible();
    await page.screenshot({path:testInfo.outputPath("mobile-combined-order.png")});
    await page.getByText("查看组合内另一张认购单",{exact:true}).click();
    await expect(page.getByText(/房号\s+地库P18/)).toBeVisible();
    await page.reload();
    await expect(page.getByText(/住宅和车位组合 · 凭证/)).toBeVisible();
    await expect(page.getByText(/房号\s+地库P18/)).toBeVisible();
    await page.getByText("查看组合内另一张认购单",{exact:true}).click();
    await expect(page.getByText(/房号\s+一栋601/)).toBeVisible();
    const records=page.waitForResponse(r=>/\/orders\/\d+\/buyer-documents$/.test(r.url()) && r.request().method()==="GET");
    await page.getByText("买受人证件和授权材料",{exact:true}).click();
    expect((await records).ok()).toBe(true);
    await expect(page.getByText("已归档材料",{exact:true})).toBeVisible();
    await expect(page.getByText("上传材料",{exact:true})).toBeVisible();
    await page.getByText(/合同主体\s+陈明\s+›/).click();
    const subjects=page.locator(".uni-picker-container:visible");
    await expect(subjects.locator(".uni-picker-item:visible").filter({hasText:"陈明 · 主买受人"}).first()).toBeVisible();
    await expect(subjects.locator(".uni-picker-item:visible").filter({hasText:"林静 · 共有人"}).first()).toBeVisible();
    await subjects.locator(".uni-picker-action-cancel:visible").first().click();
    await verifyMobileBuyerEvidence(page);
    await page.getByText("收起买受人材料",{exact:true}).click();
  });
});
test("手机案场以书面回执确认代理锁房",async({browser})=>{
  test.setTimeout(70000);
  await mobile(browser,"nav_site","锁房与代理回执",async (page,paths)=>{
    const card=page.locator(".trade-card").filter({hasText:"等案场回执"}).first();
    await card.getByText("查看单据并办理",{exact:true}).click();
    await card.getByText("登记案场确认",{exact:true}).click();
    await card.locator("textarea").fill("现场经办王敏，书面回执 PW-SITE-008");
    await card.getByText("提交确认回执",{exact:true}).click();
    const done=page.locator(".trade-card").filter({hasText:"已确认"}).first();
    await done.getByText("查看单据并办理",{exact:true}).click();
    await expect(done.getByText(/案场依据\s+现场经办王敏，书面回执 PW-SITE-008/)).toBeVisible();
    expect(paths.filter(p=>/\/(quotes|orders|orphan-deals)$/.test(p))).toEqual([]);
  });
});
