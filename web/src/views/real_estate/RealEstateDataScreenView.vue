<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import * as echarts from "echarts";
import { ElMessage } from "element-plus";
import {
  ArrowLeft,
  DataAnalysis,
  FullScreen,
  Lock,
  MagicStick,
  Moon,
  OfficeBuilding,
  Refresh,
  Sunny,
  TrendCharts,
  Trophy,
  UserFilled,
  Wallet
} from "@element-plus/icons-vue";
import {
  askReBusinessData,
  auditReCompliance,
  generateReExecutiveBrief,
  getReCockpitOrgTree,
  getReCockpitOverview,
  getReFinanceRisk,
  getReInventoryDiagnostics,
  getReSecurityGovernance,
  listReScopeGovernance,
  saveReScopeGovernance,
  type ReAiAskDataResult,
  type ReAiComplianceAuditResult,
  type ReAiExecutiveBrief,
  type ReCockpitOverview,
  type ReFinanceRisk,
  type ReInventoryDiagnostics,
  type ReOrgTreeResponse,
  type ReScopeGovernanceRow,
  type ReSecurityGovernance
} from "@/api/modules/real-estate";
import ReAiRoleplayDialog from "./ReAiRoleplayDialog.vue";
import ReMicroMotionBadge from "@/components/real_estate/ReMicroMotionBadge.vue";
import ReSparkline from "@/components/real_estate/ReSparkline.vue";
import { useSpringNumber } from "@/composables/useSpringNumber";
import { useAuthStore } from "@/stores/modules/auth";
import { formatExactMoney } from "@/utils/re-money";

type BoardKey = "strategy" | "team" | "inventory" | "finance" | "security";

const router = useRouter();
const authStore = useAuthStore();
const canGovernance = computed(() => authStore.hasPermission("biz_real_estate:governance"));

const activeBoard = ref<BoardKey>("strategy");
const darkMode = ref(false);
const periodMonth = ref(new Date().toISOString().slice(0, 7));
const selectedDeptId = ref<number | undefined>(undefined);
const clockText = ref("");
const isFullscreen = ref(false);

const orgTree = ref<ReOrgTreeResponse | null>(null);
const overview = ref<ReCockpitOverview | null>(null);
const inventory = ref<ReInventoryDiagnostics | null>(null);
const financeRisk = ref<ReFinanceRisk | null>(null);
const securityGov = ref<ReSecurityGovernance | null>(null);
const scopeRows = ref<ReScopeGovernanceRow[]>([]);
const loading = ref(false);
const aiBriefOpen = ref(false);
const aiBriefLoading = ref(false);
const aiBrief = ref<ReAiExecutiveBrief | null>(null);

const askDataOpen = ref(false);
const askDataQuestion = ref("");
const askDataLoading = ref(false);
const askDataResult = ref<ReAiAskDataResult | null>(null);
const roleplayOpen = ref(false);

const complianceText = ref("");
const complianceLoading = ref(false);
const complianceResult = ref<ReAiComplianceAuditResult | null>(null);

async function runExecutiveBrief() {
  aiBriefOpen.value = true;
  aiBriefLoading.value = true;
  try {
    aiBrief.value = await generateReExecutiveBrief(selectedDeptId.value, periodMonth.value);
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "生成 AI 经营诊断失败");
  } finally {
    aiBriefLoading.value = false;
  }
}

async function runAskData(preset?: string) {
  const q = (preset || askDataQuestion.value).trim();
  if (!q) return;
  askDataOpen.value = true;
  askDataQuestion.value = q;
  askDataLoading.value = true;
  try {
    askDataResult.value = await askReBusinessData({
      question: q,
      deptId: selectedDeptId.value,
      month: periodMonth.value
    });
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "自然语言问数失败");
  } finally {
    askDataLoading.value = false;
  }
}

async function runComplianceAudit() {
  if (!complianceText.value.trim()) {
    ElMessage.warning("请先输入或粘贴带看录音转写文本");
    return;
  }
  complianceLoading.value = true;
  try {
    complianceResult.value = await auditReCompliance({ transcript: complianceText.value.trim() });
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "合规质检失败");
  } finally {
    complianceLoading.value = false;
  }
}

const trendChartEl = ref<HTMLElement | null>(null);
const gaugeChartEl = ref<HTMLElement | null>(null);
const pkChartEl = ref<HTMLElement | null>(null);
const funnelChartEl = ref<HTMLElement | null>(null);
const sellChartEl = ref<HTMLElement | null>(null);
const rejectChartEl = ref<HTMLElement | null>(null);
const agingChartEl = ref<HTMLElement | null>(null);

const charts: echarts.ECharts[] = [];
let clockTimer: ReturnType<typeof setInterval> | null = null;

const boardTabs = computed(() => {
  const items: Array<{ key: BoardKey; code: string; label: string; icon: any }> = [
    { key: "strategy", code: "01", label: "经营战略总览", icon: DataAnalysis },
    { key: "team", code: "02", label: "团队作战与效能", icon: UserFilled },
    { key: "inventory", code: "03", label: "项目去化诊断", icon: OfficeBuilding },
    { key: "finance", code: "04", label: "资金回款风控", icon: Wallet }
  ];
  if (canGovernance.value) {
    items.push({ key: "security", code: "05", label: "合规与四维治理", icon: Lock });
  }
  return items;
});

const totalCashReceived = computed(() => {
  if (!overview.value) return 0;
  return Number(overview.value.kpis.cashReceived || 0) + Number(overview.value.kpis.agencyFeeReceived || 0);
});

const springSignedGmv = useSpringNumber(() => Number(overview.value?.kpis.signedGmv || 0), { precision: 0 });
const springAchievementPct = useSpringNumber(() => Number(overview.value?.kpis.achievementPct || 0), { precision: 1 });
const springTotalCash = useSpringNumber(() => totalCashReceived.value, { precision: 0 });
const springSignedOrders = useSpringNumber(() => Number(overview.value?.kpis.signedOrders || 0), { precision: 0 });
const springPeriodVisits = useSpringNumber(() => Number(overview.value?.kpis.periodVisits || 0), { precision: 0 });
const springOverdueCount = useSpringNumber(() => Number(overview.value?.kpis.overdueOpportunities || 0), { precision: 0 });

const screenTrendLabels = computed(() =>
  (overview.value?.trend || []).map((t) => `${Number((t.month || "").slice(5, 7)) || t.month}月`)
);
const screenGmvTrend = computed(() => {
  const arr = (overview.value?.trend || []).map((t) => Number(t.signedGmv || 0));
  return arr.length >= 2 ? arr : [0, Number(overview.value?.kpis.signedGmv || 0)];
});
const screenCashTrend = computed(() => {
  const arr = (overview.value?.trend || []).map((t) => Number(t.cashReceived || 0));
  return arr.length >= 2 ? arr : [0, totalCashReceived.value];
});
const screenOrdersTrend = computed(() => {
  const arr = (overview.value?.trend || []).map((t) => Number(t.signedUnits || 0));
  return arr.length >= 2 ? arr : [0, Number(overview.value?.kpis.signedOrders || 0)];
});
const screenVisitsTrend = computed(() => {
  const arr = (overview.value?.trend || []).map((t) => Number(t.visitCount || 0));
  return arr.length >= 2 ? arr : [0, Number(overview.value?.kpis.periodVisits || 0)];
});

const totalPendingCount = computed(() => {
  const p = overview.value?.pendingActions;
  if (!p) return 0;
  return (
    Number(p.overdueOpportunities || 0) +
    Number(p.pendingQuotes || 0) +
    Number(p.pendingCoops || 0) +
    Number(p.pendingLeaves || 0) +
    Number(p.pendingOrphans || 0) +
    Number(p.openDisputes || 0)
  );
});

const pendingChips = computed(() => {
  const p = overview.value?.pendingActions;
  return [
    { label: "逾期未跟进", value: Number(p?.overdueOpportunities || 0), danger: true },
    { label: "待批报价折扣", value: Number(p?.pendingQuotes || 0), warn: true },
    { label: "待确认跨店线索", value: Number(p?.pendingCoops || 0), warn: false },
    { label: "待批请假代招", value: Number(p?.pendingLeaves || 0), warn: false },
    { label: "无主待认领", value: Number(p?.pendingOrphans || 0), warn: true },
    { label: "佣金异议", value: Number(p?.openDisputes || 0), danger: true }
  ];
});

const pkItems = computed(() => {
  if (!overview.value) return [];
  if (overview.value.childNodes.length) {
    return overview.value.childNodes.map((c) => ({
      id: c.deptId,
      drillable: true,
      name: c.deptName,
      sub: `${c.memberCount}人 · 带看 ${c.periodVisits}`,
      gmv: Number(c.signedGmv || 0),
      target: Number(c.targetSignedAmount || 0),
      pct: Math.min(100, Math.max(0, Number(c.achievementPct || 0)))
    }));
  }
  return overview.value.memberRankings.slice(0, 8).map((m) => ({
    id: m.userId,
    drillable: false,
    name: m.userName,
    sub: `${m.deptName || "-"} · 带看 ${m.periodVisits}`,
    gmv: Number(m.signedGmv || 0),
    target: Number(m.targetSignedAmount || 0),
    pct: Math.min(100, Math.max(0, Number(m.achievementPct || 0)))
  }));
});

const teamSummary = computed(() => {
  const rows = overview.value?.memberRankings || [];
  const totalMembers = rows.length;
  const totalVisits = rows.reduce((s, r) => s + Number(r.periodVisits || 0), 0);
  const totalSigned = rows.reduce((s, r) => s + Number(r.signedOrders || 0), 0);
  const totalGmv = rows.reduce((s, r) => s + Number(r.signedGmv || 0), 0);
  const totalOverdue = rows.reduce((s, r) => s + Number(r.overdueOpportunities || 0), 0);
  return { totalMembers, totalVisits, totalSigned, totalGmv, totalOverdue };
});

const inventorySummary = computed(() => {
  const list = inventory.value?.projects || [];
  const projectCount = list.length;
  const totalUnits = list.reduce((s, p) => s + Number(p.totalUnits || 0), 0);
  const forSaleUnits = list.reduce((s, p) => s + Number(p.forSaleUnits || 0), 0);
  const signedUnits = list.reduce((s, p) => s + Number(p.signedUnits || 0), 0);
  const staleUnits = list.reduce((s, p) => s + Number(p.staleUnits || 0), 0);
  const totalValue = list.reduce((s, p) => s + Number(p.totalValue || 0), 0);
  const soldValue = list.reduce((s, p) => s + Number(p.soldValue || 0), 0);
  const avgSellPct = totalUnits > 0 ? Math.round((signedUnits / totalUnits) * 1000) / 10 : 0;
  return { projectCount, totalUnits, forSaleUnits, signedUnits, staleUnits, totalValue, soldValue, avgSellPct };
});

