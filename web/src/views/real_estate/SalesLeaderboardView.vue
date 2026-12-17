<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref, watch } from "vue";
import { ElMessage, type TableInstance } from "element-plus";
import { ArrowDownWideNarrow, ArrowUpNarrowWide } from "@lucide/vue";
import {
  getReCockpitOrgTree,
  getReSalesRankings,
  type ReOrgTreeResponse,
  type ReSalesRankingsResponse
} from "@/api/modules/real-estate";
import { formatExactMoney } from "@/utils/re-money";
import ReTablePager from "./components/ReTablePager.vue";
import { useClientPagination } from "./components/useTablePagination";

type TabKey = "personal" | "team" | "project";
type SortOrder = "descending" | "ascending";
type PersonalSortKey = "signedGmv" | "signedUnits" | "cashReceived" | "visitCount" | "conversionPct" | "achievementPct";
type TeamSortKey = "signedGmv" | "signedUnits" | "perCapitaGmv" | "visitCount" | "achievementPct";
type ProjectSortKey = "signedGmv" | "signedUnits" | "sellThroughPct";

interface SortOption {
  value: string;
  label: string;
}

const SORT_OPTIONS: Record<TabKey, SortOption[]> = {
  personal: [
    { value: "signedGmv", label: "签约金额" },
    { value: "signedUnits", label: "签约套数" },
    { value: "cashReceived", label: "实收回款" },
    { value: "visitCount", label: "带看量" },
    { value: "conversionPct", label: "转化率" },
    { value: "achievementPct", label: "目标达成" }
  ],
  team: [
    { value: "signedGmv", label: "签约金额" },
    { value: "signedUnits", label: "签约套数" },
    { value: "perCapitaGmv", label: "人均产值" },
    { value: "visitCount", label: "带看量" },
    { value: "achievementPct", label: "目标达成" }
  ],
  project: [
    { value: "signedGmv", label: "签约金额" },
    { value: "signedUnits", label: "签约套数" },
    { value: "sellThroughPct", label: "累计去化率" }
  ]
};

const loading = ref(false);
const activeTab = ref<TabKey>("personal");
const periodType = ref<"MONTH" | "QUARTER" | "YEAR">("MONTH");
const periodMonth = ref(new Date().toISOString().slice(0, 7));
const selectedDeptId = ref<number | undefined>(undefined);

const sortState = reactive<{
  personal: { prop: PersonalSortKey; order: SortOrder };
  team: { prop: TeamSortKey; order: SortOrder };
  project: { prop: ProjectSortKey; order: SortOrder };
}>({
  personal: { prop: "signedGmv", order: "descending" },
  team: { prop: "signedGmv", order: "descending" },
  project: { prop: "signedGmv", order: "descending" }
});

const persTableRef = ref<TableInstance>();
const teamTableRef = ref<TableInstance>();
const projTableRef = ref<TableInstance>();
let syncingTableSort = false;

const orgTree = ref<ReOrgTreeResponse | null>(null);
const data = ref<ReSalesRankingsResponse | null>(null);

const activeSortOptions = computed(() => SORT_OPTIONS[activeTab.value]);
const activeSortProp = computed({
  get: () => sortState[activeTab.value].prop,
  set: (val: string) => {
    const tab = activeTab.value;
    (sortState[tab] as { prop: string; order: SortOrder }).prop = val;
    syncTableSortIndicator(tab);
  }
});
const activeSortOrder = computed(() => sortState[activeTab.value].order);

function compareRows<T extends Record<string, any>>(a: T, b: T, prop: string, order: SortOrder) {
  const diff = Number(b[prop] || 0) - Number(a[prop] || 0);
  return order === "descending" ? diff : -diff;
}

const sortedPersonal = computed(() => {
  const list = [...(data.value?.personalRankings || [])];
  const { prop, order } = sortState.personal;
  list.sort((a, b) => compareRows(a, b, prop, order));
  return list.map((item, idx) => ({ ...item, displayRank: idx + 1 }));
});

const sortedTeams = computed(() => {
  const list = [...(data.value?.teamRankings || [])];
  const { prop, order } = sortState.team;
  list.sort((a, b) => compareRows(a, b, prop, order));
  return list.map((item, idx) => ({ ...item, displayRank: idx + 1 }));
});

