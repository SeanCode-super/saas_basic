<script setup lang="ts">
import { computed, nextTick, onUnmounted, reactive, ref, watch } from "vue";
import * as echarts from "echarts";
import { ElMessage, ElMessageBox } from "element-plus";
import { formatDateTime, formatEntityTableName, formatUserDisplay } from "@/utils/display-format";
import {
  createReSubtreeDepartment,
  createReTeamCoaching,
  decideReSubtreeApproval,
  delegateReSubtreeScope,
  dropReSubtreeOpportunities,
  getReSubtreeDossier,
  getReSubtreeFinanceLedger,
  getReSubtreeRiskAudit,
  listReSubtreeActivities,
  listReSubtreeApprovals,
  listReSubtreeOpportunities,
  listReSubtreePeers,
  offboardReSubtreeUser,
  reassignReSubtreeOpportunities,
  saveReSubtreePersonalTarget,
  transferReSubtreeUserDept,
  type ReOrgNodeItem,
  type ReSubtreeActivityRow,
  type ReSubtreeApprovalItem,
  type ReSubtreeFinanceLedger,
  type ReSubtreeOpportunityRow,
  type ReSubtreePeerOption,
  type ReSubtreePerformanceDossier,
  type ReSubtreePeriodType,
  type ReSubtreeRiskAudit
} from "@/api/modules/real-estate";
import { useAuthStore } from "@/stores/modules/auth";
import { formatExactMoney } from "@/utils/re-money";
import ReAiDealCopilotDrawer from "./ReAiDealCopilotDrawer.vue";
import ReAiProposalDialog from "./ReAiProposalDialog.vue";

const props = defineProps<{
  modelValue: boolean;
  targetType: "DEPT" | "USER";
  targetId?: number;
  targetName?: string;
  orgNodes: ReOrgNodeItem[];
  defaultPeriodMonth?: string;
  initialPeriodType?: ReSubtreePeriodType;
  initialCustomRange?: [string, string];
}>();

const emit = defineEmits<{
  (e: "update:modelValue", val: boolean): void;
  (e: "changed"): void;
}>();

const authStore = useAuthStore();
const canTeam = computed(() => authStore.hasPermission("biz_real_estate:team"));

const visible = computed({
  get: () => props.modelValue,
  set: (v: boolean) => emit("update:modelValue", v)
});

type DrawerTab =
  | "dossier"
  | "approvals"
  | "opportunities"
  | "finance"
  | "activities"
  | "risk"
  | "target_coach"
  | "hr_scope"
  | "sub_org";

const activeTab = ref<DrawerTab>("dossier");
const periodType = ref<ReSubtreePeriodType>("MONTH");
const customRange = ref<[string, string]>(["", ""]);

const loadingDossier = ref(false);
const loadingApprovals = ref(false);
const loadingOpps = ref(false);
const loadingFinance = ref(false);
const loadingActivities = ref(false);
const loadingRisk = ref(false);
const actionBusy = ref(false);

const dossier = ref<ReSubtreePerformanceDossier | null>(null);
const approvals = ref<ReSubtreeApprovalItem[]>([]);
const opportunities = ref<ReSubtreeOpportunityRow[]>([]);
const overdueOnly = ref(false);
const selectedOppIds = ref<number[]>([]);
const financeLedger = ref<ReSubtreeFinanceLedger | null>(null);
const financeSubTab = ref<"overdue" | "receipts" | "commissions">("overdue");
const activities = ref<ReSubtreeActivityRow[]>([]);
const riskAudit = ref<ReSubtreeRiskAudit | null>(null);
const peers = ref<ReSubtreePeerOption[]>([]);

// 商机批量改派
const reassignTargetUserId = ref<number | undefined>(undefined);
const reassignReason = ref("");

// AI 签单副驾驶 & 专属方案联动
const copilotVisible = ref(false);
const copilotOppId = ref<number | null>(null);
const copilotOppTitle = ref("");
const proposalVisible = ref(false);
const proposalOppId = ref<number | null>(null);
const proposalOppTitle = ref("");

// 个人月度目标直调 + 陪访辅导
const personalTargetForm = reactive({
  periodMonth: props.defaultPeriodMonth || new Date().toISOString().slice(0, 7),
  signedAmount: 3000000,
  signedUnits: 2,
  visitTarget: 15
});

const coachForm = reactive({
  title: "",
  dueDate: new Date(Date.now() + 86400_000).toISOString().slice(0, 10)
});

// 调岗 + 离职一键全量交接 + 四维权限下放
const transferForm = reactive({
  targetDeptId: undefined as number | undefined,
  reason: ""
});

const offboardForm = reactive({
  successorUserId: undefined as number | undefined,
  disableAccount: true,
  reason: ""
});

const scopeForm = reactive({
  legalEntitiesText: "",
  maxDiscountPct: 95 as number | undefined,
  enableDiscountLimit: true,
  subtreeAdminFlag: false,
  remark: ""
});

// 下级组织新建
const newDeptName = ref("");

// ECharts 实例
const trendChartRef = ref<HTMLElement | null>(null);
let trendChart: echarts.ECharts | null = null;

const periodOptions: Array<{ label: string; value: ReSubtreePeriodType }> = [
  { label: "今日", value: "DAY" },
  { label: "本周", value: "WEEK" },
  { label: "本月", value: "MONTH" },
  { label: "本季", value: "QUARTER" },
  { label: "本年", value: "YEAR" },
  { label: "自定义", value: "CUSTOM" }
];

const drawerTitle = computed(() => {
  const roleLabel = props.targetType === "USER" ? "员工穿透管理" : "组织穿透管理";
  const name = dossier.value?.targetName || props.targetName || (props.targetType === "DEPT" ? "管辖范围" : "成员");
  return `${roleLabel} · ${name}`;
});

const directChildDepts = computed(() => {
  if (props.targetType !== "DEPT") return [];
  const pid = props.targetId ?? null;
  return props.orgNodes.filter((n) => (pid == null ? !n.parentId : n.parentId === pid));
});

const effectiveRatePct = computed(() => {
  if (!activities.value.length) return 0;
  const eff = activities.value.filter((a) => a.effective).length;
  return Math.round((eff * 1000) / activities.value.length) / 10;
});

const eligibleSuccessors = computed(() =>
  peers.value.filter((p) => !(props.targetType === "USER" && p.userId === props.targetId))
);

function buildScopeParams() {
  const base: {
    deptId?: number;
    userId?: number;
    periodType: ReSubtreePeriodType;
    startDate?: string;
    endDate?: string;
  } = {
    periodType: periodType.value
  };
  if (props.targetType === "USER" && props.targetId) {
    base.userId = props.targetId;
  } else if (props.targetType === "DEPT" && props.targetId) {
    base.deptId = props.targetId;
  }
  if (periodType.value === "CUSTOM" && customRange.value?.[0] && customRange.value?.[1]) {
    base.startDate = customRange.value[0];
    base.endDate = customRange.value[1];
  }
  return base;
}