const maxFunnelCount = computed(() => {
  const list = overview.value?.funnel || [];
  return Math.max(1, ...list.map((f) => Number(f.count || 0)));
});

function disposeCharts() {
  while (charts.length) {
    charts.pop()?.dispose();
  }
}

function handleResize() {
  charts.forEach((c) => c.resize());
}

function chartPalette() {
  if (darkMode.value) {
    return {
      text: "#94a3b8",
      textStrong: "#f8fafc",
      splitLine: "rgba(148, 163, 184, 0.12)",
      axisLine: "rgba(148, 163, 184, 0.22)",
      tooltipBg: "rgba(15, 23, 42, 0.94)",
      tooltipBorder: "rgba(56, 189, 248, 0.35)",
      tooltipText: "#f1f5f9",
      gaugeTrack: "rgba(148, 163, 184, 0.16)"
    };
  }
  return {
    text: "#64748b",
    textStrong: "#0f172a",
    splitLine: "rgba(15, 23, 42, 0.07)",
    axisLine: "rgba(15, 23, 42, 0.14)",
    tooltipBg: "rgba(255, 255, 255, 0.96)",
    tooltipBorder: "rgba(37, 99, 235, 0.22)",
    tooltipText: "#0f172a",
    gaugeTrack: "rgba(15, 23, 42, 0.08)"
  };
}

function mountChart(el: HTMLElement | null, option: echarts.EChartsOption) {
  if (!el) return;
  const inst = echarts.init(el);
  inst.setOption({ backgroundColor: "transparent", ...option });
  charts.push(inst);
}

async function renderActiveCharts() {
  await nextTick();
  disposeCharts();
  const pal = chartPalette();

  if (activeBoard.value === "strategy" && overview.value) {
    mountChart(trendChartEl.value, {
      tooltip: {
        trigger: "axis",
        backgroundColor: pal.tooltipBg,
        borderColor: pal.tooltipBorder,
        borderWidth: 1,
        textStyle: { color: pal.tooltipText, fontSize: 12 }
      },
      legend: {
        data: ["签约 GMV", "实收回款", "带看量"],
        top: 0,
        right: 8,
        textStyle: { color: pal.text, fontSize: 12 },
        itemWidth: 12,
        itemHeight: 8
      },
      grid: { left: 56, right: 44, top: 38, bottom: 26 },
      xAxis: {
        type: "category",
        data: overview.value.trend.map((t) => t.month),
        axisLine: { lineStyle: { color: pal.axisLine } },
        axisTick: { show: false },
        axisLabel: { color: pal.text, fontSize: 11 }
      },
      yAxis: [
        {
          type: "value",
          splitLine: { lineStyle: { color: pal.splitLine, type: "dashed" } },
          axisLabel: { color: pal.text, fontSize: 11 }
        },
        {
          type: "value",
          splitLine: { show: false },
          axisLabel: { color: pal.text, fontSize: 11 }
        }
      ],
      series: [
        {
          name: "签约 GMV",
          type: "bar",
          barMaxWidth: 26,
          data: overview.value.trend.map((t) => Number(t.signedGmv || 0)),
          itemStyle: {
            borderRadius: [6, 6, 0, 0],
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: "#38bdf8" },
              { offset: 1, color: "#2563eb" }
            ])
          }
        },
        {
          name: "实收回款",
          type: "line",
          smooth: true,
          symbol: "circle",
          symbolSize: 7,
          data: overview.value.trend.map((t) => Number(t.cashReceived || 0)),
          lineStyle: { width: 2.5, color: "#10b981" },
          itemStyle: { color: "#10b981", borderColor: darkMode.value ? "#0b1120" : "#ffffff", borderWidth: 2 },
          areaStyle: {
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: "rgba(16, 185, 129, 0.28)" },
              { offset: 1, color: "rgba(16, 185, 129, 0.0)" }
            ])
          }
        },
        {
          name: "带看量",
          type: "line",
          yAxisIndex: 1,
          smooth: true,
          symbol: "emptyCircle",
          symbolSize: 6,
          data: overview.value.trend.map((t) => Number(t.visitCount || 0)),
          lineStyle: { width: 2, type: "dashed", color: "#a78bfa" },
          itemStyle: { color: "#a78bfa" }
        }
      ]
    });

    const pct = Math.min(100, Math.max(0, Number(overview.value.kpis.achievementPct || 0)));
    mountChart(gaugeChartEl.value, {
      series: [
        {
          type: "gauge",
          startAngle: 215,
          endAngle: -35,
          min: 0,
          max: 100,
          radius: "92%",
          center: ["50%", "58%"],
          progress: {
            show: true,
            width: 14,
            roundCap: true,
            itemStyle: {
              color: new echarts.graphic.LinearGradient(0, 0, 1, 0, [
                { offset: 0, color: "#38bdf8" },
                { offset: 0.55, color: "#6366f1" },
                { offset: 1, color: "#10b981" }
              ])
            }
          },
          pointer: { show: false },
          axisLine: {
            roundCap: true,
            lineStyle: { width: 14, color: [[1, pal.gaugeTrack]] }
          },
          axisTick: { show: false },
          splitLine: { show: false },
          axisLabel: { show: false },
          title: {
            show: true,
            offsetCenter: [0, "26%"],
            color: pal.text,
            fontSize: 12
          },
          detail: {
            valueAnimation: true,
            offsetCenter: [0, "-4%"],
            fontSize: 30,
            fontWeight: 700,
            color: pal.textStrong,
            formatter: "{value}%"
          },
          data: [{ value: pct, name: "月度目标达成率" }]
        }
      ]
    });

    const nodes = pkItems.value.slice(0, 6);
    mountChart(pkChartEl.value, {
      tooltip: {
        trigger: "axis",
        backgroundColor: pal.tooltipBg,
        borderColor: pal.tooltipBorder,
        borderWidth: 1,
        textStyle: { color: pal.tooltipText, fontSize: 12 }
      },
      grid: { left: 96, right: 24, top: 10, bottom: 22 },
      xAxis: {
        type: "value",
        splitLine: { lineStyle: { color: pal.splitLine, type: "dashed" } },
        axisLabel: { color: pal.text, fontSize: 11 }
      },
      yAxis: {
        type: "category",
        inverse: true,
        data: nodes.map((n) => n.name),
        axisLine: { lineStyle: { color: pal.axisLine } },
        axisTick: { show: false },
        axisLabel: { color: pal.textStrong, fontSize: 12 }
      },
      series: [
        {
          name: "签约金额",
          type: "bar",
          barMaxWidth: 16,
          data: nodes.map((n) => n.gmv),
          itemStyle: {
            borderRadius: [0, 6, 6, 0],
            color: new echarts.graphic.LinearGradient(0, 0, 1, 0, [
              { offset: 0, color: "#6366f1" },
              { offset: 1, color: "#38bdf8" }
            ])
          }
        }
      ]
    });
  } else if (activeBoard.value === "team" && overview.value) {
    const funnelColors = ["#38bdf8", "#3b82f6", "#6366f1", "#8b5cf6", "#10b981", "#f59e0b"];
    mountChart(funnelChartEl.value, {
      tooltip: {
        trigger: "item",
        backgroundColor: pal.tooltipBg,
        borderColor: pal.tooltipBorder,
        borderWidth: 1,
        textStyle: { color: pal.tooltipText, fontSize: 12 }
      },
      color: funnelColors,
      series: [
        {
          name: "转化漏斗",
          type: "funnel",
          left: "8%",
          top: 16,
          bottom: 16,
          width: "84%",
          minSize: "18%",
          gap: 4,
          label: {
            show: true,
            position: "inside",
            color: "#ffffff",
            fontSize: 12,
            fontWeight: 600
          },
          itemStyle: { borderWidth: 0, borderRadius: 4 },
          data: overview.value.funnel.map((f) => ({
            name: `${f.stageLabel} · ${f.count} (${f.conversionPct}%)`,
            value: Math.max(1, Number(f.count || 0))
          }))
        }
      ]
    });
  } else if (activeBoard.value === "inventory" && inventory.value) {
    mountChart(sellChartEl.value, {
      tooltip: {
        trigger: "axis",
        backgroundColor: pal.tooltipBg,
        borderColor: pal.tooltipBorder,
        borderWidth: 1,
        textStyle: { color: pal.tooltipText, fontSize: 12 }
      },
      grid: { left: 110, right: 30, top: 16, bottom: 26 },
      xAxis: {
        type: "value",
        max: 100,
        splitLine: { lineStyle: { color: pal.splitLine, type: "dashed" } },
        axisLabel: { color: pal.text, formatter: "{value}%", fontSize: 11 }
      },
      yAxis: {
        type: "category",
        data: inventory.value.projects.map((p) => p.projectName),
        axisLine: { lineStyle: { color: pal.axisLine } },
        axisTick: { show: false },
        axisLabel: { color: pal.textStrong, fontSize: 12 }
      },
      series: [
        {
          name: "去化率%",
          type: "bar",
          barMaxWidth: 18,
          data: inventory.value.projects.map((p) => Number(p.sellThroughPct || 0)),
          itemStyle: {
            borderRadius: [0, 6, 6, 0],
            color: new echarts.graphic.LinearGradient(0, 0, 1, 0, [
              { offset: 0, color: "#0284c7" },
              { offset: 1, color: "#38bdf8" }
            ])
          }
        }
      ]
    });

    const reasons = inventory.value.rejectionReasons || [];
    mountChart(rejectChartEl.value, {
      tooltip: {
        trigger: "item",
        backgroundColor: pal.tooltipBg,
        borderColor: pal.tooltipBorder,
        borderWidth: 1,
        textStyle: { color: pal.tooltipText, fontSize: 12 }
      },
      legend: {
        bottom: 0,
        textStyle: { color: pal.text, fontSize: 11 }
      },
      color: ["#38bdf8", "#818cf8", "#f59e0b", "#f43f5e", "#10b981", "#a78bfa"],
      series: [
        {
          name: "客户拒绝原因",
          type: "pie",
          radius: ["48%", "74%"],
          center: ["50%", "44%"],
          itemStyle: {
            borderRadius: 6,
            borderColor: darkMode.value ? "#0d1527" : "#ffffff",
            borderWidth: 2
          },
          label: { color: pal.textStrong, fontSize: 12 },
          data: reasons.length
            ? reasons.map((r) => ({ name: r.reasonLabel, value: r.count }))
            : [{ name: "暂无拒单记录", value: 1, itemStyle: { color: pal.gaugeTrack } }]
        }
      ]
    });
  } else if (activeBoard.value === "finance" && financeRisk.value) {
    mountChart(agingChartEl.value, {
      tooltip: {
        trigger: "axis",
        backgroundColor: pal.tooltipBg,
        borderColor: pal.tooltipBorder,
        borderWidth: 1,
        textStyle: { color: pal.tooltipText, fontSize: 12 }
      },
      grid: { left: 60, right: 20, top: 20, bottom: 28 },
      xAxis: {
        type: "category",
        data: financeRisk.value.agingBuckets.map((b) => b.bucketLabel),
        axisLine: { lineStyle: { color: pal.axisLine } },
        axisTick: { show: false },
        axisLabel: { color: pal.text, fontSize: 11 }
      },
      yAxis: {
        type: "value",
        splitLine: { lineStyle: { color: pal.splitLine, type: "dashed" } },
        axisLabel: { color: pal.text, fontSize: 11 }
      },
      series: [
        {
          name: "未收金额",
          type: "bar",
          barMaxWidth: 28,
          data: financeRisk.value.agingBuckets.map((b) => Number(b.unpaidAmount || 0)),
          itemStyle: {
            borderRadius: [6, 6, 0, 0],
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: "#fbbf24" },
              { offset: 1, color: "#ea580c" }
            ])
          }
        }
      ]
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

