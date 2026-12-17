<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { Aim, ArrowDown, ArrowRight, Expand, FullScreen, List, Location, Plus, Refresh, Search } from "@element-plus/icons-vue";
import { useRoute, useRouter } from "vue-router";
import { useAuthStore } from "@/stores/modules/auth";
import { getReProject, listReCityProjects, listReProjectCities, type ReProjectPoiRow, type ReProjectRow, type ReTenantMapConfig } from "@/api/modules/real-estate";
import { DEFAULT_PROJECT_CITY } from "../../../../shared/real-estate/map-location";
import { cityKey, displayProjectCity, projectHasMapPoint, type ProjectCity, type ProjectDirectoryItem } from "../../../../shared/real-estate/project-directory";
import type { ProjectInventoryPage } from "../../../../shared/real-estate/project-inventory";
import ProjectMapPanel from "./ProjectMapPanel.vue";
import CityProjectNearby from "./CityProjectNearby.vue";
import type { MapPick } from "../../../../shared/real-estate/project-nearby";
import CityProjectDetails from "./CityProjectDetails.vue";

defineProps<{ config: ReTenantMapConfig; configIssue: string; canCreate: boolean }>();
const emit = defineEmits<{
  (event: "create", city: string): void;
  (event: "edit", project: ReProjectRow): void;
  (event: "reloadConfig"): void;
  (event: "addRoom", project:ReProjectRow, building?:string):void;
}>();
const auth = useAuthStore();
const router = useRouter();
const route = useRoute();
const owner = [auth.currentUser?.tenantId, auth.currentUser?.userId, auth.currentUser?.subjectBindingPublicId].join("/");
const past = typeof window === "undefined" ? undefined : window.history.state?.reCityProjects;
const saved = past?.owner === owner && past?.entry === route?.fullPath ? past : undefined;
const city = ref<string>(String(saved?.city || route?.query?.city || DEFAULT_PROJECT_CITY));
const keyword = ref<string>(saved?.keyword || "");
const mode = ref<string>(saved?.mode || "");
const pickedId = ref<number | undefined>(Number(saved ? saved.id : route?.query?.pin) || undefined);
const restoredTab = saved?.tab || route?.query?.mapTab;
function mapTab(value: unknown): "model"|"inventory"|"nearby"|"facts"|"floorplans" {return value==="nearby"||value==="model"||value==="inventory"||value==="floorplans"?value:"facts";}
const pickedTab=ref(mapTab(restoredTab));
const pickedBuilding = ref(String(saved?.building || route?.query?.mapBuilding || ""));
const pickedSaleable = ref(saved ? saved.saleable === true : route?.query?.mapSaleable === "1");
const listOpen = ref(!!saved?.listOpen);
const compactSearchOpen = ref(false);
const listLimit = ref(40);
const cities = ref<ProjectCity[]>([]);
const citiesReady = ref(false);
const rows = ref<ProjectDirectoryItem[]>([]);
const ready = ref(false), busy = ref(false);
const dataIssue = ref(""), citiesIssue = ref("");
const root = ref<HTMLElement>();
const map=ref<InstanceType<typeof ProjectMapPanel>>();
const details=ref<InstanceType<typeof CityProjectDetails>>();
const nearby=ref<InstanceType<typeof CityProjectNearby>>();
const nearbyRows=ref<ReProjectPoiRow[]>([]),activePoi=ref<number>(),pickingPoi=ref(false);
watch([pickedId,pickedTab],()=>{nearbyRows.value=[];activePoi.value=undefined;pickingPoi.value=false;},{flush:"sync"});
function readPois(projectId:number,rows:ReProjectPoiRow[],fit:boolean){
  if(pickedId.value!==projectId||pickedTab.value!=="nearby")return;
  nearbyRows.value=rows;
  if(!rows.some(p=>p.id===activePoi.value))activePoi.value=undefined;
  if(fit)void nextTick(()=>{if(pickedId.value===projectId && pickedTab.value==="nearby")map.value?.focusNearby();});
}
function selectPoi(id:number,fromMap=false){
  if(!nearbyRows.value.some(p=>p.id===id&&p.projectId===pickedId.value))return;
  activePoi.value=id;
  if(fromMap)nearby.value?.reveal(id);else map.value?.focusPoi(id);
}
function receivePoint(point:MapPick){if(pickingPoi.value && point.projectId===pickedId.value)nearby.value?.acceptPoint(point);}
async function refreshInventory(projectId:number){
  if(projectId===pickedId.value)await Promise.all([details.value?.refreshInventory(),loadCity(true)]);
}
const full = ref(false);
const expandedInPage = ref(false);
let active = true;
let request: AbortController | undefined, citiesRequest: AbortController | undefined, poll: ReturnType<typeof setTimeout>;
const cityOptions = computed(() => {
  const found = new Map<string,string>();
  for (const row of cities.value) if (row.city?.trim()) found.set(cityKey(row.city), displayProjectCity(row.city));
  if (city.value && !found.has(cityKey(city.value))) found.set(cityKey(city.value), city.value);
  return [...found.values()];
});
const scopeName = computed(() => cityOptions.value.find(c => cityKey(c) === cityKey(city.value)) || city.value);
const shown = computed(() => {
  const term = keyword.value.trim().toLocaleLowerCase();
  return rows.value.filter(p => (!mode.value || p.saleMode === mode.value || (mode.value === "AGENCY" && p.saleMode === "AGENCY_SALE")) &&
    (!term || [p.projectCode, p.projectName, p.district, p.address, p.salesOfficeAddress].some(v => v?.toLocaleLowerCase().includes(term))));
});
const mapped = computed(() => shown.value.filter(projectHasMapPoint));
const unlocated = computed(() => shown.value.length - mapped.value.length);
const selected = computed(() => shown.value.find(p => p.projectId === pickedId.value));
const filtered = computed(() => Boolean(keyword.value.trim() || mode.value));
function remember() {
  if (typeof window !== "undefined" && route?.params?.page === "list") {
    const value = { owner, entry: route.fullPath, city: city.value, keyword: keyword.value, mode: mode.value, id: pickedId.value, tab: pickedTab.value, building: pickedBuilding.value, saleable: pickedSaleable.value, listOpen: listOpen.value };
    window.history.replaceState({ ...window.history.state, reCityProjects: value }, "");
  }
}
watch([city, keyword, mode, pickedId, pickedTab, pickedBuilding, pickedSaleable, listOpen], remember);
watch([keyword, mode], () => {
  listLimit.value = 40;
  if (filtered.value) listOpen.value = true;
  if (!selected.value) clearSelection();
});
function clearSelection() {
  pickedId.value = undefined;
  pickedTab.value = "facts";
  pickedBuilding.value = "";
  pickedSaleable.value = false;
  compactSearchOpen.value = false;
}
let selectionTrigger: HTMLElement | undefined;
function select(id: number, focus = false) {
  const project = shown.value.find(p => p.projectId === id);
  if (!project) return;
  const trigger = document.activeElement;
  const fromMap = trigger instanceof HTMLElement && root.value?.querySelector(".atlas-stage")?.contains(trigger);
  if (fromMap) selectionTrigger = trigger;
  if (id !== pickedId.value) {
    pickedTab.value = "facts";
    pickedBuilding.value = "";
    pickedSaleable.value = false;
  }
  pickedId.value = id;
  compactSearchOpen.value = false;
  if (focus && projectHasMapPoint(project)) void nextTick(() => map.value?.focusProject(id));
  if (fromMap && trigger.matches(":focus-visible")) {
    void nextTick(() => root.value?.querySelector<HTMLElement>(".atlas-peek h2")?.focus({ preventScroll: true }));
  }
}
function closePanel() {
  const id = pickedId.value;
  clearSelection();
  void nextTick(() => {
    if (selectionTrigger?.isConnected) selectionTrigger.focus({ preventScroll: true });
    else if (id) root.value?.querySelector<HTMLButtonElement>('.map-card[data-anchor="' + id + '"]')?.focus({ preventScroll: true });
  });
}
function resetFilters() {
  keyword.value = "";
  mode.value = "";
}
function chooseCity(value: string) {
  if (cityKey(value) === cityKey(city.value)) return;
  clearSelection();
  resetFilters();
  listOpen.value = false;
  listLimit.value = 40;
  city.value = value;
  void loadCity();
}
function schedulePoll() {
  clearTimeout(poll);
  if (active) poll = setTimeout(() => {
    if (document.visibilityState === "visible") void loadCity(true);
    else schedulePoll();
  }, rows.value.length > 1500 ? 60000 : 15000);
}
async function loadCity(quiet = false) {
  request?.abort();
  const current = new AbortController();
  request = current;
  const scope = city.value;
  if (!scope) {
    rows.value=[]; ready.value=true; busy.value=false; dataIssue.value="";
    clearTimeout(poll);
    return;
  }
  if (!quiet) {
    ready.value = false; rows.value = [];
    busy.value = true; dataIssue.value = "";
  }
  clearTimeout(poll);
  try {
    const projects = await listReCityProjects(scope, current.signal);
    if (!active || current.signal.aborted || city.value !== scope) return;
    rows.value = projects;
    if (!quiet && projects.length && !projects.some(projectHasMapPoint)) listOpen.value = true;
    ready.value = true;
    dataIssue.value = "";
    if (pickedId.value && !projects.some(p => p.projectId === pickedId.value)) clearSelection();
  } catch (error) {
    if (active && !current.signal.aborted) dataIssue.value = quiet && ready.value
      ? "楼盘更新失败，当前显示上次读取的数据。"
      : error instanceof Error ? error.message : "楼盘目录暂时无法读取";
  } finally {
    if (active && !current.signal.aborted) { busy.value = false; schedulePoll(); }
  }
}
async function loadCities() {
  citiesRequest?.abort();
  const current = new AbortController();
  citiesRequest = current;
  try {
    const result = await listReProjectCities(current.signal);
    if (!active || current.signal.aborted) return;
    cities.value = result;
    citiesReady.value = true;
    if (!pickedId.value && !route?.query?.pin && !result.some(row=>cityKey(row.city)===cityKey(city.value))) {
      chooseCity(result[0]?.city || "");
    }
    citiesIssue.value = "";
  } catch {
    if (active && !current.signal.aborted) citiesIssue.value = "城市列表暂时无法更新";
  }
}
function refresh() {
  void loadCities();
  void loadCity(ready.value);
  emit("reloadConfig");
}
function inventoryUpdated(snapshot: Pick<ProjectInventoryPage, "projectId" | "availableUnits" | "totalUnits">) {
  const project = selected.value;
  if (project?.projectId === snapshot.projectId &&
      (project.availableUnitCount !== snapshot.availableUnits || project.totalUnitCount !== snapshot.totalUnits)) void loadCity(true);
}
function onVisible() { if (document.visibilityState === "visible") refresh(); }
async function reveal(project: ReProjectRow) {
  clearSelection(); resetFilters();
  city.value = displayProjectCity(project.city || DEFAULT_PROJECT_CITY);
  await Promise.all([loadCities(), loadCity()]);
  const item = rows.value.find(p => p.projectId === project.id);
  if (item) { select(item.projectId, true); if (!projectHasMapPoint(item)) listOpen.value = true; }
}
function openPage(page: "facts" | "inventory" | "materials", building?: string) {
  if (!selected.value) return;
  remember();
  const id = selected.value.projectId;
  const query: Record<string, string> = { fromMap: "1", mapCity: city.value, mapTab: pickedTab.value };
  if (pickedBuilding.value) query.mapBuilding = pickedBuilding.value;
  if (pickedSaleable.value) query.mapSaleable = "1";
  if (page === "facts") query.tab = "facts";
  if (building) query.building = building;
  if (page === "inventory" && pickedSaleable.value) query.saleable = "1";
  void router.push({ path: "/apps/real_estate/projects/" + (page === "facts" ? "list" : page) + "/" + id, query });
}
function ledger() {
  remember();
  const query: Record<string,string>={view:"ledger",mapCity:city.value};
  if(pickedId.value){query.pin=String(pickedId.value);query.mapTab=pickedTab.value;}
  if(pickedBuilding.value)query.mapBuilding=pickedBuilding.value;
  if(pickedSaleable.value)query.mapSaleable="1";
  void router.push({ path:"/apps/real_estate/projects/list",query });
}
function fullChanged() { full.value = expandedInPage.value || (!!root.value && document.fullscreenElement === root.value); }
async function toggleFull() {
  if (!root.value) return;
  if (expandedInPage.value) { expandedInPage.value = false; fullChanged(); return; }
  if (document.fullscreenElement === root.value) { await document.exitFullscreen(); return; }
  try {
    if (document.fullscreenEnabled) { await root.value.requestFullscreen(); return; }
  } catch { /* Embedded workspaces may disallow browser fullscreen. */ }
  expandedInPage.value = true;
  fullChanged();
}
async function leaveFullscreen() {
  if (expandedInPage.value) { expandedInPage.value = false; fullChanged(); }
  if (document.fullscreenElement === root.value) await document.exitFullscreen();
}
function handleEscape() {
  if(pickingPoi.value){pickingPoi.value=false;return;}
  if (expandedInPage.value) { expandedInPage.value = false; fullChanged(); }
  else if (selected.value) closePanel();
}
async function create() { await leaveFullscreen(); emit("create", city.value); }
async function edit(project: ReProjectRow) { await leaveFullscreen(); emit("edit", project); }
const writing=new Set<string>();
let applying=false,routeEpoch=0;
function onCityPage(){return route?.path==="/apps/real_estate/projects/list" && route.query.view!=="ledger";}
function writeMapUrl(){
  if(!active||applying||!onCityPage())return;
  const query={...route.query};
  if(pickedId.value||cityKey(city.value)!==cityKey(DEFAULT_PROJECT_CITY))query.city=city.value;else delete query.city;
  if(pickedId.value){query.pin=String(pickedId.value);query.mapTab=pickedTab.value;}else{delete query.pin;delete query.mapTab;}
  if(pickedId.value&&pickedBuilding.value)query.mapBuilding=pickedBuilding.value;else delete query.mapBuilding;
  if(pickedId.value&&pickedSaleable.value)query.mapSaleable="1";else delete query.mapSaleable;
  const target={path:route.path,query,hash:route.hash};
  const key=router.resolve(target).fullPath;
  if(key===route.fullPath||writing.has(key))return;
  writing.add(key);void router.replace(target).then(()=>remember()).finally(()=>writing.delete(key));
}
watch([city,pickedId,pickedTab,pickedBuilding,pickedSaleable],writeMapUrl,{flush:"post"});
async function restoreRoute(initial=false){
  if(!onCityPage() || writing.has(route.fullPath))return;
  const epoch=++routeEpoch;applying=true;
  const readPin=Number(route.query.pin),id=Number.isSafeInteger(readPin)&&readPin>0?readPin:initial?pickedId.value:undefined;
  try {
    let scope=String(route.query.city||"");
    if(!scope && id && (!initial || !saved?.city)){
      try {scope=(await getReProject(id)).city;}catch {scope=DEFAULT_PROJECT_CITY;}
    }
    if(!active||epoch!==routeEpoch)return;
    scope=scope || (initial?city.value:citiesReady.value?(cities.value[0]?.city || ""):DEFAULT_PROJECT_CITY);
    if(!initial){resetFilters();compactSearchOpen.value=false;}
    const changed=cityKey(city.value)!==cityKey(scope);
    city.value=displayProjectCity(scope);pickedId.value=id;
    pickedTab.value=mapTab(route.query.mapTab || (initial?saved?.tab:undefined));
    pickedBuilding.value=String(route.query.mapBuilding || (initial?saved?.building:"") || "");
    pickedSaleable.value=route.query.mapSaleable==="1" || Boolean(initial && !route.query.mapSaleable && saved?.saleable);
    if(initial||changed)await loadCity();
    if(!active||epoch!==routeEpoch)return;
    const pin=pickedId.value;if(pin && pickedTab.value!=="nearby")void nextTick(()=>map.value?.focusProject(pin));
  } finally {if(epoch===routeEpoch)applying=false;}
}
watch(()=>route?.fullPath,()=>{void restoreRoute();},{flush:"sync"});
onMounted(() => {
  document.addEventListener("fullscreenchange", fullChanged);
  document.addEventListener("visibilitychange", onVisible);
  void loadCities();
  void restoreRoute(true);
});
onBeforeUnmount(() => {
  active = false; request?.abort(); citiesRequest?.abort(); clearTimeout(poll);
  document.removeEventListener("fullscreenchange", fullChanged);
  document.removeEventListener("visibilitychange", onVisible);
});
defineExpose({ reveal, refreshInventory });
</script>

