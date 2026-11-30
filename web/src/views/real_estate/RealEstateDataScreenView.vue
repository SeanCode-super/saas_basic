<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import * as echarts from "echarts";
import { ElMessage } from "element-plus";
import {
  getReCockpitOrgTree,
  getReCockpitOverview,
  getReFinanceRisk,
  getReInventoryDiagnostics,
  getReSecurityGovernance,
  listReScopeGovernance,
  saveReScopeGovernance,
  type ReCockpitOverview,
  type ReFinanceRisk,
  type ReInventoryDiagnostics,
  type ReOrgTreeResponse,
  type ReScopeGovernanceRow,
  type ReSecurityGovernance
} from "@/api/modules/real-estate";
import { useAuthStore } from "@/stores/modules/auth";
import { formatExactMoney } from "@/utils/re-money";

const router = useRouter();
const authStore = useAuthStore();
const canGovernance = computed(() => authStore.hasPermission("biz_real_estate:governance"));

const activeBoard = ref<"strategy" | "team" | "inventory" | "finance" | "security">("strategy");
const darkMode = ref(true);
const periodMonth = ref(new Date().toISOString().slice(0, 7));
const selectedDeptId = ref<number | undefined>(undefined);
const clockText = ref("");

const orgTree = ref<ReOrgTreeResponse | null>(null);
const overview = ref<ReCockpitOverview | null>(null);
const inventory = ref<ReInventoryDiagnostics | null>(null);
const financeRisk = ref<ReFinanceRisk | null>(null);
const securityGov = ref<ReSecurityGovernance | null>(null);
const scopeRows = ref<ReScopeGovernanceRow[]>([]);
const loading = ref(false);

const trendChartEl = ref<HTMLElement | null>(null);
const pkChartEl = ref<HTMLElement | null>(null);
const funnelChartEl = ref<HTMLElement | null>(null);
const sellChartEl = ref<HTMLElement | null>(null);
const rejectChartEl = ref<HTMLElement | null>(null);
const agingChartEl = ref<HTMLElement | null>(null);

const charts: echarts.ECharts[] = [];
let clockTimer: ReturnType<typeof setInterval> | null = null;

function disposeCharts() {
  while (charts.length) {
    charts.pop()?.dispose();
  }
}

function mountChart(el: HTMLElement | null, option: echarts.EChartsOption) {
  if (!el) return;
  const inst = echarts.init(el, darkMode.value ? "dark" : undefined);
  inst.setOption({ backgroundColor: "transparent", ...option });
  charts.push(inst);
}

async function renderActiveCharts() {
  await nextTick();
  disposeCharts();
  if (activeBoard.value === "strategy" && overview.value) {
    mountChart(trendChartEl.value, {
      tooltip: { trigger: "axis" },
      legend: { data: ["签约 GMV", "实收回款"], top: 0 },
      grid: { left: 60, right: 20, top: 34, bottom: 28 },
      xAxis: { type: "category", data: overview.value.trend.map((t) => t.month) },
      yAxis: { type: "value" },
      series: [
        { name: "签约 GMV", type: "bar", data: overview.value.trend.map((t) => Number(t.signedGmv || 0)), itemStyle: { color: "#3b82f6" } },
        { name: "实收回款", type: "line", smooth: true, data: overview.value.trend.map((t) => Number(t.cashReceived || 0)), itemStyle: { color: "#10b981" } }
      ]
    });
    const nodes = overview.value.childNodes.length
      ? overview.value.childNodes.map((c) => ({ name: c.deptName, gmv: Number(c.signedGmv || 0), pct: Number(c.achievementPct || 0) }))
      : overview.value.memberRankings.slice(0, 8).map((m) => ({ name: m.userName, gmv: Number(m.signedGmv || 0), pct: Number(m.achievementPct || 0) }));
    mountChart(pkChartEl.value, {
      tooltip: { trigger: "axis" },
      grid: { left: 95, right: 24, top: 18, bottom: 28 },
      xAxis: { type: "value" },
      yAxis: { type: "category", data: nodes.map((n) => n.name) },
      series: [{ name: "签约金额", type: "bar", data: nodes.map((n) => n.gmv), itemStyle: { color: "#6366f1" } }]
    });
  } else if (activeBoard.value === "team" && overview.value) {
    mountChart(funnelChartEl.value, {
      tooltip: { trigger: "item" },
      series: [
        {
          name: "转化漏斗",
          type: "funnel",
          left: "12%",
          width: "76%",
          data: overview.value.funnel.map((f) => ({ name: `${f.stageLabel} (${f.count})`, value: f.count }))
        }
      ]
    });
  } else if (activeBoard.value === "inventory" && inventory.value) {
    mountChart(sellChartEl.value, {
      tooltip: { trigger: "axis" },
      grid: { left: 100, right: 24, top: 20, bottom: 28 },
      xAxis: { type: "value", max: 100 },
      yAxis: { type: "category", data: inventory.value.projects.map((p) => p.projectName) },
      series: [{ name: "去化率%", type: "bar", data: inventory.value.projects.map((p) => Number(p.sellThroughPct || 0)), itemStyle: { color: "#0ea5e9" } }]
    });
    mountChart(rejectChartEl.value, {
      tooltip: { trigger: "item" },
      series: [
        {
          name: "客户拒绝原因",
          type: "pie",
          radius: ["40%", "70%"],
          data: inventory.value.rejectionReasons.map((r) => ({ name: r.reasonLabel, value: r.count }))
        }
      ]
    });
  } else if (activeBoard.value === "finance" && financeRisk.value) {
    mountChart(agingChartEl.value, {
      tooltip: { trigger: "axis" },
      grid: { left: 60, right: 20, top: 20, bottom: 28 },
      xAxis: { type: "category", data: financeRisk.value.agingBuckets.map((b) => b.bucketLabel) },
      yAxis: { type: "value" },
      series: [{ name: "未收金额", type: "bar", data: financeRisk.value.agingBuckets.map((b) => Number(b.unpaidAmount || 0)), itemStyle: { color: "#f59e0b" } }]
    });
  }
}

