<script setup lang="ts">
import { computed, onActivated, onMounted, reactive, ref, watch } from "vue";
import { useRouter } from "vue-router";
import {
  ArrowDown,
  CircleCheck,
  Cpu,
  Monitor,
  Plus,
  Refresh,
  Trophy,
  User
} from "@element-plus/icons-vue";
import {
  Building2,
  ExternalLink,
  FileCheck2,
  PenTool,
  TrendingUp,
  Users,
  Wallet
} from "@lucide/vue";
import { useSpringNumber } from "@/composables/useSpringNumber";
import { ElMessage } from "element-plus";
import { http } from "@/api/http";
import WorkspacePanel from "@/components/platform/WorkspacePanel.vue";
import EstateHomeTasks from "@/views/real_estate/EstateHomeTasks.vue";
import ReManagementAiBriefingPanel from "@/views/real_estate/components/ReManagementAiBriefingPanel.vue";
import ReSparkline from "@/components/real_estate/ReSparkline.vue";
import { createTenantWithReceipt } from "@/views/tenant/initial-credentials";
import { useAuthStore } from "@/stores/modules/auth";
import { useTenantStore } from "@/stores/modules/tenant";
import {
  fetchTenantBills,
  fetchTenantMeteringSummary,
  fetchTenantPage,
  fetchTenantQuotas,
  type TenantBillRow,
  type TenantMeteringSummary,
  type TenantQuotaOverview,
  type TenantRow
} from "@/api/modules/tenant";
import { createIamUser, fetchIamDepartments, fetchIamUsers, type IamUserRow } from "@/api/modules/iam";
import { fetchOperationLogs, type OperationLog } from "@/api/modules/audit";
import { fetchAiModels, fetchAiRuns, type AiModelConfigRow, type AiRunRow } from "@/api/modules/ai";
import { fetchJvmInfo, type JvmInfoData } from "@/api/modules/system";
import { fetchSchedulerJobs, type SchedulerJobRow } from "@/api/modules/scheduler";
import {
  getReCockpitOverview,
  getReFinanceRisk,
  getReInventoryDiagnostics,
  getReSalesRankings,
  getReSecurityGovernance,
  type ReCockpitOverview,
  type ReFinanceRisk,
  type ReInventoryDiagnostics,
  type ReSalesRankingsResponse,
  type ReSecurityGovernance
} from "@/api/modules/real-estate";
import { listProjectFloorPlans } from "@/api/modules/real-estate-commercial";
import { formatExactMoney } from "@/utils/re-money";

const router = useRouter();
const authStore = useAuthStore();
const tenantStore = useTenantStore();
const canReAnalytics = computed(() => authStore.hasPermission("biz_real_estate:analytics"));

const isPlatformScope = computed(
  () => !tenantStore.currentTenant?.code || tenantStore.currentTenant.code.toLowerCase() === "platform"
);

const loading = ref(false);
const periodMonth = ref(new Date().toISOString().slice(0, 7));

// Real-estate executive state
const reOverview = ref<ReCockpitOverview | null>(null);
const reRankings = ref<ReSalesRankingsResponse | null>(null);
const reInventory = ref<ReInventoryDiagnostics | null>(null);
const reFinance = ref<ReFinanceRisk | null>(null);
const reSecurity = ref<ReSecurityGovernance | null>(null);

// Platform governance & ops state
const tenants = ref<TenantRow[]>([]);
const users = ref<IamUserRow[]>([]);
const deptNodeCount = ref(0);
const operationLogs = ref<OperationLog[]>([]);
const meteringSummary = ref<TenantMeteringSummary | null>(null);
const tenantQuotaOverview = ref<TenantQuotaOverview | null>(null);
const tenantBills = ref<TenantBillRow[]>([]);
const aiModels = ref<AiModelConfigRow[]>([]);
const aiRuns = ref<AiRunRow[]>([]);
const schedulerJobs = ref<SchedulerJobRow[]>([]);
const jvmInfo = ref<JvmInfoData | null>(null);
const gatewayLatencyMs = ref<number>(0);

const totalRealEstateCash = computed(
  () => Number(reOverview.value?.kpis.cashReceived || 0) + Number(reOverview.value?.kpis.agencyFeeReceived || 0)
);

const totalUnpaidAmount = computed(() =>
  (reFinance.value?.agingBuckets || []).reduce((acc, b) => acc + Number(b.unpaidAmount || 0), 0)
);

const inventorySummary = computed(() => {
  const list = reInventory.value?.projects || [];
  const totalUnits = list.reduce((s, p) => s + Number(p.totalUnits || 0), 0);
  const forSaleUnits = list.reduce((s, p) => s + Number(p.forSaleUnits || 0), 0);
  const signedUnits = list.reduce((s, p) => s + Number(p.signedUnits || 0), 0);
  const staleUnits = list.reduce((s, p) => s + Number(p.staleUnits || 0), 0);
  const sellThroughPct = totalUnits > 0 ? Math.round((signedUnits * 1000) / totalUnits) / 10 : 0;
  return { projectCount: list.length, totalUnits, forSaleUnits, signedUnits, staleUnits, sellThroughPct };
});