<template>
  <Teleport to="body" :disabled="!expandedInPage">
  <section ref="root" class="city-atlas" aria-label="城市在售项目地图" :class="{ 'has-picked': !!selected, 'expanded-in-page': expandedInPage }" @keydown.esc="handleEscape">
    <div class="atlas-stage">
    <ProjectMapPanel ref="map" class="atlas-canvas" mode="city" :city="city" :city-markers="mapped" :config="config"
      :selected-id="pickedId" :nearby="pickedTab==='nearby'" :pois="nearbyRows" :poi-id="activePoi" :picking-mode="pickingPoi"
      @select-project="select($event)" @pick-nearby="receivePoint" @select-poi="selectPoi($event,true)" />
    <div class="atlas-actions">
      <button type="button" @click="ledger"><el-icon><List /></el-icon>项目台账</button>
      <button v-if="canCreate" type="button" class="action-primary" @click="create"><el-icon><Plus /></el-icon>新建项目</button>
      <button type="button" class="square" :aria-label="full ? '退出全屏地图' : '全屏地图'" :title="full ? '退出全屏地图' : '全屏地图'" @click="toggleFull">
        <el-icon><component :is="full ? Expand : FullScreen" /></el-icon>
      </button>
    </div>
    <div class="atlas-finder" :class="{ 'finder-expanded': compactSearchOpen }">
      <header class="finder-head">
        <h1>在售项目</h1>
        <div class="city-select-wrap">
          <el-icon class="city-pin-icon"><Location /></el-icon>
          <el-select
            :model-value="scopeName"
            size="small"
            class="atlas-el-select atlas-el-select--city"
            aria-label="选择城市"
            placeholder="暂无在售城市"
            @change="(val: string) => chooseCity(val)"
          >
            <el-option v-for="c in cityOptions" :key="c" :label="c" :value="c" />
          </el-select>
        </div>
        <button v-if="selected" class="finder-toggle" type="button" :aria-expanded="compactSearchOpen" @click="compactSearchOpen = !compactSearchOpen">
          <el-icon><component :is="compactSearchOpen ? ArrowDown : Search" /></el-icon>{{ compactSearchOpen ? '收起' : '搜楼盘' }}
        </button>
      </header>
      <div class="finder-field">
        <el-input v-model="keyword" clearable aria-label="搜索本市在售项目" placeholder="搜楼盘名称、区域或地址" :prefix-icon="Search" />
        <el-select v-model="mode" size="small" clearable placeholder="合作方式" class="atlas-el-select atlas-el-select--mode" aria-label="合作方式">
          <el-option value="SELF_MANAGED" label="自营" />
          <el-option value="AGENCY" label="代理" />
          <el-option value="CO_SALE" label="联卖" />
        </el-select>
      </div>
      <div class="finder-status">
        <span v-if="busy" role="status">正在读取楼盘…</span>
        <button v-else-if="ready && shown.length" type="button" :aria-expanded="listOpen" @click="listOpen = !listOpen">
          {{ filtered ? '匹配' : '在售' }} {{ shown.length }} 个项目<span v-if="unlocated"> · {{ unlocated }} 个待定位</span> <el-icon><ArrowDown /></el-icon>
        </button>
        <span v-else-if="ready && filtered">没有匹配的在售项目 <button type="button" @click="resetFilters">清除筛选</button></span>
        <span v-else-if="ready">本市尚未登记在售项目</span>
        <button v-if="auth.hasPermission('biz_real_estate:governance')" type="button"
          @click="router.push('/apps/real_estate/settings/policies')">渠道治理规则</button>
        <button type="button" class="finder-refresh" aria-label="刷新项目" title="刷新项目" @click="refresh"><el-icon><Refresh /></el-icon></button>
      </div>
      <div v-if="dataIssue || citiesIssue || configIssue" class="finder-issue" role="alert">
        {{ [dataIssue,citiesIssue,configIssue].filter(Boolean).join(' · ') }} <button type="button" @click="refresh">重试</button>
      </div>
      <div v-if="listOpen && shown.length" class="finder-results" aria-label="项目清单">
        <button v-for="p in shown.slice(0,listLimit)" :key="p.projectId" type="button" :aria-pressed="pickedId === p.projectId" @click="select(p.projectId, true)">
          <span><b>{{ p.projectName }}</b><small>{{ [p.district,projectHasMapPoint(p) ? p.address : '待补地图位置'].filter(Boolean).join(' · ') }}</small></span>
          <span class="stock">{{ p.totalUnitCount ? '可售 '+p.availableUnitCount : '房源待录' }} <el-icon><ArrowRight /></el-icon></span>
        </button>
        <button v-if="shown.length > listLimit" type="button" class="more" @click="listLimit += 40">再看 {{ Math.min(shown.length - listLimit,40) }} 个项目</button>
      </div>
    </div>
    <button type="button" class="atlas-home" @click="map?.resetView()"><el-icon><Aim /></el-icon>查看全城</button>
    </div>
    <CityProjectDetails ref="details" v-if="selected" :key="selected.projectId" class="atlas-peek" :project="selected" :can-edit="canCreate" :tab="pickedTab" :building="pickedBuilding" :saleable="pickedSaleable"
      @close="closePanel" @open="openPage" @edit="edit" @tab="pickedTab = $event" @building="pickedBuilding = $event" @saleable="pickedSaleable = $event" @inventory="inventoryUpdated" @add-room="(p,b)=>emit('addRoom',p,b)">
      <template #nearby="{detail}"><CityProjectNearby ref="nearby" :project="selected" :panorama="detail?.panoramaUrl" :can-edit="canCreate" :picking="pickingPoi" :selected-id="activePoi"
        @rows="readPois" @select="selectPoi($event)" @pick="pickingPoi=$event" @fit="map?.focusNearby()" /></template>
    </CityProjectDetails>
  </section>
  </Teleport>