async function loadAllBoards() {
  loading.value = true;
  try {
    const [tree, ov, inv, fin] = await Promise.all([
      getReCockpitOrgTree(),
      getReCockpitOverview(selectedDeptId.value, periodMonth.value),
      getReInventoryDiagnostics().catch(() => null),
      getReFinanceRisk().catch(() => null)
    ]);
    orgTree.value = tree;
    overview.value = ov;
    inventory.value = inv;
    financeRisk.value = fin;
    if (canGovernance.value) {
      const [sec, scopes] = await Promise.all([
        getReSecurityGovernance().catch(() => null),
        listReScopeGovernance().catch(() => [])
      ]);
      securityGov.value = sec;
      scopeRows.value = scopes;
    }
    await renderActiveCharts();
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "加载经营大屏失败");
  } finally {
    loading.value = false;
  }
}

function toggleFullscreen() {
  if (!document.fullscreenElement) {
    void document.documentElement.requestFullscreen();
  } else {
    void document.exitFullscreen();
  }
}

// 四维横向范围快捷保存（管理员）
const govForm = ref({
  subjectType: "ROLE" as "ROLE" | "USER",
  subjectId: 1,
  maxDiscountPct: 5,
  subtreeAdminFlag: true,
  legalEntitiesText: "",
  remark: ""
});

async function submitScopeGov() {
  await saveReScopeGovernance({
    subjectType: govForm.value.subjectType,
    subjectId: Number(govForm.value.subjectId),
    projectIds: [],
    legalEntities: govForm.value.legalEntitiesText.split(/[,，]/).map((s) => s.trim()).filter(Boolean),
    maxDiscountPct: govForm.value.maxDiscountPct,
    subtreeAdminFlag: govForm.value.subtreeAdminFlag,
    remark: govForm.value.remark
  });
  ElMessage.success("四维动态治理范围已保存");
  scopeRows.value = await listReScopeGovernance();
}

watch([activeBoard, darkMode], renderActiveCharts);
watch([selectedDeptId, periodMonth], loadAllBoards);

onMounted(() => {
  clockText.value = new Date().toLocaleString("zh-CN", { hour12: false });
  clockTimer = setInterval(() => {
    clockText.value = new Date().toLocaleString("zh-CN", { hour12: false });
  }, 1000);
  void loadAllBoards();
});

onUnmounted(() => {
  if (clockTimer) clearInterval(clockTimer);
  disposeCharts();
});
</script>

