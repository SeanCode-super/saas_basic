import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import type { EChartsOption } from "echarts";
import {
  Activity,
  Bot,
  BookOpen,
  Building2,
  GitBranch,
  RefreshCw,
  ShieldCheck,
  Users
} from "lucide-react";
import { fetchTenantBills, fetchTenantMeteringSummary, fetchTenantPage } from "@saas-basics/core-sdk/api/tenant";
import { fetchIamDepartments, fetchIamUsers } from "@saas-basics/core-sdk/api/iam";
import { fetchLoginLogs, fetchOperationLogs } from "@saas-basics/core-sdk/api/audit";
import { fetchWorkflowInstances } from "@saas-basics/core-sdk/api/workflow";
import { fetchAiModels, fetchAiRuns } from "@saas-basics/core-sdk/api/ai";
import { fetchJvmInfo } from "@saas-basics/core-sdk/api/system";
import { fetchSchedulerJobs } from "@saas-basics/core-sdk/api/scheduler";
import { queryKeys } from "@saas-basics/core-sdk";
import { formatDateTime } from "@saas-basics/shared-domain";
import {
  Button,
  ControlSurface,
  KpiStrip,
  SegmentedTabs,
  StatusBadge,
  SurfaceCard
} from "@saas-basics/ui";
import { useEChart } from "@/app/useEChart";
import { DailyAiBriefingCard } from "@/components/platform/DailyAiBriefingCard";
import { pluginRegistry } from "@saas-basics/plugin-sdk";
import { useMenuStore } from "@/stores/menu";
import { useTenantStore } from "@/stores/tenant";
import { useAuthStore } from "@/stores/auth";

type WindowRange = "day" | "week" | "month" | "quarter";

function spanMs(range: WindowRange): number {
  if (range === "day") return 24 * 3600_000;
  if (range === "week") return 7 * 24 * 3600_000;
  if (range === "month") return 30 * 24 * 3600_000;
  return 90 * 24 * 3600_000;
}

