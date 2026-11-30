import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { createFollowUpHistory, followUpDetails } from "../../shared/real-estate/follow-up-history.ts";
import { createPlaceSearch, applyCommunity, clearPickForChangedCity, mapPoint } from "../src/utils/re-project-location.ts";
import { DEFAULT_PROJECT_CITY, defaultMapCenter } from "../../shared/real-estate/map-location.ts";
const offlineModule = new URL("./.compiled/re-offline-cache.mjs", import.meta.url);
const mapRoutesModule=new URL("./.compiled/re-city-map.mjs",import.meta.url);
await build({entryPoints:[fileURLToPath(new URL("../src/utils/re-city-map.ts",import.meta.url))],
  outfile:fileURLToPath(mapRoutesModule),bundle:true,format:"esm",platform:"node"});
const {isCityMapEntry,readMapReturn,mapReturnQuery}=await import(mapRoutesModule.href);
import {readCityDirectory} from "../../shared/real-estate/project-directory.ts";
await build({
  entryPoints: [fileURLToPath(new URL("../src/utils/re-offline-cache.ts", import.meta.url))],
  outfile: fileURLToPath(offlineModule), bundle: true, format: "esm", platform: "node"
});
const {
  loadReOfflineSnapshot,
  saveReOfflineSnapshot,
  wipeReOfflineSnapshotsOnRevoke
} = await import(offlineModule.href);

function installMemoryLocalStorage() {
  const data = new Map();
  globalThis.localStorage = {
    get length() {
      return data.size;
    },
    key(index) {
      return Array.from(data.keys())[index] ?? null;
    },
    getItem(k) {
      return data.has(k) ? data.get(k) : null;
    },
    setItem(k, v) {
      data.set(k, String(v));
    },
    removeItem(k) {
      data.delete(k);
    }
  };
  return data;
}

function historyFixture() {
  const requests = [];
  let state;
  const history = createFollowUpHistory((id, cursor) => new Promise((resolve, reject) => {
    requests.push({ id, cursor, resolve, reject });
  }), next => { state = next; });
  return { history, requests, get state() { return state; } };
}

function historyPage(ids, nextCursor = null) {
  return { items: ids.map(id => ({ id })), nextCursor, summaryRestricted: false };
}

test("按所填城市查询；换词、改市或关闭后迟到的成功和失败都不会回写", async()=>{
  const pending=[];
  let state;
  const search=createPlaceSearch((keyword,city)=>new Promise((resolve,reject)=>pending.push({keyword,city,resolve,reject})),s=>{state=s;});
  const first=search.search(" 玉带湾 ",DEFAULT_PROJECT_CITY);
  assert.equal(state.state,"loading");
  assert.deepEqual([pending[0].keyword,pending[0].city],["玉带湾","秦皇岛市"]);
  search.clear();
  const later=search.search("滨江"," 杭州市 ");
  assert.equal(pending[1].city,"杭州市");
  pending[1].resolve({status:"PARTIAL",items:[{name:"滨江家园"}],message:"在线地图未响应，已返回本地结果。",sources:[]});
  await later;
  pending[0].resolve({status:"COMPLETE",items:[{name:"玉带湾"}]});
  await first;
  assert.equal(state.items[0].name,"滨江家园");
  assert.equal(state.state,"partial");
  assert.match(state.message,/在线地图/);
  const old=search.search("老项目","杭州市"); search.clear();
  pending[2].reject(new Error("network unavailable"));await old;
  assert.equal(state.state,"idle");assert.deepEqual(state.items,[]);
});

test("真实零结果、服务商不可用及断网有各自反馈，城市为空不能误查默认城市",async()=>{
  let response,state,calls=0;
  const search=createPlaceSearch(async()=>{calls++;if(response instanceof Error)throw response;return response;},s=>{state=s;});
  await search.search("玉带湾"," ");assert.equal(calls,0);assert.match(state.message,/填写搜索城市/);
  response={status:"COMPLETE",items:[]};await search.search("不存在的小区","青岛市");
  assert.equal(state.state,"complete");assert.match(state.message,/青岛市未找到/);
  response={status:"UNAVAILABLE",items:[],message:"地图检索服务暂时不可用。"};
  await search.search("玉带湾",DEFAULT_PROJECT_CITY);assert.equal(state.state,"unavailable");assert.equal(state.message,response.message);
  response=new Error("Network disconnected");await search.search("玉带湾",DEFAULT_PROJECT_CITY);
  assert.equal(state.state,"error");assert.match(state.message,/网络/);
});

