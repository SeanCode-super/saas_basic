import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import type { EChartsOption } from "echarts";
import { toast } from "sonner";
import { Diff, Play, Plus, RefreshCw, ShieldAlert, Trash2 } from "lucide-react";
import {
  createSecurityBlacklist,
  deleteSecurityBlacklist,
  evaluateRiskRule,
  fetchAuditOverview,
  fetchHighRiskCatalog,
  fetchLoginLogs,
  fetchOperationLogDiff,
  fetchOperationLogs,
  fetchRiskRules,
  fetchSecurityBlacklist,
  updateRiskRuleStatus,
  type BlacklistItem,
  type HighRiskCatalogItem,
  type LoginLog,
  type OperationLog,
  type RiskEvaluateResult,
  type RiskRuleItem
} from "@saas-basics/core-sdk/api/audit";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import { formatDateTime } from "@saas-basics/shared-domain";
import {
  Button,
  ConfirmDialog,
  ControlSurface,
  InlineAlert,
  Input,
  KpiStrip,
  ModalDialog,
  ProDataTable,
  SegmentedTabs,
  Select,
  StatusBadge,
  SurfaceCard,
  Switch,
  WorkspaceDrawer,
  gateOpen
} from "@saas-basics/ui";
import { useEChart } from "@/app/useEChart";
import { useAuthStore } from "@/stores/auth";

export type AuditTabKey = "overview" | "trail" | "blacklist" | "risk" | "catalog";

const AUDIT_OP_TYPE_LABEL: Record<string, string> = {
  STATUS: "状态变更",
  UPDATE: "修改",
  CREATE: "新增",
  DELETE: "删除",
  NL2SQL_EXECUTE: "AI查数",
  QUERY: "查询",
  EXPORT: "导出",
  IMPORT: "导入",
  ASSIGN: "授权分配"
};

const AUDIT_BIZ_TYPE_LABEL: Record<string, string> = {
  department: "部门",
  position: "岗位",
  employee: "员工",
  nl2sql_query: "AI查数",
  user: "用户",
  role: "角色",
  menu: "菜单",
  tenant: "租户"
};

const AUDIT_DOMAIN_LABEL: Record<string, string> = {
  TENANT: "租户",
  IAM: "权限",
  SYSTEM: "系统",
  INTEGRATION: "集成",
  DATA: "数据",
  SCHEDULER: "调度",
  DYNAMIC: "动态模型",
  FILE: "文件",
  WORKFLOW: "审批",
  CRM: "客户",
  ERP: "进销存",
  AI: "智能体",
  AUDIT: "审计",
  ORGANIZATION: "组织",
  ORG: "组织",
  REAL_ESTATE: "房产",
  REPORT: "报表",
  CODEGEN: "代码生成",
  DEVOPS: "运维",
  PORTAL: "门户",
  AUTH: "认证",
  SECURITY: "安全"
};

const AUDIT_RISK_LEVEL_LABEL: Record<string, string> = {
  CRITICAL: "极危",
  HIGH: "高危",
  MEDIUM: "中危",
  LOW: "低危",
  P0_CRITICAL: "P0 极危",
  P1_HIGH: "P1 高危",
  P2_MEDIUM: "P2 中危",
  P3_LOW: "P3 低危"
};

const AUDIT_ACTION_LABEL: Record<string, string> = {
  LOCK_ACCOUNT: "锁定账号",
  REQUIRE_APPROVAL: "触发审批",
  REVOKE_SESSION: "强制下线",
  ALERT_ONLY: "仅告警",
  BLOCK_IP: "封禁 IP",
  BLOCK: "拦截阻断",
  DENY: "拒绝访问",
  CHALLENGE_MFA: "触发二次验证",
  TRIGGER_MFA: "触发二次验证",
  ALLOW: "放行"
};

const AUDIT_DECISION_LABEL: Record<string, string> = {
  ALLOW: "放行",
  DENY: "拦截",
  BLOCK: "阻断",
  CHALLENGE: "二次校验",
  ALERT: "仅告警"
};

