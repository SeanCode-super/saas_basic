import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import { transformSync } from "esbuild";
import { parse } from "@vue/compiler-sfc";

const require = createRequire(import.meta.url);
function loadTs(source, dependencies, globals = {}) {
  const { code } = transformSync(source, { loader: "ts", format: "cjs" });
  const exports = {};
  const module = { exports };
  runInNewContext(code, { exports, module, require: name => dependencies[name] ?? require(name), ...globals });
  return module.exports;
}
function storage() {
  const data = new Map();
  return {
    getStorageSync: key => data.get(key),
    setStorageSync: (key, value) => data.set(key, value),
    removeStorageSync: key => data.delete(key),
    getStorageInfoSync: () => ({ keys: [...data.keys()] })
  };
}
const read = file => readFileSync(new URL(file, import.meta.url), "utf8");
const cacheSource = read("../src/utils/warm-cache.ts");
const estateLinks = loadTs(read("../src/utils/re-page-link.ts"), {});
function offline(uni, platform = {crypto: globalThis.crypto}) {
  const globals = { uni, TextEncoder, TextDecoder, Uint8Array, btoa, atob, ...platform };
  return loadTs(read("../src/utils/re-offline-cache.ts"), {
    "./object-has-own.js": require("../src/utils/object-has-own.js"),
    "./secure-random": loadTs(read("../src/utils/secure-random.ts"), {}, globals)
  }, globals);
}
function sessionCache(uni) {
  return loadTs(cacheSource, { "./re-offline-cache": offline(uni) }, { uni });
}

test("business cache follows both tenant and user, rejects legacy data and clears only app session data", () => {
  const uni = storage();
  const cache = sessionCache(uni);
  const signIn = (tenantId, userId) => {
    uni.setStorageSync("sb_current_user", JSON.stringify({ tenantId, userId }));
    uni.setStorageSync("sb_access_token", "test-session");
  };
  uni.setStorageSync("TIANSHU_WARM_INVENTORY", "[99]");
  uni.setStorageSync("theme", "light");
  signIn(1, 10);
  assert.equal(cache.getCachedData("INVENTORY", []).length, 0);
  cache.setCachedData("INVENTORY", [7]);
  signIn(1, 11);
  assert.equal(cache.getCachedData("INVENTORY", []).length, 0);
  signIn(2, 10);
  assert.equal(cache.getCachedData("INVENTORY", []).length, 0);
  signIn(1, 10);
  assert.equal(cache.getCachedData("INVENTORY", [])[0], 7);
  cache.clearMobileSession();
  assert.deepEqual(uni.getStorageInfoSync().keys, ["theme"]);
  cache.setCachedData("INVENTORY", [9]);
  assert.equal(cache.getCachedData("INVENTORY", []).length, 0);
});

test("inventory accepts an empty result, preserves rejected edits, and commits a confirmed adjustment once", async () => {
  const { descriptor } = parse(read("../src/pages/erp/inventory.vue"));
  const toasts = [];
  const calls = [];
  let fail = true;
  let rows = [];
  const vue = { ref: value => ({ value }), reactive: value => value, computed: fn => ({ get value() { return fn(); } }), onMounted() {} };
  const api = {
    apiGetInventory: async () => rows,
    apiAdjustStock: async data => {
      calls.push(data);
      if (fail) throw Error("拒绝");
    }
  };
  const page = loadTs(descriptor.scriptSetup.content +
    "\nexport { loadData, inventoryList, openDetailSheet, submitStockAdjustment, detailVisible, adjustForm };", {
    vue, "@dcloudio/uni-app": { onPullDownRefresh() {} },
    "../../api/erp": api,
    "../../utils/warm-cache": { getCachedData: () => [{ stockQuantity: 10 }], setCachedData() {} }
  }, { uni: { stopPullDownRefresh() {}, showToast: t => toasts.push(t) } });
  await page.loadData();
  assert.equal(page.inventoryList.value.length, 0);
  const item = { id: 12, productId: 31, warehouseId: 8, stockQuantity: 10 };
  rows = [item];
  await page.loadData();
  page.openDetailSheet(item);
  page.adjustForm.delta = "2";
  await page.submitStockAdjustment();
  assert.equal(item.stockQuantity, 10);
  assert.equal(page.detailVisible.value, true);
  assert.equal(toasts.some(t => t.icon === "success"), false);
  fail = false;
  rows = [{ ...item, stockQuantity: 12 }];
  await Promise.all([page.submitStockAdjustment(), page.submitStockAdjustment()]);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].productId, 31);
  assert.equal(calls[1].warehouseId, 8);
  assert.equal(page.inventoryList.value[0].stockQuantity, 12);
  assert.equal(page.detailVisible.value, false);
});

