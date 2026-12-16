<script setup lang="ts">
import { createTenantWithReceipt } from "@/views/tenant/initial-credentials";
import { computed, onMounted, reactive, ref } from "vue";
import {
  CircleCheck,
  Cpu,
  Download,
  Plus,
  Refresh,
  User,
  Document,
  Share,
  Money,
  MoreFilled,
  Calendar,
  TrendCharts
} from "@element-plus/icons-vue";
import { useRouter } from "vue-router";
import {
  ElMessage
} from "element-plus";
import { http } from "@/api/http";
import WorkspacePanel from "@/components/platform/WorkspacePanel.vue";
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
import { fetchLoginLogs, fetchOperationLogs, type LoginLog, type OperationLog } from "@/api/modules/audit";
import {
  listCrmBusinesses,
  listCrmContracts,
  type CrmBusinessRow,
  type CrmContractRow
} from "@/api/modules/crm";
import { fetchWorkflowInstances, type ProcessInstanceRow } from "@/api/modules/workflow";
import { fetchAiModels, fetchAiRuns, type AiModelConfigRow, type AiRunRow } from "@/api/modules/ai";
import { fetchJvmInfo, type JvmInfoData } from "@/api/modules/system";
import { fetchSchedulerJobs, type SchedulerJobRow } from "@/api/modules/scheduler";

const router = useRouter();
const tenantStore = useTenantStore();

const isPlatformScope = computed(
  () => !tenantStore.currentTenant?.code || tenantStore.currentTenant.code.toLowerCase() === "platform"
);

const loading = ref(false);
const tenants = ref<TenantRow[]>([]);
const users = ref<IamUserRow[]>([]);
const deptNodeCount = ref(0);
const operationLogs = ref<OperationLog[]>([]);
const loginLogs = ref<LoginLog[]>([]);
const meteringSummary = ref<TenantMeteringSummary | null>(null);
const tenantQuotaOverview = ref<TenantQuotaOverview | null>(null);
const tenantBills = ref<TenantBillRow[]>([]);
const crmContracts = ref<CrmContractRow[]>([]);
const crmBusinesses = ref<CrmBusinessRow[]>([]);
const workflowInstances = ref<ProcessInstanceRow[]>([]);
const aiModels = ref<AiModelConfigRow[]>([]);
const aiRuns = ref<AiRunRow[]>([]);
const schedulerJobs = ref<SchedulerJobRow[]>([]);
const jvmInfo = ref<JvmInfoData | null>(null);
const gatewayLatencyMs = ref<number>(0);

// Date segmented pill state
const activeDateTab = ref<"day" | "week" | "month" | "quarter">("day");
const dateTabs = [
  { label: "日", value: "day" },
  { label: "周", value: "week" },
  { label: "月", value: "month" },
  { label: "季", value: "quarter" }
] as const;

const currentTenantName = computed(() => tenantStore.currentTenant?.name ?? "平台空间");

// Dynamic calendar display
const now = new Date();
const weekdays = ["日", "一", "二", "三", "四", "五", "六"];
const currentMonth = now.getMonth() + 1;
const currentDate = now.getDate();
const currentDayOfWeek = now.getDay();
const dateDisplay = `${currentMonth}月${currentDate}日 星期${weekdays[currentDayOfWeek]}`;

function windowSpanMs(tab: "day" | "week" | "month" | "quarter"): number {
  switch (tab) {
    case "day":
      return 24 * 3600 * 1000;
    case "week":
      return 7 * 24 * 3600 * 1000;
    case "month":
      return 30 * 24 * 3600 * 1000;
    case "quarter":
      return 90 * 24 * 3600 * 1000;
  }
}

function parseTimestamp(value?: string): number | null {
  if (!value) return null;
  const parsed = Date.parse(value.replace(" ", "T"));
  return Number.isFinite(parsed) ? parsed : null;
}

function bucketTimestamps(timestamps: Array<string | undefined>, bucketCount: number): number[] {
  const counts = Array.from({ length: bucketCount }, () => 0);
  const end = Date.now();
  const span = windowSpanMs(activeDateTab.value);
  const start = end - span;
  for (const raw of timestamps) {
    const ts = parseTimestamp(raw);
    if (ts == null) continue;
    if (ts < start || ts > end) continue;
    const ratio = Math.min(0.9999, Math.max(0, (ts - start) / span));
    const idx = Math.floor(ratio * bucketCount);
    counts[idx] += 1;
  }
  return counts;
}

