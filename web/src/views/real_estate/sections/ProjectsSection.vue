<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import {
  changeReUnitStatus,
  createOrUpdateReProject,
  createReVisitInvitation,
  getReMapConfig,
  getReProject,
  projectInventorySummaries,
  listReInfoLayers,
  listReProjects,
  listReProjectUnits,
  listReUnitsByModelNode,
  reportReUnitConflict,
  verifyReUnit,
  requestReUnitHold,
  resolveReEffectiveInfo,
  saveReModelBinding,
  upsertReInfoLayer,
  upsertReProjectUnits,
  type ReProjectRow,
  type ReTenantMapConfig,
  type ReUnitRow
} from "@/api/modules/real-estate";
import { useAuthStore } from "@/stores/modules/auth";
import { useRealEstateStore } from "@/stores/modules/real-estate";
import { downloadCsvFile, parseUnitsFromTableText, type ParsedUnitImportRow } from "@/utils/re-excel";
import { formatExactMoney, formatExactMoneyRange } from "@/utils/re-money";
import { useRoute, useRouter } from "vue-router";
import { emptyDossier, inventoryStamp, measurementFields, roomDossierRows, roomVerificationChoices, saleableRoom, type Sandtable, type OpeningRoom, type ProjectContact, type UnitEffectiveInfo } from "../../../../../shared/real-estate/project";
import RePriceReviews from "../RePriceReviews.vue";
import ReProjectInventoryEntry from "../ReProjectInventoryEntry.vue";
import ReProjectDossier from "../ReProjectDossier.vue";
import ReSandtable from "../ReSandtable.vue";
import RePublishedBuildingModels from "../RePublishedBuildingModels.vue";
import ProjectCityOverview from "../ProjectCityOverview.vue";
import ReProjectLocationPicker, { type ProjectLocationValue } from "../ReProjectLocationPicker.vue";
import { DEFAULT_PROJECT_CITY } from "../../../../../shared/real-estate/map-location";

const emit = defineEmits<{
  (e: "goMatch", oppId?: number): void;
  (e: "scheduleVisit", oppId: number, projectCode?: string, unitLabel?: string): void;
  (e: "goQuote", oppId?: number, projectId?: number, unitId?: number): void;
}>();

const route=useRoute();
const router=useRouter();
const cityOverview = ref<{ reveal(project: ReProjectRow): Promise<void>; refreshInventory(projectId: number): Promise<void> }>();
const isCityHome = computed(() => route?.params?.domain === "projects" &&
  route.params.page === "list" && !route.params.recordId && route.query.view !== "ledger");
const ledgerView = computed(() => route?.params?.page === "list" && !route?.params?.recordId && route?.query?.view === "ledger");
const authStore = useAuthStore();
const saleOnly=ref(false);
const checkOnly=ref(false);
const store = useRealEstateStore();

const canEditUnit = computed(() => authStore.hasPermission("biz_real_estate:unit"));
const canTrade = computed(() => authStore.hasPermission("biz_real_estate:trade"));

const activeSubTab = ref<"units" | "layers" | "model3d">("units");
const savedOutsideFilter = ref<ReProjectRow>();
const searchKeyword = ref(ledgerView.value ? String(route.query.ledgerKeyword || "") : "");
const saleModeFilter = ref(ledgerView.value ? String(route.query.ledgerMode || "") : "");
const includeInternalContacts = ref(true);

const loadingProjects = ref(false);
const hasMoreProjects = ref(false);
const listCursor = ref<number>();
const projectLoadIssue = ref("");
const projectListReady = ref(false);
const mapLoadIssue = ref("");
let projectsRequest = 0;
const loadingUnits = ref(false);
const unitLoadIssue = ref("");
const projects = ref<ReProjectRow[]>([]);
const mapConfig = ref<ReTenantMapConfig>({ mapProvider: "TIANDITU", mapApiKey: "" });
const units = ref<ReUnitRow[]>([]);
const buildingFilter = ref("");
const roomSearch = ref("");
const roomPage = ref(1);
const roomPageSize = 120;
const infoLayers = ref<any[]>([]);
const effectiveInfo = ref<any | null>(null);
const boundNodeUnits = ref<ReUnitRow[]>([]);
const selectedNodeId = ref("");

const effectiveQuery = reactive({
  phaseCode: "",
  buildingCode: "",
  unitLabel: ""
});

const selectedProject = computed(() =>
  projects.value.find((p) => p.id === store.selectedProjectId) || null
);

const filteredProjects = computed(() => {
  const kw = searchKeyword.value.trim().toLowerCase();
  return projects.value.filter((p) => {
    if (saleModeFilter.value && p.saleMode !== saleModeFilter.value) return false;
    if (!kw) return true;
    return [p.projectName, p.projectCode, p.city, p.district].some((v) =>
      String(v || "").toLowerCase().includes(kw)
    );
  });
});

const buildingOptions = computed(() => {
  const set = new Set<string>();
  units.value.forEach((u) => {
    if (u.buildingCode) set.add(u.buildingCode);
  });
  return Array.from(set);
});

const page = computed(() => String(route?.params?.page || ""));
const saleable = computed(() => units.value.filter(u=>saleableRoom(u,selectedProject.value || undefined)));
const filteredUnits = computed(() => units.value.filter(u=>
  (!buildingFilter.value || u.buildingCode===buildingFilter.value) &&
  (!roomSearch.value.trim() || [u.unitLabel,u.roomNo,u.layoutText].some(s=>s?.includes(roomSearch.value.trim()))) &&
  (!saleOnly.value || saleableRoom(u,selectedProject.value || undefined)) &&
  (!checkOnly.value || u.externalConflictFlag || (u.unitStatus==="AVAILABLE" && !saleableRoom(u,selectedProject.value || undefined)))
));
const roomPageItems = computed(()=>filteredUnits.value.slice((roomPage.value-1)*roomPageSize,roomPage.value*roomPageSize));
watch([roomSearch,buildingFilter,saleOnly,checkOnly,()=>selectedProject.value?.id],()=>{roomPage.value=1;});
watch(()=>filteredUnits.value.length, length=>{roomPage.value=Math.min(roomPage.value,Math.max(1,Math.ceil(length/roomPageSize)));});
function mapReturnContext(): Record<string, string> {
  if (ledgerView.value || route.query?.fromLedger === "1") {
    const ledger: Record<string, string> = { fromLedger: "1" };
    for (const key of ["mapCity", "pin", "mapTab", "mapBuilding", "mapSaleable", "ledgerKeyword", "ledgerMode"]) {
      if (typeof route.query[key] === "string") ledger[key] = route.query[key] as string;
    }
    if (ledgerView.value) {
      ledger.ledgerKeyword = searchKeyword.value;
      ledger.ledgerMode = saleModeFilter.value;
    }
    return ledger;
  }
  if (route.query?.fromMap !== "1") return {};
  const query: Record<string, string> = { fromMap: "1", mapCity: String(route.query.mapCity || DEFAULT_PROJECT_CITY) };
  if (["model", "inventory", "nearby"].includes(String(route.query.mapTab))) query.mapTab = String(route.query.mapTab);
  if (typeof route.query.mapBuilding === "string") query.mapBuilding = route.query.mapBuilding;
  if (route.query.mapSaleable === "1") query.mapSaleable = "1";
  return query;
}
function openBuildingRooms(code:string){
  if(selectedProject.value && router)void router.push({path:"/apps/real_estate/projects/inventory/"+selectedProject.value.id,query:{...mapReturnContext(),building:code,saleable:"1"}});
}
function switchProject(id:number){
  const leaf=String(route?.params?.page || "inventory");
  const query = mapReturnContext();
  const target = projects.value.find(p => p.id === id);
  if (query.fromMap && target?.city) query.mapCity = target.city;
  if (id !== selectedProject.value?.id) { delete query.mapBuilding; delete query.mapSaleable; }
  if(router)void router.push({path:"/apps/real_estate/projects/"+(leaf==="list"?"inventory":leaf)+"/"+id,query});
}
function switchTab(tab: string | number) {
  if (tab === "map" && selectedProject.value) {
    openNearby(selectedProject.value);
    return false;
  }
  if (tab === activeSubTab.value) return true;
  if (!selectedProject.value || !router) return false;
  const leaf:Record<string,string>={model3d:"materials",units:"inventory",layers:"list"};
  const name=String(tab);
  if(leaf[name])void router.push({path:"/apps/real_estate/projects/"+leaf[name]+"/"+selectedProject.value.id,query:{...mapReturnContext(),...(name==="layers"?{tab:"facts"}:{})}});
  // The route guard can wait for the server. Keep the current pane until navigation commits.
  return false;
}
function backToProjectList(){
  if(!router)return;
  if (route.query?.fromLedger === "1") {
    const query = mapReturnContext();
    delete query.fromLedger;
    void router.push({path: "/apps/real_estate/projects/list", query: {...query, view: "ledger"}});
    return;
  }
  const fromMap = route.query?.fromMap === "1";
  const query = fromMap ? {city:String(route.query.mapCity || DEFAULT_PROJECT_CITY),pin:String(route.params.recordId),
    mapTab:route.query.mapTab,mapBuilding:route.query.mapBuilding,mapSaleable:route.query.mapSaleable} :
    ledgerView.value ? {city:route.query.mapCity,pin:route.query.pin,mapTab:route.query.mapTab,mapBuilding:route.query.mapBuilding,mapSaleable:route.query.mapSaleable} : {};
  void router.push({ path:"/apps/real_estate/projects/list",query });
}
function changeProjectView(mode: unknown) {
  if (mode === "LIST") backToProjectList();
  else if (selectedProject.value) enterProjectWorkspace(selectedProject.value.id);
}
function routeToProjectPage() {
  if(route?.params?.domain!=="projects")return;
  const leaf=String(route.params.page || "list");
  const id=Number(route.params.recordId);
  if(id>0)store.selectedProjectId=id;
  store.projectFilter.viewMode=leaf==="list" && !id?"LIST":"WORKSPACE";
  activeSubTab.value=leaf==="materials"?"model3d":route.query?.tab==="facts"?"layers":"units";
  checkOnly.value=leaf==="checks";saleOnly.value=route.query?.saleable==="1";
  buildingFilter.value=String(route.query?.building || "");
}
watch(()=>route?.fullPath,routeToProjectPage,{immediate:true});


