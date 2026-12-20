import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import type { EChartsOption } from "echarts";
import { toast } from "sonner";
import {
  BarChart3,
  Code2,
  Database,
  Download,
  FilterX,
  Play,
  ShieldCheck,
  Sparkles
} from "lucide-react";
import { ExportDialog } from "@/components/platform/ExportDialog";
import {
  executeNl2SqlQuery,
  fetchAiCommandHistory,
  fetchNl2SqlSchemas,
  fetchNl2SqlSuggestedPrompts,
  type Nl2SqlQueryResponse
} from "@saas-basics/core-sdk/api/ai";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import { formatDateTime } from "@saas-basics/shared-domain";
import {
  Button,
  ControlSurface,
  EmptyState,
  InlineAlert,
  Input,
  ProDataTable,
  StatusBadge,
  SurfaceCard,
  cn
} from "@saas-basics/ui";
import { useEChart } from "@/app/useEChart";

const FALLBACK_PROMPTS = [
  "统计各业务模块操作审计频次分布",
  "按审批流程统计运行中与已办结实例数量",
  "按等级统计 CRM 客户分布及公海池占比",
  "统计各商务合同状态与累计合同金额"
];

type ChartMode = "AUTO" | "BAR" | "LINE" | "AREA" | "PIE" | "FUNNEL" | "TABLE";

const CHART_MODES: Array<{ value: ChartMode; label: string }> = [
  { value: "AUTO", label: "智能推荐" },
  { value: "BAR", label: "柱状图" },
  { value: "LINE", label: "折线图" },
  { value: "AREA", label: "面积图" },
  { value: "PIE", label: "环形饼图" },
  { value: "FUNNEL", label: "转化漏斗" },
  { value: "TABLE", label: "仅看明细" }
];