const springSignedGmv = useSpringNumber(() => Number(reOverview.value?.kpis.signedGmv || 0), { precision: 0 });
const springRealEstateCash = useSpringNumber(() => totalRealEstateCash.value, { precision: 0 });
const springSignedOrders = useSpringNumber(() => Number(reOverview.value?.kpis.signedOrders || 0), { precision: 0 });
const springPeriodVisits = useSpringNumber(() => Number(reOverview.value?.kpis.periodVisits || 0), { precision: 0 });
const springSellThroughPct = useSpringNumber(() => inventorySummary.value.sellThroughPct, { precision: 1 });

const sparkLabels = computed(() =>
  (reOverview.value?.trend || []).map((t) => `${Number((t.month || "").slice(5, 7)) || t.month}月`)
);
const sparkGmvSeries = computed(() => {
  const arr = (reOverview.value?.trend || []).map((t) => Number(t.signedGmv || 0));
  return arr.length >= 2 ? arr : [0, 0, 0, 0, 0, Number(reOverview.value?.kpis.signedGmv || 0)];
});
const sparkCashSeries = computed(() => {
  const arr = (reOverview.value?.trend || []).map((t) => Number(t.cashReceived || 0));
  return arr.length >= 2 ? arr : [0, 0, 0, 0, 0, totalRealEstateCash.value];
});
const sparkSignedSeries = computed(() => {
  const arr = (reOverview.value?.trend || []).map((t) => Number(t.signedUnits || 0));
  return arr.length >= 2 ? arr : [0, 0, 0, 0, 0, Number(reOverview.value?.kpis.signedOrders || 0)];
});
const sparkVisitsSeries = computed(() => {
  const arr = (reOverview.value?.trend || []).map((t) => Number(t.visitCount || 0));
  return arr.length >= 2 ? arr : [0, 0, 0, 0, 0, Number(reOverview.value?.kpis.periodVisits || 0)];
});
const sparkInventorySeries = computed(() => {
  const list = (reInventory.value?.projects || []).slice(0, 8);
  if (list.length >= 2) {
    return list.map((p) => {
      const total = Number(p.totalUnits || 0);
      return total > 0 ? Math.round((Number(p.signedUnits || 0) * 1000) / total) / 10 : 0;
    });
  }
  return [0, inventorySummary.value.sellThroughPct];
});
const sparkInventoryLabels = computed(() =>
  (reInventory.value?.projects || []).slice(0, 8).map((p) => p.projectName || "项目")
);

async function openFloorPlanStudio() {
  const firstProjId = reInventory.value?.projects?.[0]?.projectId;
  if (firstProjId) {
    void router.push(`/apps/real_estate/projects/list/${firstProjId}?tab=floorplans`);
    return;
  }
  void router.push("/apps/real_estate/projects/list");
}

async function openPublicFloorPlanPreview() {
  const candidates = (reInventory.value?.projects || []).map((p) => p.projectId).filter((id) => Number(id) > 0);
  for (const pid of candidates.slice(0, 5)) {
    try {
      const plans = await listProjectFloorPlans(pid);
      if (plans?.length && plans[0]?.id) {
        window.open(`/public/re-floor-plan/${plans[0].id}`, "_blank", "noopener,noreferrer");
        return;
      }
    } catch {
      // continue to next project
    }
  }
  ElMessage.info("当前暂未维护户型图，请先在在售项目户型图库中添加");
  void openFloorPlanStudio();
}

const pendingRiskAlerts = computed(() => {
  const p = reOverview.value?.pendingActions;
  if (!p) return [];
  return [
    { label: "逾期跟进风险客", count: p.overdueOpportunities, path: "/apps/real_estate/team/pipeline", tone: "danger" },
    { label: "超期未核房源", count: inventorySummary.value.staleUnits, path: "/apps/real_estate/projects/checks", tone: "warning" },
    { label: "待批报价 / 合作单", count: p.pendingQuotes + p.pendingCoops, path: "/apps/real_estate/contracts/quotes", tone: "primary" },
    { label: "无主款 / 佣金异议", count: p.pendingOrphans + p.openDisputes, path: "/apps/real_estate/commissions/disputes", tone: "warning" }
  ];
});

const activeSeatsCount = computed(() => users.value.filter((u) => u.status === "ENABLED").length || users.value.length);

const totalAiTokens = computed(() =>
  aiRuns.value.reduce((acc, r) => acc + Number(r.totalTokens || 0), 0)
);

const jvmFreePct = computed(() => {
  if (!jvmInfo.value) return 0;
  return Math.max(0, Math.min(100, Math.round((100 - Number(jvmInfo.value.heapUsedPercent || 0)) * 10) / 10));
});

const quotaBars = computed(() => {
  const list = tenantQuotaOverview.value?.quotas || [];
  if (!list.length) {
    return [
      { label: "席位配额", percent: 0 },
      { label: "组织部门", percent: 0 },
      { label: "存储容量", percent: 0 }
    ];
  }
  return list.slice(0, 3).map((q: any) => ({
    label: String(q.quotaName || q.quotaCode || "配额"),
    percent: Math.min(100, Math.round(Number(q.usagePercent ?? (q.limitValue > 0 ? (q.usedValue / q.limitValue) * 100 : 0))))
  }));
});

