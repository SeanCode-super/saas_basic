import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { Eye, Play, Plus, Trash2 } from "lucide-react";
import {
  deleteRagEvalCase,
  fetchRagEvalCases,
  fetchRagEvalRuns,
  runRagGoldenBenchmark,
  saveRagEvalCase,
  type RagEvalCaseRow,
  type RagEvalReport
} from "@saas-basics/core-sdk/api/ai";
import { extractApiErrorMessage, queryKeys } from "@saas-basics/core-sdk";
import { formatPercent } from "@saas-basics/shared-domain";
import {
  Button,
  Input,
  KpiStrip,
  ModalDialog,
  ProDataTable,
  StatusBadge,
  Textarea,
  WorkspaceDrawer
} from "@saas-basics/ui";

export function RagEvaluationTab({ kbId, kbName }: { kbId?: number; kbName?: string }) {
  const qc = useQueryClient();
  const [topK, setTopK] = useState(5);
  const [caseOpen, setCaseOpen] = useState(false);
  const [selectedRun, setSelectedRun] = useState<RagEvalReport | null>(null);
  const [form, setForm] = useState({
    caseName: "",
    question: "",
    expectedKeywordsText: "",
    referenceAnswer: ""
  });

  const casesQuery = useQuery({
    queryKey: queryKeys.ai.ragEvalCases(kbId),
    queryFn: () => fetchRagEvalCases(kbId!),
    enabled: Boolean(kbId)
  });

  const runsQuery = useQuery({
    queryKey: queryKeys.ai.ragEvalRuns(kbId),
    queryFn: () => fetchRagEvalRuns(kbId),
    enabled: Boolean(kbId)
  });

  const runBenchmarkMut = useMutation({
    mutationFn: () =>
      runRagGoldenBenchmark(kbId!, `${kbName || "知识库"} 回归基准 (Top-${topK})`, topK),
    onSuccess: (report) => {
      toast.success(
        `回归评测完成：命中率 ${formatPercent(report.hitRate)} · Recall@${report.topK} ${formatPercent(report.recallAtK)} · MRR ${formatPercent(report.mrr)}`
      );
      void qc.invalidateQueries({ queryKey: queryKeys.ai.ragEvalRuns(kbId) });
      setSelectedRun(report);
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "执行黄金集回归评测失败"))
  });

  const saveCaseMut = useMutation({
    mutationFn: () =>
      saveRagEvalCase({
        kbId: kbId!,
        caseName: form.caseName.trim() || form.question.trim().slice(0, 24),
        question: form.question.trim(),
        expectedKeywords: form.expectedKeywordsText
          .split(/[,，;\n]+/)
          .map((s) => s.trim())
          .filter(Boolean),
        referenceAnswer: form.referenceAnswer.trim() || undefined,
        enabled: true
      }),
    onSuccess: () => {
      toast.success("黄金评测用例已保存");
      setCaseOpen(false);
      setForm({ caseName: "", question: "", expectedKeywordsText: "", referenceAnswer: "" });
      void qc.invalidateQueries({ queryKey: queryKeys.ai.ragEvalCases(kbId) });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "保存用例失败"))
  });

  const deleteCaseMut = useMutation({
    mutationFn: deleteRagEvalCase,
    onSuccess: () => {
      toast.success("评测用例已删除");
      void qc.invalidateQueries({ queryKey: queryKeys.ai.ragEvalCases(kbId) });
    }
  });

  const cases = casesQuery.data ?? [];
  const runs = runsQuery.data ?? [];
  const latest = runs[0] ?? null;

  const caseCols: ColumnDef<RagEvalCaseRow, unknown>[] = [
    { accessorKey: "caseName", header: "用例名称", size: 150 },
    { accessorKey: "question", header: "标准测试问题" },
    {
      id: "keywords",
      header: "期望命中关键词",
      cell: ({ row }) => (
        <div className="flex flex-wrap gap-1">
          {(row.original.expectedKeywords ?? []).map((kw) => (
            <StatusBadge key={kw} tone="neutral">{kw}</StatusBadge>
          ))}
        </div>
      )
    },
    {
      id: "actions",
      header: "操作",
      size: 64,
      meta: { align: "right" },
      cell: ({ row }) => (
        <Button
          variant="ghost"
          size="iconSm"
          onClick={() => deleteCaseMut.mutate(row.original.id)}
          title="删除"
        >
          <Trash2 className="h-3.5 w-3.5 text-danger" />
        </Button>
      )
    }
  ];

  const runCols: ColumnDef<RagEvalReport, unknown>[] = [
    { accessorKey: "evalName", header: "评测批次" },
    { accessorKey: "sampleCount", header: "题数", size: 64, meta: { align: "center" } },
    {
      id: "hitRate",
      header: "命中率",
      size: 80,
      meta: { align: "center" },
      cell: ({ row }) => <span className="tabular-nums font-medium">{formatPercent(row.original.hitRate)}</span>
    },
    {
      id: "recall",
      header: "Recall@K",
      size: 86,
      meta: { align: "center" },
      cell: ({ row }) => <span className="tabular-nums">{formatPercent(row.original.recallAtK)}</span>
    },
    {
      id: "mrr",
      header: "MRR",
      size: 74,
      meta: { align: "center" },
      cell: ({ row }) => <span className="tabular-nums">{formatPercent(row.original.mrr)}</span>
    },
    {
      id: "faith",
      header: "忠实度",
      size: 76,
      meta: { align: "center" },
      cell: ({ row }) => <span className="tabular-nums">{formatPercent(row.original.faithfulness)}</span>
    },
    {
      id: "latency",
      header: "延迟",
      size: 72,
      meta: { align: "center" },
      cell: ({ row }) => <span className="tabular-nums text-fg-muted">{row.original.avgLatencyMs}ms</span>
    },
    {
      id: "ops",
      header: "操作",
      size: 76,
      meta: { align: "right" },
      cell: ({ row }) => (
        <Button variant="link" size="xs" onClick={() => setSelectedRun(row.original)}>
          <Eye className="h-3.5 w-3.5" />
          明细
        </Button>
      )
    }
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-fg-secondary">
          <span>Top-K 召回深度</span>
          <Input
            type="number"
            min={1}
            max={10}
            value={topK}
            onChange={(e) => setTopK(Math.max(1, Math.min(10, Number(e.target.value) || 5)))}
            className="h-8 w-20 text-center"
          />
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setCaseOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            新增评测题
          </Button>
          <Button
            variant="primary"
            size="sm"
            loading={runBenchmarkMut.isPending}
            disabled={cases.length === 0}
            onClick={() => runBenchmarkMut.mutate()}
          >
            <Play className="h-3.5 w-3.5" />
            运行黄金集回归评测
          </Button>
        </div>
      </div>

      {latest && (
        <KpiStrip
          columns={6}
          items={[
            { label: "命中率 (Hit Rate)", value: formatPercent(latest.hitRate), tone: "brand" },
            { label: `Recall@${latest.topK}`, value: formatPercent(latest.recallAtK) },
            { label: "排序质量 (MRR)", value: formatPercent(latest.mrr) },
            { label: `NDCG@${latest.topK}`, value: formatPercent(latest.ndcgAtK) },
            { label: "上下文精准度", value: formatPercent(latest.contextPrecision) },
            { label: "忠实度 · 延迟", value: `${formatPercent(latest.faithfulness)} · ${latest.avgLatencyMs}ms`, tone: "success" }
          ]}
        />
      )}

      <div className="flex flex-col gap-2">
        <h3 className="text-[13.5px] font-semibold text-fg">黄金评测用例库 ({cases.length})</h3>
        <ProDataTable
          tableId="rag-eval-cases"
          data={cases}
          columns={caseCols}
          loading={casesQuery.isLoading}
          enableColumnToggle={false}
          emptyText="暂无黄金评测用例，点击右上角新增"
        />
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="text-[13.5px] font-semibold text-fg">历史回归评测记录 ({runs.length})</h3>
        <ProDataTable
          tableId="rag-eval-runs"
          data={runs}
          columns={runCols}
          loading={runsQuery.isLoading}
          enableColumnToggle={false}
          emptyText="尚未运行回归评测"
        />
      </div>

      <ModalDialog
        open={caseOpen}
        onOpenChange={setCaseOpen}
        title="新增黄金评测用例"
        maxWidth="520px"
        footer={
          <>
            <Button variant="outline" onClick={() => setCaseOpen(false)}>取消</Button>
            <Button
              variant="primary"
              loading={saveCaseMut.isPending}
              onClick={() => {
                if (!form.question.trim()) {
                  toast.warning("请填写评测问题");
                  return;
                }
                saveCaseMut.mutate();
              }}
            >
              保存用例
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-fg-secondary">用例名称</label>
            <Input
              value={form.caseName}
              onChange={(e) => setForm({ ...form, caseName: e.target.value })}
              placeholder="如：合同违约金上限核验"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-fg-secondary">测试问题</label>
            <Textarea
              value={form.question}
              onChange={(e) => setForm({ ...form, question: e.target.value })}
              rows={2}
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-fg-secondary">期望命中关键词（逗号分隔）</label>
            <Input
              value={form.expectedKeywordsText}
              onChange={(e) => setForm({ ...form, expectedKeywordsText: e.target.value })}
              placeholder="如：首付款, 违约金, 30%"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-fg-secondary">参考标准答案</label>
            <Textarea
              value={form.referenceAnswer}
              onChange={(e) => setForm({ ...form, referenceAnswer: e.target.value })}
              rows={3}
            />
          </div>
        </div>
      </ModalDialog>

      <WorkspaceDrawer
        open={Boolean(selectedRun)}
        onOpenChange={(open) => !open && setSelectedRun(null)}
        title={`评测明细 · ${selectedRun?.evalName || ""}`}
        width="640px"
      >
        {selectedRun && (
          <div className="flex flex-col divide-y divide-line-subtle">
            {(selectedRun.caseResults ?? []).map((item, idx) => (
              <div key={idx} className="flex flex-col gap-1.5 py-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-fg">{item.question}</span>
                  <StatusBadge tone={item.hit ? "success" : "danger"}>
                    {item.hit ? "命中" : "未中"}
                  </StatusBadge>
                </div>
                <div className="flex gap-4 text-[11.5px] text-fg-muted tabular-nums">
                  <span>Recall {formatPercent(item.recall)}</span>
                  <span>MRR {formatPercent(item.reciprocalRank)}</span>
                  <span>忠实度 {formatPercent(item.faithfulness)}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </WorkspaceDrawer>
    </div>
  );
}