export default function AiDataCopilotView() {
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [question, setQuestion] = useState(() => searchParams.get("q") || "");
  const [result, setResult] = useState<Nl2SqlQueryResponse | null>(null);
  const [chartMode, setChartMode] = useState<ChartMode>("AUTO");
  const [drillFilterValue, setDrillFilterValue] = useState<string | null>(null);
  const [showSql, setShowSql] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const autoRanQueryRef = useRef<string>("");

  const schemasQuery = useQuery({
    queryKey: ["ai", "nl2sql", "schemas"],
    queryFn: fetchNl2SqlSchemas
  });

  const promptsQuery = useQuery({
    queryKey: ["ai", "nl2sql", "prompts"],
    queryFn: fetchNl2SqlSuggestedPrompts,
    staleTime: 120_000
  });

  const historyQuery = useQuery({
    queryKey: ["ai", "nl2sql", "history"],
    queryFn: () => fetchAiCommandHistory(12)
  });

  const quickPrompts = useMemo(
    () => (promptsQuery.data && promptsQuery.data.length > 0 ? promptsQuery.data : FALLBACK_PROMPTS),
    [promptsQuery.data]
  );

  const queryMut = useMutation({
    mutationFn: (q: string) => executeNl2SqlQuery({ question: q, maxRows: 100 }),
    onSuccess: (res) => {
      setResult(res);
      setChartMode("AUTO");
      setDrillFilterValue(null);
      void qc.invalidateQueries({ queryKey: ["ai", "nl2sql", "history"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "自然语言取数执行失败"))
  });

  const handleRun = (raw?: string) => {
    const q = (raw ?? question).trim();
    if (!q) {
      toast.warning("请输入您想分析的业务数据问题");
      return;
    }
    setQuestion(q);
    queryMut.mutate(q);
  };

  useEffect(() => {
    const qParam = (searchParams.get("q") || "").trim();
    if (qParam && autoRanQueryRef.current !== qParam) {
      autoRanQueryRef.current = qParam;
      setQuestion(qParam);
      queryMut.mutate(qParam);
      const next = new URLSearchParams(searchParams);
      next.delete("q");
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams, queryMut]);

  const effectiveChartType = useMemo(() => {
    if (chartMode !== "AUTO") return chartMode;
    return (result?.recommendedChartType || "BAR").toUpperCase();
  }, [chartMode, result?.recommendedChartType]);

  const chartOption = useMemo<EChartsOption | null>(() => {
    if (
      !result ||
      effectiveChartType === "TABLE" ||
      result.rows.length === 0 ||
      !result.chartXAxis ||
      !result.chartSeriesField
    ) {
      return null;
    }
    const categories = result.rows.slice(0, 20).map((r) => String(r[result.chartXAxis] ?? "-"));
    const values = result.rows.slice(0, 20).map((r) => Number(r[result.chartSeriesField] ?? 0));
    const seriesName = result.columnLabels?.[result.chartSeriesField] || result.chartSeriesField;

    if (effectiveChartType === "PIE") {
      return {
        tooltip: { trigger: "item", formatter: "{b}: {c} ({d}%)" },
        legend: { bottom: 0, type: "scroll", textStyle: { fontSize: 11 } },
        series: [
          {
            name: seriesName,
            type: "pie",
            radius: ["38%", "68%"],
            center: ["50%", "44%"],
            data: categories.map((name, i) => ({ name, value: values[i] }))
          }
        ]
      };
    }

    if (effectiveChartType === "FUNNEL") {
      return {
        tooltip: { trigger: "item", formatter: "{b}: {c}" },
        series: [
          {
            name: seriesName,
            type: "funnel",
            left: "12%",
            width: "76%",
            top: 16,
            bottom: 16,
            sort: "descending",
            gap: 3,
            label: { show: true, position: "inside", fontSize: 11 },
            data: categories.map((name, i) => ({ name, value: values[i] }))
          }
        ]
      };
    }

    const isLine = effectiveChartType === "LINE" || effectiveChartType === "AREA";
    return {
      tooltip: { trigger: "axis" },
      grid: { top: 22, left: 48, right: 20, bottom: categories.length > 6 ? 48 : 32 },
      xAxis: {
        type: "category",
        data: categories,
        axisLabel: {
          fontSize: 11,
          rotate: categories.length > 6 ? 22 : 0
        }
      },
      yAxis: { type: "value" },
      series: [
        {
          name: seriesName,
          type: isLine ? "line" : "bar",
          smooth: true,
          barMaxWidth: 28,
          areaStyle: effectiveChartType === "AREA" ? { opacity: 0.22 } : undefined,
          itemStyle: { color: "#1677ff", borderRadius: isLine ? undefined : [5, 5, 0, 0] },
          data: values
        }
      ]
    };
  }, [result, effectiveChartType]);

  const chartRef = useEChart(chartOption, (params) => {
    const clickedName = params?.name ? String(params.name) : "";
    if (!clickedName) return;
    setDrillFilterValue((prev) => (prev === clickedName ? null : clickedName));
  });

  const filteredRows = useMemo(() => {
    if (!result) return [];
    if (!drillFilterValue || !result.chartXAxis) return result.rows;
    return result.rows.filter((r) => String(r[result.chartXAxis] ?? "-") === drillFilterValue);
  }, [result, drillFilterValue]);

  const dynamicCols = useMemo<ColumnDef<Record<string, unknown>, unknown>[]>(() => {
    if (!result) return [];
    return result.columns.map((col) => ({
      id: col,
      header: result.columnLabels?.[col] || col,
      size: 130,
      cell: ({ row }) => {
        const val = row.original[col];
        const text = val === null || val === undefined ? "-" : String(val);
        return (
          <span className="block max-w-[180px] truncate text-xs text-fg" title={text}>
            {text}
          </span>
        );
      }
    }));
  }, [result]);

  return (
    <ControlSurface
      title="AI 数据副驾驶 · ChatBI 2.0"
      badge={<StatusBadge tone="success" dot>只读 SQL AST 沙箱 · 多图切换 · 点击下钻</StatusBadge>}
    >
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[260px_minmax(0,1fr)] items-start">
        {/* Left Authorized Schema Catalog */}
        <SurfaceCard padding="sm" className="flex flex-col gap-3">
          <div className="flex items-center gap-1.5 px-1 text-[13px] font-semibold text-fg">
            <Database className="h-4 w-4 text-brand" />
            已授权语义表 ({schemasQuery.data?.length ?? 0})
          </div>
          <div className="flex max-h-[580px] flex-col gap-1.5 overflow-y-auto">
            {(schemasQuery.data ?? []).map((tbl) => (
              <div key={tbl.tableName} className="rounded-lg border border-line-subtle bg-surface-subtle p-2.5 text-xs">
                <div className="flex items-center justify-between gap-1">
                  <span className="font-semibold text-fg truncate">{tbl.tableLabel || tbl.tableName}</span>
                  <StatusBadge tone={tbl.domain === "REAL_ESTATE" ? "primary" : "neutral"}>
                    {tbl.domain}
                  </StatusBadge>
                </div>
                <div className="mt-0.5 font-mono text-[10.5px] text-fg-muted">{tbl.tableName}</div>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {tbl.columns.slice(0, 5).map((col) => (
                    <StatusBadge key={col.columnCode} tone={col.sensitive ? "warning" : "neutral"}>
                      {col.columnLabel || col.columnCode}
                    </StatusBadge>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </SurfaceCard>

        {/* Right Query & Analytics Stage */}
        <div className="flex flex-col gap-4 min-w-0">
          <SurfaceCard className="flex flex-col gap-3">
            <div className="flex gap-2">
              <Input
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !queryMut.isPending) handleRun();
                }}
                placeholder="用中文自然语言提问（如：按审批流程统计实例数量、按等级统计 CRM 客户分布）..."
                leadingIcon={<Sparkles className="h-4 w-4 text-brand" />}
              />
              <Button variant="primary" size="md" loading={queryMut.isPending} onClick={() => handleRun()}>
                <Play className="h-3.5 w-3.5" />
                智能取数
              </Button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {quickPrompts.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => handleRun(q)}
                  className="rounded-full border border-line bg-surface-subtle px-2.5 py-1 text-xs text-fg-secondary transition-colors hover:border-brand-border hover:bg-brand-soft hover:text-brand-text cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>
          </SurfaceCard>

          {result ? (
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge tone="primary">返回 {result.rowCount} 行</StatusBadge>
                  <StatusBadge tone="neutral">{result.executionEngine} · {result.latencyMs}ms</StatusBadge>
                  {result.maskedFields.length > 0 && (
                    <StatusBadge tone="warning">
                      <ShieldCheck className="h-3 w-3" />
                      已脱敏字段：{result.maskedFields.join(", ")}
                    </StatusBadge>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <Button variant="outline" size="xs" onClick={() => setExportOpen(true)}>
                    <Download className="h-3.5 w-3.5" />
                    导出 Excel / PDF / 报告
                  </Button>
                  <Button variant="outline" size="xs" onClick={() => setShowSql((v) => !v)}>
                    <Code2 className="h-3.5 w-3.5" />
                    {showSql ? "隐藏 SQL" : "查看生成 SQL"}
                  </Button>
                </div>
              </div>

              {showSql && (
                <pre className="overflow-x-auto rounded-xl border border-line bg-surface p-3.5 font-mono text-xs text-fg-secondary">
                  {result.sql}
                </pre>
              )}

              {result.insights.length > 0 && (
                <InlineAlert tone="info" title="AI 数据洞察结论">
                  <ul className="list-disc pl-4 space-y-0.5">
                    {result.insights.map((ins, i) => (
                      <li key={i}>{ins}</li>
                    ))}
                  </ul>
                </InlineAlert>
              )}

              {/* Chart container + Mode switcher */}
              {result.rows.length > 0 && result.chartXAxis && result.chartSeriesField && (
                <SurfaceCard>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-semibold text-fg">
                      <BarChart3 className="h-4 w-4 text-brand" />
                      <span>{result.chartTitle || "自动推荐可视化图表"}</span>
                      <span className="text-[11px] font-normal text-fg-muted">（点击图形元素可联动下钻筛选下方明细）</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      {CHART_MODES.map((m) => (
                        <button
                          key={m.value}
                          type="button"
                          onClick={() => setChartMode(m.value)}
                          className={cn(
                            "rounded-md px-2 py-1 text-[11px] transition-colors cursor-pointer",
                            chartMode === m.value
                              ? "bg-brand text-white font-medium"
                              : "bg-surface-subtle text-fg-secondary hover:bg-surface-hover"
                          )}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  {chartOption && <div ref={chartRef} className="h-[290px] w-full" />}
                </SurfaceCard>
              )}

              {/* Follow-up drilldown suggestions */}
              {result.followUpSuggestions && result.followUpSuggestions.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="font-medium text-fg-muted">AI 建议继续追问：</span>
                  {result.followUpSuggestions.map((sug) => (
                    <button
                      key={sug}
                      type="button"
                      onClick={() => handleRun(sug)}
                      className="inline-flex items-center gap-1 rounded-full border border-brand-border bg-brand-soft/60 px-2.5 py-1 text-[11.5px] text-brand-text hover:bg-brand-soft cursor-pointer"
                    >
                      <Sparkles className="h-3 w-3" />
                      {sug}
                    </button>
                  ))}
                </div>
              )}

              <SurfaceCard>
                {drillFilterValue && (
                  <div className="mb-2.5 flex items-center justify-between rounded-lg border border-brand-border bg-brand-soft/45 px-3 py-1.5 text-xs">
                    <span className="text-fg">
                      已按图表点击下钻筛选：<strong>{drillFilterValue}</strong>（命中 {filteredRows.length} / {result.rows.length} 行）
                    </span>
                    <Button variant="outline" size="xs" onClick={() => setDrillFilterValue(null)}>
                      <FilterX className="h-3 w-3" />
                      清除筛选
                    </Button>
                  </div>
                )}
                <ProDataTable
                  tableId="ai-nl2sql-result"
                  data={filteredRows}
                  columns={dynamicCols}
                  enableColumnToggle={false}
                  emptyText="查询成功，但未命中符合条件的记录"
                />
              </SurfaceCard>
            </div>
          ) : (
            <SurfaceCard>
              <EmptyState
                title="输入业务问题，立即生成安全 SQL 与交互式图表"
                description="自动注入租户隔离与行级数据权限、脱敏敏感列、支持柱/折/面/饼/漏斗切换与点击下钻"
              />
            </SurfaceCard>
          )}

          {(historyQuery.data ?? []).length > 0 && (
            <SurfaceCard className="flex flex-col gap-2">
              <h3 className="text-xs font-semibold text-fg-muted">最近指令与取数记录</h3>
              <div className="divide-y divide-line-subtle text-xs">
                {(historyQuery.data ?? []).slice(0, 6).map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => handleRun(h.rawCommand)}
                    className="flex w-full items-center justify-between gap-2 py-2 text-left hover:text-brand-text cursor-pointer"
                  >
                    <span className="truncate font-medium text-fg">{h.rawCommand}</span>
                    <span className="shrink-0 tabular-nums text-[11px] text-fg-muted">
                      {h.rowCount} 行 · {h.latencyMs}ms · {formatDateTime(h.createdAt, false)}
                    </span>
                  </button>
                ))}
              </div>
            </SurfaceCard>
          )}
        </div>
      </div>
      {result && (
        <ExportDialog
          open={exportOpen}
          onOpenChange={setExportOpen}
          defaultTitle={result.chartTitle || result.question || "AI数据问答结果"}
          adHocColumns={result.columns}
          adHocColumnLabels={result.columnLabels}
          adHocRows={filteredRows}
          insights={result.insights}
        />
      )}
    </ControlSurface>
  );
}