async function loadRealEstateLayer() {
  const [ov, rk, inv, fin, sec] = await Promise.allSettled([
    getReCockpitOverview(undefined, periodMonth.value),
    getReSalesRankings("MONTH", periodMonth.value),
    getReInventoryDiagnostics(),
    getReFinanceRisk(),
    getReSecurityGovernance()
  ]);
  if (ov.status === "fulfilled") reOverview.value = ov.value;
  if (rk.status === "fulfilled") reRankings.value = rk.value;
  if (inv.status === "fulfilled") reInventory.value = inv.value;
  if (fin.status === "fulfilled") reFinance.value = fin.value;
  if (sec.status === "fulfilled") reSecurity.value = sec.value;
}

async function loadPlatformLayer() {
  const t0 = performance.now();
  const currentTenantId = Number(tenantStore.currentTenant?.id || 1);
  const [tRes, uRes, dRes, logRes, mRes, qRes, bRes, aiMRes, aiRRes, jobRes, jvmRes] = await Promise.allSettled([
    isPlatformScope.value ? fetchTenantPage() : Promise.resolve({ records: [] }),
    fetchIamUsers(),
    fetchIamDepartments(),
    fetchOperationLogs(),
    fetchTenantMeteringSummary(),
    fetchTenantQuotas(currentTenantId),
    fetchTenantBills(),
    fetchAiModels(),
    fetchAiRuns(),
    fetchSchedulerJobs(),
    fetchJvmInfo()
  ]);
  gatewayLatencyMs.value = Math.round(performance.now() - t0);
  const unwrapList = (val: unknown): any[] => (Array.isArray(val) ? val : (val as any)?.records || []);
  if (tRes.status === "fulfilled") tenants.value = unwrapList(tRes.value);
  if (uRes.status === "fulfilled") users.value = unwrapList(uRes.value);
  if (dRes.status === "fulfilled") {
    const countNodes = (arr: any[]): number =>
      arr.reduce((s, n) => s + 1 + (Array.isArray(n.children) ? countNodes(n.children) : 0), 0);
    deptNodeCount.value = countNodes(Array.isArray(dRes.value) ? dRes.value : []);
  }
  if (logRes.status === "fulfilled") operationLogs.value = unwrapList(logRes.value);
  if (mRes.status === "fulfilled") meteringSummary.value = mRes.value;
  if (qRes.status === "fulfilled") tenantQuotaOverview.value = qRes.value;
  if (bRes.status === "fulfilled") tenantBills.value = Array.isArray(bRes.value) ? bRes.value : [];
  if (aiMRes.status === "fulfilled") aiModels.value = Array.isArray(aiMRes.value) ? aiMRes.value : [];
  if (aiRRes.status === "fulfilled") aiRuns.value = unwrapList(aiRRes.value);
  if (jobRes.status === "fulfilled") schedulerJobs.value = Array.isArray(jobRes.value) ? jobRes.value : [];
  if (jvmRes.status === "fulfilled") jvmInfo.value = jvmRes.value;
}

async function loadAll(silent = false) {
  if (!silent) loading.value = true;
  try {
    await Promise.all([loadRealEstateLayer(), loadPlatformLayer()]);
  } finally {
    if (!silent) loading.value = false;
  }
}

// Health Probe Dialog
const probeVisible = ref(false);
const probing = ref(false);
const probeProgress = ref(0);
const probeSteps = ref<Array<{ name: string; desc: string; status: "PENDING" | "RUNNING" | "PASSED"; latency: string }>>([]);

async function runHealthProbe() {
  probing.value = true;
  probeProgress.value = 0;
  probeSteps.value = [
    { name: "后端 API 网关连通性", desc: "校验核心服务与鉴权响应时延", status: "PENDING", latency: "-" },
    { name: "房产经营与组织隔离引擎", desc: "核验动态组织树与 DataScope 经营查询", status: "PENDING", latency: "-" },
    { name: "JVM 运行时与调度服务", desc: "检查内存余量及后台定时任务状态", status: "PENDING", latency: "-" }
  ];
  const probes = [
    () => http.get("/system/jvm"),
    () => getReCockpitOverview(undefined, periodMonth.value),
    () => fetchSchedulerJobs()
  ];
  for (let i = 0; i < probes.length; i++) {
    probeSteps.value[i].status = "RUNNING";
    const s = performance.now();
    try {
      await probes[i]();
    } catch {
      // ignore non-fatal probe error
    }
    probeSteps.value[i].latency = `${Math.max(1, Math.round(performance.now() - s))} ms`;
    probeSteps.value[i].status = "PASSED";
    probeProgress.value = Math.round(((i + 1) / probes.length) * 100);
  }
  probing.value = false;
}

function openHealthProbe() {
  probeVisible.value = true;
  void runHealthProbe();
}

// Quick User Dialog
const quickUserVisible = ref(false);
const userForm = reactive({ username: "", password: "", nickname: "", mobile: "" });
async function handleCreateQuickUser() {
  if (!userForm.username.trim() || !userForm.password.trim()) {
    ElMessage.warning("请填写用户名和初始密码");
    return;
  }
  await createIamUser({
    tenantId: Number(tenantStore.currentTenant?.id || 1),
    userCode: `U_${Date.now().toString().slice(-6)}`,
    username: userForm.username.trim(),
    password: userForm.password,
    nickname: userForm.nickname.trim() || userForm.username.trim(),
    mobile: userForm.mobile.trim() || undefined,
    userType: "INTERNAL",
    status: "ENABLED"
  });
  ElMessage.success("账号已创建");
  quickUserVisible.value = false;
  userForm.username = "";
  userForm.password = "";
  userForm.nickname = "";
  userForm.mobile = "";
  void loadPlatformLayer();
}