interface MatrixFloorGroup {
  floorNo: number;
  items: ReUnitRow[];
}

interface MatrixBuildingGroup {
  buildingCode: string;
  floors: MatrixFloorGroup[];
}

const unitMatrixGroups = computed<MatrixBuildingGroup[]>(() => {
  const bMap = new Map<string, Map<number, ReUnitRow[]>>();
  for (const u of roomPageItems.value) {
    const bCode = u.buildingCode || "楼栋待核";
    const matchFloor = String(u.unitLabel || "").match(/(\d{1,2})\d{2}$/);
    const floor = u.floorNo ?? (matchFloor ? Number(matchFloor[1]) : 0);
    if (!bMap.has(bCode)) bMap.set(bCode, new Map());
    const fMap = bMap.get(bCode)!;
    if (!fMap.has(floor)) fMap.set(floor, []);
    fMap.get(floor)!.push(u);
  }
  return Array.from(bMap.entries()).map(([buildingCode, fMap]) => ({
    buildingCode,
    floors: Array.from(fMap.entries())
      .sort((a, b) => b[0] - a[0])
      .map(([floorNo, items]) => ({
        floorNo,
        items: items.sort((a, b) => String(a.unitLabel).localeCompare(String(b.unitLabel)))
      }))
  }));
});

const inspectedUnit = ref<ReUnitRow | null>(null);
const unitInspectorVisible = ref(false);
const roomInfo = ref<UnitEffectiveInfo>();
const roomInfoError = ref("");
let roomRead = 0;

async function openUnitInspector(unit: ReUnitRow) {
  const generation = ++roomRead;
  inspectedUnit.value = unit;
  unitInspectorVisible.value = true;
  roomInfo.value = undefined;
  roomInfoError.value = "";
  try {
    const details = await resolveReEffectiveInfo(unit.projectId, {phaseCode:unit.phaseCode, buildingCode:unit.buildingCode, unitLabel:unit.unitLabel});
    if (generation === roomRead) roomInfo.value = details;
  } catch (error: any) {
    if (generation === roomRead) roomInfoError.value = error?.message || "交付与产权资料读取失败";
  }
}

function enterProjectWorkspace(projectId: number) {
  if(router)void router.push({path: "/apps/real_estate/projects/inventory/"+projectId, query: mapReturnContext()});
}
function openNearby(project: ReProjectRow) {
  if(router)void router.push({path: "/apps/real_estate/projects/list", query: {city: project.city, pin: project.id, mapTab: "nearby"}});
}

function triggerUnitQuote(unit: ReUnitRow) {
  unitInspectorVisible.value = false;
  const oppId = store.selectedOpportunityId;
  if (!oppId) {
    ElMessage.warning("请先在顶部或「客户与公海」选定一位服务客户再发起报价");
    return;
  }
  emit("goQuote", oppId, selectedProject.value?.id, unit.id);
}

function triggerUnitVisitDirect(unit: ReUnitRow) {
  unitInspectorVisible.value = false;
  const oppId = store.selectedOpportunityId;
  if (oppId && selectedProject.value) {
    emit("scheduleVisit", oppId, selectedProject.value.projectCode, unit.unitLabel);
    return;
  }
  void triggerUnitCustomerAction(unit, "VISIT");
}

function saleModeLabel(mode?: string) {
  if (mode === "AGENCY" || mode === "AGENCY_SALE") return "代理/渠道";
  if (mode === "CO_SALE") return "联卖合作";
  return "自营新盘";
}

function visibleStatus(unit: ReUnitRow) {
  if (unit.externalConflictFlag) return "CONFLICT";
  if (unit.unitStatus === "AVAILABLE" && !saleableRoom(unit, selectedProject.value || undefined)) {
    return "TO_VERIFY";
  }
  return unit.unitStatus;
}
function unitStatusText(status: string) {
  const map: Record<string, string> = {
    AVAILABLE: "可售", CONFLICT:"外部冲突", TO_VERIFY:"待复核", HELD:"已锁房",
    FOR_SALE: "待复核", PENDING_VERIFY:"待复核", OFF_MARKET:"已停售", PAUSED:"已停售",
    HOLD_PENDING: "待代理确认锁房",
    LOCKED: "已锁房",
    SUBSCRIBED: "已认购",
    SIGNED: "已签约",
    OFF_SHELF: "已停售",
    SOLD: "已售"
  };
  return map[status] || status;
}

function unitStatusTag(status: string): "success" | "warning" | "info" | "danger" {
  if (status === "AVAILABLE" || status === "FOR_SALE") return "success";
  if (["HOLD_PENDING", "HELD", "LOCKED", "TO_VERIFY"].includes(status)) return "warning";
  if (status === "OFF_SHELF") return "info";
  return "danger";
}

async function loadProjects() {
  const sequence = ++projectsRequest;
  loadingProjects.value = true;
  projectLoadIssue.value = "";

  try {
    const projList = await listReProjects(includeInternalContacts.value, { keyword: searchKeyword.value.trim(), size: 50 });
    if (sequence !== projectsRequest) return;
    hasMoreProjects.value = projList.length === 50;
    listCursor.value = projList.at(-1)?.id;
    const linkedId = Number(route?.params?.recordId);
    if (linkedId > 0 && !projList.some(p => p.id === linkedId)) {
      projList.push(await getReProject(linkedId));
    }
    if (sequence !== projectsRequest) return;
    projects.value = projList;
    projectListReady.value = true;
    store.projects = projList;
    if (!linkedId && !projList.some(p => p.id === store.selectedProjectId) && projList.length) {
      store.selectedProjectId = projList[0].id;
    }
  } catch (err: any) {
    if (sequence === projectsRequest) projectLoadIssue.value = err?.response?.data?.message || err?.message || "加载在售项目失败";
  } finally {
    if (sequence === projectsRequest) loadingProjects.value = false;
  }
}

async function loadCityConfig() {
  try {
    mapConfig.value = await getReMapConfig();
    mapLoadIssue.value = "";
  } catch { mapLoadIssue.value = "地图配置读取失败"; }
}

async function loadMoreProjects() {
  if (!listCursor.value || loadingProjects.value) return;
  const sequence = projectsRequest;
  loadingProjects.value = true;
  try {
    const next = await listReProjects(includeInternalContacts.value, { beforeId: listCursor.value, keyword: searchKeyword.value.trim(), size: 50 });
    if (sequence === projectsRequest) {
      projects.value.push(...next.filter(p => !projects.value.some(existing => existing.id === p.id)));
      hasMoreProjects.value = next.length === 50;
      listCursor.value = next.at(-1)?.id;
    }
  } finally { if (sequence === projectsRequest) loadingProjects.value = false; }
}
let searchTimer: ReturnType<typeof setTimeout>;
watch(searchKeyword, () => { clearTimeout(searchTimer); searchTimer = setTimeout(loadProjects, 300); });
onBeforeUnmount(() => clearTimeout(searchTimer));

const linkedRoom=computed(()=>{
  const id=Number(route?.query?.unitId);
  return route?.params?.page==="inventory" && Number.isSafeInteger(id) && id>0 ? id : undefined;
});
const linkedRoomIssue=ref("");
function allProjectRooms(){
  if(!linkedRoom.value || !router)return;
  const query={...route.query};delete query.unitId;
  void router.replace({path:route.path,query});
}
let loadSequence=0;
async function loadSelectedProjectDetails(quiet=false) {
  const generation=++loadSequence;
  const pid = selectedProject.value?.id;
  if (!pid) {
    units.value = [];
    infoLayers.value = [];
    return;
  }
  if(!quiet) { loadingUnits.value = true; unitLoadIssue.value = ""; }
  try {
    if(quiet) {
      const fresh=await listReProjectUnits(pid,undefined,linkedRoom.value);
      if(generation===loadSequence && selectedProject.value?.id===pid)units.value=fresh;
      return;
    }
    const [unitRows, layerRows] = await Promise.all([
      listReProjectUnits(pid,undefined,linkedRoom.value),
      listReInfoLayers(pid).catch(() => [])
    ]);
    if(generation!==loadSequence || selectedProject.value?.id!==pid)return;
    units.value = unitRows;
    infoLayers.value = layerRows;
    if(linkedRoom.value) {
      const exact=unitRows.find(unit=>unit.id===linkedRoom.value && unit.projectId===pid);
      if(exact)void openUnitInspector(exact);
      else linkedRoomIssue.value="这条提醒关联的房号已无法查看";
    }
    const info = await resolveReEffectiveInfo(pid, {
      phaseCode: effectiveQuery.phaseCode || undefined,
      buildingCode: effectiveQuery.buildingCode || undefined,
      unitLabel: effectiveQuery.unitLabel || undefined
    }).catch(() => null);
    if(generation===loadSequence)effectiveInfo.value=info;
  } catch (err: any) {
    if(quiet)throw err;
    if (generation === loadSequence) unitLoadIssue.value = err?.response?.data?.message || err?.message || "房源读取失败";
  } finally {
    if(generation===loadSequence)loadingUnits.value = false;
  }
}

watch([() => selectedProject.value?.id,linkedRoom], () => {
  linkedRoomIssue.value="";unitInspectorVisible.value=false;inspectedUnit.value=null;roomRead++;
  units.value=[];infoLayers.value=[];effectiveInfo.value=null;
  buildingFilter.value = String(route?.query?.building || "");
  boundNodeUnits.value = [];
  selectedNodeId.value = "";
  loadSelectedProjectDetails();
});

