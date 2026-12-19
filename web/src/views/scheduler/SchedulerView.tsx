import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, Pencil, Play, Plus, RefreshCw, RotateCcw } from "lucide-react";
import {
  createSchedulerAlarm,
  createSchedulerJob,
  fetchSchedulerAlarms,
  fetchSchedulerJobs,
  fetchSchedulerLogsPage,
  retrySchedulerJob,
  triggerSchedulerJob,
  updateSchedulerAlarm,
  updateSchedulerJob,
  updateSchedulerJobStatus,
  type SchedulerJobAlarmRow,
  type SchedulerJobLogRow,
  type SchedulerJobRow
} from "@saas-basics/core-sdk/api/scheduler";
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

export type SchedulerTabKey = "overview" | "pipeline" | "strategy" | "log" | "alarm";

const SCHEDULER_JOB_TYPE_LABEL: Record<string, string> = {
  JAVA: "Java 任务",
  BEAN: "Bean 任务",
  HTTP: "HTTP 回调",
  SHELL: "Shell 脚本",
  CRON: "定时任务",
  FIXED_RATE: "固定频率",
  DAG: "编排任务"
};

const SCHEDULER_RUN_STATUS_LABEL: Record<string, string> = {
  SUCCESS: "成功",
  SUCCEEDED: "成功",
  FAILED: "失败",
  FAIL: "失败",
  ERROR: "异常",
  RUNNING: "运行中",
  PENDING: "等待中",
  TIMEOUT: "超时",
  CANCELLED: "已取消"
};

const SCHEDULER_CHANNEL_LABEL: Record<string, string> = {
  WEBHOOK: "Webhook 回调",
  INBOX: "站内通知",
  MAIL: "邮件通知",
  EMAIL: "邮件通知",
  SMS: "短信通知",
  DINGTALK: "钉钉通知",
  WECOM: "企业微信"
};

const SCHEDULER_TRIGGER_RULE_LABEL: Record<string, string> = {
  ON_FAILURE: "失败告警",
  ON_TIMEOUT: "超时告警",
  ON_RETRY_EXHAUSTED: "重试耗尽告警",
  ON_SUCCESS: "成功通知",
  ALWAYS: "每次执行告警"
};

function localizeSchedulerEnum(map: Record<string, string>, raw?: string | null): string {
  if (!raw) return "-";
  return map[raw.trim().toUpperCase()] ?? raw;
}