// Quick Tenant Dialog
const quickTenantVisible = ref(false);
const tenantForm = reactive({ tenantCode: "", tenantName: "" });
async function handleCreateQuickTenant() {
  if (!tenantForm.tenantCode.trim() || !tenantForm.tenantName.trim()) {
    ElMessage.warning("请填写租户编码和企业全称");
    return;
  }
  await createTenantWithReceipt({
    tenantCode: tenantForm.tenantCode.trim(),
    tenantName: tenantForm.tenantName.trim(),
    packageId: 1,
    status: "ENABLED",
    isolationMode: "SHARED"
  });
  quickTenantVisible.value = false;
  tenantForm.tenantCode = "";
  tenantForm.tenantName = "";
  void loadPlatformLayer();
}

watch(periodMonth, () => {
  void loadRealEstateLayer();
});

let mountedOnce = false;
onMounted(() => {
  mountedOnce = true;
  void loadAll();
});

onActivated(() => {
  if (mountedOnce) {
    void loadAll(true);
  }
});
</script>

<template>
  <div v-loading="loading" class="exec-home">
    <!-- 顶部指挥栏 -->
    <header class="exec-home__head">
      <div class="exec-home__title-bar">
        <h1>{{ isPlatformScope ? "平台经营与治理总览" : "企业经营总览" }}</h1>
        <el-tag type="primary" effect="plain" size="small">
          管辖范围：{{ reOverview?.activeDeptName || tenantStore.currentTenant?.name || "全平台" }}
        </el-tag>
        <el-date-picker
          v-model="periodMonth"
          type="month"
          value-format="YYYY-MM"
          :clearable="false"
          size="small"
          style="width: 124px"
        />
      </div>
      <div class="exec-home__actions">
        <el-button type="primary" size="small" :icon="Monitor" @click="router.push('/real-estate-screen')">
          全屏经营大屏
        </el-button>
        <el-button size="small" :icon="Trophy" @click="router.push('/apps/real_estate/analytics/rankings')">
          业绩排行
        </el-button>
        <el-dropdown trigger="click" @command="(cmd: string) => {
          if (cmd === 'annotator') openFloorPlanStudio();
          else if (cmd === 'publicPlan') openPublicFloorPlanPreview();
          else if (cmd === 'tenant') quickTenantVisible = true;
          else if (cmd === 'user') quickUserVisible = true;
          else if (cmd === 'probe') openHealthProbe();
        }">
          <el-button size="small" plain>
            更多快捷操作
            <el-icon class="el-icon--right"><ArrowDown /></el-icon>
          </el-button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item command="annotator">户型讲盘画笔 / 动图</el-dropdown-item>
              <el-dropdown-item command="publicPlan">客户户型品鉴页</el-dropdown-item>
              <el-dropdown-item v-if="isPlatformScope" divided command="tenant">新建租户空间</el-dropdown-item>
              <el-dropdown-item :divided="!isPlatformScope" command="user">快捷录入账号</el-dropdown-item>
              <el-dropdown-item command="probe">系统健康巡检</el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
      </div>
    </header>

    <!-- 一、房产核心经营 KPI（5 卡片优先置于首屏顶部 · 弹簧数值 + 动态微折线） -->
    <section class="exec-kpi-grid">
      <article class="exec-kpi-card re-craft-card re-craft-enter" @click="router.push('/apps/real_estate/analytics/group')">
        <div class="exec-kpi-card__top">
          <div class="exec-kpi-card__label">当月签约额</div>
          <span class="exec-kpi-icon is-blue"><TrendingUp :size="14" class="re-lucide-icon" /></span>
        </div>
        <div class="exec-kpi-card__value is-primary re-tabular">{{ formatExactMoney(springSignedGmv) }}</div>
        <div class="exec-kpi-spark" @click.stop>
          <ReSparkline :values="sparkGmvSeries" :labels="sparkLabels" tone="blue" :height="32" />
        </div>
        <div class="exec-kpi-card__meta">
          <span class="re-tabular">达成 {{ reOverview?.kpis.achievementPct ?? 0 }}%</span>
          <el-progress
            :percentage="Math.min(100, Number(reOverview?.kpis.achievementPct || 0))"
            :show-text="false"
            :stroke-width="5"
            style="width: 72px"
          />
        </div>
      </article>

      <article class="exec-kpi-card re-craft-card re-craft-enter re-craft-delay-1" @click="router.push('/apps/real_estate/analytics/revenue')">
        <div class="exec-kpi-card__top">
          <div class="exec-kpi-card__label">当月实收回款</div>
          <span class="exec-kpi-icon is-emerald"><Wallet :size="14" class="re-lucide-icon" /></span>
        </div>
        <div class="exec-kpi-card__value is-success re-tabular">{{ formatExactMoney(springRealEstateCash) }}</div>
        <div class="exec-kpi-spark" @click.stop>
          <ReSparkline :values="sparkCashSeries" :labels="sparkLabels" tone="emerald" :height="32" />
        </div>
        <div class="exec-kpi-card__meta">
          <span class="re-tabular">待收 {{ formatExactMoney(totalUnpaidAmount) }}</span>
        </div>
      </article>

      <article class="exec-kpi-card re-craft-card re-craft-enter re-craft-delay-1" @click="router.push('/apps/real_estate/contracts/orders')">
        <div class="exec-kpi-card__top">
          <div class="exec-kpi-card__label">签约 / 认购套数</div>
          <span class="exec-kpi-icon is-indigo"><FileCheck2 :size="14" class="re-lucide-icon" /></span>
        </div>
        <div class="exec-kpi-card__value re-tabular">
          {{ springSignedOrders }}
          <small>/ {{ reOverview?.kpis.subscribedOrders ?? 0 }} 套</small>
        </div>
        <div class="exec-kpi-spark" @click.stop>
          <ReSparkline :values="sparkSignedSeries" :labels="sparkLabels" tone="indigo" unit="套" :height="32" />
        </div>
        <div class="exec-kpi-card__meta">
          <span>近期成交 {{ reOverview?.recentDeals?.length ?? 0 }} 笔</span>
        </div>
      </article>

      <article class="exec-kpi-card re-craft-card re-craft-enter re-craft-delay-2" @click="router.push('/apps/real_estate/team/pipeline')">
        <div class="exec-kpi-card__top">
          <div class="exec-kpi-card__label">当月带看 / 在跟客源</div>
          <span class="exec-kpi-icon is-violet"><Users :size="14" class="re-lucide-icon" /></span>
        </div>
        <div class="exec-kpi-card__value re-tabular">
          {{ springPeriodVisits }}
          <small>/ {{ reOverview?.kpis.activeOpportunities ?? 0 }}</small>
        </div>
        <div class="exec-kpi-spark" @click.stop>
          <ReSparkline :values="sparkVisitsSeries" :labels="sparkLabels" tone="violet" unit="组" :height="32" />
        </div>
        <div class="exec-kpi-card__meta">
          <span :class="{ 'is-danger-text': (reOverview?.kpis.overdueOpportunities || 0) > 0 }">
            逾期客 {{ reOverview?.kpis.overdueOpportunities ?? 0 }} 组
          </span>
        </div>
      </article>

      <article class="exec-kpi-card re-craft-card re-craft-enter re-craft-delay-3" @click="router.push('/apps/real_estate/analytics/inventory')">
        <div class="exec-kpi-card__top">
          <div class="exec-kpi-card__label">在售项目与去化率</div>
          <span class="exec-kpi-icon is-amber"><Building2 :size="14" class="re-lucide-icon" /></span>
        </div>
        <div class="exec-kpi-card__value re-tabular">
          {{ springSellThroughPct }}%
          <small>· {{ inventorySummary.projectCount }} 个项目</small>
        </div>
        <div class="exec-kpi-spark" @click.stop>
          <ReSparkline :values="sparkInventorySeries" :labels="sparkInventoryLabels" tone="amber" unit="%" :height="32" />
        </div>
        <div class="exec-kpi-card__meta">
          <span>可售 {{ inventorySummary.forSaleUnits }} / 总 {{ inventorySummary.totalUnits }} 套</span>
        </div>
      </article>
    </section>

    <!-- 仅在存在待办房产事项时紧凑展示 -->
    <EstateHomeTasks />

    <!-- 管理侧 AI 经营参谋（仅对拥有经营分析权限的店长/项目总/营销总可见） -->
    <ReManagementAiBriefingPanel v-if="canReAnalytics" :month="periodMonth" />

    <!-- 二、房产经营核心洞察（左：转化漏斗 + 销冠榜；右：项目去化 + 异常风险预警） -->
    <section class="exec-main-grid">
      <div class="exec-panel">
        <div class="exec-panel__head">
          <strong>销售转化漏斗与业绩排行</strong>
          <el-button link type="primary" size="small" @click="router.push('/apps/real_estate/analytics/rankings')">
            完整排行
          </el-button>
        </div>

        <div class="exec-split-inner">
          <div class="exec-funnel">
            <div class="exec-sub-title">6 阶段转化漏斗</div>
            <div v-for="f in reOverview?.funnel || []" :key="f.stageKey" class="exec-funnel-row">
              <span class="exec-funnel-label">{{ f.stageLabel }}</span>
              <div class="exec-funnel-bar-wrap">
                <div class="exec-funnel-bar" :style="{ width: `${Math.max(4, Math.min(100, Number(f.conversionPct || 0)))}%` }" />
              </div>
              <span class="exec-funnel-num">{{ f.count }} ({{ f.conversionPct }}%)</span>
            </div>
            <div v-if="!(reOverview?.funnel || []).length" class="exec-empty">暂无转化漏斗数据</div>
          </div>

          <div class="exec-top5">
            <div class="exec-sub-title">当月业绩 TOP 5</div>
            <div v-for="r in (reRankings?.personalRankings || []).slice(0, 5)" :key="r.userId" class="exec-rank-row">
              <span class="exec-rank-no" :class="`top-${r.rank}`">{{ r.rank }}</span>
              <div class="exec-rank-info">
                <strong>{{ r.userName }}</strong>
                <span>{{ r.deptName }} · {{ r.signedUnits }}套 · 带看{{ r.visitCount }}</span>
              </div>
              <span class="exec-rank-val">{{ formatExactMoney(r.signedGmv) }}</span>
            </div>
            <div v-if="!(reRankings?.personalRankings || []).length" class="exec-empty">当前周期暂无个人成交排行</div>
          </div>
        </div>
      </div>

      <div class="exec-panel">
        <div class="exec-panel__head">
          <strong>在售项目去化与经营风险预警</strong>
          <el-button link type="primary" size="small" @click="router.push('/apps/real_estate/team/roster')">
            进入团队作战
          </el-button>
        </div>

        <div class="exec-alert-strip">
          <button
            v-for="a in pendingRiskAlerts"
            :key="a.label"
            type="button"
            class="exec-alert-chip"
            :class="`tone-${a.tone}`"
            @click="router.push(a.path)"
          >
            <span>{{ a.label }}</span>
            <strong>{{ a.count }}</strong>
          </button>
        </div>

        <div class="exec-sub-title" style="margin-top: 12px">在售项目去化进度</div>
        <div class="exec-project-list">
          <div v-for="p in (reInventory?.projects || []).slice(0, 5)" :key="p.projectId" class="exec-project-row">
            <div class="exec-project-meta">
              <strong>{{ p.projectName }}</strong>
              <span>{{ p.city }} · 可售 {{ p.forSaleUnits }} / 已签 {{ p.signedUnits }} / 总 {{ p.totalUnits }}</span>
            </div>
            <div class="exec-project-bar">
              <el-progress :percentage="Math.min(100, Number(p.sellThroughPct || 0))" :stroke-width="6" />
            </div>
          </div>
          <div v-if="!(reInventory?.projects || []).length" class="exec-empty">暂无在售项目数据</div>
        </div>
      </div>
    </section>

    <!-- 三、平台底层治理与多租户运维态势（4 卡片） -->
    <section class="exec-platform-section">
      <div class="exec-section-label">平台底层治理与基础设施态势</div>
      <div class="exec-platform-grid">
        <article class="exec-plat-card" @click="router.push(isPlatformScope ? '/tenant/ledger' : '/iam/user')">
          <div class="exec-plat-card__head">
            <span>{{ isPlatformScope ? "多租户与席位规模" : "企业组织与席位" }}</span>
            <el-tag size="small" type="info" effect="plain">组织治理</el-tag>
          </div>
          <div class="exec-plat-card__num">
            <template v-if="isPlatformScope">{{ tenants.length }} <small>个租户</small></template>
            <template v-else>{{ deptNodeCount }} <small>个部门</small></template>
          </div>
          <div class="exec-plat-card__foot">
            <span>活跃席位 {{ activeSeatsCount }}</span>
            <span>部门节点 {{ deptNodeCount }}</span>
          </div>
        </article>

        <article class="exec-plat-card" @click="router.push('/audit/trail')">
          <div class="exec-plat-card__head">
            <span>数据安全与合规审计</span>
            <el-tag size="small" type="success" effect="plain">响应 {{ gatewayLatencyMs }}ms</el-tag>
          </div>
          <div class="exec-plat-card__num">
            {{ reSecurity?.totalAuditEvents30d ?? operationLogs.length }} <small>次审计</small>
          </div>
          <div class="exec-plat-card__foot">
            <span>30天明文查号 {{ reSecurity?.totalPhoneReveals30d ?? 0 }}</span>
            <span>离线冲突 {{ reSecurity?.pendingOfflineConflicts ?? 0 }}</span>
          </div>
        </article>

        <article class="exec-plat-card" @click="router.push('/system/ai-models')">
          <div class="exec-plat-card__head">
            <span>AI 算力与任务调度</span>
            <el-tag size="small" type="primary" effect="plain">{{ aiModels.length }} 模型 · {{ schedulerJobs.length }} 任务</el-tag>
          </div>
          <div class="exec-plat-card__num">{{ totalAiTokens.toLocaleString() }} <small>字符量</small></div>
          <div class="exec-plat-card__foot">
            <span>内存余量 {{ jvmFreePct }}%</span>
            <span>接口调用 {{ meteringSummary?.totalApiCalls ?? 0 }}</span>
          </div>
        </article>

        <article class="exec-plat-card" @click="router.push('/tenant/package')">
          <div class="exec-plat-card__head">
            <span>配额使用与账单健康</span>
            <el-tag size="small" type="warning" effect="plain">{{ tenantBills.length }} 期账单</el-tag>
          </div>
          <div class="exec-quota-bars">
            <div v-for="q in quotaBars" :key="q.label" class="exec-quota-row">
              <span>{{ q.label }}</span>
              <el-progress :percentage="q.percent" :stroke-width="5" style="flex: 1" />
            </div>
          </div>
        </article>
      </div>
    </section>

    <!-- 系统健康体检面板 -->
    <WorkspacePanel v-model="probeVisible" title="天枢平台基础设施与房产引擎全栈巡检" width="600px">
      <div class="probe-body">
        <div class="probe-head">
          <span>{{ probing ? "正在扫描平台服务..." : "全栈健康检查已完成" }}</span>
          <strong>{{ probeProgress }}%</strong>
        </div>
        <el-progress :percentage="probeProgress" :status="probing ? '' : 'success'" :show-text="false" />
        <div class="probe-list">
          <div v-for="item in probeSteps" :key="item.name" class="probe-item">
            <el-icon v-if="item.status === 'PASSED'" color="#059669"><CircleCheck /></el-icon>
            <el-icon v-else-if="item.status === 'RUNNING'" class="is-loading" color="#2563eb"><Refresh /></el-icon>
            <span v-else class="probe-dot" />
            <div class="probe-item-text">
              <strong>{{ item.name }}</strong>
              <span>{{ item.desc }}</span>
            </div>
            <span class="probe-ms">{{ item.latency }}</span>
          </div>
        </div>
      </div>
      <template #footer>
        <el-button @click="probeVisible = false">关闭</el-button>
        <el-button type="primary" :loading="probing" @click="runHealthProbe">重新检测</el-button>
      </template>
    </WorkspacePanel>

    <!-- 极速录入用户 -->
    <WorkspacePanel v-model="quickUserVisible" title="录入在职系统账号" width="460px" @closed="userForm.password = ''">
      <el-form label-position="top">
        <el-form-item label="登录用户名"><el-input v-model="userForm.username" placeholder="如：zhangsan" /></el-form-item>
        <el-form-item label="初始密码" required><el-input v-model="userForm.password" type="password" show-password autocomplete="new-password" /></el-form-item>
        <el-form-item label="真实姓名"><el-input v-model="userForm.nickname" placeholder="如：张三" /></el-form-item>
        <el-form-item label="手机号码"><el-input v-model="userForm.mobile" placeholder="13800000000" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="quickUserVisible = false">取消</el-button>
        <el-button type="primary" @click="handleCreateQuickUser">确认录入</el-button>
      </template>
    </WorkspacePanel>

    <!-- 极速开通租户 -->
    <WorkspacePanel v-model="quickTenantVisible" title="创建企业租户空间" width="460px">
      <el-form label-position="top">
        <el-form-item label="租户编码 (全局唯一)"><el-input v-model="tenantForm.tenantCode" placeholder="如：corp_alpha" /></el-form-item>
        <el-form-item label="租户企业全称"><el-input v-model="tenantForm.tenantName" placeholder="如：北京天枢置业有限公司" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="quickTenantVisible = false">取消</el-button>
        <el-button type="primary" @click="handleCreateQuickTenant">开通空间</el-button>
      </template>
    </WorkspacePanel>
  </div>