function formatDelta(val?: number | null) {
  const n = Number(val ?? 0);
  if (n > 0) return `↑ +${n}%`;
  if (n < 0) return `↓ ${n}%`;
  return "持平 0%";
}

function deltaClass(val?: number | null) {
  const n = Number(val ?? 0);
  if (n > 0) return "up";
  if (n < 0) return "down";
  return "flat";
}

function approvalTypeLabel(t: string) {
  if (t === "QUOTE") return "特批折扣";
  if (t === "LEAVE") return "请假代班";
  if (t === "COOP") return "跨店联卖";
  return t;
}

async function loadDossier() {
  loadingDossier.value = true;
  try {
    dossier.value = await getReSubtreeDossier(buildScopeParams());
    if (dossier.value && props.targetType === "USER") {
      personalTargetForm.signedAmount = Number(dossier.value.kpis.targetAmount || 0);
    }
    await nextTick();
    renderTrendChart();
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "加载业绩透视失败");
  } finally {
    loadingDossier.value = false;
  }
}

async function loadApprovals() {
  loadingApprovals.value = true;
  try {
    const params: { deptId?: number; userId?: number } = {};
    if (props.targetType === "USER" && props.targetId) params.userId = props.targetId;
    else if (props.targetType === "DEPT" && props.targetId) params.deptId = props.targetId;
    approvals.value = await listReSubtreeApprovals(params);
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "加载待审批列表失败");
  } finally {
    loadingApprovals.value = false;
  }
}

async function loadOpportunities() {
  loadingOpps.value = true;
  try {
    const params: { deptId?: number; userId?: number; overdueOnly?: boolean } = {
      overdueOnly: overdueOnly.value
    };
    if (props.targetType === "USER" && props.targetId) params.userId = props.targetId;
    else if (props.targetType === "DEPT" && props.targetId) params.deptId = props.targetId;
    opportunities.value = await listReSubtreeOpportunities(params);
    selectedOppIds.value = [];
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "加载下级商机失败");
  } finally {
    loadingOpps.value = false;
  }
}

async function loadFinanceLedger() {
  loadingFinance.value = true;
  try {
    financeLedger.value = await getReSubtreeFinanceLedger(buildScopeParams());
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "加载回款与佣金账本失败");
  } finally {
    loadingFinance.value = false;
  }
}

async function loadActivities() {
  loadingActivities.value = true;
  try {
    activities.value = await listReSubtreeActivities(buildScopeParams());
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "加载跟进与带看记录失败");
  } finally {
    loadingActivities.value = false;
  }
}

async function loadRiskAudit() {
  loadingRisk.value = true;
  try {
    riskAudit.value = await getReSubtreeRiskAudit(buildScopeParams());
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "加载防飞单风控审计失败");
  } finally {
    loadingRisk.value = false;
  }
}

async function loadPeers() {
  try {
    peers.value = await listReSubtreePeers();
  } catch {
    peers.value = [];
  }
}

function renderTrendChart() {
  if (!trendChartRef.value || !dossier.value) return;
  if (!trendChart) {
    trendChart = echarts.init(trendChartRef.value);
  }
  const rows = dossier.value.trend || [];
  const labels = rows.map((r) => r.bucket);
  const gmvWan = rows.map((r) => Math.round((Number(r.signedGmv || 0) / 10000) * 100) / 100);
  const visits = rows.map((r) => Number(r.visitCount || 0));
  const followUps = rows.map((r) => Number(r.followUpCount || 0));

  trendChart.setOption({
    tooltip: { trigger: "axis" },
    legend: { data: ["签约额(万)", "带看量", "跟进数"], bottom: 0 },
    grid: { left: 48, right: 44, top: 24, bottom: 36 },
    xAxis: { type: "category", data: labels, axisLabel: { color: "#64748b", fontSize: 11 } },
    yAxis: [
      { type: "value", name: "万元", axisLabel: { color: "#64748b" }, splitLine: { lineStyle: { color: "#f1f5f9" } } },
      { type: "value", name: "次数", axisLabel: { color: "#64748b" }, splitLine: { show: false } }
    ],
    series: [
      {
        name: "签约额(万)",
        type: "bar",
        barMaxWidth: 26,
        itemStyle: { color: "#2563eb", borderRadius: [4, 4, 0, 0] },
        data: gmvWan
      },
      {
        name: "带看量",
        type: "line",
        yAxisIndex: 1,
        smooth: true,
        itemStyle: { color: "#16a34a" },
        data: visits
      },
      {
        name: "跟进数",
        type: "line",
        yAxisIndex: 1,
        smooth: true,
        itemStyle: { color: "#f59e0b" },
        data: followUps
      }
    ]
  });
  trendChart.resize();
}

function reloadActivePeriodTabs() {
  void loadDossier();
  if (activeTab.value === "activities") void loadActivities();
  if (activeTab.value === "finance") void loadFinanceLedger();
  if (activeTab.value === "risk") void loadRiskAudit();
}

function handlePeriodChange(val: string | number | boolean | undefined) {
  if (typeof val !== "string") return;
  const next = val as ReSubtreePeriodType;
  periodType.value = next;
  if (next !== "CUSTOM") {
    reloadActivePeriodTabs();
  }
}

function handleCustomRangeChange() {
  if (customRange.value?.[0] && customRange.value?.[1]) {
    reloadActivePeriodTabs();
  }
}

