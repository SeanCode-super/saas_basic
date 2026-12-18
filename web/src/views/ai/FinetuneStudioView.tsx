import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import type { EChartsOption } from "echarts";
import { toast } from "sonner";
import { Check, Download, Play, Plus, Sparkles, X } from "lucide-react";
import {
  addFinetuneSample,
  exportFinetuneJsonl,
  fetchFinetuneDatasets,
  fetchFinetuneJobs,
  fetchFinetuneSamples,
  harvestNl2SqlSamples,
  reviewFinetuneSample,
  saveFinetuneDataset,
  startFinetuneJob,
  type FinetuneJobRow,
  type FinetuneSampleRow
} from "@saas-basics/core-sdk/api/ai";
import { extractApiErrorMessage, queryKeys } from "@saas-basics/core-sdk";
import {
  Button,
  ControlSurface,
  Input,
  KpiStrip,
  ModalDialog,
  ProDataTable,
  SegmentedTabs,
  Select,
  StatusBadge,
  SurfaceCard,
  Textarea
} from "@saas-basics/ui";
import { useEChart } from "@/app/useEChart";

type FtTab = "datasets" | "jobs";

export default function FinetuneStudioView() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<FtTab>("datasets");
  const [activeDatasetId, setActiveDatasetId] = useState<number | undefined>();

  const [dsModalOpen, setDsModalOpen] = useState(false);
  const [dsForm, setDsForm] = useState({ datasetName: "", taskType: "NL2SQL", formatType: "ALPACA", remark: "" });

  const [sampleModalOpen, setSampleModalOpen] = useState(false);
  const [sampleForm, setSampleForm] = useState({ instruction: "", inputText: "", outputText: "" });

  const [jobModalOpen, setJobModalOpen] = useState(false);
  const [jobForm, setJobForm] = useState({
    jobName: "企业专属 LoRA 微调任务",
    baseModel: "qwen2.5-7b-instruct",
    tuningMethod: "LORA",
    epochs: 3,
    learningRate: "2e-4",
    loraRank: 16
  });

  const datasetsQuery = useQuery({ queryKey: ["ai", "ft-datasets"], queryFn: fetchFinetuneDatasets });
  const samplesQuery = useQuery({
    queryKey: ["ai", "ft-samples", activeDatasetId ?? 0],
    queryFn: () => fetchFinetuneSamples(activeDatasetId),
    enabled: Boolean(activeDatasetId)
  });
  const jobsQuery = useQuery({ queryKey: queryKeys.ai.finetuneJobs(), queryFn: fetchFinetuneJobs });

  const datasets = useMemo(() => datasetsQuery.data ?? [], [datasetsQuery.data]);
  const jobs = useMemo(() => jobsQuery.data ?? [], [jobsQuery.data]);

  useEffect(() => {
    if (!activeDatasetId && datasets.length > 0) {
      setActiveDatasetId(datasets[0].id);
    }
  }, [datasets, activeDatasetId]);

  const createDsMut = useMutation({
    mutationFn: () => saveFinetuneDataset(dsForm),
    onSuccess: (ds) => {
      toast.success(`数据集「${ds.datasetName}」已创建`);
      setDsModalOpen(false);
      setActiveDatasetId(ds.id);
      void qc.invalidateQueries({ queryKey: ["ai", "ft-datasets"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "创建数据集失败"))
  });

  const addSampleMut = useMutation({
    mutationFn: () => addFinetuneSample({ datasetId: activeDatasetId!, ...sampleForm }),
    onSuccess: () => {
      toast.success("训练样本已录入");
      setSampleModalOpen(false);
      setSampleForm({ instruction: "", inputText: "", outputText: "" });
      void qc.invalidateQueries({ queryKey: ["ai", "ft-samples", activeDatasetId ?? 0] });
      void qc.invalidateQueries({ queryKey: ["ai", "ft-datasets"] });
    }
  });

  const harvestMut = useMutation({
    mutationFn: () => harvestNl2SqlSamples(activeDatasetId!, 15),
    onSuccess: (res) => {
      toast.success(`已从 NL2SQL 历史日志采编 ${res.imported} 条脱敏样本`);
      void qc.invalidateQueries({ queryKey: ["ai", "ft-samples", activeDatasetId ?? 0] });
      void qc.invalidateQueries({ queryKey: ["ai", "ft-datasets"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "自动采编失败"))
  });

  const reviewSampleMut = useMutation({
    mutationFn: ({ id, status }: { id: number; status: "APPROVED" | "REJECTED" }) =>
      reviewFinetuneSample(id, status),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["ai", "ft-samples", activeDatasetId ?? 0] });
      void qc.invalidateQueries({ queryKey: ["ai", "ft-datasets"] });
    }
  });

  const startJobMut = useMutation({
    mutationFn: () => startFinetuneJob({ datasetId: activeDatasetId!, ...jobForm }),
    onSuccess: (job) => {
      toast.success(`微调任务 ${job.jobCode} 已提交`);
      setJobModalOpen(false);
      setTab("jobs");
      void qc.invalidateQueries({ queryKey: queryKeys.ai.finetuneJobs() });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "启动微调失败"))
  });

  const lossOption = useMemo<EChartsOption | null>(() => {
    const latest = jobs[0];
    const curve = latest?.metrics?.lossCurve;
    if (!curve || curve.length === 0) return null;
    return {
      tooltip: { trigger: "axis" },
      grid: { top: 20, left: 42, right: 16, bottom: 28 },
      xAxis: { type: "category", data: curve.map((_, i) => `Step ${i + 1}`) },
      yAxis: { type: "value" },
      series: [
        {
          name: "Train Loss",
          type: "line",
          smooth: true,
          itemStyle: { color: "#1677ff" },
          data: curve
        }
      ]
    };
  }, [jobs]);

  const lossChartRef = useEChart(lossOption);

  const sampleCols: ColumnDef<FinetuneSampleRow, unknown>[] = [
    { accessorKey: "instruction", header: "指令 (Instruction)" },
    { accessorKey: "outputText", header: "期望输出 (Output)" },
    {
      accessorKey: "reviewStatus",
      header: "审核态",
      size: 92,
      meta: { align: "center" },
      cell: ({ row }) => (
        <StatusBadge
          tone={
            row.original.reviewStatus === "APPROVED"
              ? "success"
              : row.original.reviewStatus === "REJECTED"
                ? "danger"
                : "warning"
          }
        >
          {row.original.reviewStatus}
        </StatusBadge>
      )
    },
    {
      id: "ops",
      header: "质检",
      size: 96,
      meta: { align: "right" },
      cell: ({ row }) => (
        <div className="inline-flex gap-1">
          <Button
            variant="ghost"
            size="iconSm"
            onClick={() => reviewSampleMut.mutate({ id: row.original.id, status: "APPROVED" })}
            title="通过"
          >
            <Check className="h-3.5 w-3.5 text-success" />
          </Button>
          <Button
            variant="ghost"
            size="iconSm"
            onClick={() => reviewSampleMut.mutate({ id: row.original.id, status: "REJECTED" })}
            title="驳回"
          >
            <X className="h-3.5 w-3.5 text-danger" />
          </Button>
        </div>
      )
    }
  ];

  const jobCols: ColumnDef<FinetuneJobRow, unknown>[] = [
    {
      accessorKey: "jobName",
      header: "微调任务",
      cell: ({ row }) => (
        <div>
          <div className="font-medium text-fg">{row.original.jobName}</div>
          <div className="font-mono text-[11px] text-fg-muted">{row.original.jobCode} · {row.original.baseModel}</div>
        </div>
      )
    },
    { accessorKey: "tuningMethod", header: "方法", size: 90, meta: { align: "center" } },
    {
      id: "acc",
      header: "评测准确率 (微调 / 基线)",
      size: 168,
      meta: { align: "center" },
      cell: ({ row }) => (
        <span className="tabular-nums text-xs font-medium text-success">
          {(Number(row.original.evalAccuracy ?? 0) * 100).toFixed(1)}% / {(Number(row.original.baselineAccuracy ?? 0) * 100).toFixed(1)}%
        </span>
      )
    },
    {
      accessorKey: "status",
      header: "状态",
      size: 98,
      meta: { align: "center" },
      cell: ({ row }) => (
        <StatusBadge tone={row.original.status === "SUCCEEDED" ? "success" : "primary"}>
          {row.original.status} ({row.original.progressPercent}%)
        </StatusBadge>
      )
    }
  ];

  return (
    <ControlSurface
      title="模型微调与评测工坊"
      actions={
        <SegmentedTabs
          value={tab}
          onChange={setTab}
          options={[
            { value: "datasets", label: "SFT 样本数据集", badge: datasets.length },
            { value: "jobs", label: "LoRA 微调任务与曲线", badge: jobs.length }
          ]}
        />
      }
    >
      <div className="flex flex-col gap-4">
        <KpiStrip
          columns={4}
          items={[
            { label: "微调数据集", value: datasets.length, tone: "brand" },
            { label: "当前集样本数", value: samplesQuery.data?.length ?? 0 },
            { label: "微调训练任务", value: jobs.length },
            {
              label: "最新模型准确率",
              value: jobs[0] ? `${(Number(jobs[0].evalAccuracy ?? 0) * 100).toFixed(1)}%` : "-",
              tone: "success"
            }
          ]}
        />

        {tab === "datasets" ? (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[250px_minmax(0,1fr)] items-start">
            <SurfaceCard padding="sm" className="flex flex-col gap-2">
              <div className="flex items-center justify-between px-1">
                <span className="text-[13px] font-semibold text-fg">数据集 ({datasets.length})</span>
                <Button variant="soft" size="xs" onClick={() => setDsModalOpen(true)}>
                  <Plus className="h-3 w-3" />
                  新建
                </Button>
              </div>
              {datasets.map((ds) => (
                <button
                  key={ds.id}
                  type="button"
                  onClick={() => setActiveDatasetId(ds.id)}
                  className={`flex flex-col gap-0.5 rounded-lg border px-3 py-2 text-left cursor-pointer ${
                    ds.id === activeDatasetId
                      ? "border-brand-border bg-brand-soft"
                      : "border-transparent hover:bg-surface-subtle"
                  }`}
                >
                  <span className="truncate text-xs font-semibold text-fg">{ds.datasetName}</span>
                  <span className="text-[11px] text-fg-muted">
                    {ds.taskType} · 已过审 {ds.approvedCount}/{ds.sampleCount}
                  </span>
                </button>
              ))}
            </SurfaceCard>

            <SurfaceCard>
              <ProDataTable
                tableId="ai-finetune-samples"
                data={samplesQuery.data ?? []}
                columns={sampleCols}
                loading={samplesQuery.isLoading}
                enableColumnToggle={false}
                emptyText="当前数据集暂无样本，可自动采编 NL2SQL 日志或手动录入"
                toolbarRight={
                  <>
                    <Button
                      variant="outline"
                      size="xs"
                      disabled={!activeDatasetId}
                      loading={harvestMut.isPending}
                      onClick={() => harvestMut.mutate()}
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      采编 NL2SQL 样本
                    </Button>
                    <Button
                      variant="outline"
                      size="xs"
                      disabled={!activeDatasetId}
                      onClick={() => activeDatasetId && void exportFinetuneJsonl(activeDatasetId)}
                    >
                      <Download className="h-3.5 w-3.5" />
                      导出 JSONL
                    </Button>
                    <Button variant="soft" size="xs" disabled={!activeDatasetId} onClick={() => setSampleModalOpen(true)}>
                      <Plus className="h-3.5 w-3.5" />
                      录入样本
                    </Button>
                    <Button variant="primary" size="xs" disabled={!activeDatasetId} onClick={() => setJobModalOpen(true)}>
                      <Play className="h-3.5 w-3.5" />
                      发起微调
                    </Button>
                  </>
                }
              />
            </SurfaceCard>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {lossOption && (
              <SurfaceCard>
                <div className="mb-2 text-sm font-semibold text-fg">最新训练 Loss 收敛曲线</div>
                <div ref={lossChartRef} className="h-[220px] w-full" />
              </SurfaceCard>
            )}
            <SurfaceCard>
              <ProDataTable
                tableId="ai-finetune-jobs"
                data={jobs}
                columns={jobCols}
                loading={jobsQuery.isLoading}
                enableColumnToggle={false}
                emptyText="尚未发起微调任务"
              />
            </SurfaceCard>
          </div>
        )}
      </div>

      {/* Create Dataset Modal */}
      <ModalDialog
        open={dsModalOpen}
        onOpenChange={setDsModalOpen}
        title="新建微调数据集"
        footer={
          <>
            <Button variant="outline" onClick={() => setDsModalOpen(false)}>取消</Button>
            <Button variant="primary" loading={createDsMut.isPending} onClick={() => createDsMut.mutate()}>创建</Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <Input
            placeholder="数据集名称"
            value={dsForm.datasetName}
            onChange={(e) => setDsForm({ ...dsForm, datasetName: e.target.value })}
          />
          <Select
            value={dsForm.taskType}
            onValueChange={(v) => setDsForm({ ...dsForm, taskType: v })}
            options={[
              { value: "NL2SQL", label: "NL2SQL 语义取数" },
              { value: "RAG_QA", label: "企业知识问答" },
              { value: "CLASSIFICATION", label: "意图分类" }
            ]}
          />
        </div>
      </ModalDialog>

      {/* Add Sample Modal */}
      <ModalDialog
        open={sampleModalOpen}
        onOpenChange={setSampleModalOpen}
        title="录入 SFT 训练样本"
        footer={
          <>
            <Button variant="outline" onClick={() => setSampleModalOpen(false)}>取消</Button>
            <Button variant="primary" loading={addSampleMut.isPending} onClick={() => addSampleMut.mutate()}>保存样本</Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <Textarea
            rows={2}
            placeholder="Instruction（用户提问或指令）"
            value={sampleForm.instruction}
            onChange={(e) => setSampleForm({ ...sampleForm, instruction: e.target.value })}
          />
          <Textarea
            rows={3}
            placeholder="Output（期望标准输出或 SQL）"
            value={sampleForm.outputText}
            onChange={(e) => setSampleForm({ ...sampleForm, outputText: e.target.value })}
          />
        </div>
      </ModalDialog>

      {/* Launch Job Modal */}
      <ModalDialog
        open={jobModalOpen}
        onOpenChange={setJobModalOpen}
        title="发起 LoRA 微调任务"
        footer={
          <>
            <Button variant="outline" onClick={() => setJobModalOpen(false)}>取消</Button>
            <Button variant="primary" loading={startJobMut.isPending} onClick={() => startJobMut.mutate()}>提交训练</Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <Input value={jobForm.jobName} onChange={(e) => setJobForm({ ...jobForm, jobName: e.target.value })} placeholder="任务名称" />
          <Input value={jobForm.baseModel} onChange={(e) => setJobForm({ ...jobForm, baseModel: e.target.value })} placeholder="基座模型" />
          <div className="grid grid-cols-2 gap-3">
            <Input
              type="number"
              value={jobForm.epochs}
              onChange={(e) => setJobForm({ ...jobForm, epochs: Number(e.target.value) || 3 })}
              placeholder="Epochs"
            />
            <Input
              type="number"
              value={jobForm.loraRank}
              onChange={(e) => setJobForm({ ...jobForm, loraRank: Number(e.target.value) || 16 })}
              placeholder="LoRA Rank"
            />
          </div>
        </div>
      </ModalDialog>
    </ControlSurface>
  );
}
