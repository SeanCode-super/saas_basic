<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import { ArrowDown, Refresh, Search } from "@element-plus/icons-vue";
import { isAxiosError } from "axios";
import { readReProjectInventory } from "@/api/modules/real-estate";
import { useAuthStore } from "@/stores/modules/auth";
import { roomTypes } from "../../../../shared/real-estate/project";
import { roomAreaLabel, roomAvailabilityLabel, roomNumberLabel, roomPriceLabel,
  type ProjectInventoryPage, type ProjectInventoryRoom } from "../../../../shared/real-estate/project-inventory";

const props = withDefaults(defineProps<{ projectId: number; initialBuilding?: string; initialSaleable?: boolean; active?: boolean }>(), {
  active: true, initialSaleable: false
});
const emit = defineEmits<{
  (event: "building-change", building: string): void;
  (event: "saleable-change", value: boolean): void;
  (event: "inventory", summary: Pick<ProjectInventoryPage, "projectId" | "totalUnits" | "availableUnits">): void;
}>();
const auth = useAuthStore();
const canView = computed(() => auth.hasPermission("biz_real_estate:query"));
const identity = computed(() => [auth.currentUser?.tenantId, auth.currentUser?.userId, auth.currentUser?.subjectBindingPublicId].join("/"));
const building = ref("");
const searchInput = ref("");
const keyword = ref("");
const saleableOnly = ref(false);
const cursors = ref<(number | undefined)[]>([undefined]);
const cursor = computed(() => cursors.value[cursors.value.length - 1]);
const page = shallowRef<ProjectInventoryPage>();
const roomsReady = ref(false);
const pending = ref(false);
const issue = ref("");
const expanded = ref<number>();
const noBuildingRow = computed(() => building.value && !page.value?.buildings.some(row => row.buildingCode === building.value));
let request: AbortController | undefined;
let searchTimer: ReturnType<typeof setTimeout> | undefined;
let poll: ReturnType<typeof setInterval> | undefined;

function setBuilding(code: string) {
  building.value = code.trim();
  cursors.value = [undefined];
  expanded.value = undefined;
  emit("building-change", building.value);
}

function setSaleable(value: boolean) {
  saleableOnly.value = value;
  cursors.value = [undefined];
  expanded.value = undefined;
  emit("saleable-change", value);
}

function applySearch() {
  clearTimeout(searchTimer);
  const value = searchInput.value.trim();
  if (value === keyword.value) return;
  keyword.value = value;
  cursors.value = [undefined];
}

function queueSearch(value: string) {
  searchInput.value = value;
  clearTimeout(searchTimer);
  searchTimer = setTimeout(applySearch, 250);
}

function resetFilters() {
  searchInput.value = "";
  applySearch();
  setSaleable(false);
  setBuilding("");
}

function failure(error: unknown) {
  if (isAxiosError(error)) {
    if (error.response?.status === 403) return "当前账号没有查看此项目房源的权限。";
    if (error.response?.status === 401) return "登录已过期，请重新登录。";
    if (error.response?.data?.code === "PROJECT_NOT_FOUND") return "这个项目已删除或不在当前企业的可见范围内。";
  }
  return "房态更新失败，请检查网络后重试。";
}

async function reload(background = false) {
  request?.abort();
  request = undefined;
  pending.value = false;
  if (!canView.value) {
    page.value = undefined;
    roomsReady.value = false;
    issue.value = "当前账号没有查看房源的权限。";
    return;
  }
  if (!props.active) return;
  const current = new AbortController();
  request = current;
  const projectId = props.projectId;
  pending.value = true;
  issue.value = "";
  if (!background) roomsReady.value = false;
  try {
    const result = await readReProjectInventory(projectId, {
      buildingCode: building.value || undefined, keyword: keyword.value || undefined,
      saleableOnly: saleableOnly.value, beforeId: cursor.value, size: 12
    }, current.signal);
    if (current.signal.aborted || projectId !== props.projectId) return;
    if (result?.projectId !== projectId) throw new Error("房源所属项目与请求不符");
    page.value = result;
    roomsReady.value = true;
    if (!result.items.some(room => room.id === expanded.value)) expanded.value = undefined;
    emit("inventory", { projectId, totalUnits: result.totalUnits, availableUnits: result.availableUnits });
  } catch (error) {
    if (current.signal.aborted) return;
    page.value = undefined;
    roomsReady.value = false;
    expanded.value = undefined;
    issue.value = failure(error);
  } finally {
    if (request === current) pending.value = false;
  }
}

