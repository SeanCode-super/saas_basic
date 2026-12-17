<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import { ArrowDown, ArrowRight, Close, Location } from "@element-plus/icons-vue";
import { projectHasMapPoint, projectSaleModeLabel, projectSaleStatusLabel, type ProjectDirectoryItem } from "../../../../shared/real-estate/project-directory";
import type { ProjectInventoryPage } from "../../../../shared/real-estate/project-inventory";
import { projectFieldGroups } from "../../../../shared/real-estate/project";
import { getReProject, type ReProjectRow } from "@/api/modules/real-estate";
import { formatExactMoney } from "@/utils/re-money";
import { maskPhone } from "@/utils/display-format";
import CityProjectInventory from "./CityProjectInventory.vue";
import RePublishedBuildingModels from "./RePublishedBuildingModels.vue";
import ReSandtable from "./ReSandtable.vue";
import ReProjectFloorPlans from "./components/ReProjectFloorPlans.vue";

type Tab = "facts" | "floorplans" | "inventory" | "model" | "nearby";
const props = defineProps<{
  project: ProjectDirectoryItem;
  canEdit: boolean;
  tab: Tab;
  building: string;
  saleable: boolean;
}>();
const emit = defineEmits<{
  (event: "close"): void;
  (event: "addRoom", project:ReProjectRow, building?:string): void;
  (event: "open", page: "facts" | "inventory" | "materials", building?: string): void;
  (event: "edit", project: ReProjectRow): void;
  (event: "tab", value: Tab): void;
  (event: "building", value: string): void;
  (event: "saleable", value: boolean): void;
  (event: "inventory", value: Pick<ProjectInventoryPage, "projectId" | "totalUnits" | "availableUnits">): void;
}>();
const tabs = [
  { value: "facts", label: "项目资料" },
  { value: "floorplans", label: "户型图" },
  { value: "inventory", label: "查看房源" },
  { value: "model", label: "3D 沙盘" },
  { value: "nearby", label: "周边配套" }
] as const;
const detail = ref<ReProjectRow>();
const loading = ref(false);
const issue = ref("");
const body = ref<HTMLElement>();
const inventoryPanel=ref<InstanceType<typeof CityProjectInventory>>();
defineExpose({refreshInventory:()=>inventoryPanel.value?.refresh()});
const inventoryOpened = ref(props.tab === "inventory");
const allBuildings = ref(false);
const facts = computed(() => detail.value?.dossier?.facts || {});
const buildings = computed(() => detail.value?.dossier?.buildings || []);
const contacts = computed(() => (detail.value?.contacts || []).filter(p => p.name || p.contactName || p.phone || p.role || p.roleName));
const summary = computed(() => [
  ["合作方式", projectSaleModeLabel(props.project.saleMode)],
  ["报备人", detail.value?.filingContactName],
  ["报备人联系方式", detail.value?.filingContactPhone ? maskPhone(detail.value.filingContactPhone) : undefined],
  ["备案名称", detail.value?.registeredName],
  ["开发企业", detail.value?.developerName],
  ["物业公司", detail.value?.propertyCompany],
  ["销售代理", detail.value?.agencyName],
  ["交付装修", facts.value.decoration],
  ["预计交付", facts.value.expectedDelivery],
  ["产权性质", facts.value.rightNature],
  ["住宅物业费", facts.value.propertyFee == null || facts.value.propertyFee === "" ? "" : facts.value.propertyFee + " 元/㎡·月"],
  ["项目编号", props.project.projectCode]
].filter(([, value]) => value));
const overviewKeys = new Set(["decoration", "expectedDelivery", "rightNature", "propertyFee"]);
function ownFact(key: string): unknown {
  const f = facts.value;
  if (!f || !Object.prototype.hasOwnProperty.call(f, key)) return undefined;
  const v = f[key];
  return typeof v === "function" ? undefined : v;
}
const groups = computed(() => projectFieldGroups.map(group => ({
  title: group.label,
  rows: group.fields.filter(field => !overviewKeys.has(field.key) && ownFact(field.key) != null && String(ownFact(field.key)).trim())
    .map(field => ({ label: field.label, value: [ownFact(field.key), field.unit].filter(Boolean).join(" ") }))
})).filter(group => group.rows.length));
const reception = computed(() => [
  ["售楼处", detail.value?.salesOfficeAddress],
  ["接待时间", detail.value?.businessHours]
].filter(([, value]) => value));
const price = computed(() => {
  const { minTotalPrice: low, maxTotalPrice: high } = props.project;
  if (low == null || high == null) return;
  const unit = low >= 10000 ? 10000 : 1;
  const show = (v: number) => (v / unit).toLocaleString("zh-CN", { maximumFractionDigits: unit === 10000 ? 6 : 2 });
  const exact = low === high ? formatExactMoney(low, false) : formatExactMoney(low, false) + " – " + formatExactMoney(high, false);
  return { value: low === high ? show(low) : show(low) + "–" + show(high), unit: unit === 10000 ? "万元" : "元", exact };
});
let generation = 0;
async function load() {
  const request = ++generation;
  const id = props.project.projectId;
  detail.value = undefined;
  issue.value = "";
  loading.value = true;
  try {
    const project = await getReProject(id);
    if (request === generation && project.id === id) detail.value = project;
  } catch (error) {
    if (request === generation) issue.value = error instanceof Error ? error.message : "项目资料暂时无法读取";
  } finally {
    if (request === generation) loading.value = false;
  }
}
watch(() => props.project.projectId, load, { immediate: true });
watch(() => props.tab, tab => {
  if (tab === "inventory") inventoryOpened.value = true;
  if (body.value) body.value.scrollTop = 0;
});
function showBuilding(code: string, saleable = false) {
  emit("building", code);
  emit("saleable", saleable);
  emit("tab", "inventory");
  void nextTick(() => body.value?.focus({ preventScroll: true }));
}
function openDetails() {
  const page = props.tab === "model" ? "materials" : props.tab === "nearby" ? "facts" : props.tab === "floorplans" ? "inventory" : props.tab;
  emit("open", page, page === "inventory" ? props.building : undefined);
}
function handleFloorPlanViewUnits(_roomStructure: string, buildingCode?: string) {
  emit("building", buildingCode || "");
  emit("saleable", true);
  emit("tab", "inventory");
}
</script>