function handleDrillOrg(deptId: number) {
  selectedDeptId.value = deptId;
}

function toggleFullscreen() {
  if (!document.fullscreenElement) {
    void document.documentElement.requestFullscreen();
  } else {
    void document.exitFullscreen();
  }
}

function handleFullscreenChange() {
  isFullscreen.value = Boolean(document.fullscreenElement);
  setTimeout(handleResize, 120);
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
  window.addEventListener("resize", handleResize);
  document.addEventListener("fullscreenchange", handleFullscreenChange);
  void loadAllBoards();
});

onUnmounted(() => {
  if (clockTimer) clearInterval(clockTimer);
  window.removeEventListener("resize", handleResize);
  document.removeEventListener("fullscreenchange", handleFullscreenChange);
  disposeCharts();
});
</script>

<template>
  <main class="re-screen" :class="{ 'is-light': !darkMode }">
    <div class="re-screen__aurora" aria-hidden="true" />
    <div class="re-screen__grid-bg" aria-hidden="true" />

    <div class="re-screen__inner">
      <!-- 顶部指挥台导航头 -->
      <header class="re-screen-head">
        <div class="re-screen-head__left">
          <div class="re-screen-nav-actions">
            <button type="button" class="re-ghost-btn" @click="router.push('/apps/real_estate/team/roster')">
              <el-icon><ArrowLeft /></el-icon>
              <span>返回控制台</span>
            </button>
            <button type="button" class="re-ghost-btn is-accent" @click="router.push('/apps/real_estate/analytics/rankings')">
              <el-icon><Trophy /></el-icon>
              <span>销售龙虎榜</span>
            </button>
          </div>
          <div class="re-screen-title-block">
            <span class="re-brand-badge">TIANSHU EXECUTIVE</span>
            <h1 class="re-screen-h1">天枢房地产经营战略大屏</h1>
            <span class="re-scope-pill">
              <i class="re-live-dot" />
              {{ overview?.activeDeptName || "全管辖范围" }}
            </span>
          </div>
        </div>

        <div class="re-screen-controls">
          <el-select
            v-model="selectedDeptId"
            clearable
            placeholder="全管辖范围"
            size="small"
            class="re-ctrl-select"
            :popper-class="darkMode ? 're-screen-popper-dark' : ''"
          >
            <el-option v-for="n in orgTree?.nodes || []" :key="n.id" :label="n.deptName" :value="n.id" />
          </el-select>
          <el-date-picker
            v-model="periodMonth"
            type="month"
            value-format="YYYY-MM"
            :clearable="false"
            size="small"
            class="re-ctrl-date"
            :popper-class="darkMode ? 're-screen-popper-dark' : ''"
          />
          <button type="button" class="re-ghost-btn is-ai" :disabled="aiBriefLoading" @click="runExecutiveBrief">
            <el-icon><MagicStick /></el-icon>
            <span>{{ aiBriefLoading ? "AI 诊断中..." : "AI 经营诊断" }}</span>
          </button>
          <button type="button" class="re-ghost-btn is-ai" @click="askDataOpen = !askDataOpen">
            <el-icon><DataAnalysis /></el-icon>
            <span>AI 问数</span>
          </button>
          <button type="button" class="re-ghost-btn" @click="roleplayOpen = true">
            <el-icon><Trophy /></el-icon>
            <span>销冠陪练</span>
          </button>
          <button type="button" class="re-icon-btn" title="刷新大屏数据" @click="loadAllBoards">
            <el-icon><Refresh /></el-icon>
          </button>
          <button type="button" class="re-ghost-btn" @click="darkMode = !darkMode">
            <el-icon><component :is="darkMode ? Sunny : Moon" /></el-icon>
            <span>{{ darkMode ? "浅色大屏" : "深色大屏" }}</span>
          </button>
          <button type="button" class="re-primary-btn" @click="toggleFullscreen">
            <el-icon><FullScreen /></el-icon>
            <span>{{ isFullscreen ? "退出全屏" : "全屏投屏" }}</span>
          </button>
          <div class="re-clock-pill">
            <ReMicroMotionBadge variant="live-dot" label="LIVE" class="re-clock-label" />
            <span class="re-clock re-tabular">{{ clockText }}</span>
          </div>
        </div>
      </header>

      <!-- 5大战略主题分段切换条 -->
      <nav class="re-board-tabs" aria-label="大屏专题切换">
        <button
          v-for="tab in boardTabs"
          :key="tab.key"
          type="button"
          class="re-tab-pill"
          :class="{ 'is-active': activeBoard === tab.key }"
          @click="activeBoard = tab.key"
        >
          <span class="re-tab-code">{{ tab.code }}</span>
          <el-icon class="re-tab-icon"><component :is="tab.icon" /></el-icon>
          <span>{{ tab.label }}</span>
        </button>
      </nav>

      <div v-loading="loading" class="re-screen-body" :element-loading-background="darkMode ? 'rgba(6, 11, 22, 0.72)' : 'rgba(244, 247, 251, 0.72)'">
        <!-- AI 经营诊断参谋面板 -->
        <section v-if="aiBriefOpen" v-loading="aiBriefLoading" class="re-ai-brief-panel">
          <header class="re-ai-brief__head">
            <div class="re-ai-brief__title-wrap">
              <span class="re-ai-badge"><el-icon><MagicStick /></el-icon> AI 经营参谋早报</span>
              <strong v-if="aiBrief" class="re-ai-headline">{{ aiBrief.headline }}</strong>
              <span v-if="aiBrief" class="re-ai-score" :class="`is-${aiBrief.healthLevel.toLowerCase()}`">
                健康度 {{ aiBrief.healthScore }} 分
              </span>
              <span v-if="aiBrief" class="re-ai-source">
                {{ aiBrief.aiSource === "LLM" ? `大模型 · ${aiBrief.modelId}` : "实时量化推理引擎" }}
              </span>
            </div>
            <div class="re-ai-brief__ops">
              <button type="button" class="re-ghost-btn" @click="runExecutiveBrief">重新诊断</button>
              <button type="button" class="re-ghost-btn" @click="aiBriefOpen = false">收起</button>
            </div>
          </header>
          <template v-if="aiBrief">
            <p class="re-ai-summary">{{ aiBrief.summary }}</p>
            <div class="re-ai-cols">
              <div class="re-ai-col">
                <h4>核心异常归因（基于实时数据）</h4>
                <div v-for="(c, i) in aiBrief.rootCauses" :key="i" class="re-ai-item">
                  <div class="re-ai-item__top">
                    <span class="re-sev-dot" :class="`sev-${c.severity.toLowerCase()}`">{{ c.severity }}</span>
                    <strong>{{ c.title }}</strong>
                  </div>
                  <p>{{ c.evidence }} · <em>{{ c.impact }}</em></p>
                </div>
              </div>
              <div class="re-ai-col">
                <h4>今日可执行增效方案</h4>
                <div v-for="(a, i) in aiBrief.actionPlan" :key="i" class="re-ai-item">
                  <div class="re-ai-item__top">
                    <span class="re-prio-tag">{{ a.priority }}</span>
                    <strong>{{ a.ownerRole }}</strong>
                  </div>
                  <p>{{ a.action }}</p>
                  <small>预期收益：{{ a.expectedLift }}</small>
                </div>
              </div>
            </div>
          </template>
        </section>

        <!-- 老板自然语言问数面板 (P1-2) -->
        <section v-if="askDataOpen" v-loading="askDataLoading" class="re-ai-brief-panel">
          <header class="re-ai-brief__head">
            <div class="re-ai-brief__title-wrap">
              <span class="re-ai-badge"><el-icon><DataAnalysis /></el-icon> 老板自然语言问数 (NL2SQL)</span>
              <span v-if="askDataResult" class="re-ai-source">{{ askDataResult.intentCategory }} · {{ askDataResult.rows.length }} 条实时记录</span>
            </div>
            <button type="button" class="re-ghost-btn" @click="askDataOpen = false">收起</button>
          </header>
          <div class="re-ask-input-row">
            <el-input
              v-model="askDataQuestion"
              size="small"
              placeholder="直接提问，例如：哪些销售员带看高但还没签约？ / 各项目去化率和可售余量对比？ / 当前资金回款与退佣风险？"
              @keyup.enter="runAskData()"
            />
            <button type="button" class="re-primary-btn" :disabled="askDataLoading" @click="runAskData()">立即查数</button>
          </div>
          <div class="re-ask-chips">
            <button
              v-for="q in (askDataResult?.suggestedFollowUps || ['本月签约 GMV 和目标达成率是多少？', '哪些销售员带看高但还没签约？', '各项目去化率和可售余量对比？', '当前资金回款与退佣风险如何？'])"
              :key="q"
              type="button"
              class="re-ghost-btn"
              @click="runAskData(q)"
            >
              {{ q }}
            </button>
          </div>
          <template v-if="askDataResult">
            <p class="re-ai-summary" style="margin-top: 10px">{{ askDataResult.answer }}</p>
            <el-table v-if="askDataResult.rows.length" :data="askDataResult.rows" size="small" class="re-screen-table" max-height="240">
              <el-table-column v-for="col in askDataResult.columns" :key="col" :prop="col" :label="col" min-width="110" />
            </el-table>
          </template>
        </section>

        <!-- 1. 经营战略大屏 -->
        <template v-if="activeBoard === 'strategy' && overview">
          <!-- 核心 KPI 指标卡组 -->
          <section class="re-kpi-grid">
            <article class="re-kpi-card accent-cyan re-craft-card">
              <div class="re-kpi-top">
                <span class="re-kpi-label">签约 GMV（主单去重）</span>
                <span class="re-kpi-tag">核心营收</span>
              </div>
              <strong class="re-kpi-value re-tabular">{{ formatExactMoney(springSignedGmv) }}</strong>
              <ReSparkline :values="screenGmvTrend" :labels="screenTrendLabels" tone="cyan" :height="28" style="margin: 6px 0 4px" />
              <div class="re-kpi-foot">
                <span>月度目标 {{ formatExactMoney(overview.kpis.targetSignedAmount) }}</span>
                <div class="re-mini-bar">
                  <div class="re-mini-bar__fill" :style="{ width: `${Math.min(100, Number(overview.kpis.achievementPct || 0))}%` }" />
                </div>
              </div>
            </article>

            <article class="re-kpi-card accent-indigo re-craft-card">
              <div class="re-kpi-top">
                <span class="re-kpi-label">月度目标达成率</span>
                <span class="re-kpi-tag">目标进度</span>
              </div>
              <strong class="re-kpi-value re-tabular">{{ springAchievementPct }}%</strong>
              <ReSparkline :values="screenGmvTrend" :labels="screenTrendLabels" tone="indigo" :height="28" style="margin: 6px 0 4px" />
              <div class="re-kpi-foot">
                <span>目标签约 {{ overview.kpis.targetSignedUnits }} 套 · 已签 {{ overview.kpis.signedOrders }} 套</span>
              </div>
            </article>

            <article class="re-kpi-card accent-emerald re-craft-card">
              <div class="re-kpi-top">
                <span class="re-kpi-label">当月实收回款</span>
                <span class="re-kpi-tag">现金流</span>
              </div>
              <strong class="re-kpi-value re-tabular">{{ formatExactMoney(springTotalCash) }}</strong>
              <ReSparkline :values="screenCashTrend" :labels="screenTrendLabels" tone="emerald" :height="28" style="margin: 6px 0 4px" />
              <div class="re-kpi-foot">
                <span>房款 {{ formatExactMoney(overview.kpis.cashReceived) }} · 代理费 {{ formatExactMoney(overview.kpis.agencyFeeReceived) }}</span>
              </div>
            </article>

            <article class="re-kpi-card accent-blue re-craft-card">
              <div class="re-kpi-top">
                <span class="re-kpi-label">签约 / 认购套数</span>
                <span class="re-kpi-tag">案场成交</span>
              </div>
              <strong class="re-kpi-value re-tabular">
                {{ springSignedOrders }}
                <small class="re-kpi-slash">/ {{ overview.kpis.subscribedOrders }}</small>
              </strong>
              <ReSparkline :values="screenOrdersTrend" :labels="screenTrendLabels" tone="blue" unit="套" :height="28" style="margin: 6px 0 4px" />
              <div class="re-kpi-foot">
                <span>计提佣金 {{ formatExactMoney(overview.kpis.accruedCommission) }}</span>
              </div>
            </article>

            <article class="re-kpi-card accent-violet re-craft-card">
              <div class="re-kpi-top">
                <span class="re-kpi-label">当月带看量</span>
                <span class="re-kpi-tag">客源活跃</span>
              </div>
              <strong class="re-kpi-value re-tabular">{{ springPeriodVisits }}</strong>
              <ReSparkline :values="screenVisitsTrend" :labels="screenTrendLabels" tone="violet" unit="组" :height="28" style="margin: 6px 0 4px" />
              <div class="re-kpi-foot">
                <span>活跃商机 {{ overview.kpis.activeOpportunities }} 组</span>
              </div>
            </article>

            <article class="re-kpi-card accent-rose re-craft-card">
              <div class="re-kpi-top">
                <span class="re-kpi-label">逾期预警客户</span>
                <span class="re-kpi-tag is-danger">风控督办</span>
              </div>
              <strong class="re-kpi-value is-danger re-tabular">{{ springOverdueCount }}</strong>
              <ReSparkline :values="[Math.max(0, Number(overview.kpis.overdueOpportunities || 0) - 2), Math.max(0, Number(overview.kpis.overdueOpportunities || 0) - 1), Number(overview.kpis.overdueOpportunities || 0)]" tone="rose" unit="组" :height="28" style="margin: 6px 0 4px" />
              <div class="re-kpi-foot">
                <span>全局待干预事项 {{ totalPendingCount }} 项</span>
              </div>
            </article>
          </section>

          <!-- 实时管理干预状态条 -->
          <section class="re-alert-strip">
            <div class="re-alert-strip__head">
              <el-icon><TrendCharts /></el-icon>
              <span>实时管理干预与风控雷达</span>
            </div>
            <div class="re-alert-strip__chips">
              <span
                v-for="chip in pendingChips"
                :key="chip.label"
                class="re-alert-chip"
                :class="{
                  'is-danger': chip.danger && chip.value > 0,
                  'is-warn': chip.warn && chip.value > 0
                }"
              >
                <em>{{ chip.label }}</em>
                <b>{{ chip.value }}</b>
              </span>
            </div>
          </section>

          <!-- 主图表区：趋势 + 达成仪 + 组织PK -->
          <div class="re-bento-row re-bento-row--top">
            <section class="re-panel">
              <header class="re-panel__head">
                <div>
                  <h3 class="re-panel__title">近 6 个月签约 GMV vs 实收回款与带看趋势</h3>
                  <p class="re-panel__sub">主单去重口径 · 实时同步财务实收与案场带看动能</p>
                </div>
                <span class="re-panel__badge">{{ periodMonth }}</span>
              </header>
              <div ref="trendChartEl" class="re-chart re-chart--tall" />
            </section>

            <section class="re-panel re-panel--gauge">
              <header class="re-panel__head">
                <div>
                  <h3 class="re-panel__title">月度目标冲刺仪表盘</h3>
                  <p class="re-panel__sub">目标 {{ formatExactMoney(overview.kpis.targetSignedAmount) }}</p>
                </div>
              </header>
              <div ref="gaugeChartEl" class="re-chart re-chart--gauge" />
              <div class="re-gauge-metrics">
                <div class="re-gauge-metric">
                  <span>已签约 GMV</span>
                  <strong>{{ formatExactMoney(overview.kpis.signedGmv) }}</strong>
                </div>
                <div class="re-gauge-metric">
                  <span>差额缺口</span>
                  <strong>{{ formatExactMoney(Math.max(0, Number(overview.kpis.targetSignedAmount || 0) - Number(overview.kpis.signedGmv || 0))) }}</strong>
                </div>
              </div>
            </section>
          </div>

          <!-- 下半区：组织 PK + 转化管线 + 实时签约播报 -->
          <div class="re-bento-row re-bento-row--bottom">
            <section class="re-panel">
              <header class="re-panel__head">
                <div>
                  <h3 class="re-panel__title">下级组织 / 团队签约业绩 PK 榜</h3>
                  <p class="re-panel__sub">支持点击组织行直接下钻查看子级指挥台</p>
                </div>
                <span class="re-panel__badge">{{ pkItems.length }} 个作战单元</span>
              </header>
              <div ref="pkChartEl" class="re-chart re-chart--compact" />
              <div v-if="pkItems.length" class="re-pk-list">
                <button
                  v-for="(item, idx) in pkItems.slice(0, 5)"
                  :key="item.name"
                  type="button"
                  class="re-pk-item"
                  :class="{ 'is-clickable': item.drillable }"
                  @click="item.drillable && handleDrillOrg(item.id)"
                >
                  <span class="re-pk-rank" :class="`rank-${idx + 1}`">{{ idx + 1 }}</span>
                  <div class="re-pk-info">
                    <div class="re-pk-name-row">
                      <strong>{{ item.name }}</strong>
                      <span>{{ formatExactMoney(item.gmv) }}</span>
                    </div>
                    <div class="re-pk-meta-row">
                      <small>{{ item.sub }}</small>
                      <small>达成 {{ item.pct }}%</small>
                    </div>
                  </div>
                </button>
              </div>
            </section>

            <section class="re-panel">
              <header class="re-panel__head">
                <div>
                  <h3 class="re-panel__title">全链路转化管线 & 实时签约播报</h3>
                  <p class="re-panel__sub">新客建档至正式签约 6 阶段转化监控与最新成交流水</p>
                </div>
                <span class="re-panel__badge">{{ overview.recentDeals.length }} 笔最新成交</span>
              </header>

              <!-- 6 阶段转化管线 -->
              <div class="re-pipeline-grid">
                <div v-for="(stage, idx) in overview.funnel" :key="stage.stageKey" class="re-pipeline-step">
                  <div class="re-pipeline-step__top">
                    <span class="re-pipeline-idx">0{{ idx + 1 }}</span>
                    <span class="re-pipeline-name">{{ stage.stageLabel }}</span>
                  </div>
                  <strong class="re-pipeline-count">{{ stage.count }}</strong>
                  <div class="re-pipeline-bar">
                    <div class="re-pipeline-bar__fill" :style="{ width: `${Math.max(8, Math.round((Number(stage.count || 0) / maxFunnelCount) * 100))}%` }" />
                  </div>
                  <span class="re-pipeline-pct">转化 {{ stage.conversionPct }}%</span>
                </div>
              </div>

              <!-- 实时签约播报 -->
              <div class="re-sub-divider">
                <span>最新实时签约播报</span>
                <ReMicroMotionBadge
                  v-if="overview.recentDeals.length"
                  variant="live-dot"
                  label="成交喜报实时推送"
                  style="margin-left: 8px; color: #10b981"
                />
              </div>
              <div v-if="overview.recentDeals.length" class="re-craft-enter">
                <el-table :data="overview.recentDeals" size="small" class="re-screen-table" max-height="220">
                  <el-table-column prop="orderNo" label="成交单号" width="150" />
                  <el-table-column prop="projectName" label="项目" min-width="130" />
                  <el-table-column prop="unitLabel" label="房号" width="105" />
                  <el-table-column prop="deptName" label="归属组织" width="120" />
                  <el-table-column label="成交金额" width="130" align="right">
                    <template #default="{ row }">
                      <span class="re-money-cell re-tabular">{{ formatExactMoney(row.amount) }}</span>
                    </template>
                  </el-table-column>
                </el-table>
              </div>
              <div v-else class="re-empty-state">
                <span class="re-empty-dot" />
                <p>当前账期（{{ periodMonth }}）暂无实时签约成交播报，案场完成签约后将自动实时推送至此。</p>
              </div>
            </section>
          </div>
        </template>

        <!-- 2. 团队作战与效能 -->
        <template v-else-if="activeBoard === 'team' && overview">
          <section class="re-kpi-grid re-kpi-grid--5">
            <article class="re-kpi-card accent-cyan">
              <div class="re-kpi-top"><span class="re-kpi-label">在编作战人数</span></div>
              <strong class="re-kpi-value">{{ teamSummary.totalMembers }}</strong>
              <div class="re-kpi-foot"><span>纳入四象限效能评估</span></div>
            </article>
            <article class="re-kpi-card accent-violet">
              <div class="re-kpi-top"><span class="re-kpi-label">团队总带看量</span></div>
              <strong class="re-kpi-value">{{ teamSummary.totalVisits }}</strong>
              <div class="re-kpi-foot"><span>账期 {{ periodMonth }}</span></div>
            </article>
            <article class="re-kpi-card accent-blue">
              <div class="re-kpi-top"><span class="re-kpi-label">团队签约套数</span></div>
              <strong class="re-kpi-value">{{ teamSummary.totalSigned }}</strong>
              <div class="re-kpi-foot"><span>主单去重口径</span></div>
            </article>
            <article class="re-kpi-card accent-emerald">
              <div class="re-kpi-top"><span class="re-kpi-label">团队签约 GMV</span></div>
              <strong class="re-kpi-value">{{ formatExactMoney(teamSummary.totalGmv) }}</strong>
              <div class="re-kpi-foot"><span>实时聚合团队业绩</span></div>
            </article>
            <article class="re-kpi-card accent-rose">
              <div class="re-kpi-top"><span class="re-kpi-label">团队逾期商机</span></div>
              <strong class="re-kpi-value is-danger">{{ teamSummary.totalOverdue }}</strong>
              <div class="re-kpi-foot"><span>需主管重点介入督办</span></div>
            </article>
          </section>

          <div class="re-bento-row re-bento-row--team">
            <section class="re-panel">
              <header class="re-panel__head">
                <div>
                  <h3 class="re-panel__title">6 阶段全链路转化漏斗</h3>
                  <p class="re-panel__sub">识别各环节流失瓶颈与转化效率</p>
                </div>
              </header>
              <div ref="funnelChartEl" class="re-chart re-chart--tall" />
            </section>
            <section class="re-panel">
              <header class="re-panel__head">
                <div>
                  <h3 class="re-panel__title">成员效能与四象限诊断</h3>
                  <p class="re-panel__sub">自动定位标杆战将、需陪访辅导与缺客源员工</p>
                </div>
                <span class="re-panel__badge">{{ overview.memberRankings.length }} 人</span>
              </header>
              <el-table :data="overview.memberRankings" size="small" class="re-screen-table" max-height="360">
                <el-table-column prop="userName" label="员工" width="110" />
                <el-table-column prop="deptName" label="所属组织" width="125" />
                <el-table-column prop="periodVisits" label="带看" width="68" align="center" />
                <el-table-column prop="signedOrders" label="签约" width="68" align="center" />
                <el-table-column label="签约金额" width="125" align="right">
                  <template #default="{ row }"><span class="re-money-cell">{{ formatExactMoney(row.signedGmv) }}</span></template>
                </el-table-column>
                <el-table-column label="诊断象限" min-width="140">
                  <template #default="{ row }">
                    <span class="re-quadrant-tag">{{ row.quadrantTag || "常规跟进" }}</span>
                  </template>
                </el-table-column>
              </el-table>
            </section>
          </div>
        </template>

        <!-- 3. 项目去化与房源诊断 -->
        <template v-else-if="activeBoard === 'inventory' && inventory">
          <section class="re-kpi-grid">
            <article class="re-kpi-card accent-cyan">
              <div class="re-kpi-top"><span class="re-kpi-label">在售楼盘项目</span></div>
              <strong class="re-kpi-value">{{ inventorySummary.projectCount }}</strong>
              <div class="re-kpi-foot"><span>总房源 {{ inventorySummary.totalUnits }} 套</span></div>
            </article>
            <article class="re-kpi-card accent-indigo">
              <div class="re-kpi-top"><span class="re-kpi-label">在售总货值</span></div>
              <strong class="re-kpi-value">{{ formatExactMoney(inventorySummary.totalValue) }}</strong>
              <div class="re-kpi-foot"><span>已售货值 {{ formatExactMoney(inventorySummary.soldValue) }}</span></div>
            </article>
            <article class="re-kpi-card accent-emerald">
              <div class="re-kpi-top"><span class="re-kpi-label">综合去化率</span></div>
              <strong class="re-kpi-value">{{ inventorySummary.avgSellPct }}%</strong>
              <div class="re-kpi-foot"><span>已签 {{ inventorySummary.signedUnits }} 套</span></div>
            </article>
            <article class="re-kpi-card accent-blue">
              <div class="re-kpi-top"><span class="re-kpi-label">当前可售余量</span></div>
              <strong class="re-kpi-value">{{ inventorySummary.forSaleUnits }}</strong>
              <div class="re-kpi-foot"><span>可立即推售房源</span></div>
            </article>
            <article class="re-kpi-card accent-rose">
              <div class="re-kpi-top"><span class="re-kpi-label">超期未核房预警</span></div>
              <strong class="re-kpi-value is-danger">{{ inventorySummary.staleUnits }}</strong>
              <div class="re-kpi-foot"><span>建议案场尽快核验销控</span></div>
            </article>
          </section>

          <div class="re-bento-row re-bento-row--inv">
            <section class="re-panel">
              <header class="re-panel__head">
                <div>
                  <h3 class="re-panel__title">各在售项目去化率 (%)</h3>
                  <p class="re-panel__sub">横向对比楼盘流速与存量结构</p>
                </div>
              </header>
              <div ref="sellChartEl" class="re-chart" />
            </section>
            <section class="re-panel">
              <header class="re-panel__head">
                <div>
                  <h3 class="re-panel__title">高阻房源客户拒绝原因分布</h3>
                  <p class="re-panel__sub">辅助定价策略与营销话术优化</p>
                </div>
              </header>
              <div ref="rejectChartEl" class="re-chart" />
            </section>
          </div>

          <section class="re-panel" style="margin-top: 14px">
            <header class="re-panel__head">
              <div>
                <h3 class="re-panel__title">在售项目货值与库存核验预警</h3>
                <p class="re-panel__sub">实时监控各项目销控台账、货值占比与核房时效</p>
              </div>
            </header>
            <el-table :data="inventory.projects" size="small" class="re-screen-table">
              <el-table-column prop="projectName" label="楼盘" min-width="150" />
              <el-table-column prop="city" label="城市" width="90" />
              <el-table-column prop="totalUnits" label="总套数" width="80" align="center" />
              <el-table-column prop="forSaleUnits" label="可售" width="75" align="center" />
              <el-table-column prop="signedUnits" label="已签" width="75" align="center" />
              <el-table-column label="去化率" width="130">
                <template #default="{ row }">
                  <div class="re-table-progress">
                    <span>{{ row.sellThroughPct }}%</span>
                    <div class="re-mini-bar"><div class="re-mini-bar__fill" :style="{ width: `${Math.min(100, Number(row.sellThroughPct || 0))}%` }" /></div>
                  </div>
                </template>
              </el-table-column>
              <el-table-column label="总货值" width="145" align="right">
                <template #default="{ row }"><span class="re-money-cell">{{ formatExactMoney(row.totalValue) }}</span></template>
              </el-table-column>
              <el-table-column label="超期未核房" width="105" align="center">
                <template #default="{ row }">
                  <span class="re-stale-pill" :class="{ 'is-danger': Number(row.staleUnits || 0) > 0 }">{{ row.staleUnits }}</span>
                </template>
              </el-table-column>
            </el-table>
          </section>
        </template>

        <!-- 4. 资金回款与佣金风控 -->
        <template v-else-if="activeBoard === 'finance' && financeRisk">
          <section class="re-kpi-grid re-kpi-grid--5">
            <article class="re-kpi-card accent-emerald">
              <div class="re-kpi-top"><span class="re-kpi-label">自销实收房款</span></div>
              <strong class="re-kpi-value">{{ formatExactMoney(financeRisk.selfSaleCash) }}</strong>
              <div class="re-kpi-foot"><span>直营资金回笼</span></div>
            </article>
            <article class="re-kpi-card accent-cyan">
              <div class="re-kpi-top"><span class="re-kpi-label">开发商托管/监管收款</span></div>
              <strong class="re-kpi-value">{{ formatExactMoney(financeRisk.developerEscrowCash) }}</strong>
              <div class="re-kpi-foot"><span>监管专户口径</span></div>
            </article>
            <article class="re-kpi-card accent-indigo">
              <div class="re-kpi-top"><span class="re-kpi-label">代理服务费实收</span></div>
              <strong class="re-kpi-value">{{ formatExactMoney(financeRisk.agencyFeeCash) }}</strong>
              <div class="re-kpi-foot"><span>渠道代理回款</span></div>
            </article>
            <article class="re-kpi-card accent-amber">
              <div class="re-kpi-top"><span class="re-kpi-label">累计退佣冲回</span></div>
              <strong class="re-kpi-value is-warn">{{ formatExactMoney(financeRisk.totalClawback) }}</strong>
              <div class="re-kpi-foot"><span>退房/违约佣金冲减</span></div>
            </article>
            <article class="re-kpi-card accent-rose">
              <div class="re-kpi-top"><span class="re-kpi-label">待抵扣个人欠款</span></div>
              <strong class="re-kpi-value is-danger">{{ formatExactMoney(financeRisk.pendingDeficit) }}</strong>
              <div class="re-kpi-foot"><span>后续发薪自动抵扣</span></div>
            </article>
          </section>

          <div class="re-bento-row re-bento-row--fin">
            <section class="re-panel">
              <header class="re-panel__head">
                <div>
                  <h3 class="re-panel__title">应收账款账龄分布</h3>
                  <p class="re-panel__sub">提前识别超期回款风险敞口</p>
                </div>
              </header>
              <div ref="agingChartEl" class="re-chart" />
            </section>
            <section class="re-panel">
              <header class="re-panel__head">
                <div>
                  <h3 class="re-panel__title">多法人月结关账监控</h3>
                  <p class="re-panel__sub">各收款主体账期实收、计提佣金与关账状态</p>
                </div>
              </header>
              <el-table :data="financeRisk.legalEntityLedgers" size="small" class="re-screen-table" max-height="320">
                <el-table-column prop="legalEntity" label="收款法人主体" min-width="145" />
                <el-table-column prop="periodMonth" label="账期" width="90" />
                <el-table-column label="实收" width="125" align="right">
                  <template #default="{ row }"><span class="re-money-cell">{{ formatExactMoney(row.totalReceipt) }}</span></template>
                </el-table-column>
                <el-table-column label="计提佣金" width="125" align="right">
                  <template #default="{ row }"><span class="re-money-cell">{{ formatExactMoney(row.totalCommission) }}</span></template>
                </el-table-column>
                <el-table-column prop="status" label="关账状态" width="100" align="center" />
              </el-table>
            </section>
          </div>
        </template>

        <!-- 5. 合规安全与四维动态治理 -->
        <template v-else-if="activeBoard === 'security' && securityGov">
          <section class="re-kpi-grid re-kpi-grid--5">
            <article class="re-kpi-card accent-cyan">
              <div class="re-kpi-top"><span class="re-kpi-label">近30天明文查号次数</span></div>
              <strong class="re-kpi-value">{{ securityGov.totalPhoneReveals30d }}</strong>
              <div class="re-kpi-foot"><span>隐私号码全量审计</span></div>
            </article>
            <article class="re-kpi-card accent-emerald">
              <div class="re-kpi-top"><span class="re-kpi-label">现场录音归档总数</span></div>
              <strong class="re-kpi-value">{{ securityGov.recordingConsentTotal }}</strong>
              <div class="re-kpi-foot"><span>合规留痕归档</span></div>
            </article>
            <article class="re-kpi-card accent-indigo">
              <div class="re-kpi-top"><span class="re-kpi-label">录音撤回同意次数</span></div>
              <strong class="re-kpi-value">{{ securityGov.recordingWithdrawnCount }}</strong>
              <div class="re-kpi-foot"><span>客户隐私权利响应</span></div>
            </article>
            <article class="re-kpi-card accent-amber">
              <div class="re-kpi-top"><span class="re-kpi-label">待处理离线冲突</span></div>
              <strong class="re-kpi-value is-warn">{{ securityGov.pendingOfflineConflicts }}</strong>
              <div class="re-kpi-foot"><span>弱网端同步仲裁</span></div>
            </article>
            <article class="re-kpi-card accent-violet">
              <div class="re-kpi-top"><span class="re-kpi-label">近30天不可篡改审计数</span></div>
              <strong class="re-kpi-value">{{ securityGov.totalAuditEvents30d }}</strong>
              <div class="re-kpi-foot"><span>链式哈希防篡改日志</span></div>
            </article>
          </section>

          <div class="re-bento-row re-bento-row--team">
            <section class="re-panel">
              <header class="re-panel__head">
                <div>
                  <h3 class="re-panel__title">明文查号高频账号审计排行</h3>
                  <p class="re-panel__sub">近 30 天客户手机号解密频次监控</p>
                </div>
              </header>
              <el-table :data="securityGov.topPhoneRevealers" size="small" class="re-screen-table">
                <el-table-column prop="userName" label="账号" min-width="130" />
                <el-table-column prop="revealCount" label="近30天查号次数" width="140" align="right" />
              </el-table>
            </section>
            <section class="re-panel">
              <header class="re-panel__head">
                <div>
                  <h3 class="re-panel__title">动态角色/用户四维治理范围配置</h3>
                  <p class="re-panel__sub">项目范围 / 收款法人 / 折扣审批上限 / 子树子管理员</p>
                </div>
              </header>
              <el-form inline size="small" class="re-gov-form">
                <el-form-item label="主体">
                  <el-select v-model="govForm.subjectType" style="width: 90px" :popper-class="darkMode ? 're-screen-popper-dark' : ''">
                    <el-option label="角色" value="ROLE" />
                    <el-option label="员工" value="USER" />
                  </el-select>
                </el-form-item>
                <el-form-item label="ID"><el-input-number v-model="govForm.subjectId" :min="1" style="width: 92px" /></el-form-item>
                <el-form-item label="折扣上限%"><el-input-number v-model="govForm.maxDiscountPct" :min="0" :max="100" style="width: 92px" /></el-form-item>
                <el-form-item label="授权法人"><el-input v-model="govForm.legalEntitiesText" placeholder="逗号分隔" style="width: 145px" /></el-form-item>
                <el-form-item><el-checkbox v-model="govForm.subtreeAdminFlag">子树子管理员</el-checkbox></el-form-item>
                <el-form-item><el-button type="primary" @click="submitScopeGov">保存配置</el-button></el-form-item>
              </el-form>
              <el-table :data="scopeRows" size="small" class="re-screen-table" max-height="250">
                <el-table-column prop="subjectLabel" label="角色 / 员工" min-width="120" />
                <el-table-column label="授权法人" min-width="120"><template #default="{ row }">{{ (row.legalEntities || []).join("、") || "全部" }}</template></el-table-column>
                <el-table-column label="折扣审批上限" width="110" align="center"><template #default="{ row }">{{ row.maxDiscountPct != null ? `${row.maxDiscountPct}%` : "-" }}</template></el-table-column>
                <el-table-column label="子树管理" width="90" align="center"><template #default="{ row }">{{ row.subtreeAdminFlag ? "是" : "否" }}</template></el-table-column>
              </el-table>
            </section>
          </div>

          <!-- P2-2: 带看/洽谈录音违规话术 AI 风控质检 -->
          <section class="re-panel" style="margin-top: 14px">
            <header class="re-panel__head">
              <div>
                <h3 class="re-panel__title">带看/洽谈录音违规话术 AI 风控质检</h3>
                <p class="re-panel__sub">自动拦截承诺返租、违规包上学区、私下返佣、飞单等高危话术，源头压降退房退佣风险</p>
              </div>
              <span v-if="complianceResult" class="re-panel__badge">
                {{ complianceResult.riskLevel }} · 风险分 {{ complianceResult.riskScore }}
              </span>
            </header>
            <div class="re-ask-input-row">
              <el-input
                v-model="complianceText"
                type="textarea"
                :rows="2"
                placeholder="粘贴带看录音转写文本进行合规质检（例如测试：放心买，我们保证入学实验小学，而且年底肯定涨，我私下给你再返现 2 万……）"
              />
              <button type="button" class="re-primary-btn" :disabled="complianceLoading" @click="runComplianceAudit">
                {{ complianceLoading ? "质检中..." : "AI 合规质检" }}
              </button>
            </div>
            <template v-if="complianceResult">
              <p class="re-ai-summary" style="margin-top: 10px">{{ complianceResult.summary }}</p>
              <div v-if="complianceResult.violations.length" class="re-ai-cols">
                <div v-for="(v, idx) in complianceResult.violations" :key="idx" class="re-ai-item">
                  <div class="re-ai-item__top">
                    <span class="re-sev-dot" :class="`sev-${v.severity.toLowerCase()}`">{{ v.severity }}</span>
                    <strong>{{ v.category }}</strong>
                  </div>
                  <p>命中原话：{{ v.matchedQuote }}</p>
                  <p><em>风险说明：{{ v.legalRisk }}</em></p>
                  <small>{{ v.compliantRewrite }}</small>
                </div>
              </div>
            </template>
          </section>
        </template>
      </div>
    </div>

    <ReAiRoleplayDialog v-model="roleplayOpen" />
  </main>
