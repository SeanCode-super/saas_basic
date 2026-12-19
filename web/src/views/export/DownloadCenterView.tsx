import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { Check, Download, Play, Plus, RefreshCw, ShieldCheck, Trash2, X } from "lucide-react";
import {
  approveExportTask,
  deleteExportTask,
  deleteExportTemplate,
  deleteReportSchedule,
  downloadExportTask,
  executeSyncExport,
  fetchExportDatasets,
  fetchExportStats,
  fetchExportTasks,
  fetchExportTemplates,
  fetchReportSchedules,
  rejectExportTask,
  saveExportTemplate,
  saveReportSchedule,
  submitAsyncExport,
  triggerReportSchedule,
  type ExportTaskRow,
  type ExportTemplateRow,
  type ReportScheduleRow
} from "@saas-basics/core-sdk/api/export";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import { formatDateTime } from "@saas-basics/shared-domain";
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
  Switch
} from "@saas-basics/ui";
import { useAuthStore } from "@/stores/auth";

type ExportTab = "tasks" | "templates" | "schedules";

const EXPORT_STATUS_LABEL: Record<string, string> = {
  COMPLETED: "已完成",
  RUNNING: "生成中",
  PENDING: "排队中",
  FAILED: "失败",
  PENDING_APPROVAL: "待审批",
  REJECTED: "已驳回",
  CANCELLED: "已取消"
};

const EXPORT_FREQUENCY_LABEL: Record<string, string> = {
  DAILY: "每日",
  WEEKLY: "每周",
  MONTHLY: "每月"
};

function localizeExportStatus(status?: string | null): string {
  if (!status) return "-";
  return EXPORT_STATUS_LABEL[status.trim().toUpperCase()] ?? status;
}

function localizeExportFrequency(freq?: string | null): string {
  if (!freq) return "-";
  return EXPORT_FREQUENCY_LABEL[freq.trim().toUpperCase()] ?? freq;
}