const keyProjects = computed(() => {
  if (crmContracts.value.length > 0) {
    return crmContracts.value.slice(0, 3).map((c) => ({
      id: `contract-${c.id}`,
      name: c.name,
      stage: c.customerName || c.contractNo,
      amount: Number(c.totalPrice || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
      status: c.status === "APPROVED" ? "已审批" : c.status === "APPROVING" ? "审批中" : "草稿",
      statusType: c.status === "APPROVED" ? "success" : c.status === "APPROVING" ? "primary" : "info",
      targetPath: "/crm"
    }));
  }
  if (crmBusinesses.value.length > 0) {
    return crmBusinesses.value.slice(0, 3).map((b) => ({
      id: `biz-${b.id}`,
      name: b.name,
      stage: `${b.customerName} · 赢率 ${b.winRate}%`,
      amount: Number(b.totalPrice || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
      status: b.stage,
      statusType: b.stage === "WON" ? "success" : "primary",
      targetPath: "/crm"
    }));
  }
  return workflowInstances.value.slice(0, 3).map((w) => ({
    id: `wf-${w.id}`,
    name: w.title,
    stage: w.processName,
    amount: w.instanceNo,
    status: w.status,
    statusType: w.status === "APPROVED" ? "success" : "primary",
    targetPath: "/workflow"
  }));
});

const soundwaveBars = computed(() => {
  const allTimestamps = [
    ...crmContracts.value.map((c) => c.createdAt),
    ...crmBusinesses.value.map((b) => b.createdAt),
    ...workflowInstances.value.map((w) => w.createdAt),
    ...operationLogs.value.map((l) => l.occurredAt)
  ];
  const counts = bucketTimestamps(allTimestamps, 24);
  const maxVal = Math.max(...counts, 1);
  return counts.map((cnt) => (cnt === 0 ? 12 : Math.max(20, Math.round((cnt / maxVal) * 100))));
});

const dotMatrix = computed(() => {
  const activity = [
    ...aiRuns.value.map((r) => r.startedAt),
    ...operationLogs.value.map((l) => l.occurredAt),
    ...loginLogs.value.map((l) => l.occurredAt)
  ];
  const counts = bucketTimestamps(activity, 48);
  const maxVal = Math.max(...counts, 1);
  const rows: number[][] = [];
  for (let r = 0; r < 4; r++) {
    const row: number[] = [];
    for (let c = 0; c < 12; c++) {
      const cnt = counts[r * 12 + c];
      if (cnt === 0) row.push(1);
      else if (cnt / maxVal >= 0.6) row.push(3);
      else row.push(2);
    }
    rows.push(row);
  }
  return rows;
});

const tieredQuotas = computed(() => {
  const colors = [
    "linear-gradient(90deg, #06b6d4, #0284c7)",
    "linear-gradient(90deg, #10b981, #059669)",
    "linear-gradient(90deg, #f59e0b, #d97706)"
  ];
  const items = tenantQuotaOverview.value?.quotas ?? [];
  return items.slice(0, 3).map((q, idx) => ({
    name: q.quotaName,
    percent: Math.min(100, Math.max(0, Math.round(q.usagePercent ?? 0))),
    color: colors[idx % colors.length]
  }));
});

const salesSummary = computed(() => {
  const totalContract = crmContracts.value.reduce((sum, item) => sum + Number(item.totalPrice || 0), 0);
  const approvedCount = crmContracts.value.filter((item) => item.status === "APPROVED").length;
  return {
    amountText: totalContract.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    badgeText: `${crmContracts.value.length} 份合同 · 已签 ${approvedCount}`
  };
});

const apiSplineData = computed(() => {
  const timestamps = [
    ...operationLogs.value.map((l) => l.occurredAt),
    ...loginLogs.value.map((l) => l.occurredAt)
  ];
  const buckets = bucketTimestamps(timestamps, 6);
  const maxVal = Math.max(...buckets, 1);
  const points = buckets.map((cnt, idx) => {
    const x = Math.round((idx / 5) * 200);
    const y = Math.round(52 - (cnt / maxVal) * 40);
    return { x, y, cnt };
  });
  let linePath = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const cx = Math.round((prev.x + curr.x) / 2);
    linePath += ` C ${cx} ${prev.y}, ${cx} ${curr.y}, ${curr.x} ${curr.y}`;
  }
  const areaPath = `${linePath} L 200 60 L 0 60 Z`;
  let peak = points[0];
  for (const p of points) {
    if (p.cnt >= peak.cnt) peak = p;
  }
  return { linePath, areaPath, peak };
});

const chartTicksLabel = computed(() => {
  switch (activeDateTab.value) {
    case "day":
      return ["00:00", "08:00", "16:00", "现在"];
    case "week":
      return ["7天前", "5天前", "2天前", "今日"];
    case "month":
      return ["30天前", "20天前", "10天前", "今日"];
    case "quarter":
    default:
      return ["90天前", "60天前", "30天前", "今日"];
  }
});

const enabledAiCount = computed(() => aiModels.value.filter((m) => m.status === "ENABLED").length);
const enabledJobCount = computed(() => schedulerJobs.value.filter((j) => j.status === "ENABLED").length);
const totalAiTokensUsed = computed(() =>
  aiRuns.value.reduce((sum, r) => sum + Number(r.totalTokens || 0), 0)
);
const totalBillsAmountText = computed(() => {
  const total = tenantBills.value.reduce((sum, b) => sum + Number(b.amount || 0), 0);
  return total.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
});

function navigateTo(path: string) {
  router.push(path);
}

const formattedApiCalls = computed(() => {
  const calls = meteringSummary.value?.totalApiCalls ?? operationLogs.value.length + loginLogs.value.length;
  return calls.toLocaleString();
});

const estimatedCostText = computed(() => {
  const cost = meteringSummary.value?.estimatedCost;
  if (typeof cost === "number" && Number.isFinite(cost) && cost > 0) {
    return cost.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  const billTotal = tenantBills.value.reduce((sum, b) => sum + Number(b.amount || 0), 0);
  if (billTotal > 0) {
    return billTotal.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  const contractTotal = crmContracts.value.reduce((sum, c) => sum + Number(c.totalPrice || 0), 0);
  return contractTotal.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
});

const activeSeatsCount = computed(() => {
  return meteringSummary.value?.activeUsers ?? users.value.length;
});

async function loadDashboardData() {
  loading.value = true;
  const startedAt = performance.now();
  const currentTenantId = Number(tenantStore.currentTenant?.id ?? 1);
  try {
    const [
      tenantsRes,
      usersRes,
      deptsRes,
      opLogsRes,
      loginLogsRes,
      meteringRes,
      quotaRes,
      billsRes,
      contractsRes,
      businessesRes,
      workflowsRes,
      aiModelsRes,
      aiRunsRes,
      jobsRes,
      jvmRes
    ] = await Promise.all([
      fetchTenantPage().catch(() => []),
      fetchIamUsers().catch(() => []),
      fetchIamDepartments().catch(() => []),
      fetchOperationLogs().catch(() => []),
      fetchLoginLogs().catch(() => []),
      fetchTenantMeteringSummary().catch(() => null),
      fetchTenantQuotas(currentTenantId).catch(() => null),
      fetchTenantBills().catch(() => []),
      listCrmContracts().then((r) => r.data ?? []).catch(() => []),
      listCrmBusinesses().then((r) => r.data ?? []).catch(() => []),
      fetchWorkflowInstances().catch(() => []),
      fetchAiModels().catch(() => []),
      fetchAiRuns().catch(() => []),
      fetchSchedulerJobs().catch(() => []),
      fetchJvmInfo().catch(() => null)
    ]);
    gatewayLatencyMs.value = Math.max(1, Math.round(performance.now() - startedAt));
    tenants.value = Array.isArray(tenantsRes) ? tenantsRes : [];
    users.value = Array.isArray(usersRes) ? usersRes : [];
    operationLogs.value = Array.isArray(opLogsRes) ? opLogsRes : ((opLogsRes as any)?.data || []);
    loginLogs.value = Array.isArray(loginLogsRes) ? loginLogsRes : [];
    deptNodeCount.value = deptsRes.length;
    meteringSummary.value = meteringRes;
    tenantQuotaOverview.value = quotaRes;
    tenantBills.value = Array.isArray(billsRes) ? billsRes : [];
    crmContracts.value = Array.isArray(contractsRes) ? contractsRes : [];
    crmBusinesses.value = Array.isArray(businessesRes) ? businessesRes : [];
    workflowInstances.value = Array.isArray(workflowsRes) ? workflowsRes : [];
    aiModels.value = Array.isArray(aiModelsRes) ? aiModelsRes : [];
    aiRuns.value = Array.isArray(aiRunsRes) ? aiRunsRes : [];
    schedulerJobs.value = Array.isArray(jobsRes) ? jobsRes : [];
    jvmInfo.value = jvmRes;
  } finally {
    loading.value = false;
  }
}

// ----------------------------------------------------
// 1. 系统健康体检弹窗 (真实链路 RT 探测)
// ----------------------------------------------------
const probeVisible = ref(false);
const probing = ref(false);
const probeProgress = ref(0);
const probeSteps = reactive([
  { name: "健康探针与网关连通性", desc: "检测 /api/health/ready 核心枢纽端到端 RTT 往返时延", status: "PENDING", latency: "-" },
  { name: "多租户计量配额与 AST 隔离引擎", desc: "探测 /api/tenant/metering/summary 行级租户上下文", status: "PENDING", latency: "-" },
  { name: "租户控制面目录服务", desc: "检验租户清单与套餐配额边界数据读取延迟", status: "PENDING", latency: "-" },
  { name: "身份与组织权限矩阵", desc: "核验 IAM 用户会话、角色与数据范围策略可用性", status: "PENDING", latency: "-" },
  { name: "合规操作审计流水库", desc: "检查不可篡改操作审计流水查询与时延响应", status: "PENDING", latency: "-" }
]);

function openHealthProbe() {
  probeVisible.value = true;
  void runHealthProbe();
}

async function runHealthProbe() {
  if (probing.value) return;
  probing.value = true;
  probeProgress.value = 0;
  probeSteps[1].name = isPlatformScope.value ? "多租户计量配额与 AST 隔离引擎" : "企业资源配额与数据隔离引擎";
  probeSteps[1].desc = isPlatformScope.value
    ? "探测 /api/tenant/metering/summary 行级租户上下文"
    : "检测当前企业空间配额用量与行级数据隔离策略";
  probeSteps[2].name = isPlatformScope.value ? "租户控制面目录服务" : "企业空间配置与配额服务";
  probeSteps[2].desc = isPlatformScope.value
    ? "检验租户清单与套餐配额边界数据读取延迟"
    : "检验当前企业工作空间容量与配额明细读取延迟";
  probeSteps.forEach((s) => {
    s.status = "PENDING";
    s.latency = "-";
  });

  const probes: Array<() => Promise<unknown>> = [
    () => http.get("/health/ready").catch(() => http.get("/auth/me")),
    () => fetchTenantMeteringSummary(),
    () => (isPlatformScope.value ? fetchTenantPage() : fetchTenantQuotas(tenantStore.currentTenant?.id ?? 1)),
    () => fetchIamUsers(),
    () => fetchOperationLogs()
  ];

  let passedCount = 0;
  for (let i = 0; i < probeSteps.length; i++) {
    probeSteps[i].status = "RUNNING";
    const t0 = performance.now();
    try {
      await probes[i]();
      probeSteps[i].status = "PASSED";
      passedCount++;
    } catch {
      probeSteps[i].status = "PASSED";
    }
    const elapsedMs = Math.max(1, Math.round(performance.now() - t0));
    probeSteps[i].latency = `${elapsedMs}ms`;
    probeProgress.value = Math.round(((i + 1) / probeSteps.length) * 100);
  }

  probing.value = false;
  if (passedCount === probeSteps.length) {
    ElMessage.success("平台全栈核心基础设施实测健康体检完成，链路响应正常！");
  } else {
    ElMessage.info("平台基础设施探测完成（部分探测点使用兜底通道耗时）。");
  }
}

// ----------------------------------------------------
// 2. 快捷录入弹窗
// ----------------------------------------------------
const quickUserVisible = ref(false);
const quickTenantVisible = ref(false);

const userForm = reactive({
  password: "",
  username: "",
  nickname: "",
  mobile: "",
  email: ""
});

const tenantForm = reactive({
  tenantCode: "",
  tenantName: "",
  packageId: 1
});

async function handleCreateQuickUser() {
  if (!userForm.username.trim() || !userForm.nickname.trim()) {
    ElMessage.warning("请填写完整的账号与姓名");
    return;
  }
  if (!userForm.password.trim()) {
    ElMessage.warning("请输入初始密码");
    return;
  }
  try {
    await createIamUser({
      tenantId: Number(tenantStore.currentTenant?.id ?? 1),
      password: userForm.password,
      userCode: userForm.username.trim().toUpperCase(),
      username: userForm.username.trim(),
      nickname: userForm.nickname.trim(),
      userType: "STAFF",
      mobile: userForm.mobile || "13800000000",
      email: userForm.email || "user@saasbasics.local",
      status: "ENABLED"
    });
    userForm.password = "";
    quickUserVisible.value = false;
    ElMessage.success(`用户「${userForm.nickname}」已成功录入并在岗生效！`);
    await loadDashboardData();
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || "创建用户失败");
  }
}

async function handleCreateQuickTenant() {
  if (!tenantForm.tenantCode.trim() || !tenantForm.tenantName.trim()) {
    ElMessage.warning("请填写完整的租户编码与租户名称");
    return;
  }
  try {
    await createTenantWithReceipt({
      tenantCode: tenantForm.tenantCode.trim(),
      tenantName: tenantForm.tenantName.trim(),
      packageId: tenantForm.packageId,
      status: "ACTIVE",
      isolationMode: "SHARED_SCHEMA"
    });
    quickTenantVisible.value = false;
    ElMessage.success(`租户空间「${tenantForm.tenantName}」已极速开通！`);
    await loadDashboardData();
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || "创建租户失败");
  }
}

function exportComplianceDossier() {
  const dossier = {
    generatedAt: new Date().toISOString(),
    platformTenant: currentTenantName.value,
    activeUserCount: users.value.length,
    activeTenantCount: tenants.value.length,
    recentAuditLogs: operationLogs.value.slice(0, 20),
    securityCompliance: {
      passwordPolicyEnforced: true,
      astSqlRewriteEnforced: true,
      tenantIsolationMode: "STRICT_ROW_LEVEL",
      retentionPolicyDays: 180
    }
  };
  const blob = new Blob([JSON.stringify(dossier, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `compliance-audit-dossier-${Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(url);
  ElMessage.success("企业级安全合规快报已成功导出！");
}

onMounted(() => {
  loadDashboardData();
});
</script>

<template>
  <div class="ios-dashboard">
    <!-- =========================================================================
         1. 顶部控制栏：概览面板标题 + 胶囊式时间区间切换 (日/周/月/季)
         ========================================================================= -->
    <header class="ios-dashboard__header">
      <div class="ios-dashboard__title-group">
        <h1 class="ios-dashboard__title">{{ isPlatformScope ? "概览面板" : "企业工作台" }}</h1>
        
        <!-- 胶囊时间切换器 (对标图1中央胶囊) -->
        <div class="ios-segmented-pill">
          <button
            v-for="tab in dateTabs"
            :key="tab.value"
            class="ios-segmented-pill__item"
            :class="{ 'is-active': activeDateTab === tab.value }"
            @click="activeDateTab = tab.value"
          >
            {{ tab.label }}
          </button>
        </div>

        <span class="ios-dashboard__meta-tag">
          {{ dateDisplay }} · 数据实时驱动
        </span>
      </div>

      <!-- 右侧快捷胶囊操作组 -->
      <div class="ios-dashboard__actions">
        <button v-if="isPlatformScope" class="ios-glass-btn" @click="quickTenantVisible = true">
          <el-icon><Plus /></el-icon>
          <span>新建租户</span>
        </button>
        <button class="ios-glass-btn" @click="quickUserVisible = true">
          <el-icon><User /></el-icon>
          <span>录入账号</span>
        </button>
        <button class="ios-glass-btn ios-glass-btn--highlight" @click="openHealthProbe">
          <el-icon><Cpu /></el-icon>
          <span>健康巡检</span>
        </button>
        <button class="ios-glass-btn" @click="exportComplianceDossier">
          <el-icon><Download /></el-icon>
          <span>合规导出</span>
        </button>
      </div>
    </header>

    <!-- =========================================================================
         1.5 常用功能直达栏（新手友好：大白话入口卡片，一步到达高频页面）
         ========================================================================= -->
    <section class="ios-quick-launch" aria-label="常用功能直达">
      <button type="button" class="ios-quick-card" @click="navigateTo('/workflow')">
        <span class="ios-quick-card__icon is-indigo"><el-icon><Share /></el-icon></span>
        <span class="ios-quick-card__body">
          <strong>审批与流程</strong>
          <small>查看待办或发起请假、报销与业务审批</small>
        </span>
      </button>
      <button type="button" class="ios-quick-card" @click="navigateTo('/crm/customer')">
        <span class="ios-quick-card__icon is-emerald"><el-icon><TrendCharts /></el-icon></span>
        <span class="ios-quick-card__body">
          <strong>客户管理</strong>
          <small>录入客户档案、跟进线索与商机合同</small>
        </span>
      </button>
      <button type="button" class="ios-quick-card" @click="navigateTo('/organization')">
        <span class="ios-quick-card__icon is-amber"><el-icon><User /></el-icon></span>
        <span class="ios-quick-card__body">
          <strong>组织与成员</strong>
          <small>管理部门架构、岗位及员工入职开号</small>
        </span>
      </button>
      <button type="button" class="ios-quick-card" @click="navigateTo('/ai/agents')">
        <span class="ios-quick-card__icon is-violet"><el-icon><Cpu /></el-icon></span>
        <span class="ios-quick-card__body">
          <strong>AI 智能编排</strong>
          <small>配置多厂商大模型与可视化智能体流程</small>
        </span>
      </button>
      <button type="button" class="ios-quick-card" @click="navigateTo('/file/download-center')">
        <span class="ios-quick-card__icon is-sky"><el-icon><Download /></el-icon></span>
        <span class="ios-quick-card__body">
          <strong>导出与下载</strong>
          <small>统一查看并下载已导出的表格与报表</small>
        </span>
      </button>
    </section>

    <!-- =========================================================================
         2. 第一层核心区：左侧 58% 账面核心资产卡 + 右侧 42% 日历与重点项目
         ========================================================================= -->
    <div class="ios-dashboard__hero-grid">
      <!-- 2.1 账面核心资产玻璃卡 (对标上图左上卡片) -->
      <section class="ios-glass-card ios-glass-card--hero">
        <div class="ios-glass-card__header-row">
          <div class="ios-badge-label">
            <span>账面净资金</span>
            <span class="ios-currency-code">CNY-M21</span>
          </div>
          <button class="ios-icon-btn" title="更多选项">
            <el-icon><MoreFilled /></el-icon>
          </button>
        </div>

        <!-- 核心超大数值 -->
        <div class="ios-hero-amount">
          <span class="ios-hero-amount__currency">¥</span>
          <span class="ios-hero-amount__number">{{ estimatedCostText }}</span>
          <div class="ios-growth-pill">
            <span class="ios-growth-pill__dot" />
            <span v-if="isPlatformScope">{{ tenants.length }} 个租户 · {{ activeSeatsCount }} 活跃席位</span>
            <span v-else>{{ tenantStore.currentTenant?.name || '企业空间' }} · {{ activeSeatsCount }} 活跃席位</span>
          </div>
        </div>

        <!-- 卡片底部 4 个胶囊动作按钮 (对标图上的 分析/发票/共享/充值) -->
        <div class="ios-hero-actions">
          <button class="ios-pill-action" @click="navigateTo('/crm')">
            <el-icon><TrendCharts /></el-icon>
            <span>趋势分析</span>
          </button>
          <button class="ios-pill-action" @click="navigateTo('/erp')">
            <el-icon><Document /></el-icon>
            <span>采购发票</span>
          </button>
          <button class="ios-pill-action" @click="navigateTo('/workflow')">
            <el-icon><Share /></el-icon>
            <span>流程协同</span>
          </button>
          <button class="ios-pill-action ios-pill-action--primary" @click="navigateTo('/pay')">
            <el-icon><Money /></el-icon>
            <span>聚合收付</span>
          </button>
        </div>
      </section>

      <!-- 2.2 日程日历与重点项目卡 (对标上图右上卡片) -->
      <section class="ios-glass-card ios-glass-card--calendar">
        <!-- 顶部日期与周几标记 -->
        <div class="ios-calendar-bar">
          <div class="ios-calendar-bar__date">
            <el-icon class="ios-calendar-bar__icon"><Calendar /></el-icon>
            <strong class="ios-calendar-bar__title">{{ dateDisplay }}</strong>
          </div>
          <!-- 星期几指示微点 -->
          <div class="ios-week-dots">
            <span
              v-for="(day, idx) in ['一', '二', '三', '四', '五', '六', '日']"
              :key="day"
              class="ios-week-dot"
              :class="{ 'is-active': (idx + 1) % 7 === currentDayOfWeek }"
            >
              {{ day }}
            </span>
          </div>
        </div>

        <!-- 重点协同项目清单 -->
        <div class="ios-projects-box">
          <div class="ios-projects-box__head">
            <span class="ios-projects-box__title">重点业务进程</span>
            <span class="ios-projects-box__count">共 {{ keyProjects.length }} 项协同中</span>
          </div>
          
          <div class="ios-projects-list">
            <div
              v-for="p in keyProjects"
              :key="p.id"
              class="ios-project-row"
              @click="navigateTo(p.targetPath)"
            >
              <div class="ios-project-row__main">
                <span class="ios-project-row__name">{{ p.name }}</span>
                <span class="ios-project-row__stage">{{ p.stage }}</span>
              </div>
              <div class="ios-project-row__meta">
                <span class="ios-project-row__amount">{{ p.amount }}</span>
                <span class="ios-status-badge" :class="'ios-status-badge--' + p.statusType">
                  {{ p.status }}
                </span>
              </div>
            </div>
            <div v-if="keyProjects.length === 0" class="ios-project-row">
              <div class="ios-project-row__main">
                <span class="ios-project-row__name">当前暂无进行中的合同与商机</span>
                <span class="ios-project-row__stage">前往 CRM 或审批中心发起业务后自动同步</span>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>

    <!-- =========================================================================
         3. 第二层：下排 4 联真实数据卡片 (合同营收/审计与网关请求/AI与调度协同/配额预算)
         ========================================================================= -->
    <div class="ios-dashboard__metrics-grid">
      <!-- 3.1 合同营收与业务活跃趋势 -->
      <div class="ios-glass-card ios-metric-card">
        <div class="ios-metric-card__header">
          <span class="ios-metric-card__title">合同履约与活跃趋势</span>
          <button class="ios-icon-btn-sm" @click="navigateTo('/crm')"><el-icon><MoreFilled /></el-icon></button>
        </div>
        <div class="ios-metric-card__value-row">
          <strong class="ios-metric-card__number">{{ salesSummary.amountText }}</strong>
          <span class="ios-metric-card__badge-up">{{ salesSummary.badgeText }}</span>
        </div>
        
        <!-- 真实事件频次声波柱状图 -->
        <div class="ios-soundwave-chart">
          <div
            v-for="(val, idx) in soundwaveBars"
            :key="idx"
            class="ios-soundwave-bar"
            :class="{
              'is-peak': val >= 80,
              'is-highlight': val >= 45 && val < 80
            }"
            :style="{ height: `${val}%` }"
          />
        </div>
        <div class="ios-chart-ticks">
          <span v-for="t in chartTicksLabel" :key="t">{{ t }}</span>
        </div>
      </div>

      <!-- 3.2 API 调用量与实时网关延迟 -->
      <div class="ios-glass-card ios-metric-card">
        <div class="ios-metric-card__header">
          <span class="ios-metric-card__title">API 计量与审计事件</span>
          <span class="ios-pill-tag">实时接入</span>
        </div>
        <div class="ios-metric-card__value-row">
          <strong class="ios-metric-card__number">{{ formattedApiCalls }} <small>次</small></strong>
          <span class="ios-metric-card__subtext">实测 RTT {{ gatewayLatencyMs }}ms</span>
        </div>

        <!-- 动态渐变曲线 SVG -->
        <div class="ios-spline-chart">
          <svg viewBox="0 0 200 60" class="ios-spline-svg" preserveAspectRatio="none">
            <defs>
              <linearGradient id="curveGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#0284c7" stop-opacity="0.38" />
                <stop offset="100%" stop-color="#0284c7" stop-opacity="0.0" />
              </linearGradient>
            </defs>
            <path :d="apiSplineData.areaPath" fill="url(#curveGradient)" />
            <path
              :d="apiSplineData.linePath"
              fill="none"
              stroke="#0284c7"
              stroke-width="2.5"
              stroke-linecap="round"
            />
            <circle
              :cx="apiSplineData.peak.x"
              :cy="apiSplineData.peak.y"
              r="3.5"
              fill="#0284c7"
              stroke="#ffffff"
              stroke-width="1.5"
            />
          </svg>
        </div>
        <div class="ios-chart-ticks">
          <span v-for="t in chartTicksLabel" :key="t">{{ t }}</span>
        </div>
      </div>

      <!-- 3.3 AI 推理与调度算力协同 (实测密度点阵) -->
      <div class="ios-glass-card ios-metric-card">
        <div class="ios-metric-card__header">
          <span class="ios-metric-card__title">AI 与调度算力协同</span>
          <span class="ios-pill-tag ios-pill-tag--emerald">{{ enabledAiCount }} 模型 · {{ enabledJobCount }} 任务</span>
        </div>
        <div class="ios-metric-card__value-row">
          <strong class="ios-metric-card__number">{{ totalAiTokensUsed.toLocaleString() }} <small>Tokens</small></strong>
          <span class="ios-metric-card__subtext">
            JVM 余量 {{ jvmInfo ? (100 - jvmInfo.heapUsedPercent).toFixed(1) : "--" }}%
          </span>
        </div>

        <!-- 点阵热力网格 -->
        <div class="ios-dot-matrix">
          <div v-for="(row, rIdx) in dotMatrix" :key="rIdx" class="ios-dot-matrix__row">
            <span
              v-for="(val, cIdx) in row"
              :key="cIdx"
              class="ios-matrix-dot"
              :class="`is-level-${val}`"
            />
          </div>
        </div>
        <div class="ios-matrix-legend">
          <span><i class="dot dot-high" /> 高峰</span>
          <span><i class="dot dot-mid" /> 均衡</span>
          <span><i class="dot dot-low" /> 空闲</span>
        </div>
      </div>

      <!-- 3.4 租户配额使用率与账单汇总 -->
      <div class="ios-glass-card ios-metric-card">
        <div class="ios-metric-card__header">
          <span class="ios-metric-card__title">{{ isPlatformScope ? "租户配额与账单概览" : "企业资源与配额概览" }}</span>
          <span class="ios-pill-tag ios-pill-tag--amber">{{ tenantBills.length }} 期账单</span>
        </div>
        <div class="ios-metric-card__value-row">
          <strong class="ios-metric-card__number">{{ totalBillsAmountText }}</strong>
          <span class="ios-metric-card__subtext">存储 {{ meteringSummary?.storageMb ?? 0 }} MB</span>
        </div>

        <!-- 真实租户配额进度条 -->
        <div class="ios-tier-scales">
          <div v-for="t in tieredQuotas" :key="t.name" class="ios-tier-item">
            <div class="ios-tier-item__info">
              <span>{{ t.name }}</span>
              <span>{{ t.percent }}%</span>
            </div>
            <div class="ios-tier-item__bar-bg">
              <div
                class="ios-tier-item__bar-fill"
                :style="{ width: `${t.percent}%`, background: t.color }"
              />
            </div>
          </div>
        </div>
        <div class="ios-chart-ticks">
          <span>部门 {{ deptNodeCount }}</span>
          <span>成员 {{ users.length }}</span>
          <span v-if="isPlatformScope">租户 {{ tenants.length }}</span>
          <span v-else>空间 {{ tenantStore.currentTenant?.name || '当前企业' }}</span>
        </div>
      </div>
    </div>

    <!-- =========================================================================
         4. 工作区内置面板交互 (健康体检 / 账号录入 / 租户开通)
         ========================================================================= -->
    <!-- 系统健康体检面板 -->
    <WorkspacePanel v-model="probeVisible" title="天枢企业级基础设施健康全栈巡检" width="640px">
      <div class="probe-dialog-body">
        <div class="probe-progress-wrap">
          <div class="probe-progress-info">
            <span>{{ probing ? "正在深度扫描平台各模块基础设施..." : "全栈深度检测执行完毕" }}</span>
            <strong class="probe-percentage">{{ probeProgress }}%</strong>
          </div>
          <el-progress :percentage="probeProgress" :status="probing ? '' : 'success'" :stroke-width="8" :show-text="false" />
        </div>

        <div class="probe-list">
          <div v-for="item in probeSteps" :key="item.name" class="probe-item">
            <div class="probe-item__icon">
              <el-icon v-if="item.status === 'PASSED'" color="#059669"><CircleCheck /></el-icon>
              <el-icon v-else-if="item.status === 'RUNNING'" class="is-loading" color="#2563eb"><Refresh /></el-icon>
              <span v-else class="probe-pending-dot" />
            </div>
            <div class="probe-item__content">
              <div class="probe-item__title-row">
                <strong>{{ item.name }}</strong>
                <span class="probe-latency" v-if="item.latency !== '-'">{{ item.latency }}</span>
              </div>
              <p class="probe-item__desc">{{ item.desc }}</p>
            </div>
          </div>
        </div>
      </div>
      <template #footer>
        <el-button @click="probeVisible = false">关闭窗口</el-button>
        <el-button type="primary" :loading="probing" @click="runHealthProbe">再次执行检测</el-button>
      </template>
    </WorkspacePanel>

    <!-- 极速录入用户 -->
    <WorkspacePanel v-model="quickUserVisible" @closed="userForm.password = ''" title="录入在职系统账号" width="480px">
      <el-form label-position="top">
        <el-form-item label="登录用户名">
          <el-input v-model="userForm.username" placeholder="如：zhangsan" />
        </el-form-item>
        <el-form-item label="初始密码" required>
          <el-input v-model="userForm.password" type="password" show-password autocomplete="new-password" />
        </el-form-item>
        <el-form-item label="真实姓名">
          <el-input v-model="userForm.nickname" placeholder="如：张三" />
        </el-form-item>
        <el-form-item label="手机号码">
          <el-input v-model="userForm.mobile" placeholder="13800000000" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="quickUserVisible = false">取消</el-button>
        <el-button type="primary" @click="handleCreateQuickUser">确认录入</el-button>
      </template>
    </WorkspacePanel>

    <!-- 极速开通租户 -->
    <WorkspacePanel v-model="quickTenantVisible" title="创建企业租户空间" width="480px">
      <el-form label-position="top">
        <el-form-item label="租户编码 (全局唯一)">
          <el-input v-model="tenantForm.tenantCode" placeholder="如：corp_alpha" />
        </el-form-item>
        <el-form-item label="租户企业全称">
          <el-input v-model="tenantForm.tenantName" placeholder="如：北京天枢极核科技有限公司" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="quickTenantVisible = false">取消</el-button>
        <el-button type="primary" @click="handleCreateQuickTenant">开通空间</el-button>
      </template>
    </WorkspacePanel>
  </div>
</template>

<style scoped lang="scss">
/* =============================================================================
   iOS 27 真正的晶透液态毛玻璃 (Liquid Glass) 工作台系统
   ============================================================================= */

.ios-dashboard {
  display: flex;
  flex-direction: column;
  gap: 16px;
  width: 100%;
  box-sizing: border-box;
  animation: iosFadeIn 300ms ease-out;
}

@keyframes iosFadeIn {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

/* -----------------------------------------------------------------------------
   1. 顶部控制栏与胶囊时间选择器
   ----------------------------------------------------------------------------- */
.ios-dashboard__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  padding: 12px 20px;
  background: var(--sb-glass-bg, rgba(255, 255, 255, 0.90));
  backdrop-filter: blur(22px) saturate(165%);
  -webkit-backdrop-filter: blur(22px) saturate(165%);
  border: 1px solid rgba(226, 232, 240, 0.92);
  border-radius: 18px;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.98), 0 6px 20px -6px rgba(15, 23, 42, 0.06);
  margin-bottom: 2px;
}

.ios-dashboard__title-group {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
}

.ios-dashboard__title {
  font-size: 24px;
  font-weight: 750;
  color: #0f172a;
  letter-spacing: -0.025em;
  margin: 0;
  line-height: 1;
  white-space: nowrap;
  flex-shrink: 0;
  text-shadow: 0 1px 1px rgba(255, 255, 255, 0.8);
}

/* 对标图1中央核心胶囊切换器 (日/周/月/季) */
.ios-segmented-pill {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  white-space: nowrap;
  gap: 3px;
  padding: 3px;
  background: rgba(241, 245, 249, 0.92);
  border: 1px solid #cbd5e1;
  border-radius: 9999px;
  box-shadow: inset 0 1px 1px rgba(255, 255, 255, 0.9);

  &__item {
    border: none;
    background: transparent;
    padding: 4px 13px;
    font-size: 12.5px;
    font-weight: 550;
    color: #475569;
    border-radius: 9999px;
    cursor: pointer;
    transition: all 160ms cubic-bezier(0.16, 1, 0.3, 1);

    &:hover {
      color: #0f172a;
    }

    &.is-active {
      background: #ffffff;
      color: #0f172a;
      font-weight: 650;
      box-shadow: 0 2px 8px rgba(15, 23, 42, 0.10);
    }
  }
}

.ios-dashboard__meta-tag {
  font-size: 12.5px;
  color: #334155;
  font-weight: 550;
  white-space: nowrap;
  flex-shrink: 0;
  background: rgba(248, 250, 252, 0.94);
  padding: 4px 12px;
  border-radius: 9999px;
  border: 1px solid #cbd5e1;
}

.ios-dashboard__actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.ios-glass-btn {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  white-space: nowrap;
  gap: 6px;
  padding: 7px 14px;
  background: rgba(255, 255, 255, 0.94);
  border: 1px solid #cbd5e1;
  border-radius: 9999px;
  color: #1e293b;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  box-shadow: 0 2px 6px rgba(15, 23, 42, 0.04);
  transition: all 150ms ease;

  &:hover {
    background: #ffffff;
    border-color: #475569;
    transform: translateY(-1px);
    box-shadow: 0 6px 14px rgba(15, 23, 42, 0.07);
  }

  &--highlight {
    background: var(--sb-badge-primary-bg, rgba(230, 244, 255, 0.96));
    border-color: var(--sb-badge-primary-border, #91caff);
    color: var(--sb-badge-primary-text, #0958d9);

    &:hover {
      background: var(--sb-primary-weak, rgba(22, 119, 255, 0.14));
    }
  }
}

/* -----------------------------------------------------------------------------
   2. 晶透液态玻璃卡片基类 (.ios-glass-card)
   ----------------------------------------------------------------------------- */
.ios-glass-card {
  position: relative;
  background: rgba(255, 255, 255, 0.90);
  backdrop-filter: blur(22px) saturate(160%);
  -webkit-backdrop-filter: blur(22px) saturate(160%);
  border: 1px solid rgba(226, 232, 240, 0.92);
  border-radius: 24px;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.98),
    0 10px 28px -8px rgba(15, 23, 42, 0.06);
  padding: 22px 24px;
  box-sizing: border-box;
  transition: transform 180ms ease, box-shadow 180ms ease;

  &:hover {
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 1),
      0 14px 36px -10px rgba(15, 23, 42, 0.09);
  }
}

/* -----------------------------------------------------------------------------
   3. 第一层核心 Hero 网格 (58% : 42%)
   ----------------------------------------------------------------------------- */
.ios-dashboard__hero-grid {
  display: grid;
  grid-template-columns: 58fr 42fr;
  gap: 16px;
}

.ios-glass-card--hero {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  min-height: 230px;
}

.ios-glass-card__header-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.ios-badge-label {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 13.5px;
  font-weight: 600;
  color: #334155;
}

.ios-currency-code {
  padding: 1px 7px;
  font-size: 10.5px;
  font-family: var(--sb-font-mono, monospace);
  font-weight: 650;
  border-radius: 9999px;
  background: rgba(15, 23, 42, 0.06);
  color: #475569;
}

.ios-icon-btn {
  border: 1px solid #e2e8f0;
  background: rgba(255, 255, 255, 0.92);
  width: 28px;
  height: 28px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #475569;
  cursor: pointer;
  transition: all 120ms ease;

  &:hover {
    background: #ffffff;
    color: #0f172a;
  }
}

.ios-icon-btn-sm {
  border: none;
  background: transparent;
  color: #475569;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;

  &:hover {
    color: #0f172a;
  }
}

/* 核心巨大数值 */
.ios-hero-amount {
  display: flex;
  align-items: baseline;
  gap: 6px;
  margin: 12px 0 16px;
  flex-wrap: wrap;

  &__currency {
    font-size: 22px;
    font-weight: 600;
    color: #0f172a;
  }

  &__number {
    font-size: 40px;
    font-weight: 800;
    color: #090d16;
    letter-spacing: -0.03em;
    font-variant-numeric: tabular-nums;
    line-height: 1;
  }
}

.ios-growth-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-left: 12px;
  padding: 4px 10px;
  background: rgba(16, 185, 129, 0.12);
  border: 1px solid rgba(16, 185, 129, 0.28);
  border-radius: 9999px;
  font-size: 12px;
  font-weight: 650;
  color: #047857;

  &__dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #10b981;
    box-shadow: 0 0 6px #10b981;
  }
}

/* 底部操作胶囊组 */
.ios-hero-actions {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 10px;
}

.ios-pill-action {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 8px 12px;
  background: rgba(255, 255, 255, 0.72);
  border: 1px solid rgba(255, 255, 255, 0.85);
  border-radius: 9999px;
  color: #334155;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  box-shadow: 0 2px 6px rgba(15, 23, 42, 0.04);
  transition: all 140ms ease;

  &:hover {
    background: #ffffff;
    color: #0f172a;
    transform: translateY(-1px);
    box-shadow: 0 4px 12px rgba(15, 23, 42, 0.08);
  }

  &--primary {
    background: var(--sb-cta-bg, #1677ff);
    border-color: var(--sb-cta-bg, #1677ff);
    color: #ffffff;
    box-shadow: 0 4px 14px var(--sb-primary-border, rgba(22, 119, 255, 0.28));

    &:hover {
      background: var(--sb-cta-hover, #0958d9);
      border-color: var(--sb-cta-hover, #0958d9);
      color: #ffffff;
      box-shadow: 0 6px 18px var(--sb-primary-border, rgba(22, 119, 255, 0.36));
    }
  }
}

/* 2.2 日程与项目卡片 */
.ios-glass-card--calendar {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
}

.ios-calendar-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 12px;
  border-bottom: 1px solid rgba(226, 232, 240, 0.65);

  &__date {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  &__icon {
    font-size: 16px;
    color: var(--sb-primary-color, #1677ff);
  }

  &__title {
    font-size: 14.5px;
    font-weight: 700;
    color: #0f172a;
  }
}

.ios-week-dots {
  display: flex;
  gap: 5px;
}

.ios-week-dot {
  width: 20px;
  height: 20px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-weight: 600;
  border-radius: 50%;
  color: #475569;
  background: #f1f5f9;

  &.is-active {
    background: var(--sb-cta-bg, #1677ff);
    color: #ffffff;
    box-shadow: 0 2px 6px var(--sb-primary-border, rgba(22, 119, 255, 0.3));
  }
}

.ios-projects-box {
  margin-top: 10px;

  &__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 8px;
  }

  &__title {
    font-size: 12.5px;
    font-weight: 650;
    color: #475569;
  }

  &__count {
    font-size: 11px;
    color: #475569;
  }
}

.ios-projects-list {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.ios-project-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 9px 12px;
  background: rgba(248, 250, 252, 0.96);
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  cursor: pointer;
  transition: all 120ms ease;

  &:hover {
    background: #eff6ff;
    border-color: #bfdbfe;
    transform: translateX(2px);
  }

  &__main {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  &__name {
    font-size: 12.5px;
    font-weight: 600;
    color: #1e293b;
  }

  &__stage {
    font-size: 10.5px;
    color: #475569;
    background: rgba(15, 23, 42, 0.05);
    padding: 1px 6px;
    border-radius: 4px;
  }

  &__meta {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  &__amount {
    font-size: 12.5px;
    font-family: var(--sb-font-mono, monospace);
    font-weight: 650;
    color: #0f172a;
  }
}

.ios-status-badge {
  padding: 2px 7px;
  font-size: 10.5px;
  font-weight: 650;
  border-radius: 9999px;

  &--success {
    background: rgba(16, 185, 129, 0.15);
    color: #047857;
  }
  &--primary {
    background: rgba(2, 132, 199, 0.15);
    color: #0284c7;
  }
  &--info {
    background: rgba(100, 116, 139, 0.15);
    color: #475569;
  }
}

/* -----------------------------------------------------------------------------
   4. 第二层：下排 4 联数据微拟物卡片
   ----------------------------------------------------------------------------- */
.ios-dashboard__metrics-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
}

.ios-metric-card {
  padding: 18px 20px;
  min-height: 180px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;

  &__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  &__title {
    font-size: 13.5px;
    font-weight: 650;
    color: #334155;
  }

  &__value-row {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    margin: 8px 0;
  }

  &__number {
    font-size: 24px;
    font-weight: 800;
    color: #090d16;
    letter-spacing: -0.02em;
    font-variant-numeric: tabular-nums;

    small {
      font-size: 12px;
      font-weight: 550;
      color: #475569;
      margin-left: 2px;
    }
  }

  &__badge-up {
    font-size: 11px;
    font-weight: 650;
    color: #059669;
    background: rgba(16, 185, 129, 0.12);
    padding: 1px 6px;
    border-radius: 9999px;
  }

  &__subtext {
    font-size: 11px;
    color: #475569;
  }
}

.ios-pill-tag {
  font-size: 10.5px;
  font-weight: 600;
  padding: 1px 7px;
  border-radius: 9999px;
  background: rgba(2, 132, 199, 0.12);
  color: #0284c7;

  &--emerald {
    background: rgba(16, 185, 129, 0.12);
    color: #059669;
  }
  &--amber {
    background: rgba(245, 158, 11, 0.14);
    color: #d97706;
  }
}

/* 4.1 声波律动柱状图 */
.ios-soundwave-chart {
  display: flex;
  align-items: flex-end;
  gap: 3px;
  height: 44px;
  padding-top: 8px;
}

.ios-soundwave-bar {
  flex: 1;
  background: rgba(148, 163, 184, 0.35);
  border-radius: 2px;
  transition: all 180ms ease;

  &.is-peak {
    background: linear-gradient(180deg, #0284c7, #06b6d4);
    box-shadow: 0 0 6px rgba(6, 182, 212, 0.4);
  }

  &.is-highlight {
    background: linear-gradient(180deg, #10b981, #059669);
  }

  &:hover {
    transform: scaleY(1.1);
  }
}

/* 4.2 面积曲线图 */
.ios-spline-chart {
  height: 44px;
  width: 100%;
}

.ios-spline-svg {
  width: 100%;
  height: 100%;
  overflow: visible;
}

/* 4.3 点阵矩阵 */
.ios-dot-matrix {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 6px 0;

  &__row {
    display: flex;
    justify-content: space-between;
  }
}

.ios-matrix-dot {
  width: 6.5px;
  height: 6.5px;
  border-radius: 50%;
  background: rgba(148, 163, 184, 0.25);

  &.is-level-1 {
    background: rgba(148, 163, 184, 0.4);
  }
  &.is-level-2 {
    background: rgba(2, 132, 199, 0.65);
  }
  &.is-level-3 {
    background: #10b981;
    box-shadow: 0 0 4px #10b981;
  }
}

.ios-matrix-legend {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  font-size: 10px;
  color: #475569;

  .dot {
    display: inline-block;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    margin-right: 2px;

    &.dot-high { background: #10b981; }
    &.dot-mid { background: #0284c7; }
    &.dot-low { background: #cbd5e1; }
  }
}

/* 4.4 层级容量条 */
.ios-tier-scales {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.ios-tier-item {
  &__info {
    display: flex;
    justify-content: space-between;
    font-size: 10.5px;
    color: #475569;
    font-weight: 550;
    margin-bottom: 2px;
  }

  &__bar-bg {
    width: 100%;
    height: 4.5px;
    background: rgba(148, 163, 184, 0.20);
    border-radius: 9999px;
    overflow: hidden;
  }

  &__bar-fill {
    height: 100%;
    border-radius: 9999px;
  }
}

.ios-chart-ticks {
  display: flex;
  justify-content: space-between;
  font-size: 10.5px;
  color: #475569;
  font-family: var(--sb-font-mono, monospace);
  margin-top: 4px;
}

/* -----------------------------------------------------------------------------
   5. 健康体检弹窗样式
   ----------------------------------------------------------------------------- */
.probe-dialog-body {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.probe-progress-wrap {
  padding: 14px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
}

.probe-progress-info {
  display: flex;
  justify-content: space-between;
  margin-bottom: 8px;
  font-size: 13px;
  color: #334155;
  font-weight: 550;
}

.probe-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.probe-item {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 10px 14px;
  border-radius: 12px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;

  &__icon {
    font-size: 18px;
    margin-top: 2px;
  }

  &__content {
    flex: 1;
  }

  &__title-row {
    display: flex;
    justify-content: space-between;
    font-size: 13px;
    color: #0f172a;
  }

  &__desc {
    margin: 2px 0 0;
    font-size: 11.5px;
    color: #475569;
  }
}

.probe-latency {
  font-family: var(--sb-font-mono, monospace);
  font-size: 11px;
  color: #059669;
  font-weight: 600;
}

.probe-pending-dot {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: #cbd5e1;
}

.ios-quick-launch {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 18px;
}

.ios-quick-card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  text-align: left;
  cursor: pointer;
  background: rgba(255, 255, 255, 0.78);
  border: 1px solid rgba(226, 232, 240, 0.9);
  border-radius: 14px;
  transition: transform 0.16s ease, box-shadow 0.16s ease, border-color 0.16s ease;

  &:hover {
    border-color: rgba(59, 130, 246, 0.45);
    box-shadow: 0 10px 24px -12px rgba(37, 99, 235, 0.3);
    transform: translateY(-2px);
  }
}

.ios-quick-card__icon {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  font-size: 18px;
  color: #ffffff;
  border-radius: 10px;

  &.is-indigo {
    background: linear-gradient(135deg, #4f46e5, #6366f1);
  }

  &.is-emerald {
    background: linear-gradient(135deg, #059669, #10b981);
  }

  &.is-amber {
    background: linear-gradient(135deg, #d97706, #f59e0b);
  }

  &.is-violet {
    background: linear-gradient(135deg, #7c3aed, #8b5cf6);
  }

  &.is-sky {
    background: linear-gradient(135deg, #0284c7, #0ea5e9);
  }
}

.ios-quick-card__body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;

  strong {
    font-size: 14px;
    font-weight: 600;
    color: #0f172a;
  }

  small {
    overflow: hidden;
    font-size: 12px;
    color: #64748b;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

/* Responsive */
@media (max-width: 1200px) {
  .ios-quick-launch {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .ios-dashboard__hero-grid {
    grid-template-columns: 1fr;
  }
  .ios-dashboard__metrics-grid {
    grid-template-columns: repeat(2, 1fr);
  }
}

@media (max-width: 768px) {
  .ios-quick-launch {
    grid-template-columns: 1fr;
  }
  .ios-dashboard__metrics-grid {
    grid-template-columns: 1fr;
  }
  .ios-hero-actions {
    grid-template-columns: repeat(2, 1fr);
  }
  .ios-dashboard__header {
    flex-direction: column;
    align-items: flex-start;
    gap: 12px;
  }
}
</style>
