import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  ChevronDown,
  FileCheck2,
  Monitor,
  RefreshCw,
  TrendingUp,
  Trophy,
  Users,
  Wallet
} from "lucide-react";
import { http } from "@saas-basics/core-sdk/http";
import {
  createTenant,
  fetchTenantBills,
  fetchTenantMeteringSummary,
  fetchTenantPage,
  fetchTenantQuotas,
  type TenantBillRow,
  type TenantMeteringSummary,
  type TenantQuotaOverview,
  type TenantRow
} from "@saas-basics/core-sdk/api/tenant";
import { createIamUser, fetchIamDepartments, fetchIamUsers, type IamUserRow } from "@saas-basics/core-sdk/api/iam";
import { fetchOperationLogs, type OperationLog } from "@saas-basics/core-sdk/api/audit";
import { fetchAiModels, fetchAiRuns, type AiModelConfigRow, type AiRunRow } from "@saas-basics/core-sdk/api/ai";
import { fetchJvmInfo, type JvmInfoData } from "@saas-basics/core-sdk/api/system";
import { fetchSchedulerJobs, type SchedulerJobRow } from "@saas-basics/core-sdk/api/scheduler";
import type { PluginSlotContext } from "@saas-basics/plugin-sdk";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Input,
  ModalDialog,
  StatusBadge
} from "@saas-basics/ui";
import {
  getReCockpitOverview,
  getReFinanceRisk,
  getReInventoryDiagnostics,
  getReSalesRankings,
  getReSecurityGovernance,
  listProjectFloorPlans,
  type ReCockpitOverview,
  type ReFinanceRisk,
  type ReInventoryDiagnostics,
  type ReSalesRankingsResponse,
  type ReSecurityGovernance
} from "../api";
import { formatExactMoney } from "../utils/re-money";
import { useSpringNumber } from "./hooks/useSpringNumber";
import { ReSparkline } from "./components/ReSparkline";
import { EstateHomeTasks } from "./components/EstateHomeTasks";
import { ReManagementAiBriefingPanel } from "./components/ReManagementAiBriefingPanel";
import "./ReExecutiveDashboard.css";

interface ProbeStep {
  name: string;
  desc: string;
  status: "PENDING" | "RUNNING" | "PASSED" | "FAILED";
  latency: string;
  error?: string;
}

function unwrapList<T>(val: unknown): T[] {
  if (Array.isArray(val)) return val as T[];
  if (val && typeof val === "object" && Array.isArray((val as { records?: unknown[] }).records)) {
    return (val as { records: T[] }).records;
  }
  return [];
}

function countDeptNodes(arr: unknown[]): number {
  return arr.reduce<number>((sum, item) => {
    const node = item as { children?: unknown[] };
    return sum + 1 + (Array.isArray(node?.children) ? countDeptNodes(node.children) : 0);
  }, 0);
}

