import {expect,test,type Page} from "@playwright/test";
import {loginRequest} from "./estate-test-login";
test.use({channel:"chrome",trace:"off"});
test.skip(!process.env.E2E_NAV_PASSWORD,"需要真实的独立房产测试租户");
const api="/api/real-estate",base="/apps/real_estate/";
async function session(page:Page,user:string){
  const result=await(await loginRequest(page,user)).json();expect(result.success,result.message).toBe(true);
  await page.goto("/");await page.evaluate(({accessToken,refreshToken})=>{localStorage.setItem("sb-access-token",accessToken);localStorage.setItem("sb-refresh-token",refreshToken);},result.data);
  return {Authorization:"Bearer "+result.data.accessToken};
}
test("从认购台账的有效报价办理，进入买受人和变更，并返回来源成交单",async({page},info)=>{
  test.setTimeout(100000);const headers=await session(page,"nav_manager");
  const create=await(await page.request.post(api+"/projects",{headers,data:{projectCode:"CONTRACT-QA",projectName:"合同台账联测盘",city:"苏州",saleStatus:"ON_SALE",receivingLegalEntity:"测试法人",registration:{createOnly:true,openingUnits:[{buildingCode:"验收栋",roomNo:"803",currency:"CNY",totalPrice:960000},{buildingCode:"验收栋",roomNo:"805",currency:"USD",totalPrice:160000}]}}})).json();expect(create.success,create.message).toBe(true);
  const project=create.data.id;const params={projectId:String(project)};
  const list=await(await page.request.get(api+"/projects/"+project+"/units",{headers})).json();const unit=list.data.find((u:{roomNo:string})=>u.roomNo==="803");
  const opps=await(await page.request.get(api+"/opportunities",{headers,params:{keyword:"浏览器跨店家庭"}})).json();expect(opps.success,opps.message).toBe(true);const opportunityId=opps.data[0].id;
  await page.goto(base+"contracts/orders?projectId="+project+"&opportunityId="+opportunityId);const start=page.getByRole("button",{name:"从报价发起认购"});await start.click();const picker=page.getByRole("dialog",{name:"选择认购报价"});await expect(picker).toContainText("当前范围没有可认购报价");await picker.getByRole("button",{name:"去报价"}).click();
  const quoteForm=page.getByRole("dialog",{name:"创建成交报价单"});await expect(quoteForm).toBeVisible();await expect(quoteForm).toContainText("合同台账联测盘");await quoteForm.getByRole("button",{name:"取消"}).click();
  const quote=await(await page.request.post(api+"/quotes",{headers,data:{opportunityId,unitId:unit.id,discountAmount:0}})).json();expect(quote.success,quote.message).toBe(true);
  await page.getByRole("button",{name:"返回来源台账"}).click();await start.click();await expect(picker).toContainText(unit.unitLabel);await picker.getByRole("button",{name:"按此报价认购"}).click();
  const sub=page.getByRole("dialog",{name:"报价单转正式认购签约"});await sub.getByPlaceholder("姓名",{exact:true}).fill("合同核验买受人");await sub.getByRole("button",{name:"生成认购单与分期计划"}).click();
  await expect(page).toHaveURL(/contracts\/orders\/\d+/);const result=await(await page.request.get(api+"/orders",{headers,params})).json();expect(result.data).toHaveLength(1);const order=result.data[0];expect(order.quoteId).toBe(quote.data.id);
  await start.click();await expect(picker).toContainText("当前范围没有可认购报价");await picker.getByRole("button",{name:"关闭"}).click();
  await page.getByRole("button",{name:"买受人及付款计划"}).click();await expect(page).toHaveURL(new RegExp("contracts/buyers/"+order.id));await expect(page.getByText("分期收款计划",{exact:false}).first()).toBeVisible();await page.reload();await expect(page.getByText("分期收款计划",{exact:false}).first()).toBeVisible();
  await page.getByRole("button",{name:"返回来源台账"}).click();await page.getByRole("button",{name:"办理合同变更"}).click();await expect(page).toHaveURL(new RegExp("contracts/changes/"+order.id));await page.getByRole("button",{name:"申请更名或改付款"}).click();await expect(page.getByRole("dialog")).toContainText("变更");await page.screenshot({path:info.outputPath("pc-contract-change.png")});
  const otherUnit=list.data.find((u:{roomNo:string})=>u.roomNo==="805");const q2=await(await page.request.post(api+"/quotes",{headers,data:{opportunityId,unitId:otherUnit.id,discountAmount:0}})).json();expect(q2.success,q2.message).toBe(true);
  const other=await(await page.request.post(api+"/orders/subscribe",{headers,data:{opportunityId,unitId:otherUnit.id,quoteId:q2.data.id,paymentMethod:"ALL_CASH",buyerInfoJson:JSON.stringify([{name:"分页核验",role:"PRIMARY",sharePct:100}])}})).json();expect(other.success,other.message).toBe(true);
  const orders=async(filter:Record<string,string|number>)=>{const result=await(await page.request.get(api+"/orders",{headers,params:{...params,...filter}})).json();expect(result.success,result.message).toBe(true);return result.data;};
  const first=await orders({size:1,opportunityId}),second=await orders({size:1,opportunityId,beforeId:first[0].id});expect(first.map((o:{id:number})=>o.id)).toEqual([other.data.id]);expect(second.map((o:{id:number})=>o.id)).toEqual([order.id]);
  expect(first[0].unitLabel).toBe(otherUnit.unitLabel);expect(first[0].currency).toBe("USD");
  expect((await orders({orderNo:order.orderNo.slice(0,-3)})).map((o:{id:number})=>o.id)).toEqual([order.id]);expect(await orders({orderNo:"ORD-%"})).toEqual([]);

});