export function SchedulerView({ initialTab = "overview" }: { initialTab?: SchedulerTabKey }) {
  const qc = useQueryClient();
  const tenantId = useAuthStore((s) => s.currentUser?.tenantId ?? 1);
  const canWrite = useAuthStore((s) => s.hasPermission("scheduler:job:write"));
  const [tab, setTab] = useState<SchedulerTabKey>(initialTab);
  const [logPage, setLogPage] = useState(1);
  const LOG_PAGE_SIZE = 20;
  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const [jobModalOpen, setJobModalOpen] = useState(false);
  const [editingJob, setEditingJob] = useState<SchedulerJobRow | null>(null);
  const [jobForm, setJobForm] = useState({
    code: "",
    name: "",
    jobType: "CRON",
    executorId: 1,
    handlerName: "",
    status: "ENABLED",
    remark: ""
  });

  const [alarmModalOpen, setAlarmModalOpen] = useState(false);
  const [editingAlarm, setEditingAlarm] = useState<SchedulerJobAlarmRow | null>(null);
  const [alarmForm, setAlarmForm] = useState({
    jobId: 0,
    alarmCode: "",
    alarmName: "",
    channelType: "INBOX",
    triggerRule: "ON_FAILURE",
    silenceMinutes: 15,
    status: "ENABLED",
    remark: ""
  });

  const jobsQ = useQuery({ queryKey: ["scheduler", "jobs"], queryFn: fetchSchedulerJobs });
  const logsQ = useQuery({
    queryKey: ["scheduler", "logs", "page", logPage, LOG_PAGE_SIZE],
    queryFn: () => fetchSchedulerLogsPage({ page: logPage, size: LOG_PAGE_SIZE }),
    enabled: tab === "log"
  });
  const alarmsQ = useQuery({ queryKey: ["scheduler", "alarms"], queryFn: fetchSchedulerAlarms });

  const saveJobMut = useMutation({
    mutationFn: () => {
      const payload = { tenantId, ...jobForm };
      return editingJob ? updateSchedulerJob(editingJob.id, payload) : createSchedulerJob(payload);
    },
    onSuccess: () => {
      toast.success(editingJob ? "调度任务已更新" : "调度任务已创建");
      setJobModalOpen(false);
      void qc.invalidateQueries({ queryKey: ["scheduler", "jobs"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "保存任务失败"))
  });

  const toggleJobMut = useMutation({
    mutationFn: (row: SchedulerJobRow) =>
      updateSchedulerJobStatus(row.id, {
        tenantId,
        status: row.status === "ENABLED" ? "PAUSED" : "ENABLED"
      }),
    onSuccess: () => {
      toast.success("任务状态已更新");
      void qc.invalidateQueries({ queryKey: ["scheduler", "jobs"] });
    }
  });

  const triggerMut = useMutation({
    mutationFn: (id: number) => triggerSchedulerJob(id, { tenantId, remark: "手动触发执行" }),
    onSuccess: (log) => {
      toast.success(`任务已触发，执行号：${log.executionNo}`);
      void qc.invalidateQueries({ queryKey: ["scheduler", "logs"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "触发失败"))
  });

  const retryMut = useMutation({
    mutationFn: (id: number) => retrySchedulerJob(id, { tenantId, remark: "手工补偿重试" }),
    onSuccess: () => {
      toast.success("补偿重试已下发");
      void qc.invalidateQueries({ queryKey: ["scheduler", "logs"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "重试失败"))
  });

  const saveAlarmMut = useMutation({
    mutationFn: () => {
      const payload = {
        tenantId,
        ...alarmForm,
        jobId: alarmForm.jobId || jobsQ.data?.[0]?.id || 1
      };
      return editingAlarm ? updateSchedulerAlarm(editingAlarm.id, payload) : createSchedulerAlarm(payload);
    },
    onSuccess: () => {
      toast.success("调度告警规则已保存");
      setAlarmModalOpen(false);
      void qc.invalidateQueries({ queryKey: ["scheduler", "alarms"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "保存告警规则失败"))
  });

  const jobs = jobsQ.data ?? [];
  const logPageData = logsQ.data;
  const logs = logPageData?.records ?? [];
  const logTotal = logPageData?.total ?? 0;
  const hasMoreLogs = Boolean(logPageData?.hasMore);
  const alarms = alarmsQ.data ?? [];

  const jobCols: ColumnDef<SchedulerJobRow, unknown>[] = [
    {
      accessorKey: "name",
      header: "任务名称 / 编码",
      cell: ({ row }) => (
        <div>
          <div className="font-medium text-fg">{row.original.name}</div>
          <div className="font-mono text-[11px] text-fg-muted">{row.original.code}</div>
        </div>
      )
    },
    {
      accessorKey: "jobType",
      header: "调度类型",
      size: 108,
      cell: ({ row }) => (
        <StatusBadge tone="primary">
          {localizeSchedulerEnum(SCHEDULER_JOB_TYPE_LABEL, row.original.jobType)}
        </StatusBadge>
      )
    },
    { accessorKey: "handlerName", header: "执行器 Bean", cell: ({ row }) => <span className="font-mono text-xs text-fg-secondary">{row.original.handlerName}</span> },
    {
      accessorKey: "status",
      header: "启停",
      size: 76,
      meta: { align: "center" },
      cell: ({ row }) => (
        <Switch
          checked={row.original.status === "ENABLED"}
          disabled={!canWrite}
          onCheckedChange={() => toggleJobMut.mutate(row.original)}
        />
      )
    },
    {
      id: "ops",
      header: "操作",
      size: 168,
      meta: { align: "right" },
      cell: ({ row }) =>
        canWrite ? (
          <div className="inline-flex gap-1">
            <Button variant="soft" size="xs" onClick={() => triggerMut.mutate(row.original.id)}>
              <Play className="h-3 w-3" />
              触发
            </Button>
            <Button variant="outline" size="xs" onClick={() => retryMut.mutate(row.original.id)}>
              <RotateCcw className="h-3 w-3" />
              重试
            </Button>
            <Button
              variant="ghost"
              size="iconSm"
              onClick={() => {
                setEditingJob(row.original);
                setJobForm({
                  code: row.original.code,
                  name: row.original.name,
                  jobType: row.original.jobType,
                  executorId: row.original.executorId,
                  handlerName: row.original.handlerName,
                  status: row.original.status,
                  remark: row.original.remark || ""
                });
                setJobModalOpen(true);
              }}
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
          </div>
        ) : (
          <span className="text-xs text-fg-muted">只读</span>
        )
    }
  ];

  const logCols: ColumnDef<SchedulerJobLogRow, unknown>[] = [
    { accessorKey: "executionNo", header: "执行批次号", cell: ({ row }) => <span className="font-mono text-xs font-medium">{row.original.executionNo}</span> },
    { accessorKey: "jobId", header: "任务 ID", size: 84 },
    {
      accessorKey: "runStatus",
      header: "执行状态",
      size: 108,
      meta: { align: "center" },
      cell: ({ row }) => (
        <StatusBadge tone={row.original.success ? "success" : "danger"}>
          {localizeSchedulerEnum(SCHEDULER_RUN_STATUS_LABEL, row.original.runStatus)}
        </StatusBadge>
      )
    },
    { accessorKey: "retryCount", header: "重试次", size: 78, meta: { align: "right" } },
    { accessorKey: "startedAt", header: "开始时间", size: 155, cell: ({ row }) => <span className="tabular-nums text-xs text-fg-muted">{formatDateTime(row.original.startedAt)}</span> },
    {
      accessorKey: "errorMessage",
      header: "执行摘要 / 异常",
      cell: ({ row }) => (
        <span
          className={`block max-w-[260px] truncate text-xs ${row.original.success ? "text-fg-secondary" : "text-danger"}`}
          title={row.original.errorMessage || ""}
        >
          {row.original.errorMessage || "-"}
        </span>
      )
    }
  ];

  const alarmCols: ColumnDef<SchedulerJobAlarmRow, unknown>[] = [
    {
      accessorKey: "alarmName",
      header: "告警名称 / 编码",
      cell: ({ row }) => (
        <div>
          <div className="font-medium text-fg">{row.original.alarmName}</div>
          <div className="font-mono text-[11px] text-fg-muted">{row.original.alarmCode}</div>
        </div>
      )
    },
    {
      accessorKey: "channelType",
      header: "通道",
      size: 120,
      cell: ({ row }) => (
        <StatusBadge tone="primary">
          {localizeSchedulerEnum(SCHEDULER_CHANNEL_LABEL, row.original.channelType)}
        </StatusBadge>
      )
    },
    {
      accessorKey: "triggerRule",
      header: "触发规则",
      size: 130,
      cell: ({ row }) => (
        <span className="text-xs text-fg-secondary">
          {localizeSchedulerEnum(SCHEDULER_TRIGGER_RULE_LABEL, row.original.triggerRule)}
        </span>
      )
    },
    { accessorKey: "silenceMinutes", header: "静默(分)", size: 90, meta: { align: "right" } },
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
            onClick={() => {
              setEditingAlarm(row.original);
              setAlarmForm({
                jobId: row.original.jobId,
                alarmCode: row.original.alarmCode,
                alarmName: row.original.alarmName,
                channelType: row.original.channelType,
                triggerRule: row.original.triggerRule,
                silenceMinutes: row.original.silenceMinutes,
                status: row.original.status,
                remark: row.original.remark || ""
              });
              setAlarmModalOpen(true);
            }}
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
        ) : (
          <span className="text-xs text-fg-muted">只读</span>
        )
    }
  ];

  const successLogs = logs.filter((l) => l.success).length;

  return (
    <ControlSurface
      title="分布式任务调度中心"
      actions={
        <SegmentedTabs
          value={tab}
          onChange={setTab}
          options={[
            { value: "overview", label: "总览" },
            { value: "pipeline", label: "调度任务", badge: jobs.length },
            { value: "log", label: "执行日志", badge: logPageData ? logTotal : undefined },
            { value: "alarm", label: "告警策略", badge: alarms.length }
          ]}
        />
      }
    >
      <div className="flex flex-col gap-4">
        <KpiStrip
          columns={4}
          items={[
            { label: "托管调度任务", value: jobs.length, tone: "brand" },
            { label: "运行中任务", value: jobs.filter((j) => j.status === "ENABLED").length, tone: "success" },
            {
              label: "近期执行成功率",
              value: logPageData
                ? logs.length > 0
                  ? `${Math.round((successLogs / logs.length) * 100)}%`
                  : "100%"
                : "--",
              hint: logPageData ? `当前页 ${logs.length} / 共 ${logTotal.toLocaleString()} 条` : "切换至执行日志按页加载"
            },
            { label: "配置告警规则", value: alarms.length, tone: "warning" }
          ]}
        />

        {(tab === "overview" || tab === "pipeline" || tab === "strategy") && (
          <SurfaceCard>
            <ProDataTable
              tableId="scheduler-jobs"
              data={jobs}
              columns={jobCols}
              loading={jobsQ.isLoading}
              searchPlaceholder="搜索任务名称、编码或执行器..."
              toolbarRight={
                <>
                  <Button variant="outline" size="xs" onClick={() => void jobsQ.refetch()}>
                    <RefreshCw className="h-3.5 w-3.5" />
                    刷新
                  </Button>
                  {canWrite && (
                    <Button
                      variant="primary"
                      size="xs"
                      onClick={() => {
                        setEditingJob(null);
                        setJobForm({ code: "", name: "", jobType: "CRON", executorId: 1, handlerName: "", status: "ENABLED", remark: "" });
                        setJobModalOpen(true);
                      }}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      新建调度任务
                    </Button>
                  )}
                </>
              }
            />
          </SurfaceCard>
        )}

        {tab === "log" && (
          <SurfaceCard>
            <ProDataTable
              tableId="scheduler-logs"
              data={logs}
              columns={logCols}
              pageSize={LOG_PAGE_SIZE}
              loading={logsQ.isLoading}
              searchPlaceholder="搜索执行批次号或异常信息..."
              toolbarRight={
                <Button variant="outline" size="xs" onClick={() => void logsQ.refetch()}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  刷新日志
                </Button>
              }
            />
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line-subtle pt-3 text-xs text-fg-muted">
              <span className="tabular-nums">
                第 <strong className="font-medium text-fg">{logPage}</strong> 页 · 共{" "}
                <strong className="font-medium text-fg">{logTotal.toLocaleString()}</strong> 条
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  variant="outline"
                  size="xs"
                  disabled={logPage <= 1 || logsQ.isFetching}
                  onClick={() => setLogPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  上一页
                </Button>
                <Button
                  variant="outline"
                  size="xs"
                  disabled={!hasMoreLogs || logsQ.isFetching}
                  onClick={() => setLogPage((p) => p + 1)}
                >
                  下一页
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </SurfaceCard>
        )}

        {tab === "alarm" && (
          <SurfaceCard>
            <ProDataTable
              tableId="scheduler-alarms"
              data={alarms}
              columns={alarmCols}
              loading={alarmsQ.isLoading}
              toolbarRight={
                canWrite ? (
                  <Button
                    variant="primary"
                    size="xs"
                    onClick={() => {
                      setEditingAlarm(null);
                      setAlarmForm({
                        jobId: jobs[0]?.id ?? 1,
                        alarmCode: "",
                        alarmName: "",
                        channelType: "INBOX",
                        triggerRule: "ON_FAILURE",
                        silenceMinutes: 15,
                        status: "ENABLED",
                        remark: ""
                      });
                      setAlarmModalOpen(true);
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    新建告警策略
                  </Button>
                ) : undefined
              }
            />
          </SurfaceCard>
        )}
      </div>

      <ModalDialog
        open={jobModalOpen}
        onOpenChange={setJobModalOpen}
        title={editingJob ? "编辑调度任务" : "新建调度任务"}
        footer={
          <>
            <Button variant="outline" onClick={() => setJobModalOpen(false)}>取消</Button>
            <Button variant="primary" loading={saveJobMut.isPending} onClick={() => saveJobMut.mutate()}>保存</Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Input value={jobForm.code} disabled={Boolean(editingJob)} onChange={(e) => setJobForm({ ...jobForm, code: e.target.value })} placeholder="任务编码" />
            <Input value={jobForm.name} onChange={(e) => setJobForm({ ...jobForm, name: e.target.value })} placeholder="任务名称" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Select
              value={jobForm.jobType}
              onValueChange={(v) => setJobForm({ ...jobForm, jobType: v })}
              options={[
                { value: "CRON", label: "CRON 定时任务" },
                { value: "FIXED_RATE", label: "固定频率" },
                { value: "DAG", label: "工作流编排" }
              ]}
            />
            <Input value={jobForm.handlerName} onChange={(e) => setJobForm({ ...jobForm, handlerName: e.target.value })} placeholder="Handler Bean 名称" />
          </div>
          <Input value={jobForm.remark} onChange={(e) => setJobForm({ ...jobForm, remark: e.target.value })} placeholder="备注说明" />
        </div>
      </ModalDialog>

      <ModalDialog
        open={alarmModalOpen}
        onOpenChange={setAlarmModalOpen}
        title={editingAlarm ? "编辑告警策略" : "新建告警策略"}
        footer={
          <>
            <Button variant="outline" onClick={() => setAlarmModalOpen(false)}>取消</Button>
            <Button variant="primary" loading={saveAlarmMut.isPending} onClick={() => saveAlarmMut.mutate()}>保存</Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Input value={alarmForm.alarmCode} disabled={Boolean(editingAlarm)} onChange={(e) => setAlarmForm({ ...alarmForm, alarmCode: e.target.value })} placeholder="告警编码" />
            <Input value={alarmForm.alarmName} onChange={(e) => setAlarmForm({ ...alarmForm, alarmName: e.target.value })} placeholder="告警名称" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Select
              value={alarmForm.channelType}
              onValueChange={(v) => setAlarmForm({ ...alarmForm, channelType: v })}
              options={[
                { value: "INBOX", label: "站内通知" },
                { value: "MAIL", label: "邮件通知" },
                { value: "WEBHOOK", label: "群机器人 Webhook" }
              ]}
            />
            <Input type="number" value={alarmForm.silenceMinutes} onChange={(e) => setAlarmForm({ ...alarmForm, silenceMinutes: Number(e.target.value) || 15 })} placeholder="静默分钟" />
          </div>
        </div>
      </ModalDialog>
    </ControlSurface>
  );
}

export default SchedulerView;
