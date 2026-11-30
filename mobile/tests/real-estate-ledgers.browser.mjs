import assert from "node:assert/strict";
import {after,before,test} from "node:test";
import {createRequire} from "node:module";
import {randomUUID} from "node:crypto";

const {chromium,expect}=createRequire(new URL("../../web/package.json",import.meta.url))("@playwright/test");
const origin=process.env.E2E_MOBILE_QA_URL;
const password=process.env.E2E_NAV_PASSWORD;
const projectId=Number(process.env.E2E_MOBILE_QA_PROJECT_ID);
const enabled=Boolean(origin && password);
let browser;
before(async()=>{
  if(!enabled)return;
  const target=new URL(origin);
  assert.ok(["localhost","127.0.0.1"].includes(target.hostname) && !["5173","5174","9527","9528","8080","18082"].includes(target.port),"Use the isolated nav_demo H5 fixture");
  browser=await chromium.launch();
});
after(async()=>{await browser?.close();});
async function openRole(user,entry,direct=false){
  const context=await browser.newContext({viewport:{width:412,height:880},hasTouch:true});
  try{
    const page=await context.newPage();
    const route="/pages/real-estate/"+entry;
    const start=direct?route:"/pages/login/login?tenantCode=nav_demo&returnTo="+encodeURIComponent(route);
    await page.goto(origin+"/?tenantCode=nav_demo#"+start);
    const login=page.locator(".input-cell input");
    await login.nth(0).fill(user);await login.nth(1).fill(password);
    await page.locator(".login-submit-btn").click();
    await page.waitForURL(u=>!u.hash.includes("/login"));
    return page;
  }catch(error){await context.close();throw error;}
}
async function asUser(user,entry,run){
  const page=await openRole(user,entry);
  try{await run(page);}finally{await page.context().close();}
}
function button(where,label){return where.getByText(label,{exact:true}).last();}
function field(form,name){return form.locator(".field").filter({has:form.page().locator(":scope > uni-text").filter({hasText:name})}).first();}
async function option(form,name,match){
  await expect(form.getByText("正在读取可办理的业务单据…",{exact:true})).toHaveCount(0);
  const f=field(form,name);await f.locator(".choice").click();await f.locator(".form-option").filter({hasText:match}).first().click();
}
function input(parent,label){return parent.locator("uni-input[aria-label='"+label+"'] input, input[aria-label='"+label+"']").last();}

test("案场从旧地图书签进入相应项目周边，顾问只读", {skip:!enabled || !Number.isSafeInteger(projectId) || projectId<=0}, async()=>{
  const url="projects?domain=projects&page=map&recordId="+projectId;
  for(const [user,write] of [["nav_site",true],["nav_advisor",false]]){
    await asUser(user,url,async page=>{
      const panel=page.locator(".project-atlas:visible .nearby");
      await expect(panel).toBeVisible();
      await expect(page).toHaveURL(/page=list.*mapTab=nearby/);
      const selected=new URLSearchParams(new URL(page.url()).hash.split("?")[1]);
      assert.equal(selected.get("mapFocus"),String(projectId));
      await expect(panel.getByText("新增周边点位",{exact:true})).toHaveCount(write?1:0);
      await page.reload();await expect(panel).toBeVisible();
    });
  }
});

test("出纳从手机收款台账登记原单，并在刷新后见凭证", {skip:!enabled}, async()=>{
  await asUser("nav_cashier","queue?domain=funds&page=receipts",async page=>{
    const ledger=page.locator(".work-page:visible");
    await expect(ledger).toContainText("PW-IN");
    await button(ledger,"登记收款凭证").click();
    const form=ledger.locator(".editor"),voucher="H5-"+randomUUID().slice(0,12);
    await option(form,"成交单","PW-ORDER");await option(form,"收款性质","自销房款");
    await input(form,"金额（元）").fill("28");await input(form,"银行流水或凭证号").fill(voucher);
    await option(form,"收款渠道","银行转账");await button(form,"确认保存").click();
    const row=ledger.locator(".work-row").filter({hasText:voucher});await expect(row).toContainText("28");
    await page.reload();await expect(row).toContainText("PW-ORDER");
  });
});