test("a late response from a previous session cannot populate the next account", async () => {
  const uni = storage();
  const cache = sessionCache(uni);
  const source = read("../src/utils/request.ts").replace(/\/\/ #ifndef H5[\s\S]*?\/\/ #endif/, "");
  let pending;
  const sent = new Promise(resolve => {
    uni.request = options => {
      if (options.url.includes("/transport/policy")) {
        options.success({ statusCode: 200, data: {} });
      } else {
        pending = options;
        resolve();
      }
    };
  });
  const http = loadTs(source, {
    "./warm-cache": cache,
    "./re-page-link": estateLinks,
    "./re-offline-cache": offline(uni),
    "./transport-crypto": { normalizeApiPathname: (_, p) => p, shouldEncryptRequest: () => false }
  }, { uni });
  const first = http.request({ url: "/api/erp/inventory" });
  await sent;
  cache.clearMobileSession();
  uni.setStorageSync("sb_current_user", JSON.stringify({ tenantId: 2, userId: 8 }));
  uni.setStorageSync("sb_access_token", "new-session");
  pending.success({ statusCode: 200, data: { success: true, data: [7] } });
  await assert.rejects(first, /SESSION_CHANGED/);
  assert.equal(cache.getCachedData("INVENTORY", []).length, 0);
});


test("losing real-estate permission clears queued offline feedback before another session can send it", async () => {
  const uni=storage();
  uni.setStorageSync("sb_current_user",JSON.stringify({tenantId:941,userId:9411}));
  uni.setStorageSync("sb_access_token","fixture-session");
  const snapshots=offline(uni);
  const original=snapshots.saveFieldDraft(941,9411,{draftType:"VISIT_FEEDBACK",targetId:71,clientVersion:1,localPayloadJson:'{"note":"地库带看记录"}'});
  snapshots.saveReOfflineSnapshot({tenantId:941,userId:9411,plans:[{id:8}],visits:[],units:[],savedAt:new Date().toISOString()});
  assert.equal(snapshots.loadReOfflineSnapshot(941,9411).drafts[0].draftKey, original.draftKey);
  assert.equal(snapshots.loadReOfflineSnapshot(942,9411),null);
  assert.ok(!uni.getStorageSync("re_offline_snapshot_v2:941:9411").includes("地库"));
  uni.request=options=>options.url.includes("/transport/policy") ? options.success({statusCode:200,data:{}}) :
    options.success({statusCode:403,data:{success:false,code:"FORBIDDEN",message:"岗位许可已撤回"}});
  const src=read("../src/utils/request.ts").replace(/\/\/ #ifndef H5[\s\S]*?\/\/ #endif/,"");
  const http=loadTs(src,{"./warm-cache":sessionCache(uni),"./re-page-link":estateLinks,"./re-offline-cache":snapshots,
    "./transport-crypto":{normalizeApiPathname:(_,path)=>path,shouldEncryptRequest:()=>false}},{uni});
  await assert.rejects(http.request({url:"/api/real-estate/work-plans",silent:true}),error=>error.statusCode===403);
  assert.equal(snapshots.loadReOfflineSnapshot(941,9411),null);
});

test("native entropy discards UUID fixed bits, rejects invalid providers, and clears consumed bytes", () => {
  const module = (globals) => loadTs(read("../src/utils/secure-random.ts"), {}, globals);
  const uuids = ["00010203-0405-4f07-af09-0a0b0c0d0e0f", "10111213-1415-4e17-be19-1a1b1c1d1e1f", "00010203-0405-1f07-af09-0a0b0c0d0e0f"];
  let released = 0;
  const ios = module({plus: {os: {name: "iOS"}, ios: {
    invoke(target, method) { return method === "UUID" ? {value: uuids.shift()} : target.value; },
    deleteObject() { released++; }
  }}});
  let consumed;
  const values = ios.withSecureRandom(18, bytes => { consumed = bytes; return Array.from(bytes); });
  assert.deepEqual(values, [0,1,2,3,4,5,7,9,10,11,12,13,14,15,16,17,18,19]);
  assert.equal(released, 2);
  assert.ok(consumed.every(v => v === 0));
  assert.throws(() => ios.withSecureRandom(4, () => {}), /安全随机数/);
  const brokenAndroid = module({plus: {os: {name:"Android"}, android: {
    newObject() { return {}; }, invoke() { return null; }
  }}});
  assert.throws(() => brokenAndroid.withSecureRandom(4, () => {}), /安全随机数/);
  assert.throws(() => module({}).withSecureRandom(12, () => {}), /安全随机数/);
  const noStore = storage();
  assert.throws(() => offline(noStore, {}).saveFieldDraft(1,2,{draftType:"FOLLOW_UP"}), /安全随机数/);
  assert.equal(noStore.getStorageInfoSync().keys.length, 0);
});

test("callback-only WeChat entropy preserves concurrent drafts, validates output and honors revocation while awaiting bytes", async () => {
  const pending = [];
  const uni = storage();
  const snapshots = offline(uni, {wx: {getRandomValues(options) { pending.push(options); }}});
  const draft = id => snapshots.saveFieldDraft(9, 8, {draftType:"FOLLOW_UP",targetId:id,clientVersion:1,localPayloadJson:"{}"});
  const complete = (index, fill) => {
    const {success, length} = pending[index];
    success({randomValues: new Uint8Array(length).fill(fill).buffer});
  };
  const first = draft(1), second = draft(2);
  assert.equal(snapshots.loadReOfflineSnapshot(9,8), null);
  complete(1, 19);
  complete(0, 17);
  const [one, two] = await Promise.all([first, second]);
  const saved = snapshots.loadReOfflineSnapshot(9,8);
  assert.equal(saved.drafts.length, 2);
  assert.ok(saved.drafts.some(d => d.draftKey === one.draftKey));
  assert.ok(saved.drafts.some(d => d.draftKey === two.draftKey));
  const invalid = draft(3);
  pending[2].success({randomValues: new ArrayBuffer(8)});
  await assert.rejects(invalid,/安全随机数/);
  const failed = draft(4);
  pending[3].fail();
  await assert.rejects(failed,/安全随机数/);
  const expired = draft(5);
  snapshots.wipeReOfflineSnapshotsOnRevoke(9, 8);
  complete(4, 23);
  await assert.rejects(expired,/访问权限已变更/);
  assert.equal(snapshots.loadReOfflineSnapshot(9,8), null);
});

test("encrypted HTTP and binary downloads stop before dispatch when entropy is unavailable or the account changes", async () => {
  const source = read("../src/utils/request.ts").replace(/\/\/ #ifndef H5[\s\S]*?\/\/ #endif/, "");
  const policy = {mode:"REQUIRED",scopeMode:"ALL_API",includePaths:["/api/**"],activeKid:"test-key",
    publicKey:"CQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",encryptRequest:true,encryptQuery:true};
  const pending = [];
  const waiting = [];
  function harness(platform) {
    const globals = {Uint8Array, TextEncoder, TextDecoder, ...platform};
    const uni = storage();
    const cache = sessionCache(uni);
    const sent = [];
    uni.setStorageSync("sb_access_token","test-access");
    uni.request = options => {
      sent.push(options.url);
      if (options.url.endsWith("/security/transport/policy")) options.success({statusCode:200,data:{success:true,data:policy}});
      else throw Error("unexpected business request");
    };
    const crypto = loadTs(read("../src/utils/transport-crypto.ts"), {
      "./object-has-own.js": require("../src/utils/object-has-own.js"),
      "./secure-random": loadTs(read("../src/utils/secure-random.ts"), {}, globals)
    }, globals);
    return {http:loadTs(source, {"./transport-crypto":crypto,"./warm-cache":cache,"./re-page-link":estateLinks,"./re-offline-cache":offline(uni)}, {uni}), sent, cache};
  }
  const none = harness({});
  const requests = http => [
    http.request({url:"/api/real-estate/test",method:"POST",data:{title:"private"}}),
    http.prepareMobileBinaryDownload("/api/real-estate/files/7/content",{purpose:"private"})
  ];
  await Promise.all(requests(none.http).map(p => assert.rejects(p,/安全随机数/)));
  assert.deepEqual(none.sent,["/api/security/transport/policy"]);
  let ready;
  const bothWaiting = new Promise(resolve => { ready = resolve; });
  const delayed = harness({wx:{getRandomValues(options) {
    pending.push(options);
    if (pending.length === 2) ready();
  }}});
  for (const p of requests(delayed.http)) waiting.push(assert.rejects(p, /SESSION_CHANGED/));
  await bothWaiting;
  delayed.cache.clearMobileSession();
  for (const call of pending) call.success({randomValues:new Uint8Array(call.length).fill(17).buffer});
  await Promise.all(waiting);
  assert.deepEqual(delayed.sent,["/api/security/transport/policy"]);
});


test("房产深链登录保留房号和业务页，拒绝外站和登录循环", () => {
  const route = estateLinks.estatePageUrl("projects", {domain:"projects", page:"inventory", unitId:17});
  assert.equal(route, "/pages/real-estate/projects?domain=projects&page=inventory&unitId=17");
  const login = new URL(estateLinks.estateLoginUrl(route, "demo"), "http://localhost");
  assert.equal(estateLinks.estateReturnPath(login.searchParams.get("returnTo")), route);
  assert.equal(login.searchParams.get("tenantCode"), "demo");
  for (const value of ["//other.test", "https://other.test", "/pages/login/login", "/pages/real-estate/../../login"]) {
    assert.equal(estateLinks.estateReturnPath(value), "");
  }
});

test("应用拒绝、版本过高和网络错误各有独立状态，本机副本只接收房产业务定位", () => {
  const gate = loadTs(read("../../shared/real-estate/workspace-access.ts"), {}, { URL, URLSearchParams });
  assert.equal(gate.estateAccessIssue("TENANT_FEATURE_NOT_SUBSCRIBED", 400), "subscription");
  assert.equal(gate.estateAccessIssue("TENANT_APP_VERSION_UNAVAILABLE", 503), "version");
  assert.equal(gate.estateAccessIssue(undefined, 502), "service");
  const target = "/pages/real-estate/projects?domain=projects&page=inventory&unitId=17&token=discard";
  assert.equal(gate.localEstatePreview("http://localhost:5174", "http://localhost:5173", target, true),
    "http://localhost:5174/#/pages/real-estate/projects?domain=projects&page=inventory&unitId=17");
  assert.equal(gate.localEstatePreview("http://other.test:5174", "http://localhost:5173", target, true), "");
  assert.equal(gate.localEstatePreview("http://localhost:5174", "http://localhost:5174", target, true), "");
});

test("首页指标复用同一请求与上次真实结果，区分零、网络失败、撤权、跨日和换岗", async () => {
  const snapshot = new Map();
  let scope = "session-1/tenant-1/manager";
  const pending = [];
  const home = loadTs(read("../src/utils/re-home-data.ts"), {
    "./request": {request: ({url}) => new Promise((ok, fail) => pending.push({url,ok,fail}))},
    "./re-navigation": {estateViewScope: () => scope, estateAccessDenied: e => e.statusCode === 403},
    "./warm-cache": {getCachedData: (key, fallback) => snapshot.get(key) ?? fallback, setCachedData: (key, value) => snapshot.set(key,value)},
    "./crm-navigation": {}
  });
  const paths = ["visits/schedule","work/calendar","customers/pool"];
  const query = home.metricQuery(paths,true,new Date(2026,10,30));
  const first = home.refreshMetrics(query);
  assert.equal(first,home.refreshMetrics(query));
  assert.equal(pending.length,3);
  pending[0].ok({visits:3,plans:0});pending[1].ok(2);pending[2].ok(7);
  await first;
  const slow = home.refreshMetrics(query);
  assert.equal(home.cachedMetrics(query).plans,0);
  assert.equal(home.cachedMetrics(query).people,7);
  pending[3].ok({visits:4,plans:1});pending[4].fail(new Error("offline"));pending[5].fail({statusCode:403});
  const result=await slow;
  assert.equal(result.failed,true);
  assert.equal(result.counts.visits,4);
  assert.equal(result.counts.demands,2);
  assert.equal(result.counts.people,undefined);
  assert.equal(home.cachedMetrics(query).people,undefined);
  assert.equal(home.cachedMetrics(home.metricQuery(paths,true,new Date(2026,11,1))),undefined);
  const late=home.refreshMetrics(query);
  scope="session-2/tenant-2/advisor";
  pending[6].ok({visits:99,plans:99});pending[7].ok(99);pending[8].ok(99);
  await late;
  assert.equal(home.cachedMetrics(home.metricQuery(paths,true,new Date(2026,10,30))),undefined);
  assert.equal(home.cachedMetrics(query).visits,4);
});

test("同一范围内刷新空列表保留确认状态，换筛选、岗位或会话时丢弃迟到结果", () => {
  let scope = "tenant/1/store";
  const {estateReadState} = loadTs(read("../src/utils/re-read-state.ts"), {
    vue: {ref: value => ({value})}, "./re-navigation": {estateViewScope:()=>scope}
  });
  const state = estateReadState();
  const first = state.begin("2026-11-30");first.confirm();
  const refresh = state.begin("2026-11-30");
  assert.equal(state.ready.value,true);
  const tomorrow=state.begin("2026-12-01");
  assert.equal(state.ready.value,false);
  refresh.confirm();assert.equal(state.ready.value,false);
  scope="tenant/2/store";tomorrow.confirm();assert.equal(state.ready.value,false);
  assert.equal(state.begin("2026-12-01").changed,true);
});
