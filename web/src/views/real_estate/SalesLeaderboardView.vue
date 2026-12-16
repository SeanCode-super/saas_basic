<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { ElMessage } from "element-plus";
import {
  getReCockpitOrgTree,
  getReSalesRankings,
  type ReOrgTreeResponse,
  type ReSalesRankingsResponse
} from "@/api/modules/real-estate";
import { formatExactMoney } from "@/utils/re-money";
import ReTablePager from "./components/ReTablePager.vue";
import { useClientPagination } from "./components/useTablePagination";

const loading = ref(false);
const activeTab = ref<"personal" | "team" | "project">("personal");
const periodType = ref<"MONTH" | "QUARTER" | "YEAR">("MONTH");
const periodMonth = ref(new Date().toISOString().slice(0, 7));
const selectedDeptId = ref<number | undefined>(undefined);
const sortBy = ref<"signedGmv" | "signedUnits" | "cashReceived" | "visitCount" | "conversionPct">("signedGmv");

const orgTree = ref<ReOrgTreeResponse | null>(null);
const data = ref<ReSalesRankingsResponse | null>(null);

const sortedPersonal = computed(() => {
  const list = [...(data.value?.personalRankings || [])];
  const key = sortBy.value;
  list.sort((a, b) => Number(b[key] || 0) - Number(a[key] || 0));
  return list.map((item, idx) => ({ ...item, displayRank: idx + 1 }));
});

const top3Personal = computed(() => sortedPersonal.value.slice(0, 3));
const { page: persPage, size: persSize, total: persTotal, pagedRows: pagedPersonal } = useClientPagination(sortedPersonal, 20);
const { page: teamPage, size: teamSize, total: teamTotal, pagedRows: pagedTeams } = useClientPagination(() => data.value?.teamRankings || [], 20);
const { page: projPage, size: projSize, total: projTotal, pagedRows: pagedProjects } = useClientPagination(() => data.value?.projectRankings || [], 20);

async function loadRankings() {
  loading.value = true;
  try {
    const [tree, res] = await Promise.all([
      orgTree.value ? Promise.resolve(orgTree.value) : getReCockpitOrgTree(),
      getReSalesRankings(periodType.value, periodMonth.value, selectedDeptId.value)
    ]);
    orgTree.value = tree;
    data.value = res;
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "加载销售排行榜失败");
  } finally {
    loading.value = false;
  }
}

function openFullScreen() {
  window.open("/real-estate-screen", "_blank");
}

watch([periodType, periodMonth, selectedDeptId], loadRankings);
onMounted(loadRankings);
</script>