export function ReExecutiveDashboard({ ctx }: { ctx: PluginSlotContext }) {
  const navigate = useNavigate();
  const isPlatformScope = ctx.isPlatformScope ?? (!ctx.currentTenantCode || ctx.currentTenantCode.toLowerCase() === "platform");
  const canReAnalytics = ctx.hasPermission("biz_real_estate:analytics");
  const canManageUsers = ctx.hasPermission("iam:user:write") || ctx.hasPermission("iam:user:create") || isPlatformScope;
  const canOpsProbe = ctx.hasPermission("system:monitor:read") || ctx.hasPermission("biz_real_estate:governance") || isPlatformScope;
  const currentTenantId = Number(ctx.currentTenantId || 1);

  const [periodMonth, setPeriodMonth] = useState(() => new Date().toISOString().slice(0, 7));

  // Real-estate executive state
  const [reOverview, setReOverview] = useState<ReCockpitOverview | null>(null);
  const [reRankings, setReRankings] = useState<ReSalesRankingsResponse | null>(null);
  const [reInventory, setReInventory] = useState<ReInventoryDiagnostics | null>(null);
  const [reFinance, setReFinance] = useState<ReFinanceRisk | null>(null);
  const [reSecurity, setReSecurity] = useState<ReSecurityGovernance | null>(null);

  // Platform governance & ops state
  const [tenants, setTenants] = useState<TenantRow[]>([]);
  const [users, setUsers] = useState<IamUserRow[]>([]);
  const [deptNodeCount, setDeptNodeCount] = useState(0);
  const [operationLogs, setOperationLogs] = useState<OperationLog[]>([]);
  const [meteringSummary, setMeteringSummary] = useState<TenantMeteringSummary | null>(null);
  const [tenantQuotaOverview, setTenantQuotaOverview] = useState<TenantQuotaOverview | null>(null);
  const [tenantBills, setTenantBills] = useState<TenantBillRow[]>([]);
  const [aiModels, setAiModels] = useState<AiModelConfigRow[]>([]);
  const [aiRuns, setAiRuns] = useState<AiRunRow[]>([]);
  const [schedulerJobs, setSchedulerJobs] = useState<SchedulerJobRow[]>([]);
  const [jvmInfo, setJvmInfo] = useState<JvmInfoData | null>(null);
  const [gatewayLatencyMs, setGatewayLatencyMs] = useState(0);

  // Modals
  const [probeVisible, setProbeVisible] = useState(false);
  const [probing, setProbing] = useState(false);
  const [probeProgress, setProbeProgress] = useState(0);
  const [probeSteps, setProbeSteps] = useState<ProbeStep[]>([]);

  const [quickUserVisible, setQuickUserVisible] = useState(false);
  const [userForm, setUserForm] = useState({ username: "", password: "", nickname: "", mobile: "" });

  const [quickTenantVisible, setQuickTenantVisible] = useState(false);
  const [tenantForm, setTenantForm] = useState({ tenantCode: "", tenantName: "" });

  const loadRealEstateLayer = useCallback(async () => {
    const [ov, rk, inv, fin, sec] = await Promise.allSettled([
      getReCockpitOverview(undefined, periodMonth),
      getReSalesRankings("MONTH", periodMonth),
      getReInventoryDiagnostics(),
      getReFinanceRisk(),
      getReSecurityGovernance()
    ]);
    if (ov.status === "fulfilled") setReOverview(ov.value);
    if (rk.status === "fulfilled") setReRankings(rk.value);
    if (inv.status === "fulfilled") setReInventory(inv.value);
    if (fin.status === "fulfilled") setReFinance(fin.value);
    if (sec.status === "fulfilled") setReSecurity(sec.value);
  }, [periodMonth]);

  const loadPlatformLayer = useCallback(async () => {
    if (!canOpsProbe && !canManageUsers) return;
    const t0 = performance.now();
    const [tRes, uRes, dRes, logRes, mRes, qRes, bRes, aiMRes, aiRRes, jobRes, jvmRes] = await Promise.allSettled([
      isPlatformScope ? fetchTenantPage() : Promise.resolve([]),
      canManageUsers ? fetchIamUsers() : Promise.resolve([]),
      canManageUsers ? fetchIamDepartments() : Promise.resolve([]),
      canOpsProbe ? fetchOperationLogs() : Promise.resolve([]),
      canOpsProbe ? fetchTenantMeteringSummary() : Promise.resolve(null),
      canOpsProbe ? fetchTenantQuotas(currentTenantId) : Promise.resolve(null),
      canOpsProbe ? fetchTenantBills() : Promise.resolve([]),
      canOpsProbe ? fetchAiModels() : Promise.resolve([]),
      canOpsProbe ? fetchAiRuns() : Promise.resolve([]),
      canOpsProbe ? fetchSchedulerJobs() : Promise.resolve([]),
      canOpsProbe ? fetchJvmInfo() : Promise.resolve(null)
    ]);
    setGatewayLatencyMs(Math.round(performance.now() - t0));
    if (tRes.status === "fulfilled") setTenants(unwrapList<TenantRow>(tRes.value));
    if (uRes.status === "fulfilled") setUsers(unwrapList<IamUserRow>(uRes.value));
    if (dRes.status === "fulfilled") setDeptNodeCount(countDeptNodes(Array.isArray(dRes.value) ? dRes.value : []));
    if (logRes.status === "fulfilled") setOperationLogs(unwrapList<OperationLog>(logRes.value));
    if (mRes.status === "fulfilled") setMeteringSummary(mRes.value);
    if (qRes.status === "fulfilled") setTenantQuotaOverview(qRes.value);
    if (bRes.status === "fulfilled") setTenantBills(Array.isArray(bRes.value) ? bRes.value : []);
    if (aiMRes.status === "fulfilled") setAiModels(Array.isArray(aiMRes.value) ? aiMRes.value : []);
    if (aiRRes.status === "fulfilled") setAiRuns(unwrapList<AiRunRow>(aiRRes.value));
    if (jobRes.status === "fulfilled") setSchedulerJobs(Array.isArray(jobRes.value) ? jobRes.value : []);
    if (jvmRes.status === "fulfilled") setJvmInfo(jvmRes.value);
  }, [isPlatformScope, currentTenantId, canOpsProbe, canManageUsers]);

  useEffect(() => {
    void loadRealEstateLayer();
  }, [loadRealEstateLayer]);

  useEffect(() => {
    void loadPlatformLayer();
  }, [loadPlatformLayer]);

  const totalRealEstateCash =
    Number(reOverview?.kpis.cashReceived || 0) + Number(reOverview?.kpis.agencyFeeReceived || 0);

  const totalUnpaidAmount = useMemo(
    () => (reFinance?.agingBuckets || []).reduce((acc, b) => acc + Number(b.unpaidAmount || 0), 0),
    [reFinance]
  );

  const inventorySummary = useMemo(() => {
    const list = reInventory?.projects || [];
    const totalUnits = list.reduce((s, p) => s + Number(p.totalUnits || 0), 0);
    const forSaleUnits = list.reduce((s, p) => s + Number(p.forSaleUnits || 0), 0);
    const signedUnits = list.reduce((s, p) => s + Number(p.signedUnits || 0), 0);
    const staleUnits = list.reduce((s, p) => s + Number(p.staleUnits || 0), 0);
    const sellThroughPct = totalUnits > 0 ? Math.round((signedUnits * 1000) / totalUnits) / 10 : 0;
    return { projectCount: list.length, totalUnits, forSaleUnits, signedUnits, staleUnits, sellThroughPct };
  }, [reInventory]);

  const springSignedGmv = useSpringNumber(Number(reOverview?.kpis.signedGmv || 0), { precision: 0 });
  const springRealEstateCash = useSpringNumber(totalRealEstateCash, { precision: 0 });
  const springSignedOrders = useSpringNumber(Number(reOverview?.kpis.signedOrders || 0), { precision: 0 });
  const springPeriodVisits = useSpringNumber(Number(reOverview?.kpis.periodVisits || 0), { precision: 0 });
  const springSellThroughPct = useSpringNumber(inventorySummary.sellThroughPct, { precision: 1 });

  const sparkLabels = useMemo(
    () => (reOverview?.trend || []).map((t) => `${Number((t.month || "").slice(5, 7)) || t.month}月`),
    [reOverview]
  );
  const sparkGmvSeries = useMemo(() => {
    const arr = (reOverview?.trend || []).map((t) => Number(t.signedGmv || 0));
    return arr.length >= 2 ? arr : [0, 0, 0, 0, 0, Number(reOverview?.kpis.signedGmv || 0)];
  }, [reOverview]);
  const sparkCashSeries = useMemo(() => {
    const arr = (reOverview?.trend || []).map((t) => Number(t.cashReceived || 0));
    return arr.length >= 2 ? arr : [0, 0, 0, 0, 0, totalRealEstateCash];
  }, [reOverview, totalRealEstateCash]);
  const sparkSignedSeries = useMemo(() => {
    const arr = (reOverview?.trend || []).map((t) => Number(t.signedUnits || 0));
    return arr.length >= 2 ? arr : [0, 0, 0, 0, 0, Number(reOverview?.kpis.signedOrders || 0)];
  }, [reOverview]);
  const sparkVisitsSeries = useMemo(() => {
    const arr = (reOverview?.trend || []).map((t) => Number(t.visitCount || 0));
    return arr.length >= 2 ? arr : [0, 0, 0, 0, 0, Number(reOverview?.kpis.periodVisits || 0)];
  }, [reOverview]);
  const sparkInventorySeries = useMemo(() => {
    const list = (reInventory?.projects || []).slice(0, 8);
    if (list.length >= 2) {
      return list.map((p) => {
        const total = Number(p.totalUnits || 0);
        return total > 0 ? Math.round((Number(p.signedUnits || 0) * 1000) / total) / 10 : 0;
      });
    }
    return [0, inventorySummary.sellThroughPct];
  }, [reInventory, inventorySummary.sellThroughPct]);
  const sparkInventoryLabels = useMemo(
    () => (reInventory?.projects || []).slice(0, 8).map((p) => p.projectName || "项目"),
    [reInventory]
  );

  const pendingRiskAlerts = useMemo(() => {
    const p = reOverview?.pendingActions;
    if (!p) return [];
    return [
      { label: "逾期跟进风险客", count: p.overdueOpportunities, path: "/apps/real_estate/team/pipeline", tone: "danger" },
      { label: "超期未核房源", count: inventorySummary.staleUnits, path: "/apps/real_estate/projects/checks", tone: "warning" },
      { label: "待批报价 / 合作单", count: p.pendingQuotes + p.pendingCoops, path: "/apps/real_estate/contracts/quotes", tone: "primary" },
      { label: "无主款 / 佣金异议", count: p.pendingOrphans + p.openDisputes, path: "/apps/real_estate/commissions/disputes", tone: "warning" }
    ];
  }, [reOverview, inventorySummary.staleUnits]);

  const activeSeatsCount = users.filter((u) => u.status === "ENABLED").length || users.length;
  const totalAiTokens = aiRuns.reduce((acc, r) => acc + Number(r.totalTokens || 0), 0);
  const jvmFreePct = jvmInfo
    ? Math.max(0, Math.min(100, Math.round((100 - Number(jvmInfo.heapUsedPercent || 0)) * 10) / 10))
    : 0;

  const quotaBars = useMemo(() => {
    const QUOTA_SHORT_LABELS: Record<string, string> = {
      USER_COUNT: "账号席位",
      DEPT_COUNT: "组织部门",
      STORAGE_MB: "文件存储",
      AI_TOKENS: "AI 额度",
      API_CALLS: "接口调用"
    };
    const normalizeQuotaLabel = (code?: string, name?: string): string => {
      const upperCode = String(code || "").trim().toUpperCase();
      if (upperCode && QUOTA_SHORT_LABELS[upperCode]) {
        return QUOTA_SHORT_LABELS[upperCode];
      }
      const rawName = String(name || code || "配额").trim();
      if (rawName.includes("账号席位")) return "账号席位";
      if (rawName.includes("组织部门")) return "组织部门";
      if (rawName.includes("文件存储")) return "文件存储";
      return rawName.replace(/(上限|容量\(MB\)|空间\(MB\))$/u, "") || rawName;
    };
    const list = tenantQuotaOverview?.quotas || [];
    if (!list.length) {
      return [
        { label: "账号席位", fullLabel: "账号席位", percent: 0 },
        { label: "组织部门", fullLabel: "组织部门", percent: 0 },
        { label: "文件存储", fullLabel: "文件存储", percent: 0 }
      ];
    }
    return list.slice(0, 3).map((q) => {
      const rec = q as unknown as { quotaName?: string; quotaCode?: string; usagePercent?: number; usedValue?: number; limitValue?: number };
      const limit = Number(rec.limitValue ?? 0);
      const used = Number(rec.usedValue ?? 0);
      const fullLabel = String(rec.quotaName || rec.quotaCode || "配额");
      return {
        label: normalizeQuotaLabel(rec.quotaCode, rec.quotaName),
        fullLabel,
        percent: Math.min(100, Math.round(Number(rec.usagePercent ?? (limit > 0 ? (used / limit) * 100 : 0))))
      };
    });
  }, [tenantQuotaOverview]);

  const openFloorPlanStudio = () => {
    const firstProjId = reInventory?.projects?.[0]?.projectId;
    if (firstProjId) {
      navigate(`/apps/real_estate/projects/list/${firstProjId}?tab=floorplans`);
      return;
    }
    navigate("/apps/real_estate/projects/list");
  };

  const openPublicFloorPlanPreview = async () => {
    const candidates = (reInventory?.projects || []).map((p) => p.projectId).filter((id) => Number(id) > 0);
    for (const pid of candidates.slice(0, 5)) {
      try {
        const plans = await listProjectFloorPlans(pid);
        if (plans?.length && plans[0]?.id) {
          window.open(`/public/re-floor-plan/${plans[0].id}`, "_blank", "noopener,noreferrer");
          return;
        }
      } catch {
        // continue
      }
    }
    toast.info("当前暂未维护户型图，请先在在售项目户型图库中添加");
    openFloorPlanStudio();
  };

  const runHealthProbe = async () => {
    setProbing(true);
    setProbeProgress(0);
    const initial: ProbeStep[] = [
      { name: "后端 API 网关连通性", desc: "校验核心服务与鉴权响应时延", status: "PENDING", latency: "-" },
      { name: "房产经营与组织隔离引擎", desc: "核验动态组织树与 DataScope 经营查询", status: "PENDING", latency: "-" },
      { name: "JVM 运行时与调度服务", desc: "检查内存余量及后台定时任务状态", status: "PENDING", latency: "-" }
    ];
    setProbeSteps(initial);
    const probes = [
      () => http.get("/system/jvm"),
      () => getReCockpitOverview(undefined, periodMonth),
      () => fetchSchedulerJobs()
    ];
    for (let i = 0; i < probes.length; i++) {
      setProbeSteps((prev) => prev.map((s, idx) => (idx === i ? { ...s, status: "RUNNING" } : s)));
      const s = performance.now();
      let passed = true;
      let errText = "";
      try {
        await probes[i]();
      } catch (err: unknown) {
        passed = false;
        errText = err instanceof Error ? err.message : "接口响应失败或无权限";
      }
      const ms = `${Math.max(1, Math.round(performance.now() - s))} ms`;
      setProbeSteps((prev) =>
        prev.map((st, idx) =>
          idx === i
            ? { ...st, status: passed ? "PASSED" : "FAILED", latency: passed ? ms : "失败", error: errText || undefined }
            : st
        )
      );
      setProbeProgress(Math.round(((i + 1) / probes.length) * 100));
    }
    setProbing(false);
  };

  const handleCreateQuickUser = async () => {
    if (!userForm.username.trim() || !userForm.password.trim()) {
      toast.warning("请填写用户名和初始密码");
      return;
    }
    try {
      await createIamUser({
        tenantId: currentTenantId,
        userCode: `U_${Date.now().toString().slice(-6)}`,
        username: userForm.username.trim(),
        password: userForm.password,
        nickname: userForm.nickname.trim() || userForm.username.trim(),
        mobile: userForm.mobile.trim() || undefined,
        userType: "INTERNAL",
        status: "ENABLED"
      });
      toast.success("账号已创建");
      setQuickUserVisible(false);
      setUserForm({ username: "", password: "", nickname: "", mobile: "" });
      void loadPlatformLayer();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "创建账号失败");
    }
  };

  const handleCreateQuickTenant = async () => {
    if (!tenantForm.tenantCode.trim() || !tenantForm.tenantName.trim()) {
      toast.warning("请填写租户编码和企业全称");
      return;
    }
    try {
      await createTenant({
        tenantCode: tenantForm.tenantCode.trim(),
        tenantName: tenantForm.tenantName.trim(),
        packageId: 1,
        status: "ENABLED",
        isolationMode: "SHARED"
      });
      toast.success("租户空间已开通");
      setQuickTenantVisible(false);
      setTenantForm({ tenantCode: "", tenantName: "" });
      void loadPlatformLayer();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "开通租户失败");
    }
  };

  return (
    <div className="exec-home">
      {/* 顶部指挥栏 */}
      <header className="exec-home__head">
        <div className="exec-home__title-bar">
          <h1>{isPlatformScope ? "平台经营与治理总览" : "企业经营总览"}</h1>
          <StatusBadge tone="primary">
            管辖范围：{reOverview?.activeDeptName || ctx.currentTenantName || "全平台"}
          </StatusBadge>
          <input
            type="month"
            value={periodMonth}
            onChange={(e) => e.target.value && setPeriodMonth(e.target.value)}
            className="exec-month-input"
            aria-label="选择统计月份"
          />
        </div>

        <div className="exec-home__actions">
          {canReAnalytics && (
            <Button variant="primary" size="xs" onClick={() => navigate("/real-estate-screen")}>
              <Monitor className="h-3.5 w-3.5" />
              全屏经营大屏
            </Button>
          )}
          {canReAnalytics && (
            <Button variant="outline" size="xs" onClick={() => navigate("/apps/real_estate/analytics/rankings")}>
              <Trophy className="h-3.5 w-3.5" />
              业绩排行
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="xs">
                更多快捷操作
                <ChevronDown className="h-3.5 w-3.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={openFloorPlanStudio}>户型讲盘画笔 / 动图</DropdownMenuItem>
              <DropdownMenuItem onClick={() => void openPublicFloorPlanPreview()}>客户户型品鉴页</DropdownMenuItem>
              {(isPlatformScope || canManageUsers || canOpsProbe) && <DropdownMenuSeparator />}
              {isPlatformScope && (
                <DropdownMenuItem onClick={() => setQuickTenantVisible(true)}>新建租户空间</DropdownMenuItem>
              )}
              {canManageUsers && (
                <DropdownMenuItem onClick={() => setQuickUserVisible(true)}>快捷录入账号</DropdownMenuItem>
              )}
              {canOpsProbe && (
                <DropdownMenuItem
                  onClick={() => {
                    setProbeVisible(true);
                    void runHealthProbe();
                  }}
                >
                  系统健康巡检
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      {/* 一、房产核心经营 KPI（5 卡片 · 弹簧数值 + 动态微折线） */}
      <section className="exec-kpi-grid">
        <article className="exec-kpi-card" onClick={() => navigate("/apps/real_estate/analytics/group")}>
          <div className="exec-kpi-card__top">
            <div className="exec-kpi-card__label">当月签约额</div>
            <span className="exec-kpi-icon is-blue">
              <TrendingUp className="h-3.5 w-3.5" />
            </span>
          </div>
          <div className="exec-kpi-card__value is-primary">{formatExactMoney(springSignedGmv)}</div>
          <div className="exec-kpi-spark" onClick={(e) => e.stopPropagation()}>
            <ReSparkline values={sparkGmvSeries} labels={sparkLabels} tone="blue" height={32} />
          </div>
          <div className="exec-kpi-card__meta">
            <span>达成 {reOverview?.kpis.achievementPct ?? 0}%</span>
            <div className="h-1.5 w-[72px] overflow-hidden rounded-full bg-surface-hover">
              <div
                className="h-full rounded-full bg-brand"
                style={{ width: `${Math.min(100, Number(reOverview?.kpis.achievementPct || 0))}%` }}
              />
            </div>
          </div>
        </article>

        <article className="exec-kpi-card" onClick={() => navigate("/apps/real_estate/analytics/revenue")}>
          <div className="exec-kpi-card__top">
            <div className="exec-kpi-card__label">当月实收回款</div>
            <span className="exec-kpi-icon is-emerald">
              <Wallet className="h-3.5 w-3.5" />
            </span>
          </div>
          <div className="exec-kpi-card__value is-success">{formatExactMoney(springRealEstateCash)}</div>
          <div className="exec-kpi-spark" onClick={(e) => e.stopPropagation()}>
            <ReSparkline values={sparkCashSeries} labels={sparkLabels} tone="emerald" height={32} />
          </div>
          <div className="exec-kpi-card__meta">
            <span>待收 {formatExactMoney(totalUnpaidAmount)}</span>
          </div>
        </article>

        <article className="exec-kpi-card" onClick={() => navigate("/apps/real_estate/contracts/orders")}>
          <div className="exec-kpi-card__top">
            <div className="exec-kpi-card__label">签约 / 认购套数</div>
            <span className="exec-kpi-icon is-indigo">
              <FileCheck2 className="h-3.5 w-3.5" />
            </span>
          </div>
          <div className="exec-kpi-card__value">
            {springSignedOrders} <small>/ {reOverview?.kpis.subscribedOrders ?? 0} 套</small>
          </div>
          <div className="exec-kpi-spark" onClick={(e) => e.stopPropagation()}>
            <ReSparkline values={sparkSignedSeries} labels={sparkLabels} tone="indigo" unit="套" height={32} />
          </div>
          <div className="exec-kpi-card__meta">
            <span>近期成交 {reOverview?.recentDeals?.length ?? 0} 笔</span>
          </div>
        </article>

        <article className="exec-kpi-card" onClick={() => navigate("/apps/real_estate/team/pipeline")}>
          <div className="exec-kpi-card__top">
            <div className="exec-kpi-card__label">当月带看 / 在跟客源</div>
            <span className="exec-kpi-icon is-violet">
              <Users className="h-3.5 w-3.5" />
            </span>
          </div>
          <div className="exec-kpi-card__value">
            {springPeriodVisits} <small>/ {reOverview?.kpis.activeOpportunities ?? 0}</small>
          </div>
          <div className="exec-kpi-spark" onClick={(e) => e.stopPropagation()}>
            <ReSparkline values={sparkVisitsSeries} labels={sparkLabels} tone="violet" unit="组" height={32} />
          </div>
          <div className="exec-kpi-card__meta">
            <span className={(reOverview?.kpis.overdueOpportunities || 0) > 0 ? "is-danger-text" : ""}>
              逾期客 {reOverview?.kpis.overdueOpportunities ?? 0} 组
            </span>
          </div>
        </article>

        <article className="exec-kpi-card" onClick={() => navigate("/apps/real_estate/analytics/inventory")}>
          <div className="exec-kpi-card__top">
            <div className="exec-kpi-card__label">在售项目与去化率</div>
            <span className="exec-kpi-icon is-amber">
              <Building2 className="h-3.5 w-3.5" />
            </span>
          </div>
          <div className="exec-kpi-card__value">
            {reInventory ? <>{springSellThroughPct}% <small>· {inventorySummary.projectCount} 个项目</small></> : "—"}
          </div>
          <div className="exec-kpi-spark" onClick={(e) => e.stopPropagation()}>
            <ReSparkline
              values={sparkInventorySeries}
              labels={sparkInventoryLabels}
              tone="amber"
              unit="%"
              height={32}
            />
          </div>
          <div className="exec-kpi-card__meta">
            <span>
              {reInventory ? <>可售 {inventorySummary.forSaleUnits} / 总 {inventorySummary.totalUnits} 套</> : "当前未取得库存数据"}
            </span>
          </div>
        </article>
      </section>

      {/* 待办房产业务紧凑卡片 */}
      <EstateHomeTasks enabledPaths={ctx.enabledRealEstatePaths} />

      {/* 管理侧 AI 经营参谋 */}
      {canReAnalytics && <ReManagementAiBriefingPanel month={periodMonth} />}

      {/* 二、房产经营核心洞察 */}
      <section className="exec-main-grid">
        <div className="exec-panel">
          <div className="exec-panel__head">
            <strong>销售转化漏斗与业绩排行</strong>
            <Button variant="ghost" size="xs" onClick={() => navigate("/apps/real_estate/analytics/rankings")}>
              完整排行
            </Button>
          </div>

          <div className="exec-split-inner">
            <div>
              <div className="exec-sub-title">当月建档客户 · 各阶段达成率</div>
              {(reOverview?.funnel || []).map((f) => (
                <div key={f.stageKey} className="exec-funnel-row">
                  <span className="exec-funnel-label">{f.stageLabel}</span>
                  <div className="exec-funnel-bar-wrap">
                    <div
                      className="exec-funnel-bar"
                      style={{ width: `${Math.max(0, Math.min(100, Number(f.conversionPct || 0)))}%` }}
                    />
                  </div>
                  <span className="exec-funnel-num">
                    {f.count} ({f.conversionPct}%)
                  </span>
                </div>
              ))}
              {!(reOverview?.funnel || []).length && <div className="exec-empty">暂无转化漏斗数据</div>}
            </div>

            <div>
              <div className="exec-sub-title">当月业绩 TOP 5</div>
              {(reRankings?.personalRankings || []).slice(0, 5).map((r) => (
                <div key={r.userId} className="exec-rank-row">
                  <span className={`exec-rank-no top-${r.rank}`}>{r.rank}</span>
                  <div className="exec-rank-info">
                    <strong>{r.userName}</strong>
                    <span>
                      {r.deptName} · {r.signedUnits}套 · 带看{r.visitCount}
                    </span>
                  </div>
                  <span className="exec-rank-val">{formatExactMoney(r.signedGmv)}</span>
                </div>
              ))}
              {!(reRankings?.personalRankings || []).length && (
                <div className="exec-empty">当前周期暂无个人成交排行</div>
              )}
            </div>
          </div>
        </div>

        <div className="exec-panel">
          <div className="exec-panel__head">
            <strong>在售项目去化与经营风险预警</strong>
            <Button variant="ghost" size="xs" onClick={() => navigate("/apps/real_estate/team/roster")}>
              进入团队作战
            </Button>
          </div>

          <div className="exec-alert-strip">
            {pendingRiskAlerts.map((a) => (
              <button
                key={a.label}
                type="button"
                className={`exec-alert-chip tone-${a.tone}`}
                onClick={() => navigate(a.path)}
              >
                <span>{a.label}</span>
                <strong>{a.count}</strong>
              </button>
            ))}
          </div>

          <div className="exec-sub-title mt-3">在售项目去化进度</div>
          <div className="exec-project-list">
            {(reInventory?.projects || []).slice(0, 5).map((p) => (
              <div key={p.projectId} className="exec-project-row">
                <div className="exec-project-meta">
                  <strong>{p.projectName}</strong>
                  <span>
                    {p.city} · 可售 {p.forSaleUnits} / 已签 {p.signedUnits} / 总 {p.totalUnits}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-hover">
                    <div
                      className="h-full rounded-full bg-brand"
                      style={{ width: `${Math.min(100, Number(p.sellThroughPct || 0))}%` }}
                    />
                  </div>
                  <span className="w-9 text-right text-[11px] font-mono text-fg-muted">
                    {Math.round(Number(p.sellThroughPct || 0))}%
                  </span>
                </div>
              </div>
            ))}
            {!(reInventory?.projects || []).length && <div className="exec-empty">暂无在售项目数据</div>}
          </div>
        </div>
      </section>

      {/* 三、平台底层治理与多租户运维态势（4 卡片） */}
      <section className="exec-platform-section">
        <div className="exec-section-label">平台底层治理与基础设施态势</div>
        <div className="exec-platform-grid">
          <article className="exec-plat-card" onClick={() => navigate(isPlatformScope ? "/tenant" : "/iam")}>
            <div className="exec-plat-card__head">
              <span>{isPlatformScope ? "多租户与席位规模" : "企业组织与席位"}</span>
              <StatusBadge tone="neutral">组织治理</StatusBadge>
            </div>
            <div className="exec-plat-card__num">
              {isPlatformScope ? (
                <>
                  {tenants.length} <small>个租户</small>
                </>
              ) : (
                <>
                  {deptNodeCount} <small>个部门</small>
                </>
              )}
            </div>
            <div className="exec-plat-card__foot">
              <span>活跃席位 {activeSeatsCount}</span>
              <span>部门节点 {deptNodeCount}</span>
            </div>
          </article>

          <article className="exec-plat-card" onClick={() => navigate("/audit")}>
            <div className="exec-plat-card__head">
              <span>数据安全与合规审计</span>
              <StatusBadge tone="success">响应 {gatewayLatencyMs}ms</StatusBadge>
            </div>
            <div className="exec-plat-card__num">
              {reSecurity?.totalAuditEvents30d ?? operationLogs.length} <small>次审计</small>
            </div>
            <div className="exec-plat-card__foot">
              <span>30天明文查号 {reSecurity?.totalPhoneReveals30d ?? 0}</span>
              <span>离线冲突 {reSecurity?.pendingOfflineConflicts ?? 0}</span>
            </div>
          </article>

          <article className="exec-plat-card" onClick={() => navigate("/ai/models")}>
            <div className="exec-plat-card__head">
              <span>AI 算力与任务调度</span>
              <StatusBadge tone="primary">
                {aiModels.length} 模型 · {schedulerJobs.length} 任务
              </StatusBadge>
            </div>
            <div className="exec-plat-card__num">
              {totalAiTokens.toLocaleString()} <small>字符量</small>
            </div>
            <div className="exec-plat-card__foot">
              <span>内存余量 {jvmFreePct}%</span>
              <span>接口调用 {meteringSummary?.totalApiCalls ?? 0}</span>
            </div>
          </article>

          <article className="exec-plat-card" onClick={() => navigate(isPlatformScope ? "/tenant" : "/iam")}>
            <div className="exec-plat-card__head">
              <span>配额使用与账单健康</span>
              <StatusBadge tone="warning">{tenantBills.length} 期账单</StatusBadge>
            </div>
            <div className="exec-quota-bars">
              {quotaBars.map((q) => (
                <div key={q.label} className="exec-quota-row">
                  <span title={q.fullLabel}>{q.label}</span>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-hover">
                    <div className="h-full rounded-full bg-brand" style={{ width: `${q.percent}%` }} />
                  </div>
                  <small className="w-8 text-right font-mono">{q.percent}%</small>
                </div>
              ))}
            </div>
          </article>
        </div>
      </section>

      {/* 系统健康体检弹窗 */}
      <ModalDialog
        open={probeVisible}
        onOpenChange={setProbeVisible}
        title="天枢平台基础设施与房产引擎全栈巡检"
        maxWidth="600px"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setProbeVisible(false)}>
              关闭
            </Button>
            <Button variant="primary" size="sm" loading={probing} onClick={() => void runHealthProbe()}>
              重新检测
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between text-[13px]">
            <span>{probing ? "正在扫描平台服务..." : "全栈健康检查已完成"}</span>
            <strong>{probeProgress}%</strong>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-surface-hover">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all"
              style={{ width: `${probeProgress}%` }}
            />
          </div>
          <div className="flex flex-col gap-2.5 pt-1">
            {probeSteps.map((item) => (
              <div
                key={item.name}
                className="flex items-center gap-3 rounded-lg border border-line bg-surface-subtle px-3 py-2.5"
              >
                {item.status === "PASSED" ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                ) : item.status === "FAILED" ? (
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
                ) : item.status === "RUNNING" ? (
                  <RefreshCw className="h-4 w-4 shrink-0 animate-spin text-brand" />
                ) : (
                  <span className="h-2 w-2 rounded-full bg-slate-300" />
                )}
                <div className="flex flex-1 flex-col text-[13px]">
                  <strong>{item.name}</strong>
                  <span className="text-xs text-fg-muted">{item.error || item.desc}</span>
                </div>
                <span className={`font-mono text-xs font-semibold ${item.status === "FAILED" ? "text-rose-600" : "text-emerald-600"}`}>
                  {item.latency}
                </span>
              </div>
            ))}
          </div>
        </div>
      </ModalDialog>

      {/* 极速录入用户 */}
      <ModalDialog
        open={quickUserVisible}
        onOpenChange={setQuickUserVisible}
        title="录入在职系统账号"
        maxWidth="460px"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setQuickUserVisible(false)}>
              取消
            </Button>
            <Button variant="primary" size="sm" onClick={() => void handleCreateQuickUser()}>
              确认录入
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-fg-secondary">登录用户名</label>
            <Input
              value={userForm.username}
              onChange={(e) => setUserForm((p) => ({ ...p, username: e.target.value }))}
              placeholder="如：zhangsan"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-fg-secondary">初始密码 *</label>
            <Input
              type="password"
              value={userForm.password}
              onChange={(e) => setUserForm((p) => ({ ...p, password: e.target.value }))}
              placeholder="至少 8 位密码"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-fg-secondary">真实姓名</label>
            <Input
              value={userForm.nickname}
              onChange={(e) => setUserForm((p) => ({ ...p, nickname: e.target.value }))}
              placeholder="如：张三"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-fg-secondary">手机号码</label>
            <Input
              value={userForm.mobile}
              onChange={(e) => setUserForm((p) => ({ ...p, mobile: e.target.value }))}
              placeholder="13800000000"
            />
          </div>
        </div>
      </ModalDialog>

      {/* 极速开通租户 */}
      <ModalDialog
        open={quickTenantVisible}
        onOpenChange={setQuickTenantVisible}
        title="创建企业租户空间"
        maxWidth="460px"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setQuickTenantVisible(false)}>
              取消
            </Button>
            <Button variant="primary" size="sm" onClick={() => void handleCreateQuickTenant()}>
              开通空间
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-fg-secondary">租户编码 (全局唯一)</label>
            <Input
              value={tenantForm.tenantCode}
              onChange={(e) => setTenantForm((p) => ({ ...p, tenantCode: e.target.value }))}
              placeholder="如：corp_alpha"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-fg-secondary">租户企业全称</label>
            <Input
              value={tenantForm.tenantName}
              onChange={(e) => setTenantForm((p) => ({ ...p, tenantName: e.target.value }))}
              placeholder="如：北京天枢置业有限公司"
            />
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