test("手机成交认领按门店核准、退回补证并裁剪私密机会", {skip:!enabled,timeout:120000}, async()=>{
  const entry="trade?domain=contracts&page=claims&tab=orphan";
  const [advisor,manager,east]=await Promise.all(["nav_advisor","nav_manager","nav_east_manager"].map(user=>openRole(user,entry)));
  const suffix=randomUUID().slice(0,8);
  const publicName="归属验收家庭"+suffix,privateName="私密验收家庭"+suffix;
  async function api(page,path,data) {
    const token=await page.evaluate(()=>localStorage.getItem("sb_access_token"));
    const response=await page.request.fetch(origin+"/api/real-estate/"+path,{
      method:data===undefined?"GET":"POST",headers:{Authorization:"Bearer "+token},data
    });
    const body=await response.json();assert.equal(body.success,true,body.message);return body.data;
  }
  async function show(page,id,opportunityId){
    await page.goto(origin+"/#/pages/real-estate/"+entry+"&recordId="+id+(opportunityId?"&opportunityId="+opportunityId:""));
    await page.reload();
    const card=page.locator(".trade-card:visible");
    await expect(card.locator(".orphan-claim")).toBeVisible();return card;
  }
  async function claim(card,name,note,renew=false){
    await expect(card.locator(".choice-value")).toContainText(name);
    const input=card.locator("textarea");await expect(input).toHaveValue("");
    await input.fill(note);await button(card,renew?"重新提交认领":"提交成交认领").click();
    await expect(card).toContainText("待核准");await expect(card).toContainText(note);
    await expect(button(card,"核准归属")).toHaveCount(0);
  }
  async function review(card,approve) {
    await button(card,approve?"核准归属":"退回补证").click();
    const dialog=card.page().locator("uni-modal");await expect(dialog).toBeVisible();
    await button(dialog,approve?"确认核准":"确认退回").click();
    await expect(card).toContainText(approve?"已核准":"已退回，可补证重领");
    await expect(button(card,"核准归属")).toHaveCount(0);
  }
  async function restricted(page,id,canReview,hidden){
    const card=await show(page,id);
    await expect(card).toContainText("当前岗位仅可查看成交摘要");
    await expect(button(card,"核准归属")).toHaveCount(canReview?1:0);
    for(const value of hidden)await expect(card).not.toContainText(value);
    const [raw]=await api(page,"orphan-deals?recordId="+id);
    assert.equal(raw.canReview,canReview);
    for(const field of ["claimOpportunityId","claimUserId","claimEvidence","approvedBy"])assert.equal(raw[field]??null,null,field);
    return card;
  }
  try{
    const [project]=await api(manager,"projects?keyword="+encodeURIComponent("浏览器资金测试项目"));
    const register=kind=>api(manager,"orphan-deals",{projectId:project.id,externalDealRef:"H5-"+kind+"-"+suffix,unitLabel:"三栋902",buyerMaskedName:"许女士",dealAmount:860000});
    const opportunity=(name,scope)=>api(advisor,"opportunities",{title:name,visibilityScope:scope,customerSalutation:"许女士",sourceType:"SELF_DEVELOPED"});
    const deal=await register("OPEN"),customer=await opportunity(publicName,"PUBLIC");
    const first="带看签收单"+suffix,second="补充案场回执"+suffix;
    await claim(await show(advisor,deal.id,customer.id),publicName,first);
    await restricted(east,deal.id,false,[publicName,first]);
    let card=await show(manager,deal.id);await expect(card).toContainText(first);await review(card,false);
    const returned=await show(advisor,deal.id);
    await expect(returned).toContainText("上次认领佐证");await claim(returned,publicName,second,true);
    card=await show(manager,deal.id);await expect(card).toContainText(second);await review(card,true);
    card=await show(advisor,deal.id);await expect(card).toContainText("已核准");await expect(button(card,"重新提交认领")).toHaveCount(0);
    const [final]=await api(manager,"orphan-deals?recordId="+deal.id);
    assert.equal(final.claimOpportunityId,customer.id);assert.notEqual(final.claimUserId,final.approvedBy);assert.equal(final.claimEvidence,second);
    const privateDeal=await register("PRIVATE"),privateCustomer=await opportunity(privateName,"SUMMARY_ONLY");
    const privateNote="客户授权私密说明"+suffix;
    await claim(await show(advisor,privateDeal.id,privateCustomer.id),privateName,privateNote);
    await restricted(east,privateDeal.id,false,[privateName,privateNote]);
    const localSummary=await restricted(manager,privateDeal.id,true,[privateName,privateNote]);await review(localSummary,true);
    await restricted(manager,privateDeal.id,false,[privateName,privateNote]);
    card=await show(advisor,privateDeal.id);await expect(card).toContainText(privateNote);await expect(card).toContainText("已核准");
    const reopened=await openRole("nav_advisor",entry+"&recordId="+privateDeal.id,true);
    try {await expect(reopened.locator(".trade-card:visible")).toContainText(privateNote);await expect(reopened).toHaveURL(new RegExp("recordId="+privateDeal.id));}
    finally{await reopened.context().close();}
  }finally{await Promise.all([advisor,manager,east].map(page=>page.context().close()));}
});