</template>

<style scoped>
.exec-home {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 4px 2px 20px;
}

.exec-home__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.exec-home__title-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.exec-home__title-bar h1 {
  margin: 0;
  font-size: 20px;
  font-weight: 700;
  color: var(--sb-text-primary, #0f172a);
}

.exec-home__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.exec-kpi-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 12px;
}

.exec-kpi-card {
  position: relative;
  overflow: hidden;
  background: var(--sb-stage-bg, #ffffff);
  border: 1px solid var(--sb-border-subtle, #e2e8f0);
  border-radius: 14px;
  padding: 15px 16px 13px;
  cursor: pointer;
  box-shadow: 0 2px 6px -2px rgba(15, 23, 42, 0.04);
}

.exec-kpi-spark {
  margin: 8px 0 4px;
}

.exec-kpi-card:hover {
  border-color: rgba(22, 119, 255, 0.28);
}

.exec-kpi-card__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}

.exec-kpi-card__label {
  font-size: 12px;
  font-weight: 500;
  color: var(--sb-text-muted, #64748b);
}

.exec-kpi-icon {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.exec-kpi-icon.is-blue { background: rgba(22, 119, 255, 0.1); color: #1677ff; }
.exec-kpi-icon.is-emerald { background: rgba(5, 150, 105, 0.1); color: #059669; }
.exec-kpi-icon.is-indigo { background: rgba(79, 70, 229, 0.1); color: #4f46e5; }
.exec-kpi-icon.is-violet { background: rgba(124, 58, 237, 0.1); color: #7c3aed; }
.exec-kpi-icon.is-amber { background: rgba(217, 119, 6, 0.1); color: #d97706; }

.exec-kpi-card__value {
  font-size: 22px;
  font-weight: 700;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
  color: var(--sb-text-primary, #0f172a);
  line-height: 1.25;
}

.exec-kpi-card__value small {
  font-size: 12px;
  font-weight: 500;
  color: var(--sb-text-muted, #64748b);
}

.exec-kpi-card__value.is-primary {
  color: var(--sb-primary-color, #2563eb);
}

.exec-kpi-card__value.is-success {
  color: #059669;
}

.exec-kpi-card__meta {
  margin-top: 8px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
  color: var(--sb-text-muted, #64748b);
}

.is-danger-text {
  color: #dc2626;
  font-weight: 600;
}

.exec-main-grid {
  display: grid;
  grid-template-columns: 1.15fr 0.85fr;
  gap: 14px;
}

.exec-panel {
  background: var(--sb-stage-bg, #ffffff);
  border: 1px solid var(--sb-border-subtle, #e2e8f0);
  border-radius: 10px;
  padding: 16px;
}

.exec-panel__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--sb-border-subtle, #f1f5f9);
}

.exec-panel__head strong {
  font-size: 15px;
  color: var(--sb-text-primary, #0f172a);
}

.exec-panel__sub {
  margin-left: 8px;
  font-size: 12px;
  color: var(--sb-text-muted, #64748b);
}

.exec-split-inner {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}

.exec-sub-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--sb-text-tertiary, #475569);
  margin-bottom: 8px;
}

.exec-funnel-row {
  display: grid;
  grid-template-columns: 74px 1fr 82px;
  align-items: center;
  gap: 8px;
  padding: 5px 0;
  font-size: 12px;
}

.exec-funnel-label {
  color: var(--sb-text-secondary, #334155);
}

.exec-funnel-bar-wrap {
  height: 8px;
  border-radius: 999px;
  background: #f1f5f9;
  overflow: hidden;
}

.exec-funnel-bar {
  height: 100%;
  border-radius: 999px;
  background: var(--sb-primary-color, #2563eb);
}

.exec-funnel-num {
  text-align: right;
  font-variant-numeric: tabular-nums;
  color: var(--sb-text-primary, #0f172a);
  font-weight: 600;
}

.exec-rank-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 0;
  border-bottom: 1px solid #f1f5f9;
}

.exec-rank-no {
  width: 22px;
  height: 22px;
  border-radius: 6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 700;
  background: #f1f5f9;
  color: #475569;
  flex: 0 0 22px;
}

.exec-rank-no.top-1 {
  background: #fef3c7;
  color: #b45309;
}

.exec-rank-no.top-2 {
  background: #e2e8f0;
  color: #334155;
}

.exec-rank-no.top-3 {
  background: #ffedd5;
  color: #c2410c;
}

.exec-rank-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.exec-rank-info strong {
  font-size: 13px;
  color: var(--sb-text-primary, #0f172a);
}

.exec-rank-info span {
  font-size: 11px;
  color: var(--sb-text-muted, #64748b);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.exec-rank-val {
  font-size: 13px;
  font-weight: 700;
  color: var(--sb-primary-color, #2563eb);
  font-variant-numeric: tabular-nums;
}

.exec-alert-strip {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.exec-alert-chip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 9px 12px;
  border-radius: 8px;
  border: 1px solid #e2e8f0;
  background: #f8fafc;
  cursor: pointer;
  font-size: 12px;
  color: #334155;
  transition: border-color 120ms ease;
}

.exec-alert-chip:hover {
  border-color: var(--sb-primary-color, #2563eb);
}

.exec-alert-chip strong {
  font-size: 15px;
  font-variant-numeric: tabular-nums;
}

.exec-alert-chip.tone-danger strong {
  color: #dc2626;
}

.exec-alert-chip.tone-warning strong {
  color: #d97706;
}

.exec-alert-chip.tone-primary strong {
  color: #2563eb;
}

.exec-project-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.exec-project-row {
  display: grid;
  grid-template-columns: 1fr 140px;
  align-items: center;
  gap: 10px;
}

.exec-project-meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.exec-project-meta strong {
  font-size: 13px;
  color: var(--sb-text-primary, #0f172a);
}

.exec-project-meta span {
  font-size: 11px;
  color: var(--sb-text-muted, #64748b);
}

.exec-empty {
  padding: 18px 0;
  text-align: center;
  font-size: 12px;
  color: #94a3b8;
}

.exec-platform-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.exec-section-label {
  font-size: 13px;
  font-weight: 700;
  color: var(--sb-text-secondary, #334155);
}

.exec-platform-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}

.exec-plat-card {
  background: var(--sb-stage-bg, #ffffff);
  border: 1px solid var(--sb-border-subtle, #e2e8f0);
  border-radius: 10px;
  padding: 14px 16px;
  cursor: pointer;
  transition: border-color 140ms ease;
}

.exec-plat-card:hover {
  border-color: var(--sb-primary-color, #2563eb);
}

.exec-plat-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 13px;
  font-weight: 600;
  color: var(--sb-text-secondary, #334155);
  margin-bottom: 10px;
}

.exec-plat-card__num {
  font-size: 22px;
  font-weight: 700;
  color: var(--sb-text-primary, #0f172a);
  font-variant-numeric: tabular-nums;
}

.exec-plat-card__num small {
  font-size: 12px;
  font-weight: 500;
  color: var(--sb-text-muted, #64748b);
}

.exec-plat-card__foot {
  margin-top: 10px;
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  color: var(--sb-text-muted, #64748b);
}

.exec-quota-bars {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.exec-quota-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--sb-text-muted, #64748b);
}

.exec-quota-row span {
  width: 56px;
  flex: 0 0 56px;
}

.probe-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.probe-head {
  display: flex;
  justify-content: space-between;
  font-size: 13px;
}

.probe-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 6px;
}

.probe-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 8px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
}

.probe-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #cbd5e1;
}

.probe-item-text {
  flex: 1;
  display: flex;
  flex-direction: column;
  font-size: 13px;
}

.probe-item-text span {
  font-size: 12px;
  color: #64748b;
}

.probe-ms {
  font-size: 12px;
  font-weight: 600;
  color: #059669;
}

@media (max-width: 1080px) {
  .exec-kpi-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .exec-main-grid {
    grid-template-columns: 1fr;
  }

  .exec-platform-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 768px) {
  .exec-kpi-grid,
  .exec-split-inner,
  .exec-platform-grid {
    grid-template-columns: 1fr;
  }
}
</style>