test("地图的城市中心仅用于视野，缺失坐标和地址的候选保留原值，售楼处地址独立",()=>{
  const gcj=defaultMapCenter("GCJ02"),wgs=defaultMapCenter("WGS84");
  assert.ok(gcj.lng>119.5 && gcj.lng<119.7 && wgs.lat>39.9 && wgs.lat<40);
  assert.notDeepEqual(gcj,wgs);
  assert.equal(mapPoint(null,null),null);assert.equal(mapPoint(119.6,""),null);assert.equal(mapPoint(182,30),null);
  const draft={projectName:"原备案名",city:"唐山市",district:"路南区",address:"原小区地址",salesOfficeAddress:"异地展厅",
    longitude:118.202,latitude:39.623,coordSystem:"WGS84"};
  applyCommunity(draft,{name:"无位置记录",latitude:null,longitude:null},true);
  assert.deepEqual(draft,{projectName:"原备案名",city:"唐山市",district:"路南区",address:"原小区地址",salesOfficeAddress:"异地展厅",longitude:118.202,latitude:39.623,coordSystem:"WGS84"});
  applyCommunity(draft,{name:"玉带湾",city:DEFAULT_PROJECT_CITY,address:"秦皇岛市海港区",longitude:119.5545092,latitude:39.951838,coordSystem:"WGS84"},false);
  assert.equal(draft.projectName,"玉带湾");assert.equal(draft.longitude,119.5545092);assert.equal(draft.salesOfficeAddress,"异地展厅");
});

test("同城简称保留位置，换城市只清掉上次选点带入的数据",()=>{
  const draft={projectName:"",city:"秦皇岛市",district:"",address:"",salesOfficeAddress:"异地展厅",coordSystem:"GCJ02"};
  const picked=applyCommunity(draft,{name:"玉带湾",city:"秦皇岛市",district:"海港区",address:"地点库的道路名",longitude:119.5545092,latitude:39.9518379,coordSystem:"WGS84"},false);
  draft.city="秦皇岛";assert.equal(clearPickForChangedCity(draft,picked),false);assert.equal(draft.latitude,39.9518379);
  draft.address="已经人工核实的楼盘门牌";draft.city="唐山市";
  assert.equal(clearPickForChangedCity(draft,picked),true);
  assert.equal(draft.longitude,undefined);assert.equal(draft.district,"");assert.equal(draft.address,"已经人工核实的楼盘门牌");
  assert.equal(draft.salesOfficeAddress,"异地展厅");assert.equal(draft.projectName,"玉带湾");
});

test("手机找房和在售项目目录进入地图，台账、当前项目与房号深链独立保留",()=>{
  for(const params of [undefined,{}, {domain:"projects",page:"map"},{domain:"projects",page:"list"}])assert.equal(isCityMapEntry(params),true);
  for(const params of [{domain:"projects",page:"list",recordId:"35"},{page:"list",view:"archive"},{page:"list",intent:"create"},{page:"inventory",recordId:"35"},{domain:"matching",page:"recommendations"}])assert.equal(isCityMapEntry(params),false);
  const state={city:"唐山市",keyword:"东区 & 花园",focusId:35,view:{lng:118.19,lat:39.62,zoom:15},listOpen:false};
  assert.deepEqual(readMapReturn(Object.fromEntries(new URLSearchParams(mapReturnQuery(state)))),state);
  const nativeQuery=Object.fromEntries(mapReturnQuery({...state,keyword:"海岸 20% / %2F"}).split("&").map(part=>part.split("=")));
  assert.deepEqual(readMapReturn(nativeQuery,true),{...state,keyword:"海岸 20% / %2F"});
  const panelState={...state,preview:{tab:"inventory",building:"17 栋",roomKeyword:"A & 5%",roomId:631,saleableOnly:false}};
  assert.deepEqual(readMapReturn(Object.fromEntries(new URLSearchParams(mapReturnQuery(panelState)))),panelState);
  assert.deepEqual(readMapReturn(Object.fromEntries(mapReturnQuery(panelState).split("&").map(p=>p.split("="))),true),panelState);
  const historic=readMapReturn({page:"map",recordId:"42",city:"唐山",mapSearch:"海岸",mapPoi:"18"});
  assert.equal(historic.focusId,42);assert.equal(historic.preview.tab,"nearby");assert.equal(historic.preview.poiId,18);assert.equal(historic.city,"唐山");
  assert.equal(readMapReturn({page:"map",recordId:"-3"}).focusId,undefined);
  assert.deepEqual(readMapReturn(Object.fromEntries(new URLSearchParams(mapReturnQuery(historic)))),historic);
  assert.equal(readMapReturn({mapLat:999,mapLng:101,mapZoom:17}).view,undefined);
  assert.equal(readMapReturn().city,"秦皇岛市");
});