test("案场外部成交按原始台账登记，退回后重新认领并由经理核准",async({page,browser})=>{
  test.setTimeout(120000);
  const manager=await session(page,"nav_manager");const site=await(await loginRequest(page,"nav_site")).json();expect(site.success,site.message).toBe(true);
  const east=await(await loginRequest(page,"nav_east_manager")).json();expect(east.success,east.message).toBe(true);
  const otherStore={Authorization:"Bearer "+east.data.accessToken};
  const headers={Authorization:"Bearer "+site.data.accessToken};
  const read=async(as:{Authorization:string},id:number)=>{const res=await(await page.request.get(api+"/orphan-deals",{headers:as,params:{recordId:id}})).json();expect(res.success,res.message).toBe(true);expect(res.data).toHaveLength(1);return res.data[0];};
  const checkRedacted=(deal:Record<string,unknown>)=>{for(const field of ["claimOpportunityId","claimUserId","claimEvidence","approvedBy"])expect(deal[field]??null,field).toBeNull();};
  const projects=await(await page.request.get(api+"/projects",{headers,params:{keyword:"浏览器资金测试项目"}})).json();const p=projects.data[0];
  const row=await(await page.request.post(api+"/orphan-deals",{headers,data:{projectId:p.id,externalDealRef:"QA-OUT-129",unitLabel:"现场3栋902",buyerMaskedName:"案先生",dealAmount:1280000}})).json();expect(row.success,row.message).toBe(true);
  const advisor=await browser.newPage({baseURL:process.env.E2E_BASE_URL});
  try{
    const owner=await session(advisor,"nav_advisor");const created=await(await advisor.request.post(api+"/opportunities",{headers:owner,data:{title:"独立认领验收机会",customerSalutation:"许女士",sourceType:"SELF_DEVELOPED"}})).json();expect(created.success,created.message).toBe(true);const opp=created.data;
    const path=base+"contracts/claims/"+row.data.id+"?projectId="+p.id;
    await page.goto(path);await advisor.goto(path+"&opportunityId="+opp.id);
    const ledger=page.locator(".re-opening-page"),own=advisor.locator(".re-opening-page");await expect(ledger).toContainText("QA-OUT-129");
    const claim=async(note:string)=>{await own.getByRole("button",{name:"认领归属"}).click();const form=advisor.getByRole("dialog");await expect(form).toContainText("独立认领验收机会");await expect(form.locator("textarea")).toHaveValue("");await form.locator("textarea").fill(note);await form.getByRole("button",{name:"确认提交认领"}).click();await expect(own).toContainText("待核准");await expect(own.getByRole("button",{name:"核准归属"})).toHaveCount(0);};
    await claim("案场签收单QA-19");
    for(const as of [headers,otherStore]){const exposed=await read(as,row.data.id);expect(exposed.externalDealRef).toBe("QA-OUT-129");expect(exposed.canReview).toBe(false);checkRedacted(exposed);}
    const forbidden=await(await page.request.post(api+"/orphan-deals/"+row.data.id+"/approve",{headers:otherStore,params:{approved:true}})).json();expect(forbidden.success).toBe(false);expect(forbidden.code).toBe("FORBIDDEN");
    const pending=await read(manager,row.data.id);expect(pending.canReview).toBe(true);expect(pending.claimStatus).toBe("CLAIM_PENDING");expect(pending.claimEvidence).toBe("案场签收单QA-19");
    await page.reload();await ledger.getByRole("button",{name:"驳回",exact:true}).click();await page.locator(".el-message-box").getByRole("button",{name:"确认退回"}).click();await expect(ledger).toContainText("已退回");
    await advisor.reload();await claim("补充案场回单QA-20");expect((await read(owner,row.data.id)).approvedBy??null).toBeNull();await page.reload();await ledger.getByRole("button",{name:"核准归属"}).click();await page.locator(".el-message-box").getByRole("button",{name:"确认核准"}).click();await expect(ledger).toContainText("已核准");
    await advisor.reload();await expect(own).toContainText("补充案场回单QA-20");await expect(own.getByRole("button",{name:"认领归属"})).toHaveCount(0);
    const result=await(await page.request.get(api+"/orphan-deals",{headers:manager,params:{recordId:row.data.id}})).json();expect(result.data[0].claimUserId).not.toBe(result.data[0].approvedBy);expect(result.data[0].claimOpportunityId).toBe(opp.id);
    const privateOpp=await(await advisor.request.post(api+"/opportunities",{headers:owner,data:{title:"私密归属权限验收",customerSalutation:"赵先生",sourceType:"SELF_DEVELOPED",visibilityScope:"SUMMARY_ONLY"}})).json();expect(privateOpp.success,privateOpp.message).toBe(true);
    const external=await(await page.request.post(api+"/orphan-deals",{headers,data:{projectId:p.id,externalDealRef:"QA-PRIVATE-137",unitLabel:"现场8栋701",buyerMaskedName:"赵先生",dealAmount:680000}})).json();expect(external.success,external.message).toBe(true);const id=external.data.id;
    const submitted=await(await advisor.request.post(api+"/orphan-deals/"+id+"/claim",{headers:owner,data:{opportunityId:privateOpp.data.id,claimEvidence:"顾问私密备注QA-137"}})).json();expect(submitted.success,submitted.message).toBe(true);
    expect((await read(owner,id)).claimOpportunityId).toBe(privateOpp.data.id);
    const privateSummary=await read(manager,id);expect(privateSummary.canReview).toBe(true);checkRedacted(privateSummary);
    const privateOther=await read(otherStore,id);expect(privateOther.canReview).toBe(false);checkRedacted(privateOther);
    const approved=await(await page.request.post(api+"/orphan-deals/"+id+"/approve",{headers:manager,params:{approved:true}})).json();expect(approved.success,approved.message).toBe(true);expect(approved.data.claimStatus).toBe("APPROVED");checkRedacted(approved.data);
  }finally{await advisor.close();}
});