</template>

<style scoped>
.city-atlas { position: relative; isolation: isolate; display: flex; flex-flow: row wrap; width: 100%; height: 100%; overflow: hidden; background: var(--el-fill-color-light); color: var(--el-text-color-primary); container: atlas / inline-size; }
.atlas-stage { flex: 1; min-width: 0; min-height: 0; height: 100%; position: relative; isolation: isolate; overflow: hidden; container: map-stage / inline-size; }
.atlas-peek { flex: 0 0 clamp(345px, 32%, 480px); height: 100%; box-sizing: border-box; }
.city-atlas:fullscreen { width: 100vw; height: 100dvh; }
.city-atlas.expanded-in-page { position: fixed; inset: 0; z-index: 2200; width: 100vw; height: 100dvh; }
.atlas-canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
.atlas-finder, .atlas-actions, .atlas-home { position: absolute; z-index: 2; }
.atlas-finder, .atlas-actions button, .atlas-home {
  border: 1px solid var(--sb-border-color); border-radius: var(--sb-radius-control); background: var(--sb-stage-bg);
  color: var(--sb-text-primary); box-shadow: var(--sb-shadow-md);
}
.atlas-actions { top: 16px; right: 16px; display: flex; gap: 6px; }
.atlas-actions button, .atlas-home { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 38px; padding: 0 13px; color: inherit; font: inherit; font-size: 14px; cursor: pointer; }
.atlas-actions button:hover, .atlas-home:hover { background: var(--el-fill-color-light); }
.city-atlas :deep(.action-primary) { border: 1px solid var(--sb-primary-color); background: var(--sb-primary-color); color: var(--sb-on-primary); }
.city-atlas :deep(.action-primary:hover) { background: color-mix(in srgb, var(--sb-primary-color) 88%, var(--sb-text-primary)); }
.city-atlas :deep(.action-primary:active) { background: color-mix(in srgb, var(--sb-primary-color) 78%, var(--sb-text-primary)); }
.atlas-actions button:focus-visible, .atlas-finder :is(button, select):focus-visible, .atlas-home:focus-visible { outline: 2px solid var(--sb-primary-color); outline-offset: 2px; }
.atlas-actions .square { padding: 0; width: 38px; }
.atlas-finder { top: 16px; left: 16px; width: min(345px, 42%); max-height: calc(100% - 78px); display: flex; flex-direction: column; }
.finder-head, .finder-field, .finder-status { display: flex; align-items: center; gap: 8px; }
.finder-head { justify-content: space-between; padding: 13px 14px 10px; }
.finder-head h1 { margin: 0; font-size: 21px; font-weight: 650; line-height: 1.2; }
.finder-toggle { display: none; border: 0; background: transparent; color: var(--el-text-color-primary); font: inherit; cursor: pointer; }
.city-select-wrap {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}
.city-pin-icon {
  color: var(--sb-text-tertiary, #64748b);
  font-size: 14px;
}
.atlas-el-select--city {
  width: 92px;
}
.atlas-el-select--city :deep(.el-select__wrapper) {
  background: transparent !important;
  box-shadow: none !important;
  padding: 0 4px !important;
  min-height: 26px !important;
}
.finder-field { padding: 0 14px; }
.finder-field .el-input { flex: 1; min-width: 0; }
.atlas-el-select--mode {
  width: 96px;
  flex-shrink: 0;
}
.finder-status { justify-content: space-between; padding: 5px 10px 5px 14px; min-height: 39px; color: var(--el-text-color-regular); font-size: 13px; }
.finder-status button, .finder-issue button, .finder-results button { border: 0; background: transparent; color: inherit; font: inherit; cursor: pointer; }
.finder-status button { display: inline-flex; align-items: center; gap: 4px; padding: 4px 0; }
.finder-status .finder-refresh { width: 30px; height: 28px; justify-content: center; }
.finder-issue { margin: 0 14px 10px; color: var(--el-color-danger); font-size: 13px; }
.finder-issue button { text-decoration: underline; }
.finder-results { min-height: 0; overflow-y: auto; overscroll-behavior: contain; border-top: 1px solid var(--sb-border-subtle); }
.finder-results > button { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; min-height: 48px; padding: 7px 14px; text-align: left; }
.finder-results > button:hover { background: var(--sb-control-bg-hover); }
.finder-results > button[aria-pressed="true"] { background: var(--sb-badge-primary-bg); color: var(--sb-badge-primary-text); }
.finder-results > button > span:first-child { min-width: 0; }
.finder-results b, .finder-results small { display: block; overflow-wrap: anywhere; }
.finder-results b { font-size: 14px; }
.finder-results small, .stock { color: var(--el-text-color-regular); font-size: 12px; }
.stock { white-space: nowrap; }
.finder-results .more { justify-content: center; color: var(--sb-primary-color); }
.atlas-home { left: 16px; bottom: 22px; }

@container map-stage (max-width: 850px) {
  .atlas-actions { top: 10px; right: 10px; }
  .atlas-finder { top: 10px; left: 10px; }
}

@container map-stage (max-width: 600px) {
  .atlas-actions { top: auto; right: 8px; bottom: 26px; }
  .atlas-actions button, .atlas-home { padding-inline: 8px; }
  .atlas-finder { left: 8px; top: 8px; width: min(320px, calc(100% - 70px)); max-height: calc(100% - 70px); }
  .atlas-home { bottom: 26px; left: 8px; }
}

@container atlas (max-width: 730px) {
  .has-picked > .atlas-stage { flex: 0 0 100%; height: 43%; }
  .has-picked > .atlas-peek { flex: 0 0 100%; height: 57%; border-inline-start: 0; border-top: 1px solid var(--el-border-color); }
  .has-picked .finder-toggle { display: inline-flex; align-items: center; gap: 4px; min-height: 32px; font-size: 13px; }
  .has-picked .finder-head { gap: 4px; padding: 2px 9px; }
  .has-picked .finder-head h1 { font-size: 16px; }
  .has-picked .atlas-finder:not(.finder-expanded) :is(.finder-field, .finder-status, .finder-results) { display: none; }
}
</style>
