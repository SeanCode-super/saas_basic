import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import * as echarts from "echarts";
import type { ECharts, EChartsOption } from "echarts";
import { ArrowLeft, RefreshCw } from "lucide-react";
import { getReFinanceOverview, getReGroupConsolidatedReport, listReAlerts, listReProjects } from "../api";

export function RealEstateDataScreenView() {
  const navigate = useNavigate();
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const chartRef = useRef<ECharts | null>(null);
  const setRef = useCallback((n: HTMLDivElement | null) => setEl(n), []);

  const finQ = useQuery({ queryKey: ["re", "screen-fin"], queryFn: () => getReFinanceOverview(), refetchInterval: 30000 });
  const grpQ = useQuery({ queryKey: ["re", "screen-grp"], queryFn: getReGroupConsolidatedReport, refetchInterval: 30000 });
  const projQ = useQuery({ queryKey: ["re", "screen-proj"], queryFn: () => listReProjects(false), refetchInterval: 60000 });
  const alertsQ = useQuery({ queryKey: ["re", "screen-alerts"], queryFn: listReAlerts, refetchInterval: 30000 });

  const { chartTitle, option } = useMemo<{ chartTitle: string; option: EChartsOption }>(() => {
    const stores = grpQ.data?.storeBreakdown ?? [];
    if (stores.length > 0) {
      return {
        chartTitle: "各门店分摊签约业绩分布 (GMV)",
        option: {
          tooltip: { trigger: "axis" },
          grid: { top: 24, left: 60, right: 24, bottom: 28 },
          xAxis: { type: "category", data: stores.map((s) => `门店 #${s.deptId}`), axisLabel: { color: "#94a3b8" } },
          yAxis: {
            type: "value",
            axisLabel: { color: "#94a3b8" },
            splitLine: { lineStyle: { color: "rgba(148,163,184,0.12)" } }
          },
          series: [
            {
              name: "门店分配 GMV",
              type: "bar",
              barMaxWidth: 34,
              itemStyle: { color: "#38bdf8", borderRadius: [4, 4, 0, 0] },
              data: stores.map((s) => Number(s.allocatedGmv ?? 0))
            }
          ]
        }
      };
    }

    const projects = projQ.data ?? [];
    if (projects.length > 0) {
      const cityCount = new Map<string, number>();
      for (const p of projects) {
        const key = (p.city || p.district || "其他区域").trim();
        cityCount.set(key, (cityCount.get(key) ?? 0) + 1);
      }
      // If all projects are in a single city, break down by district
      let entries = Array.from(cityCount.entries());
      let title = "在售楼盘城市分布 (个)";
      if (entries.length <= 1) {
        const districtCount = new Map<string, number>();
        for (const p of projects) {
          const key = (p.district || p.city || p.projectName).trim();
          districtCount.set(key, (districtCount.get(key) ?? 0) + 1);
        }
        entries = Array.from(districtCount.entries());
        title = "在售楼盘片区分布 (个)";
      }
      entries.sort((a, b) => b[1] - a[1]);
      return {
        chartTitle: title,
        option: {
          tooltip: { trigger: "axis" },
          grid: { top: 24, left: 48, right: 24, bottom: 32 },
          xAxis: {
            type: "category",
            data: entries.map(([k]) => k),
            axisLabel: { color: "#94a3b8" }
          },
          yAxis: {
            type: "value",
            minInterval: 1,
            axisLabel: { color: "#94a3b8" },
            splitLine: { lineStyle: { color: "rgba(148,163,184,0.12)" } }
          },
          series: [
            {
              name: "在售楼盘数",
              type: "bar",
              barMaxWidth: 36,
              itemStyle: { color: "#38bdf8", borderRadius: [6, 6, 0, 0] },
              data: entries.map(([, v]) => v)
            }
          ]
        }
      };
    }

    const fin = finQ.data;
    return {
      chartTitle: "案场资金与签约核心指标 (万元)",
      option: {
        tooltip: { trigger: "axis" },
        grid: { top: 24, left: 60, right: 24, bottom: 28 },
        xAxis: {
          type: "category",
          data: ["认购 GMV", "签约 GMV", "实收回款", "应计佣金"],
          axisLabel: { color: "#94a3b8" }
        },
        yAxis: {
          type: "value",
          axisLabel: { color: "#94a3b8" },
          splitLine: { lineStyle: { color: "rgba(148,163,184,0.12)" } }
        },
        series: [
          {
            name: "金额 (万元)",
            type: "bar",
            barMaxWidth: 36,
            itemStyle: { color: "#38bdf8", borderRadius: [6, 6, 0, 0] },
            data: [
              Number(((fin?.subscribedGmv ?? 0) / 10000).toFixed(2)),
              Number(((fin?.signedGmv ?? 0) / 10000).toFixed(2)),
              Number(((fin?.companyHousingCashReceived ?? 0) / 10000).toFixed(2)),
              Number(((fin?.accruedCommission ?? 0) / 10000).toFixed(2))
            ]
          }
        ]
      }
    };
  }, [grpQ.data, projQ.data, finQ.data]);

  useEffect(() => {
    if (!el) return;
    const inst = echarts.init(el);
    chartRef.current = inst;
    inst.setOption(option);
    const ro = new ResizeObserver(() => inst.resize());
    ro.observe(el);
    return () => {
      ro.disconnect();
      inst.dispose();
      chartRef.current = null;
    };
  }, [el, option]);

  const f = finQ.data;
  const g = grpQ.data;

  return (
    <div className="min-h-screen w-full bg-[#090d16] text-slate-100 flex flex-col">
      <header className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate("/apps/real_estate/work/today")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/60 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            返回房产工作台
          </button>
          <h1 className="text-base font-bold text-white">房地产全案营销 · 集团经营战情驾驶舱</h1>
        </div>
        <button
          type="button"
          onClick={() => {
            void finQ.refetch();
            void grpQ.refetch();
            void projQ.refetch();
          }}
          className="rounded-lg border border-slate-700 bg-slate-800/60 p-1.5 text-slate-300 hover:text-white cursor-pointer"
        >
          <RefreshCw className="h-4 w-4" />
        </button>
      </header>

      <main className="mx-auto flex w-full max-w-[1520px] flex-1 flex-col gap-5 p-6">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
          {[
            { label: "在售项目楼盘", value: projQ.data?.length ?? 0, accent: "text-sky-400" },
            { label: "累计认购 GMV", value: `¥${(Number(f?.subscribedGmv ?? 0) / 10000).toFixed(1)}万`, accent: "text-emerald-400" },
            { label: "正式签约 GMV", value: `¥${(Number(g?.deduplicatedSignedGmv ?? f?.signedGmv ?? 0) / 10000).toFixed(1)}万`, accent: "text-amber-400" },
            { label: "实收回款总额", value: `¥${(Number(g?.totalReceipts ?? f?.companyHousingCashReceived ?? 0) / 10000).toFixed(1)}万`, accent: "text-cyan-400" },
            { label: "实时预警事项", value: alertsQ.data?.length ?? 0, accent: "text-rose-400" }
          ].map((k) => (
            <div key={k.label} className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <div className="text-xs text-slate-400">{k.label}</div>
              <div className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${k.accent}`}>{k.value}</div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_380px]">
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="mb-2 text-sm font-semibold text-white">{chartTitle}</div>
            <div ref={setRef} className="h-[320px] w-full" />
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 flex flex-col gap-2.5">
            <div className="text-sm font-semibold text-white">案场与交易预警播报</div>
            {(alertsQ.data ?? []).slice(0, 8).map((a, i) => (
              <div key={i} className="rounded-lg bg-slate-800/60 p-2.5 text-xs">
                <div className="font-semibold text-amber-400">{a.title || a.category}</div>
                <div className="mt-0.5 text-slate-300">{a.targetType} #{a.targetId} · {a.severity}</div>
              </div>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}