// --- 新建/编辑项目弹窗（集成地图定位与小区选择器） ---
const projectDialogVisible = ref(false);
const editing = ref<ReProjectRow|null>(null);
const editTab = ref("address");
const saving = ref(false);
const dossier = ref(emptyDossier());
const model = ref<Sandtable|null>(null);
const rooms = ref<OpeningRoom[]>([]);
const contacts = ref<ProjectContact[]>([]);
const extra = reactive({registeredName:"",developerName:"",agencyName:"",propertyCompany:"",businessHours:""});
function resetRegistration(p?:ReProjectRow){
  editing.value=p || null;editTab.value="address";rooms.value=[];
  dossier.value=p?.dossier?JSON.parse(JSON.stringify(p.dossier)):emptyDossier();
  model.value=p?.sandtable?JSON.parse(JSON.stringify(p.sandtable)):null;
  contacts.value=(p?.contacts || []).map(c=>({...c}));
  Object.assign(extra,{registeredName:p?.registeredName||"",developerName:p?.developerName||"",agencyName:p?.agencyName||"",propertyCompany:p?.propertyCompany||"",businessHours:p?.businessHours||""});
}
const projectForm = reactive({
  projectCode: "",
  projectName: "",
  city: DEFAULT_PROJECT_CITY,
  district: "",
  address: "",
  salesOfficeAddress: "",
  longitude: undefined as number | undefined,
  latitude: undefined as number | undefined,
  coordSystem: "GCJ02",
  communityName: "",
  saleMode: "SELF_MANAGED",
  saleStatus: "ON_SALE",
  receivingLegalEntity: "",
  panoramaUrl: ""
});

function openNewProjectModal(city = DEFAULT_PROJECT_CITY) {
  resetRegistration();
  Object.assign(projectForm, {
    projectCode: `PRJ-${crypto.randomUUID().slice(0,8).toUpperCase()}`,
    projectName: "",
    city,
    district: "",
    address: "",
    salesOfficeAddress: "",
    longitude: undefined,
    latitude: undefined,
    coordSystem: mapConfig.value.mapProvider === "AMAP" ? "GCJ02" : "WGS84",
    communityName: "",
    saleMode: "SELF_MANAGED",
    saleStatus: "ON_SALE",
    receivingLegalEntity: "",
    panoramaUrl: ""
  });
  projectDialogVisible.value = true;
}

function openEditProjectModal(proj: ReProjectRow) {
  resetRegistration(proj);
  Object.assign(projectForm, {
    projectCode: proj.projectCode,
    projectName: proj.projectName,
    city: proj.city || "",
    district: proj.district || "",
    address: proj.address || "",
    salesOfficeAddress: proj.salesOfficeAddress || "",
    longitude: proj.longitude,
    latitude: proj.latitude,
    coordSystem: proj.coordSystem || (mapConfig.value.mapProvider === "AMAP" ? "GCJ02" : "WGS84"),
    communityName: "",
    saleMode: proj.saleMode === "AGENCY" ? "AGENCY" : "SELF_MANAGED",
    saleStatus: proj.saleStatus || "ON_SALE",
    receivingLegalEntity: proj.receivingLegalEntity || "",
    panoramaUrl: proj.panoramaUrl || ""
  });
  projectDialogVisible.value = true;
}

function handleLocationUpdate(val: ProjectLocationValue) {
  projectForm.city = val.city;
  projectForm.district = val.district;
  projectForm.address = val.address;
  projectForm.salesOfficeAddress = val.salesOfficeAddress;
  projectForm.longitude = val.longitude;
  projectForm.latitude = val.latitude;
  projectForm.coordSystem = val.coordSystem || "GCJ02";
  projectForm.communityName = val.communityName || "";
}

function adoptPickedCommunityName(name: string, replace = false) {
  if (name && (replace || !projectForm.projectName.trim() || projectForm.projectName === projectForm.communityName)) {
    projectForm.projectName = name;
  }
}

async function submitProject(startRooms = false) {
  if (!projectForm.projectCode.trim() || !projectForm.projectName.trim() || !projectForm.city.trim()) {
    ElMessage.warning("请填写项目编码、项目名称及所在城市");
    return;
  }
  if(saving.value)return;
  if(dossier.value.buildings.some(b=>!b.code.trim()) || rooms.value.some(r=>!r.buildingCode.trim() || !r.roomNo.trim() || !(Number(r.totalPrice)>0))){
    editTab.value="buildings";ElMessage.warning("请填写楼栋编号，首批房号还需房号和总价");return;
  }
  saving.value=true;
  let persisted=false;
  try {
  const saved = await createOrUpdateReProject({
    ...extra,contacts:contacts.value,
    inventoryFreshnessHours:editing.value?.inventoryFreshnessHours,
    registration:{createOnly:!editing.value,expectedVersion:editing.value?.version,dossier:dossier.value,
      model:model.value?{assetId:model.value.assetId,nodes:model.value.nodes}:undefined,openingUnits:rooms.value},
    projectCode: projectForm.projectCode,
    projectName: projectForm.projectName,
    city: projectForm.city,
    district: projectForm.district || undefined,
    address: projectForm.address || undefined,
    salesOfficeAddress: projectForm.salesOfficeAddress || undefined,
    longitude: projectForm.longitude,
    latitude: projectForm.latitude,
    coordSystem: projectForm.coordSystem,
    panoramaUrl: projectForm.panoramaUrl || undefined,
    saleMode: projectForm.saleMode,
    saleStatus: projectForm.saleStatus,
    receivingLegalEntity: projectForm.receivingLegalEntity || undefined
  });
  persisted=true;
  ElMessage.success(isCityHome.value && saved.saleStatus!=="ON_SALE" ? "项目资料已保存，可在项目台账查看" : "项目资料已保存");
  projectDialogVisible.value = false;
  store.selectedProjectId = saved.id;
  if (cityOverview.value) {
    await cityOverview.value.reveal(saved);
    return;
  }
  await loadProjects();
  if (ledgerView.value || editing.value) {
    savedOutsideFilter.value=ledgerView.value && !filteredProjects.value.some(row=>row.id===saved.id) ? saved : undefined;
    if (startRooms && canEditUnit.value) openEntry("room", saved);
    return;
  }
  await loadSelectedProjectDetails();
  const leaf=model.value?"materials":"inventory";
  if(router)await router.push("/apps/real_estate/projects/"+leaf+"/"+saved.id);
  } catch(err:any){
    if(persisted) ElMessage.warning("项目已保存，暂未刷新显示，可从项目台账重新打开。");
    else ElMessage.error(err?.response?.data?.message || err?.message || "项目保存失败，请核对后重试");
  }
  finally {saving.value=false;}
}

// --- 单套快速动作：约带看 / 申请锁房 / 停售恢复 / 外联冲突 ---
const actionOppDialogVisible = ref(false);
const actionMode = ref<"VISIT" | "HOLD">("HOLD");
const actionTargetUnit = ref<ReUnitRow | null>(null);
const actionOppId = ref<number | undefined>(undefined);
const actionVisitTime = ref(new Date(Date.now() + 3600 * 1000 * 24).toISOString().slice(0, 19));

async function triggerUnitCustomerAction(unit: ReUnitRow, mode: "VISIT" | "HOLD") {
  await store.ensureOpportunities();
  actionMode.value = mode;
  actionTargetUnit.value = unit;
  actionOppId.value = store.selectedOpportunityId;
  actionOppDialogVisible.value = true;
}

async function confirmUnitCustomerAction() {
  if (!actionTargetUnit.value || !actionOppId.value || !selectedProject.value) {
    ElMessage.warning("请选择对应客户家庭");
    return;
  }
  if (actionMode.value === "HOLD") {
    await requestReUnitHold({
      unitId: actionTargetUnit.value.id,
      opportunityId: actionOppId.value
    });
    ElMessage.success(`已为 ${actionTargetUnit.value.unitLabel} 提交锁房申请`);
    await loadSelectedProjectDetails();
  } else {
    await createReVisitInvitation({
      opportunityId: actionOppId.value,
      visitKind: "FIRST_VISIT",
      channel: "IN_PERSON",
      purpose: "案场实勘",
      candidateTime: actionVisitTime.value,
      projectCode: selectedProject.value.projectCode,
      unitLabels: [actionTargetUnit.value.unitLabel],
      location: selectedProject.value.salesOfficeAddress || selectedProject.value.projectName
    });
    ElMessage.success("已发起带看邀约");
  }
  actionOppDialogVisible.value = false;
}

async function handleToggleOffShelf(unit: ReUnitRow) {
  const nextStatus = unit.unitStatus === "OFF_SHELF" ? "AVAILABLE" : "OFF_SHELF";
  const label = nextStatus === "OFF_SHELF" ? "停售" : "恢复可售";
  const { value: reason } = await ElMessageBox.prompt(`确认对 ${unit.unitLabel} 执行「${label}」？请填写原因：`, "房态变更确认", {
    inputPlaceholder: "如：案场最新价表调整 / 已重新核验可售",
    inputValue: label
  });
  await changeReUnitStatus(unit.id, nextStatus, reason || label);
  ElMessage.success(`已更新为${label}`);
  await loadSelectedProjectDetails();
}

async function handleMarkConflict(unit: ReUnitRow) {
  const { value: conflictNote } = await ElMessageBox.prompt(
    `请输入 ${unit.unitLabel} 的外部渠道冲突说明：`,
    "标记外部销控冲突",
    { inputPlaceholder: "如：外部渠道反馈该房已草签，请案场核实" }
  );
  await reportReUnitConflict(unit.id, "EXTERNAL_CLAIMED", conflictNote || "外部状态冲突");
  ElMessage.warning("已标记销控冲突并推送复核提醒");
  await loadSelectedProjectDetails();
}

const verificationUnit = ref<ReUnitRow | null>(null);
const verificationOpen = ref(false);
const verificationStatus = ref("");
const verificationEvidence = ref("");
const verifying = ref(false);
function openVerification(unit: ReUnitRow) {
  verificationUnit.value = unit;
  const choices = roomVerificationChoices(unit.unitStatus);
  verificationStatus.value = choices.length === 1 ? choices[0] : "";
  verificationEvidence.value = "";
  unitInspectorVisible.value = false;
  verificationOpen.value = true;
}
async function submitVerification() {
  const unit = verificationUnit.value;
  if (!unit || !verificationStatus.value || !verificationEvidence.value.trim() || verifying.value) return;
  verifying.value = true;
  try {
    await verifyReUnit(unit, verificationStatus.value, verificationEvidence.value.trim());
    verificationOpen.value = false;
    ElMessage.success("房态已核验");
    await loadSelectedProjectDetails();
  } catch (error: any) {
    ElMessage.error(error?.response?.data?.message || error?.message || "提交失败，请刷新房态核对");
  } finally {
    verifying.value = false;
  }
}