const AUDIT_LOGIN_TYPE_LABEL: Record<string, string> = {
  PASSWORD: "密码登录",
  SMS: "短信登录",
  SSO: "单点登录",
  EMAIL: "邮箱登录",
  OAUTH: "第三方登录",
  TOTP: "动态口令",
  REFRESH: "令牌续期"
};

const AUDIT_BLACKLIST_TYPE_LABEL: Record<string, string> = {
  IP: "IP 地址",
  ACCOUNT: "用户账号",
  DEVICE: "设备指纹"
};

const AUDIT_MASKING_POLICY_LABEL: Record<string, string> = {
  NONE: "无脱敏",
  MASK_ALL: "全量脱敏",
  FULL: "全量脱敏",
  PARTIAL: "部分脱敏",
  MASK_SECRET: "密钥脱敏",
  MASK_PHONE: "手机号脱敏",
  MASK_PII: "敏感信息脱敏",
  REDACT: "隐藏脱敏",
  HASH: "哈希脱敏"
};

function localizeAuditDomain(domain?: string | null): string {
  if (!domain) return "-";
  return AUDIT_DOMAIN_LABEL[domain.trim().toUpperCase()] ?? domain;
}

function localizeAuditRiskLevel(level?: string | null): string {
  if (!level) return "-";
  return AUDIT_RISK_LEVEL_LABEL[level.trim().toUpperCase()] ?? level;
}

function localizeAuditAction(action?: string | null): string {
  if (!action) return "-";
  return AUDIT_ACTION_LABEL[action.trim().toUpperCase()] ?? action;
}

function localizeAuditDecision(decision?: string | null): string {
  if (!decision) return "-";
  return AUDIT_DECISION_LABEL[decision.trim().toUpperCase()] ?? decision;
}

function localizeAuditLoginType(loginType?: string | null): string {
  if (!loginType) return "-";
  return AUDIT_LOGIN_TYPE_LABEL[loginType.trim().toUpperCase()] ?? loginType;
}

function localizeAuditBlacklistType(type?: string | null): string {
  if (!type) return "-";
  return AUDIT_BLACKLIST_TYPE_LABEL[type.trim().toUpperCase()] ?? type;
}

function localizeAuditMaskingPolicy(policy?: string | null): string {
  if (!policy) return "-";
  return AUDIT_MASKING_POLICY_LABEL[policy.trim().toUpperCase()] ?? policy;
}

function isHighRiskSeverity(level?: string | null): boolean {
  const key = (level || "").trim().toUpperCase();
  return key === "CRITICAL" || key === "HIGH" || key === "P0_CRITICAL" || key === "P1_HIGH";
}

function localizeAuditOpType(op?: string | null): string {
  if (!op) return "-";
  return AUDIT_OP_TYPE_LABEL[op.trim().toUpperCase()] ?? op;
}

function localizeAuditBizType(bizType?: string | null): string {
  if (!bizType) return "-";
  const raw = bizType.trim();
  const lower = raw.toLowerCase();
  if (AUDIT_BIZ_TYPE_LABEL[lower]) return AUDIT_BIZ_TYPE_LABEL[lower];
  for (const [prefix, label] of Object.entries(AUDIT_BIZ_TYPE_LABEL)) {
    if (lower.startsWith(`${prefix}:`) || lower.startsWith(`${prefix}/`)) {
      return `${label}${raw.slice(prefix.length)}`;
    }
  }
  return raw;
}

