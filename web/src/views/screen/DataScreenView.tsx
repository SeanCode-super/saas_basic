import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import type { EChartsOption } from "echarts";
import { ArrowLeft, Maximize2, Minimize2, RefreshCw } from "lucide-react";
import { fetchTenantBills, fetchTenantMeteringSummary, fetchTenantPage } from "@saas-basics/core-sdk/api/tenant";
import { fetchAuditOverview, fetchLoginLogs, fetchOperationLogs } from "@saas-basics/core-sdk/api/audit";
import { listCrmContracts } from "@saas-basics/core-sdk/api/crm";
import { fetchAiModels, fetchAiRuns, fetchAiTenantQuota } from "@saas-basics/core-sdk/api/ai";
import { fetchJvmInfo, fetchRedisInfo } from "@saas-basics/core-sdk/api/system";
import { fetchWorkflowInstances } from "@saas-basics/core-sdk/api/workflow";
import { fetchDatasources, fetchPayOrders } from "@saas-basics/core-sdk/api/integration";
import { useEChart } from "@/app/useEChart";

export default function DataScreenView() {
  const navigate = useNavigate();
  const [clock, setClock] = useState(() => new Date().toLocaleString("zh-CN", { hour12: false }));
  const [isFs, setIsFs] = useState(false);

  useEffect(() => {
    const t = window.setInterval(() => {
      setClock(new Date().toLocaleString("zh-CN", { hour12: false }));
    }, 1000);
    return () => window.clearInterval(t);
  }, []);

  const tenantsQ = useQuery({ queryKey: ["screen", "tenants"], queryFn: fetchTenantPage, refetchInterval: 30000 });
  const meteringQ = useQuery({ queryKey: ["screen", "metering"], queryFn: fetchTenantMeteringSummary, refetchInterval: 30000 });
  const auditQ = useQuery({ queryKey: ["screen", "audit"], queryFn: fetchAuditOverview, refetchInterval: 30000 });
  const logsQ = useQuery({ queryKey: ["screen", "logs"], queryFn: () => fetchOperationLogs(), refetchInterval: 30000 });
  const contractsQ = useQuery({ queryKey: ["screen", "contracts"], queryFn: async () => (await listCrmContracts()).data ?? [], refetchInterval: 30000 });
  const modelsQ = useQuery({ queryKey: ["screen", "models"], queryFn: () => fetchAiModels(), refetchInterval: 30000 });
  const runsQ = useQuery({ queryKey: ["screen", "runs"], queryFn: fetchAiRuns, refetchInterval: 30000 });
  const jvmQ = useQuery({ queryKey: ["screen", "jvm"], queryFn: fetchJvmInfo, refetchInterval: 15000 });
  const redisQ = useQuery({ queryKey: ["screen", "redis"], queryFn: fetchRedisInfo, refetchInterval: 15000 });
  const wfQ = useQuery({ queryKey: ["screen", "workflows"], queryFn: () => fetchWorkflowInstances().catch(() => []), refetchInterval: 30000 });
  const payQ = useQuery({ queryKey: ["screen", "pay-orders"], queryFn: () => fetchPayOrders().catch(() => []), refetchInterval: 30000 });
  const dsQ = useQuery({ queryKey: ["screen", "datasources"], queryFn: () => fetchDatasources().catch(() => []), refetchInterval: 60000 });
  const billsQ = useQuery({ queryKey: ["screen", "bills"], queryFn: () => fetchTenantBills().catch(() => []), refetchInterval: 60000 });
  const aiQuotaQ = useQuery({ queryKey: ["screen", "ai-quota"], queryFn: () => fetchAiTenantQuota().catch(() => null), refetchInterval: 60000 });
  const loginLogsQ = useQuery({ queryKey: ["screen", "login-logs"], queryFn: () => fetchLoginLogs().catch(() => []), refetchInterval: 30000 });

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen();
      setIsFs(true);
    } else if (document.exitFullscreen) {
      void document.exitFullscreen();
      setIsFs(false);
    }
  };

  const aiTrendOption = useMemo<EChartsOption | null>(() => {
    const runs = (runsQ.data ?? []).slice(0, 12).reverse();
    if (runs.length === 0) return null;
    return {
      tooltip: { trigger: "axis" },
      grid: { top: 24, left: 48, right: 20, bottom: 28 },
      xAxis: {
        type: "category",
        data: runs.map((r, i) => r.modelId?.slice(0, 10) || `#${i + 1}`),
        axisLabel: { color: "#94a3b8" }
      },
      yAxis: { type: "value", axisLabel: { color: "#94a3b8" }, splitLine: { lineStyle: { color: "rgba(148,163,184,0.12)" } } },
      series: [
        {
          name: "推理耗时 (ms)",
          type: "line",
          smooth: true,
          itemStyle: { color: "#38bdf8" },
          areaStyle: { color: "rgba(56,189,248,0.18)" },
          data: runs.map((r) => Number(r.latencyMs ?? 0))
        }
      ]
    };
  }, [runsQ.data]);

  const moduleDistOption = useMemo<EChartsOption | null>(() => {
    const logs = logsQ.data ?? [];
    if (logs.length === 0) return null;
    const map = new Map<string, number>();
    logs.forEach((l) => map.set(l.bizModule || "CORE", (map.get(l.bizModule || "CORE") ?? 0) + 1));
    const top = Array.from(map.entries()).sort((a, b) => b[1] - a[1]).slice(0, 6);
    return {
      tooltip: { trigger: "axis" },
      grid: { top: 24, left: 48, right: 20, bottom: 28 },
      xAxis: { type: "category", data: top.map(([k]) => k), axisLabel: { color: "#94a3b8" } },
      yAxis: { type: "value", axisLabel: { color: "#94a3b8" }, splitLine: { lineStyle: { color: "rgba(148,163,184,0.12)" } } },
      series: [
        {
          type: "bar",
          barMaxWidth: 28,
          itemStyle: { color: "#3b82f6", borderRadius: [4, 4, 0, 0] },
          data: top.map(([, v]) => v)
        }
      ]
    };
  }, [logsQ.data]);

  const aiChartRef = useEChart(aiTrendOption);
  const modChartRef = useEChart(moduleDistOption);

  const contractSum = (contractsQ.data ?? []).reduce((s, c) => s + Number(c.totalPrice ?? 0), 0);

  return (
    <div className="min-h-screen w-full bg-[#090d16] text-slate-100 flex flex-col">
      {/* Cockpit Top Bar */}
      <header className="flex items-center justify-between border-b border-slate-800/80 bg-[#0d1322]/90 px-6 py-3.5 backdrop-blur">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate("/dashboard")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/60 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            返回控制台
          </button>
          <div>
            <h1 className="text-base font-bold tracking-wide text-white">天枢企业协同云平台 · 全域数字驾驶舱</h1>
            <div className="text-[11px] text-slate-400">Multi-Tenant SaaS · Enterprise AI · Zero-Trust Telemetry</div>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <span className="font-mono text-xs tabular-nums text-sky-400">{clock}</span>
          <button
            type="button"
            onClick={() => {
              void tenantsQ.refetch();
              void meteringQ.refetch();
              void auditQ.refetch();
            }}
            className="rounded-lg border border-slate-700 bg-slate-800/60 p-1.5 text-slate-300 hover:text-white cursor-pointer"
            title="刷新指标"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="rounded-lg border border-slate-700 bg-slate-800/60 p-1.5 text-slate-300 hover:text-white cursor-pointer"
            title="全屏切换"
          >
            {isFs ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-5 p-6">
        {/* 6 Live KPI Tiles */}
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-6">
          {[
            { label: "企业租户空间", value: tenantsQ.data?.length ?? 0, accent: "text-sky-400" },
            { label: "API 计量总调用", value: Number(meteringQ.data?.totalApiCalls ?? 0).toLocaleString(), accent: "text-emerald-400" },
            { label: "CRM 累计合同额", value: `¥${contractSum.toLocaleString()}`, accent: "text-amber-400" },
            { label: "今日操作审计", value: Number(auditQ.data?.operationEventsToday ?? 0).toLocaleString(), accent: "text-indigo-400" },
            { label: "接入 AI 模型", value: modelsQ.data?.length ?? 0, accent: "text-cyan-400" },
            { label: "JVM 堆内存水位", value: `${Number(jvmQ.data?.heapUsedPercent ?? 0).toFixed(1)}%`, accent: "text-rose-400" }
          ].map((k) => (
            <div key={k.label} className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <div className="text-xs text-slate-400">{k.label}</div>
              <div className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${k.accent}`}>{k.value}</div>
            </div>
          ))}
        </div>

        {/* 2 ECharts Panels */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="mb-2 text-sm font-semibold text-slate-100">AI 模型网关实时推理延迟趋势 (ms)</div>
            <div ref={aiChartRef} className="h-[260px] w-full" />
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="mb-2 text-sm font-semibold text-slate-100">全平台核心模块业务操作热力分布</div>
            <div ref={modChartRef} className="h-[260px] w-full" />
          </div>
        </div>

        {/* Bottom Infrastructure & Live Stream */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_400px]">
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="mb-3 text-sm font-semibold text-slate-100">实时安全审计与操作事件流</div>
            <div className="divide-y divide-slate-800/80 text-xs">
              {(logsQ.data ?? []).slice(0, 8).map((log) => (
                <div key={String(log.id)} className="flex items-center justify-between py-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="rounded bg-sky-500/15 px-1.5 py-0.5 font-mono text-[11px] text-sky-400">{log.bizModule}</span>
                    <span className="truncate text-slate-200">{log.operationType} · {log.operatorName}</span>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] text-slate-400">{log.occurredAt?.slice(11, 19) || "-"}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 flex flex-col gap-3 text-xs">
            <div className="text-sm font-semibold text-slate-100">基础设施实时健康态势</div>
            <div className="rounded-lg bg-slate-800/60 p-3 flex items-center justify-between">
              <span className="text-slate-400">Redis 缓存引擎</span>
              <span className="font-mono text-emerald-400">{redisQ.data?.available ? `v${redisQ.data.redisVersion} · ${redisQ.data.usedMemoryHuman}` : "OFFLINE"}</span>
            </div>
            <div className="rounded-lg bg-slate-800/60 p-3 flex items-center justify-between">
              <span className="text-slate-400">JVM 活跃线程数</span>
              <span className="font-mono text-sky-400">{jvmQ.data?.activeThreads ?? 0} / 峰值 {jvmQ.data?.peakThreads ?? 0}</span>
            </div>
            <div className="rounded-lg bg-slate-800/60 p-3 flex items-center justify-between">
              <span className="text-slate-400">今日登录认证事件</span>
              <span className="font-mono text-indigo-400">{Number(auditQ.data?.loginEventsToday ?? 0).toLocaleString()}</span>
            </div>
            <div className="rounded-lg bg-slate-800/60 p-3 flex items-center justify-between">
              <span className="text-slate-400">风控规则拦截命中</span>
              <span className="font-mono text-amber-400">{Number(auditQ.data?.riskMatchesToday ?? 0).toLocaleString()}</span>
            </div>
            <div className="rounded-lg bg-slate-800/60 p-3 flex items-center justify-between">
              <span className="text-slate-400">审批流程实例 / 支付单</span>
              <span className="font-mono text-sky-400">{wfQ.data?.length ?? 0} 流程 · {payQ.data?.length ?? 0} 支付单</span>
            </div>
            <div className="rounded-lg bg-slate-800/60 p-3 flex items-center justify-between">
              <span className="text-slate-400">数据源 / 账单 / 登录流</span>
              <span className="font-mono text-emerald-400">{dsQ.data?.length ?? 0} 源 · {billsQ.data?.length ?? 0} 账单 · {loginLogsQ.data?.length ?? 0} 登录</span>
            </div>
            {aiQuotaQ.data && (
              <div className="rounded-lg bg-slate-800/60 p-3 flex items-center justify-between">
                <span className="text-slate-400">AI 月度 Token 配额</span>
                <span className="font-mono text-cyan-400">
                  {Number(aiQuotaQ.data.usedTokensMonth ?? 0).toLocaleString()} / {Number(aiQuotaQ.data.monthlyTokenLimit ?? 0).toLocaleString()}
                </span>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