<template>
  <aside class="project-peek" aria-label="所选楼盘">
    <header class="peek-heading">
      <div class="peek-place"><el-icon><Location /></el-icon>{{ [project.city, project.district].filter(Boolean).join(" / ") }}</div>
      <button class="peek-close" type="button" aria-label="关闭楼盘卡片" title="关闭楼盘卡片" @click="emit('close')"><el-icon><Close /></el-icon></button>
      <div class="peek-title"><h2 tabindex="-1">{{ project.projectName }}</h2><span v-if="projectSaleStatusLabel(project.saleStatus)" class="sale-state" :data-status="project.saleStatus">{{ projectSaleStatusLabel(project.saleStatus) }}</span></div>
      <p v-if="project.address || !projectHasMapPoint(project)" class="peek-address">
        {{ [project.address, !projectHasMapPoint(project) ? "尚未标注地图位置" : ""].filter(Boolean).join(" · ") }}
      </p>
    </header>
    <nav class="peek-tabs" aria-label="楼盘资料与房源">
      <button v-for="item in tabs" :key="item.value" type="button" :aria-pressed="tab === item.value" @click="emit('tab', item.value)">{{ item.label }}</button>
    </nav>
    <div ref="body" tabindex="-1" class="peek-body">
      <template v-if="tab === 'facts'">
        <section class="peek-numbers" aria-label="当前销售信息">
          <div><span>可售房源</span><strong v-if="project.totalUnitCount && project.availableUnitCount != null">{{ project.availableUnitCount }}<small>个</small></strong><b v-else>{{ project.totalUnitCount === 0 ? "尚未录入" : "待核实" }}</b></div>
          <div><span>可售总价</span><strong v-if="price" :title="price.exact">{{ price.value }}<small>{{ price.unit }}</small></strong>
            <button v-else-if="project.availableUnitCount > 0" type="button" class="peek-link price-link" @click="emit('tab', 'inventory')">按房号查价 <el-icon><ArrowRight /></el-icon></button>
            <b v-else>暂无报价</b></div>
        </section>
        <template v-if="detail">
          <section v-if="summary.length" class="dossier-section">
            <h3>楼盘概况</h3>
            <dl><template v-for="[label, value] in summary" :key="label"><dt>{{ label }}</dt><dd>{{ value }}</dd></template></dl>
          </section>
          <section v-if="reception.length || contacts.length" class="dossier-section">
            <h3>案场接待</h3>
            <dl v-if="reception.length"><template v-for="[label, value] in reception" :key="label"><dt>{{ label }}</dt><dd>{{ value }}</dd></template></dl>
            <div v-for="(person, index) in contacts" :key="index" class="peek-contact">
              <span>{{ [person.name || person.contactName, person.role || person.roleName].filter(Boolean).join(" · ") || "联系电话" }}</span><span>{{ person.phone }}</span>
            </div>
          </section>
          <div v-if="groups.length" class="dossier-section">
            <details v-for="group in groups" :key="group.title" class="fact-group">
              <summary>{{ group.title }}<el-icon><ArrowDown /></el-icon></summary>
              <dl><template v-for="row in group.rows" :key="row.label"><dt>{{ row.label }}</dt><dd>{{ row.value }}</dd></template></dl>
            </details>
          </div>
          <section v-if="buildings.length" class="dossier-section">
            <h3>楼栋资料 <small>{{ buildings.length }} 栋</small></h3>
            <button v-for="(b, i) in (allBuildings ? buildings : buildings.slice(0, 4))" :key="i" type="button" class="peek-building" :aria-label="'查看' + b.code + '的房源'" @click="showBuilding(b.code)">
              <span><b>{{ b.code }}</b><small>{{ [b.phase, b.floors != null ? '地上 ' + b.floors + ' 层' : '', b.elevators != null ? b.elevators + ' 梯' : '', b.homesPerFloor != null ? '每层 ' + b.homesPerFloor + ' 户' : ''].filter(Boolean).join(' · ') }}</small></span>
              <el-icon><ArrowRight /></el-icon>
            </button>
            <button v-if="buildings.length > 4" type="button" class="peek-link" @click="allBuildings = !allBuildings">{{ allBuildings ? "收起楼栋" : "展开全部 " + buildings.length + " 栋" }}</button>
          </section>
          <button v-if="canEdit && !projectHasMapPoint(project)" type="button" class="peek-link" @click="emit('edit', detail)">补录地图位置</button>
        </template>
      </template>
      <ReProjectFloorPlans
        v-if="tab === 'floorplans'"
        :project-id="project.projectId"
        :project-name="project.projectName"
        :can-edit="canEdit"
        compact
        @view-units="handleFloorPlanViewUnits"
      />
      <div v-if="tab==='inventory' && canEdit && detail" class="inventory-add"><button type="button" class="peek-link" @click="emit('addRoom', detail, building || undefined)">录入房号</button></div>
      <slot v-if="tab==='nearby'" name="nearby" :detail="detail"/>
      <CityProjectInventory ref="inventoryPanel" v-if="inventoryOpened" v-show="tab === 'inventory'" :project-id="project.projectId" :active="tab === 'inventory'"
        :initial-building="building" :initial-saleable="saleable" @building-change="emit('building', $event)" @saleable-change="emit('saleable', $event)" @inventory="emit('inventory', $event)" />
      <template v-if="tab === 'model' && detail">
        <ReSandtable :model-value="detail.sandtable" :buildings="buildings" @building="showBuilding($event, true)" />
        <RePublishedBuildingModels :bindings="detail.modelBindings" summary-only />
      </template>
      <div v-if="tab !== 'inventory' && tab !== 'floorplans' && loading" class="peek-message" role="status">正在读取楼盘资料…</div>
      <div v-if="tab !== 'inventory' && tab !== 'floorplans' && issue" class="peek-message" role="alert">{{ issue }} <button type="button" class="peek-link" @click="load">重新读取</button></div>
    </div>
    <footer class="peek-foot">
      <button class="peek-detail action-primary" type="button" @click="openDetails">进入详情 <el-icon><ArrowRight /></el-icon></button>
    </footer>
  </aside>