export default function DownloadCenterView() {
  const qc = useQueryClient();
  const canWrite = useAuthStore((s) => s.hasPermission("file:storage:write"));
  const canExport = useAuthStore((s) => s.hasPermission("file:object:query"));
  const [tab, setTab] = useState<ExportTab>("tasks");

  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportForm, setExportForm] = useState({
    taskName: "",
    sourceCode: "",
    exportFormat: "XLSX" as "XLSX" | "CSV" | "PDF" | "HTML_REPORT",
    includeWatermark: true,
    desensitizeEnabled: true,
    async: true
  });

  const [tplModalOpen, setTplModalOpen] = useState(false);
  const [tplForm, setTplForm] = useState({
    templateName: "",
    sourceCode: "",
    defaultFormat: "XLSX",
    includeWatermark: true,
    desensitizeEnabled: true
  });

  const [schedModalOpen, setSchedModalOpen] = useState(false);
  const [schedForm, setSchedForm] = useState({
    scheduleName: "",
    sourceCode: "",
    exportFormat: "XLSX",
    frequency: "DAILY",
    runHour: 8,
    runMinute: 0,
    includeWatermark: true,
    desensitizeEnabled: true
  });

  const statsQ = useQuery({ queryKey: ["export", "stats"], queryFn: fetchExportStats });
  const datasetsQ = useQuery({ queryKey: ["export", "datasets"], queryFn: fetchExportDatasets });
  const tasksQ = useQuery({ queryKey: ["export", "tasks"], queryFn: fetchExportTasks });
  const templatesQ = useQuery({ queryKey: ["export", "templates"], queryFn: () => fetchExportTemplates(), enabled: tab === "templates" });
  const schedulesQ = useQuery({ queryKey: ["export", "schedules"], queryFn: fetchReportSchedules, enabled: tab === "schedules" });

  const createExportMut = useMutation({
    mutationFn: async () => {
      const sourceCode = exportForm.sourceCode || datasetsQ.data?.[0]?.sourceCode || "";
      if (!exportForm.async) {
        return executeSyncExport({ ...exportForm, sourceCode, sourceType: "DATASET" });
      }
      return submitAsyncExport({ ...exportForm, sourceCode, sourceType: "DATASET" });
    },
    onSuccess: () => {
      toast.success(exportForm.async ? "异步导出任务已提交至后台队列" : "导出文件已开始下载");
      setExportModalOpen(false);
      void qc.invalidateQueries({ queryKey: ["export", "tasks"] });
      void qc.invalidateQueries({ queryKey: ["export", "stats"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "提交导出任务失败"))
  });

  const approveMut = useMutation({
    mutationFn: (id: number | string) => approveExportTask(id, "合规审批通过"),
    onSuccess: () => {
      toast.success("已批准该导出任务");
      void qc.invalidateQueries({ queryKey: ["export", "tasks"] });
      void qc.invalidateQueries({ queryKey: ["export", "stats"] });
    }
  });

  const rejectMut = useMutation({
    mutationFn: (id: number | string) => rejectExportTask(id, "合规驳回"),
    onSuccess: () => {
      toast.success("已驳回该导出任务");
      void qc.invalidateQueries({ queryKey: ["export", "tasks"] });
      void qc.invalidateQueries({ queryKey: ["export", "stats"] });
    }
  });

  const deleteTaskMut = useMutation({
    mutationFn: (id: number | string) => deleteExportTask(id),
    onSuccess: () => {
      toast.success("导出记录已删除");
      void qc.invalidateQueries({ queryKey: ["export", "tasks"] });
    }
  });

  const saveTplMut = useMutation({
    mutationFn: () =>
      saveExportTemplate({
        ...tplForm,
        sourceCode: tplForm.sourceCode || datasetsQ.data?.[0]?.sourceCode || "",
        fields: []
      }),
    onSuccess: () => {
      toast.success("导出模板已保存");
      setTplModalOpen(false);
      void qc.invalidateQueries({ queryKey: ["export", "templates"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "保存模板失败"))
  });

  const saveSchedMut = useMutation({
    mutationFn: () =>
      saveReportSchedule({
        ...schedForm,
        sourceCode: schedForm.sourceCode || datasetsQ.data?.[0]?.sourceCode || ""
      }),
    onSuccess: () => {
      toast.success("定时报表任务已创建");
      setSchedModalOpen(false);
      void qc.invalidateQueries({ queryKey: ["export", "schedules"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "保存定时报表失败"))
  });

  const triggerSchedMut = useMutation({
    mutationFn: (id: number) => triggerReportSchedule(id),
    onSuccess: () => {
      toast.success("已立即触发生成一份报表快照");
      void qc.invalidateQueries({ queryKey: ["export", "tasks"] });
    }
  });

  const taskCols: ColumnDef<ExportTaskRow, unknown>[] = [
    {
      accessorKey: "taskName",
      header: "导出任务 / 溯源码",
      cell: ({ row }) => (
        <div>
          <div className="font-medium text-fg">{row.original.taskName}</div>
          <div className="font-mono text-[11px] text-fg-muted">
            {row.original.taskNo} · {row.original.sourceCode}
          </div>
        </div>
      )
    },
    {
      accessorKey: "exportFormat",
      header: "格式",
      size: 92,
      meta: { align: "center" },
      cell: ({ row }) => <StatusBadge tone="neutral">{row.original.exportFormat}</StatusBadge>
    },
    {
      id: "compliance",
      header: "安全治理",
      size: 132,
      cell: ({ row }) => (
        <div className="flex flex-wrap gap-1">
          {row.original.desensitized && (
            <StatusBadge tone="success">
              <ShieldCheck className="h-3 w-3" />
              脱敏
            </StatusBadge>
          )}
          {row.original.watermarkText && <StatusBadge tone="primary">水印</StatusBadge>}
        </div>
      )
    },
    {
      accessorKey: "totalRows",
      header: "行数",
      size: 84,
      meta: { align: "right" },
      cell: ({ row }) => <span className="tabular-nums text-xs">{Number(row.original.totalRows ?? 0).toLocaleString()}</span>
    },
    {
      accessorKey: "status",
      header: "状态",
      size: 112,
      meta: { align: "center" },
      cell: ({ row }) => (
        <StatusBadge
          tone={
            row.original.status === "COMPLETED"
              ? "success"
              : row.original.status === "FAILED" || row.original.status === "REJECTED"
                ? "danger"
                : "warning"
          }
        >
          {localizeExportStatus(row.original.status)}
        </StatusBadge>
      )
    },
    {
      accessorKey: "createdAt",
      header: "创建时间",
      size: 150,
      cell: ({ row }) => <span className="tabular-nums text-xs text-fg-muted">{formatDateTime(row.original.createdAt)}</span>
    },
    {
      id: "ops",
      header: "操作",
      size: 148,
      meta: { align: "right" },
      cell: ({ row }) => (
        <div className="inline-flex gap-1">
          {canWrite && row.original.status === "PENDING_APPROVAL" && (
            <>
              <Button variant="ghost" size="iconSm" onClick={() => approveMut.mutate(row.original.id)} title="批准">
                <Check className="h-3.5 w-3.5 text-success" />
              </Button>
              <Button variant="ghost" size="iconSm" onClick={() => rejectMut.mutate(row.original.id)} title="驳回">
                <X className="h-3.5 w-3.5 text-danger" />
              </Button>
            </>
          )}
          {canExport && row.original.status === "COMPLETED" && (
            <Button
              variant="soft"
              size="xs"
              onClick={() => void downloadExportTask(row.original.id, `${row.original.taskName}.xlsx`)}
            >
              <Download className="h-3 w-3" />
              下载
            </Button>
          )}
          {canWrite && (
            <Button variant="ghost" size="iconSm" onClick={() => deleteTaskMut.mutate(row.original.id)} title="删除">
              <Trash2 className="h-3.5 w-3.5 text-danger" />
            </Button>
          )}
        </div>
      )
    }
  ];

  const tplCols: ColumnDef<ExportTemplateRow, unknown>[] = [
    { accessorKey: "templateName", header: "模板名称" },
    { accessorKey: "sourceCode", header: "数据集", size: 150, cell: ({ row }) => <span className="font-mono text-xs">{row.original.sourceCode}</span> },
    { accessorKey: "defaultFormat", header: "默认格式", size: 100, meta: { align: "center" } },
    {
      id: "ops",
      header: "操作",
      size: 76,
      meta: { align: "right" },
      cell: ({ row }) =>
        canWrite ? (
          <Button
            variant="ghost"
            size="iconSm"
            onClick={() =>
              void deleteExportTemplate(row.original.id).then(() => {
                toast.success("模板已删除");
                void qc.invalidateQueries({ queryKey: ["export", "templates"] });
              })
            }
          >
            <Trash2 className="h-3.5 w-3.5 text-danger" />
          </Button>
        ) : (
          <span className="text-xs text-fg-muted">只读</span>
        )
    }
  ];

  const schedCols: ColumnDef<ReportScheduleRow, unknown>[] = [
    { accessorKey: "scheduleName", header: "订阅报表名称" },
    { accessorKey: "sourceCode", header: "数据集", size: 145 },
    {
      accessorKey: "frequency",
      header: "频率",
      size: 96,
      meta: { align: "center" },
      cell: ({ row }) => <span>{localizeExportFrequency(row.original.frequency)}</span>
    },
    { accessorKey: "nextRunAt", header: "下次生成", size: 155, cell: ({ row }) => <span className="tabular-nums text-xs text-fg-muted">{formatDateTime(row.original.nextRunAt)}</span> },
    {
      id: "ops",
      header: "操作",
      size: 132,
      meta: { align: "right" },
      cell: ({ row }) =>
        canWrite ? (
          <div className="inline-flex gap-1">
            <Button variant="soft" size="xs" onClick={() => triggerSchedMut.mutate(row.original.id)}>
              <Play className="h-3 w-3" />
              立即跑
            </Button>
            <Button
              variant="ghost"
              size="iconSm"
              onClick={() =>
                void deleteReportSchedule(row.original.id).then(() => {
                  toast.success("定时任务已删除");
                  void qc.invalidateQueries({ queryKey: ["export", "schedules"] });
                })
              }
            >
              <Trash2 className="h-3.5 w-3.5 text-danger" />
            </Button>
          </div>
        ) : (
          <span className="text-xs text-fg-muted">只读</span>
        )
    }
  ];

  const datasetOptions = (datasetsQ.data ?? []).map((d) => ({ value: d.sourceCode, label: `${d.sourceName} (${d.sourceCode})` }));

  return (
    <ControlSurface
      title="数据导出与合规下载中心"
      actions={
        <SegmentedTabs
          value={tab}
          onChange={setTab}
          options={[
            { value: "tasks", label: "导出任务", badge: tasksQ.data?.length ?? 0 },
            { value: "templates", label: "导出模板" },
            { value: "schedules", label: "定时报表订阅" }
          ]}
        />
      }
    >
      <div className="flex flex-col gap-4">
        <KpiStrip
          columns={4}
          items={[
            { label: "累计导出任务", value: Number(statsQ.data?.totalExports ?? 0).toLocaleString(), tone: "brand" },
            { label: "已完成交付", value: Number(statsQ.data?.completedExports ?? 0).toLocaleString(), tone: "success" },
            { label: "待合规审批", value: Number(statsQ.data?.pendingApprovals ?? 0).toLocaleString(), tone: "warning" },
            { label: "累计导出数据行", value: Number(statsQ.data?.totalRowsExported ?? 0).toLocaleString() }
          ]}
        />

        {tab === "tasks" && (
          <SurfaceCard>
            <ProDataTable
              tableId="export-tasks"
              data={tasksQ.data ?? []}
              columns={taskCols}
              loading={tasksQ.isLoading}
              searchPlaceholder="搜索任务名称、编号或数据集..."
              toolbarRight={
                <>
                  <Button variant="outline" size="xs" onClick={() => void tasksQ.refetch()}>
                    <RefreshCw className="h-3.5 w-3.5" />
                    刷新
                  </Button>
                  {canExport && (
                    <Button variant="primary" size="xs" onClick={() => setExportModalOpen(true)}>
                      <Plus className="h-3.5 w-3.5" />
                      发起数据导出
                    </Button>
                  )}
                </>
              }
            />
          </SurfaceCard>
        )}

        {tab === "templates" && (
          <SurfaceCard>
            <ProDataTable
              tableId="export-templates"
              data={templatesQ.data ?? []}
              columns={tplCols}
              loading={templatesQ.isLoading}
              toolbarRight={
                canWrite ? (
                  <Button variant="primary" size="xs" onClick={() => setTplModalOpen(true)}>
                    <Plus className="h-3.5 w-3.5" />
                    新建模板
                  </Button>
                ) : undefined
              }
            />
          </SurfaceCard>
        )}

        {tab === "schedules" && (
          <SurfaceCard>
            <ProDataTable
              tableId="export-schedules"
              data={schedulesQ.data ?? []}
              columns={schedCols}
              loading={schedulesQ.isLoading}
              toolbarRight={
                canWrite ? (
                  <Button variant="primary" size="xs" onClick={() => setSchedModalOpen(true)}>
                    <Plus className="h-3.5 w-3.5" />
                    新建定时订阅
                  </Button>
                ) : undefined
              }
            />
          </SurfaceCard>
        )}
      </div>

      <ModalDialog
        open={exportModalOpen}
        onOpenChange={setExportModalOpen}
        title="发起企业级安全数据导出"
        footer={
          <>
            <Button variant="outline" onClick={() => setExportModalOpen(false)}>取消</Button>
            <Button variant="primary" loading={createExportMut.isPending} onClick={() => createExportMut.mutate()}>
              立即导出
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <Input value={exportForm.taskName} onChange={(e) => setExportForm({ ...exportForm, taskName: e.target.value })} placeholder="导出任务名称" />
          <Select
            value={exportForm.sourceCode || datasetOptions[0]?.value || ""}
            onValueChange={(v) => setExportForm({ ...exportForm, sourceCode: v })}
            options={datasetOptions}
            placeholder="选择业务数据集"
          />
          <Select
            value={exportForm.exportFormat}
            onValueChange={(v) => setExportForm({ ...exportForm, exportFormat: v as "XLSX" | "CSV" | "PDF" | "HTML_REPORT" })}
            options={[
              { value: "XLSX", label: "Excel (.xlsx)" },
              { value: "CSV", label: "CSV (.csv)" },
              { value: "PDF", label: "PDF 报表 (.pdf)" },
              { value: "HTML_REPORT", label: "HTML 交互报告" }
            ]}
          />
          <div className="grid grid-cols-3 gap-2 text-xs">
            <div className="flex items-center justify-between rounded-lg border border-line px-2.5 py-2">
              <span>数字水印</span>
              <Switch checked={exportForm.includeWatermark} onCheckedChange={(v) => setExportForm({ ...exportForm, includeWatermark: v })} />
            </div>
            <div className="flex items-center justify-between rounded-lg border border-line px-2.5 py-2">
              <span>敏感脱敏</span>
              <Switch checked={exportForm.desensitizeEnabled} onCheckedChange={(v) => setExportForm({ ...exportForm, desensitizeEnabled: v })} />
            </div>
            <div className="flex items-center justify-between rounded-lg border border-line px-2.5 py-2">
              <span>异步队列</span>
              <Switch checked={exportForm.async} onCheckedChange={(v) => setExportForm({ ...exportForm, async: v })} />
            </div>
          </div>
        </div>
      </ModalDialog>

      <ModalDialog
        open={tplModalOpen}
        onOpenChange={setTplModalOpen}
        title="新建导出模板"
        footer={
          <>
            <Button variant="outline" onClick={() => setTplModalOpen(false)}>取消</Button>
            <Button variant="primary" loading={saveTplMut.isPending} onClick={() => saveTplMut.mutate()}>保存模板</Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <Input value={tplForm.templateName} onChange={(e) => setTplForm({ ...tplForm, templateName: e.target.value })} placeholder="模板名称" />
          <Select
            value={tplForm.sourceCode || datasetOptions[0]?.value || ""}
            onValueChange={(v) => setTplForm({ ...tplForm, sourceCode: v })}
            options={datasetOptions}
          />
        </div>
      </ModalDialog>

      <ModalDialog
        open={schedModalOpen}
        onOpenChange={setSchedModalOpen}
        title="新建定时报表订阅"
        footer={
          <>
            <Button variant="outline" onClick={() => setSchedModalOpen(false)}>取消</Button>
            <Button variant="primary" loading={saveSchedMut.isPending} onClick={() => saveSchedMut.mutate()}>创建订阅</Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <Input value={schedForm.scheduleName} onChange={(e) => setSchedForm({ ...schedForm, scheduleName: e.target.value })} placeholder="订阅名称" />
          <Select
            value={schedForm.sourceCode || datasetOptions[0]?.value || ""}
            onValueChange={(v) => setSchedForm({ ...schedForm, sourceCode: v })}
            options={datasetOptions}
          />
          <Select
            value={schedForm.frequency}
            onValueChange={(v) => setSchedForm({ ...schedForm, frequency: v })}
            options={[
              { value: "DAILY", label: "每日自动生成" },
              { value: "WEEKLY", label: "每周自动生成" },
              { value: "MONTHLY", label: "每月自动生成" }
            ]}
          />
        </div>
      </ModalDialog>
    </ControlSurface>
  );
}