// --- Excel / CSV 批量导入销控（预检 -> 发布） ---
const importDrawerVisible = ref(false);
const rawTableText = ref("");
const parsedImportRows = ref<ParsedUnitImportRow[]>([]);
const importParseErrors = ref<string[]>([]);
const previewSummary = ref<any | null>(null);
const importingUnits = ref(false);

function openImportDrawer() {
  rawTableText.value = "";
  parsedImportRows.value = [];
  importParseErrors.value = [];
  previewSummary.value = null;
  importDrawerVisible.value = true;
}

function downloadImportTemplate() {
  downloadCsvFile(
    `unit-import-template-${selectedProject.value?.projectCode || "project"}.csv`,
    ["楼栋", "单元", "楼层", "房号", "户型", "面积", "总价(元)", "备案价(元)", "最大折扣(%)", "状态", "套内建筑面积(㎡)", "分摊面积(㎡)", "净高(米)", "备案房号", "权利限制"],
    [
      ["1#", "1", "12", "1201", "三室两厅两卫", "118.50", "4580000", "4680000", "3.0", "AVAILABLE"],
      ["1#", "1", "12", "1202", "四室两厅两卫", "139.00", "5620000", "5750000", "3.0", "AVAILABLE"]
    ]
  );
}

function handleCsvFileUpload(file: File) {
  const reader = new FileReader();
  reader.onload = () => {
    rawTableText.value = String(reader.result || "");
    parseCurrentImportText();
  };
  reader.readAsText(file, "utf-8");
  return false;
}

function parseCurrentImportText() {
  const result = parseUnitsFromTableText(rawTableText.value);
  parsedImportRows.value = result.rows;
  importParseErrors.value = result.errors;
  previewSummary.value = null;
}

async function runImportPreview() {
  if (!selectedProject.value || !parsedImportRows.value.length) {
    ElMessage.warning("请先上传或粘贴有效房源数据");
    return;
  }
  importingUnits.value = true;
  try {
    previewSummary.value = await upsertReProjectUnits(selectedProject.value.id, {
      previewOnly: true,
      units: parsedImportRows.value
    });
  } finally {
    importingUnits.value = false;
  }
}

async function commitImportPublish() {
  if (!selectedProject.value || !parsedImportRows.value.length) return;
  importingUnits.value = true;
  try {
    await upsertReProjectUnits(selectedProject.value.id, {
      previewOnly: false,
      units: parsedImportRows.value
    });
    ElMessage.success(`已处理 ${parsedImportRows.value.length} 套房源，已有房号的新价格可在价格维护中复核`);
    importDrawerVisible.value = false;
    await loadProjects();
    await loadSelectedProjectDetails();
  } finally {
    importingUnits.value = false;
  }
}

// --- 分层信息口径 (info-layers) ---
const layerDialogVisible = ref(false);
const emptyLayer = () => ({
  scopeLevel: "BUILDING",
  scopeRefCode: "",
  infoCategory: "DELIVERY",
  deliveryStatus: "",
  expectedDeliveryDate: "",
  contractDeliveryDate: "",
  actualDeliveryDate: "",
  decorationType: "",
  decorationChecklistJson: "",
  landUsage: "",
  rightNature: "",
  certNo: "",
  verifyStatus: "PENDING_VERIFY",
  sourceRef: ""
});
const layerForm = reactive(emptyLayer());
const scopeChoices = computed(() => {
  if (layerForm.scopeLevel === "UNIT") return units.value.map(r => r.unitLabel);
  if (layerForm.scopeLevel === "BUILDING") return buildingOptions.value;
  return [...new Set(units.value.map(r=>r.phaseCode).filter((v):v is string=>Boolean(v)))];
});
function newLayer() {
  Object.assign(layerForm, emptyLayer());
  layerDialogVisible.value = true;
}

async function submitInfoLayer() {
  if (!selectedProject.value) return;
  if (layerForm.scopeLevel !== "PROJECT" && !layerForm.scopeRefCode.trim()) {
    ElMessage.warning("请选择这份资料适用的分期、楼栋或房号"); return;
  }
  if (layerForm.verifyStatus === "VERIFIED" && !layerForm.sourceRef.trim()) {
    ElMessage.warning("请填写用于核对的文件或单号"); return;
  }
  await upsertReInfoLayer(selectedProject.value.id, {
    ...layerForm,
    scopeRefCode:layerForm.scopeLevel === "PROJECT" ? undefined : layerForm.scopeRefCode.trim(),
    contractDeliveryDate: layerForm.contractDeliveryDate || undefined,
    actualDeliveryDate: layerForm.actualDeliveryDate || undefined,
    expectedDeliveryDate: layerForm.expectedDeliveryDate || undefined
  });
  ElMessage.success("分层口径已保存");
  layerDialogVisible.value = false;
  await loadSelectedProjectDetails();
}

async function refreshEffectiveInfo() {
  if (!selectedProject.value) return;
  effectiveInfo.value = await resolveReEffectiveInfo(selectedProject.value.id, {
    phaseCode: effectiveQuery.phaseCode || undefined,
    buildingCode: effectiveQuery.buildingCode || undefined,
    unitLabel: effectiveQuery.unitLabel || undefined
  });
}

// --- 3D 沙盘节点绑定 ---
const bindingForm = reactive({
  assetVersion: "v1.0",
  modelUrl: "",
  buildingCode: "",
  nodeId: "",
  verifyStatus: "PENDING_VERIFY",
  published: false,
  precisionNote: ""
});

async function submitModelBinding() {
  if (!selectedProject.value) return;
  await saveReModelBinding(selectedProject.value.id, { ...bindingForm });
  ElMessage.success("3D 沙盘节点绑定已保存");
  await loadProjects();
}

async function inspectBoundNodeUnits(nodeId: string) {
  if (!selectedProject.value) return;
  selectedNodeId.value = nodeId;
  boundNodeUnits.value = await listReUnitsByModelNode(selectedProject.value.id, nodeId);
}

const entry = ref<{kind: "room" | "building"; project: ReProjectRow; building?: string}>();
function openEntry(kind: "room" | "building", project: ReProjectRow, building?: string) {
  if (canEditUnit.value) entry.value = {kind, project, building};
}
function addMapRoom(project:ReProjectRow, building?:string) { openEntry("room",project,building); }
function buildingSaved(project: ReProjectRow) {
  const existing = projects.value.find(item => item.id === project.id);
  if (existing) {
    existing.dossier = project.dossier;
    existing.version = project.version;
  }
}
async function roomSaved(room: ReUnitRow) {
  if (isCityHome.value) {
    try { await cityOverview.value?.refreshInventory(room.projectId); }
    catch { ElMessage.warning("房号已保存，可刷新地图查看最新房源。"); }
    return;
  }
  if (selectedProject.value?.id === room.projectId && store.projectFilter.viewMode === "WORKSPACE") {
    buildingFilter.value = room.buildingCode;
    roomSearch.value = "";
    saleOnly.value = false;
    roomPage.value = 1;
    await loadSelectedProjectDetails();
  }
  try {
    const [summary] = await projectInventorySummaries([room.projectId]);
    const project = projects.value.find(p => p.id === room.projectId);
    if (summary && project) project.inventory = summary;
  } catch { ElMessage.warning("房号已保存，暂未取到最新库存，可刷新项目重试。"); }
}
function clearRoomFilters() { buildingFilter.value = ""; roomSearch.value = ""; saleOnly.value = false; }
function clearProjectFilters() { searchKeyword.value = ""; saleModeFilter.value = ""; }

let inventoryTimer: ReturnType<typeof setTimeout> | undefined;
let active=true;
const inventoryNotice=ref("");
async function pollInventory() {
  if(!active)return;
  try {
    if(document.visibilityState==="visible" && !loadingProjects.value){
      if(store.projectFilter.viewMode==="WORKSPACE"){
        const project=selectedProject.value;
        if (project && !loadingUnits.value) {
          const [current]=await projectInventorySummaries([project.id]);
          if (current && selectedProject.value?.id===project.id && inventoryStamp(current)!==inventoryStamp(project.inventory)) {
            if (project.inventory?.projectVersion!==current.projectVersion) {
              const revised=await getReProject(project.id);
              if (selectedProject.value?.id!==project.id) return;
              Object.assign(project,revised);
            }
            await loadSelectedProjectDetails(true);
            project.inventory=current;
          }
        }
      } else {
        const ids=filteredProjects.value.map(p=>p.id);
        const counts=new Map<number, NonNullable<ReProjectRow["inventory"]>>();
        for(let i=0;i<ids.length;i+=200){
          const page=await projectInventorySummaries(ids.slice(i,i+200));
          page.forEach(s=>counts.set(s.projectId,s));
        }
        projects.value.forEach(p=>{if(counts.has(p.id))p.inventory=counts.get(p.id);});

      }
      inventoryNotice.value="";
    }
  } catch {inventoryNotice.value="房态同步中断，当前显示上次读取的记录。请刷新核对后办理。";}
  finally {if(active)inventoryTimer=setTimeout(pollInventory,inventoryNotice.value?15000:4000);}
}
onMounted(()=>{
  void loadCityConfig();
  if (isCityHome.value) return;
  void loadProjects();inventoryTimer=setTimeout(pollInventory,4000);
});
onBeforeUnmount(()=>{active=false;clearTimeout(inventoryTimer);loadSequence++;projectsRequest++;});
</script>

