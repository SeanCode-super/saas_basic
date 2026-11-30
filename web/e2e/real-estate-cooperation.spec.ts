import { expect, test, type Page } from "@playwright/test";
import {loginRequest} from "./estate-test-login";

test.use({ channel:"chrome", trace:"off" });
test.skip(!process.env.E2E_NAV_PASSWORD,"Uses the disposable real estate browser tenant");

async function signIn(page:Page, username:string, leaf:string) {
  const reply=await loginRequest(page,username);
  const {data,message}=await reply.json();
  expect(data?.accessToken,message).toBeTruthy();
  await page.goto("/");
  await page.evaluate(session=>{
    localStorage.setItem("sb-access-token",session.accessToken);
    if(session.refreshToken) localStorage.setItem("sb-refresh-token",session.refreshToken);
  },{accessToken:data.accessToken,refreshToken:data.refreshToken});
  await page.goto("/apps/real_estate/"+leaf);
  await expect(page.locator(".estate-job-context")).toBeVisible();
}
test("店长发起跨店联卖，对方顾问确认同意后刷新仍为合作中",async ({browser,page})=>{
  await signIn(page,"nav_manager","team/cooperation");
  await page.getByRole("button",{name:"发起联卖"}).click();
  const form=page.getByRole("dialog",{name:"发起跨店联卖协作"});
  await form.locator(".el-select").first().click();
  await page.getByRole("option",{name:/浏览器跨店家庭/}).click();
  await form.locator(".el-select").nth(1).click();
  await page.getByRole("option",{name:/西店.*nav_advisor/}).click();
  await form.getByRole("button",{name:"发起协作"}).click();
  await expect(page.getByText("待对方确认",{exact:true})).toBeVisible();
  await expect(page.getByRole("button",{name:"同意合作"})).toHaveCount(0);
  const context=await browser.newContext({baseURL:process.env.E2E_BASE_URL});
  try {
    const partner=await context.newPage();
    await signIn(partner,"nav_advisor","team/cooperation");
    await partner.getByRole("button",{name:"同意合作"}).click();
    const confirm=partner.getByRole("dialog",{name:"同意合作"});
    await confirm.locator("input").fill("接受本次跨店约定");
    await confirm.locator("button.el-button--primary").click();
    await expect(partner.getByText("合作中",{exact:true})).toBeVisible();
    await page.reload();
    await expect(page.getByText("合作中",{exact:true})).toBeVisible();
  } finally {await context.close();}
});
test("复核员核准退款后，出纳登记实际流水，已付款凭证无法再次发放",async ({browser,page})=>{
  await signIn(page,"nav_reviewer","funds/invoices");
  let row=page.getByRole("row").filter({hasText:"PW-RF"});
  await expect(row.getByRole("button",{name:"登记实际收付款"})).toHaveCount(0);
  await row.getByRole("button",{name:"复核通过"}).click();
  await page.locator(".el-message-box button.el-button--primary").click();
  await expect(row).toContainText("已确认");
  const context=await browser.newContext({baseURL:process.env.E2E_BASE_URL});
  try {
    const cashier=await context.newPage();
    await signIn(cashier,"nav_cashier","funds/invoices");
    row=cashier.getByRole("row").filter({hasText:"PW-RF"});
    await row.getByRole("button",{name:"登记实际收付款"}).click();
    const modal=cashier.getByRole("dialog",{name:"登记实际收付款"});
    await modal.locator("input").fill("BANK-PW-REFUND");
    await modal.getByRole("button",{name:"确认保存"}).click();
    await expect(row).toContainText("已结算");
    await cashier.reload();
    await expect(cashier.getByRole("row").filter({hasText:"BANK-PW-REFUND"})).toContainText("已结算");
    await expect(row.getByRole("button",{name:"登记实际收付款"})).toHaveCount(0);
  } finally {await context.close();}
});