function exportDossierCsv() {
  if (!dossier.value) return;
  const d = dossier.value;
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const lines: string[] = [
    ["对象名称", "归属组织", "统计周期", "开始日期", "结束日期", "签约GMV(元)", "签约套数", "实收回款(元)", "带看量", "跟进次数", "目标达成率(%)"].map(esc).join(","),
    [
      d.targetName,
      d.deptName,
      d.periodLabel,
      d.startDate,
      d.endDate,
      d.kpis.signedGmv,
      d.kpis.signedOrders,
      d.kpis.cashReceived,
      d.kpis.periodVisits,
      d.kpis.followUpCount,
      d.kpis.achievementPct
    ].map(esc).join(","),
    "",
    ["单号", "项目", "房号", "置业顾问", "签约金额(元)", "签约时间"].map(esc).join(","),
    ...(d.recentDeals || []).map((row) =>
      [row.orderNo, row.projectName, row.unitLabel, row.ownerName, row.amount, row.signedAt].map(esc).join(",")
    )
  ];
  const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `业绩穿透报表_${d.targetName}_${d.startDate}_${d.endDate}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  ElMessage.success("已导出 Excel 可直接打开的 CSV 业绩报表");
}

async function handleDecideApproval(row: ReSubtreeApprovalItem, approved: boolean) {
  let comment = "";
  if (!approved) {
    try {
      const { value } = await ElMessageBox.prompt("请输入驳回原因（将记录在不可篡改审计链中）：", "驳回审批", {
        confirmButtonText: "确认驳回",
        cancelButtonText: "取消",
        inputPlaceholder: "如：折扣超底线 / 请先安排代班人"
      });
      comment = value || "";
    } catch {
      return;
    }
  }
  actionBusy.value = true;
  try {
    const res = await decideReSubtreeApproval({
      itemType: row.itemType,
      itemId: row.itemId,
      approved,
      comment: comment || undefined
    });
    ElMessage.success(res.message);
    await loadApprovals();
    emit("changed");
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "审批操作失败");
  } finally {
    actionBusy.value = false;
  }
}

function handleOppSelectionChange(rows: ReSubtreeOpportunityRow[]) {
  selectedOppIds.value = rows.map((r) => r.id);
}

async function handleBatchReassign() {
  if (!selectedOppIds.value.length) {
    ElMessage.warning("请先勾选需要改派的商机");
    return;
  }
  if (!reassignTargetUserId.value) {
    ElMessage.warning("请选择接收商机的同事");
    return;
  }
  actionBusy.value = true;
  try {
    const res = await reassignReSubtreeOpportunities({
      opportunityIds: selectedOppIds.value,
      targetUserId: reassignTargetUserId.value,
      reason: reassignReason.value.trim() || "上级穿透调度改派"
    });
    ElMessage.success(res.message);
    reassignReason.value = "";
    await Promise.all([loadOpportunities(), loadDossier()]);
    emit("changed");
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "商机改派失败");
  } finally {
    actionBusy.value = false;
  }
}

async function handleBatchDropPool() {
  if (!selectedOppIds.value.length) {
    ElMessage.warning("请先勾选需要退回公海的商机");
    return;
  }
  try {
    await ElMessageBox.confirm(
      `确认将选中的 ${selectedOppIds.value.length} 条商机强制退回公海池重新分配吗？`,
      "批量退回公海",
      { type: "warning", confirmButtonText: "确认退回", cancelButtonText: "取消" }
    );
  } catch {
    return;
  }
  actionBusy.value = true;
  try {
    const res = await dropReSubtreeOpportunities({
      opportunityIds: selectedOppIds.value,
      reason: "上级穿透核查退回公海"
    });
    ElMessage.success(res.message);
    await Promise.all([loadOpportunities(), loadDossier()]);
    emit("changed");
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "退回公海失败");
  } finally {
    actionBusy.value = false;
  }
}

function openAiCopilot(row: ReSubtreeOpportunityRow) {
  copilotOppId.value = row.id;
  copilotOppTitle.value = row.title;
  copilotVisible.value = true;
}

function openAiProposal(row: ReSubtreeOpportunityRow) {
  proposalOppId.value = row.id;
  proposalOppTitle.value = row.title;
  proposalVisible.value = true;
}

async function handleSavePersonalTarget() {
  if (props.targetType !== "USER" || !props.targetId) return;
  actionBusy.value = true;
  try {
    const res = await saveReSubtreePersonalTarget({
      ownerUserId: props.targetId,
      periodMonth: personalTargetForm.periodMonth,
      signedAmount: Number(personalTargetForm.signedAmount || 0),
      signedUnits: Number(personalTargetForm.signedUnits || 0),
      visitTarget: Number(personalTargetForm.visitTarget || 0)
    });
    ElMessage.success(res.message);
    await loadDossier();
    emit("changed");
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "保存个人目标失败");
  } finally {
    actionBusy.value = false;
  }
}

async function handleSubmitCoach() {
  if (props.targetType !== "USER" || !props.targetId) return;
  if (!coachForm.title.trim()) {
    ElMessage.warning("请填写陪访或辅导内容");
    return;
  }
  actionBusy.value = true;
  try {
    await createReTeamCoaching({
      ownerUserId: props.targetId,
      title: coachForm.title.trim(),
      dueDate: coachForm.dueDate
    });
    ElMessage.success("陪访辅导任务已直达该员工工作台");
    coachForm.title = "";
    emit("changed");
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "下发辅导失败");
  } finally {
    actionBusy.value = false;
  }
}

async function handleTransferDept() {
  if (props.targetType !== "USER" || !props.targetId) return;
  if (!transferForm.targetDeptId) {
    ElMessage.warning("请选择目标部门");
    return;
  }
  actionBusy.value = true;
  try {
    const res = await transferReSubtreeUserDept({
      userId: props.targetId,
      targetDeptId: transferForm.targetDeptId,
      reason: transferForm.reason.trim() || undefined
    });
    ElMessage.success(res.message);
    transferForm.reason = "";
    await loadDossier();
    emit("changed");
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "调岗失败");
  } finally {
    actionBusy.value = false;
  }
}

async function handleOffboardHandover() {
  if (props.targetType !== "USER" || !props.targetId) return;
  if (!offboardForm.successorUserId) {
    ElMessage.warning("请先选择接任全部客户的同事");
    return;
  }
  const successor = peers.value.find((p) => p.userId === offboardForm.successorUserId);
  try {
    await ElMessageBox.confirm(
      `即将把「${dossier.value?.targetName || props.targetName}」名下全部活跃商机、未完成带看与工作计划整体移交给「${successor?.userName || "接任人"}」${
        offboardForm.disableAccount ? "，并立即冻结停用原员工账号" : ""
      }。该操作会写入不可篡改审计链，确认继续吗？`,
      "离职/停用一键全量交接确认",
      { type: "warning", confirmButtonText: "确认执行全量交接", cancelButtonText: "取消" }
    );
  } catch {
    return;
  }
  actionBusy.value = true;
  try {
    const res = await offboardReSubtreeUser({
      userId: props.targetId,
      successorUserId: offboardForm.successorUserId,
      disableAccount: offboardForm.disableAccount,
      reason: offboardForm.reason.trim() || "离职全量防飞单交接"
    });
    ElMessage.success(res.message);
    offboardForm.reason = "";
    await Promise.all([loadDossier(), loadOpportunities()]);
    emit("changed");
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "全量交接失败");
  } finally {
    actionBusy.value = false;
  }
}

async function handleDelegateScope() {
  if (!props.targetId) {
    ElMessage.warning("请先选择具体的下级部门或员工后再配置四维授权");
    return;
  }
  actionBusy.value = true;
  try {
    const legalEntities = scopeForm.legalEntitiesText
      .split(/[,，\n]/)
      .map((s) => s.trim())
      .filter(Boolean);
    const res = await delegateReSubtreeScope({
      subjectType: props.targetType,
      subjectId: props.targetId,
      legalEntities,
      maxDiscountPct: scopeForm.enableDiscountLimit ? scopeForm.maxDiscountPct ?? null : null,
      subtreeAdminFlag: scopeForm.subtreeAdminFlag,
      remark: scopeForm.remark.trim() || undefined
    });
    ElMessage.success(res.message);
    emit("changed");
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "权限下放失败");
  } finally {
    actionBusy.value = false;
  }
}

async function handleCreateSubDept() {
  if (props.targetType !== "DEPT" || !props.targetId) {
    ElMessage.warning("请先在左侧组织树选择一个具体的上级部门节点");
    return;
  }
  if (!newDeptName.value.trim()) {
    ElMessage.warning("请输入新建下级组织名称");
    return;
  }
  actionBusy.value = true;
  try {
    const res = await createReSubtreeDepartment({
      parentDeptId: props.targetId,
      deptName: newDeptName.value.trim()
    });
    ElMessage.success(res.message);
    newDeptName.value = "";
    emit("changed");
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "新建下级组织失败");
  } finally {
    actionBusy.value = false;
  }
}

watch(
  () => [props.modelValue, props.targetType, props.targetId],
  async ([open]) => {
    if (!open) return;
    activeTab.value = "dossier";
    if (props.initialPeriodType) {
      periodType.value = props.initialPeriodType;
    }
    if (props.initialCustomRange?.[0] && props.initialCustomRange?.[1]) {
      customRange.value = [props.initialCustomRange[0], props.initialCustomRange[1]];
    }
    if (props.defaultPeriodMonth) {
      personalTargetForm.periodMonth = props.defaultPeriodMonth;
    }
    coachForm.title =
      props.targetType === "USER" && props.targetName
        ? `重点客户陪访与成交复盘（${props.targetName}）`
        : "";
    await Promise.all([loadDossier(), loadApprovals(), loadPeers()]);
  }
);

watch(activeTab, async (tab) => {
  if (!props.modelValue) return;
  if (tab === "dossier") {
    await nextTick();
    renderTrendChart();
  } else if (tab === "approvals") {
    await loadApprovals();
  } else if (tab === "opportunities") {
    await loadOpportunities();
  } else if (tab === "finance") {
    await loadFinanceLedger();
  } else if (tab === "activities") {
    await loadActivities();
  } else if (tab === "risk") {
    await loadRiskAudit();
  }
});

watch(overdueOnly, () => {
  if (props.modelValue && activeTab.value === "opportunities") {
    void loadOpportunities();
  }
});

onUnmounted(() => {
  if (trendChart) {
    trendChart.dispose();
    trendChart = null;
  }
});
</script>

<template>
  <el-drawer
    v-model="visible"
    :title="drawerTitle"
    size="940px"
    destroy-on-close
    class="re-subtree-drawer"
  >
    <!-- 顶部多时段控制器 + 一键导出 -->
    <div class="re-period-bar">
      <div class="re-period-left">
        <el-tag :type="targetType === 'USER' ? 'success' : 'primary'" effect="dark" size="small">
          {{ targetType === "USER" ? "员工穿透" : "组织穿透" }}
        </el-tag>
        <span v-if="dossier?.deptName" class="re-muted">归属：{{ dossier.deptName }}</span>
        <span v-if="dossier" class="re-muted">周期：{{ dossier.startDate }} ~ {{ dossier.endDate }}</span>
      </div>
      <div class="re-period-right">
        <el-radio-group :model-value="periodType" size="small" @update:model-value="handlePeriodChange">
          <el-radio-button v-for="opt in periodOptions" :key="opt.value" :value="opt.value">
            {{ opt.label }}
          </el-radio-button>
        </el-radio-group>
        <el-date-picker
          v-if="periodType === 'CUSTOM'"
          v-model="customRange"
          type="daterange"
          size="small"
          value-format="YYYY-MM-DD"
          start-placeholder="开始日期"
          end-placeholder="结束日期"
          style="width: 220px"
          @change="handleCustomRangeChange"
        />
        <el-button size="small" type="success" plain :disabled="!dossier" @click="exportDossierCsv">
          导出 CSV 报表
        </el-button>
      </div>
    </div>

    <el-tabs v-model="activeTab" class="re-subtree-tabs">
      <!-- Tab 1: 多时段业绩透视（含环比增幅 + 趋势图 + 成交明细） -->
      <el-tab-pane label="业绩透视" name="dossier">
        <div v-loading="loadingDossier">
          <div v-if="dossier" class="re-kpi-grid">
            <div class="re-kpi-box">
              <div class="re-kpi-title">
                <span>时段签约总额</span>
                <span v-if="dossier.comparison" class="re-delta" :class="deltaClass(dossier.comparison.gmvDeltaPct)">
                  {{ formatDelta(dossier.comparison.gmvDeltaPct) }}
                </span>
              </div>
              <div class="re-kpi-num primary">{{ formatExactMoney(dossier.kpis.signedGmv) }}</div>
              <div class="re-muted">
                签约 {{ dossier.kpis.signedOrders }} 套 · 认购 {{ dossier.kpis.subscribedOrders }} 套
                <span v-if="dossier.comparison">（上期 {{ dossier.comparison.prevSignedOrders }} 套）</span>
              </div>
            </div>
            <div class="re-kpi-box">
              <div class="re-kpi-title">目标达成率</div>
              <div class="re-kpi-num" :class="dossier.kpis.achievementPct >= 80 ? 'success' : 'warning'">
                {{ dossier.kpis.achievementPct }}%
              </div>
              <div class="re-muted">基准目标 {{ formatExactMoney(dossier.kpis.targetAmount) }}</div>
            </div>
            <div class="re-kpi-box">
              <div class="re-kpi-title">
                <span>实收回款</span>
                <span v-if="dossier.comparison" class="re-delta" :class="deltaClass(dossier.comparison.cashDeltaPct)">
                  {{ formatDelta(dossier.comparison.cashDeltaPct) }}
                </span>
              </div>
              <div class="re-kpi-num">{{ formatExactMoney(dossier.kpis.cashReceived) }}</div>
              <div v-if="dossier.comparison" class="re-muted">上期 {{ formatExactMoney(dossier.comparison.prevCashReceived) }}</div>
            </div>
            <div class="re-kpi-box">
              <div class="re-kpi-title">
                <span>带看量 / 转化</span>
                <span v-if="dossier.comparison" class="re-delta" :class="deltaClass(dossier.comparison.visitsDeltaPct)">
                  {{ formatDelta(dossier.comparison.visitsDeltaPct) }}
                </span>
              </div>
              <div class="re-kpi-num">{{ dossier.kpis.periodVisits }}</div>
              <div class="re-muted">带看转签约 {{ dossier.kpis.conversionPct }}%</div>
            </div>
            <div class="re-kpi-box">
              <div class="re-kpi-title">时段新增商机</div>
              <div class="re-kpi-num">{{ dossier.kpis.newOpportunities }}</div>
              <div class="re-muted">当前在手活跃 {{ dossier.kpis.activeOpportunities }}</div>
            </div>
            <div class="re-kpi-box">
              <div class="re-kpi-title">
                <span>跟进勤奋度</span>
                <span v-if="dossier.comparison" class="re-delta" :class="deltaClass(dossier.comparison.followUpsDeltaPct)">
                  {{ formatDelta(dossier.comparison.followUpsDeltaPct) }}
                </span>
              </div>
              <div class="re-kpi-num">{{ dossier.kpis.followUpCount }}</div>
              <div class="re-muted">有效沟通 {{ dossier.kpis.effectiveFollowUps }} 次</div>
            </div>
            <div class="re-kpi-box">
              <div class="re-kpi-title">逾期预警客户</div>
              <div class="re-kpi-num danger">{{ dossier.kpis.overdueOpportunities }}</div>
              <div class="re-muted">切至「商机管理」可批量改派</div>
            </div>
            <div class="re-kpi-box">
              <div class="re-kpi-title">环比参照周期</div>
              <div class="re-kpi-num" style="font-size: 13px">
                {{ dossier.comparison?.prevPeriodLabel || dossier.periodLabel }}
              </div>
              <div v-if="dossier.comparison" class="re-muted">
                上期签约 {{ formatExactMoney(dossier.comparison.prevSignedGmv) }}
              </div>
            </div>
          </div>

          <el-card shadow="never" style="margin-bottom: 12px">
            <template #header>
              <div class="re-flex-between">
                <strong>业绩与带看/跟进趋势（按{{ periodType === "YEAR" || periodType === "QUARTER" ? "月" : "日" }}聚合）</strong>
                <el-button size="small" link type="primary" @click="loadDossier">刷新数据</el-button>
              </div>
            </template>
            <div ref="trendChartRef" class="re-trend-chart" />
          </el-card>

          <el-card shadow="never">
            <template #header>
              <strong>时段真实成交明细（{{ dossier?.recentDeals?.length || 0 }} 笔）</strong>
            </template>
            <el-table :data="dossier?.recentDeals || []" size="small" border max-height="240">
              <el-table-column prop="orderNo" label="单号" width="145" />
              <el-table-column prop="projectName" label="项目" min-width="110" />
              <el-table-column prop="unitLabel" label="房号" min-width="110" />
              <el-table-column prop="ownerName" label="置业顾问" width="95" />
              <el-table-column label="签约金额" width="125">
                <template #default="{ row }"><strong>{{ formatExactMoney(row.amount) }}</strong></template>
              </el-table-column>
              <el-table-column prop="signedAt" label="签约时间" width="150" />
            </el-table>
          </el-card>
        </div>
      </el-tab-pane>

      <!-- Tab 2: 待我直批（特批折扣/请假代班/跨店联卖一键直批） -->
      <el-tab-pane name="approvals">
        <template #label>
          <span>
            待批事项
            <el-badge v-if="approvals.length > 0" :value="approvals.length" type="danger" style="margin-left: 4px" />
          </span>
        </template>
        <div class="re-flex-between" style="justify-content: flex-end; margin-bottom: 10px">
          <el-button size="small" @click="loadApprovals">刷新待批</el-button>
        </div>
        <el-table v-loading="loadingApprovals" :data="approvals" size="small" border max-height="480">
          <el-table-column label="类型" width="95">
            <template #default="{ row }">
              <el-tag
                size="small"
                :type="row.itemType === 'QUOTE' ? 'danger' : row.itemType === 'LEAVE' ? 'warning' : 'primary'"
              >
                {{ approvalTypeLabel(row.itemType) }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="title" label="审批事项" min-width="175" show-overflow-tooltip />
          <el-table-column prop="applicantName" label="申请人" width="90" />
          <el-table-column prop="summary" label="详情摘要" min-width="190" show-overflow-tooltip />
          <el-table-column prop="createdAt" label="提交时间" min-width="148">
            <template #default="{ row }">{{ formatDateTime(row.createdAt, false) }}</template>
          </el-table-column>
          <el-table-column v-if="canTeam" label="一键直批" width="140" fixed="right">
            <template #default="{ row }">
              <el-button size="small" type="success" link :loading="actionBusy" @click="handleDecideApproval(row, true)">
                同意
              </el-button>
              <el-button size="small" type="danger" link :loading="actionBusy" @click="handleDecideApproval(row, false)">
                驳回
              </el-button>
            </template>
          </el-table-column>
        </el-table>
        <el-empty v-if="!loadingApprovals && !approvals.length" :image-size="64" description="当前范围内暂无待审批事项" />
      </el-tab-pane>

      <!-- Tab 3: 商机监控与一键改派/救单 -->
      <el-tab-pane label="商机管理" name="opportunities">
        <div class="re-opp-toolbar">
          <div class="re-flex-left">
            <el-switch v-model="overdueOnly" active-text="仅看逾期未跟进" />
            <el-tag size="small" type="info">共 {{ opportunities.length }} 条在手商机</el-tag>
          </div>
          <div v-if="canTeam" class="re-flex-left">
            <el-select
              v-model="reassignTargetUserId"
              placeholder="改派给子树同事"
              size="small"
              filterable
              style="width: 175px"
            >
              <el-option
                v-for="p in peers"
                :key="p.userId"
                :label="`${p.userName}（${p.deptName}）`"
                :value="p.userId"
              />
            </el-select>
            <el-input
              v-model="reassignReason"
              size="small"
              placeholder="改派原因（选填）"
              style="width: 140px"
            />
            <el-button
              size="small"
              type="primary"
              :disabled="!selectedOppIds.length"
              :loading="actionBusy"
              @click="handleBatchReassign"
            >
              批量改派 ({{ selectedOppIds.length }})
            </el-button>
            <el-button
              size="small"
              type="danger"
              plain
              :disabled="!selectedOppIds.length"
              :loading="actionBusy"
              @click="handleBatchDropPool"
            >
              退回公海
            </el-button>
          </div>
        </div>

        <el-table
          v-loading="loadingOpps"
          :data="opportunities"
          size="small"
          border
          max-height="460"
          @selection-change="handleOppSelectionChange"
        >
          <el-table-column v-if="canTeam" type="selection" width="42" />
          <el-table-column prop="title" label="商机 / 客户" min-width="150" show-overflow-tooltip />
          <el-table-column prop="ownerUserName" label="归属顾问" width="90" />
          <el-table-column prop="stage" label="阶段" width="90" />
          <el-table-column label="状态" width="85">
            <template #default="{ row }">
              <el-tag :type="row.overdue ? 'danger' : 'success'" size="small">
                {{ row.overdue ? "已逾期" : "正常" }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="nextActionDueAt" label="下次跟进截止" min-width="148">
            <template #default="{ row }">{{ formatDateTime(row.nextActionDueAt, false) }}</template>
          </el-table-column>
          <el-table-column label="AI 跟进建议" width="155" fixed="right">
            <template #default="{ row }">
              <el-button size="small" link type="primary" @click="openAiCopilot(row)">AI 副驾驶</el-button>
              <el-button size="small" link type="success" @click="openAiProposal(row)">AI 方案</el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <!-- Tab 4: 回款与佣金账本穿透 -->
      <el-tab-pane label="回款佣金" name="finance">
        <div v-loading="loadingFinance">
          <div v-if="financeLedger" class="re-kpi-grid re-kpi-5">
            <div class="re-kpi-box">
              <div class="re-kpi-title">时段实收回款</div>
              <div class="re-kpi-num primary">{{ formatExactMoney(financeLedger.confirmedCash) }}</div>
            </div>
            <div class="re-kpi-box">
              <div class="re-kpi-title">当前逾期未回款</div>
              <div class="re-kpi-num danger">{{ formatExactMoney(financeLedger.overdueReceivable) }}</div>
              <div class="re-muted">共 {{ financeLedger.overdueScheduleCount }} 笔逾期分期</div>
            </div>
            <div class="re-kpi-box">
              <div class="re-kpi-title">时段计提佣金</div>
              <div class="re-kpi-num">{{ formatExactMoney(financeLedger.accruedCommission) }}</div>
            </div>
            <div class="re-kpi-box">
              <div class="re-kpi-title">已发放佣金</div>
              <div class="re-kpi-num success">{{ formatExactMoney(financeLedger.paidCommission) }}</div>
            </div>
            <div class="re-kpi-box">
              <div class="re-kpi-title">冲回扣减佣金</div>
              <div class="re-kpi-num warning">{{ formatExactMoney(financeLedger.clawbackCommission) }}</div>
            </div>
          </div>

          <div class="re-flex-between" style="margin-bottom: 10px">
            <el-radio-group v-model="financeSubTab" size="small">
              <el-radio-button value="overdue">
                逾期未回款 ({{ financeLedger?.overdueSchedules?.length || 0 }})
              </el-radio-button>
              <el-radio-button value="receipts">
                时段实收回款 ({{ financeLedger?.receipts?.length || 0 }})
              </el-radio-button>
              <el-radio-button value="commissions">
                佣金计提与冲回 ({{ financeLedger?.commissions?.length || 0 }})
              </el-radio-button>
            </el-radio-group>
            <el-button size="small" @click="loadFinanceLedger">刷新账本</el-button>
          </div>

          <el-table
            v-if="financeSubTab === 'overdue'"
            :data="financeLedger?.overdueSchedules || []"
            size="small"
            border
            max-height="380"
          >
            <el-table-column prop="orderNo" label="成交单号" width="140" />
            <el-table-column prop="projectName" label="项目" min-width="110" />
            <el-table-column prop="ownerName" label="责任顾问" width="90" />
            <el-table-column prop="phaseKind" label="款项期次" width="95" />
            <el-table-column label="未收逾期额" width="125">
              <template #default="{ row }"><strong class="re-danger-text">{{ formatExactMoney(row.unpaidAmount) }}</strong></template>
            </el-table-column>
            <el-table-column prop="dueDate" label="应收日期" width="105" />
            <el-table-column label="逾期天数" width="95">
              <template #default="{ row }">
                <el-tag type="danger" size="small">逾期 {{ row.overdueDays }} 天</el-tag>
              </template>
            </el-table-column>
          </el-table>

          <el-table
            v-else-if="financeSubTab === 'receipts'"
            :data="financeLedger?.receipts || []"
            size="small"
            border
            max-height="380"
          >
            <el-table-column prop="orderNo" label="成交单号" width="140" />
            <el-table-column prop="projectName" label="项目" min-width="110" />
            <el-table-column prop="ownerName" label="置业顾问" width="90" />
            <el-table-column prop="receiptKind" label="收款性质" width="130" />
            <el-table-column label="实收金额" width="125">
              <template #default="{ row }"><strong>{{ formatExactMoney(row.amount) }}</strong></template>
            </el-table-column>
            <el-table-column prop="voucherNo" label="凭证号" width="120" />
            <el-table-column prop="receivedAt" label="到账时间" width="145" />
          </el-table>

          <el-table
            v-else
            :data="financeLedger?.commissions || []"
            size="small"
            border
            max-height="380"
          >
            <el-table-column prop="orderNo" label="成交单号" width="135" />
            <el-table-column prop="projectName" label="项目" min-width="105" />
            <el-table-column prop="beneficiaryName" label="分佣人" width="85" />
            <el-table-column prop="contributionRole" label="贡献角色" width="95" />
            <el-table-column label="佣金金额" width="120">
              <template #default="{ row }">
                <span :class="row.commissionAmount < 0 ? 're-danger-text' : 're-success-text'">
                  {{ formatExactMoney(row.commissionAmount) }}
                </span>
              </template>
            </el-table-column>
            <el-table-column prop="settlementMonth" label="结算月" width="90" />
            <el-table-column prop="settlementStatus" label="状态" width="95" />
          </el-table>
        </div>
      </el-tab-pane>

      <!-- Tab 5: 带看与跟进勤奋度审计 -->
      <el-tab-pane label="跟进带看" name="activities">
        <div class="re-flex-between" style="margin-bottom: 10px">
          <div>
            <el-tag size="small" type="primary">时段共 {{ activities.length }} 条动作记录</el-tag>
            <el-tag size="small" type="success" style="margin-left: 8px">有效沟通占比 {{ effectiveRatePct }}%</el-tag>
          </div>
          <el-button size="small" @click="loadActivities">刷新流水</el-button>
        </div>
        <el-table v-loading="loadingActivities" :data="activities" size="small" border max-height="480">
          <el-table-column label="类型" width="76">
            <template #default="{ row }">
              <el-tag :type="row.kind === 'VISIT' ? 'success' : 'primary'" size="small">
                {{ row.kind === "VISIT" ? "带看" : "跟进" }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="occurredAt" label="时间" min-width="148">
            <template #default="{ row }">{{ formatDateTime(row.occurredAt, false) }}</template>
          </el-table-column>
          <el-table-column prop="operatorName" label="执行人" width="90" />
          <el-table-column prop="opportunityTitle" label="关联商机" min-width="135" show-overflow-tooltip />
          <el-table-column prop="summary" label="沟通/带看摘要" min-width="190" show-overflow-tooltip />
          <el-table-column label="有效性" width="76">
            <template #default="{ row }">
              <el-tag :type="row.effective ? 'success' : 'info'" size="small">
                {{ row.effective ? "有效" : "一般" }}
              </el-tag>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <!-- Tab 6: 防飞单风控与合规审计轨迹 -->
      <el-tab-pane label="风控审计" name="risk">
        <div v-loading="loadingRisk">
          <div v-if="riskAudit" class="re-kpi-grid">
            <div class="re-kpi-box">
              <div class="re-kpi-title">时段审计记录总数</div>
              <div class="re-kpi-num">{{ riskAudit.totalEvents }}</div>
            </div>
            <div class="re-kpi-box">
              <div class="re-kpi-title">明文查号 / 导出</div>
              <div class="re-kpi-num" :class="riskAudit.phoneRevealCount > 10 ? 'danger' : 'warning'">
                {{ riskAudit.phoneRevealCount }}
              </div>
              <div class="re-muted">高频查号重点防飞单</div>
            </div>
            <div class="re-kpi-box">
              <div class="re-kpi-title">退公海 / 改派 / 交接</div>
              <div class="re-kpi-num primary">{{ riskAudit.poolDropCount }}</div>
            </div>
            <div class="re-kpi-box">
              <div class="re-kpi-title">调价 / 折扣异动</div>
              <div class="re-kpi-num warning">{{ riskAudit.priceChangeCount }}</div>
            </div>
          </div>

          <div class="re-flex-between" style="justify-content: flex-end; margin-bottom: 10px">
            <el-button size="small" @click="loadRiskAudit">刷新审计</el-button>
          </div>

          <el-table :data="riskAudit?.events || []" size="small" border max-height="410">
            <el-table-column label="风险级" width="76">
              <template #default="{ row }">
                <el-tag
                  size="small"
                  :type="row.riskLevel === 'HIGH' ? 'danger' : row.riskLevel === 'MEDIUM' ? 'warning' : 'info'"
                >
                  {{ row.riskLevel === "HIGH" ? "高危" : row.riskLevel === "MEDIUM" ? "中危" : "常规" }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="createdAt" label="时间" min-width="148">
              <template #default="{ row }">{{ formatDateTime(row.createdAt, false) }}</template>
            </el-table-column>
            <el-table-column prop="actorUserName" label="操作人" min-width="96">
              <template #default="{ row }">{{ formatUserDisplay(row.actorUserName) }}</template>
            </el-table-column>
            <el-table-column prop="actionLabel" label="动作类型" min-width="135" />
            <el-table-column prop="targetType" label="对象类型" min-width="115">
              <template #default="{ row }">{{ formatEntityTableName(row.targetType) }}</template>
            </el-table-column>
            <el-table-column prop="detailSummary" label="审计留痕摘要" min-width="200" show-overflow-tooltip />
          </el-table>
        </div>
      </el-tab-pane>

      <!-- Tab 7: 个人目标直调与陪访辅导 -->
      <el-tab-pane v-if="canTeam" label="目标辅导" name="target_coach">
        <template v-if="targetType === 'USER'">
          <el-row :gutter="14">
            <el-col :span="12">
              <el-card shadow="never">
                <template #header><strong>个人月度业绩目标直调</strong></template>
                <el-form label-position="top" size="small">
                  <el-form-item label="考核月份">
                    <el-date-picker
                      v-model="personalTargetForm.periodMonth"
                      type="month"
                      value-format="YYYY-MM"
                      :clearable="false"
                      style="width: 100%"
                    />
                  </el-form-item>
                  <el-form-item label="签约金额目标（元）">
                    <el-input-number
                      v-model="personalTargetForm.signedAmount"
                      :min="0"
                      :step="500000"
                      style="width: 100%"
                    />
                  </el-form-item>
                  <el-form-item label="签约套数目标">
                    <el-input-number v-model="personalTargetForm.signedUnits" :min="0" style="width: 100%" />
                  </el-form-item>
                  <el-form-item label="月度带看目标">
                    <el-input-number v-model="personalTargetForm.visitTarget" :min="0" style="width: 100%" />
                  </el-form-item>
                  <el-button type="primary" :loading="actionBusy" @click="handleSavePersonalTarget">
                    保存个人月度目标
                  </el-button>
                </el-form>
              </el-card>
            </el-col>
            <el-col :span="12">
              <el-card shadow="never">
                <template #header><strong>一键下发陪访 / 谈单辅导任务</strong></template>
                <el-form label-position="top" size="small">
                  <el-form-item label="辅导 / 陪访具体事项">
                    <el-input
                      v-model="coachForm.title"
                      type="textarea"
                      :rows="3"
                      placeholder="如：本周六下午 2 点陪同复看 17 栋 1203，重点攻坚总价与车位方案"
                    />
                  </el-form-item>
                  <el-form-item label="计划完成日期">
                    <el-date-picker
                      v-model="coachForm.dueDate"
                      type="date"
                      value-format="YYYY-MM-DD"
                      style="width: 100%"
                    />
                  </el-form-item>
                  <el-button type="success" :loading="actionBusy" @click="handleSubmitCoach">
                    直发至员工工作台
                  </el-button>
                </el-form>
              </el-card>
            </el-col>
          </el-row>
        </template>
        <el-alert
          v-else
          type="info"
          show-icon
          :closable="false"
          title="组织级视角：请使用指挥台「拆解下发月度目标」，或点击成员「穿透管理」调整个人指标"
        />
      </el-tab-pane>

      <!-- Tab 8: 调岗、离职全量交接与四维权限下放 -->
      <el-tab-pane v-if="canTeam" label="人事权限" name="hr_scope">
        <el-row :gutter="14">
          <el-col v-if="targetType === 'USER'" :span="11">
            <el-card shadow="never" style="margin-bottom: 12px">
              <template #header><strong>子树内一键调岗（部门调整）</strong></template>
              <el-form label-position="top" size="small">
                <el-form-item label="当前所属组织">
                  <el-input :model-value="dossier?.deptName || '未分配'" disabled />
                </el-form-item>
                <el-form-item label="调入目标组织（仅限管辖子树）" required>
                  <el-select v-model="transferForm.targetDeptId" filterable placeholder="选择目标门店/小组" style="width: 100%">
                    <el-option
                      v-for="node in orgNodes"
                      :key="node.id"
                      :label="`${node.deptName}（${node.memberCount}人）`"
                      :value="node.id"
                    />
                  </el-select>
                </el-form-item>
                <el-form-item label="调岗备注">
                  <el-input v-model="transferForm.reason" placeholder="如：支援新开盘项目案场" />
                </el-form-item>
                <el-button type="primary" :loading="actionBusy" @click="handleTransferDept">确认调岗</el-button>
              </el-form>
            </el-card>

            <!-- 离职 / 停用一键全量交接（防飞单兜底） -->
            <el-card shadow="never" class="re-danger-card">
              <template #header><strong class="re-danger-text">离职 / 停用一键全量交接（防飞单防丢客）</strong></template>
              <el-form label-position="top" size="small">
                <el-form-item label="选择接任同事（整包移交商机 + 待带看 + 工作计划）" required>
                  <el-select
                    v-model="offboardForm.successorUserId"
                    filterable
                    placeholder="选择管辖子树内的接任人"
                    style="width: 100%"
                  >
                    <el-option
                      v-for="p in eligibleSuccessors"
                      :key="p.userId"
                      :label="`${p.userName}（${p.deptName}）`"
                      :value="p.userId"
                    />
                  </el-select>
                </el-form-item>
                <el-form-item label="账号冻结保护">
                  <el-switch v-model="offboardForm.disableAccount" active-text="同步停用原员工账号（立即禁止登录）" />
                </el-form-item>
                <el-form-item label="交接原因">
                  <el-input v-model="offboardForm.reason" placeholder="如：员工离职 / 长期休假防客户流失" />
                </el-form-item>
                <el-button type="danger" :loading="actionBusy" @click="handleOffboardHandover">
                  执行一键全量交接
                </el-button>
              </el-form>
            </el-card>
          </el-col>

          <el-col :span="targetType === 'USER' ? 13 : 24">
            <el-card shadow="never">
              <template #header>
                <strong>四维管理权限下放（{{ targetType === "USER" ? "授予该员工" : "授予该部门" }}）</strong>
              </template>
              <el-form label-position="top" size="small">
                <el-form-item label="授权签约法人主体（多个用逗号分隔，留空不限）">
                  <el-input v-model="scopeForm.legalEntitiesText" placeholder="如：华东置业有限公司, 城南开发公司" />
                </el-form-item>
                <el-form-item label="折扣审批底线（%，如 95 代表最低可批 95 折）">
                  <div class="re-flex-left">
                    <el-switch v-model="scopeForm.enableDiscountLimit" active-text="启用底线" />
                    <el-input-number
                      v-if="scopeForm.enableDiscountLimit"
                      v-model="scopeForm.maxDiscountPct"
                      :min="50"
                      :max="100"
                      :precision="2"
                      :step="0.5"
                    />
                  </div>
                </el-form-item>
                <el-form-item label="授予子树子管理员身份（允许其继续穿透管理下级组织与成员）">
                  <el-switch v-model="scopeForm.subtreeAdminFlag" active-text="开启下级穿透管理权" />
                </el-form-item>
                <el-form-item label="授权说明">
                  <el-input v-model="scopeForm.remark" placeholder="如：授权为城西片区负责人，负责 3 家门店" />
                </el-form-item>
                <el-button type="primary" :loading="actionBusy" @click="handleDelegateScope">
                  保存四维授权规则
                </el-button>
              </el-form>
            </el-card>
          </el-col>
        </el-row>
      </el-tab-pane>

      <!-- Tab 9: 下级组织架构新建（仅 DEPT 模式） -->
      <el-tab-pane v-if="canTeam && targetType === 'DEPT'" label="下级组织" name="sub_org">
        <el-card shadow="never" style="margin-bottom: 12px">
          <template #header>
            <strong>在「{{ dossier?.targetName || targetName || "当前节点" }}」下新建子组织 / 门店 / 销售小组</strong>
          </template>
          <div class="re-flex-left">
            <el-input
              v-model="newDeptName"
              placeholder="输入新子组织名称，如：玉带湾案场三组 / 城南旗舰店"
              style="width: 340px"
              @keyup.enter="handleCreateSubDept"
            />
            <el-button type="primary" :loading="actionBusy" @click="handleCreateSubDept">立即创建</el-button>
          </div>
          <div class="re-muted" style="margin-top: 8px">
            支持无限层级建树（集团 / 区域 / 城市 / 门店 / 案场小组），创建后立即生效并自动归属当前管辖子树。
          </div>
        </el-card>

        <el-card shadow="never">
          <template #header><strong>当前直属下级组织（{{ directChildDepts.length }} 个）</strong></template>
          <el-table :data="directChildDepts" size="small" border>
            <el-table-column prop="deptName" label="组织名称" min-width="180" />
            <el-table-column prop="deptCode" label="组织编码" width="160" />
            <el-table-column prop="memberCount" label="在编人数" width="100" />
          </el-table>
        </el-card>
      </el-tab-pane>
    </el-tabs>

    <!-- AI 签单副驾驶 & 专属方案嵌套联动 -->
    <ReAiDealCopilotDrawer
      v-model="copilotVisible"
      :opportunity-id="copilotOppId"
      :opportunity-title="copilotOppTitle"
    />
    <ReAiProposalDialog
      v-model="proposalVisible"
      :opportunity-id="proposalOppId"
      :opportunity-title="proposalOppTitle"
    />
  </el-drawer>
</template>

<style scoped>
.re-period-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  padding: 10px 12px;
  margin-bottom: 12px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
}

.re-period-left,
.re-period-right,
.re-flex-left {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.re-flex-between {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}

.re-kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 10px;
  margin-bottom: 12px;
}

.re-kpi-grid.re-kpi-5 {
  grid-template-columns: repeat(5, 1fr);
}

.re-kpi-box {
  background: #fff;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 10px 12px;
}

.re-kpi-title {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 12px;
  color: #64748b;
  margin-bottom: 4px;
}

.re-delta {
  font-size: 11px;
  font-weight: 600;
  padding: 1px 5px;
  border-radius: 4px;
}

.re-delta.up {
  color: #15803d;
  background: #dcfce7;
}

.re-delta.down {
  color: #b91c1c;
  background: #fee2e2;
}

.re-delta.flat {
  color: #64748b;
  background: #f1f5f9;
}

.re-kpi-num {
  font-size: 18px;
  font-weight: 700;
  color: #0f172a;
  margin-bottom: 2px;
}

.re-kpi-num.primary { color: #2563eb; }
.re-kpi-num.success { color: #16a34a; }
.re-kpi-num.warning { color: #d97706; }
.re-kpi-num.danger { color: #dc2626; }

.re-danger-text {
  color: #dc2626;
}

.re-success-text {
  color: #16a34a;
  font-weight: 600;
}

.re-danger-card {
  border-color: #fecaca;
}

.re-trend-chart {
  width: 100%;
  height: 230px;
}

.re-opp-toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 10px;
}

.re-muted {
  color: #64748b;
  font-size: 12px;
}
</style>