test("手机城市目录续取至最后一页，同时保留无坐标的在售项目",async()=>{
  const cursors=[];
  const rows=await readCityDirectory(async cursor=>{
    cursors.push(cursor);return cursor?{items:[{projectId:3,wgs84Lng:null,wgs84Lat:null}],hasMore:false}
      :{items:Array.from({length:200},(_,i)=>({projectId:204-i,wgs84Lng:119,wgs84Lat:39.9})),hasMore:true,nextBeforeId:5};
  });
  assert.deepEqual(cursors,[undefined,5]);assert.equal(rows.length,201);assert.equal(rows[200].wgs84Lng,null);
});

test("切换客户时丢弃上一位客户迟到的成功响应或错误，关闭详情后同样生效", async () => {
  const f = historyFixture();
  const older = f.history.open(30);
  const middle = f.history.open(40);
  const latest = f.history.open(50);
  f.requests[2].resolve(historyPage([501]));
  await latest;
  f.requests[1].resolve(historyPage([401]));
  f.requests[0].reject(new Error("offline"));
  await Promise.all([older, middle]);
  assert.deepEqual(f.state.items, [{id: 501}]);
  assert.equal(f.state.error, "");
  const pending = f.history.open(60);
  f.history.clear();
  f.requests[3].resolve(historyPage([601]));
  await pending;
  assert.deepEqual(f.state.items, []);
  assert.equal(f.state.loaded, false);
});

test("查看更早记录允许断网重试，连点只取一页，并保留毫秒和完整大整数游标", async () => {
  const f = historyFixture();
  const cursor = { occurredAt: "2026-10-01T15:08:04.123", id: "9007199254740997" };
  const first = f.history.open(30);
  f.requests[0].resolve(historyPage([305, 304], cursor));
  await first;
  const pending = f.history.more();
  await f.history.more();
  assert.equal(f.requests.length, 2);
  assert.deepEqual(f.requests[1].cursor, cursor);
  f.requests[1].reject(new Error("offline"));
  await pending;
  assert.match(f.state.error, /读取失败/);
  assert.deepEqual(f.state.items, [{id: 305}, {id: 304}]);
  const retry = f.history.more();
  assert.deepEqual(f.requests[2].cursor, cursor);
  f.requests[2].resolve(historyPage([303]));
  await retry;
  assert.deepEqual(f.state.items, [{id: 305}, {id: 304}, {id: 303}]);
  assert.equal(f.state.error, "");
  assert.equal(f.state.cursor, null);
  await f.history.more();
  assert.equal(f.requests.length, 3);
});

test("区分首次网络失败、客户无记录、转交撤权和仅可看摘要，收回已显示的跟进", async () => {
  const f = historyFixture();
  const first = f.history.open(30);
  f.requests[0].reject(new Error("offline"));
  await first;
  assert.equal(f.state.loaded, false);
  assert.ok(f.state.error);
  const empty = f.history.more();
  f.requests[1].resolve(historyPage([]));
  await empty;
  assert.equal(f.state.loaded, true);
  assert.equal(f.state.error, "");
  for (const summary of [true, false]) {
    const start = f.history.open(30);
    f.requests.at(-1).resolve(historyPage([305], { occurredAt: "2026-10-01T00:00:00", id: "305" }));
    await start;
    const denied = f.history.more();
    if (summary) f.requests.at(-1).resolve({ items: [], nextCursor: null, summaryRestricted: true });
    else f.requests.at(-1).reject({ statusCode: 403 });
    await denied;
    assert.equal(f.state.restricted, true);
    assert.deepEqual(f.state.items, []);
    assert.equal(f.state.cursor, null);
  }
});