const sortedProjects = computed(() => {
  const list = [...(data.value?.projectRankings || [])];
  const { prop, order } = sortState.project;
  list.sort((a, b) => compareRows(a, b, prop, order));
  return list.map((item, idx) => ({ ...item, displayRank: idx + 1 }));
});

const top3Personal = computed(() => sortedPersonal.value.slice(0, 3));
const { page: persPage, size: persSize, total: persTotal, pagedRows: pagedPersonal } = useClientPagination(sortedPersonal, 20);
const { page: teamPage, size: teamSize, total: teamTotal, pagedRows: pagedTeams } = useClientPagination(sortedTeams, 20);
const { page: projPage, size: projSize, total: projTotal, pagedRows: pagedProjects } = useClientPagination(sortedProjects, 20);

const personalMetricLabel = computed(() => {
  return SORT_OPTIONS.personal.find((o) => o.value === sortState.personal.prop)?.label || "签约金额";
});

function formatPersonalPrimaryMetric(item: ReSalesRankingsResponse["personalRankings"][number]) {
  switch (sortState.personal.prop) {
    case "signedUnits":
      return `${item.signedUnits} 套`;
    case "cashReceived":
      return formatExactMoney(item.cashReceived);
    case "visitCount":
      return `${item.visitCount} 次`;
    case "conversionPct":
      return `${item.conversionPct}%`;
    case "achievementPct":
      return `${item.achievementPct}%`;
    case "signedGmv":
    default:
      return formatExactMoney(item.signedGmv);
  }
}

const SORT_ORDERS: Array<"descending" | "ascending"> = ["descending", "ascending"];

function formatPersonalMeta(item: ReSalesRankingsResponse["personalRankings"][number]) {
  const prop = sortState.personal.prop;
  const parts: string[] = [];
  if (prop !== "signedGmv") parts.push(`签约 ${formatExactMoney(item.signedGmv)}`);
  if (prop !== "signedUnits") parts.push(`${prop === "signedGmv" ? "签约 " : ""}${item.signedUnits} 套`);
  if (prop !== "visitCount") parts.push(`带看 ${item.visitCount} 次`);
  if (prop !== "conversionPct") parts.push(`转化 ${item.conversionPct}%`);
  return parts.join(" · ");
}

function getTableRef(tab: TabKey): TableInstance | undefined {
  if (tab === "personal") return persTableRef.value;
  if (tab === "team") return teamTableRef.value;
  return projTableRef.value;
}

function syncTableSortIndicator(tab: TabKey) {
  nextTick(() => {
    const tbl = getTableRef(tab);
    if (!tbl) return;
    syncingTableSort = true;
    try {
      tbl.sort(sortState[tab].prop, sortState[tab].order);
    } finally {
      syncingTableSort = false;
    }
  });
}

function toggleSortOrder() {
  const tab = activeTab.value;
  sortState[tab].order = sortState[tab].order === "descending" ? "ascending" : "descending";
  syncTableSortIndicator(tab);
}

function handleTableSortChange(tab: TabKey, payload: { prop?: string; order: "ascending" | "descending" | null }) {
  if (syncingTableSort) return;
  if (!payload.prop) return;
  const target = sortState[tab] as { prop: string; order: SortOrder };
  if (!payload.order) {
    // 排行榜不支持“无排序”态，第三次点击自动切回降序
    target.prop = payload.prop;
    target.order = "descending";
    syncTableSortIndicator(tab);
    return;
  }
  target.prop = payload.prop;
  target.order = payload.order;
}

async function loadRankings() {
  loading.value = true;
  try {
    const [tree, res] = await Promise.all([
      orgTree.value ? Promise.resolve(orgTree.value) : getReCockpitOrgTree(),
      getReSalesRankings(periodType.value, periodMonth.value, selectedDeptId.value)
    ]);
    orgTree.value = tree;
    data.value = res;
    syncTableSortIndicator(activeTab.value);
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "加载业绩排行失败");
  } finally {
    loading.value = false;
  }
}

function openFullScreen() {
  window.open("/real-estate-screen", "_blank");
}

watch([periodType, periodMonth, selectedDeptId], loadRankings);
watch(activeTab, (tab) => syncTableSortIndicator(tab));
onMounted(loadRankings);
</script>