<template>
  <section class="re-projects-page" :class="{ 're-projects-page--atlas': isCityHome }">
    <ProjectCityOverview v-if="isCityHome" ref="cityOverview" :config="mapConfig" :config-issue="mapLoadIssue" :can-create="canEditUnit"
      @create="openNewProjectModal" @edit="openEditProjectModal" @add-room="addMapRoom" @reload-config="loadCityConfig" />
    <template v-else>
    <h2 v-if="!projectListReady || projectLoadIssue">在售项目与销控</h2>
    <el-alert v-if="projectLoadIssue" type="error" :closable="false"><template #title>{{ projectLoadIssue }} <el-button link @click="loadProjects">重试</el-button></template></el-alert>
    <p v-else-if="!projectListReady" role="status">正在读取项目…</p>
    <template v-else>
    <el-alert v-if="inventoryNotice" :title="inventoryNotice" type="warning" :closable="false" />
    <p v-if="linkedRoom" role="status">{{linkedRoomIssue || "当前显示提醒关联的房号"}} <el-button link type="primary" @click="allProjectRooms">查看本项目全部房号</el-button></p>
    <div v-if="!(selectedProject && store.projectFilter.viewMode === 'WORKSPACE' && ['pricing', 'inventory', 'checks', 'materials'].includes(page))" class="re-top-bar">
      <div class="re-title-group">
        <h2>{{ ledgerView ? '项目台账' : '在售项目与销控' }}</h2>
        <el-button v-if="ledgerView" size="small" @click="backToProjectList">返回城市地图</el-button>
        <el-radio-group v-if="!ledgerView" :model-value="store.projectFilter.viewMode" @change="changeProjectView" size="small">
          <el-radio-button value="LIST">项目总览 ({{ filteredProjects.length }})</el-radio-button>
          <el-radio-button v-if="selectedProject" value="WORKSPACE">{{ selectedProject.projectName }} 销控工作台</el-radio-button>
        </el-radio-group>
      </div>
      <div class="re-toolbar">
        <el-input v-model="searchKeyword" placeholder="搜项目名称/城市/区域" clearable style="width: 210px" />
        <el-select v-model="saleModeFilter" placeholder="合作方式" clearable style="width: 130px">
          <el-option label="自营新盘" value="SELF_MANAGED" />
          <el-option label="代理/渠道" value="AGENCY" />
        </el-select>
        <el-button v-if="canEditUnit && (ledgerView || !selectedProject)" type="primary" @click="openNewProjectModal(String(route.query?.mapCity || DEFAULT_PROJECT_CITY))">新建项目</el-button>
        <el-button @click="loadProjects">刷新项目</el-button>
      </div>
    </div>

    <el-alert v-if="ledgerView && savedOutsideFilter && !filteredProjects.some(row=>row.id===savedOutsideFilter?.id)" type="info" @close="savedOutsideFilter=undefined">
      <template #title>已保存「{{ savedOutsideFilter.projectName }}」，当前筛选未显示这个项目。
        <el-button link @click="enterProjectWorkspace(savedOutsideFilter!.id)">查看房源</el-button>
      </template>
    </el-alert>
    <!-- 项目总览列表 -->
    <el-row v-if="store.projectFilter.viewMode === 'LIST' || !selectedProject" :gutter="12" style="margin-bottom: 14px" v-loading="loadingProjects">
      <el-col v-for="proj in filteredProjects" :key="proj.id" :xs="24" :md="12" :lg="8" style="margin-bottom: 10px">
        <el-card
          shadow="hover"
          :class="['re-project-card', { active: selectedProject?.id === proj.id }]"
          @click="enterProjectWorkspace(proj.id)"
        >
          <div class="re-proj-head">
            <div>
              <strong>{{ proj.projectName }}</strong>
              <div class="re-muted">{{ proj.city }} {{ proj.district || "" }} · {{ proj.projectCode }}</div>
            </div>
            <el-tag size="small" :type="proj.inventoryStale ? 'warning' : 'success'">
              {{ proj.inventoryStale ? "待核实销控" : "已核实" }}
            </el-tag>
          </div>
          <div class="re-proj-metrics">
            <span>可售总价 {{ proj.inventory?.minPrice!=null && proj.inventory?.maxPrice!=null ? formatExactMoneyRange(proj.inventory.minPrice, proj.inventory.maxPrice) : proj.inventory?.availableUnits ? '按房号查看报价' : '暂无报价' }}</span>
            <span>在售 {{ proj.inventory?.availableUnits ?? "待核" }} 套 · {{ saleModeLabel(proj.saleMode) }}</span>
          </div>
          <div class="re-muted">
            <span>案场：{{ proj.salesOfficeAddress || "-" }}</span>
          </div>
          <div class="ledger-actions" @click.stop>
            <el-button link type="primary" @click="enterProjectWorkspace(proj.id)">查看房源</el-button>
            <template v-if="canEditUnit">
              <el-button link @click="openEntry('building',proj)">新增楼栋</el-button>
              <el-button link @click="openEntry('room',proj)">录入房号</el-button>
              <el-button link @click="openEditProjectModal(proj)">编辑资料</el-button>
            </template>
          </div>
        </el-card>
      </el-col>
      <el-col v-if="!filteredProjects.length && !loadingProjects" :span="24">
        <el-empty :description="searchKeyword || saleModeFilter ? '没有符合当前筛选条件的项目' : '项目台账暂无楼盘'">
          <el-button v-if="searchKeyword || saleModeFilter" @click="clearProjectFilters">清除筛选</el-button>
          <el-button v-else-if="canEditUnit" type="primary" @click="openNewProjectModal(String(route.query?.mapCity || DEFAULT_PROJECT_CITY))">登记第一个项目</el-button>
        </el-empty>
      </el-col>
    </el-row>

    <el-button v-if="hasMoreProjects && store.projectFilter.viewMode === 'LIST'" :loading="loadingProjects" @click="loadMoreProjects">加载更多楼盘</el-button>

    <el-card v-if="selectedProject && store.projectFilter.viewMode === 'WORKSPACE'" shadow="never">
      <template #header>
        <div class="re-card-header">
          <div class="re-toolbar">
            <el-button v-if="!['pricing', 'checks'].includes(page)" size="small" @click="backToProjectList">{{ route.query?.fromLedger === '1' ? '返回项目台账' : '返回城市地图' }}</el-button>
            <el-select :model-value="store.selectedProjectId" @change="switchProject" size="small" style="width: 190px">
              <el-option v-for="p in projects" :key="p.id" :label="p.projectName" :value="p.id" />
            </el-select>
            <span v-if="!['pricing', 'checks'].includes(page) && selectedProject.contacts?.length" class="re-muted">
              案场联系：{{ selectedProject.contacts.map((c) => `${c.name || c.contactName || ""}(${c.phone || c.role || ""})`).join(" / ") }}
            </span>
          </div>
          <div class="re-toolbar">
            <el-button v-if="canEditUnit && !['pricing', 'checks'].includes(page)" size="small" @click="openEditProjectModal(selectedProject)">编辑位置与资料</el-button>
            <el-button v-if="page === 'inventory' || !page" size="small" type="primary" plain @click="emit('goMatch', store.selectedOpportunityId)">去帮客户选房</el-button>
            <el-button v-if="canTrade && (page === 'inventory' || !page)" size="small" @click="emit('goQuote', store.selectedOpportunityId, selectedProject.id)">发起报价</el-button>
          </div>
        </div>
      </template>

      <el-tabs :model-value="activeSubTab" :before-leave="switchTab" :class="{ 're-single-tab': ['pricing', 'checks'].includes(page) }">
        <!-- Tab 1: 房源销控与 Excel 批量导入（可视化销控矩阵 + 表格） -->
        <el-tab-pane label="房源销控" name="units">
          <RePriceReviews v-if="canEditUnit && selectedProject && String(route?.params.page)==='pricing'" :project-id="selectedProject.id" @changed="loadSelectedProjectDetails()"/>
          <div class="re-toolbar" style="margin-bottom: 10px; justify-content: space-between">
            <div class="re-toolbar">
              <el-radio-group v-model="store.projectFilter.unitViewMode" size="small">
                <el-radio-button value="MATRIX">销控矩阵图</el-radio-button>
                <el-radio-button value="TABLE">明细表格</el-radio-button>
              </el-radio-group>
              <el-select v-model="buildingFilter" placeholder="全部楼栋" clearable size="small" style="width: 130px">
                <el-option v-for="b in buildingOptions" :key="b" :label="b" :value="b" />
              </el-select>
              <el-checkbox v-model="saleOnly">仅看当前可售</el-checkbox><span class="re-muted">显示 {{ filteredUnits.length }} 套 · 本项目可售 {{ saleable.length }} 套</span>
              <el-input v-model="roomSearch" type="search" clearable placeholder="查房号或户型" style="width:160px"/>
            </div>
            <div class="re-toolbar">
              <template v-if="canEditUnit && !checkOnly && !linkedRoom">
                <el-button size="small" type="primary" @click="openEntry('room',selectedProject,buildingFilter)">录入房号</el-button>
                <el-button size="small" @click="openEntry('building',selectedProject)">新增楼栋</el-button>
                <el-button size="small" @click="openImportDrawer">Excel/CSV 批量导入</el-button>
              </template>
              <el-button size="small" @click="loadSelectedProjectDetails()">刷新房源</el-button>
            </div>
          </div>

          <el-alert v-if="unitLoadIssue" type="error" :closable="false"><template #title>{{ unitLoadIssue }} <el-button link @click="loadSelectedProjectDetails()">重试</el-button></template></el-alert>
          <el-empty v-else-if="!loadingUnits && !filteredUnits.length" :description="checkOnly ? '当前没有待核验的房号' : linkedRoom ? '未找到关联房号' : units.length ? '没有符合筛选条件的房号' : '本项目还没有录入房号'">
            <el-button v-if="!checkOnly && !linkedRoom && (buildingFilter || roomSearch || saleOnly)" @click="clearRoomFilters">清除房源筛选</el-button>
            <el-button v-else-if="canEditUnit && !checkOnly && !linkedRoom && !units.length" type="primary" @click="openEntry('room',selectedProject)">录入第一套房</el-button>
          </el-empty>
          <div v-else-if="store.projectFilter.unitViewMode === 'MATRIX'" v-loading="loadingUnits">
            <div class="re-matrix-legend">
              <span><i class="dot dot-avail" /> 可售</span>
              <span><i class="dot dot-lock" /> 已锁或待确认</span>
              <span><i class="dot dot-sub" /> 已认购</span>
              <span><i class="dot dot-sold" /> 已签约/售</span>
              <span><i class="dot dot-off" /> 停售</span>
              <span><i class="dot dot-check" /> 待复核或有冲突</span>
            </div>
            <div v-for="bld in unitMatrixGroups" :key="bld.buildingCode" class="re-building-block">
              <div class="re-bld-header">{{ bld.buildingCode }} 楼栋销控矩阵</div>
              <div v-for="fl in bld.floors" :key="fl.floorNo" class="re-floor-row">
                <div class="re-floor-badge">{{ fl.floorNo || "待核" }}F</div>
                <div class="re-floor-cells">
                  <button
                    v-for="unit in fl.items"
                    :key="unit.id"
                    type="button"
                    :class="['re-unit-cell', `st-${visibleStatus(unit).toLowerCase()}`]"
                    @click="openUnitInspector(unit)"
                  >
                    <div class="u-num">{{ unit.unitLabel }}</div>
                    <div class="u-status">{{ unitStatusText(visibleStatus(unit)) }}</div>
                    <div class="u-meta">{{ unit.layoutText || "-" }} · {{ unit.areaSqm || "-" }}㎡</div>
                    <div class="u-price">{{ formatExactMoney(unit.totalPrice) }}</div>
                  </button>
                </div>
              </div>
            </div>
          </div>

          <el-table v-else v-loading="loadingUnits" :data="roomPageItems" size="small" border>
            <el-table-column prop="buildingCode" label="楼栋" width="80" />
            <el-table-column prop="unitLabel" label="房号" min-width="115" />
            <el-table-column prop="layoutText" label="户型" min-width="120" />
            <el-table-column prop="areaSqm" label="面积(㎡)" width="90" />
            <el-table-column label="表价（精确到元）" min-width="145">
              <template #default="{ row }">{{ formatExactMoney(row.totalPrice) }}</template>
            </el-table-column>
            <el-table-column label="状态" width="130">
              <template #default="{ row }">
                <el-tag size="small" :type="unitStatusTag(visibleStatus(row))">{{ unitStatusText(visibleStatus(row)) }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column label="操作" min-width="250" fixed="right">
              <template #default="{ row }">
                <el-button
                  v-if="saleableRoom(row,selectedProject || undefined)"
                  size="small"
                  link
                  type="primary"
                  @click="triggerUnitCustomerAction(row, 'VISIT')"
                >
                  约带看
                </el-button>
                <el-button
                  v-if="canTrade && saleableRoom(row, selectedProject || undefined)"
                  size="small"
                  link
                  type="success"
                  @click="triggerUnitCustomerAction(row, 'HOLD')"
                >
                  申请锁房
                </el-button>
                <el-button
                  v-if="canEditUnit && (row.unitStatus === 'AVAILABLE' || row.unitStatus === 'FOR_SALE' || row.unitStatus === 'OFF_SHELF')"
                  size="small"
                  link
                  type="warning"
                  @click="handleToggleOffShelf(row)"
                >
                  {{ row.unitStatus === "OFF_SHELF" ? "恢复开售" : "停售" }}
                </el-button>
                <el-button v-if="canEditUnit && ['CONFLICT','TO_VERIFY'].includes(visibleStatus(row))" size="small" link type="primary" @click="openVerification(row)">核验房态</el-button>
                <el-button v-if="canEditUnit && !row.externalConflictFlag" size="small" link type="danger" @click="handleMarkConflict(row)">
                  报冲突
                </el-button>
              </template>
            </el-table-column>
          </el-table>
          <el-pagination v-if="filteredUnits.length > roomPageSize" v-model:current-page="roomPage" :page-size="roomPageSize" :total="filteredUnits.length" layout="prev, pager, next" />
        </el-tab-pane>

        <!-- Tab 2: 分层交付/装修/产权口径 -->
        <el-tab-pane label="项目档案与交付" name="layers">
          <div v-if="canEditUnit" class="ledger-actions">
            <el-button type="primary" @click="openEditProjectModal(selectedProject);editTab='facts'">维护楼盘资料</el-button>
            <el-button @click="openEntry('building',selectedProject)">新增楼栋</el-button>
          </div>
          <ReProjectDossier v-if="selectedProject.dossier" :model-value="selectedProject.dossier" mode="facts"/>
          <ReProjectDossier v-if="selectedProject.dossier" :model-value="selectedProject.dossier" mode="buildings"/>
          <div class="re-toolbar" style="margin-bottom: 12px; justify-content: space-between">
            <div class="re-toolbar">
              <el-input v-model="effectiveQuery.phaseCode" placeholder="期区(可选)" style="width: 110px" />
              <el-input v-model="effectiveQuery.buildingCode" placeholder="楼栋如 1#" style="width: 110px" />
              <el-input v-model="effectiveQuery.unitLabel" placeholder="房号(可选)" style="width: 120px" />
              <el-button @click="refreshEffectiveInfo">试算生效口径</el-button>
            </div>
            <el-button v-if="canEditUnit" @click="newLayer">新增交付或产权说明</el-button>
          </div>

          <el-descriptions v-if="effectiveInfo" :column="3" border size="small" style="margin-bottom: 12px">
            <el-descriptions-item label="交付状态">{{ effectiveInfo.delivery?.deliveryStatus || "-" }}（{{ effectiveInfo.delivery?.scopeLevel || "未配" }}）</el-descriptions-item>
            <el-descriptions-item label="装修标准">{{ effectiveInfo.decoration?.decorationType || "-" }}（{{ effectiveInfo.decoration?.verifyStatus || "-" }}）</el-descriptions-item>
            <el-descriptions-item label="产权土地">{{ effectiveInfo.propertyRight?.landUsage || "-" }} / {{ effectiveInfo.propertyRight?.rightNature || "-" }}</el-descriptions-item>
          </el-descriptions>

          <el-table :data="infoLayers" size="small" border>
            <el-table-column prop="scopeLevel" label="层级" width="100" />
            <el-table-column prop="scopeRefCode" label="对象编码" width="110" />
            <el-table-column prop="infoCategory" label="类别" width="130" />
            <el-table-column label="核心内容" min-width="240">
              <template #default="{ row }">
                {{ row.deliveryStatus || row.decorationType || `${row.landUsage || ""} ${row.rightNature || ""}` }}
              </template>
            </el-table-column>
            <el-table-column prop="verifyStatus" label="核验状态" width="110" />
            <el-table-column prop="sourceRef" label="来源" min-width="140" />
          </el-table>
        </el-tab-pane>

        <!-- Tab 3: 3D 沙盘节点绑定 -->
        <el-tab-pane label="项目 3D 沙盘" name="model3d">
          <ReSandtable :key="selectedProject.id" :model-value="selectedProject.sandtable" :buildings="selectedProject.dossier?.buildings" @building="openBuildingRooms" />
          <p v-if="canEditUnit"><el-button type="primary" @click="openEditProjectModal(selectedProject);editTab='sandtable'">{{ selectedProject.sandtable ? '维护本项目沙盘' : '上传楼盘图片建沙盘' }}</el-button></p>
          <RePublishedBuildingModels :bindings="selectedProject.modelBindings" />
          <el-form v-if="canEditUnit" inline size="small" style="margin-bottom: 12px">
            <el-form-item label="模型地址"><el-input v-model="bindingForm.modelUrl" placeholder="已有专业模型的展示地址"/></el-form-item>
            <el-form-item label="楼栋">
              <el-input v-model="bindingForm.buildingCode" style="width: 90px" />
            </el-form-item>
            <el-form-item label="模型节点ID">
              <el-input v-model="bindingForm.nodeId" style="width: 120px" />
            </el-form-item>
            <el-form-item label="核验">
              <el-select v-model="bindingForm.verifyStatus" style="width: 110px">
                <el-option label="已核验" value="VERIFIED" />
                <el-option label="草稿" value="DRAFT" />
              </el-select>
            </el-form-item>
            <el-form-item>
              <el-checkbox v-model="bindingForm.published">发布对外可见</el-checkbox>
            </el-form-item>
            <el-form-item>
              <el-button type="primary" @click="submitModelBinding">保存节点绑定</el-button>
            </el-form-item>
          </el-form>

          <el-table :data="selectedProject.modelBindings || []" size="small" border style="margin-bottom: 12px">
            <el-table-column prop="buildingCode" label="楼栋" width="90" />
            <el-table-column prop="nodeId" label="节点 ID" width="130" />
            <el-table-column prop="assetVersion" label="资产版本" width="100" />
            <el-table-column prop="verifyStatus" label="核验状态" width="100" />
            <el-table-column label="已发布" width="90">
              <template #default="{ row }">{{ row.published ? "是" : "否" }}</template>
            </el-table-column>
            <el-table-column label="联动测试" width="140">
              <template #default="{ row }">
                <el-button size="small" link type="primary" @click="inspectBoundNodeUnits(row.nodeId)">查看绑定房源</el-button>
              </template>
            </el-table-column>
          </el-table>

          <div v-if="selectedNodeId" class="re-muted">
            节点 {{ selectedNodeId }} 联动房源（{{ boundNodeUnits.length }} 套）：
            {{ boundNodeUnits.map((u) => `${u.unitLabel}(${formatExactMoney(u.totalPrice)})`).join("、") || "暂无关联可售房源" }}
          </div>
        </el-tab-pane>

        <el-tab-pane label="周边配套" name="map" />
      </el-tabs>
    </el-card>

    </template>
    </template>
    <!-- 新建/更新项目弹窗（带地图定位与小区选择器） -->
    <el-dialog v-model="projectDialogVisible" :title="editing ? '编辑项目 · '+editing.projectName : '新建在售项目'" width="min(940px, 96vw)" align-center destroy-on-close>
      <el-tabs v-model="editTab"><el-tab-pane label="基本信息与地址" name="address">
      <el-form label-width="110px">
        <el-row :gutter="12">
          <el-col :xs="24" :sm="12">
            <el-form-item label="项目编码" required><el-input v-model="projectForm.projectCode" :disabled="!!editing" /></el-form-item>
          </el-col>
          <el-col :xs="24" :sm="12">
            <el-form-item label="项目名称" required><el-input v-model="projectForm.projectName" placeholder="选择小区后可自动带入或手改" /></el-form-item>
          </el-col>
        </el-row>

        <el-row :gutter="12">
          <el-col :xs="24" :sm="12"><el-form-item label="城市" required><el-input v-model="projectForm.city" placeholder="城市" /></el-form-item></el-col>
          <el-col :xs="24" :sm="12"><el-form-item label="区域 / 板块"><el-input v-model="projectForm.district" placeholder="区域板块" /></el-form-item></el-col>
        </el-row>

        <el-form-item label="地图定位">
          <ReProjectLocationPicker
            :model-value="projectForm"
            :config="mapConfig"
            :visible="projectDialogVisible && editTab === 'address'"
            @update:model-value="handleLocationUpdate"
            @adopt-community-name="adoptPickedCommunityName"
          />
        </el-form-item>

        <el-row :gutter="12">
          <el-col :xs="24" :sm="12">
            <el-form-item label="项目地址"><el-input v-model="projectForm.address" /></el-form-item>
          </el-col>
          <el-col :xs="24" :sm="12">
            <el-form-item label="售楼处地址">
              <el-input v-model="projectForm.salesOfficeAddress" placeholder="可单独填写售楼处地址" />
            </el-form-item>
          </el-col>
        </el-row>

        <el-row :gutter="12">
          <el-col :xs="24" :sm="12">
            <el-form-item label="合作方式">
              <el-select v-model="projectForm.saleMode" style="width: 100%">
                <el-option label="自营新盘" value="SELF_MANAGED" />
                <el-option label="代理/渠道" value="AGENCY" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :xs="24" :sm="12">
            <el-form-item label="收款法人主体">
              <el-input v-model="projectForm.receivingLegalEntity" placeholder="多法人并账归集主体" />
            </el-form-item>
          </el-col>
        </el-row>
        <el-row :gutter="12">
          <el-col v-for="(name,key) in {registeredName:'备案名称',developerName:'开发企业',agencyName:'代理单位',propertyCompany:'物业公司',businessHours:'接待时间'}" :key="key" :sm="12"><el-form-item :label="name"><el-input v-model="extra[key]"/></el-form-item></el-col>
          <el-col :sm="12"><el-form-item label="项目销售状态"><el-select v-model="projectForm.saleStatus"><el-option v-for="(name,key) in {PRE_SALE:'待售',ON_SALE:'在售',PAUSED:'停售',SOLD_OUT:'售罄'}" :key="key" :label="name" :value="key"/></el-select></el-form-item></el-col>
        </el-row>
        <el-form-item label="项目联系人">
          <div v-for="(c,i) in contacts" :key="i" class="re-toolbar">
            <el-input v-model="c.name" placeholder="姓名" style="width:100px"/><el-input v-model="c.role" placeholder="案场经理等职责" style="width:135px"/><el-input v-model="c.phone" placeholder="联系方式" style="width:150px"/><el-checkbox v-model="c.internalOnly">仅内部可见</el-checkbox><el-button text @click="contacts.splice(i,1)">移除</el-button>
          </div>
          <el-button @click="contacts.push({name:'',role:'',phone:'',internalOnly:true})">添加联系人</el-button>
        </el-form-item>
      </el-form></el-tab-pane>
      <el-tab-pane label="楼盘资料" name="facts"><ReProjectDossier v-model="dossier" editable mode="facts"/></el-tab-pane>
      <el-tab-pane label="楼栋与在售房号" name="buildings"><ReProjectDossier v-model="dossier" v-model:rooms="rooms" editable :creating="!editing" mode="buildings"/></el-tab-pane>
      <el-tab-pane label="图片建沙盘" name="sandtable" lazy><ReSandtable v-model="model" editable :buildings="dossier.buildings"/></el-tab-pane>
      </el-tabs>
      <template #footer>
        <el-button @click="projectDialogVisible = false">取消</el-button>
        <el-button v-if="ledgerView && !editing" :disabled="saving" @click="submitProject(true)">保存并录房号</el-button>
        <el-button type="primary" :loading="saving" @click="submitProject()">保存项目</el-button>
      </template>
    </el-dialog>

    <!-- 选定客户约带看/锁房弹窗 -->
    <el-dialog v-model="actionOppDialogVisible" :title="actionMode === 'HOLD' ? '申请锁房' : '为选定客户约带看'" width="480px" align-center>
      <el-form label-width="100px">
        <el-form-item label="房源">
          <strong>{{ selectedProject?.projectName }} {{ actionTargetUnit?.unitLabel }}</strong>（{{ formatExactMoney(actionTargetUnit?.totalPrice) }}）
        </el-form-item>
        <el-form-item label="客户家庭" required>
          <el-select v-model="actionOppId" filterable placeholder="选择购房家庭" style="width: 100%">
            <el-option v-for="o in store.opportunities" :key="o.id" :label="`${o.title} (${o.opportunityCode})`" :value="o.id" />
          </el-select>
        </el-form-item>
        <el-form-item v-if="actionMode === 'VISIT'" label="带看时间">
          <el-date-picker
            v-model="actionVisitTime"
            type="datetime"
            format="YYYY-MM-DD HH:mm"
            value-format="YYYY-MM-DDTHH:mm:ss"
            style="width: 100%"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="actionOppDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="confirmUnitCustomerAction">确认提交</el-button>
      </template>
    </el-dialog>

    <!-- Excel / CSV 批量导入销控抽屉 -->
    <el-drawer v-model="importDrawerVisible" title="Excel / CSV 批量导入房源销控（两段式差异预检）" size="760px">
      <div class="re-toolbar" style="margin-bottom: 10px; justify-content: space-between">
        <div class="re-toolbar">
          <el-button size="small" @click="downloadImportTemplate">下载标准 CSV 模板</el-button>
          <el-upload :show-file-list="false" accept=".csv,.tsv,.txt" :before-upload="handleCsvFileUpload">
            <el-button size="small" type="primary" plain>上传 CSV 文件</el-button>
          </el-upload>
        </div>
        <span class="re-muted">也可直接从 Excel 选中多行复制粘贴到下方文本框</span>
      </div>
      <el-input
        v-model="rawTableText"
        type="textarea"
        :rows="7"
        placeholder="粘贴 Excel 表格或 CSV：楼栋,单元,楼层,房号,户型,面积,总价(元),备案价(元),状态"
        @input="parseCurrentImportText"
      />
      <div class="re-toolbar" style="margin: 10px 0">
        <el-button @click="parseCurrentImportText">解析表格</el-button>
        <el-button type="primary" plain :disabled="!parsedImportRows.length" :loading="importingUnits" @click="runImportPreview">
          执行服务端差异预检（{{ parsedImportRows.length }} 套）
        </el-button>
        <el-button type="success" :disabled="!previewSummary" :loading="importingUnits" @click="commitImportPublish">
          确认发布入库
        </el-button>
      </div>
      <el-alert v-if="importParseErrors.length" type="error" :closable="false" style="margin-bottom: 10px">
        <div v-for="(err, idx) in importParseErrors" :key="idx">{{ err }}</div>
      </el-alert>
      <el-alert v-if="previewSummary" type="success" :closable="false" style="margin-bottom: 10px">
        差异预检完成：新增 {{ previewSummary.addedCount ?? 0 }} 套，更新 {{ previewSummary.updatedCount ?? 0 }} 套，无变化 {{ previewSummary.unchangedCount ?? 0 }} 套
      </el-alert>
      <el-table v-if="parsedImportRows.length" :data="parsedImportRows" size="small" border max-height="280">
        <el-table-column prop="buildingCode" label="楼栋" width="80" />
        <el-table-column prop="roomNo" label="房号" min-width="110" />
        <el-table-column prop="layoutText" label="户型" min-width="120" />
        <el-table-column prop="areaSqm" label="面积" width="85" />
        <el-table-column label="总价(元)" min-width="130">
          <template #default="{ row }">{{ formatExactMoney(row.totalPrice) }}</template>
        </el-table-column>
        <el-table-column prop="unitStatus" label="状态" width="95" />
      </el-table>
    </el-drawer>

    <!-- 分层口径新增弹窗 -->
    <el-dialog v-model="layerDialogVisible" title="新增交付 / 装修 / 产权分层口径" width="540px" align-center>
      <el-form label-width="105px">
        <el-form-item label="适用层级">
          <el-select v-model="layerForm.scopeLevel" style="width: 100%">
            <el-option label="项目级 PROJECT" value="PROJECT" />
            <el-option label="期区级 PHASE" value="PHASE" />
            <el-option label="楼栋级 BUILDING" value="BUILDING" />
            <el-option label="房号级 UNIT" value="UNIT" />
          </el-select>
        </el-form-item>
        <el-form-item v-if="layerForm.scopeLevel !== 'PROJECT'" label="适用对象"><el-select v-model="layerForm.scopeRefCode" filterable allow-create default-first-option placeholder="选择已录入对象，或填写分期或楼栋编号"><el-option v-for="code in scopeChoices" :key="code" :value="code"/></el-select></el-form-item>
        <el-form-item label="口径类别">
          <el-select v-model="layerForm.infoCategory" style="width: 100%">
            <el-option label="交付周期与状态 DELIVERY" value="DELIVERY" />
            <el-option label="装修标准 DECORATION" value="DECORATION" />
            <el-option label="产权与土地性质 PROPERTY_RIGHT" value="PROPERTY_RIGHT" />
          </el-select>
        </el-form-item>
        <el-form-item v-if="layerForm.infoCategory === 'DELIVERY'" label="交付状态"><el-input v-model="layerForm.deliveryStatus" /></el-form-item>
        <template v-if="layerForm.infoCategory === 'DELIVERY'">
          <el-form-item label="预计交付日"><el-input v-model="layerForm.expectedDeliveryDate" type="date"/></el-form-item>
          <el-form-item label="合同交付日"><el-input v-model="layerForm.contractDeliveryDate" type="date"/></el-form-item>
          <el-form-item label="实际交付日"><el-input v-model="layerForm.actualDeliveryDate" type="date"/></el-form-item>
        </template>
        <el-form-item v-if="layerForm.infoCategory === 'DECORATION'" label="装修类型"><el-input v-model="layerForm.decorationType" /></el-form-item>
        <el-form-item v-if="layerForm.infoCategory === 'DECORATION'" label="交付清单"><el-input v-model="layerForm.decorationChecklistJson" type="textarea"/></el-form-item>
        <el-form-item v-if="layerForm.infoCategory === 'PROPERTY_RIGHT'" label="产权性质"><el-input v-model="layerForm.rightNature" /></el-form-item>
        <el-form-item v-if="layerForm.infoCategory === 'PROPERTY_RIGHT'" label="产权凭证"><el-input v-model="layerForm.certNo"/></el-form-item>
        <el-form-item label="核对情况"><el-radio-group v-model="layerForm.verifyStatus"><el-radio value="PENDING_VERIFY">待核</el-radio><el-radio value="VERIFIED">已核对文件</el-radio></el-radio-group></el-form-item>
        <el-form-item label="来源说明"><el-input v-model="layerForm.sourceRef" placeholder="如：预售证公示文件" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="layerDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="submitInfoLayer">保存口径</el-button>
      </template>
    </el-dialog>

    <ReProjectInventoryEntry v-if="entry" :key="entry.project.id+entry.kind" :project="entry.project" :kind="entry.kind"
      :building="entry.building" :room-buildings="entry.project.id===selectedProject?.id ? buildingOptions : []"
      @close="entry=undefined" @building-saved="buildingSaved" @room-saved="roomSaved" />

    <!-- 销控单套详情操作弹窗 -->
    <el-dialog v-model="verificationOpen" title="核验房态" width="460px">
      <el-form v-if="verificationUnit" label-position="top" @submit.prevent="submitVerification">
        <p>{{ selectedProject?.projectName }} · {{ verificationUnit.unitLabel }}</p>
        <p v-if="verificationUnit.externalConflictFlag">{{ verificationUnit.conflictNote }}</p>
        <el-form-item label="案场核实的房态">
          <el-radio-group v-model="verificationStatus">
            <el-radio v-for="status in roomVerificationChoices(verificationUnit.unitStatus)" :key="status" :value="status">{{ unitStatusText(status) }}</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="书面回执或核验依据">
          <el-input v-model="verificationEvidence" type="textarea" :rows="3" maxlength="500" placeholder="填写销控单号、接收时间及确认内容"/>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="verificationOpen = false">取消</el-button>
        <el-button type="primary" :loading="verifying" :disabled="!verificationStatus || !verificationEvidence.trim()" @click="submitVerification">提交核验</el-button>
      </template>
    </el-dialog>
    <el-dialog v-model="unitInspectorVisible" :title="`房源销控卡片 · ${inspectedUnit?.unitLabel || ''}`" width="520px" align-center>
      <template v-if="inspectedUnit">
        <el-descriptions :column="2" border size="small" style="margin-bottom: 14px">
          <el-descriptions-item label="项目">{{ selectedProject?.projectName }}</el-descriptions-item>
          <el-descriptions-item label="楼栋 / 房号">{{ inspectedUnit.buildingCode }} · {{ inspectedUnit.unitLabel }}</el-descriptions-item>
          <el-descriptions-item label="户型 / 面积">{{ inspectedUnit.layoutText || "-" }} / {{ inspectedUnit.areaSqm || "-" }}㎡</el-descriptions-item>
          <el-descriptions-item v-for="f in measurementFields" :key="f.key" :label="f.label">{{ inspectedUnit.measurements?.[f.key] ?? '待核' }}</el-descriptions-item>
          <el-descriptions-item label="当前房态">{{ unitStatusText(visibleStatus(inspectedUnit)) }}</el-descriptions-item>
          <el-descriptions-item label="表价（精确到元）">{{ formatExactMoney(inspectedUnit.totalPrice) }}</el-descriptions-item>
          <el-descriptions-item label="备案价">{{ formatExactMoney(inspectedUnit.filedPrice) }}</el-descriptions-item>
        </el-descriptions>
        <h4>本房交付约定与产权</h4>
        <p v-if="roomInfoError" role="alert">{{ roomInfoError }} <el-button link @click="openUnitInspector(inspectedUnit)">重试</el-button></p>
        <el-descriptions v-else-if="roomInfo" :column="1" size="small">
          <el-descriptions-item v-for="item in roomDossierRows(selectedProject?.dossier,roomInfo)" :key="item.label" :label="item.label">{{ item.value }} <small>{{ item.source }}</small></el-descriptions-item>
          <el-descriptions-item v-for="c in selectedProject?.contacts || []" :key="c.role+'-'+c.name" :label="c.role || '项目联系'">{{ c.name }} {{ c.phone }}</el-descriptions-item>
        </el-descriptions>
        <p v-else>正在读取交付资料…</p>
        <div class="re-toolbar" style="justify-content: flex-end">
          <el-button v-if="canEditUnit && ['CONFLICT','TO_VERIFY'].includes(visibleStatus(inspectedUnit))" type="primary" @click="openVerification(inspectedUnit)">核验房态</el-button>
          <el-button
            v-if="saleableRoom(inspectedUnit, selectedProject || undefined)"
            type="primary"
            @click="triggerUnitVisitDirect(inspectedUnit)"
          >
            约带看此房
          </el-button>
          <el-button
            v-if="canTrade && (saleableRoom(inspectedUnit, selectedProject || undefined))"
            type="success"
            @click="triggerUnitQuote(inspectedUnit)"
          >
            发起报价认购
          </el-button>
          <el-button
            v-if="canTrade && (saleableRoom(inspectedUnit, selectedProject || undefined))"
            type="warning"
            plain
            @click="
              unitInspectorVisible = false;
              triggerUnitCustomerAction(inspectedUnit, 'HOLD');
            "
          >
            申请锁房
          </el-button>
          <el-button
            v-if="canEditUnit && (saleableRoom(inspectedUnit, selectedProject || undefined) || inspectedUnit.unitStatus === 'OFF_SHELF')"
            @click="
              unitInspectorVisible = false;
              handleToggleOffShelf(inspectedUnit);
            "
          >
            {{ inspectedUnit.unitStatus === "OFF_SHELF" ? "恢复开售" : "停售下架" }}
          </el-button>
        </div>
      </template>
    </el-dialog>
  </section>
</template>

<style scoped>
.re-projects-page--atlas { width: 100%; height: 100%; min-height: 0; }
.ledger-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; margin-block: 10px; }
.ledger-actions .el-button + .el-button { margin-left: 0; }
.re-top-bar,
.re-card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}