test("案场从认筹登记到开盘选房，按选中筹号的项目与家庭发起报价",async({page})=>{
  test.setTimeout(90000);const headers=await session(page,"nav_manager");
  const p=await(await page.request.post(api+"/projects",{headers,data:{projectCode:"ONSITE-PW-QA",projectName:"开盘顺位联测盘",city:"苏州",saleStatus:"ON_SALE",registration:{createOnly:true,openingUnits:[{buildingCode:"开盘栋",roomNo:"701",totalPrice:640000}]}}})).json();expect(p.success,p.message).toBe(true);
  const opps=await(await page.request.get(api+"/opportunities",{headers,params:{keyword:"浏览器跨店家庭"}})).json();const opp=opps.data[0];
  const urls="?projectId="+p.data.id+"&opportunityId="+opp.id;
  await page.goto(base+"onsite/registrations"+urls);await page.getByRole("button",{name:"登记认筹筹号"}).click();
  const register=page.getByRole("dialog",{name:"登记开盘认筹号"});await expect(register).toContainText(p.data.projectName);await expect(register).toContainText(opp.title);
  const inputs=register.locator(".el-form-item").filter({hasText:"批次与筹号"}).locator("input");await inputs.nth(0).fill("QA-BATCH-17");await inputs.nth(1).fill("QA-07");await register.getByRole("button",{name:"保存筹号"}).click();
  await page.getByRole("button",{name:"查看开盘顺位"}).click();await expect(page).toHaveURL(/onsite\/opening/);await page.getByRole("button",{name:"发布摇号顺位"}).click();await page.locator(".el-message-box").getByRole("button",{name:/确定|确认/}).click();
  await page.getByRole("button",{name:"限时选房"}).click();const pick=page.getByRole("dialog",{name:"摇号排位限时选房"});await pick.locator(".trade-room-select .el-select__wrapper").click();await page.getByRole("option").filter({hasText:"701"}).click();await pick.getByRole("button",{name:"确认锁定选房"}).click();
  await page.getByRole("button",{name:"为已选房号报价"}).click();const form=page.getByRole("dialog",{name:"创建成交报价单"});await expect(form).toContainText("开盘顺位联测盘");await expect(form).toContainText(opp.title);await expect(form).toContainText("701");
  await form.getByRole("button",{name:"提交报价单"}).click();await expect(form).toBeHidden();const quotes=await(await page.request.get(api+"/quotes",{headers,params:{projectId:p.data.id,opportunityId:opp.id,subscribable:true}})).json();expect(quotes.success,quotes.message).toBe(true);expect(quotes.data).toHaveLength(1);expect(quotes.data[0].unitLabel).toContain("701");
});

