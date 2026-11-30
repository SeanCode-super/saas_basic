import {expect,test,devices} from "@playwright/test";
import {resolve} from "node:path";
import {loginRequest,submitMobileLogin} from "./estate-test-login";

test.use({channel:"chrome",trace:"off"});
test.skip(!process.env.E2E_NAV_PASSWORD,"需要隔离的房产租户");

test("顾问登记两次邀约，电脑确认带看、手机婉拒回访，刷新日程不重复",async({page,browser},testInfo)=>{
  test.setTimeout(150000);
  const session=await (await loginRequest(page,"nav_advisor")).json();
  expect(session.success).toBe(true);
  const token=String(session.data.accessToken);
  const headers={Authorization:"Bearer "+token};
  const acceptedTitle="周女士 · 改善三房", declinedTitle="梁先生 · 首套住房";
  async function customer(name:string,title:string,key:string){
    const response=await page.request.post("/api/real-estate/opportunities",{headers:{...headers,"Idempotency-Key":key},
      data:{customerSalutation:name,title,sourceType:"SELF_DEVELOPED",budgetMax:2000000}});
    const result=await response.json();expect(result.success,result.message).toBe(true);return result.data;
  }
  const yes=await customer("周女士",acceptedTitle,"reply-pc-family");
  const no=await customer("梁先生",declinedTitle,"reply-h5-family");
  await page.goto("/");
  await page.evaluate(({accessToken,refreshToken})=>{
    localStorage.setItem("sb-access-token",accessToken);localStorage.setItem("sb-refresh-token",refreshToken);
  },{accessToken:token,refreshToken:session.data.refreshToken});
  await page.goto("/apps/real_estate/work/today");
  await page.getByRole("button",{name:"明天",exact:true}).click();
  async function invite(title:string,purpose:string){
    await page.getByRole("button",{name:"约带看",exact:true}).click();
    const form=page.getByRole("dialog",{name:"约带看",exact:true});
    await form.locator(".el-select").first().click();
    await page.getByRole("option").filter({hasText:title}).click();
    await form.locator("textarea").fill(purpose);
    await form.getByText("客户已约好",{exact:true}).click();
    await expect(form.locator(".el-checkbox input")).not.toBeChecked();
    const created=page.waitForResponse(r=>r.request().method()==="POST" && new URL(r.url()).pathname==="/api/real-estate/invitations");
    await form.getByRole("button",{name:"保存带看"}).click();
    expect((await created).ok()).toBe(true);await expect(form).toBeHidden();
  }
  await invite(acceptedTitle,"核实三房通风与车位距离");await invite(declinedTitle,"确认首次看房时间");
  await page.goto("/apps/real_estate/visits/invitations");
  const accepted=page.locator(".el-table__body tr").filter({hasText:acceptedTitle});
  const declined=page.locator(".el-table__body tr").filter({hasText:declinedTitle});
  await expect(accepted.getByText("登记客户回复")).toBeVisible();await expect(declined.getByText("登记客户回复")).toBeVisible();
  await accepted.getByText("登记客户回复").click();const reply=page.getByRole("dialog",{name:"登记客户回复"});
  await reply.locator("textarea").fill("夫妻两人将按约到场");await reply.getByRole("button",{name:"保存回复"}).click();
  await expect(accepted).toContainText("夫妻两人将按约到场");await expect(accepted.getByText("登记客户回复")).toHaveCount(0);
  const {preview}=await import("vite");
  const h5=await preview({root:resolve("../mobile"),configFile:false,build:{outDir:process.env.E2E_H5_BUILD_DIR || "dist/build/h5"},
    preview:{host:"127.0.0.1",port:0,proxy:{"/api":{target:process.env.E2E_BASE_URL!,changeOrigin:true}}}});
  const address=h5.httpServer.address();if(!address || typeof address==="string")throw new Error("手机服务未监听");
  const ctx=await browser.newContext({...devices["Pixel 7"],locale:"zh-CN",timezoneId:"Asia/Shanghai"});
  const phone=await ctx.newPage();phone.setDefaultTimeout(12000);let contactDay="",contactTime="";
  try{
    await phone.goto("http://127.0.0.1:"+address.port+"/?tenantCode=nav_demo#/pages/login/login?tenantCode=nav_demo");
    await phone.locator(".input-cell uni-input input").nth(0).fill("nav_advisor");
    await phone.locator(".input-cell uni-input input").nth(1).fill(process.env.E2E_NAV_PASSWORD!);await submitMobileLogin(phone);
    await phone.getByText("房产业务",{exact:true}).first().click();
    await phone.locator(".estate-directory:visible uni-input input").fill("邀约与回访");await phone.locator(".estate-directory:visible .domain-page").filter({hasText:"邀约与回访"}).click();
    const mobileRow=phone.locator(".work-row").filter({hasText:declinedTitle});
    await mobileRow.getByText("登记客户回复").click();await mobileRow.getByText("婉拒邀约").click();
    const fields=mobileRow.locator(".invite-reply");await fields.locator("textarea").fill("周末临时加班，约下次电话沟通");
    async function chooseDefault(label:string){
      await fields.getByText(label,{exact:true}).click();
      await phone.locator(".uni-picker-action-confirm:visible").first().click();
    }
    await chooseDefault("下次联系日期（选填）");await chooseDefault("选择联系时间");
    const chosenTime=fields.locator("uni-picker").nth(1);
    const [hour,minute]=(await chosenTime.innerText()).trim().split(":").map(Number);
    await chosenTime.click();
    const columns=phone.locator(".uni-picker-content:visible uni-picker-view-column");
    async function setWheel(column:number,from:number,to:number){
      await columns.nth(column).hover();
      for(let n=0;n<Math.abs(to-from);n++){
        await phone.mouse.wheel(0,to>from?80:-80);
        await phone.evaluate(()=>new Promise<void>(done=>requestAnimationFrame(()=>done())));
      }
    }
    await setWheel(0,hour,16);await setWheel(1,minute,30);
    await phone.locator(".uni-picker-action-confirm:visible").first().click();
    contactDay=(await fields.locator("uni-picker").nth(0).innerText()).trim();contactTime=(await fields.locator("uni-picker").nth(1).innerText()).trim();
    expect(contactDay).toMatch(/^\d{4}-\d{2}-\d{2}$/);expect(contactTime).toBe("16:30");
    await fields.getByText("保存回复").click();await expect(mobileRow).toContainText("周末临时加班，约下次电话沟通");
    await phone.reload();await expect(mobileRow).toContainText(contactDay);await expect(mobileRow.getByText("登记客户回复")).toHaveCount(0);
    await mobileRow.scrollIntoViewIfNeeded();await phone.screenshot({path:testInfo.outputPath("h5-invitation-reply.png"),scale:"css"});
    await phone.locator(".estate-navbar:visible").getByText("全部业务",{exact:true}).click();
    const directory=phone.locator(".estate-directory:visible");
    await directory.locator("input").fill("今日工作");
    await directory.locator(".domain-page").getByText("今日工作",{exact:true}).click();
    const mobileCallback=phone.locator(".re-card").filter({hasText:"回电确认下次带看 · "+declinedTitle});
    await expect(mobileCallback).toHaveCount(1);await expect(mobileCallback).toContainText(contactTime);
    const homeInbox=phone.locator(".mobile-inbox");
    await expect(homeInbox.locator(".inbox-row").filter({hasText:yes.opportunityCode})).toContainText("标为已读");
    await expect(homeInbox).not.toContainText("周女士");
    await phone.locator(".estate-navbar:visible").getByText("全部业务",{exact:true}).click();
    await phone.locator(".estate-directory:visible uni-input input").fill("消息提醒");
    await phone.locator(".estate-directory:visible .domain-page").filter({hasText:"消息提醒"}).click();
    const mobileInbox=phone.locator(".mobile-inbox");
    const firstReminder=mobileInbox.locator(".inbox-row").filter({hasText:yes.opportunityCode});
    const secondReminder=mobileInbox.locator(".inbox-row").filter({hasText:no.opportunityCode});
    await expect(firstReminder.getByText("未读",{exact:true})).toBeVisible();
    await expect(secondReminder.getByText("未读",{exact:true})).toBeVisible();
    const phoneClock=await phone.evaluate(()=>new Date().toLocaleDateString("en-CA"));
    await expect(firstReminder.locator(".date")).toContainText(phoneClock);
    await phone.screenshot({path:testInfo.outputPath("h5-reminder-inbox.png"),scale:"css"});
    await secondReminder.getByText("查看客户",{exact:true}).click();
    await expect(phone).toHaveURL(new RegExp("recordId="+no.id+"(?:&|$)"));
    await phone.reload();await expect(phone.locator(".re-detail-title")).toContainText(declinedTitle);
    await expect(phone.locator(".re-detail-title")).toBeInViewport();await expect(phone.locator(".re-search-row")).toHaveCount(0);
    await phone.locator(".estate-navbar:visible").getByText("全部业务",{exact:true}).click();
    await phone.locator(".estate-directory:visible uni-input input").fill("消息提醒");await phone.locator(".estate-directory:visible .domain-page").filter({hasText:"消息提醒"}).click();
    await firstReminder.getByText("标为已读",{exact:true}).click();
    await expect(firstReminder).toHaveCount(0);await expect(secondReminder.getByText("未读",{exact:true})).toBeVisible();
    await phone.reload();await expect(secondReminder).toBeVisible();await expect(firstReminder).toHaveCount(0);
  }catch(e){await phone.screenshot({path:testInfo.outputPath("h5-invitation-failure.png")}).catch(()=>{});throw e;}
  finally{await ctx.close();await new Promise<void>(ok=>h5.httpServer.close(()=>ok()));}
  await page.reload();await expect(declined).toContainText(contactTime);await expect(declined).toContainText("周末临时加班，约下次电话沟通");
  await expect(accepted.getByText("登记客户回复")).toHaveCount(0);await expect(declined.getByText("登记客户回复")).toHaveCount(0);
  const queue=await (await page.request.get("/api/real-estate/work-pages/visits/invitations",{headers})).json();
  expect(queue.success,queue.message).toBe(true);
  const answers=[
    {opportunityId:yes.id,status:"ACCEPTED",decisionReason:"夫妻两人将按约到场"},
    {opportunityId:no.id,status:"DECLINED",decisionReason:"周末临时加班，约下次电话沟通",nextContactAt:contactDay+"T"+contactTime+":00"}
  ];
  for(const {opportunityId,...data} of answers){
    const row=queue.data.rows.find((r:{opportunityId:number})=>r.opportunityId===opportunityId);
    expect(row?.status).toBe(data.status);
    const retry=await page.request.post("/api/real-estate/invitations/"+row.id+"/respond",{headers:{...headers,"Idempotency-Key":"invite-"+row.id+"-"+data.status},data});
    const response=await retry.json();expect(response.success,response.message).toBe(true);
  }
  async function businessList(path:string,params:Record<string,string>){const r=await page.request.get("/api/real-estate/"+path,{headers,params});const b=await r.json();expect(b.success,b.message).toBe(true);return b.data as Record<string,unknown>[];}
  const start=new Date(contactDay+"T12:00:00"),end=new Date(start);end.setDate(end.getDate()+3);const endDate=end.toLocaleDateString("en-CA");
  const period={startDate:contactDay,endDate};
  const visits=await businessList("visits/range",{...period,scope:"MY"});
  expect(visits.filter(v=>v.opportunityId===yes.id)).toHaveLength(1);expect(visits.filter(v=>v.opportunityId===no.id)).toHaveLength(0);
  const plans=await businessList("work-plans",{date:contactDay,endDate});const callbacks=plans.filter(v=>v.opportunityId===no.id && v.taskType==="CALL_BACK");expect(callbacks).toHaveLength(1);
  expect(String(callbacks[0].scheduledStartAt)).toContain(contactDay+"T"+contactTime);
  await page.goto("/apps/real_estate/work/today");await page.getByRole("button",{name:"今天",exact:true}).click();
  const callback=page.locator(".re-agenda-row").filter({hasText:"回电确认下次带看 · "+declinedTitle});
  await expect(callback).toHaveCount(1);await expect(callback).toContainText(contactTime);
  await page.getByRole("button",{name:"加个人计划"}).click();
  const personal=page.getByRole("dialog",{name:"加个人计划"});await personal.getByPlaceholder("输入计划或回电事项").fill("给周女士整理明日看房的停车路线");
  await personal.getByRole("button",{name:"添加计划"}).click();await expect(personal).toBeHidden();
  await expect(page.locator(".re-agenda-row").first()).toContainText(contactTime);
  await expect(page.locator(".re-agenda-row").nth(1)).toContainText("给周女士整理明日看房的停车路线");
  const inbox=page.locator(".re-inbox");
  const unread=inbox.locator(".inbox-row").filter({hasText:no.opportunityCode});
  const read=inbox.locator(".inbox-row").filter({hasText:yes.opportunityCode});
  await expect(unread.getByText("未读",{exact:true})).toBeVisible();await expect(read).toHaveCount(0);
  await inbox.getByRole("checkbox",{name:"只看未读"}).click();
  await expect(read.getByText("已读",{exact:true})).toBeVisible();await expect(read.getByRole("button",{name:"标为已读"})).toHaveCount(0);
  await expect(inbox).not.toContainText("梁先生");
  await page.screenshot({path:testInfo.outputPath("advisor-workday.png")});
  await unread.getByRole("button",{name:"查看客户"}).click();
  await expect(page).toHaveURL(new RegExp("/customers/opportunities/"+no.id+"$"));
  await page.reload();await expect(page.getByRole("dialog",{name:"客户档案工作台 · "+declinedTitle})).toBeVisible();
  await page.goto("/apps/real_estate/work/notifications");
  await unread.getByRole("button",{name:"标为已读"}).click();await expect(unread).toHaveCount(0);
  await page.reload();await expect(inbox).toContainText("没有未读提醒");
  const messages=await businessList("notifications",{});
  expect(messages.filter(m=>m.readFlag===true && (m.opportunityId===yes.id || m.opportunityId===no.id) && m.eventType==="RE_OPPORTUNITY_CREATED")).toHaveLength(2);
});
