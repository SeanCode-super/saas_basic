import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import * as echarts from "echarts";
import { toast } from "sonner";
import {
  ArrowLeft,
  BarChart3,
  Building2,
  CheckCircle2,
  Lock,
  Maximize2,
  Minimize2,
  RefreshCw,
  Sparkles,
  TrendingUp,
  Trophy,
  Users,
  Wallet
} from "lucide-react";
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
} from "../../api";
import { formatExactMoney } from "../../utils/re-money";
import { useSpringNumber } from "../hooks/useSpringNumber";
import { ReMicroMotionBadge } from "../components/ReMicroMotionBadge";
import { ReSparkline } from "../components/ReSparkline";
import { ReAiRoleplayDialog } from "../workbench/ReAiRoleplayDialog";
import { errMsg, useCurrentAuth } from "./_shared";
import "./FullRealEstateDataScreen.css";

type BoardKey = "strategy" | "team" | "inventory" | "finance" | "security";

const PRESET_ASK_QUESTIONS = [
  "本月签约总额和目标达成率是多少？",
  "哪些销售员带看高但还没签约？",
  "各项目去化率和可售余量对比？",
  "当前资金回款与退佣风险如何？"
];

function formatScreenMoney(amount?: number | string | null): string {
  const n = Number(amount ?? 0);
  if (!Number.isFinite(n) || n === 0) return "¥0";
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1e8) {
    return `${sign}¥${(abs / 1e8).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} 亿`;
  }
  if (abs >= 1e4) {
    const wan = Math.round((abs / 1e4) * 100) / 100;
    return `${sign}¥${wan.toLocaleString("zh-CN", { maximumFractionDigits: 2 })} 万`;
  }
  return `${sign}¥${abs.toLocaleString("zh-CN", { maximumFractionDigits: 0 })}`;
}

function formatAxisWan(val: number): string {
  const n = Number(val || 0);
  if (n === 0) return "0";
  const abs = Math.abs(n);
  if (abs >= 1e8) return `${(n / 1e8).toFixed(1)}亿`;
  if (abs >= 1e4) return `${Math.round(n / 1e4)}万`;
  return String(Math.round(n));
}

function localizeLedgerStatus(status?: string | null): string {
  const code = String(status || "").trim().toUpperCase();
  const map: Record<string, string> = {
    OPEN: "记账中",
    OPENING: "记账中",
    CLOSED: "已关账",
    LOCKED: "已锁定",
    PENDING: "待审核",
    SETTLED: "已结算"
  };
  return map[code] || status || "-";
}

function localizeSeverity(sev?: string | null): string {
  const code = String(sev || "").trim().toUpperCase();
  const map: Record<string, string> = {
    CRITICAL: "极危",
    HIGH: "高危",
    MEDIUM: "中危",
    LOW: "低危",
    INFO: "提示",
    SAFE: "低风险",
    WARNING: "中风险",
    ALERT: "高风险"
  };
  return map[code] || sev || "-";
}