<template>
  <section v-loading="loading" class="re-rank-page">
    <div class="re-rank-head">
      <div class="re-toolbar">
        <el-radio-group v-model="periodType" size="small">
          <el-radio-button value="MONTH">按月</el-radio-button>
          <el-radio-button value="QUARTER">按季</el-radio-button>
          <el-radio-button value="YEAR">按年</el-radio-button>
        </el-radio-group>
        <el-date-picker v-model="periodMonth" type="month" value-format="YYYY-MM" :clearable="false" size="small" style="width: 120px" />
        <el-select v-model="selectedDeptId" clearable placeholder="全管辖范围" size="small" style="width: 170px">
          <el-option v-for="n in orgTree?.nodes || []" :key="n.id" :label="n.deptName" :value="n.id" />
        </el-select>
      </div>
      <div class="re-toolbar">
        <el-button size="small" plain @click="openFullScreen">全屏经营大屏</el-button>
        <el-button size="small" @click="loadRankings">刷新</el-button>
      </div>
    </div>

    <div class="re-tabs-shell">
      <div class="re-sort-control" aria-label="排序设置">
        <el-tooltip :content="activeSortOrder === 'descending' ? '当前：从高到低（点击切换升序）' : '当前：从低到高（点击切换降序）'" placement="top">
          <button type="button" class="re-sort-dir-btn" @click="toggleSortOrder">
            <ArrowDownWideNarrow v-if="activeSortOrder === 'descending'" :size="14" />
            <ArrowUpNarrowWide v-else :size="14" />
          </button>
        </el-tooltip>
        <span class="re-sort-prefix">按</span>
        <el-select v-model="activeSortProp" size="small" class="re-sort-select" :teleported="true">
          <el-option v-for="opt in activeSortOptions" :key="opt.value" :label="opt.label" :value="opt.value" />
        </el-select>
      </div>

      <el-tabs v-model="activeTab">
        <!-- 1. 个人业绩排行 -->
        <el-tab-pane :label="`个人业绩排行 (${sortedPersonal.length})`" name="personal">
          <div v-if="top3Personal.length" class="re-podium-grid">
            <el-card
              v-for="item in top3Personal"
              :key="item.userId"
              shadow="never"
              :class="['re-podium-card', `rank-${item.displayRank}`]"
            >
              <div class="re-podium-badge">
                {{ item.displayRank === 1 ? "第 1 名" : item.displayRank === 2 ? "第 2 名" : "第 3 名" }}
              </div>
              <div class="re-podium-name">{{ item.userName }}</div>
              <div class="re-muted">{{ item.deptName }}</div>
              <div class="re-podium-val">{{ formatPersonalPrimaryMetric(item) }}</div>
              <div class="re-podium-metric-tag">{{ personalMetricLabel }}</div>
              <div class="re-podium-meta">{{ formatPersonalMeta(item) }}</div>
            </el-card>
          </div>

          <el-table
            ref="persTableRef"
            :data="pagedPersonal"
            size="small"
            border
            :default-sort="{ prop: 'signedGmv', order: 'descending' }"
            @sort-change="(p: any) => handleTableSortChange('personal', p)"
          >
            <el-table-column prop="displayRank" label="排名" width="60" align="center">
              <template #default="{ row }">
                <el-tag v-if="row.displayRank <= 3" :type="row.displayRank === 1 ? 'danger' : row.displayRank === 2 ? 'warning' : 'success'" size="small">
                  {{ row.displayRank }}
                </el-tag>
                <span v-else>{{ row.displayRank }}</span>
              </template>
            </el-table-column>
            <el-table-column prop="userName" label="销售顾问" min-width="112" show-overflow-tooltip />
            <el-table-column prop="deptName" label="所属组织" min-width="124" show-overflow-tooltip />
            <el-table-column prop="signedGmv" label="签约金额" min-width="124" sortable="custom" :sort-orders="SORT_ORDERS">
              <template #default="{ row }">
                <span :class="{ 'is-sort-active': sortState.personal.prop === 'signedGmv' }">
                  {{ formatExactMoney(row.signedGmv) }}
                </span>
              </template>
            </el-table-column>
            <el-table-column prop="signedUnits" label="套数" min-width="88" align="center" sortable="custom" :sort-orders="SORT_ORDERS">
              <template #default="{ row }">
                <span :class="{ 'is-sort-active': sortState.personal.prop === 'signedUnits' }">
                  {{ row.signedUnits }}
                </span>
              </template>
            </el-table-column>
            <el-table-column prop="cashReceived" label="实收回款" min-width="120" sortable="custom" :sort-orders="SORT_ORDERS">
              <template #default="{ row }">
                <span :class="{ 'is-sort-active': sortState.personal.prop === 'cashReceived' }">
                  {{ formatExactMoney(row.cashReceived) }}
                </span>
              </template>
            </el-table-column>
            <el-table-column prop="visitCount" label="带看" min-width="88" align="center" sortable="custom" :sort-orders="SORT_ORDERS">
              <template #default="{ row }">
                <span :class="{ 'is-sort-active': sortState.personal.prop === 'visitCount' }">
                  {{ row.visitCount }}
                </span>
              </template>
            </el-table-column>
            <el-table-column prop="conversionPct" label="转化率" min-width="96" align="center" sortable="custom" :sort-orders="SORT_ORDERS">
              <template #default="{ row }">
                <span :class="{ 'is-sort-active': sortState.personal.prop === 'conversionPct' }">
                  {{ row.conversionPct }}%
                </span>
              </template>
            </el-table-column>
            <el-table-column prop="achievementPct" label="目标达成" min-width="126" sortable="custom" :sort-orders="SORT_ORDERS">
              <template #default="{ row }">
                <el-progress :percentage="Math.min(100, Number(row.achievementPct || 0))" :stroke-width="8" />
              </template>
            </el-table-column>
          </el-table>
          <ReTablePager v-model:page="persPage" v-model:size="persSize" :total="persTotal" />
        </el-tab-pane>

        <!-- 2. 团队 / 门店业绩排行 -->
        <el-tab-pane :label="`团队 / 门店排行 (${sortedTeams.length})`" name="team">
          <el-table
            ref="teamTableRef"
            :data="pagedTeams"
            size="small"
            border
            :default-sort="{ prop: 'signedGmv', order: 'descending' }"
            @sort-change="(p: any) => handleTableSortChange('team', p)"
          >
            <el-table-column prop="displayRank" label="排名" width="62" align="center" />
            <el-table-column prop="deptName" label="组织 / 门店名称" min-width="145" show-overflow-tooltip />
            <el-table-column prop="memberCount" label="人数" width="66" align="center" />
            <el-table-column prop="signedGmv" label="签约金额" min-width="124" sortable="custom" :sort-orders="SORT_ORDERS">
              <template #default="{ row }">
                <span :class="{ 'is-sort-active': sortState.team.prop === 'signedGmv' }">
                  {{ formatExactMoney(row.signedGmv) }}
                </span>
              </template>
            </el-table-column>
            <el-table-column prop="signedUnits" label="套数" min-width="88" align="center" sortable="custom" :sort-orders="SORT_ORDERS">
              <template #default="{ row }">
                <span :class="{ 'is-sort-active': sortState.team.prop === 'signedUnits' }">
                  {{ row.signedUnits }}
                </span>
              </template>
            </el-table-column>
            <el-table-column prop="perCapitaGmv" label="人均产值" min-width="122" sortable="custom" :sort-orders="SORT_ORDERS">
              <template #default="{ row }">
                <span :class="{ 'is-sort-active': sortState.team.prop === 'perCapitaGmv' }">
                  {{ formatExactMoney(row.perCapitaGmv) }}
                </span>
              </template>
            </el-table-column>
            <el-table-column prop="visitCount" label="带看" min-width="88" align="center" sortable="custom" :sort-orders="SORT_ORDERS">
              <template #default="{ row }">
                <span :class="{ 'is-sort-active': sortState.team.prop === 'visitCount' }">
                  {{ row.visitCount }}
                </span>
              </template>
            </el-table-column>
            <el-table-column prop="achievementPct" label="目标达成" min-width="126" sortable="custom" :sort-orders="SORT_ORDERS">
              <template #default="{ row }">
                <el-progress :percentage="Math.min(100, Number(row.achievementPct || 0))" :stroke-width="9" />
              </template>
            </el-table-column>
          </el-table>
          <ReTablePager v-model:page="teamPage" v-model:size="teamSize" :total="teamTotal" />
        </el-tab-pane>

        <!-- 3. 热销楼盘排行 -->
        <el-tab-pane :label="`热销楼盘排行 (${sortedProjects.length})`" name="project">
          <el-table
            ref="projTableRef"
            :data="pagedProjects"
            size="small"
            border
            :default-sort="{ prop: 'signedGmv', order: 'descending' }"
            @sort-change="(p: any) => handleTableSortChange('project', p)"
          >
            <el-table-column prop="displayRank" label="排名" width="68" align="center" />
            <el-table-column prop="projectName" label="楼盘名称" min-width="170" />
            <el-table-column prop="city" label="城市" width="95" />
            <el-table-column prop="signedUnits" label="周期签约套数" width="126" align="center" sortable="custom" :sort-orders="SORT_ORDERS">
              <template #default="{ row }">
                <span :class="{ 'is-sort-active': sortState.project.prop === 'signedUnits' }">
                  {{ row.signedUnits }}
                </span>
              </template>
            </el-table-column>
            <el-table-column prop="signedGmv" label="周期签约金额" min-width="140" sortable="custom" :sort-orders="SORT_ORDERS">
              <template #default="{ row }">
                <span :class="{ 'is-sort-active': sortState.project.prop === 'signedGmv' }">
                  {{ formatExactMoney(row.signedGmv) }}
                </span>
              </template>
            </el-table-column>
            <el-table-column prop="sellThroughPct" label="累计去化率" width="140" sortable="custom" :sort-orders="SORT_ORDERS">
              <template #default="{ row }">
                <el-progress :percentage="Math.min(100, Number(row.sellThroughPct || 0))" :stroke-width="9" />
              </template>
            </el-table-column>
          </el-table>
          <ReTablePager v-model:page="projPage" v-model:size="projSize" :total="projTotal" />
        </el-tab-pane>
      </el-tabs>
    </div>
  </section>
