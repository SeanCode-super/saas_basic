import {expect,test,type Page} from "@playwright/test";
import {loginRequest} from "./estate-test-login";

test.use({channel:"chrome",trace:"off"});
test.skip(!process.env.E2E_NAV_PASSWORD,"需要独立房产测试租户");
const api="/api/real-estate", entry="/apps/real_estate/projects/list";
async function signIn(page:Page,name:string){
  const session=await (await loginRequest(page,name)).json();expect(session.success,session.message).toBe(true);
  await page.goto("/");await page.evaluate(({accessToken,refreshToken})=>{
    localStorage.setItem("sb-access-token",accessToken);localStorage.setItem("sb-refresh-token",refreshToken);
  },session.data);
  return {Authorization:"Bearer "+session.data.accessToken};
}
test("楼盘周边在同一张城市图取点，保留深链、可核对距离和只读权限",async({page},info)=>{
  test.setTimeout(100000);
  const headers=await signIn(page,"nav_site");
  const origin={projectCode:"POI-QA-1",projectName:"周边核验甲",city:"秦皇岛市",district:"海港区",longitude:119.57,latitude:39.94,coordSystem:"WGS84",saleStatus:"ON_SALE",panoramaUrl:"https://example.org/panorama/qa"};
  const saveProject=async(data:object)=>{const body=await(await page.request.post(api+"/projects",{headers,data})).json();expect(body.success,body.message).toBe(true);return body.data.id as number;};
  const id=await saveProject(origin),other=await saveProject({projectCode:"POI-QA-2",projectName:"周边核验乙",city:"秦皇岛市",saleStatus:"ON_SALE"});
  const pois=(p:number)=>api+"/projects/"+p+"/pois";
  const source={poiType:"PARK",poiName:"验收公园",longitude:119.571,latitude:39.942,coordSystem:"WGS84",note:"现场核对东门位置"};
  const initial=await(await page.request.post(pois(id),{headers,data:source})).json();expect(initial.success,initial.message).toBe(true);
  expect(initial.data.distanceMeters).toBeGreaterThan(100);
  const unknown=await(await page.request.post(pois(other),{headers,data:source})).json();expect(unknown.success).toBe(true);expect(unknown.data.distanceMeters ?? null).toBeNull();
  const otherPath=pois(other)+"/"+initial.data.id;
  const scope=await(await page.request.put(otherPath,{headers,params:{revision:initial.data.revision},data:source})).json();expect(scope.success).toBe(false);
  await page.goto(entry+"?pin="+id+"&mapTab=nearby");
  const panel=page.getByRole("region",{name:"所选楼盘周边地点"}),map=page.locator(".city-map-surface"),details=page.getByLabel("所选楼盘",{exact:true});
  await expect(panel.getByText(source.poiName,{exact:true})).toBeVisible();await expect(panel.getByRole("link",{name:"720° 全景"})).toHaveAttribute("href",origin.panoramaUrl);
  await expect(panel.getByRole("link",{name:"高德导航"})).toHaveAttribute("href",/uri\.amap\.com/);
  await map.evaluate(el=>el.setAttribute("data-qa-map-instance","kept"));
  await details.getByRole("button",{name:"项目资料",exact:true}).click();await expect(panel).toHaveCount(0);
  await details.getByRole("button",{name:"周边配套"}).click();await expect(map).toHaveAttribute("data-qa-map-instance","kept");await expect(page).toHaveURL(/mapTab=nearby/);
  await panel.getByRole("button",{name:"维护周边地点"}).click();await panel.getByRole("button",{name:"新增周边地点"}).click();
  await panel.getByLabel("地点名称").fill("验收高架入口");await panel.getByLabel("地点类型").selectOption("ADVERSE");await panel.getByRole("button",{name:"从地图选点"}).click();
  const box=await map.boundingBox();expect(box).toBeTruthy();await page.mouse.click(box!.x+box!.width*.65,box!.y+box!.height*.66);
  await expect(panel.getByLabel("经度")).toHaveValue(/\d+\.\d+/);await panel.getByLabel("核验备注").fill("现场沿路核对");
  await panel.getByRole("button",{name:"保存地点"}).click();const item=panel.locator("li").filter({hasText:"验收高架入口"});await expect(item).toContainText("不利因素");
  await expect(page.locator(".nearby-dot.adverse")).toHaveAttribute("aria-pressed","true");await page.screenshot({path:info.outputPath("pc-project-nearby.png")});
  await item.getByRole("button",{name:"编辑"}).click();await panel.getByLabel("地点名称").fill("验收高架匝道");await panel.getByRole("button",{name:"保存地点"}).click();
  const changed=panel.locator("li").filter({hasText:"验收高架匝道"});await expect(changed).toBeVisible();await changed.getByRole("button",{name:"移除"}).click();await changed.getByRole("button",{name:"确认移除"}).click();await expect(changed).toHaveCount(0);
  await saveProject({...origin,latitude:40});const actual=await(await page.request.get(pois(id),{headers})).json();expect(actual.data[0].distanceMeters).toBeGreaterThan(5000);
  await page.request.put(pois(id)+"/"+initial.data.id,{headers,params:{revision:initial.data.revision},data:{...source,note:"结束复核"}});
  const stale=await(await page.request.delete(pois(id)+"/"+initial.data.id,{headers,params:{revision:initial.data.revision}})).json();expect(stale.code).toBe("POI_CHANGED");
  const reader=await signIn(page,"nav_advisor");await page.goto(entry+"?pin="+other+"&mapTab=nearby");await expect(panel).toContainText("距离待核对");await expect(panel.getByRole("button",{name:"维护周边地点"})).toHaveCount(0);
  expect((await page.request.post(pois(other),{headers:reader,data:source})).status()).toBe(403);
  const suzhou=await saveProject({projectCode:"POI-QA-SZ",projectName:"苏州周边旧链接核验盘",city:"苏州",saleStatus:"ON_SALE"});
  await page.goto("/apps/real_estate/projects/map/"+suzhou+"?mapCity="+encodeURIComponent("苏州"));
  await expect(page).toHaveURL(/projects\/list\?/);await expect.poll(()=>new URL(page.url()).searchParams.get("pin")).toBe(String(suzhou));
  await expect.poll(()=>new URL(page.url()).searchParams.get("mapTab")).toBe("nearby");await expect(details).toContainText("苏州周边旧链接核验盘");await expect(panel).toBeVisible();
});