test("跟进详情展示本次沟通对象、房号、异议、意向依据、接手人、暂缓和补录时间", () => {
  const row = { communicatedMembers: [{ id: 10, salutation: "母亲" }], projectName: "云湖", unitLabel: "2栋301",
    interestsAndObjections: "关注停车", intentLevel: 4, intentBasis: "家人同意复看", nextOwnerName: "王顾问",
    deferred: true, deferReason: "等家人返城", backfill: true, recordedAt: "2026-10-01T15:25:30" };
  const details = Object.fromEntries(followUpDetails(row).map(field => [field.label, field.value]));
  assert.deepEqual(details, { 参与家庭成员: "母亲", 楼盘与房号: "云湖 · 2栋301", 关注与异议: "关注停车",
    意向评分: "4 / 5", 评分依据: "家人同意复看", 下次负责人: "王顾问", 暂缓原因: "等家人返城", 补录时间: "2026-10-01 15:25" });
});

test("mobile CRM customers page blocks dialing pool or masked phone numbers", () => {
  const file = path.resolve("src/pages/crm/customers.vue");
  const content = fs.readFileSync(file, "utf8");
  assert.equal(content.includes("'13800138000'"), false, "hardcoded fallback phone must be removed");
  assert.match(content, /公海客户请先认领后再联系/);
  assert.match(content, /phone\.includes\("\*"\)/);
});