<template>
  <section v-loading="loading" class="re-rank-page">
    <div class="re-rank-head">
      <div class="re-toolbar">
        <el-radio-group v-model="periodType" size="small">
          <el-radio-button value="MONTH">月度榜</el-radio-button>
          <el-radio-button value="QUARTER">季度榜</el-radio-button>
          <el-radio-button value="YEAR">年度榜</el-radio-button>
        </el-radio-group>
        <el-date-picker v-model="periodMonth" type="month" value-format="YYYY-MM" :clearable="false" size="small" style="width: 120px" />
        <el-select v-model="selectedDeptId" clearable placeholder="全管辖范围" size="small" style="width: 170px">
          <el-option v-for="n in orgTree?.nodes || []" :key="n.id" :label="n.deptName" :value="n.id" />
        </el-select>
      </div>
      <div class="re-toolbar">
        <el-button size="small" type="success" plain @click="openFullScreen">全屏经营大屏</el-button>
        <el-button size="small" @click="loadRankings">刷新</el-button>
      </div>
    </div>

    <el-tabs v-model="activeTab">
      <!-- 1. 个人销售龙虎榜 -->
      <el-tab-pane :label="`个人销售龙虎榜 (${sortedPersonal.length})`" name="personal">
        <div v-if="top3Personal.length" class="re-podium-grid">
          <el-card
            v-for="item in top3Personal"
            :key="item.userId"
            shadow="never"
            :class="['re-podium-card', `rank-${item.displayRank}`]"
          >
            <div class="re-podium-badge">
              {{ item.displayRank === 1 ? "第 1 名 · 冠军" : item.displayRank === 2 ? "第 2 名 · 亚军" : "第 3 名 · 季军" }}
            </div>
            <div class="re-podium-name">{{ item.userName }}</div>
            <div class="re-muted">{{ item.deptName }}</div>
            <div class="re-podium-val">{{ formatExactMoney(item.signedGmv) }}</div>
            <div class="re-podium-meta">
              签约 {{ item.signedUnits }} 套 · 带看 {{ item.visitCount }} 次 · 转化 {{ item.conversionPct }}%
            </div>
          </el-card>
        </div>

        <div class="re-toolbar" style="margin-bottom: 10px">
          <span class="re-muted">排序维度：</span>
          <el-radio-group v-model="sortBy" size="small">
            <el-radio-button value="signedGmv">签约金额</el-radio-button>
            <el-radio-button value="signedUnits">签约套数</el-radio-button>
            <el-radio-button value="cashReceived">实收回款</el-radio-button>
            <el-radio-button value="visitCount">带看勤奋榜</el-radio-button>
            <el-radio-button value="conversionPct">转化效率榜</el-radio-button>
          </el-radio-group>
        </div>

        <el-table :data="pagedPersonal" size="small" border>
          <el-table-column prop="displayRank" label="排名" width="60" align="center">
            <template #default="{ row }">
              <el-tag v-if="row.displayRank <= 3" :type="row.displayRank === 1 ? 'danger' : row.displayRank === 2 ? 'warning' : 'success'" size="small">
                {{ row.displayRank }}
              </el-tag>
              <span v-else>{{ row.displayRank }}</span>
            </template>
          </el-table-column>
          <el-table-column prop="userName" label="销售顾问" width="108" show-overflow-tooltip />
          <el-table-column prop="deptName" label="所属组织" min-width="110" show-overflow-tooltip />
          <el-table-column label="签约金额" min-width="112">
            <template #default="{ row }"><strong>{{ formatExactMoney(row.signedGmv) }}</strong></template>
          </el-table-column>
          <el-table-column prop="signedUnits" label="套数" width="62" align="center" />
          <el-table-column label="实收回款" width="106">
            <template #default="{ row }">{{ formatExactMoney(row.cashReceived) }}</template>
          </el-table-column>
          <el-table-column prop="visitCount" label="带看" width="62" align="center" />
          <el-table-column label="转化率" width="72" align="center">
            <template #default="{ row }">{{ row.conversionPct }}%</template>
          </el-table-column>
          <el-table-column label="目标达成" width="108">
            <template #default="{ row }">
              <el-progress :percentage="Math.min(100, Number(row.achievementPct || 0))" :stroke-width="8" />
            </template>
          </el-table-column>
        </el-table>
        <ReTablePager v-model:page="persPage" v-model:size="persSize" :total="persTotal" />
      </el-tab-pane>

      <!-- 2. 团队 / 门店业绩排行 -->
      <el-tab-pane :label="`团队 / 门店排行 (${data?.teamRankings?.length || 0})`" name="team">
        <el-table :data="pagedTeams" size="small" border>
          <el-table-column prop="rank" label="排名" width="62" align="center" />
          <el-table-column prop="deptName" label="组织 / 门店名称" min-width="145" show-overflow-tooltip />
          <el-table-column prop="memberCount" label="人数" width="66" align="center" />
          <el-table-column label="签约金额" min-width="118">
            <template #default="{ row }"><strong>{{ formatExactMoney(row.signedGmv) }}</strong></template>
          </el-table-column>
          <el-table-column prop="signedUnits" label="套数" width="66" align="center" />
          <el-table-column label="人均产值" width="112">
            <template #default="{ row }">{{ formatExactMoney(row.perCapitaGmv) }}</template>
          </el-table-column>
          <el-table-column prop="visitCount" label="带看" width="66" align="center" />
          <el-table-column label="目标达成" width="112">
            <template #default="{ row }">
              <el-progress :percentage="Math.min(100, Number(row.achievementPct || 0))" :stroke-width="9" />
            </template>
          </el-table-column>
        </el-table>
        <ReTablePager v-model:page="teamPage" v-model:size="teamSize" :total="teamTotal" />
      </el-tab-pane>

      <!-- 3. 热销楼盘排行 -->
      <el-tab-pane :label="`热销楼盘排行 (${data?.projectRankings?.length || 0})`" name="project">
        <el-table :data="pagedProjects" size="small" border>
          <el-table-column prop="rank" label="排名" width="68" align="center" />
          <el-table-column prop="projectName" label="楼盘名称" min-width="170" />
          <el-table-column prop="city" label="城市" width="95" />
          <el-table-column prop="signedUnits" label="周期签约套数" width="110" />
          <el-table-column label="周期签约金额" min-width="140">
            <template #default="{ row }"><strong>{{ formatExactMoney(row.signedGmv) }}</strong></template>
          </el-table-column>
          <el-table-column label="累计去化率" width="130">
            <template #default="{ row }">
              <el-progress :percentage="Math.min(100, Number(row.sellThroughPct || 0))" :stroke-width="9" />
            </template>
          </el-table-column>
        </el-table>
        <ReTablePager v-model:page="projPage" v-model:size="projSize" :total="projTotal" />
      </el-tab-pane>
    </el-tabs>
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

.re-podium-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 12px;
  margin-bottom: 14px;
}

.re-podium-card {
  text-align: center;
  border-top: 3px solid #cbd5e1;
}

.re-podium-card.rank-1 { border-top-color: #f59e0b; background: #fffbeb; }
.re-podium-card.rank-2 { border-top-color: #64748b; background: #f8fafc; }
.re-podium-card.rank-3 { border-top-color: #d97706; background: #fff7ed; }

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
  font-size: 20px;
  font-weight: 700;
  color: #2563eb;
  margin: 6px 0;
}

.re-podium-meta,
.re-muted {
  font-size: 12px;
  color: #64748b;
}
</style>