</template>

<style scoped>
/* ============================================================
   天枢房地产经营战略大屏 · 双主题高对比指挥台设计系统
   ============================================================ */
.re-screen {
  --scr-bg: #060b16;
  --scr-panel-bg: linear-gradient(180deg, rgba(16, 25, 45, 0.9) 0%, rgba(11, 18, 34, 0.94) 100%);
  --scr-card-bg: linear-gradient(180deg, rgba(19, 30, 54, 0.88) 0%, rgba(13, 21, 39, 0.94) 100%);
  --scr-surface-soft: rgba(30, 41, 59, 0.55);
  --scr-border: rgba(148, 163, 184, 0.16);
  --scr-border-strong: rgba(56, 189, 248, 0.34);
  --scr-text: #f8fafc;
  --scr-text-regular: #cbd5e1;
  --scr-text-muted: #94a3b8;
  --scr-shadow: 0 18px 40px -24px rgba(0, 0, 0, 0.72), inset 0 1px 0 rgba(255, 255, 255, 0.06);
  --scr-btn-bg: rgba(30, 41, 59, 0.72);
  --scr-btn-hover: rgba(51, 65, 85, 0.88);
  --scr-tab-bg: rgba(15, 23, 42, 0.78);
  --scr-grid-line: rgba(148, 163, 184, 0.045);

  /* 强制覆写 Element Plus 深色变量，彻底消除刺眼白底 */
  --el-bg-color: #0f172a;
  --el-bg-color-overlay: #111c33;
  --el-fill-color-blank: rgba(15, 23, 42, 0.78);
  --el-fill-color-light: rgba(30, 41, 59, 0.68);
  --el-fill-color: rgba(30, 41, 59, 0.8);
  --el-text-color-primary: #f1f5f9;
  --el-text-color-regular: #cbd5e1;
  --el-text-color-secondary: #94a3b8;
  --el-text-color-placeholder: #64748b;
  --el-border-color: rgba(148, 163, 184, 0.24);
  --el-border-color-light: rgba(148, 163, 184, 0.18);
  --el-border-color-lighter: rgba(148, 163, 184, 0.14);
  --el-table-bg-color: transparent;
  --el-table-tr-bg-color: transparent;
  --el-table-header-bg-color: rgba(30, 41, 59, 0.72);
  --el-table-row-hover-bg-color: rgba(56, 189, 248, 0.1);
  --el-table-border-color: rgba(148, 163, 184, 0.14);
  --el-table-text-color: #e2e8f0;
  --el-table-header-text-color: #94a3b8;

  position: relative;
  min-height: 100vh;
  background: var(--scr-bg);
  color: var(--scr-text);
  overflow-x: hidden;
  padding: 18px 22px 26px;
  font-variant-numeric: tabular-nums;
}