function movePage(forward: boolean) {
  if (pending.value) return;
  if (forward) {
    const next = page.value?.nextBeforeId;
    if (!page.value?.hasMore || next == null || (cursor.value != null && next >= cursor.value)) return;
    cursors.value = [...cursors.value, next];
  } else if (cursors.value.length > 1) cursors.value = cursors.value.slice(0, -1);
}

function inspect(room: ProjectInventoryRoom) {
  expanded.value = expanded.value === room.id ? undefined : room.id;
}

function refreshWhenVisible() {
  if (props.active && !document.hidden && !pending.value && !issue.value) void reload(true);
}

function updatePolling() {
  clearInterval(poll);
  if (props.active && !document.hidden) poll = setInterval(refreshWhenVisible, 15_000);
}

function visibilityChanged() {
  updatePolling();
  refreshWhenVisible();
}

watch([() => props.projectId, identity], () => {
  clearTimeout(searchTimer);
  page.value = undefined;
  roomsReady.value = false;
  issue.value = "";
  searchInput.value = "";
  keyword.value = "";
  setSaleable(props.initialSaleable);
  setBuilding(props.initialBuilding || "");
}, { immediate: true });
watch(() => props.initialBuilding || "", value => {
  if (value.trim() !== building.value) setBuilding(value);
});
watch(() => props.initialSaleable, value => {
  if (value !== saleableOnly.value) setSaleable(value);
});
watch(() => props.active, active => {
  if (active) cursors.value = [undefined];
  updatePolling();
});
watch([() => props.projectId, identity, canView, () => props.active, building, keyword, saleableOnly, cursor],
  () => { void reload(); }, { immediate: true });
onMounted(() => {
  updatePolling();
  document.addEventListener("visibilitychange", visibilityChanged);
});
onBeforeUnmount(() => {
  request?.abort();
  clearTimeout(searchTimer);
  clearInterval(poll);
  document.removeEventListener("visibilitychange", visibilityChanged);
});
defineExpose({refresh:()=>reload(true)});
</script>