<template>
  <main class="re-screen" :class="{ 'is-light': !darkMode }">
    <header class="re-screen-head">
      <div class="re-screen-title">
        <el-button size="small" plain @click="router.push('/apps/real_estate/analytics/rankings')">销售龙虎榜</el-button>
        <el-button size="small" plain @click="router.push('/apps/real_estate/team/roster')">← 返回控制台</el-button>
        <h1>天枢房地产经营战略大屏 · {{ overview?.activeDeptName || "管辖范围" }}</h1>
      </div>
      <div class="re-screen-controls">
        <el-select v-model="selectedDeptId" clearable placeholder="全管辖范围" size="small" style="width: 170px">
          <el-option v-for="n in orgTree?.nodes || []" :key="n.id" :label="n.deptName" :value="n.id" />
        </el-select>
        <el-date-picker v-model="periodMonth" type="month" value-format="YYYY-MM" :clearable="false" size="small" style="width: 120px" />
        <el-button size="small" @click="darkMode = !darkMode">{{ darkMode ? "浅色模式" : "深色大屏" }}</el-button>
        <el-button size="small" type="primary" @click="toggleFullscreen">全屏投屏</el-button>
        <span class="re-clock">{{ clockText }}</span>
      </div>
    </header>

    <nav class="re-board-tabs">
      <el-button :type="activeBoard === 'strategy' ? 'primary' : 'default'" size="small" @click="activeBoard = 'strategy'">1. 经营战略大屏</el-button>
      <el-button :type="activeBoard === 'team' ? 'primary' : 'default'" size="small" @click="activeBoard = 'team'">2. 团队作战与效能</el-button>
      <el-button :type="activeBoard === 'inventory' ? 'primary' : 'default'" size="small" @click="activeBoard = 'inventory'">3. 项目去化与房源诊断</el-button>
      <el-button :type="activeBoard === 'finance' ? 'primary' : 'default'" size="small" @click="activeBoard = 'finance'">4. 资金回款与佣金风控</el-button>
      <el-button v-if="canGovernance" :type="activeBoard === 'security' ? 'primary' : 'default'" size="small" @click="activeBoard = 'security'">5. 合规安全与四维治理</el-button>
    </nav>

    <div v-loading="loading" class="re-screen-body">
      <!-- 1. 经营战略大屏 -->
      <template v-if="activeBoard === 'strategy' && overview">
        <div class="re-stat-grid">
          <div class="re-stat-box"><span>签约 GMV（主单去重）</span><strong>{{ formatExactMoney(overview.kpis.signedGmv) }}</strong></div>
          <div class="re-stat-box"><span>月度目标达成率</span><strong>{{ overview.kpis.achievementPct }}%</strong></div>
          <div class="re-stat-box"><span>当月实收回款</span><strong>{{ formatExactMoney(overview.kpis.cashReceived + overview.kpis.agencyFeeReceived) }}</strong></div>
          <div class="re-stat-box"><span>签约 / 认购套数</span><strong>{{ overview.kpis.signedOrders }} / {{ overview.kpis.subscribedOrders }}</strong></div>
          <div class="re-stat-box"><span>当月带看量</span><strong>{{ overview.kpis.periodVisits }}</strong></div>
          <div class="re-stat-box"><span>逾期预警客户</span><strong style="color: #f87171">{{ overview.kpis.overdueOpportunities }}</strong></div>
        </div>
        <el-row :gutter="14" style="margin-top: 14px">
          <el-col :xs="24" :lg="12"><div class="re-panel"><h3>近 6 个月签约 GMV vs 实收回款趋势</h3><div ref="trendChartEl" class="re-chart" /></div></el-col>
          <el-col :xs="24" :lg="12"><div class="re-panel"><h3>下级组织 / 团队签约业绩 PK 榜</h3><div ref="pkChartEl" class="re-chart" /></div></el-col>
        </el-row>
        <div class="re-panel" style="margin-top: 14px">
          <h3>最新实时签约播报</h3>
          <el-table :data="overview.recentDeals" size="small">
            <el-table-column prop="orderNo" label="成交单号" width="160" />
            <el-table-column prop="projectName" label="项目" min-width="140" />
            <el-table-column prop="unitLabel" label="房号" width="120" />
            <el-table-column prop="deptName" label="归属组织" width="140" />
            <el-table-column label="成交金额" width="140"><template #default="{ row }">{{ formatExactMoney(row.amount) }}</template></el-table-column>
          </el-table>
        </div>
      </template>

      <!-- 2. 团队作战与效能 -->
      <template v-else-if="activeBoard === 'team' && overview">
        <el-row :gutter="14">
          <el-col :xs="24" :lg="10"><div class="re-panel"><h3>6 阶段全链路转化漏斗</h3><div ref="funnelChartEl" class="re-chart" /></div></el-col>
          <el-col :xs="24" :lg="14">
            <div class="re-panel">
              <h3>成员效能与四象限诊断</h3>
              <el-table :data="overview.memberRankings" size="small" max-height="340">
                <el-table-column prop="userName" label="员工" width="100" />
                <el-table-column prop="deptName" label="组织" width="120" />
                <el-table-column prop="periodVisits" label="带看" width="65" />
                <el-table-column prop="signedOrders" label="签约" width="65" />
                <el-table-column label="金额" width="120"><template #default="{ row }">{{ formatExactMoney(row.signedGmv) }}</template></el-table-column>
                <el-table-column prop="quadrantTag" label="诊断" min-width="135" />
              </el-table>
            </div>
          </el-col>
        </el-row>
      </template>

      <!-- 3. 项目去化与房源诊断 -->
      <template v-else-if="activeBoard === 'inventory' && inventory">
        <el-row :gutter="14">
          <el-col :xs="24" :lg="13"><div class="re-panel"><h3>各在售项目去化率 (%)</h3><div ref="sellChartEl" class="re-chart" /></div></el-col>
          <el-col :xs="24" :lg="11"><div class="re-panel"><h3>高阻房源客户拒绝原因分布</h3><div ref="rejectChartEl" class="re-chart" /></div></el-col>
        </el-row>
        <div class="re-panel" style="margin-top: 14px">
          <h3>在售项目货值与库存核验预警</h3>
          <el-table :data="inventory.projects" size="small">
            <el-table-column prop="projectName" label="楼盘" min-width="140" />
            <el-table-column prop="city" label="城市" width="90" />
            <el-table-column prop="totalUnits" label="总套数" width="80" />
            <el-table-column prop="forSaleUnits" label="可售" width="75" />
            <el-table-column prop="signedUnits" label="已签" width="75" />
            <el-table-column label="去化率" width="85"><template #default="{ row }">{{ row.sellThroughPct }}%</template></el-table-column>
            <el-table-column label="总货值" width="135"><template #default="{ row }">{{ formatExactMoney(row.totalValue) }}</template></el-table-column>
            <el-table-column prop="staleUnits" label="超期未核房数" width="110" />
          </el-table>
        </div>
      </template>

      <!-- 4. 资金回款与佣金风控 -->
      <template v-else-if="activeBoard === 'finance' && financeRisk">
        <div class="re-stat-grid">
          <div class="re-stat-box"><span>自销实收房款</span><strong>{{ formatExactMoney(financeRisk.selfSaleCash) }}</strong></div>
          <div class="re-stat-box"><span>开发商托管/监管收款</span><strong>{{ formatExactMoney(financeRisk.developerEscrowCash) }}</strong></div>
          <div class="re-stat-box"><span>代理服务费实收</span><strong>{{ formatExactMoney(financeRisk.agencyFeeCash) }}</strong></div>
          <div class="re-stat-box"><span>累计退佣冲回</span><strong style="color: #fbbf24">{{ formatExactMoney(financeRisk.totalClawback) }}</strong></div>
          <div class="re-stat-box"><span>待抵扣个人欠款</span><strong style="color: #f87171">{{ formatExactMoney(financeRisk.pendingDeficit) }}</strong></div>
        </div>
        <el-row :gutter="14" style="margin-top: 14px">
          <el-col :xs="24" :lg="11"><div class="re-panel"><h3>应收账款账龄分布</h3><div ref="agingChartEl" class="re-chart" /></div></el-col>
          <el-col :xs="24" :lg="13">
            <div class="re-panel">
              <h3>多法人月结关账监控</h3>
              <el-table :data="financeRisk.legalEntityLedgers" size="small" max-height="320">
                <el-table-column prop="legalEntity" label="收款法人主体" min-width="140" />
                <el-table-column prop="periodMonth" label="账期" width="90" />
                <el-table-column label="实收" width="120"><template #default="{ row }">{{ formatExactMoney(row.totalReceipt) }}</template></el-table-column>
                <el-table-column label="计提佣金" width="120"><template #default="{ row }">{{ formatExactMoney(row.totalCommission) }}</template></el-table-column>
                <el-table-column prop="status" label="关账状态" width="100" />
              </el-table>
            </div>
          </el-col>
        </el-row>
      </template>

      <!-- 5. 合规安全与四维动态治理 -->
      <template v-else-if="activeBoard === 'security' && securityGov">
        <div class="re-stat-grid">
          <div class="re-stat-box"><span>近30天明文查号次数</span><strong>{{ securityGov.totalPhoneReveals30d }}</strong></div>
          <div class="re-stat-box"><span>现场录音归档总数</span><strong>{{ securityGov.recordingConsentTotal }}</strong></div>
          <div class="re-stat-box"><span>录音撤回同意次数</span><strong>{{ securityGov.recordingWithdrawnCount }}</strong></div>
          <div class="re-stat-box"><span>待处理离线冲突</span><strong style="color: #fbbf24">{{ securityGov.pendingOfflineConflicts }}</strong></div>
          <div class="re-stat-box"><span>近30天不可篡改审计数</span><strong>{{ securityGov.totalAuditEvents30d }}</strong></div>
        </div>
        <el-row :gutter="14" style="margin-top: 14px">
          <el-col :xs="24" :lg="10">
            <div class="re-panel">
              <h3>明文查号高频账号审计排行</h3>
              <el-table :data="securityGov.topPhoneRevealers" size="small">
                <el-table-column prop="userName" label="账号" min-width="130" />
                <el-table-column prop="revealCount" label="近30天查号次数" width="130" />
              </el-table>
            </div>
          </el-col>
          <el-col :xs="24" :lg="14">
            <div class="re-panel">
              <h3>动态角色/用户四维治理范围配置（项目/法人/折扣上限/子树子管理员）</h3>
              <el-form inline size="small" style="margin-bottom: 10px">
                <el-form-item label="主体">
                  <el-select v-model="govForm.subjectType" style="width: 90px">
                    <el-option label="角色" value="ROLE" />
                    <el-option label="员工" value="USER" />
                  </el-select>
                </el-form-item>
                <el-form-item label="ID"><el-input-number v-model="govForm.subjectId" :min="1" style="width: 90px" /></el-form-item>
                <el-form-item label="折扣上限%"><el-input-number v-model="govForm.maxDiscountPct" :min="0" :max="100" style="width: 90px" /></el-form-item>
                <el-form-item label="授权法人"><el-input v-model="govForm.legalEntitiesText" placeholder="逗号分隔" style="width: 140px" /></el-form-item>
                <el-form-item><el-checkbox v-model="govForm.subtreeAdminFlag">子树子管理员</el-checkbox></el-form-item>
                <el-form-item><el-button type="primary" @click="submitScopeGov">保存配置</el-button></el-form-item>
              </el-form>
              <el-table :data="scopeRows" size="small" max-height="240">
                <el-table-column prop="subjectLabel" label="角色 / 员工" min-width="120" />
                <el-table-column label="授权法人" min-width="120"><template #default="{ row }">{{ (row.legalEntities || []).join("、") || "全部" }}</template></el-table-column>
                <el-table-column label="折扣审批上限" width="110"><template #default="{ row }">{{ row.maxDiscountPct != null ? `${row.maxDiscountPct}%` : "-" }}</template></el-table-column>
                <el-table-column label="子树管理" width="90"><template #default="{ row }">{{ row.subtreeAdminFlag ? "是" : "否" }}</template></el-table-column>
              </el-table>
            </div>
          </el-col>
        </el-row>
      </template>
    </div>
  </main>
