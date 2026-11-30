import { setTimeout as wait } from "node:timers/promises";
import type { Page } from "@playwright/test";

/** Several independent job accounts share one browser runner's IP and the real login limit. */
async function respectLoginLimit<T extends {headers():Record<string,string>}>(attempt:()=>Promise<T>) {
  const response=await attempt();
  const retry=Number(response.headers()["retry-after"]);
  if (!Number.isFinite(retry) || retry<=0 || retry>60) return response;
  await wait(retry*1000+100);
  return attempt();
}

export function loginRequest(page:Page,username:string) {
  return respectLoginLimit(()=>page.request.post("/api/auth/login",{
    data:{tenantCode:"nav_demo",username,password:process.env.E2E_NAV_PASSWORD}
  }));
}

export function submitMobileLogin(page:Page) {
  return respectLoginLimit(async()=>{
    const response=page.waitForResponse(r=>r.request().method()==="POST" && new URL(r.url()).pathname==="/api/auth/login");
    await page.locator(".login-submit-btn").click();
    return response;
  });
}