test("案场从报备原单进入接待，核对无手机来访后保留现场登记编号",async({page})=>{
  test.setTimeout(60000);const headers=await session(page,"nav_manager");
  const projects=await(await page.request.get(api+"/projects",{headers,params:{keyword:"浏览器资金测试项目"}})).json();const projectId=projects.data[0].id;
  const households=await(await page.request.get(api+"/opportunities",{headers,params:{keyword:"浏览器跨店家庭"}})).json();const opp=households.data[0];
  const tomorrow=new Date();tomorrow.setDate(tomorrow.getDate()+1);const day=tomorrow.toISOString().slice(0,10);
  const result=await(await page.request.post(api+"/filings",{headers,data:{opportunityId:opp.id,projectId,maskedMobile:"无手机号",expectedVisitAt:day+"T11:00:00"}})).json();expect(result.success,result.message).toBe(true);
  await page.goto(base+"onsite/filings/"+result.data.id+"?projectId="+projectId);
  await page.getByRole("button",{name:"查看待核销报备"}).click();await expect(page).toHaveURL(new RegExp("onsite/reception/"+result.data.id));
  await page.getByRole("button",{name:"到场核销",exact:true}).click();const form=page.getByRole("dialog",{name:"办理到场核销"});await expect(form.getByPlaceholder("输入客户出示的核销码")).toHaveValue("");
  await form.getByText("无手机号，现场核对",{exact:true}).click();await form.getByLabel("现场登记编号（选填）").fill("QA-RECEPTION-07");await form.getByRole("button",{name:"确认到场"}).click();await expect(form).toBeHidden();
  const rows=await(await page.request.get(api+"/filings",{headers,params:{recordId:result.data.id}})).json();expect(rows.success,rows.message).toBe(true);expect(rows.data[0].filingStatus).toBe("VERIFIED");expect(rows.data[0].evidenceRef).toBe("QA-RECEPTION-07");
  await page.getByRole("button",{name:"返回来源台账"}).click();await expect(page.getByText("已核销",{exact:true})).toBeVisible();
});