.re-screen.is-light {
  --scr-bg: linear-gradient(180deg, #f3f6fb 0%, #eaeff6 100%);
  --scr-panel-bg: #ffffff;
  --scr-card-bg: #ffffff;
  --scr-surface-soft: #f8fafc;
  --scr-border: rgba(15, 23, 42, 0.08);
  --scr-border-strong: rgba(37, 99, 235, 0.28);
  --scr-text: #0f172a;
  --scr-text-regular: #334155;
  --scr-text-muted: #64748b;
  --scr-shadow: 0 1px 2px rgba(15, 23, 42, 0.04), 0 10px 28px -18px rgba(15, 23, 42, 0.14);
  --scr-btn-bg: #ffffff;
  --scr-btn-hover: #f1f5f9;
  --scr-tab-bg: rgba(255, 255, 255, 0.86);
  --scr-grid-line: rgba(15, 23, 42, 0.025);

  --el-bg-color: #ffffff;
  --el-bg-color-overlay: #ffffff;
  --el-fill-color-blank: #ffffff;
  --el-fill-color-light: #f8fafc;
  --el-fill-color: #f1f5f9;
  --el-text-color-primary: #0f172a;
  --el-text-color-regular: #334155;
  --el-text-color-secondary: #64748b;
  --el-text-color-placeholder: #94a3b8;
  --el-border-color: #dbe3ee;
  --el-border-color-light: #e2e8f0;
  --el-border-color-lighter: #edf2f7;
  --el-table-bg-color: transparent;
  --el-table-tr-bg-color: transparent;
  --el-table-header-bg-color: #f8fafc;
  --el-table-row-hover-bg-color: #eff6ff;
  --el-table-border-color: #edf2f7;
  --el-table-text-color: #1e293b;
  --el-table-header-text-color: #64748b;
}

.re-screen__aurora {
  position: fixed;
  inset: 0;
  pointer-events: none;
  background:
    radial-gradient(ellipse 68% 42% at 18% -10%, rgba(56, 189, 248, 0.18), transparent 65%),
    radial-gradient(ellipse 56% 38% at 84% -8%, rgba(99, 102, 241, 0.18), transparent 65%);
  z-index: 0;
}

.re-screen.is-light .re-screen__aurora {
  background:
    radial-gradient(ellipse 70% 40% at 20% -10%, rgba(59, 130, 246, 0.09), transparent 65%),
    radial-gradient(ellipse 55% 36% at 85% -8%, rgba(99, 102, 241, 0.08), transparent 65%);
}

.re-screen__grid-bg {
  position: fixed;
  inset: 0;
  pointer-events: none;
  background-image:
    linear-gradient(to right, var(--scr-grid-line) 1px, transparent 1px),
    linear-gradient(to bottom, var(--scr-grid-line) 1px, transparent 1px);
  background-size: 36px 36px;
  z-index: 0;
}

.re-screen__inner {
  position: relative;
  z-index: 1;
  max-width: 1760px;
  margin: 0 auto;
}

/* 顶部指挥头 */
.re-screen-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 14px;
  padding: 12px 16px;
  margin-bottom: 14px;
  border-radius: 14px;
  background: var(--scr-panel-bg);
  border: 1px solid var(--scr-border);
  box-shadow: var(--scr-shadow);
  backdrop-filter: blur(16px);
}