</template>

<style scoped>
.re-screen {
  min-height: 100vh;
  background: #0b1120;
  color: #e2e8f0;
  padding: 16px 20px;
}

.re-screen.is-light {
  background: #f1f5f9;
  color: #0f172a;
}

.re-screen-head,
.re-screen-title,
.re-screen-controls,
.re-board-tabs {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}

.re-screen-head {
  justify-content: space-between;
  margin-bottom: 12px;
}

.re-screen-title h1 {
  margin: 0;
  font-size: 20px;
}

.re-board-tabs {
  margin-bottom: 14px;
}

.re-clock {
  font-size: 13px;
  opacity: 0.85;
}

.re-stat-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 12px;
}

.re-stat-box,
.re-panel {
  background: rgba(30, 41, 59, 0.85);
  border: 1px solid rgba(148, 163, 184, 0.2);
  border-radius: 10px;
  padding: 14px;
}

.re-screen.is-light .re-stat-box,
.re-screen.is-light .re-panel {
  background: #fff;
  border-color: #e2e8f0;
}

.re-stat-box span {
  display: block;
  font-size: 12px;
  opacity: 0.8;
  margin-bottom: 6px;
}

.re-stat-box strong {
  font-size: 22px;
}

.re-panel h3 {
  margin: 0 0 10px;
  font-size: 15px;
}

.re-chart {
  width: 100%;
  height: 300px;
}
</style>
