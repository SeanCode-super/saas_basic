import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import type { EChartsOption } from "echarts";
import { toast } from "sonner";
import { BarChart3, Code2, Database, Download, Play, ShieldCheck, Sparkles } from "lucide-react";
import { ExportDialog } from "@/components/platform/ExportDialog";
import {
  executeNl2SqlQuery,
  fetchAiCommandHistory,
  fetchNl2SqlSchemas,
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
  SurfaceCard
} from "@saas-basics/ui";
import { useEChart } from "@/app/useEChart";

const QUICK_PROMPTS = [
  "统计各租户下已启用的系统用户数量分布",
  "按业务模块汇总最近操作审计记录数",
  "查询最近 10 条登录日志及成功率",
  "统计各审批流程模板的运行实例数量"
];

export default function AiDataCopilotView() {
  const qc = useQueryClient();
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState<Nl2SqlQueryResponse | null>(null);
  const [showSql, setShowSql] = useState(true);
  const [exportOpen, setExportOpen] = useState(false);

  const schemasQuery = useQuery({
    queryKey: ["ai", "nl2sql", "schemas"],
    queryFn: fetchNl2SqlSchemas
  });

  const historyQuery = useQuery({
    queryKey: ["ai", "nl2sql", "history"],
    queryFn: () => fetchAiCommandHistory(12)
  });

  const queryMut = useMutation({
    mutationFn: (q: string) => executeNl2SqlQuery({ question: q, maxRows: 100 }),
    onSuccess: (res) => {
      setResult(res);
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

  const chartOption = useMemo<EChartsOption | null>(() => {
    if (!result || result.rows.length === 0 || !result.chartXAxis || !result.chartSeriesField) {
      return null;
    }
    const categories = result.rows.slice(0, 20).map((r) => String(r[result.chartXAxis] ?? "-"));
    const values = result.rows.slice(0, 20).map((r) => Number(r[result.chartSeriesField] ?? 0));

    if (result.recommendedChartType === "PIE") {
      return {
        tooltip: { trigger: "item" },
        series: [
          {
            type: "pie",
            radius: ["40%", "70%"],
            data: categories.map((name, i) => ({ name, value: values[i] }))
          }
        ]
      };
    }

    return {
      tooltip: { trigger: "axis" },
      grid: { top: 20, left: 44, right: 16, bottom: 32 },
      xAxis: { type: "category", data: categories },
      yAxis: { type: "value" },
      series: [
        {
          name: result.columnLabels?.[result.chartSeriesField] || result.chartSeriesField,
          type: result.recommendedChartType === "LINE" ? "line" : "bar",
          smooth: true,
          barMaxWidth: 28,
          itemStyle: { color: "#1677ff", borderRadius: [4, 4, 0, 0] },
          data: values
        }
      ]
    };
  }, [result]);

  const chartRef = useEChart(chartOption);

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
          <span className="block max-w-[160px] truncate text-xs text-fg" title={text}>
            {text}
          </span>
        );
      }
    }));
  }, [result]);

  return (
    <ControlSurface
      title="AI 数据副驾驶 (NL2SQL)"
      badge={<StatusBadge tone="success" dot>只读 SQL AST 安全沙箱</StatusBadge>}
    >
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[260px_minmax(0,1fr)] items-start">
        {/* Left Authorized Schema Catalog */}
        <SurfaceCard padding="sm" className="flex flex-col gap-3">
          <div className="flex items-center gap-1.5 px-1 text-[13px] font-semibold text-fg">
            <Database className="h-4 w-4 text-brand" />
            已授权语义表 ({schemasQuery.data?.length ?? 0})
          </div>
          <div className="flex max-h-[540px] flex-col gap-1.5 overflow-y-auto">
            {(schemasQuery.data ?? []).map((tbl) => (
              <div key={tbl.tableName} className="rounded-lg border border-line-subtle bg-surface-subtle p-2.5 text-xs">
                <div className="font-semibold text-fg">{tbl.tableLabel || tbl.tableName}</div>
                <div className="font-mono text-[10.5px] text-fg-muted">{tbl.tableName}</div>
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
                placeholder="用中文自然语言提问，自动生成带租户隔离的安全 SQL 与可视化图表..."
                leadingIcon={<Sparkles className="h-4 w-4 text-brand" />}
              />
              <Button variant="primary" size="md" loading={queryMut.isPending} onClick={() => handleRun()}>
                <Play className="h-3.5 w-3.5" />
                智能取数
              </Button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_PROMPTS.map((q) => (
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
                <InlineAlert tone="info" title="AI 数据洞察">
                  <ul className="list-disc pl-4 space-y-0.5">
                    {result.insights.map((ins, i) => (
                      <li key={i}>{ins}</li>
                    ))}
                  </ul>
                </InlineAlert>
              )}

              {chartOption && (
                <SurfaceCard>
                  <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-fg">
                    <BarChart3 className="h-4 w-4 text-brand" />
                    {result.chartTitle || "自动推荐可视化图表"}
                  </div>
                  <div ref={chartRef} className="h-[260px] w-full" />
                </SurfaceCard>
              )}

              <SurfaceCard>
                <ProDataTable
                  tableId="ai-nl2sql-result"
                  data={result.rows}
                  columns={dynamicCols}
                  enableColumnToggle={false}
                  emptyText="查询成功，但未命中符合条件的记录"
                />
              </SurfaceCard>
            </div>
          ) : (
            <SurfaceCard>
              <EmptyState
                title="输入业务问题，立即生成安全 SQL 与图表"
                description="自动注入租户隔离条件、拦截写操作、对敏感列自动脱敏并推荐 ECharts 图表"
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
          adHocRows={result.rows}
          insights={result.insights}
        />
      )}
    </ControlSurface>
  );
}
