import {devices,expect,test,type Page} from "@playwright/test";
import {resolve} from "node:path";
import {loginRequest,submitMobileLogin} from "./estate-test-login";

test.use({channel:"chrome",trace:"off"});
test.skip(!process.env.E2E_NAV_PASSWORD,"需要隔离的房产租户");

async function chooseMobileStart(page:Page) {
  const field=page.locator(".plan-start");
  await field.click();
  await page.locator(".uni-picker-action-confirm:visible").click();
  const initial=(await field.innerText()).match(/(\d{2}):(\d{2})/);
  if(!initial)throw new Error("手机开始时间未回填");
  await field.click();
  const columns=page.locator(".uni-picker-content:visible uni-picker-view-column");
  for(const [index,from,to] of [[0,Number(initial[1]),16],[1,Number(initial[2]),0]]) {
    await columns.nth(index).hover();
    for(let n=0;n<Math.abs(to-from);n++){
      await page.mouse.wheel(0,to>from?80:-80);
      await page.evaluate(()=>new Promise<void>(done=>requestAnimationFrame(()=>done())));
    }
  }
  await page.locator(".uni-picker-action-confirm:visible").click();
}

test("个人计划的指定时间在电脑和手机同步，不指定时间保留日期",async({page,browser},info)=>{
  test.setTimeout(120000);
  const session=await (await loginRequest(page,"nav_advisor")).json();
  expect(session.success,session.message).toBe(true);
  const headers={Authorization:"Bearer "+session.data.accessToken};
  await page.goto("/");
  await page.evaluate(({accessToken,refreshToken})=>{
    localStorage.setItem("sb-access-token",accessToken);localStorage.setItem("sb-refresh-token",refreshToken);
  },session.data);
  await page.goto("/apps/real_estate/work/today");
  const looseTitle="整理 09:45 场次的户型资料",slotTitle="与案场核对交付标准",phoneTitle="与业主确认维修方案";
  const form=page.getByRole("dialog",{name:"加个人计划"});
  async function openPlan(title:string){
    await page.getByRole("button",{name:"加个人计划"}).click();
    await expect(form.getByLabel("不指定时间",{exact:true})).toBeChecked();
    await form.getByPlaceholder("输入计划或回电事项").fill(title);
  }
  async function savePc(title:string){
    const response=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/real-estate/work-plans" && r.request().method()==="POST");
    await form.getByRole("button",{name:"添加计划"}).click();
    expect((await response).ok()).toBe(true);await expect(form).toBeHidden();
    const result=await (await page.request.get("/api/real-estate/work-plans",{headers})).json();
    expect(result.success,result.message).toBe(true);
    const items=result.data.filter((plan:{title:string})=>plan.title===title);
    expect(items).toHaveLength(1);
    return items[0] as {id:number;planDate:string;allDay:boolean;scheduledStartAt?:string;scheduledEndAt?:string};
  }
  await openPlan(looseTitle);await expect(form.locator('input[type=time][aria-label="开始时间"]')).toHaveCount(0);
  const loose=await savePc(looseTitle);
  expect(loose.allDay).toBe(true);expect(loose.scheduledStartAt ?? null).toBeNull();expect(loose.scheduledEndAt ?? null).toBeNull();
  await openPlan(slotTitle);await form.getByLabel("指定时间",{exact:true}).check();
  const save=form.getByRole("button",{name:"添加计划"});
  await save.click();await expect(form.getByRole("alert")).toHaveText("请选择开始时间");
  await form.locator('input[type=time][aria-label="开始时间"]').fill("16:00");
  const end=form.locator('input[type=time][aria-label="结束时间（选填）"]');
  await end.fill("15:45");await save.click();await expect(form.getByRole("alert")).toHaveText("结束时间须晚于开始时间");
  await end.fill("16:45");const booked=await savePc(slotTitle);expect(booked.allDay).toBe(false);
  expect(booked.scheduledStartAt).toContain(booked.planDate+"T16:00");expect(booked.scheduledEndAt).toContain(booked.planDate+"T16:45");
  const pcRow=(title:string)=>page.locator(".re-agenda-row").filter({hasText:title});
  await page.reload();await expect(pcRow(slotTitle)).toContainText("16:00–16:45");
  const {preview}=await import("vite");
  const h5=await preview({root:resolve("../mobile"),configFile:false,build:{outDir:process.env.E2E_H5_BUILD_DIR || "dist/build/h5"},
    preview:{host:"127.0.0.1",port:0,proxy:{"/api":{target:process.env.E2E_BASE_URL!,changeOrigin:true}}}});
  const address=h5.httpServer.address();if(!address || typeof address==="string")throw new Error("手机服务未监听");
  const ctx=await browser.newContext({...devices["Pixel 7"],locale:"zh-CN",timezoneId:"Asia/Shanghai"});
  const phone=await ctx.newPage();
  try {
    await phone.goto("http://127.0.0.1:"+address.port+"/?tenantCode=nav_demo#/pages/login/login?tenantCode=nav_demo");
    await phone.locator(".input-cell uni-input input").nth(0).fill("nav_advisor");await phone.locator(".input-cell uni-input input").nth(1).fill(process.env.E2E_NAV_PASSWORD!);
    await submitMobileLogin(phone);await phone.getByText("今日工作",{exact:true}).first().click();
    const mobilePlan=(title:string)=>phone.locator(".re-card").filter({has:phone.locator(".re-card-title").filter({hasText:title})});
    await expect(mobilePlan(slotTitle).locator(".re-time-badge")).toHaveText("16:00–16:45 · 个人计划");
    await phone.reload();await expect(mobilePlan(slotTitle)).toHaveCount(1);
    await expect(mobilePlan(looseTitle).locator(".re-time-badge")).toHaveText("个人计划");
    await phone.getByText("加计划",{exact:true}).click();
    const sheet=phone.locator(".re-sheet-body");
    await sheet.locator("uni-input input").fill(phoneTitle);await sheet.getByText("指定时间",{exact:true}).click();
    await sheet.getByText("添加计划",{exact:true}).click();await expect(sheet.getByText("请选择开始时间",{exact:true})).toBeVisible();
    await chooseMobileStart(phone);await expect(sheet.locator(".plan-start")).toContainText("16:00");
    await sheet.locator(".plan-end").click();await phone.locator(".uni-picker-action-confirm:visible").click();
    await sheet.getByText("添加计划",{exact:true}).click();await expect(sheet.getByText("结束时间须晚于开始时间")).toBeVisible();
    await sheet.getByText("清除",{exact:true}).click();await sheet.getByText("添加计划",{exact:true}).click();
    await expect(sheet).toHaveCount(0);await phone.reload();await expect(mobilePlan(phoneTitle).locator(".re-time-badge")).toHaveText("16:00 · 个人计划");
    await mobilePlan(slotTitle).scrollIntoViewIfNeeded();
    await phone.screenshot({path:info.outputPath("h5-personal-plan.png"),scale:"css"});
  } finally {await ctx.close();await new Promise<void>(ok=>h5.httpServer.close(()=>ok()));}
  await page.reload();await expect(pcRow(phoneTitle)).toContainText("16:00 · 个人计划");
  const plans=await (await page.request.get("/api/real-estate/work-plans",{headers,params:{date:booked.planDate}})).json();
  expect(plans.success,plans.message).toBe(true);
  type Plan={id:number;title:string;scheduledStartAt?:string;scheduledEndAt?:string;allDay:boolean};
  const rows=plans.data as Plan[];
  expect(rows.filter(r=>r.title===looseTitle).map(r=>r.id)).toEqual([loose.id]);
  expect(rows.filter(r=>r.title===slotTitle).map(r=>r.id)).toEqual([booked.id]);
  const phoneRows=rows.filter(r=>r.title===phoneTitle);
  expect(phoneRows).toHaveLength(1);expect(phoneRows[0].allDay).toBe(false);
  expect(phoneRows[0].scheduledStartAt).toContain(booked.planDate+"T16:00");expect(phoneRows[0].scheduledEndAt ?? null).toBeNull();
  await page.screenshot({path:info.outputPath("pc-personal-plan.png")});
  async function apiCreate(timing:Record<string,unknown>){
    return (await page.request.post("/api/real-estate/work-plans",{headers,data:{title:"校验旧端日期与无效时段",planDate:booked.planDate,...timing}})).json();
  }
  for(const input of [{allDay:false},{scheduledEndAt:booked.planDate+"T14:00:00"},
    {scheduledStartAt:booked.planDate+"T15:00:00",scheduledEndAt:booked.planDate+"T14:00:00"},
    {allDay:true,scheduledStartAt:booked.planDate+"T15:00:00"}]){
    const rejected=await apiCreate(input);expect(rejected.success).toBe(false);expect(rejected.code).toBe("WORK_PLAN_TIME");
  }
  expect((await apiCreate({})).success).toBe(true);
});