export default function DashboardView() {
  const navigate = useNavigate();
  const currentTenant = useTenantStore((s) => s.currentTenant);
  const { currentUser, hasPermission, hasFeature, isPlatformTenant } = useAuthStore();
  const enabledMenus = useMenuStore((s) => s.enabledMenus);
  const isPlatformScope = isPlatformTenant();
  const [range, setRange] = useState<WindowRange>("week");

  const dashboardOverrides = isPlatformScope || !enabledMenus.some((m) => m.appCode === "real_estate" && m.visible)
    ? [] : pluginRegistry.getSlots("dashboard.override");
  const enabledRealEstatePaths = useMemo(
    () =>
      enabledMenus
        .filter((m) => m.visible && m.appCode === "real_estate" && m.routePath)
        .map((m) => m.routePath!.replace("/apps/real_estate/", "")),
    [enabledMenus]
  );

  const summaryQuery = useQuery({
    queryKey: [...queryKeys.dashboard.summary(), currentTenant.code, isPlatformScope],
    enabled: dashboardOverrides.length === 0,
    queryFn: async () => {
      const [tenants, users, depts, opLogs, loginLogs, workflows, aiModels, aiRuns, jobs, jvm, metering, bills] =
        await Promise.all([
          isPlatformScope ? fetchTenantPage().catch(() => []) : Promise.resolve([]),
          fetchIamUsers().catch(() => []),
          fetchIamDepartments().catch(() => []),
          fetchOperationLogs().catch(() => []),
          fetchLoginLogs().catch(() => []),
          fetchWorkflowInstances().catch(() => []),
          fetchAiModels().catch(() => []),
          fetchAiRuns().catch(() => []),
          fetchSchedulerJobs().catch(() => []),
          fetchJvmInfo().catch(() => null),
          fetchTenantMeteringSummary().catch(() => null),
          fetchTenantBills().catch(() => [])
        ]);
      return {
        tenants: Array.isArray(tenants) ? tenants : [],
        users: Array.isArray(users) ? users : [],
        depts: Array.isArray(depts) ? depts : [],
        opLogs: Array.isArray(opLogs) ? opLogs : [],
        loginLogs: Array.isArray(loginLogs) ? loginLogs : [],
        workflows: Array.isArray(workflows) ? workflows : [],
        aiModels: Array.isArray(aiModels) ? aiModels : [],
        aiRuns: Array.isArray(aiRuns) ? aiRuns : [],
        jobs: Array.isArray(jobs) ? jobs : [],
        jvm,
        metering,
        bills: Array.isArray(bills) ? bills : []
      };
    }
  });

  const data = summaryQuery.data;

  const activityOption = useMemo<EChartsOption | null>(() => {
    if (!data) return null;
    const buckets = range === "week" ? 7 : range === "month" ? 10 : 12;
    const end = Date.now();
    const span = spanMs(range);
    const start = end - span;
    const opSeries = Array.from({ length: buckets }, () => 0);
    const aiSeries = Array.from({ length: buckets }, () => 0);

    for (const log of data.opLogs) {
      const ts = Date.parse(String(log.occurredAt || "").replace(" ", "T"));
      if (Number.isFinite(ts) && ts >= start && ts <= end) {
        const idx = Math.min(buckets - 1, Math.floor(((ts - start) / span) * buckets));
        opSeries[idx] += 1;
      }
    }
    for (const run of data.aiRuns) {
      const ts = Date.parse(String(run.startedAt || "").replace(" ", "T"));
      if (Number.isFinite(ts) && ts >= start && ts <= end) {
        const idx = Math.min(buckets - 1, Math.floor(((ts - start) / span) * buckets));
        aiSeries[idx] += 1;
      }
    }

    const labels = Array.from({ length: buckets }, (_, i) => {
      const d = new Date(start + ((i + 1) / buckets) * span);
      return range === "day"
        ? `${String(d.getHours()).padStart(2, "0")}:00`
        : `${d.getMonth() + 1}/${d.getDate()}`;
    });

    return {
      tooltip: { trigger: "axis" },
      legend: { bottom: 2, textStyle: { fontSize: 11 } },
      grid: { top: 18, left: 36, right: 16, bottom: 48 },
      xAxis: {
        type: "category",
        data: labels,
        axisLine: { lineStyle: { opacity: 0.25 } },
        axisLabel: { margin: 10, fontSize: 11 }
      },
      yAxis: { type: "value", minInterval: 1, splitLine: { lineStyle: { opacity: 0.14 } } },
      series: [
        {
          name: "业务审计操作",
          type: "bar",
          barMaxWidth: 18,
          itemStyle: { color: "#1677ff", borderRadius: [4, 4, 0, 0] },
          data: opSeries
        },
        {
          name: "AI 推理调用",
          type: "line",
          smooth: true,
          symbolSize: 6,
          itemStyle: { color: "#059669" },
          data: aiSeries
        }
      ]
    };
  }, [data, range]);

  const chartRef = useEChart(activityOption);

  if (dashboardOverrides.length > 0) {
    return (
      <div className="flex flex-col gap-4">
        <DailyAiBriefingCard />
        {dashboardOverrides[0].render({
          currentTenantId: currentUser?.tenantId ?? 1,
          currentTenantCode: currentTenant.code,
          currentTenantName: currentTenant.name,
          isPlatformScope,
          enabledRealEstatePaths,
          hasPermission,
          hasFeature
        })}
      </div>
    );
  }

  const runningWfCount = (data?.workflows ?? []).filter((w) => w.status === "RUNNING").length;
  const enabledModelsCount = (data?.aiModels ?? []).filter((m) => m.status === "ENABLED").length;
  const heapUsedMb = data?.jvm ? Math.round(data.jvm.heapUsedBytes / (1024 * 1024)) : 0;
  const heapMaxMb = data?.jvm ? Math.round(data.jvm.heapMaxBytes / (1024 * 1024)) : 0;

  return (
    <ControlSurface
      title={`平台总览 · ${currentTenant.name}`}
      badge={<StatusBadge tone="success" dot>运行正常</StatusBadge>}
      actions={
        <>
          <SegmentedTabs
            size="sm"
            value={range}
            onChange={setRange}
            options={[
              { value: "day", label: "24小时" },
              { value: "week", label: "近7天" },
              { value: "month", label: "近30天" },
              { value: "quarter", label: "近90天" }
            ]}
          />
          <Button
            variant="outline"
            size="sm"
            onClick={() => void summaryQuery.refetch()}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            刷新
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {!isPlatformScope && <DailyAiBriefingCard />}
        <KpiStrip
          columns={4}
          items={[
            {
              label: isPlatformScope ? "已入驻企业租户" : "组织架构节点",
              value: isPlatformScope ? data?.tenants.length ?? 0 : data?.depts.length ?? 0,
              hint: isPlatformScope ? `当前活跃部门 ${data?.depts.length ?? 0} 个` : "树形多级组织单元",
              tone: "brand"
            },
            {
              label: "在册系统成员",
              value: data?.users.length ?? 0,
              hint: `近期登录记录 ${data?.loginLogs.length ?? 0} 次`
            },
            {
              label: "进行中审批流",
              value: runningWfCount,
              hint: `总流程实例 ${data?.workflows.length ?? 0} 条`,
              tone: runningWfCount > 0 ? "warning" : "default"
            },
            {
              label: "AI 模型与调用",
              value: `${enabledModelsCount} / ${data?.aiRuns.length ?? 0}`,
              hint: heapMaxMb > 0 ? `JVM 堆内存 ${heapUsedMb} / ${heapMaxMb} MB` : "模型网关在线",
              tone: "success"
            }
          ]}
        />

        {/* Quick Entry Strip */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
          {[
            { label: "AI 企业知识库", path: "/ai/knowledge", Icon: BookOpen },
            { label: "智能体工坊", path: "/ai/agents", Icon: Bot },
            { label: "组织与成员", path: "/organization", Icon: Building2 },
            { label: "账号与权限", path: "/iam", Icon: Users },
            { label: "审批与流程", path: "/workflow", Icon: GitBranch },
            { label: "系统安全审计", path: "/audit", Icon: ShieldCheck }
          ].map(({ label, path, Icon }) => (
            <button
              key={path}
              type="button"
              onClick={() => navigate(path)}
              className="flex items-center gap-2.5 rounded-xl border border-line bg-surface px-3.5 py-3 text-left transition-all hover:border-brand-border hover:bg-brand-soft/40 cursor-pointer"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand-text">
                <Icon className="h-4 w-4" />
              </span>
              <span className="truncate text-[13px] font-medium text-fg">{label}</span>
            </button>
          ))}
        </div>

        {/* Main Grid: Activity Chart + Live Workflows / Operations */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <SurfaceCard className="lg:col-span-2">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-brand" />
                <h2 className="text-sm font-semibold text-fg">平台活跃趋势（业务操作 & AI 推理）</h2>
              </div>
              <span className="text-xs text-fg-muted tabular-nums">
                调度任务 {data?.jobs.length ?? 0} 项
              </span>
            </div>
            <div ref={chartRef} className="h-[260px] w-full" />
          </SurfaceCard>

          <SurfaceCard>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-fg">最近操作审计</h2>
              <Button variant="link" size="xs" onClick={() => navigate("/audit")}>
                全部日志
              </Button>
            </div>
            <div className="flex flex-col divide-y divide-line-subtle">
              {(data?.opLogs ?? []).slice(0, 7).map((log) => (
                <div key={log.id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                  <div className="min-w-0">
                    <div className="truncate font-medium text-fg">{log.operationType || log.bizModule}</div>
                    <div className="truncate text-[11px] text-fg-muted">
                      {log.operatorName || "系统"} · {log.bizModule}
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <StatusBadge tone={log.success ? "success" : "danger"}>
                      {log.success ? "成功" : "异常"}
                    </StatusBadge>
                    <div className="mt-0.5 text-[10.5px] text-fg-muted tabular-nums">
                      {formatDateTime(log.occurredAt, false)}
                    </div>
                  </div>
                </div>
              ))}
              {(!data || data.opLogs.length === 0) && (
                <div className="py-10 text-center text-xs text-fg-muted">暂无近期审计记录</div>
              )}
            </div>
          </SurfaceCard>
        </div>
        {/* Metering & Billing Governance Strip */}
        {(data?.metering || (data?.bills?.length ?? 0) > 0) && (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3 text-xs">
            <SurfaceCard className="flex items-center justify-between">
              <div>
                <div className="text-fg-muted">本月 API 计量总调用</div>
                <div className="mt-1 text-lg font-bold tabular-nums text-fg">
                  {Number(data?.metering?.totalApiCalls ?? 0).toLocaleString()}
                </div>
              </div>
              <StatusBadge tone="primary">计量引擎在线</StatusBadge>
            </SurfaceCard>
            <SurfaceCard className="flex items-center justify-between">
              <div>
                <div className="text-fg-muted">活跃账单与计费周期</div>
                <div className="mt-1 text-lg font-bold tabular-nums text-fg">
                  {data?.bills?.length ?? 0} 期
                </div>
              </div>
              {isPlatformScope ? (
                <Button variant="ghost" size="xs" onClick={() => navigate("/tenant")}>
                  查看租户计费
                </Button>
              ) : (
                <StatusBadge tone="neutral">租户计费</StatusBadge>
              )}
            </SurfaceCard>
            <SurfaceCard className="flex items-center justify-between">
              <div>
                <div className="text-fg-muted">近期认证登录流水</div>
                <div className="mt-1 text-lg font-bold tabular-nums text-fg">
                  {data?.loginLogs?.length ?? 0} 条
                </div>
              </div>
              <Button variant="ghost" size="xs" onClick={() => navigate("/audit")}>
                安全审计中心
              </Button>
            </SurfaceCard>
          </div>
        )}
      </div>
    </ControlSurface>
  );
}