<template>
  <section class="city-inventory" aria-label="项目房源">
    <div class="inventory-heading">
      <div v-if="page" class="inventory-total">
        当前可售 <strong>{{ page.availableUnits }}</strong> 个<span>共 {{ page.totalUnits }} 个房源</span>
      </div>
      <div v-else class="inventory-total">项目库存</div>
      <button type="button" class="inventory-link" :disabled="pending || !canView" @click="reload(true)">
        <el-icon><Refresh /></el-icon>刷新房态
      </button>
    </div>
    <details v-if="page" class="inventory-rule">
      <summary>哪些房源计入可售？</summary>
      <p>项目在售、房号可售且无房态冲突，并已在{{ page.inventoryFreshnessHours == null ? '项目要求的时限' : '最近 ' + page.inventoryFreshnessHours + ' 小时' }}内核验。</p>
    </details>
    <div v-if="canView && (page?.totalUnits || building || keyword || saleableOnly)" class="inventory-filters">
      <label class="building-filter">
        <span>楼栋</span>
        <el-select
          :model-value="building"
          size="small"
          style="width: 170px"
          aria-label="楼栋"
          @update:model-value="setBuilding(String($event ?? ''))"
        >
          <el-option label="全部楼栋" value="" />
          <el-option v-if="noBuildingRow" :label="building" :value="building" />
          <el-option
            v-for="item in page?.buildings"
            :key="item.buildingCode"
            :label="`${item.buildingCode}（可售 ${item.availableUnits}）`"
            :value="item.buildingCode"
          />
        </el-select>
      </label>
      <label class="room-search">
        <span>房号</span>
        <span class="search-field">
          <el-icon><Search /></el-icon>
          <input type="search" :value="searchInput" maxlength="128" placeholder="输入房号" aria-label="搜索房号"
            @input="queueSearch(($event.target as HTMLInputElement).value)" @keydown.enter.prevent="applySearch">
        </span>
      </label>
      <label class="saleable-filter"><input :checked="saleableOnly" type="checkbox" @change="setSaleable(($event.target as HTMLInputElement).checked)">仅看可售</label>
    </div>
    <p v-if="issue" role="alert" class="inventory-message">
      {{ issue }} <button v-if="canView" type="button" class="inventory-link" @click="reload()">重试</button>
    </p>
    <p v-else-if="!roomsReady" role="status" class="inventory-message">正在读取房源…</p>
    <template v-else-if="page">
      <nav v-if="page.hasMore || cursors.length > 1" class="inventory-pages" aria-label="房源分页">
        <span>第 {{ cursors.length }} 页</span>
        <button type="button" :disabled="cursors.length === 1 || pending" @click="movePage(false)">上一页</button>
        <button type="button" :disabled="!page.hasMore || pending" @click="movePage(true)">下一页</button>
      </nav>
      <ul v-if="page.items.length" class="inventory-rooms">
        <li v-for="room in page.items" :key="room.id">
          <button type="button" class="room-summary" :aria-expanded="expanded === room.id" @click="inspect(room)">
            <span class="room-heading">
              <strong>{{ roomNumberLabel(room) }}</strong>
              <span :class="['room-status', { saleable: room.availability === 'SALEABLE' }]">{{ roomAvailabilityLabel(room) }}</span>
              <el-icon><ArrowDown /></el-icon>
            </span>
            <span class="room-description">
              <span>{{ [room.layoutText || roomTypes[room.productType], roomAreaLabel(room)].filter(Boolean).join(" · ") }}</span>
              <b>{{ room.totalPrice == null ? '总价待录' : '总价 ' + roomPriceLabel(room) }}</b>
            </span>
          </button>
          <dl v-if="expanded === room.id" class="room-details">
            <template v-if="room.phaseCode"><dt>分期</dt><dd>{{ room.phaseCode }}</dd></template>
            <dt>楼栋 / 单元</dt><dd>{{ [room.buildingCode, room.unitNo && room.unitNo + '单元'].filter(Boolean).join(' · ') }}</dd>
            <template v-if="room.floorNo != null"><dt>所在楼层</dt><dd>{{ room.floorNo }} 层</dd></template>
            <template v-if="room.orientation"><dt>朝向</dt><dd>{{ room.orientation }}</dd></template>
            <template v-if="roomTypes[room.productType]"><dt>用途</dt><dd>{{ roomTypes[room.productType] }}</dd></template>
            <template v-if="room.unitPrice != null"><dt>单价</dt><dd>{{ roomPriceLabel({totalPrice: room.unitPrice, currency: room.currency}) }}/㎡</dd></template>
            <dt>最近核验</dt><dd>{{ room.lastVerifiedAt?.replace('T', ' ').slice(0,16) || '尚未核验' }}</dd>
            <template v-if="room.availability === 'STALE'"><dt>待核验原因</dt><dd>当前缺少有效期内的核验记录。</dd></template>
            <template v-if="room.availability === 'CONFLICT'"><dt>冲突说明</dt><dd>案场房态与台账存在冲突，需核实。</dd></template>
          </dl>
        </li>
      </ul>
      <p v-else-if="page.totalUnits === 0" class="inventory-message" role="status">这个项目还没有录入房源。</p>
      <p v-else class="inventory-message" role="status">
        {{ building || keyword || saleableOnly ? '没有符合当前筛选条件的房源。' : '本页房态已发生变化。' }}
        <button type="button" class="inventory-link" @click="resetFilters">查看全部房源</button>
      </p>
    </template>
  </section>
</template>