</template>

<style scoped>
.re-rank-head,
.re-toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.re-rank-head {
  margin-bottom: 12px;
}

.re-tabs-shell {
  position: relative;
}

.re-sort-control {
  position: absolute;
  top: 4px;
  right: 0;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  height: 30px;
  padding: 0 4px 0 6px;
  border-radius: 8px;
  background: var(--sb-surface-contrast, #f1f5f9);
  border: 1px solid rgba(15, 23, 42, 0.06);
}

.re-sort-dir-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--sb-primary-color, #2563eb);
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease;
}

.re-sort-dir-btn:hover {
  background: rgba(37, 99, 235, 0.1);
}

.re-sort-prefix {
  font-size: 12px;
  color: var(--sb-text-tertiary, #64748b);
  margin-left: 2px;
  user-select: none;
}

.re-sort-select {
  width: 96px;
}

.re-sort-select :deep(.el-select__wrapper) {
  background: transparent !important;
  box-shadow: none !important;
  padding: 0 4px !important;
  min-height: 24px !important;
  font-weight: 500;
}

.re-sort-select :deep(.el-select__selected-item) {
  color: var(--sb-text-primary, #0f172a);
  font-size: 12.5px;
}

.re-podium-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 12px;
  margin-bottom: 14px;
}

.re-podium-card {
  text-align: center;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
}

.re-podium-card.rank-1 { background: #fffdf5; border-color: #fde68a; }
.re-podium-card.rank-2 { background: #f8fafc; border-color: #e2e8f0; }
.re-podium-card.rank-3 { background: #fffaf5; border-color: #fed7aa; }

.re-podium-badge {
  font-size: 12px;
  font-weight: 700;
  color: #b45309;
  margin-bottom: 4px;
}

.re-podium-name {
  font-size: 17px;
  font-weight: 700;
  color: #0f172a;
}

.re-podium-val {
  margin: 6px 0 2px;
  font-size: 20px;
  font-weight: 700;
  color: #2563eb;
  font-variant-numeric: tabular-nums;
}

.re-podium-metric-tag {
  font-size: 11px;
  color: #94a3b8;
  margin-bottom: 6px;
}

.re-podium-meta,
.re-muted {
  font-size: 12px;
  color: #64748b;
}

.is-sort-active {
  font-weight: 600;
  color: var(--sb-primary-color, #2563eb);
  font-variant-numeric: tabular-nums;
}

@media (max-width: 760px) {
  .re-sort-control {
    position: static;
    margin-bottom: 8px;
  }
}
</style>