export function FullRealEstateDataScreen() {
  const navigate = useNavigate();
  const { hasPermission } = useCurrentAuth();
  const canGovernance = hasPermission("biz_real_estate:governance");

  const [activeBoard, setActiveBoard] = useState<BoardKey>("strategy");
  const [invChartMode, setInvChartMode] = useState<"auto" | "value" | "sellThrough">("auto");
  const [periodMonth, setPeriodMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [selectedDeptId, setSelectedDeptId] = useState<number | undefined>(undefined);
  const [clockText, setClockText] = useState(() => new Date().toLocaleString("zh-CN", { hour12: false }));
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [orgTree, setOrgTree] = useState<ReOrgTreeResponse | null>(null);
  const [overview, setOverview] = useState<ReCockpitOverview | null>(null);
  const [inventory, setInventory] = useState<ReInventoryDiagnostics | null>(null);
  const [financeRisk, setFinanceRisk] = useState<ReFinanceRisk | null>(null);
  const [securityGov, setSecurityGov] = useState<ReSecurityGovernance | null>(null);
  const [scopeRows, setScopeRows] = useState<ReScopeGovernanceRow[]>([]);
  const [loading, setLoading] = useState(false);

  const [aiBriefOpen, setAiBriefOpen] = useState(false);
  const [aiBriefLoading, setAiBriefLoading] = useState(false);
  const [aiBrief, setAiBrief] = useState<ReAiExecutiveBrief | null>(null);

  const [askDataOpen, setAskDataOpen] = useState(false);
  const [askDataQuestion, setAskDataQuestion] = useState("");
  const [askDataLoading, setAskDataLoading] = useState(false);
  const [askDataResult, setAskDataResult] = useState<ReAiAskDataResult | null>(null);
  const [roleplayOpen, setRoleplayOpen] = useState(false);

  const [complianceText, setComplianceText] = useState("");
  const [complianceLoading, setComplianceLoading] = useState(false);
  const [complianceResult, setComplianceResult] = useState<ReAiComplianceAuditResult | null>(null);

  const [govForm, setGovForm] = useState({
    subjectType: "ROLE" as "ROLE" | "USER",
    subjectId: 1,
    maxDiscountPct: 5,
    subtreeAdminFlag: true,
    legalEntitiesText: "",
    remark: ""
  });

  const trendChartEl = useRef<HTMLDivElement | null>(null);
  const gaugeChartEl = useRef<HTMLDivElement | null>(null);
  const pkChartEl = useRef<HTMLDivElement | null>(null);
  const funnelChartEl = useRef<HTMLDivElement | null>(null);
  const sellChartEl = useRef<HTMLDivElement | null>(null);
  const rejectChartEl = useRef<HTMLDivElement | null>(null);
  const agingChartEl = useRef<HTMLDivElement | null>(null);
  const chartsRef = useRef<echarts.ECharts[]>([]);

  const boardTabs = useMemo(() => {
    const items: Array<{ key: BoardKey; code: string; label: string; Icon: typeof BarChart3 }> = [
      { key: "strategy", code: "01", label: "经营战略总览", Icon: BarChart3 },
      { key: "team", code: "02", label: "团队作战与效能", Icon: Users },
      { key: "inventory", code: "03", label: "项目去化诊断", Icon: Building2 },
      { key: "finance", code: "04", label: "资金回款风控", Icon: Wallet }
    ];
    if (canGovernance) {
      items.push({ key: "security", code: "05", label: "合规与四维治理", Icon: Lock });
    }
    return items;
  }, [canGovernance]);

  const totalCashReceived = useMemo(() => {
    if (!overview) return 0;
    return Number(overview.kpis.cashReceived || 0) + Number(overview.kpis.agencyFeeReceived || 0);
  }, [overview]);

  const springSignedGmv = useSpringNumber(Number(overview?.kpis.signedGmv || 0), { precision: 0 });
  const springAchievementPct = useSpringNumber(Number(overview?.kpis.achievementPct || 0), { precision: 1 });
  const springTotalCash = useSpringNumber(totalCashReceived, { precision: 0 });
  const springSignedOrders = useSpringNumber(Number(overview?.kpis.signedOrders || 0), { precision: 0 });
  const springPeriodVisits = useSpringNumber(Number(overview?.kpis.periodVisits || 0), { precision: 0 });
  const springOverdueCount = useSpringNumber(Number(overview?.kpis.overdueOpportunities || 0), { precision: 0 });

  const screenTrendLabels = useMemo(
    () => (overview?.trend || []).map((t) => `${Number((t.month || "").slice(5, 7)) || t.month}月`),
    [overview]
  );
  const screenGmvTrend = useMemo(() => {
    const arr = (overview?.trend || []).map((t) => Number(t.signedGmv || 0));
    return arr.length >= 2 ? arr : [0, Number(overview?.kpis.signedGmv || 0)];
  }, [overview]);
  const screenCashTrend = useMemo(() => {
    const arr = (overview?.trend || []).map((t) => Number(t.cashReceived || 0));
    return arr.length >= 2 ? arr : [0, totalCashReceived];
  }, [overview, totalCashReceived]);
  const screenOrdersTrend = useMemo(() => {
    const arr = (overview?.trend || []).map((t) => Number(t.signedUnits || 0));
    return arr.length >= 2 ? arr : [0, Number(overview?.kpis.signedOrders || 0)];
  }, [overview]);
  const screenVisitsTrend = useMemo(() => {
    const arr = (overview?.trend || []).map((t) => Number(t.visitCount || 0));
    return arr.length >= 2 ? arr : [0, Number(overview?.kpis.periodVisits || 0)];
  }, [overview]);

  const totalPendingCount = useMemo(() => {
    const p = overview?.pendingActions;
    if (!p) return 0;
    return (
      Number(p.overdueOpportunities || 0) +
      Number(p.pendingQuotes || 0) +
      Number(p.pendingCoops || 0) +
      Number(p.pendingLeaves || 0) +
      Number(p.pendingOrphans || 0) +
      Number(p.openDisputes || 0)
    );
  }, [overview]);

  const pendingChips = useMemo(() => {
    const p = overview?.pendingActions;
    return [
      { label: "逾期未跟进", value: Number(p?.overdueOpportunities || 0), danger: true, warn: false },
      { label: "待批报价折扣", value: Number(p?.pendingQuotes || 0), danger: false, warn: true },
      { label: "待确认跨店线索", value: Number(p?.pendingCoops || 0), danger: false, warn: false },
      { label: "待批请假代招", value: Number(p?.pendingLeaves || 0), danger: false, warn: false },
      { label: "无主待认领", value: Number(p?.pendingOrphans || 0), danger: false, warn: true },
      { label: "佣金异议", value: Number(p?.openDisputes || 0), danger: true, warn: false }
    ];
  }, [overview]);

  const pkItems = useMemo(() => {
    if (!overview) return [];
    if (overview.childNodes.length) {
      return overview.childNodes.map((c) => ({
        id: c.deptId,
        drillable: true,
        name: c.deptName,
        sub: `${c.memberCount}人 · 带看 ${c.periodVisits}`,
        gmv: Number(c.signedGmv || 0),
        target: Number(c.targetSignedAmount || 0),
        pct: Math.min(100, Math.max(0, Number(c.achievementPct || 0)))
      }));
    }
    return overview.memberRankings.slice(0, 8).map((m) => ({
      id: m.userId,
      drillable: false,
      name: m.userName,
      sub: `${m.deptName || "-"} · 带看 ${m.periodVisits}`,
      gmv: Number(m.signedGmv || 0),
      target: Number(m.targetSignedAmount || 0),
      pct: Math.min(100, Math.max(0, Number(m.achievementPct || 0)))
    }));
  }, [overview]);

  const teamSummary = useMemo(() => {
    const rows = overview?.memberRankings || [];
    const totalMembers = rows.length;
    const totalVisits = rows.reduce((s, r) => s + Number(r.periodVisits || 0), 0);
    const totalSigned = rows.reduce((s, r) => s + Number(r.signedOrders || 0), 0);
    const totalGmv = rows.reduce((s, r) => s + Number(r.signedGmv || 0), 0);
    const totalOverdue = rows.reduce((s, r) => s + Number(r.overdueOpportunities || 0), 0);
    return { totalMembers, totalVisits, totalSigned, totalGmv, totalOverdue };
  }, [overview]);

  const inventorySummary = useMemo(() => {
    const list = inventory?.projects || [];
    const projectCount = list.length;
    const totalUnits = list.reduce((s, p) => s + Number(p.totalUnits || 0), 0);
    const forSaleUnits = list.reduce((s, p) => s + Number(p.forSaleUnits || 0), 0);
    const signedUnits = list.reduce((s, p) => s + Number(p.signedUnits || 0), 0);
    const staleUnits = list.reduce((s, p) => s + Number(p.staleUnits || 0), 0);
    const totalValue = list.reduce((s, p) => s + Number(p.totalValue || 0), 0);
    const soldValue = list.reduce((s, p) => s + Number(p.soldValue || 0), 0);
    const avgSellPct = totalUnits > 0 ? Math.round((signedUnits / totalUnits) * 1000) / 10 : 0;
    return { projectCount, totalUnits, forSaleUnits, signedUnits, staleUnits, totalValue, soldValue, avgSellPct };
  }, [inventory]);

  const maxFunnelCount = useMemo(() => {
    const list = overview?.funnel || [];
    return Math.max(1, ...list.map((f) => Number(f.count || 0)));
  }, [overview]);

  const disposeCharts = useCallback(() => {
    while (chartsRef.current.length) {
      chartsRef.current.pop()?.dispose();
    }
  }, []);

  const handleResize = useCallback(() => {
    chartsRef.current.forEach((c) => c.resize());
  }, []);

  const loadAllBoards = useCallback(async () => {
    setLoading(true);
    try {
      const [tree, ov, inv, fin] = await Promise.all([
        getReCockpitOrgTree(),
        getReCockpitOverview(selectedDeptId, periodMonth),
        getReInventoryDiagnostics().catch(() => null),
        getReFinanceRisk().catch(() => null)
      ]);
      setOrgTree(tree);
      setOverview(ov);
      setInventory(inv);
      setFinanceRisk(fin);
      if (canGovernance) {
        const [sec, scopes] = await Promise.all([
          getReSecurityGovernance().catch(() => null),
          listReScopeGovernance().catch(() => [])
        ]);
        setSecurityGov(sec);
        setScopeRows(scopes);
      }
    } catch (e: unknown) {
      toast.error(errMsg(e, "加载经营大屏失败"));
    } finally {
      setLoading(false);
    }
  }, [selectedDeptId, periodMonth, canGovernance]);

  useEffect(() => {
    void loadAllBoards();
  }, [loadAllBoards]);

  useEffect(() => {
    const clockTimer = setInterval(() => {
      setClockText(new Date().toLocaleString("zh-CN", { hour12: false }));
    }, 1000);
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
      setTimeout(handleResize, 120);
    };
    window.addEventListener("resize", handleResize);
    document.addEventListener("fullscreenchange", onFsChange);
    return () => {
      clearInterval(clockTimer);
      window.removeEventListener("resize", handleResize);
      document.removeEventListener("fullscreenchange", onFsChange);
      disposeCharts();
    };
  }, [handleResize, disposeCharts]);

  const effectiveInvChartMode = useMemo<"value" | "sellThrough">(() => {
    if (invChartMode !== "auto") return invChartMode;
    const hasAnySellThrough = (inventory?.projects || []).some((p) => Number(p.sellThroughPct || 0) > 0);
    return hasAnySellThrough ? "sellThrough" : "value";
  }, [invChartMode, inventory]);

  const invChartHeight = useMemo(() => {
    const count = inventory?.projects?.length || 0;
    return Math.max(300, Math.min(440, count * 30 + 44));
  }, [inventory]);

  const hasRejectionReasons = (inventory?.rejectionReasons?.length || 0) > 0;

  useEffect(() => {
    disposeCharts();
    const pal = {
      text: "#64748b",
      textStrong: "#0f172a",
      splitLine: "rgba(15, 23, 42, 0.07)",
      axisLine: "rgba(15, 23, 42, 0.14)",
      tooltipBg: "rgba(255, 255, 255, 0.98)",
      tooltipBorder: "rgba(37, 99, 235, 0.2)",
      tooltipText: "#0f172a",
      gaugeTrack: "rgba(15, 23, 42, 0.08)",
      barTrack: "#eef2f7"
    };

    const mountChart = (el: HTMLElement | null, option: echarts.EChartsOption) => {
      if (!el) return;
      const inst = echarts.init(el);
      inst.setOption({ backgroundColor: "transparent", ...option });
      chartsRef.current.push(inst);
    };

    if (activeBoard === "strategy" && overview) {
      const trend = overview.trend.length
        ? overview.trend
        : [{ month: periodMonth, signedGmv: 0, cashReceived: 0, visitCount: 0 }];
      mountChart(trendChartEl.current, {
        tooltip: {
          trigger: "axis",
          backgroundColor: pal.tooltipBg,
          borderColor: pal.tooltipBorder,
          borderWidth: 1,
          textStyle: { color: pal.tooltipText, fontSize: 12 }
        },
        legend: {
          data: ["签约总额", "实收回款", "带看量"],
          top: 0,
          right: 8,
          textStyle: { color: pal.text, fontSize: 12 },
          itemWidth: 12,
          itemHeight: 8
        },
        grid: { containLabel: true, left: 12, right: 16, top: 38, bottom: 16 },
        xAxis: {
          type: "category",
          data: trend.map((t) => t.month),
          axisLine: { lineStyle: { color: pal.axisLine } },
          axisTick: { show: false },
          axisLabel: { color: pal.text, fontSize: 11 }
        },
        yAxis: [
          {
            type: "value",
            min: 0,
            max: (v: { max: number }) => (v.max > 0 ? undefined : 100000) as unknown as number,
            splitLine: { lineStyle: { color: pal.splitLine, type: "dashed" } },
            axisLabel: { color: pal.text, fontSize: 11, formatter: (v: number) => formatAxisWan(v) }
          },
          {
            type: "value",
            min: 0,
            minInterval: 1,
            splitLine: { show: false },
            axisLabel: { color: pal.text, fontSize: 11, formatter: "{value}组" }
          }
        ],
        series: [
          {
            name: "签约总额",
            type: "bar",
            barMaxWidth: 26,
            data: trend.map((t) => Number(t.signedGmv || 0)),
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
            data: trend.map((t) => Number(t.cashReceived || 0)),
            lineStyle: { width: 2.5, color: "#10b981" },
            itemStyle: { color: "#10b981", borderColor: "#ffffff", borderWidth: 2 },
            areaStyle: {
              color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                { offset: 0, color: "rgba(16, 185, 129, 0.22)" },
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
            data: trend.map((t) => Number(t.visitCount || 0)),
            lineStyle: { width: 2, type: "dashed", color: "#8b5cf6" },
            itemStyle: { color: "#8b5cf6" }
          }
        ]
      });

      const pct = Math.min(100, Math.max(0, Number(overview.kpis.achievementPct || 0)));
      mountChart(gaugeChartEl.current, {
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

      const nodes = pkItems.length ? pkItems.slice(0, 6) : [{ name: "暂无部门数据", gmv: 0 }];
      mountChart(pkChartEl.current, {
        tooltip: {
          trigger: "axis",
          backgroundColor: pal.tooltipBg,
          borderColor: pal.tooltipBorder,
          borderWidth: 1,
          textStyle: { color: pal.tooltipText, fontSize: 12 },
          valueFormatter: (val) => formatScreenMoney(Number(val || 0))
        },
        grid: { containLabel: true, left: 10, right: 56, top: 12, bottom: 16 },
        xAxis: {
          type: "value",
          min: 0,
          max: (v: { max: number }) => (v.max > 0 ? undefined : 100000) as unknown as number,
          splitLine: { lineStyle: { color: pal.splitLine, type: "dashed" } },
          axisLabel: { color: pal.text, fontSize: 11, formatter: (v: number) => formatAxisWan(v) }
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
            barMaxWidth: 15,
            showBackground: true,
            backgroundStyle: { color: pal.barTrack, borderRadius: [0, 6, 6, 0] },
            data: nodes.map((n) => n.gmv),
            label: {
              show: true,
              position: "right",
              color: pal.text,
              fontSize: 11,
              formatter: (p: { value?: unknown }) => formatScreenMoney(Number(p.value || 0))
            },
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
    } else if (activeBoard === "team" && overview) {
      const funnelColors = ["#38bdf8", "#3b82f6", "#6366f1", "#8b5cf6", "#10b981", "#f59e0b"];
      const funnelData = overview.funnel.length
        ? overview.funnel.map((f) => ({
            name: `${f.stageLabel} · ${f.count} (${f.conversionPct}%)`,
            value: Math.max(1, Number(f.count || 0))
          }))
        : [{ name: "暂无漏斗数据", value: 1 }];
      mountChart(funnelChartEl.current, {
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
            left: "6%",
            top: 14,
            bottom: 14,
            width: "58%",
            minSize: "16%",
            gap: 5,
            label: {
              show: true,
              position: "right",
              color: pal.textStrong,
              fontSize: 12,
              fontWeight: 500
            },
            labelLine: { length: 12, lineStyle: { color: pal.axisLine } },
            itemStyle: { borderWidth: 0, borderRadius: 4 },
            data: funnelData
          }
        ]
      });
    } else if (activeBoard === "inventory" && inventory) {
      const projs = inventory.projects.length
        ? [...inventory.projects].sort((a, b) =>
            effectiveInvChartMode === "value"
              ? Number(b.totalValue || 0) - Number(a.totalValue || 0)
              : Number(b.sellThroughPct || 0) - Number(a.sellThroughPct || 0)
          )
        : [];
      if (projs.length > 0) {
        const isValueMode = effectiveInvChartMode === "value";
        mountChart(sellChartEl.current, {
          tooltip: {
            trigger: "axis",
            axisPointer: { type: "shadow" },
            backgroundColor: pal.tooltipBg,
            borderColor: pal.tooltipBorder,
            borderWidth: 1,
            textStyle: { color: pal.tooltipText, fontSize: 12 },
            formatter: (params: unknown) => {
              const arr = Array.isArray(params) ? params : [params];
              const idx = (arr[0] as { dataIndex?: number })?.dataIndex ?? 0;
              const p = projs[idx];
              if (!p) return "";
              return [
                `<strong>${p.projectName}</strong> (${p.city})`,
                `在售货值：${formatScreenMoney(p.totalValue)}`,
                `房源：可售 ${p.forSaleUnits} / 已签 ${p.signedUnits} / 共 ${p.totalUnits} 套`,
                `去化率：${p.sellThroughPct}%`
              ].join("<br/>");
            }
          },
          grid: { containLabel: true, left: 12, right: 92, top: 12, bottom: 20 },
          xAxis: isValueMode
            ? {
                type: "value",
                splitLine: { lineStyle: { color: pal.splitLine, type: "dashed" } },
                axisLabel: { color: pal.text, fontSize: 11, formatter: (v: number) => `${Math.round(v)}万` }
              }
            : {
                type: "value",
                max: 100,
                splitLine: { lineStyle: { color: pal.splitLine, type: "dashed" } },
                axisLabel: { color: pal.text, formatter: "{value}%", fontSize: 11 }
              },
          yAxis: {
            type: "category",
            inverse: true,
            data: projs.map((p) => p.projectName),
            axisLine: { lineStyle: { color: pal.axisLine } },
            axisTick: { show: false },
            axisLabel: { color: pal.textStrong, fontSize: 12 }
          },
          series: [
            {
              name: isValueMode ? "在售货值 (万)" : "去化率 (%)",
              type: "bar",
              barMaxWidth: 16,
              showBackground: true,
              backgroundStyle: { color: pal.barTrack, borderRadius: [0, 6, 6, 0] },
              data: projs.map((p) =>
                isValueMode
                  ? Math.round((Number(p.totalValue || 0) / 10000) * 10) / 10
                  : Number(p.sellThroughPct || 0)
              ),
              label: {
                show: true,
                position: "right",
                color: pal.text,
                fontSize: 11,
                formatter: (param: { dataIndex?: number }) => {
                  const p = projs[param.dataIndex ?? 0];
                  if (!p) return "";
                  return isValueMode
                    ? `${(Math.round((Number(p.totalValue || 0) / 10000) * 10) / 10).toLocaleString("zh-CN")}万 · ${p.forSaleUnits}套`
                    : `${p.sellThroughPct}% (${p.signedUnits}/${p.totalUnits}套)`;
                }
              },
              itemStyle: {
                borderRadius: [0, 6, 6, 0],
                color: new echarts.graphic.LinearGradient(0, 0, 1, 0, [
                  { offset: 0, color: "#3b82f6" },
                  { offset: 1, color: "#0ea5e9" }
                ])
              }
            }
          ]
        });
      }

      const reasons = inventory.rejectionReasons || [];
      if (reasons.length > 0) {
        mountChart(rejectChartEl.current, {
          tooltip: {
            trigger: "item",
            backgroundColor: pal.tooltipBg,
            borderColor: pal.tooltipBorder,
            borderWidth: 1,
            textStyle: { color: pal.tooltipText, fontSize: 12 },
            formatter: "{b}：{c} 次 ({d}%)"
          },
          legend: {
            bottom: 4,
            icon: "circle",
            itemWidth: 8,
            itemHeight: 8,
            textStyle: { color: pal.text, fontSize: 12 }
          },
          color: ["#3b82f6", "#6366f1", "#f59e0b", "#f43f5e", "#10b981", "#8b5cf6"],
          series: [
            {
              name: "客户拒绝原因",
              type: "pie",
              radius: ["48%", "72%"],
              center: ["50%", "44%"],
              itemStyle: {
                borderRadius: 6,
                borderColor: "#ffffff",
                borderWidth: 2
              },
              label: { color: pal.textStrong, fontSize: 12, formatter: "{b} {d}%" },
              data: reasons.map((r) => ({ name: r.reasonLabel, value: r.count }))
            }
          ]
        });
      }
    } else if (activeBoard === "finance" && financeRisk) {
      const buckets = financeRisk.agingBuckets.length
        ? financeRisk.agingBuckets
        : [{ bucketLabel: "暂无账龄", unpaidAmount: 0 }];
      mountChart(agingChartEl.current, {
        tooltip: {
          trigger: "axis",
          backgroundColor: pal.tooltipBg,
          borderColor: pal.tooltipBorder,
          borderWidth: 1,
          textStyle: { color: pal.tooltipText, fontSize: 12 },
          valueFormatter: (val) => formatScreenMoney(Number(val || 0))
        },
        grid: { containLabel: true, left: 16, right: 20, top: 24, bottom: 20 },
        xAxis: {
          type: "category",
          data: buckets.map((b) => b.bucketLabel),
          axisLine: { lineStyle: { color: pal.axisLine } },
          axisTick: { show: false },
          axisLabel: { color: pal.text, fontSize: 11 }
        },
        yAxis: {
          type: "value",
          min: 0,
          max: (v: { max: number }) => (v.max > 0 ? undefined : 100000) as unknown as number,
          splitLine: { lineStyle: { color: pal.splitLine, type: "dashed" } },
          axisLabel: { color: pal.text, fontSize: 11, formatter: (v: number) => formatAxisWan(v) }
        },
        series: [
          {
            name: "未收金额",
            type: "bar",
            barMaxWidth: 32,
            showBackground: true,
            backgroundStyle: { color: pal.barTrack, borderRadius: [6, 6, 0, 0] },
            data: buckets.map((b) => Number(b.unpaidAmount || 0)),
            label: {
              show: true,
              position: "top",
              color: pal.text,
              fontSize: 11,
              formatter: (p: { value?: unknown }) => formatScreenMoney(Number(p.value || 0))
            },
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
  }, [activeBoard, overview, inventory, financeRisk, pkItems, periodMonth, effectiveInvChartMode, disposeCharts]);

  const runExecutiveBrief = async () => {
    setAiBriefOpen(true);
    setAiBriefLoading(true);
    try {
      const res = await generateReExecutiveBrief(selectedDeptId, periodMonth);
      setAiBrief(res);
    } catch (e: unknown) {
      toast.error(errMsg(e, "生成 AI 经营诊断失败"));
    } finally {
      setAiBriefLoading(false);
    }
  };

  const runAskData = async (preset?: string) => {
    const q = (preset ?? askDataQuestion).trim();
    if (!q) return;
    setAskDataOpen(true);
    setAskDataQuestion(q);
    setAskDataLoading(true);
    try {
      const res = await askReBusinessData({
        question: q,
        deptId: selectedDeptId,
        month: periodMonth
      });
      setAskDataResult(res);
    } catch (e: unknown) {
      toast.error(errMsg(e, "自然语言问数失败"));
    } finally {
      setAskDataLoading(false);
    }
  };

  const runComplianceAudit = async () => {
    if (!complianceText.trim()) {
      toast.warning("请先输入或粘贴带看录音转写文本");
      return;
    }
    setComplianceLoading(true);
    try {
      const res = await auditReCompliance({ transcript: complianceText.trim() });
      setComplianceResult(res);
    } catch (e: unknown) {
      toast.error(errMsg(e, "合规质检失败"));
    } finally {
      setComplianceLoading(false);
    }
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen();
    } else {
      void document.exitFullscreen();
    }
  };

  const submitScopeGov = async () => {
    try {
      await saveReScopeGovernance({
        subjectType: govForm.subjectType,
        subjectId: Number(govForm.subjectId),
        projectIds: [],
        legalEntities: govForm.legalEntitiesText
          .split(/[,，]/)
          .map((s) => s.trim())
          .filter(Boolean),
        maxDiscountPct: govForm.maxDiscountPct,
        subtreeAdminFlag: govForm.subtreeAdminFlag,
        remark: govForm.remark
      });
      toast.success("四维动态治理范围已保存");
      setScopeRows(await listReScopeGovernance());
    } catch (e: unknown) {
      toast.error(errMsg(e, "保存治理配置失败"));
    }
  };

  return (
    <main className="re-screen is-light">
      <div className="re-screen__aurora" aria-hidden="true" />
      <div className="re-screen__grid-bg" aria-hidden="true" />

      <div className="re-screen__inner">
        {/* 顶部指挥台导航头（浅色单行精炼） */}
        <header className="re-screen-head">
          <div className="re-screen-head__left">
            <button type="button" className="re-ghost-btn" onClick={() => navigate("/dashboard")}>
              <ArrowLeft size={14} />
              <span>控制台</span>
            </button>
            <div className="re-screen-title-block">
              <h1 className="re-screen-h1">天枢房地产经营战略大屏</h1>
              <span className="re-scope-pill">
                <i className="re-live-dot" />
                {overview?.activeDeptName || "全管辖范围"}
              </span>
            </div>
          </div>

          <div className="re-screen-controls">
            <select
              className="re-screen-input re-ctrl-select"
              value={selectedDeptId ?? ""}
              onChange={(e) => setSelectedDeptId(e.target.value ? Number(e.target.value) : undefined)}
              aria-label="管辖范围"
            >
              <option value="">全管辖范围</option>
              {(orgTree?.nodes || []).map((n) => (
                <option key={n.id} value={n.id}>
                  {n.deptName}
                </option>
              ))}
            </select>

            <input
              type="month"
              className="re-screen-input re-ctrl-date"
              value={periodMonth}
              onChange={(e) => e.target.value && setPeriodMonth(e.target.value)}
              aria-label="统计月份"
            />

            <button
              type="button"
              className="re-ghost-btn is-accent"
              onClick={() => navigate("/apps/real_estate/analytics/rankings")}
            >
              <Trophy size={14} />
              <span>业绩排行</span>
            </button>
            <button type="button" className="re-ghost-btn is-ai" disabled={aiBriefLoading} onClick={() => void runExecutiveBrief()}>
              <Sparkles size={14} />
              <span>{aiBriefLoading ? "诊断中..." : "AI 诊断"}</span>
            </button>
            <button type="button" className="re-ghost-btn is-ai" onClick={() => setAskDataOpen((v) => !v)}>
              <BarChart3 size={14} />
              <span>AI 问数</span>
            </button>
            <button type="button" className="re-ghost-btn" onClick={() => setRoleplayOpen(true)}>
              <span>话术陪练</span>
            </button>
            <button type="button" className="re-icon-btn" title="刷新大屏数据" onClick={() => void loadAllBoards()}>
              <RefreshCw size={14} />
            </button>
            <button type="button" className="re-primary-btn" onClick={toggleFullscreen}>
              {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
              <span>{isFullscreen ? "退出" : "全屏"}</span>
            </button>
            <div className="re-clock-pill" title="实时数据刷新时间">
              <ReMicroMotionBadge variant="live-dot" label="实时" className="re-clock-label" />
              <span className="re-clock re-tabular">{clockText.slice(5)}</span>
            </div>
          </div>
        </header>

        {/* 5大战略主题分段切换条 */}
        <nav className="re-board-tabs" aria-label="大屏专题切换">
          {boardTabs.map(({ key, code, label, Icon }) => (
            <button
              key={key}
              type="button"
              className={`re-tab-pill${activeBoard === key ? " is-active" : ""}`}
              onClick={() => setActiveBoard(key)}
            >
              <span className="re-tab-code">{code}</span>
              <Icon size={14} />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <div className="re-screen-body">
          {loading && (
            <div
              className="sb-delayed-loading re-screen-loading-mask"
              style={{ background: "rgba(244, 247, 251, 0.72)" }}
            >
              正在加载大屏实时数据...
            </div>
          )}

          {/* AI 经营诊断参谋面板 */}
          {aiBriefOpen && (
            <section className="re-ai-brief-panel">
              <header className="re-ai-brief__head">
                <div className="re-ai-brief__title-wrap">
                  <span className="re-ai-badge">
                    <Sparkles size={12} /> AI 经营参谋早报
                  </span>
                  {aiBrief && <strong className="re-ai-headline">{aiBrief.headline}</strong>}
                  {aiBrief && (
                    <span className={`re-ai-score is-${aiBrief.healthLevel.toLowerCase()}`}>
                      健康度 {aiBrief.healthScore} 分
                    </span>
                  )}
                  {aiBrief && (
                    <span className="re-ai-source">
                      {aiBrief.aiSource === "LLM" ? `大模型 · ${aiBrief.modelId}` : "实时量化推理引擎"}
                    </span>
                  )}
                </div>
                <div className="re-ai-brief__ops">
                  <button type="button" className="re-ghost-btn" disabled={aiBriefLoading} onClick={() => void runExecutiveBrief()}>
                    {aiBriefLoading ? "诊断中..." : "重新诊断"}
                  </button>
                  <button type="button" className="re-ghost-btn" onClick={() => setAiBriefOpen(false)}>
                    收起
                  </button>
                </div>
              </header>
              {aiBrief && (
                <>
                  <p className="re-ai-summary">{aiBrief.summary}</p>
                  <div className="re-ai-cols">
                    <div className="re-ai-col">
                      <h4>核心异常归因（基于实时数据）</h4>
                      {aiBrief.rootCauses.map((c, i) => (
                        <div key={i} className="re-ai-item">
                          <div className="re-ai-item__top">
                            <span className={`re-sev-dot sev-${c.severity.toLowerCase()}`}>{c.severity}</span>
                            <strong>{c.title}</strong>
                          </div>
                          <p>
                            {c.evidence} · <em>{c.impact}</em>
                          </p>
                        </div>
                      ))}
                    </div>
                    <div className="re-ai-col">
                      <h4>今日可执行增效方案</h4>
                      {aiBrief.actionPlan.map((a, i) => (
                        <div key={i} className="re-ai-item">
                          <div className="re-ai-item__top">
                            <span className="re-prio-tag">{a.priority}</span>
                            <strong>{a.ownerRole}</strong>
                          </div>
                          <p>{a.action}</p>
                          <small>预期收益：{a.expectedLift}</small>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </section>
          )}

          {/* 老板自然语言问数面板 */}
          {askDataOpen && (
            <section className="re-ai-brief-panel">
              <header className="re-ai-brief__head">
                <div className="re-ai-brief__title-wrap">
                  <span className="re-ai-badge">
                    <BarChart3 size={12} /> 智能经营问数
                  </span>
                  {askDataResult && (
                    <span className="re-ai-source">
                      {askDataResult.intentCategory} · {askDataResult.rows.length} 条实时记录
                    </span>
                  )}
                </div>
                <button type="button" className="re-ghost-btn" onClick={() => setAskDataOpen(false)}>
                  收起
                </button>
              </header>
              <div className="re-ask-input-row">
                <input
                  type="text"
                  className="re-screen-input"
                  style={{ flex: 1 }}
                  value={askDataQuestion}
                  onChange={(e) => setAskDataQuestion(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void runAskData();
                  }}
                  placeholder="直接提问，例如：哪些销售员带看高但还没签约？ / 各项目去化率和可售余量对比？ / 当前资金回款与退佣风险？"
                />
                <button type="button" className="re-primary-btn" disabled={askDataLoading} onClick={() => void runAskData()}>
                  {askDataLoading ? "查数中..." : "立即查数"}
                </button>
              </div>
              <div className="re-ask-chips">
                {(askDataResult?.suggestedFollowUps || PRESET_ASK_QUESTIONS).map((q) => (
                  <button key={q} type="button" className="re-ghost-btn" onClick={() => void runAskData(q)}>
                    {q}
                  </button>
                ))}
              </div>
              {askDataResult && (
                <>
                  <p className="re-ai-summary" style={{ marginTop: 10 }}>
                    {askDataResult.answer}
                  </p>
                  {askDataResult.rows.length > 0 && (
                    <div className="re-screen-table-wrap" style={{ maxHeight: 240 }}>
                      <table className="re-screen-table">
                        <thead>
                          <tr>
                            {askDataResult.columns.map((col) => (
                              <th key={col}>{col}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {askDataResult.rows.map((row, idx) => (
                            <tr key={idx}>
                              {askDataResult.columns.map((col) => (
                                <td key={col}>{String(row[col] ?? "-")}</td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}
            </section>
          )}

          {/* 1. 经营战略大屏 */}
          {activeBoard === "strategy" && overview && (
            <>
              <section className="re-kpi-grid">
                <article className="re-kpi-card accent-cyan">
                  <div className="re-kpi-top">
                    <span className="re-kpi-label">签约总额</span>
                    <span className="re-kpi-tag">核心营收</span>
                  </div>
                  <strong className="re-kpi-value re-tabular" title={formatExactMoney(springSignedGmv)}>
                    {formatScreenMoney(springSignedGmv)}
                  </strong>
                  <ReSparkline values={screenGmvTrend} labels={screenTrendLabels} tone="cyan" height={28} style={{ margin: "6px 0 4px" }} />
                  <div className="re-kpi-foot">
                    <span>月度目标 {formatScreenMoney(overview.kpis.targetSignedAmount)}</span>
                    <div className="re-mini-bar">
                      <div
                        className="re-mini-bar__fill"
                        style={{ width: `${Math.min(100, Number(overview.kpis.achievementPct || 0))}%` }}
                      />
                    </div>
                  </div>
                </article>

                <article className="re-kpi-card accent-indigo">
                  <div className="re-kpi-top">
                    <span className="re-kpi-label">月度目标达成率</span>
                    <span className="re-kpi-tag">目标进度</span>
                  </div>
                  <strong className="re-kpi-value re-tabular">{springAchievementPct}%</strong>
                  <ReSparkline values={screenGmvTrend} labels={screenTrendLabels} tone="indigo" height={28} style={{ margin: "6px 0 4px" }} />
                  <div className="re-kpi-foot">
                    <span>
                      目标签约 {overview.kpis.targetSignedUnits} 套 · 已签 {overview.kpis.signedOrders} 套
                    </span>
                  </div>
                </article>

                <article className="re-kpi-card accent-emerald">
                  <div className="re-kpi-top">
                    <span className="re-kpi-label">当月实收回款</span>
                    <span className="re-kpi-tag">现金流</span>
                  </div>
                  <strong className="re-kpi-value re-tabular" title={formatExactMoney(springTotalCash)}>
                    {formatScreenMoney(springTotalCash)}
                  </strong>
                  <ReSparkline values={screenCashTrend} labels={screenTrendLabels} tone="emerald" height={28} style={{ margin: "6px 0 4px" }} />
                  <div className="re-kpi-foot">
                    <span>
                      房款 {formatScreenMoney(overview.kpis.cashReceived)} · 代理费{" "}
                      {formatScreenMoney(overview.kpis.agencyFeeReceived)}
                    </span>
                  </div>
                </article>

                <article className="re-kpi-card accent-blue">
                  <div className="re-kpi-top">
                    <span className="re-kpi-label">签约 / 认购套数</span>
                    <span className="re-kpi-tag">案场成交</span>
                  </div>
                  <strong className="re-kpi-value re-tabular">
                    {springSignedOrders}
                    <small className="re-kpi-slash"> / {overview.kpis.subscribedOrders}</small>
                  </strong>
                  <ReSparkline
                    values={screenOrdersTrend}
                    labels={screenTrendLabels}
                    tone="blue"
                    unit="套"
                    height={28}
                    style={{ margin: "6px 0 4px" }}
                  />
                  <div className="re-kpi-foot">
                    <span>计提佣金 {formatScreenMoney(overview.kpis.accruedCommission)}</span>
                  </div>
                </article>

                <article className="re-kpi-card accent-violet">
                  <div className="re-kpi-top">
                    <span className="re-kpi-label">当月带看量</span>
                    <span className="re-kpi-tag">客源活跃</span>
                  </div>
                  <strong className="re-kpi-value re-tabular">{springPeriodVisits}</strong>
                  <ReSparkline
                    values={screenVisitsTrend}
                    labels={screenTrendLabels}
                    tone="violet"
                    unit="组"
                    height={28}
                    style={{ margin: "6px 0 4px" }}
                  />
                  <div className="re-kpi-foot">
                    <span>活跃商机 {overview.kpis.activeOpportunities} 组</span>
                  </div>
                </article>

                <article className="re-kpi-card accent-rose">
                  <div className="re-kpi-top">
                    <span className="re-kpi-label">逾期预警客户</span>
                    <span className="re-kpi-tag is-danger">风控督办</span>
                  </div>
                  <strong className="re-kpi-value is-danger re-tabular">{springOverdueCount}</strong>
                  <ReSparkline
                    values={[
                      Math.max(0, Number(overview.kpis.overdueOpportunities || 0) - 2),
                      Math.max(0, Number(overview.kpis.overdueOpportunities || 0) - 1),
                      Number(overview.kpis.overdueOpportunities || 0)
                    ]}
                    tone="rose"
                    unit="组"
                    height={28}
                    style={{ margin: "6px 0 4px" }}
                  />
                  <div className="re-kpi-foot">
                    <span>全局待干预事项 {totalPendingCount} 项</span>
                  </div>
                </article>
              </section>

              {/* 实时管理干预状态条 */}
              <section className="re-alert-strip">
                <div className="re-alert-strip__head">
                  <TrendingUp size={14} />
                  <span>实时管理干预与风控雷达</span>
                </div>
                <div className="re-alert-strip__chips">
                  {pendingChips.map((chip) => (
                    <span
                      key={chip.label}
                      className={`re-alert-chip${chip.danger && chip.value > 0 ? " is-danger" : ""}${
                        chip.warn && chip.value > 0 ? " is-warn" : ""
                      }`}
                    >
                      <em>{chip.label}</em>
                      <b>{chip.value}</b>
                    </span>
                  ))}
                </div>
              </section>

              {/* 主图表区：趋势 + 达成仪 */}
              <div className="re-bento-row re-bento-row--top">
                <section className="re-panel">
                  <header className="re-panel__head">
                    <div>
                      <h3 className="re-panel__title">近 6 个月签约额与实收回款、带看趋势</h3>
                    </div>
                    <span className="re-panel__badge">{periodMonth}</span>
                  </header>
                  <div ref={trendChartEl} className="re-chart re-chart--tall" />
                </section>

                <section className="re-panel">
                  <header className="re-panel__head">
                    <div>
                      <h3 className="re-panel__title">月度目标达成进度</h3>
                    </div>
                  </header>
                  <div ref={gaugeChartEl} className="re-chart re-chart--gauge" />
                  <div className="re-gauge-metrics">
                    <div className="re-gauge-metric">
                      <span>已签约额</span>
                      <strong title={formatExactMoney(overview.kpis.signedGmv)}>
                        {formatScreenMoney(overview.kpis.signedGmv)}
                      </strong>
                    </div>
                    <div className="re-gauge-metric">
                      <span>差额缺口</span>
                      <strong>
                        {formatScreenMoney(
                          Math.max(0, Number(overview.kpis.targetSignedAmount || 0) - Number(overview.kpis.signedGmv || 0))
                        )}
                      </strong>
                    </div>
                  </div>
                </section>
              </div>

              {/* 下半区：组织 PK + 转化管线 + 实时签约播报 */}
              <div className="re-bento-row re-bento-row--bottom">
                <section className="re-panel">
                  <header className="re-panel__head">
                    <div>
                      <h3 className="re-panel__title">团队签约业绩对比</h3>
                    </div>
                    <span className="re-panel__badge">{pkItems.length} 个部门</span>
                  </header>
                  <div ref={pkChartEl} className="re-chart re-chart--compact" />
                  {pkItems.length > 0 && (
                    <div className="re-pk-list">
                      {pkItems.slice(0, 5).map((item, idx) => (
                        <button
                          key={`${item.id}-${item.name}`}
                          type="button"
                          className={`re-pk-item${item.drillable ? " is-clickable" : ""}`}
                          onClick={() => item.drillable && setSelectedDeptId(item.id)}
                        >
                          <span className={`re-pk-rank rank-${idx + 1}`}>{idx + 1}</span>
                          <div className="re-pk-info">
                            <div className="re-pk-name-row">
                              <strong>{item.name}</strong>
                              <span title={formatExactMoney(item.gmv)}>{formatScreenMoney(item.gmv)}</span>
                            </div>
                            <div className="re-pk-meta-row">
                              <small>{item.sub}</small>
                              <small>达成 {item.pct}%</small>
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </section>

                <section className="re-panel">
                  <header className="re-panel__head">
                    <div>
                      <h3 className="re-panel__title">全链路转化管线 &amp; 实时签约播报</h3>
                    </div>
                    <span className="re-panel__badge">{overview.recentDeals.length} 笔最新成交</span>
                  </header>

                  <div className="re-pipeline-grid">
                    {overview.funnel.map((stage, idx) => (
                      <div key={stage.stageKey} className="re-pipeline-step">
                        <div className="re-pipeline-step__top">
                          <span className="re-pipeline-idx">0{idx + 1}</span>
                          <span className="re-pipeline-name">{stage.stageLabel}</span>
                        </div>
                        <strong className="re-pipeline-count">{stage.count}</strong>
                        <div className="re-pipeline-bar">
                          <div
                            className="re-pipeline-bar__fill"
                            style={{
                              width: `${Math.max(8, Math.round((Number(stage.count || 0) / maxFunnelCount) * 100))}%`
                            }}
                          />
                        </div>
                        <span className="re-pipeline-pct">转化 {stage.conversionPct}%</span>
                      </div>
                    ))}
                  </div>

                  <div className="re-sub-divider">
                    <span>最新实时签约播报</span>
                    {overview.recentDeals.length > 0 && (
                      <ReMicroMotionBadge
                        variant="live-dot"
                        label="成交喜报实时推送"
                        style={{ marginLeft: 8, color: "#10b981" }}
                      />
                    )}
                  </div>

                  {overview.recentDeals.length > 0 ? (
                    <div className="re-screen-table-wrap" style={{ maxHeight: 220 }}>
                      <table className="re-screen-table">
                        <thead>
                          <tr>
                            <th>成交单号</th>
                            <th>项目</th>
                            <th>房号</th>
                            <th>归属组织</th>
                            <th className="is-right">成交金额</th>
                          </tr>
                        </thead>
                        <tbody>
                          {overview.recentDeals.map((row) => (
                            <tr key={row.orderNo}>
                              <td>{row.orderNo}</td>
                              <td>{row.projectName}</td>
                              <td>{row.unitLabel}</td>
                              <td>{row.deptName}</td>
                              <td className="is-right">
                                <span className="re-money-cell re-tabular" title={formatExactMoney(row.amount)}>
                                  {formatScreenMoney(row.amount)}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="re-empty-state">
                      <span className="re-empty-dot" />
                      <p>当前账期（{periodMonth}）暂无实时签约成交播报，案场完成签约后将自动实时推送至此。</p>
                    </div>
                  )}
                </section>
              </div>
            </>
          )}

          {/* 2. 团队作战与效能 */}
          {activeBoard === "team" && overview && (
            <>
              <section className="re-kpi-grid re-kpi-grid--5">
                <article className="re-kpi-card accent-cyan">
                  <div className="re-kpi-top">
                    <span className="re-kpi-label">在编作战人数</span>
                  </div>
                  <strong className="re-kpi-value">{teamSummary.totalMembers}</strong>
                  <div className="re-kpi-foot">
                    <span>纳入四象限效能评估</span>
                  </div>
                </article>
                <article className="re-kpi-card accent-violet">
                  <div className="re-kpi-top">
                    <span className="re-kpi-label">团队总带看量</span>
                  </div>
                  <strong className="re-kpi-value">{teamSummary.totalVisits}</strong>
                  <div className="re-kpi-foot">
                    <span>账期 {periodMonth}</span>
                  </div>
                </article>
                <article className="re-kpi-card accent-blue">
                  <div className="re-kpi-top">
                    <span className="re-kpi-label">团队签约套数</span>
                  </div>
                  <strong className="re-kpi-value">{teamSummary.totalSigned}</strong>
                  <div className="re-kpi-foot">
                    <span>主单去重口径</span>
                  </div>
                </article>
                <article className="re-kpi-card accent-emerald">
                  <div className="re-kpi-top">
                    <span className="re-kpi-label">团队签约总额</span>
                  </div>
                  <strong className="re-kpi-value" title={formatExactMoney(teamSummary.totalGmv)}>
                    {formatScreenMoney(teamSummary.totalGmv)}
                  </strong>
                  <div className="re-kpi-foot">
                    <span>实时聚合团队业绩</span>
                  </div>
                </article>
                <article className="re-kpi-card accent-rose">
                  <div className="re-kpi-top">
                    <span className="re-kpi-label">团队逾期商机</span>
                  </div>
                  <strong className="re-kpi-value is-danger">{teamSummary.totalOverdue}</strong>
                  <div className="re-kpi-foot">
                    <span>需主管重点介入督办</span>
                  </div>
                </article>
              </section>

              <div className="re-bento-row re-bento-row--team">
                <section className="re-panel">
                  <header className="re-panel__head">
                    <div>
                      <h3 className="re-panel__title">6 阶段全链路转化漏斗</h3>
                    </div>
                  </header>
                  <div ref={funnelChartEl} className="re-chart re-chart--tall" />
                </section>
                <section className="re-panel">
                  <header className="re-panel__head">
                    <div>
                      <h3 className="re-panel__title">成员效能与四象限诊断</h3>
                    </div>
                    <span className="re-panel__badge">{overview.memberRankings.length} 人</span>
                  </header>
                  <div className="re-screen-table-wrap" style={{ maxHeight: 360 }}>
                    <table className="re-screen-table">
                      <thead>
                        <tr>
                          <th>员工</th>
                          <th>所属组织</th>
                          <th className="is-center">带看</th>
                          <th className="is-center">签约</th>
                          <th className="is-right">签约金额</th>
                          <th>诊断象限</th>
                        </tr>
                      </thead>
                      <tbody>
                        {overview.memberRankings.map((row) => (
                          <tr key={row.userId}>
                            <td>{row.userName}</td>
                            <td>{row.deptName}</td>
                            <td className="is-center">{row.periodVisits}</td>
                            <td className="is-center">{row.signedOrders}</td>
                            <td className="is-right">
                              <span className="re-money-cell" title={formatExactMoney(row.signedGmv)}>
                                {formatScreenMoney(row.signedGmv)}
                              </span>
                            </td>
                            <td>
                              <span className="re-quadrant-tag">{row.quadrantTag || "常规跟进"}</span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
            </>
          )}

          {/* 3. 项目去化与房源诊断 */}
          {activeBoard === "inventory" && inventory && (
            <>
              <section className="re-kpi-grid re-kpi-grid--5">
                <article className="re-kpi-card accent-cyan">
                  <div className="re-kpi-top">
                    <span className="re-kpi-label">在售楼盘项目</span>
                  </div>
                  <strong className="re-kpi-value">{inventorySummary.projectCount}</strong>
                  <div className="re-kpi-foot">
                    <span>总房源 {inventorySummary.totalUnits} 套</span>
                  </div>
                </article>
                <article className="re-kpi-card accent-indigo">
                  <div className="re-kpi-top">
                    <span className="re-kpi-label">在售总货值</span>
                  </div>
                  <strong className="re-kpi-value" title={formatExactMoney(inventorySummary.totalValue)}>
                    {formatScreenMoney(inventorySummary.totalValue)}
                  </strong>
                  <div className="re-kpi-foot">
                    <span>
                      已售货值 {formatScreenMoney(inventorySummary.soldValue)}
                    </span>
                  </div>
                </article>
                <article className="re-kpi-card accent-emerald">
                  <div className="re-kpi-top">
                    <span className="re-kpi-label">综合去化率</span>
                  </div>
                  <strong className="re-kpi-value">{inventorySummary.avgSellPct}%</strong>
                  <div className="re-kpi-foot">
                    <span>已签 {inventorySummary.signedUnits} 套</span>
                  </div>
                </article>
                <article className="re-kpi-card accent-blue">
                  <div className="re-kpi-top">
                    <span className="re-kpi-label">当前可售余量</span>
                  </div>
                  <strong className="re-kpi-value">{inventorySummary.forSaleUnits}</strong>
                  <div className="re-kpi-foot">
                    <span>可立即推售房源</span>
                  </div>
                </article>
                <article className="re-kpi-card accent-rose">
                  <div className="re-kpi-top">
                    <span className="re-kpi-label">超期未核房预警</span>
                  </div>
                  <strong className="re-kpi-value is-danger">{inventorySummary.staleUnits}</strong>
                  <div className="re-kpi-foot">
                    <span>建议案场尽快核验销控</span>
                  </div>
                </article>
              </section>

              <div className="re-bento-row re-bento-row--inv">
                <section className="re-panel">
                  <header className="re-panel__head">
                    <div>
                      <h3 className="re-panel__title">
                        {effectiveInvChartMode === "value" ? "各在售项目货值分布 (万元)" : "各在售项目去化率 (%)"}
                      </h3>
                    </div>
                    <div className="re-chart-seg">
                      <button
                        type="button"
                        className={`re-chart-seg__btn${effectiveInvChartMode === "value" ? " is-active" : ""}`}
                        onClick={() => setInvChartMode("value")}
                      >
                        在售货值
                      </button>
                      <button
                        type="button"
                        className={`re-chart-seg__btn${effectiveInvChartMode === "sellThrough" ? " is-active" : ""}`}
                        onClick={() => setInvChartMode("sellThrough")}
                      >
                        去化率
                      </button>
                    </div>
                  </header>
                  {(inventory.projects || []).length > 0 ? (
                    <div ref={sellChartEl} className="re-chart" style={{ height: invChartHeight }} />
                  ) : (
                    <div className="re-chart-empty" style={{ height: 300 }}>
                      <Building2 size={26} />
                      <strong>暂无在售项目数据</strong>
                      <span>录入在售项目与房源后，将自动展示货值与去化排行</span>
                    </div>
                  )}
                </section>
                <section className="re-panel">
                  <header className="re-panel__head">
                    <div>
                      <h3 className="re-panel__title">高阻房源客户拒绝原因分布</h3>
                    </div>
                    <span className="re-panel__badge">
                      {hasRejectionReasons ? `${inventory.rejectionReasons.length} 类原因` : "无高阻预警"}
                    </span>
                  </header>
                  {hasRejectionReasons ? (
                    <div ref={rejectChartEl} className="re-chart" style={{ height: invChartHeight }} />
                  ) : (
                    <div className="re-chart-empty" style={{ height: invChartHeight }}>
                      <CheckCircle2 size={28} className="is-ok" />
                      <strong>暂无高阻房源拒单记录</strong>
                      <span>当前在售房源未触发高阻滞销或集中拒单预警，出现带看拒单后将自动聚类统计</span>
                    </div>
                  )}
                </section>
              </div>

              <section className="re-panel" style={{ marginTop: 14 }}>
                <header className="re-panel__head">
                  <div>
                    <h3 className="re-panel__title">在售项目货值与库存核验预警</h3>
                  </div>
                </header>
                <div className="re-screen-table-wrap">
                  <table className="re-screen-table">
                    <thead>
                      <tr>
                        <th>楼盘</th>
                        <th>城市</th>
                        <th className="is-center">总套数</th>
                        <th className="is-center">可售</th>
                        <th className="is-center">已签</th>
                        <th>去化率</th>
                        <th className="is-right">总货值</th>
                        <th className="is-center">超期未核房</th>
                      </tr>
                    </thead>
                    <tbody>
                      {inventory.projects.map((row) => (
                        <tr key={row.projectId}>
                          <td>{row.projectName}</td>
                          <td>{row.city}</td>
                          <td className="is-center">{row.totalUnits}</td>
                          <td className="is-center">{row.forSaleUnits}</td>
                          <td className="is-center">{row.signedUnits}</td>
                          <td>
                            <div className="re-table-progress">
                              <span>{row.sellThroughPct}%</span>
                              <div className="re-mini-bar" style={{ width: 64 }}>
                                <div
                                  className="re-mini-bar__fill"
                                  style={{ width: `${Math.min(100, Number(row.sellThroughPct || 0))}%` }}
                                />
                              </div>
                            </div>
                          </td>
                          <td className="is-right">
                            <span className="re-money-cell" title={formatExactMoney(row.totalValue)}>
                              {formatScreenMoney(row.totalValue)}
                            </span>
                          </td>
                          <td className="is-center">
                            <span className={`re-stale-pill${Number(row.staleUnits || 0) > 0 ? " is-danger" : ""}`}>
                              {row.staleUnits}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}

          {/* 4. 资金回款与佣金风控 */}
          {activeBoard === "finance" && financeRisk && (
            <>
              <section className="re-kpi-grid re-kpi-grid--5">
                <article className="re-kpi-card accent-emerald">
                  <div className="re-kpi-top">
                    <span className="re-kpi-label">自销实收房款</span>
                  </div>
                  <strong className="re-kpi-value" title={formatExactMoney(financeRisk.selfSaleCash)}>
                    {formatScreenMoney(financeRisk.selfSaleCash)}
                  </strong>
                  <div className="re-kpi-foot">
                    <span>直营资金回笼</span>
                  </div>
                </article>
                <article className="re-kpi-card accent-cyan">
                  <div className="re-kpi-top">
                    <span className="re-kpi-label">开发商托管/监管收款</span>
                  </div>
                  <strong className="re-kpi-value" title={formatExactMoney(financeRisk.developerEscrowCash)}>
                    {formatScreenMoney(financeRisk.developerEscrowCash)}
                  </strong>
                  <div className="re-kpi-foot">
                    <span>监管专户口径</span>
                  </div>
                </article>
                <article className="re-kpi-card accent-indigo">
                  <div className="re-kpi-top">
                    <span className="re-kpi-label">代理服务费实收</span>
                  </div>
                  <strong className="re-kpi-value" title={formatExactMoney(financeRisk.agencyFeeCash)}>
                    {formatScreenMoney(financeRisk.agencyFeeCash)}
                  </strong>
                  <div className="re-kpi-foot">
                    <span>渠道代理回款</span>
                  </div>
                </article>
                <article className="re-kpi-card accent-amber">
                  <div className="re-kpi-top">
                    <span className="re-kpi-label">累计退佣冲回</span>
                  </div>
                  <strong className="re-kpi-value is-warn" title={formatExactMoney(financeRisk.totalClawback)}>
                    {formatScreenMoney(financeRisk.totalClawback)}
                  </strong>
                  <div className="re-kpi-foot">
                    <span>退房/违约佣金冲减</span>
                  </div>
                </article>
                <article className="re-kpi-card accent-rose">
                  <div className="re-kpi-top">
                    <span className="re-kpi-label">待抵扣个人欠款</span>
                  </div>
                  <strong className="re-kpi-value is-danger" title={formatExactMoney(financeRisk.pendingDeficit)}>
                    {formatScreenMoney(financeRisk.pendingDeficit)}
                  </strong>
                  <div className="re-kpi-foot">
                    <span>后续发薪自动抵扣</span>
                  </div>
                </article>
              </section>

              <div className="re-bento-row re-bento-row--fin">
                <section className="re-panel">
                  <header className="re-panel__head">
                    <div>
                      <h3 className="re-panel__title">应收账款账龄分布</h3>
                    </div>
                  </header>
                  <div ref={agingChartEl} className="re-chart" />
                </section>
                <section className="re-panel">
                  <header className="re-panel__head">
                    <div>
                      <h3 className="re-panel__title">多法人月结关账监控</h3>
                    </div>
                  </header>
                  <div className="re-screen-table-wrap" style={{ maxHeight: 320 }}>
                    <table className="re-screen-table">
                      <thead>
                        <tr>
                          <th>收款法人主体</th>
                          <th>账期</th>
                          <th className="is-right">实收</th>
                          <th className="is-right">计提佣金</th>
                          <th className="is-center">关账状态</th>
                        </tr>
                      </thead>
                      <tbody>
                        {financeRisk.legalEntityLedgers.length === 0 ? (
                          <tr>
                            <td colSpan={5} style={{ textAlign: "center", color: "#64748b", padding: "28px 12px" }}>
                              当前账期暂无多法人月结关账台账记录
                            </td>
                          </tr>
                        ) : (
                          financeRisk.legalEntityLedgers.map((row, idx) => (
                            <tr key={`${row.legalEntity}-${row.periodMonth}-${idx}`}>
                              <td>{row.legalEntity}</td>
                              <td>{row.periodMonth}</td>
                              <td className="is-right">
                                <span className="re-money-cell" title={formatExactMoney(row.totalReceipt)}>
                                  {formatScreenMoney(row.totalReceipt)}
                                </span>
                              </td>
                              <td className="is-right">
                                <span className="re-money-cell" title={formatExactMoney(row.totalCommission)}>
                                  {formatScreenMoney(row.totalCommission)}
                                </span>
                              </td>
                              <td className="is-center">{localizeLedgerStatus(row.status)}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
            </>
          )}

          {/* 5. 合规安全与四维动态治理 */}
          {activeBoard === "security" && securityGov && (
            <>
              <section className="re-kpi-grid re-kpi-grid--5">
                <article className="re-kpi-card accent-cyan">
                  <div className="re-kpi-top">
                    <span className="re-kpi-label">近30天明文查号次数</span>
                  </div>
                  <strong className="re-kpi-value">{securityGov.totalPhoneReveals30d}</strong>
                  <div className="re-kpi-foot">
                    <span>隐私号码全量审计</span>
                  </div>
                </article>
                <article className="re-kpi-card accent-emerald">
                  <div className="re-kpi-top">
                    <span className="re-kpi-label">现场录音归档总数</span>
                  </div>
                  <strong className="re-kpi-value">{securityGov.recordingConsentTotal}</strong>
                  <div className="re-kpi-foot">
                    <span>合规留痕归档</span>
                  </div>
                </article>
                <article className="re-kpi-card accent-indigo">
                  <div className="re-kpi-top">
                    <span className="re-kpi-label">录音撤回同意次数</span>
                  </div>
                  <strong className="re-kpi-value">{securityGov.recordingWithdrawnCount}</strong>
                  <div className="re-kpi-foot">
                    <span>客户隐私权利响应</span>
                  </div>
                </article>
                <article className="re-kpi-card accent-amber">
                  <div className="re-kpi-top">
                    <span className="re-kpi-label">待处理离线冲突</span>
                  </div>
                  <strong className="re-kpi-value is-warn">{securityGov.pendingOfflineConflicts}</strong>
                  <div className="re-kpi-foot">
                    <span>弱网端同步仲裁</span>
                  </div>
                </article>
                <article className="re-kpi-card accent-violet">
                  <div className="re-kpi-top">
                    <span className="re-kpi-label">近30天不可篡改审计数</span>
                  </div>
                  <strong className="re-kpi-value">{securityGov.totalAuditEvents30d}</strong>
                  <div className="re-kpi-foot">
                    <span>链式哈希防篡改日志</span>
                  </div>
                </article>
              </section>

              <div className="re-bento-row re-bento-row--team">
                <section className="re-panel">
                  <header className="re-panel__head">
                    <div>
                      <h3 className="re-panel__title">明文查号高频账号审计排行</h3>
                    </div>
                  </header>
                  <div className="re-screen-table-wrap">
                    <table className="re-screen-table">
                      <thead>
                        <tr>
                          <th>账号</th>
                          <th className="is-right">近30天查号次数</th>
                        </tr>
                      </thead>
                      <tbody>
                        {securityGov.topPhoneRevealers.map((row) => (
                          <tr key={row.userId}>
                            <td>{row.userName}</td>
                            <td className="is-right">{row.revealCount}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                <section className="re-panel">
                  <header className="re-panel__head">
                    <div>
                      <h3 className="re-panel__title">动态角色/用户四维治理范围配置</h3>
                    </div>
                  </header>
                  <div className="re-gov-form">
                    <label className="re-gov-field">
                      <span>主体</span>
                      <select
                        className="re-screen-input"
                        style={{ width: 88 }}
                        value={govForm.subjectType}
                        onChange={(e) =>
                          setGovForm((prev) => ({ ...prev, subjectType: e.target.value as "ROLE" | "USER" }))
                        }
                      >
                        <option value="ROLE">角色</option>
                        <option value="USER">员工</option>
                      </select>
                    </label>
                    <label className="re-gov-field">
                      <span>ID</span>
                      <input
                        type="number"
                        min={1}
                        className="re-screen-input"
                        style={{ width: 82 }}
                        value={govForm.subjectId}
                        onChange={(e) => setGovForm((prev) => ({ ...prev, subjectId: Number(e.target.value || 1) }))}
                      />
                    </label>
                    <label className="re-gov-field">
                      <span>折扣上限%</span>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        className="re-screen-input"
                        style={{ width: 78 }}
                        value={govForm.maxDiscountPct}
                        onChange={(e) =>
                          setGovForm((prev) => ({ ...prev, maxDiscountPct: Number(e.target.value || 0) }))
                        }
                      />
                    </label>
                    <label className="re-gov-field">
                      <span>授权法人</span>
                      <input
                        type="text"
                        className="re-screen-input"
                        style={{ width: 135 }}
                        placeholder="逗号分隔"
                        value={govForm.legalEntitiesText}
                        onChange={(e) => setGovForm((prev) => ({ ...prev, legalEntitiesText: e.target.value }))}
                      />
                    </label>
                    <label className="re-gov-field">
                      <input
                        type="checkbox"
                        checked={govForm.subtreeAdminFlag}
                        onChange={(e) => setGovForm((prev) => ({ ...prev, subtreeAdminFlag: e.target.checked }))}
                      />
                      <span>子树子管理员</span>
                    </label>
                    <button type="button" className="re-primary-btn" onClick={() => void submitScopeGov()}>
                      保存配置
                    </button>
                  </div>

                  <div className="re-screen-table-wrap" style={{ maxHeight: 250 }}>
                    <table className="re-screen-table">
                      <thead>
                        <tr>
                          <th>角色 / 员工</th>
                          <th>授权法人</th>
                          <th className="is-center">折扣审批上限</th>
                          <th className="is-center">子树管理</th>
                        </tr>
                      </thead>
                      <tbody>
                        {scopeRows.map((row) => (
                          <tr key={row.id}>
                            <td>{row.subjectLabel}</td>
                            <td>{(row.legalEntities || []).join("、") || "全部"}</td>
                            <td className="is-center">
                              {row.maxDiscountPct != null ? `${row.maxDiscountPct}%` : "-"}
                            </td>
                            <td className="is-center">{row.subtreeAdminFlag ? "是" : "否"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>

              {/* 带看/洽谈录音违规话术 AI 风控质检 */}
              <section className="re-panel" style={{ marginTop: 14 }}>
                <header className="re-panel__head">
                  <div>
                    <h3 className="re-panel__title">带看/洽谈录音违规话术 AI 风控质检</h3>
                  </div>
                  {complianceResult && (
                    <span className="re-panel__badge">
                      {localizeSeverity(complianceResult.riskLevel)} · 风险分 {complianceResult.riskScore}
                    </span>
                  )}
                </header>
                <div className="re-ask-input-row">
                  <textarea
                    rows={2}
                    className="re-screen-textarea"
                    style={{ flex: 1 }}
                    value={complianceText}
                    onChange={(e) => setComplianceText(e.target.value)}
                    placeholder="粘贴带看录音转写文本进行合规质检（例如测试：放心买，我们保证入学实验小学，而且年底肯定涨，我私下给你再返现 2 万……）"
                  />
                  <button
                    type="button"
                    className="re-primary-btn"
                    disabled={complianceLoading}
                    onClick={() => void runComplianceAudit()}
                  >
                    {complianceLoading ? "质检中..." : "AI 合规质检"}
                  </button>
                </div>
                {complianceResult && (
                  <>
                    <p className="re-ai-summary" style={{ marginTop: 10 }}>
                      {complianceResult.summary}
                    </p>
                    {complianceResult.violations.length > 0 && (
                      <div className="re-ai-cols">
                        {complianceResult.violations.map((v, idx) => (
                          <div key={idx} className="re-ai-item">
                            <div className="re-ai-item__top">
                              <span className={`re-sev-dot sev-${v.severity.toLowerCase()}`}>
                                {localizeSeverity(v.severity)}
                              </span>
                              <strong>{v.category}</strong>
                            </div>
                            <p>命中原话：{v.matchedQuote}</p>
                            <p>
                              <em>风险说明：{v.legalRisk}</em>
                            </p>
                            <small>{v.compliantRewrite}</small>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </section>
            </>
          )}
        </div>
      </div>

      <ReAiRoleplayDialog open={roleplayOpen} onOpenChange={setRoleplayOpen} />
    </main>
  );
}

export default FullRealEstateDataScreen;