.re-top-bar {
  margin-bottom: 14px;
}

.re-title-group,
.re-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.re-title-group h2 {
  margin: 0;
}

.re-project-card {
  cursor: pointer;
  border: 1px solid var(--sb-border-color);
  transition: border-color 0.2s;
}

.re-project-card.active {
  border-color: var(--sb-primary-color);
  background: var(--sb-badge-primary-bg);
}

.re-proj-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 8px;
}

.re-proj-metrics {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 13px;
  color: var(--sb-text-primary);
  margin-bottom: 6px;
}

.re-muted {
  color: #64748b;
  font-size: 13px;
}

.re-matrix-legend {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  font-size: 12px;
  margin-bottom: 12px;
}

.re-matrix-legend .dot {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 3px;
  margin-right: 4px;
}

.dot-avail { background: #16a34a; }
.dot-lock { background: #d97706; }
.dot-sub { background: #ea580c; }
.dot-sold { background: #dc2626; }
.dot-off { background: #94a3b8; }
.dot-check { background: #76568d; }

.re-building-block {
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  margin-bottom: 12px;
  overflow: hidden;
}

.re-bld-header {
  background: #f1f5f9;
  padding: 6px 12px;
  font-weight: 600;
  font-size: 13px;
}

.re-floor-row {
  display: flex;
  border-top: 1px solid #e2e8f0;
}

.re-floor-badge {
  width: 48px;
  background: #f8fafc;
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 600;
  font-size: 12px;
  border-right: 1px solid #e2e8f0;
  flex-shrink: 0;
}

.re-floor-cells {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 8px;
}

.re-unit-cell {
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  padding: 6px 10px;
  min-width: 135px;
  text-align: left;
  cursor: pointer;
  background: #ffffff;
  transition: transform 0.12s, box-shadow 0.12s;
}

.re-unit-cell:hover {
  transform: translateY(-1px);
  box-shadow: 0 2px 6px rgb(15 23 42 / 0.12);
}

.re-unit-cell.st-available,
.re-unit-cell.st-for_sale {
  border-left: 4px solid #16a34a;
  background: #f0fdf4;
}

.re-unit-cell.st-hold_pending,
.re-unit-cell.st-held,
.re-unit-cell.st-locked {
  border-left: 4px solid #d97706;
  background: #fffbeb;
}

.re-unit-cell.st-subscribed {
  border-left: 4px solid #ea580c;
  background: #fff7ed;
}

.re-unit-cell.st-signed,
.re-unit-cell.st-sold {
  border-left: 4px solid #dc2626;
  background: #fef2f2;
}

.re-unit-cell.st-off_shelf {
  border-left: 4px solid #94a3b8;
  background: #f1f5f9;
  opacity: 0.8;
}

.re-unit-cell.st-to_verify,
.re-unit-cell.st-conflict {
  border-left: 4px solid #76568d;
  background: #f6f2fa;
}

.u-status {
  font-size: 12px;
  color: #334155;
}

.u-num {
  font-weight: 600;
  font-size: 13px;
  color: #0f172a;
}

.u-meta {
  font-size: 11px;
  color: #64748b;
}

.u-price {
  font-size: 12px;
  font-weight: 600;
  color: #1d4ed8;
}

.re-single-tab :deep(.el-tabs__header) {
  display: none;
}
</style>