</template>

<style scoped>
.project-peek {
  display: flex; flex-direction: column; overflow: hidden; min-width: 0; min-height: 0;
  color: var(--sb-text-primary); background: var(--sb-stage-bg);
  border-inline-start: 1px solid var(--el-border-color); font-size: 14px;
}
.peek-heading { position: relative; flex: none; padding: 23px 24px 14px; }
.peek-place, .peek-title, .sale-state, .peek-detail, .peek-building, .peek-link { display: flex; align-items: center; }
.peek-place { gap: 5px; color: var(--sb-text-muted); padding-right: 36px; font-size: 13px; }
.inventory-add { display:flex; justify-content:flex-end; margin:0 0 8px; }
.peek-close, .peek-tabs button, .peek-building, .peek-link { border: 0; color: inherit; background: transparent; font: inherit; cursor: pointer; }
.peek-close { position: absolute; top: 12px; right: 12px; display: grid; place-items: center; width: 36px; height: 36px; border-radius: 6px; font-size: 17px; }
.peek-close:hover, .peek-building:hover { background: var(--el-fill-color-light); }
.peek-title { gap: 10px; flex-wrap: wrap; margin-top: 8px; }
.peek-title h2 { margin: 0; font-size: clamp(22px, 1.6vw, 28px); font-weight: 700; line-height: 1.32; overflow-wrap: anywhere; }
.sale-state { flex: none; gap: 5px; padding: 2px 8px; border-radius: 4px; background: var(--sb-control-bg-hover); color: var(--sb-text-secondary); font-size: 12px; font-weight: 650; }
.sale-state::before { content: ""; width: 5px; height: 5px; border-radius: 50%; background: var(--sb-info-color); }
.sale-state[data-status="ON_SALE"]::before { background: var(--sb-success-color); }
.peek-address { color: var(--sb-text-muted); margin: 6px 0 0; line-height: 1.5; overflow-wrap: anywhere; }
.peek-tabs { display: flex; flex: none; justify-content:space-between; gap:8px; padding:0 clamp(12px,2vw,24px); overflow:auto; border-bottom: 1px solid var(--el-border-color); }
.peek-tabs button { padding: 10px 1px; margin-bottom: -1px; border-bottom: 3px solid transparent; color: var(--sb-text-muted); white-space: nowrap; }
.peek-tabs button[aria-pressed="true"] { border-color: var(--sb-primary-color); color: var(--sb-primary-color); font-weight: 700; }
.peek-body { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 18px 24px 22px; scrollbar-width: thin; }
.peek-body:focus { outline: none; }
.peek-numbers { display: grid; grid-template-columns: 0.9fr 1.4fr; gap: 16px; padding: 13px 15px; background: color-mix(in srgb, var(--sb-primary-color) 4%, var(--sb-stage-bg)); border-radius: var(--sb-radius-control); }
.peek-numbers > div { display: flex; flex-direction: column; align-items: start; gap: 4px; min-width: 0; }
.peek-numbers > div + div { border-inline-start: 1px solid var(--sb-badge-primary-border); padding-inline-start: 16px; }
.peek-numbers span, .peek-numbers small { color: var(--sb-text-muted); font-size: 12px; font-weight: 500; }
.peek-numbers strong { font-size: 22px; line-height: 1.24; color: var(--sb-badge-primary-text); font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.peek-numbers b { font-size: 15px; color: var(--sb-text-secondary); font-weight: 550; }
.peek-numbers small { display: inline-block; margin-inline-start: 4px; color: inherit; white-space: nowrap; }
.dossier-section { padding: 17px 0; border-bottom: 1px solid var(--sb-border-subtle); }
.dossier-section:last-child { border-bottom: 0; }
.dossier-section h3 { display: flex; justify-content: space-between; align-items: baseline; margin: 0 0 12px; font-size: 16px; }
.dossier-section h3 small, .peek-building small { color: var(--sb-text-muted); font-size: 12px; font-weight: 400; }
.peek-body dl { display: grid; grid-template-columns: minmax(4.4em, 30%) 1fr; gap: 8px 12px; margin: 0; line-height: 1.52; }
.peek-body dt { color: var(--sb-text-muted); }
.peek-body dd { margin: 0; overflow-wrap: anywhere; }
.peek-contact { display: flex; flex-wrap: wrap; gap: 6px 12px; justify-content: space-between; margin: 8px 0; font-variant-numeric: tabular-nums; }
.fact-group + .fact-group { border-top: 1px solid var(--sb-border-subtle); }
.fact-group summary, .peek-building { display: flex; align-items: center; justify-content: space-between; gap: 10px; min-height: 40px; cursor: pointer; }
.fact-group summary { list-style: none; font-weight: 600; }
.fact-group summary::-webkit-details-marker { display: none; }
.fact-group summary .el-icon, .peek-building .el-icon { color: var(--sb-text-muted); }
.fact-group[open] summary .el-icon { transform: rotate(180deg); }
.fact-group dl { padding: 5px 0 12px; }
.peek-building { width: 100%; text-align: left; padding: 7px 0; }
.peek-building b, .peek-building small { display: block; }
.peek-building small:empty { display: none; }
.peek-link { color: var(--sb-primary-color); padding: 8px 0; }
.price-link { gap: 4px; padding: 0; font-weight: 650; }
.peek-message { padding-block: 12px; line-height: 1.6; }
.peek-foot { flex: none; padding: 12px 24px; border-top: 1px solid var(--el-border-color); }
.peek-detail { justify-content: center; gap: 8px; width: 100%; padding: 10px 16px; border-radius: var(--sb-radius-control); font: inherit; font-weight: 650; cursor: pointer; }
.project-peek :is(button, summary):focus-visible { outline: 2px solid var(--sb-primary-color); outline-offset: 2px; }
.peek-body :deep(.sand-canvas) { height: clamp(210px, 32vh, 390px); }

@media (max-width: 720px) {
  .peek-heading { padding: 10px 16px 4px; }
  .peek-title { margin-top: 3px; }
  .peek-title h2 { font-size: 20px; }
  .peek-tabs { padding-inline: 16px; }
  .peek-tabs button { padding-block: 7px; }
  .peek-body { padding: 10px 16px; }
  .peek-foot { padding: 7px 16px; }
}
</style>