.re-screen-head__left,
.re-screen-nav-actions,
.re-screen-title-block,
.re-screen-controls {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}

.re-brand-badge {
  display: inline-flex;
  align-items: center;
  padding: 3px 8px;
  border-radius: 6px;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.1em;
  color: #38bdf8;
  background: rgba(56, 189, 248, 0.12);
  border: 1px solid rgba(56, 189, 248, 0.28);
}

.re-screen.is-light .re-brand-badge {
  color: #1d4ed8;
  background: rgba(37, 99, 235, 0.08);
  border-color: rgba(37, 99, 235, 0.2);
}

.re-screen-h1 {
  margin: 0;
  font-size: 19px;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: var(--scr-text) !important;
}

.re-scope-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  color: var(--scr-text-regular);
  background: var(--scr-surface-soft);
  border: 1px solid var(--scr-border);
}

.re-live-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #10b981;
  box-shadow: 0 0 8px rgba(16, 185, 129, 0.8);
}

.re-ghost-btn,
.re-icon-btn,
.re-primary-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 30px;
  padding: 0 12px;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.18s ease;
}

.re-icon-btn {
  width: 30px;
  padding: 0;
}

.re-ghost-btn,
.re-icon-btn {
  color: var(--scr-text-regular);
  background: var(--scr-btn-bg);
  border: 1px solid var(--scr-border);
}

