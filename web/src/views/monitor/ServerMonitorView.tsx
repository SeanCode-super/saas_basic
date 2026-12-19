import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import type { EChartsOption } from "echarts";
import { toast } from "sonner";
import { Activity, Bell, Check, Cpu, Pencil, Play, Plus, RefreshCw, Trash2 } from "lucide-react";
import {
  acknowledgeAlertEvent,
  createAlertRule,
  deleteAlertRule,
  evaluateAlertRules,
  fetchAlertEvents,
  fetchAlertRules,
  fetchServerApiStats,
  fetchServerMonitor,
  fetchServerTelemetry,
  fetchThreadDump,
  testAlarmWebhook,
  updateAlertRule,
  type AlertEventItem,
  type AlertRuleItem,
  type ThreadDumpItem
} from "@saas-basics/core-sdk/api/server-monitor";
import type { ApiEndpointStatView } from "@saas-basics/core-sdk/api/system";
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
import { useEChart } from "@/app/useEChart";

type MonitorTab = "infra" | "apm" | "threads" | "alerts";

function fmtGb(bytes?: number | null): string {
  return `${(Number(bytes ?? 0) / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

const MONITOR_METRIC_LABEL: Record<string, string> = {
  API_P99_MS: "接口 P99 耗时",
  API_P95_MS: "接口 P95 耗时",
  TRANSPORT_REJECTED: "传输安全拦截",
  JVM_HEAP_PERCENT: "JVM 堆内存占比",
  JVM_HEAP_USAGE: "JVM 堆内存占比",
  CPU_PERCENT: "CPU 占比",
  CPU_USAGE: "CPU 占比",
  DB_POOL_ACTIVE: "数据库连接池",
  DB_POOL_USAGE: "数据库连接池",
  MEMORY_PERCENT: "物理内存占比",
  MEMORY_USAGE: "物理内存占比",
  ERROR_RATE: "HTTP 错误率",
  HTTP_ERROR_RATE: "HTTP 错误率",
  RATE_LIMIT_REJECTED: "限流拦截数",
  THREAD_COUNT: "活跃线程数"
};

const MONITOR_OP_SYMBOL: Record<string, string> = {
  GTE: "≥",
  GT: ">",
  LTE: "≤",
  LT: "<",
  EQ: "=",
  NEQ: "≠"
};

const MONITOR_SEVERITY_META: Record<string, { label: string; tone: "danger" | "warning" | "primary" | "neutral" }> = {
  CRITICAL: { label: "严重", tone: "danger" },
  HIGH: { label: "高危", tone: "danger" },
  WARNING: { label: "警告", tone: "warning" },
  WARN: { label: "警告", tone: "warning" },
  MEDIUM: { label: "中危", tone: "warning" },
  LOW: { label: "提示", tone: "primary" },
  INFO: { label: "提示", tone: "primary" }
};

const THREAD_STATE_LABEL: Record<string, string> = {
  RUNNABLE: "运行中",
  WAITING: "等待中",
  TIMED_WAITING: "限时等待",
  BLOCKED: "阻塞",
  NEW: "新建",
  TERMINATED: "已终止"
};

function localizeMetricType(metric?: string | null): string {
  if (!metric) return "-";
  return MONITOR_METRIC_LABEL[metric.trim().toUpperCase()] ?? metric;
}

function localizeComparisonOp(op?: string | null): string {
  if (!op) return "";
  return MONITOR_OP_SYMBOL[op.trim().toUpperCase()] ?? op;
}

function getAlertSeverityMeta(severity?: string | null) {
  const key = (severity || "").trim().toUpperCase();
  return MONITOR_SEVERITY_META[key] ?? { label: severity || "警告", tone: "warning" as const };
}

function localizeThreadState(state?: string | null): string {
  if (!state) return "-";
  return THREAD_STATE_LABEL[state.trim().toUpperCase()] ?? state;
}

function localizeMonitorStatus(status?: string | null): string {
  switch ((status || "").trim().toUpperCase()) {
    case "DATA_AVAILABLE":
    case "UP":
    case "RESPONDING":
      return "运行正常";
    case "HEALTHY":
      return "健康";
    case "DEGRADED":
    case "WARNING":
      return "性能降级";
    case "DOWN":
    case "OFFLINE":
    case "UNHEALTHY":
      return "异常离线";
    default:
      return status || "运行正常";
  }
}

const createDefaultRuleForm = () => ({
  ruleCode: "",
  ruleName: "",
  metricType: "CPU_USAGE",
  comparisonOp: "GTE",
  thresholdValue: 85,
  severity: "HIGH",
  cooldownSeconds: 300,
  notifyChannels: "INBOX",
  enabled: true
});

export default function ServerMonitorView() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<MonitorTab>("infra");
  const [autoRefresh, setAutoRefresh] = useState(false);

  const [ruleModalOpen, setRuleModalOpen] = useState(false);
  const [editingRuleId, setEditingRuleId] = useState<number | null>(null);
  const [ruleForm, setRuleForm] = useState(createDefaultRuleForm);

  const monitorQ = useQuery({
    queryKey: ["monitor", "server"],
    queryFn: fetchServerMonitor,
    refetchInterval: autoRefresh ? 15000 : false
  });
  const telemetryQ = useQuery({
    queryKey: ["monitor", "telemetry"],
    queryFn: fetchServerTelemetry,
    enabled: tab === "apm"
  });
  const apiStatsQ = useQuery({
    queryKey: ["monitor", "api-stats"],
    queryFn: fetchServerApiStats,
    enabled: tab === "apm"
  });
  const threadsQ = useQuery({
    queryKey: ["monitor", "threads"],
    queryFn: fetchThreadDump,
    enabled: tab === "threads"
  });
  const rulesQ = useQuery({
    queryKey: ["monitor", "alert-rules"],
    queryFn: fetchAlertRules,
    enabled: tab === "alerts"
  });
  const eventsQ = useQuery({
    queryKey: ["monitor", "alert-events"],
    queryFn: () => fetchAlertEvents(50),
    enabled: tab === "alerts"
  });

  const testWebhookMut = useMutation({
    mutationFn: testAlarmWebhook,
    onSuccess: (res) => toast.success(`告警通路探测成功 (${res.channel})：${res.status}`),
    onError: (e) => toast.error(extractApiErrorMessage(e, "告警测试失败"))
  });

  const createRuleMut = useMutation({
    mutationFn: () => (editingRuleId ? updateAlertRule(editingRuleId, ruleForm) : createAlertRule(ruleForm)),
    onSuccess: () => {
      toast.success(editingRuleId ? "监控告警规则已更新" : "监控告警规则已创建");
      setRuleModalOpen(false);
      setEditingRuleId(null);
      setRuleForm(createDefaultRuleForm());
      void qc.invalidateQueries({ queryKey: ["monitor", "alert-rules"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "保存规则失败"))
  });

  const evalRulesMut = useMutation({
    mutationFn: () => evaluateAlertRules(true),
    onSuccess: (res) => {
      toast.success(`已评估 ${res.evaluatedRules} 条规则，新触发 ${res.triggeredEvents} 条事件`);
      void qc.invalidateQueries({ queryKey: ["monitor", "alert-events"] });
    }
  });

  const ackMut = useMutation({
    mutationFn: (id: number) => acknowledgeAlertEvent(id),
    onSuccess: () => {
      toast.success("告警事件已确认");
      void qc.invalidateQueries({ queryKey: ["monitor", "alert-events"] });
    }
  });

  const d = monitorQ.data;

  const resourceChartOption = useMemo<EChartsOption | null>(() => {
    if (!d) return null;
    return {
      tooltip: { trigger: "axis" },
      grid: { top: 20, left: 48, right: 20, bottom: 28 },
      xAxis: {
        type: "category",
        data: ["CPU 占用", "物理内存", "JVM 堆内存", "HikariCP 连接池"],
        axisLabel: { interval: 0 }
      },
      yAxis: { type: "value", max: 100, axisLabel: { formatter: "{value}%" } },
      series: [
        {
          type: "bar",
          barMaxWidth: 38,
          data: [
            { value: Number(d.cpu?.totalUsage ?? 0).toFixed(1), itemStyle: { color: "#1677ff" } },
            { value: Number(d.memory?.usageRate ?? 0).toFixed(1), itemStyle: { color: "#059669" } },
            { value: Number(d.jvm?.heapUsageRate ?? 0).toFixed(1), itemStyle: { color: "#7c3aed" } },
            { value: Number(d.dbPool?.poolUsageRate ?? 0).toFixed(1), itemStyle: { color: "#d97706" } }
          ]
        }
      ]
    };
  }, [d]);

  const resourceChartRef = useEChart(resourceChartOption);

  const apiCols: ColumnDef<ApiEndpointStatView, unknown>[] = [
    {
      accessorKey: "pathPattern",
      header: "API 端点",
      cell: ({ row }) => (
        <div className="flex items-center gap-1.5">
          <StatusBadge tone="primary">{row.original.httpMethod}</StatusBadge>
          <span className="font-mono text-xs text-fg">{row.original.pathPattern}</span>
        </div>
      )
    },
    { accessorKey: "moduleName", header: "模块", size: 110 },
    { accessorKey: "totalCalls", header: "调用次", size: 84, meta: { align: "right" } },
    {
      accessorKey: "avgLatencyMs",
      header: "Avg / P95 (ms)",
      size: 132,
      meta: { align: "right" },
      cell: ({ row }) => (
        <span className="tabular-nums text-xs">
          {Number(row.original.avgLatencyMs ?? 0).toFixed(1)} / {Number(row.original.p95LatencyMs ?? 0).toFixed(1)}
        </span>
      )
    },
    { accessorKey: "errorCalls", header: "错误", size: 70, meta: { align: "right" } }
  ];

  const threadCols: ColumnDef<ThreadDumpItem, unknown>[] = [
    { accessorKey: "name", header: "线程名称", cell: ({ row }) => <span className="font-mono text-xs">{row.original.name}</span> },
    {
      accessorKey: "state",
      header: "状态",
      size: 120,
      meta: { align: "center" },
      cell: ({ row }) => (
        <StatusBadge tone={row.original.state === "RUNNABLE" ? "success" : row.original.state === "BLOCKED" ? "danger" : "neutral"}>
          {localizeThreadState(row.original.state)}
        </StatusBadge>
      )
    },
    { accessorKey: "cpuTimeMillis", header: "CPU (ms)", size: 96, meta: { align: "right" } },
    { accessorKey: "daemon", header: "守护", size: 76, meta: { align: "center" }, cell: ({ row }) => (row.original.daemon ? "是" : "否") }
  ];

  const ruleCols: ColumnDef<AlertRuleItem, unknown>[] = [
    { accessorKey: "ruleName", header: "告警规则" },
    {
      accessorKey: "metricType",
      header: "指标",
      size: 146,
      cell: ({ row }) => (
        <StatusBadge tone="neutral">{localizeMetricType(row.original.metricType)}</StatusBadge>
      )
    },
    {
      id: "cond",
      header: "阈值条件",
      size: 110,
      cell: ({ row }) => (
        <span className="font-mono text-xs">
          {localizeComparisonOp(row.original.comparisonOp)} {row.original.thresholdValue}
        </span>
      )
    },
    {
      accessorKey: "severity",
      header: "等级",
      size: 90,
      meta: { align: "center" },
      cell: ({ row }) => {
        const meta = getAlertSeverityMeta(row.original.severity);
        return <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>;
      }
    },
    {
      id: "ops",
      header: "操作",
      size: 74,
      meta: { align: "right" },
      cell: ({ row }) => (
        <div className="inline-flex items-center gap-1">
          <Button
            variant="ghost"
            size="iconSm"
            title="编辑规则"
            onClick={() => {
              const r = row.original;
              setEditingRuleId(r.id);
              setRuleForm({
                ruleCode: r.ruleCode,
                ruleName: r.ruleName,
                metricType: r.metricType,
                comparisonOp: r.comparisonOp || "GTE",
                thresholdValue: r.thresholdValue,
                severity: r.severity || "HIGH",
                cooldownSeconds: r.cooldownSeconds || 300,
                notifyChannels: r.notifyChannels || "INBOX",
                enabled: r.enabled !== false
              });
              setRuleModalOpen(true);
            }}
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="iconSm"
            onClick={() =>
              void deleteAlertRule(row.original.id).then(() => {
                toast.success("告警规则已删除");
                void qc.invalidateQueries({ queryKey: ["monitor", "alert-rules"] });
              })
            }
          >
            <Trash2 className="h-3.5 w-3.5 text-danger" />
          </Button>
        </div>
      )
    }
  ];

  const eventCols: ColumnDef<AlertEventItem, unknown>[] = [
    { accessorKey: "ruleName", header: "告警事件" },
    {
      accessorKey: "message",
      header: "详情",
      cell: ({ row }) => {
        const msg = String(row.original.message || "")
          .replace(/^\[CRITICAL\]\s*/i, "[严重] ")
          .replace(/^\[ERROR\]\s*/i, "[错误] ")
          .replace(/^\[WARNING\]\s*/i, "[警告] ")
          .replace(/^\[WARN\]\s*/i, "[警告] ")
          .replace(/^\[INFO\]\s*/i, "[提示] ");
        return <span className="text-xs text-fg-secondary">{msg || "-"}</span>;
      }
    },
    { accessorKey: "triggeredAt", header: "触发时间", size: 155, cell: ({ row }) => <span className="tabular-nums text-xs text-fg-muted">{formatDateTime(row.original.triggeredAt)}</span> },
    {
      id: "ops",
      header: "确认",
      size: 88,
      meta: { align: "right" },
      cell: ({ row }) =>
        row.original.acknowledged ? (
          <StatusBadge tone="success">已确认</StatusBadge>
        ) : (
          <Button variant="soft" size="xs" onClick={() => ackMut.mutate(row.original.id)}>
            <Check className="h-3 w-3" />
            确认
          </Button>
        )
    }
  ];

  return (
    <ControlSurface
      title="服务器运维监控与 APM 可观测中心"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1 text-xs">
            <span className="text-fg-secondary">15s 自动刷新</span>
            <Switch checked={autoRefresh} onCheckedChange={setAutoRefresh} />
          </div>
          <Button variant="outline" size="xs" loading={testWebhookMut.isPending} onClick={() => testWebhookMut.mutate()}>
            <Bell className="h-3.5 w-3.5" />
            探测告警通道
          </Button>
          <SegmentedTabs
            value={tab}
            onChange={setTab}
            options={[
              { value: "infra", label: "主机与 JVM" },
              { value: "apm", label: "接口与链路 APM" },
              { value: "threads", label: "线程诊断" },
              { value: "alerts", label: "告警策略" }
            ]}
          />
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <KpiStrip
          columns={4}
          items={[
            { label: "CPU 综合占用", value: `${Number(d?.cpu?.totalUsage ?? 0).toFixed(1)}%`, tone: "brand" },
            { label: "JVM 堆内存", value: `${Number(d?.jvm?.heapUsageRate ?? 0).toFixed(1)}%` },
            { label: "数据库连接池", value: `${d?.dbPool?.activeConnections ?? 0}/${d?.dbPool?.maxPoolSize ?? 0}`, tone: "success" },
            { label: "活跃线程 / 死锁", value: `${d?.jvm?.threadCount ?? 0} / ${d?.jvm?.hasDeadlock ? "存在死锁" : "0"}`, tone: d?.jvm?.hasDeadlock ? "danger" : "success" }
          ]}
        />

        {tab === "infra" && (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <SurfaceCard>
                <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-fg">
                  <Activity className="h-4 w-4 text-brand" />
                  核心计算与连接资源实时水位
                </div>
                <div ref={resourceChartRef} className="h-[230px] w-full" />
              </SurfaceCard>
              <SurfaceCard className="flex flex-col gap-2.5 text-xs">
                <div className="flex items-center gap-2 text-sm font-semibold text-fg">
                  <Cpu className="h-4 w-4 text-brand" />
                  节点运行时档案
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-lg bg-surface-subtle p-2.5"><div className="text-fg-muted">主机名 / IP</div><div className="mt-0.5 font-mono font-medium">{d?.sys?.computerName} ({d?.sys?.serverIp})</div></div>
                  <div className="rounded-lg bg-surface-subtle p-2.5"><div className="text-fg-muted">操作系统</div><div className="mt-0.5 font-medium">{d?.sys?.osName} · {d?.sys?.osArch}</div></div>
                  <div className="rounded-lg bg-surface-subtle p-2.5"><div className="text-fg-muted">物理内存</div><div className="mt-0.5 font-medium">{fmtGb(d?.memory?.usedBytes)} / {fmtGb(d?.memory?.totalBytes)}</div></div>
                  <div className="rounded-lg bg-surface-subtle p-2.5"><div className="text-fg-muted">JDK 运行时</div><div className="mt-0.5 font-medium">{d?.jvm?.version} ({d?.jvm?.vendor})</div></div>
                  <div className="rounded-lg bg-surface-subtle p-2.5"><div className="text-fg-muted">Redis 缓存</div><div className="mt-0.5 font-medium">{d?.redis?.available ? `v${d.redis.version} · ${d.redis.usedMemory}` : "离线"}</div></div>
                  <div className="rounded-lg bg-surface-subtle p-2.5"><div className="text-fg-muted">工作流引擎</div><div className="mt-0.5 font-medium">{localizeMonitorStatus(d?.appStatus?.workflow?.status)} · 待办 {d?.appStatus?.workflow?.pendingTaskCount ?? 0}</div></div>
                </div>
              </SurfaceCard>
            </div>
            <SurfaceCard className="flex flex-col gap-2">
              <div className="text-sm font-semibold text-fg">平台子模块健康状态矩阵</div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {(d?.appStatus?.modules ?? []).map((m) => (
                  <div key={m.moduleCode} className="flex items-center justify-between rounded-lg border border-line-subtle bg-surface-subtle px-3 py-2 text-xs">
                    <span className="font-medium text-fg">{m.moduleName}</span>
                    <StatusBadge tone={m.status === "UP" || m.status === "HEALTHY" || m.status === "DATA_AVAILABLE" ? "success" : "warning"} dot>
                      {localizeMonitorStatus(m.status)}
                    </StatusBadge>
                  </div>
                ))}
              </div>
            </SurfaceCard>
          </div>
        )}

        {tab === "apm" && (
          <div className="flex flex-col gap-4">
            <KpiStrip
              columns={4}
              items={[
                { label: "HTTP 总请求数", value: Number(telemetryQ.data?.httpTotalRequests ?? 0).toLocaleString(), tone: "brand" },
                { label: "平均响应耗时", value: `${Number(telemetryQ.data?.avgLatencyMs ?? 0).toFixed(1)} ms` },
                { label: "限流放行 / 拦截", value: `${telemetryQ.data?.rateLimitAllowed ?? 0} / ${telemetryQ.data?.rateLimitRejected ?? 0}` },
                { label: "AI Token 累计", value: Number((telemetryQ.data?.aiPromptTokensTotal ?? 0) + (telemetryQ.data?.aiCompletionTokensTotal ?? 0)).toLocaleString(), tone: "success" }
              ]}
            />
            <SurfaceCard>
              <ProDataTable
                tableId="monitor-api-stats"
                data={apiStatsQ.data?.endpoints ?? []}
                columns={apiCols}
                loading={apiStatsQ.isLoading}
                searchPlaceholder="搜索接口路径或所属模块..."
              />
            </SurfaceCard>
          </div>
        )}

        {tab === "threads" && (
          <SurfaceCard>
            <ProDataTable
              tableId="monitor-threads"
              data={threadsQ.data ?? []}
              columns={threadCols}
              loading={threadsQ.isLoading}
              searchPlaceholder="搜索线程名称或状态..."
              toolbarRight={
                <Button variant="outline" size="xs" onClick={() => void threadsQ.refetch()}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  重新采集 Thread Dump
                </Button>
              }
            />
          </SurfaceCard>
        )}

        {tab === "alerts" && (
          <div className="flex flex-col gap-4">
            <SurfaceCard>
              <ProDataTable
                tableId="monitor-alert-rules"
                data={rulesQ.data ?? []}
                columns={ruleCols}
                loading={rulesQ.isLoading}
                toolbarRight={
                  <>
                    <Button variant="soft" size="xs" loading={evalRulesMut.isPending} onClick={() => evalRulesMut.mutate()}>
                      <Play className="h-3.5 w-3.5" />
                      立即评估全部规则
                    </Button>
                    <Button
                      variant="primary"
                      size="xs"
                      onClick={() => {
                        setEditingRuleId(null);
                        setRuleForm(createDefaultRuleForm());
                        setRuleModalOpen(true);
                      }}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      新建告警规则
                    </Button>
                  </>
                }
              />
            </SurfaceCard>
            <SurfaceCard>
              <div className="mb-2 text-sm font-semibold text-fg">近期告警事件流水</div>
              <ProDataTable tableId="monitor-alert-events" data={eventsQ.data ?? []} columns={eventCols} loading={eventsQ.isLoading} enableColumnToggle={false} />
            </SurfaceCard>
          </div>
        )}
      </div>

      <ModalDialog
        open={ruleModalOpen}
        onOpenChange={(o) => {
          setRuleModalOpen(o);
          if (!o) {
            setEditingRuleId(null);
            setRuleForm(createDefaultRuleForm());
          }
        }}
        title={editingRuleId ? "编辑系统监控告警规则" : "新建系统监控告警规则"}
        footer={
          <>
            <Button variant="outline" onClick={() => setRuleModalOpen(false)}>取消</Button>
            <Button variant="primary" loading={createRuleMut.isPending} onClick={() => createRuleMut.mutate()}>保存规则</Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Input value={ruleForm.ruleCode} onChange={(e) => setRuleForm({ ...ruleForm, ruleCode: e.target.value })} placeholder="规则编码（如 CPU_HIGH）" />
            <Input value={ruleForm.ruleName} onChange={(e) => setRuleForm({ ...ruleForm, ruleName: e.target.value })} placeholder="规则名称" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Select
              value={ruleForm.metricType}
              onValueChange={(v) => setRuleForm({ ...ruleForm, metricType: v })}
              options={[
                { value: "CPU_USAGE", label: "CPU 使用率 (%)" },
                { value: "JVM_HEAP_USAGE", label: "JVM 堆占用 (%)" },
                { value: "DB_POOL_USAGE", label: "数据库连接池 (%)" },
                { value: "ERROR_RATE", label: "HTTP 错误率 (%)" }
              ]}
            />
            <Input
              type="number"
              value={ruleForm.thresholdValue}
              onChange={(e) => setRuleForm({ ...ruleForm, thresholdValue: Number(e.target.value) || 80 })}
              placeholder="告警阈值"
            />
          </div>
        </div>
      </ModalDialog>
    </ControlSurface>
  );
}