test("mobile real-estate opportunities page is registered and supports salutation-only members and privacy toggle", () => {
  const pagesJson = JSON.parse(fs.readFileSync(path.resolve("src/pages.json"), "utf8"));
  const paths = pagesJson.pages.map((p) => p.path);
  assert.equal(paths.includes("pages/real-estate/opportunities"), true);

  const pageContent = fs.readFileSync(path.resolve("src/pages/real-estate/opportunities.vue"), "utf8");
  assert.match(pageContent, /SUMMARY_ONLY/);
  assert.match(pageContent, /无须电话/);

  assert.equal(paths.includes("pages/real-estate/workbench"), true);
  const wbContent = fs.readFileSync(path.resolve("src/pages/real-estate/workbench.vue"), "utf8");
  assert.match(wbContent, /我的工作/);
  assert.match(wbContent, /还没有安排/);
  assert.match(wbContent, /activeDate\s*===\s*todayStr/);
  assert.match(wbContent, /约带看/);
  assert.match(wbContent, /改时间/);
  assert.match(wbContent, /登记带看结果/);
  assert.match(wbContent, /resolveActiveReUserIdentity/);
  assert.match(wbContent, /min-height:\s*44px/);

  assert.equal(paths.includes("pages/real-estate/projects"), true);
  const projContent = fs.readFileSync(path.resolve("src/pages/real-estate/projects.vue"), "utf8");
  assert.match(projContent, /在售项目与 AI 选房/);
  assert.match(projContent, /当前服务客户/);
  assert.match(projContent, /发起锁房/);
  assert.match(projContent, /为此房报价/);
  assert.match(projContent, /mobileWorkUrl\("contracts","quotes"\).*intent=quote/);
  assert.match(projContent, /分享已选/);
  assert.match(projContent, /撤回此分享/);
  assert.match(projContent, /受邀客户手机号后四位/);
  assert.match(projContent, /apiCreateReShareGrant\(defaultOppId.value,\[\.\.\.selectedRoomIds.value\],recipientLast4.value\)/);
  assert.doesNotMatch(projContent, /units\.value\.slice\(0, 3\)/);
  assert.match(projContent, /触发 Top-3 补问/);
  assert.match(projContent,/ReCityProjectMap v-else-if="mapEntry"/);
  const atlas=fs.readFileSync(path.resolve("src/components/real-estate/ReCityProjectMap.vue"),"utf8");
  assert.match(atlas,/readCityDirectory/);assert.match(atlas,/ReMapProjectPanel/);assert.match(atlas,/进入详情/);
  const panel=fs.readFileSync(path.resolve("src/components/real-estate/ReMapProjectPanel.vue"),"utf8");
  assert.match(panel,/本项目尚未发布 3D 沙盘/);assert.match(panel,/ReMapProjectRooms/);
  assert.match(projContent, /chooseLocation/);
  assert.match(projContent, /apiSearchReCommunities/);

  assert.equal(paths.includes("pages/real-estate/trade"), true);
  const tradeContent = fs.readFileSync(path.resolve("src/pages/real-estate/trade.vue"), "utf8");
  assert.match(tradeContent, /确认签约/);
  assert.match(tradeContent, /BANK_APPROVED/);
  assert.match(tradeContent, /BANK_DISBURSED/);
  assert.match(tradeContent, /apiUpdateReMortgageStage\(row.id,/);
  assert.match(tradeContent, /<ReMobileOrphanClaim/);
  const claims=fs.readFileSync(path.resolve("src/components/real-estate/ReMobileOrphanClaim.vue"),"utf8");
  assert.match(claims,/apiClaimReOrphanDeal\(/);
  assert.match(claims,/apiReviewReOrphanDeal\(/);
  assert.match(tradeContent, /apiConfirmReAgencyHold\(row.id,holdDecision!,evidence.trim\(\)\)/);
  assert.doesNotMatch(tradeContent, /MOBILE-RCV/);
  const subscribe=fs.readFileSync(path.resolve("src/components/real-estate/ReMobileSubscribeForm.vue"),"utf8");
  assert.match(subscribe,/orders\/bundle/);
  assert.match(subscribe,/添加共有人或代理人/);

  assert.equal(paths.includes("pages/real-estate/finance"), true);
  const finContent = fs.readFileSync(path.resolve("src/pages/real-estate/finance.vue"), "utf8");
  assert.match(finContent, /针对本笔明细提出异议/);
  assert.match(finContent, /核准支持/);

  assert.match(wbContent, /撤销完成/);
  assert.match(wbContent, /<ReVisitRecording/);
  assert.match(wbContent, /本场录音与复盘/);
  const recording = fs.readFileSync(path.resolve("src/components/real-estate/ReVisitRecording.vue"), "utf8");
  assert.match(recording, /getRecorderManager/);
  assert.match(recording, /consentParticipants/);
  assert.match(recording, /recording-capability/);
  assert.match(recording, /withdraw-consent/);
  assert.match(wbContent, /apiResolveReOfflineConflict/);
  assert.match(pageContent, /apiRevealReMemberPhone/);
  assert.match(pageContent, /apiUpdateRealEstateOpportunity/);
});

test("mobile offline cache encrypts snapshots per tenant/user with AES-256-GCM and wipes on revoke (B07/U22)", () => {
  const rawStore = installMemoryLocalStorage();
  saveReOfflineSnapshot({
    tenantId: 301,
    userId: 3011,
    savedAt: "2026-11-28T10:00:00Z",
    plans: [{ id: 1, title: "周六带看陈女士" }],
    visits: [],
    units: []
  });
  saveReOfflineSnapshot({
    tenantId: 302,
    userId: 3021,
    savedAt: "2026-11-28T10:00:00Z",
    plans: [{ id: 2, title: "隔离租户数据" }],
    visits: [],
    units: []
  });

  // 禁止匿名 0:0 写入缓存
  saveReOfflineSnapshot({
    tenantId: 0,
    userId: 0,
    savedAt: "2026-11-28T10:00:00Z",
    plans: [],
    visits: [],
    units: []
  });
  assert.equal(rawStore.get("re_offline_snapshot_v2:0:0"), undefined);

  const cipherText = rawStore.get("re_offline_snapshot_v2:301:3011");
  assert.ok(cipherText);
  assert.equal(cipherText.startsWith("v2.gcm."), true);
  assert.equal(cipherText.includes("陈女士"), false, "snapshot at rest must be AES-GCM encrypted");

  const loaded = loadReOfflineSnapshot(301, 3011);
  assert.equal(loaded?.plans?.[0]?.title, "周六带看陈女士");
  assert.equal(loadReOfflineSnapshot(301, 9999), null, "other user must not read snapshot");

  wipeReOfflineSnapshotsOnRevoke(301, 3011);
  assert.equal(loadReOfflineSnapshot(301, 3011), null, "revoked user snapshot must be wiped");
  assert.equal(loadReOfflineSnapshot(302, 3021)?.plans?.[0]?.title, "隔离租户数据");

  wipeReOfflineSnapshotsOnRevoke();
  assert.equal(rawStore.size, 0, "global revoke wipe must clear all snapshots");
});