.re-ghost-btn:hover,
.re-icon-btn:hover {
  color: var(--scr-text);
  background: var(--scr-btn-hover);
  border-color: var(--scr-border-strong);
}

.re-ghost-btn.is-accent {
  color: #fbbf24;
  border-color: rgba(251, 191, 36, 0.28);
  background: rgba(251, 191, 36, 0.1);
}

.re-screen.is-light .re-ghost-btn.is-accent {
  color: #b45309;
  border-color: rgba(217, 119, 6, 0.28);
  background: rgba(251, 191, 36, 0.12);
}

.re-ghost-btn.is-ai {
  color: #c4b5fd;
  border-color: rgba(167, 139, 250, 0.42);
  background: linear-gradient(135deg, rgba(99, 102, 241, 0.24), rgba(14, 165, 233, 0.2));
}

.re-screen.is-light .re-ghost-btn.is-ai {
  color: #4f46e5;
  border-color: rgba(99, 102, 241, 0.34);
  background: linear-gradient(135deg, rgba(99, 102, 241, 0.1), rgba(14, 165, 233, 0.1));
}

.re-ai-brief-panel {
  margin-bottom: 14px;
  padding: 16px 18px;
  border-radius: 14px;
  background: var(--scr-panel-bg);
  border: 1px solid rgba(129, 140, 248, 0.38);
  box-shadow: var(--scr-shadow);
}

.re-ai-brief__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 10px;
}

.re-ai-brief__title-wrap,
.re-ai-brief__ops {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.re-ai-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 9px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  color: #ffffff;
  background: linear-gradient(135deg, #6366f1, #0ea5e9);
}

.re-ai-headline {
  font-size: 15px;
  color: var(--scr-text);
}

.re-ai-score {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  background: rgba(16, 185, 129, 0.16);
  color: #34d399;
}

.re-ai-score.is-alert {
  background: rgba(244, 63, 94, 0.16);
  color: #fb7185;
}

.re-ai-score.is-steady {
  background: rgba(245, 158, 11, 0.16);
  color: #fbbf24;
}

.re-ai-source {
  font-size: 11px;
  color: var(--scr-text-muted);
}

.re-ai-summary {
  margin: 0 0 12px;
  font-size: 13px;
  line-height: 1.65;
  color: var(--scr-text-regular);
}

.re-ai-cols {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.re-ai-col h4 {
  margin: 0 0 8px;
  font-size: 12px;
  font-weight: 700;
  color: var(--scr-text-muted);
}

.re-ai-item {
  padding: 10px 12px;
  margin-bottom: 8px;
  border-radius: 10px;
  background: var(--scr-surface-soft);
  border: 1px solid var(--scr-border);
}

.re-ai-item__top {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
  font-size: 13px;
  color: var(--scr-text);
}

.re-ai-item p {
  margin: 0;
  font-size: 12px;
  line-height: 1.55;
  color: var(--scr-text-regular);
}

.re-ai-item em {
  font-style: normal;
  color: var(--scr-text-muted);
}

.re-ai-item small {
  display: block;
  margin-top: 4px;
  font-size: 11px;
  color: #38bdf8;
}

.re-sev-dot,
.re-prio-tag {
  padding: 1px 6px;
  border-radius: 4px;
  font-size: 10px;
  font-weight: 700;
}

.re-sev-dot.sev-high {
  background: rgba(244, 63, 94, 0.2);
  color: #fb7185;
}

.re-sev-dot.sev-medium {
  background: rgba(245, 158, 11, 0.2);
  color: #fbbf24;
}

.re-sev-dot.sev-low {
  background: rgba(56, 189, 248, 0.2);
  color: #38bdf8;
}

.re-prio-tag {
  background: rgba(99, 102, 241, 0.22);
  color: #a5b4fc;
}

.re-screen.is-light .re-prio-tag {
  color: #4f46e5;
}

.re-ask-input-row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 8px;
}

.re-ask-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.re-primary-btn {
  color: #ffffff;
  border: 1px solid rgba(56, 189, 248, 0.4);
  background: linear-gradient(135deg, #2563eb 0%, #0ea5e9 100%);
  box-shadow: 0 6px 18px -6px rgba(37, 99, 235, 0.6);
}

.re-primary-btn:hover {
  filter: brightness(1.08);
}

.re-ctrl-select {
  width: 158px;
}

.re-ctrl-date {
  width: 122px;
}

.re-clock-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 30px;
  padding: 0 11px;
  border-radius: 8px;
  background: var(--scr-surface-soft);
  border: 1px solid var(--scr-border);
}

.re-clock-label {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.08em;
  color: #10b981;
}

.re-clock {
  font-size: 12px;
  font-weight: 600;
  color: var(--scr-text-regular);
}

/* 分段专题切换条 */
.re-board-tabs {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  padding: 5px;
  margin-bottom: 14px;
  border-radius: 12px;
  background: var(--scr-tab-bg);
  border: 1px solid var(--scr-border);
  box-shadow: var(--scr-shadow);
}

.re-tab-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 34px;
  padding: 0 14px;
  border-radius: 9px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--scr-text-muted);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.18s ease;
}

.re-tab-pill:hover {
  color: var(--scr-text);
  background: var(--scr-surface-soft);
}