<style scoped>
.city-inventory { color: var(--el-text-color-primary); font-size: 14px; }
.inventory-heading, .room-heading, .inventory-pages { display: flex; align-items: center; gap: 7px; }
.inventory-heading { justify-content: space-between; flex-wrap: wrap; }
.inventory-total { display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px; }
.inventory-total strong { font-size: 22px; line-height: 1; font-variant-numeric: tabular-nums; }
.inventory-total > span { color: var(--el-text-color-regular); margin-left: 4px; font-size: 13px; }
.city-inventory button, .building-filter select, .room-search input { color: inherit; font: inherit; }
.inventory-link { display: inline-flex; align-items: center; gap: 4px; padding: 5px 0; border: 0; background: transparent; cursor: pointer; }
.city-inventory .inventory-link { color: var(--sb-primary-color); }
.city-inventory button:disabled { color: var(--el-text-color-placeholder); cursor: default; }
.city-inventory :is(button, summary, input, select):focus-visible { outline: 2px solid var(--sb-primary-color); outline-offset: 2px; }
.inventory-rule { margin: 6px 0 12px; color: var(--el-text-color-regular); font-size: 13px; }
.inventory-rule summary { width: fit-content; padding: 3px 0; cursor: pointer; }
.inventory-rule p, .inventory-message { line-height: 1.6; margin: 6px 0; }
.inventory-filters { display: grid; grid-template-columns: 1fr 1fr; gap: 9px; }
.building-filter, .room-search { display: grid; gap: 4px; min-width: 0; }
.inventory-filters label > span:first-child { font-size: 13px; }
.building-filter select, .search-field { height: 34px; min-width: 0; width: 100%; box-sizing: border-box; border: 1px solid var(--el-border-color); border-radius: 5px; background: var(--el-bg-color); }
.building-filter select { padding: 0 5px; cursor: pointer; }
.search-field { display: flex; align-items: center; gap: 5px; padding: 0 8px; color: var(--el-text-color-secondary); }
.search-field:focus-within { border-color: var(--sb-primary-color); }
.room-search input { min-width: 0; width: 100%; border: 0; background: transparent; }
.city-inventory .room-search input:focus-visible { outline: 0; }
.saleable-filter { display: flex; gap: 5px; align-items: center; grid-column: span 2; min-height: 28px; width: fit-content; cursor: pointer; }
.saleable-filter input { width: 16px; height: 16px; margin: 0; accent-color: var(--sb-primary-color); }
.inventory-rooms { margin: 3px 0 0; list-style: none; padding: 0; }
.inventory-rooms li { border-top: 1px solid var(--sb-border-subtle); }
.room-summary { display: block; width: 100%; padding: 11px 2px; text-align: left; overflow-wrap: anywhere; background: transparent; border: 0; cursor: pointer; }
.room-summary:hover { background: var(--el-fill-color-light); }
.room-summary[aria-expanded="true"] { background: var(--sb-badge-primary-bg); }
.room-heading strong { margin-right: auto; }
.room-heading .el-icon { flex: none; color: var(--el-text-color-secondary); }
.room-summary[aria-expanded="true"] .el-icon { transform: rotate(180deg); }
.room-status { flex: none; font-size: 13px; color: var(--el-text-color-regular); }
.room-status.saleable { color: var(--sb-text-secondary); font-weight: 600; }
.room-status.saleable::before { content: ""; display: inline-block; width: 5px; height: 5px; margin-right: 4px; vertical-align: middle; border-radius: 50%; background: var(--sb-success-color); }
.room-description { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 2px 10px; margin-top: 5px; color: var(--el-text-color-regular); font-size: 13px; }
.room-description b { font-weight: 550; font-variant-numeric: tabular-nums; }
.room-details { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 5px 12px; margin: 0; padding: 4px 2px 12px; font-size: 13px; }
.room-details dt { color: var(--el-text-color-regular); }
.room-details dd { margin: 0; overflow-wrap: anywhere; }
.inventory-pages { justify-content: end; font-size: 13px; margin: 6px 0; }
.inventory-pages span { margin-right: auto; }
.inventory-pages button { border: 1px solid var(--el-border-color); border-radius: 4px; background: var(--el-bg-color); padding: 4px 8px; cursor: pointer; }
.inventory-message { color: var(--el-text-color-regular); padding: 9px 0; }
</style>