export function AuditView({ initialTab = "overview" }: { initialTab?: AuditTabKey }) {
  const qc = useQueryClient();
  const canWrite = useAuthStore((s) => s.hasPermission("audit:security:write"));
  const [tab, setTab] = useState<AuditTabKey>(initialTab);
  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);
  const [trailSubTab, setTrailSubTab] = useState<"operation" | "login">("operation");
  const [diffLogId, setDiffLogId] = useState<number | string | null>(null);

  const [blackModalOpen, setBlackModalOpen] = useState(false);
  const [blackForm, setBlackForm] = useState({ type: "IP", targetValue: "", reason: "", expireDays: 30 });
  const [deletingBlack, setDeletingBlack] = useState<BlacklistItem | null>(null);

  const [evalForm, setEvalForm] = useState({ ruleCode: "", sampleAccount: "admin", sampleIp: "192.168.1.10", frequency: 5 });
  const [evalResult, setEvalResult] = useState<RiskEvaluateResult | null>(null);

  const overviewQ = useQuery({ queryKey: ["audit", "overview"], queryFn: fetchAuditOverview });
  const opLogsQ = useQuery({ queryKey: ["audit", "op-logs"], queryFn: () => fetchOperationLogs() });
  const loginLogsQ = useQuery({ queryKey: ["audit", "login-logs"], queryFn: () => fetchLoginLogs(), enabled: tab === "overview" || (tab === "trail" && trailSubTab === "login") });
  const diffQ = useQuery({
    queryKey: ["audit", "diff", diffLogId ?? ""],
    queryFn: () => fetchOperationLogDiff(diffLogId!),
    enabled: Boolean(diffLogId),
    placeholderData: undefined
  });
  const blackQ = useQuery({ queryKey: ["audit", "blacklist"], queryFn: fetchSecurityBlacklist, enabled: tab === "blacklist" });
  const rulesQ = useQuery({ queryKey: ["audit", "risk-rules"], queryFn: fetchRiskRules, enabled: tab === "risk" });
  const catalogQ = useQuery({ queryKey: ["audit", "catalog"], queryFn: fetchHighRiskCatalog, enabled: tab === "catalog" });

  const createBlackMut = useMutation({
    mutationFn: () => createSecurityBlacklist(blackForm),
    onSuccess: () => {
      toast.success("已加入安全拦截黑名单");
      setBlackModalOpen(false);
      setBlackForm({ type: "IP", targetValue: "", reason: "", expireDays: 30 });
      void qc.invalidateQueries({ queryKey: ["audit", "blacklist"] });
      void qc.invalidateQueries({ queryKey: ["audit", "overview"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "添加黑名单失败"))
  });

  const deleteBlackMut = useMutation({
    mutationFn: (id: number) => deleteSecurityBlacklist(id),
    onSuccess: () => {
      toast.success("已解除黑名单拦截");
      setDeletingBlack(null);
      void qc.invalidateQueries({ queryKey: ["audit", "blacklist"] });
    }
  });

  const toggleRuleMut = useMutation({
    mutationFn: ({ id, enabled }: { id: number; enabled: boolean }) => updateRiskRuleStatus(id, enabled),
    onSuccess: () => {
      toast.success("风控规则状态已更新");
      void qc.invalidateQueries({ queryKey: ["audit", "risk-rules"] });
    }
  });

  const evalMut = useMutation({
    mutationFn: () =>
      evaluateRiskRule({
        ...evalForm,
        ruleCode: evalForm.ruleCode || rulesQ.data?.[0]?.code || "BRUTE_FORCE"
      }),
    onSuccess: (res) => {
      setEvalResult(res);
      toast.success(`风控沙箱决策：${localizeAuditDecision(res.decision)} (${res.latencyMs}ms)`);
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "风控仿真评估失败"))
  });

  const moduleBarOption = useMemo<EChartsOption | null>(() => {
    const logs = opLogsQ.data ?? [];
    if (logs.length === 0) return null;
    const counts = new Map<string, number>();
    logs.forEach((l) => {
      const k = l.bizModule || "SYSTEM";
      counts.set(k, (counts.get(k) ?? 0) + 1);
    });
    const entries = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 8);
    return {
      tooltip: { trigger: "axis" },
      grid: { top: 20, left: 42, right: 16, bottom: 32 },
      xAxis: { type: "category", data: entries.map(([k]) => localizeAuditDomain(k)) },
      yAxis: { type: "value" },
      series: [{ type: "bar", barMaxWidth: 28, itemStyle: { color: "#1677ff", borderRadius: [4, 4, 0, 0] }, data: entries.map(([, v]) => v) }]
    };
  }, [opLogsQ.data]);

  const moduleChartRef = useEChart(moduleBarOption);

  const opCols: ColumnDef<OperationLog, unknown>[] = [
    {
      accessorKey: "bizModule",
      header: "业务域 / 操作类型",
      cell: ({ row }) => (
        <div className="flex items-center gap-1.5">
          <StatusBadge tone="primary">{localizeAuditDomain(row.original.bizModule)}</StatusBadge>
          <span className="font-medium text-fg">{localizeAuditOpType(row.original.operationType)}</span>
        </div>
      )
    },
    { accessorKey: "operatorName", header: "操作人", size: 120 },
    {
      accessorKey: "bizId",
      header: "业务对象",
      cell: ({ row }) => (
        <span className="font-mono text-xs text-fg-secondary">
          {localizeAuditBizType(row.original.bizType)} #{row.original.bizId}
        </span>
      )
    },
    {
      accessorKey: "success",
      header: "结果",
      size: 80,
      meta: { align: "center" },
      cell: ({ row }) => (
        <StatusBadge tone={row.original.success ? "success" : "danger"}>
          {row.original.success ? "成功" : "失败"}
        </StatusBadge>
      )
    },
    {
      accessorKey: "occurredAt",
      header: "发生时间",
      size: 155,
      cell: ({ row }) => <span className="tabular-nums text-xs text-fg-muted">{formatDateTime(row.original.occurredAt)}</span>
    },
    {
      id: "ops",
      header: "变更 Diff",
      size: 98,
      meta: { align: "right" },
      cell: ({ row }) => (
        <Button
          variant="ghost"
          size="xs"
          onMouseEnter={() => {
            const logId = row.original.id;
            void qc.prefetchQuery({
              queryKey: ["audit", "diff", logId],
              queryFn: () => fetchOperationLogDiff(logId)
            });
          }}
          onPointerDown={() => {
            const logId = row.original.id;
            void qc.prefetchQuery({
              queryKey: ["audit", "diff", logId],
              queryFn: () => fetchOperationLogDiff(logId)
            });
          }}
          onClick={() => {
            const logId = row.original.id;
            void gateOpen(
              () =>
                qc.prefetchQuery({
                  queryKey: ["audit", "diff", logId],
                  queryFn: () => fetchOperationLogDiff(logId)
                }),
              () => setDiffLogId(logId),
              150
            );
          }}
        >
          <Diff className="h-3.5 w-3.5" />
          比对
        </Button>
      )
    }
  ];

  const loginCols: ColumnDef<LoginLog, unknown>[] = [
    { accessorKey: "username", header: "登录账号", size: 130 },
    {
      accessorKey: "loginType",
      header: "认证方式",
      size: 110,
      cell: ({ row }) => (
        <StatusBadge tone="neutral">{localizeAuditLoginType(row.original.loginType)}</StatusBadge>
      )
    },
    { accessorKey: "loginIp", header: "来源 IP", size: 130, cell: ({ row }) => <span className="font-mono text-xs">{row.original.loginIp}</span> },
    {
      accessorKey: "success",
      header: "结果",
      size: 84,
      meta: { align: "center" },
      cell: ({ row }) => <StatusBadge tone={row.original.success ? "success" : "danger"}>{row.original.success ? "通过" : "拒绝"}</StatusBadge>
    },
    { accessorKey: "failReason", header: "失败原因", cell: ({ row }) => <span className="text-xs text-fg-muted">{row.original.failReason || "-"}</span> },
    {
      accessorKey: "occurredAt",
      header: "时间",
      size: 155,
      cell: ({ row }) => <span className="tabular-nums text-xs text-fg-muted">{formatDateTime(row.original.occurredAt)}</span>
    }
  ];

  const blackCols: ColumnDef<BlacklistItem, unknown>[] = [
    {
      accessorKey: "type",
      header: "维度",
      size: 96,
      cell: ({ row }) => (
        <StatusBadge tone="danger">{localizeAuditBlacklistType(row.original.type)}</StatusBadge>
      )
    },
    { accessorKey: "targetValue", header: "封禁目标", cell: ({ row }) => <span className="font-mono text-xs font-medium">{row.original.targetValue}</span> },
    { accessorKey: "reason", header: "拦截原因" },
    { accessorKey: "expireAt", header: "解封时间", size: 155, cell: ({ row }) => <span className="tabular-nums text-xs text-fg-muted">{formatDateTime(row.original.expireAt)}</span> },
    {
      id: "ops",
      header: "操作",
      size: 82,
      meta: { align: "right" },
      cell: ({ row }) =>
        canWrite ? (
          <Button variant="ghost" size="iconSm" onClick={() => setDeletingBlack(row.original)}>
            <Trash2 className="h-3.5 w-3.5 text-danger" />
          </Button>
        ) : (
          <span className="text-xs text-fg-muted">只读</span>
        )
    }
  ];

  const ruleCols: ColumnDef<RiskRuleItem, unknown>[] = [
    {
      accessorKey: "name",
      header: "风控规则",
      cell: ({ row }) => (
        <div>
          <div className="font-medium text-fg">{row.original.name}</div>
          <div className="font-mono text-[11px] text-fg-muted">{row.original.code} · {row.original.ruleExpr}</div>
        </div>
      )
    },
    {
      accessorKey: "severity",
      header: "级别",
      size: 94,
      meta: { align: "center" },
      cell: ({ row }) => (
        <StatusBadge tone={isHighRiskSeverity(row.original.severity) ? "danger" : "warning"}>
          {localizeAuditRiskLevel(row.original.severity)}
        </StatusBadge>
      )
    },
    {
      accessorKey: "action",
      header: "处置动作",
      size: 118,
      cell: ({ row }) => (
        <span className="text-xs font-medium text-fg-secondary">
          {localizeAuditAction(row.original.action)}
        </span>
      )
    },
    {
      accessorKey: "enabled",
      header: "启用",
      size: 78,
      meta: { align: "center" },
      cell: ({ row }) => (
        <Switch
          checked={row.original.enabled}
          disabled={!canWrite}
          onCheckedChange={(v) => toggleRuleMut.mutate({ id: row.original.id, enabled: v })}
        />
      )
    }
  ];

  const catalogCols: ColumnDef<HighRiskCatalogItem, unknown>[] = [
    {
      accessorKey: "name",
      header: "高危操作接口",
      cell: ({ row }) => (
        <div>
          <div className="font-medium text-fg">{row.original.name}</div>
          <div className="font-mono text-[11px] text-fg-muted">{row.original.httpMethod} {row.original.urlPattern}</div>
        </div>
      )
    },
    {
      accessorKey: "category",
      header: "分类",
      size: 110,
      cell: ({ row }) => (
        <StatusBadge tone="neutral">{localizeAuditDomain(row.original.category)}</StatusBadge>
      )
    },
    {
      accessorKey: "riskLevel",
      header: "风险等级",
      size: 96,
      meta: { align: "center" },
      cell: ({ row }) => (
        <StatusBadge tone={isHighRiskSeverity(row.original.riskLevel) ? "danger" : "warning"}>
          {localizeAuditRiskLevel(row.original.riskLevel)}
        </StatusBadge>
      )
    },
    {
      accessorKey: "maskingPolicy",
      header: "脱敏策略",
      size: 120,
      cell: ({ row }) => (
        <span className="text-xs text-fg-secondary">
          {localizeAuditMaskingPolicy(row.original.maskingPolicy)}
        </span>
      )
    },
    { accessorKey: "retentionDays", header: "留存(天)", size: 90, meta: { align: "right" } }
  ];

  return (
    <ControlSurface
      title="安全审计与实时风控中心"
      actions={
        <SegmentedTabs
          value={tab}
          onChange={setTab}
          options={[
            { value: "overview", label: "安全态势" },
            { value: "trail", label: "操作与登录日志" },
            { value: "blacklist", label: "拦截黑名单" },
            { value: "risk", label: "风控规则引擎" },
            { value: "catalog", label: "高危接口目录" }
          ]}
        />
      }
    >
      <div className="flex flex-col gap-4">
        <KpiStrip
          columns={4}
          items={[
            { label: "今日登录事件", value: Number(overviewQ.data?.loginEventsToday ?? 0).toLocaleString(), tone: "brand" },
            { label: "今日操作审计", value: Number(overviewQ.data?.operationEventsToday ?? 0).toLocaleString(), tone: "success" },
            { label: "风控规则命中", value: Number(overviewQ.data?.riskMatchesToday ?? 0).toLocaleString(), tone: "warning" },
            { label: "生效拦截黑名单", value: Number(overviewQ.data?.activeBlackRules ?? 0).toLocaleString(), tone: "danger" }
          ]}
        />

        {tab === "overview" && (
          <SurfaceCard>
            <div className="mb-2 text-sm font-semibold text-fg">业务模块操作审计分布 Top 8</div>
            {moduleBarOption ? (
              <div ref={moduleChartRef} className="h-[250px] w-full" />
            ) : (
              <div className="py-10 text-center text-xs text-fg-muted">暂无操作审计数据</div>
            )}
          </SurfaceCard>
        )}

        {tab === "trail" && (
          <SurfaceCard className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <SegmentedTabs
                value={trailSubTab}
                onChange={setTrailSubTab}
                options={[
                  { value: "operation", label: "操作变更审计", badge: opLogsQ.data?.length ?? 0 },
                  { value: "login", label: "登录认证流水", badge: loginLogsQ.data?.length ?? 0 }
                ]}
              />
              <Button variant="outline" size="xs" onClick={() => { void opLogsQ.refetch(); void loginLogsQ.refetch(); }}>
                <RefreshCw className="h-3.5 w-3.5" />
                刷新
              </Button>
            </div>
            {trailSubTab === "operation" ? (
              <ProDataTable tableId="audit-op-logs" data={opLogsQ.data ?? []} columns={opCols} loading={opLogsQ.isLoading} searchPlaceholder="搜索业务域、操作类型或操作人..." />
            ) : (
              <ProDataTable tableId="audit-login-logs" data={loginLogsQ.data ?? []} columns={loginCols} loading={loginLogsQ.isLoading} searchPlaceholder="搜索账号或登录 IP..." />
            )}
          </SurfaceCard>
        )}

        {tab === "blacklist" && (
          <SurfaceCard>
            <ProDataTable
              tableId="audit-blacklist"
              data={blackQ.data ?? []}
              columns={blackCols}
              loading={blackQ.isLoading}
              toolbarRight={
                canWrite ? (
                  <Button variant="primary" size="xs" onClick={() => setBlackModalOpen(true)}>
                    <Plus className="h-3.5 w-3.5" />
                    新增拦截规则
                  </Button>
                ) : undefined
              }
            />
          </SurfaceCard>
        )}

        {tab === "risk" && (
          <div className="flex flex-col gap-4">
            <SurfaceCard className="flex flex-col gap-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-fg">
                <ShieldAlert className="h-4 w-4 text-brand" />
                实时风控规则沙箱演练
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-5">
                <Select
                  value={evalForm.ruleCode || rulesQ.data?.[0]?.code || ""}
                  onValueChange={(v) => setEvalForm({ ...evalForm, ruleCode: v })}
                  options={(rulesQ.data ?? []).map((r) => ({ value: r.code, label: r.name }))}
                  placeholder="选择风控规则"
                />
                <Input value={evalForm.sampleAccount} onChange={(e) => setEvalForm({ ...evalForm, sampleAccount: e.target.value })} placeholder="模拟账号" />
                <Input value={evalForm.sampleIp} onChange={(e) => setEvalForm({ ...evalForm, sampleIp: e.target.value })} placeholder="模拟 IP" />
                <Input type="number" value={evalForm.frequency} onChange={(e) => setEvalForm({ ...evalForm, frequency: Number(e.target.value) || 1 })} placeholder="触发频次" />
                <Button variant="primary" size="md" loading={evalMut.isPending} onClick={() => evalMut.mutate()}>
                  <Play className="h-3.5 w-3.5" />
                  运行沙箱评估
                </Button>
              </div>
              {evalResult && (
                <InlineAlert
                  tone={evalResult.decision === "ALLOW" ? "success" : "warning"}
                  title={`决策结果：${localizeAuditDecision(evalResult.decision)} · 执行动作：${localizeAuditAction(evalResult.enforcedAction)}`}
                >
                  命中规则 {evalResult.matchedRule} · 阈值 {evalResult.matchedThreshold} · 耗时 {evalResult.latencyMs}ms
                </InlineAlert>
              )}
            </SurfaceCard>
            <SurfaceCard>
              <ProDataTable tableId="audit-risk-rules" data={rulesQ.data ?? []} columns={ruleCols} loading={rulesQ.isLoading} />
            </SurfaceCard>
          </div>
        )}

        {tab === "catalog" && (
          <SurfaceCard>
            <ProDataTable tableId="audit-high-risk-catalog" data={catalogQ.data ?? []} columns={catalogCols} loading={catalogQ.isLoading} searchPlaceholder="搜索高危接口路径或名称..." />
          </SurfaceCard>
        )}
      </div>

      {/* Field-Level Before/After Diff Drawer */}
      <WorkspaceDrawer
        open={Boolean(diffLogId)}
        onOpenChange={(o) => !o && setDiffLogId(null)}
        title={`操作字段级变更比对 #${diffLogId ?? ""}`}
        width="640px"
      >
        {diffQ.data ? (
          <div className="flex flex-col gap-3 text-xs">
            <div className="flex flex-wrap gap-2">
              <StatusBadge tone="primary">{localizeAuditDomain(diffQ.data.bizModule)}</StatusBadge>
              <StatusBadge tone="neutral">{localizeAuditOpType(diffQ.data.operationType)}</StatusBadge>
              <span className="text-fg-muted">{diffQ.data.operatorName} · {formatDateTime(diffQ.data.occurredAt)}</span>
            </div>
            {(diffQ.data.changedFields ?? []).length > 0 ? (
              <div className="divide-y divide-line-subtle rounded-xl border border-line">
                {diffQ.data.changedFields.map((f, i) => (
                  <div key={i} className="grid grid-cols-[140px_1fr_1fr] gap-2 p-2.5">
                    <div className="font-mono font-semibold text-fg">{f.fieldPath}</div>
                    <div className="rounded bg-danger-soft/50 px-2 py-1 font-mono text-danger break-all">{f.beforeValue ?? "(空)"}</div>
                    <div className="rounded bg-success-soft/50 px-2 py-1 font-mono text-success break-all">{f.afterValue ?? "(空)"}</div>
                  </div>
                ))}
              </div>
            ) : (
              <InlineAlert tone="info" title="无字段级增量差异">
                该操作为非结构化事件或未记录变更前后 JSON 快照。
              </InlineAlert>
            )}
          </div>
        ) : (
          <div className="sb-delayed-loading py-8 text-center text-xs text-fg-muted">正在加载字段变更快照...</div>
        )}
      </WorkspaceDrawer>

      <ModalDialog
        open={blackModalOpen}
        onOpenChange={setBlackModalOpen}
        title="新增安全拦截黑名单"
        footer={
          <>
            <Button variant="outline" onClick={() => setBlackModalOpen(false)}>取消</Button>
            <Button variant="primary" loading={createBlackMut.isPending} onClick={() => createBlackMut.mutate()}>确认封禁</Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <Select
            value={blackForm.type}
            onValueChange={(v) => setBlackForm({ ...blackForm, type: v })}
            options={[
              { value: "IP", label: "IP 地址" },
              { value: "ACCOUNT", label: "用户账号" },
              { value: "DEVICE", label: "设备指纹" }
            ]}
          />
          <Input value={blackForm.targetValue} onChange={(e) => setBlackForm({ ...blackForm, targetValue: e.target.value })} placeholder="目标 IP / 账号" />
          <Input value={blackForm.reason} onChange={(e) => setBlackForm({ ...blackForm, reason: e.target.value })} placeholder="封禁原因" />
          <Input type="number" value={blackForm.expireDays} onChange={(e) => setBlackForm({ ...blackForm, expireDays: Number(e.target.value) || 30 })} placeholder="有效期(天)" />
        </div>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(deletingBlack)}
        onOpenChange={(o) => !o && setDeletingBlack(null)}
        title="确认移除黑名单拦截？"
        description={`将恢复「${deletingBlack?.targetValue}」的正常访问权限。`}
        danger
        loading={deleteBlackMut.isPending}
        onConfirm={() => {
          if (deletingBlack) deleteBlackMut.mutate(deletingBlack.id);
        }}
      />
    </ControlSurface>
  );
}

export default AuditView;