.re-tab-pill.is-active {
  color: #ffffff;
  background: linear-gradient(135deg, #2563eb 0%, #0284c7 100%);
  border-color: rgba(125, 211, 252, 0.35);
  box-shadow: 0 8px 20px -8px rgba(37, 99, 235, 0.7);
}

.re-tab-code {
  font-size: 11px;
  font-weight: 700;
  opacity: 0.72;
}

.re-tab-icon {
  font-size: 14px;
}

/* KPI 指标卡网格 */
.re-kpi-grid {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 12px;
}

.re-kpi-grid--5 {
  grid-template-columns: repeat(5, minmax(0, 1fr));
}

.re-kpi-card {
  position: relative;
  overflow: hidden;
  padding: 15px 16px 13px;
  border-radius: 14px;
  background: var(--scr-card-bg);
  border: 1px solid var(--scr-border);
  box-shadow: var(--scr-shadow);
  transition: transform 0.18s ease, border-color 0.18s ease;
}

.re-kpi-card::before {
  content: "";
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 2.5px;
  background: var(--card-accent, #38bdf8);
  opacity: 0.9;
}

.re-kpi-card:hover {
  transform: translateY(-2px);
  border-color: var(--scr-border-strong);
}

.accent-cyan { --card-accent: linear-gradient(90deg, #38bdf8, #0284c7); }
.accent-indigo { --card-accent: linear-gradient(90deg, #818cf8, #4f46e5); }
.accent-emerald { --card-accent: linear-gradient(90deg, #34d399, #059669); }
.accent-blue { --card-accent: linear-gradient(90deg, #60a5fa, #2563eb); }
.accent-violet { --card-accent: linear-gradient(90deg, #c084fc, #7c3aed); }
.accent-amber { --card-accent: linear-gradient(90deg, #fbbf24, #d97706); }
.accent-rose { --card-accent: linear-gradient(90deg, #fb7185, #e11d48); }

.re-kpi-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
}

.re-kpi-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--scr-text-muted);
}

.re-kpi-tag {
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 600;
  white-space: nowrap;
  flex-shrink: 0;
  color: var(--scr-text-regular);
  background: var(--scr-surface-soft);
  border: 1px solid var(--scr-border);
}

.re-kpi-tag.is-danger {
  color: #fda4af;
  background: rgba(244, 63, 94, 0.14);
  border-color: rgba(244, 63, 94, 0.3);
}

.re-screen.is-light .re-kpi-tag.is-danger {
  color: #be123c;
  background: #fff1f2;
  border-color: #fecdd3;
}

.re-kpi-value {
  display: block;
  font-size: 26px;
  line-height: 1.15;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--scr-text);
  margin-bottom: 10px;
}

.re-kpi-value.is-danger {
  color: #fb7185;
}

.re-kpi-value.is-warn {
  color: #fbbf24;
}

.re-screen.is-light .re-kpi-value.is-danger {
  color: #e11d48;
}

.re-screen.is-light .re-kpi-value.is-warn {
  color: #d97706;
}

.re-kpi-slash {
  font-size: 16px;
  font-weight: 500;
  color: var(--scr-text-muted);
}

.re-kpi-foot {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 11px;
  color: var(--scr-text-muted);
}

.re-mini-bar {
  width: 100%;
  height: 5px;
  border-radius: 999px;
  background: var(--scr-surface-soft);
  overflow: hidden;
}

.re-mini-bar__fill {
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #38bdf8, #2563eb);
  transition: width 0.35s ease;
}

/* 实时风控雷达条 */
.re-alert-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 12px;
  padding: 10px 16px;
  border-radius: 12px;
  background: var(--scr-panel-bg);
  border: 1px solid var(--scr-border);
  box-shadow: var(--scr-shadow);
}

.re-alert-strip__head {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
  font-weight: 700;
  color: var(--scr-text);
}

.re-alert-strip__chips {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.re-alert-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 12px;
  background: var(--scr-surface-soft);
  border: 1px solid var(--scr-border);
  color: var(--scr-text-regular);
}

.re-alert-chip em {
  font-style: normal;
  color: var(--scr-text-muted);
}

.re-alert-chip b {
  font-weight: 700;
  color: var(--scr-text);
}

.re-alert-chip.is-danger {
  border-color: rgba(244, 63, 94, 0.42);
  background: rgba(244, 63, 94, 0.14);
}

.re-alert-chip.is-danger b {
  color: #fb7185;
}

.re-alert-chip.is-warn {
  border-color: rgba(245, 158, 11, 0.4);
  background: rgba(245, 158, 11, 0.14);
}

.re-alert-chip.is-warn b {
  color: #fbbf24;
}

/* Bento 网格布局 */
.re-bento-row {
  display: grid;
  gap: 14px;
  margin-top: 14px;
}

.re-bento-row--top {
  grid-template-columns: minmax(0, 1.85fr) minmax(300px, 1fr);
}

.re-bento-row--bottom {
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.35fr);
}

.re-bento-row--team {
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.45fr);
}

.re-bento-row--inv {
  grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
}

.re-bento-row--fin {
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr);
}

/* 通用面板卡片 */
.re-panel {
  border-radius: 14px;
  padding: 16px 18px;
  background: var(--scr-panel-bg);
  border: 1px solid var(--scr-border);
  box-shadow: var(--scr-shadow);
  backdrop-filter: blur(14px);
}

.re-panel__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}

.re-panel__title {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  color: var(--scr-text) !important;
}

.re-panel__sub {
  margin: 3px 0 0;
  font-size: 11px;
  color: var(--scr-text-muted);
}

.re-panel__badge {
  flex-shrink: 0;
  padding: 3px 9px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  color: #38bdf8;
  background: rgba(56, 189, 248, 0.12);
  border: 1px solid rgba(56, 189, 248, 0.25);
}

.re-screen.is-light .re-panel__badge {
  color: #1d4ed8;
  background: #eff6ff;
  border-color: #bfdbfe;
}

/* 图表尺寸 */
.re-chart {
  width: 100%;
  height: 290px;
}

.re-chart--tall {
  height: 310px;
}

.re-chart--gauge {
  height: 220px;
}

.re-chart--compact {
  height: 175px;
}

/* 仪表盘底部统计 */
.re-gauge-metrics {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin-top: 8px;
}

.re-gauge-metric {
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--scr-surface-soft);
  border: 1px solid var(--scr-border);
}

.re-gauge-metric span {
  display: block;
  font-size: 11px;
  color: var(--scr-text-muted);
  margin-bottom: 4px;
}

.re-gauge-metric strong {
  font-size: 16px;
  font-weight: 700;
  color: var(--scr-text);
}

/* 组织 PK 交互列表 */
.re-pk-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 10px;
}

.re-pk-item {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 8px 10px;
  border-radius: 10px;
  background: var(--scr-surface-soft);
  border: 1px solid var(--scr-border);
  text-align: left;
  transition: all 0.18s ease;
}

.re-pk-item.is-clickable {
  cursor: pointer;
}

.re-pk-item.is-clickable:hover {
  border-color: var(--scr-border-strong);
  transform: translateX(2px);
}

.re-pk-rank {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 700;
  color: var(--scr-text-regular);
  background: rgba(148, 163, 184, 0.16);
  flex-shrink: 0;
}

.re-pk-rank.rank-1 {
  color: #0f172a;
  background: linear-gradient(135deg, #fde047, #f59e0b);
}

.re-pk-rank.rank-2 {
  color: #0f172a;
  background: linear-gradient(135deg, #e2e8f0, #94a3b8);
}

.re-pk-rank.rank-3 {
  color: #ffffff;
  background: linear-gradient(135deg, #fb923c, #c2410c);
}

.re-pk-info {
  flex: 1;
  min-width: 0;
}

.re-pk-name-row,
.re-pk-meta-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.re-pk-name-row strong {
  font-size: 13px;
  font-weight: 600;
  color: var(--scr-text);
}

.re-pk-name-row span {
  font-size: 13px;
  font-weight: 700;
  color: #38bdf8;
}

.re-screen.is-light .re-pk-name-row span {
  color: #1d4ed8;
}

.re-pk-meta-row small {
  font-size: 11px;
  color: var(--scr-text-muted);
}

/* 6阶段转化管线 */
.re-pipeline-grid {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 8px;
}

.re-pipeline-step {
  padding: 10px 10px 9px;
  border-radius: 10px;
  background: var(--scr-surface-soft);
  border: 1px solid var(--scr-border);
}

.re-pipeline-step__top {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-bottom: 6px;
}

.re-pipeline-idx {
  font-size: 10px;
  font-weight: 700;
  color: #38bdf8;
}

.re-screen.is-light .re-pipeline-idx {
  color: #2563eb;
}

.re-pipeline-name {
  font-size: 11px;
  color: var(--scr-text-regular);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.re-pipeline-count {
  display: block;
  font-size: 20px;
  font-weight: 700;
  color: var(--scr-text);
  margin-bottom: 6px;
}

.re-pipeline-bar {
  height: 4px;
  border-radius: 999px;
  background: rgba(148, 163, 184, 0.16);
  overflow: hidden;
  margin-bottom: 5px;
}

.re-pipeline-bar__fill {
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #38bdf8, #818cf8);
}

.re-pipeline-pct {
  font-size: 11px;
  color: var(--scr-text-muted);
}

.re-sub-divider {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 14px 0 10px;
  font-size: 12px;
  font-weight: 600;
  color: var(--scr-text-regular);
}

.re-sub-divider::after {
  content: "";
  flex: 1;
  height: 1px;
  background: var(--scr-border);
}

/* 自定义空状态 */
.re-empty-state {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  min-height: 118px;
  padding: 18px;
  border-radius: 10px;
  background: var(--scr-surface-soft);
  border: 1px dashed var(--scr-border);
  color: var(--scr-text-muted);
  font-size: 13px;
}

.re-empty-state p {
  margin: 0;
}

.re-empty-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #38bdf8;
  opacity: 0.7;
  flex-shrink: 0;
}

/* 表格与标签增强 */
.re-money-cell {
  font-weight: 700;
  color: #38bdf8;
}

.re-screen.is-light .re-money-cell {
  color: #1d4ed8;
}

.re-quadrant-tag {
  display: inline-flex;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  color: #38bdf8;
  background: rgba(56, 189, 248, 0.12);
  border: 1px solid rgba(56, 189, 248, 0.24);
}

.re-screen.is-light .re-quadrant-tag {
  color: #1d4ed8;
  background: #eff6ff;
  border-color: #bfdbfe;
}

.re-table-progress {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
}

.re-stale-pill {
  display: inline-flex;
  min-width: 24px;
  justify-content: center;
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  background: var(--scr-surface-soft);
  color: var(--scr-text-regular);
}

.re-stale-pill.is-danger {
  background: rgba(244, 63, 94, 0.16);
  color: #fb7185;
}

.re-gov-form {
  margin-bottom: 10px;
}

/* 深度覆写 Element Plus 控件，保证深色模式 100% 统一质感 */
.re-screen :deep(.el-table) {
  background: transparent;
  color: var(--el-table-text-color);
  border-radius: 10px;
  overflow: hidden;
  border: 1px solid var(--scr-border);
}

.re-screen :deep(.el-table th.el-table__cell) {
  background: var(--el-table-header-bg-color);
  color: var(--el-table-header-text-color);
  font-weight: 600;
  border-bottom: 1px solid var(--scr-border);
}

.re-screen :deep(.el-table tr),
.re-screen :deep(.el-table td.el-table__cell) {
  background: transparent;
  border-bottom: 1px solid var(--el-table-border-color);
}

.re-screen :deep(.el-table__empty-block) {
  background: transparent;
}

.re-screen :deep(.el-table__empty-text) {
  color: var(--scr-text-muted);
}

.re-screen :deep(.el-table__inner-wrapper::before) {
  background-color: transparent;
}

.re-screen :deep(.el-input__wrapper),
.re-screen :deep(.el-select__wrapper) {
  background-color: var(--el-fill-color-blank) !important;
  box-shadow: 0 0 0 1px var(--el-border-color) inset !important;
  border-radius: 8px;
}

.re-screen :deep(.el-input__inner),
.re-screen :deep(.el-select__selected-item),
.re-screen :deep(.el-form-item__label),
.re-screen :deep(.el-checkbox__label) {
  color: var(--scr-text-regular) !important;
}

.re-screen :deep(.el-input-number__decrease),
.re-screen :deep(.el-input-number__increase) {
  background: var(--scr-surface-soft);
  color: var(--scr-text-regular);
  border-color: var(--el-border-color);
}

@media (max-width: 1360px) {
  .re-kpi-grid,
  .re-kpi-grid--5 {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .re-pipeline-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 1024px) {
  .re-bento-row--top,
  .re-bento-row--bottom,
  .re-bento-row--team,
  .re-bento-row--inv,
  .re-bento-row--fin {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 680px) {
  .re-kpi-grid,
  .re-kpi-grid--5,
  .re-pipeline-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>

<style>
.re-screen-popper-dark.el-popper {
  background: #111c33 !important;
  border: 1px solid rgba(148, 163, 184, 0.24) !important;
  color: #e2e8f0 !important;
}

.re-screen-popper-dark .el-select-dropdown__item,
.re-screen-popper-dark .el-date-picker__header-label,
.re-screen-popper-dark .el-month-table td .cell {
  color: #cbd5e1 !important;
}

.re-screen-popper-dark .el-select-dropdown__item.is-hovering,
.re-screen-popper-dark .el-select-dropdown__item:hover {
  background: rgba(56, 189, 248, 0.14) !important;
  color: #ffffff !important;
}

.re-screen-popper-dark .el-select-dropdown__item.is-selected {
  color: #38bdf8 !important;
  font-weight: 600;
}
</style>
