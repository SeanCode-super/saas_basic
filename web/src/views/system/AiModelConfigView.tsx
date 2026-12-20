import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import {
  CheckCircle2,
  Cpu,
  KeyRound,
  Plug,
  Plus,
  RefreshCw,
  RotateCw,
  Server,
  ShieldAlert,
  Sparkles,
  Trash2,
  Wrench,
  XCircle
} from "lucide-react";
import {
  approveAiToolCall,
  deleteAiModel,
  deleteAiProvider,
  deleteMcpServer,
  discoverAiProviderModels,
  fetchAiCredentialRefs,
  fetchAiModels,
  fetchAiPrompts,
  fetchAiProviderPresets,
  fetchAiProviders,
  fetchAiRuns,
  fetchAiTenantQuota,
  fetchAiTools,
  fetchMcpServers,
  fetchPendingToolApprovals,
  fetchPromptVersions,
  probeMcpServer,
  publishPromptVersion,
  rejectAiToolCall,
  rotateAllVaultCredentials,
  saveAiModel,
  saveAiProvider,
  saveMcpServer,
  savePromptVersion,
  testAiConnection,
  updateAiTenantQuota,
  updateAiToolGovernance,
  type AiMcpProbeResult,
  type AiMcpServerRow,
  type AiModelConfigRow,
  type AiPromptRow,
  type AiProviderRow,
  type AiRunRow,
  type AiToolRow,
  type AiVendorPreset
} from "@saas-basics/core-sdk/api/ai";
import { extractApiErrorMessage, queryKeys } from "@saas-basics/core-sdk";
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
  Textarea,
  WorkspaceDrawer
} from "@saas-basics/ui";
import { useAuthStore } from "@/stores/auth";
import { AiQuickOnboardCard } from "./AiQuickOnboardCard";

type ModelGatewayTab = "providers" | "prompts" | "mcp" | "governance";

export default function AiModelConfigView() {
  const qc = useQueryClient();
  const canWrite = useAuthStore((s) => s.hasPermission("system:config:write"));
  const [tab, setTab] = useState<ModelGatewayTab>("providers");
  const [selectedProviderId, setSelectedProviderId] = useState<number | undefined>();

  // Provider & Model modals
  const [providerModalOpen, setProviderModalOpen] = useState(false);
  const [editingProvider, setEditingProvider] = useState<AiProviderRow | null>(null);
  const [providerForm, setProviderForm] = useState({
    providerCode: "",
    providerName: "",
    providerType: "OPENAI_COMPATIBLE",
    baseUrl: "",
    apiKey: "",
    status: "ENABLED",
    isDefault: 0,
    remark: ""
  });

  const [modelModalOpen, setModelModalOpen] = useState(false);
  const [editingModel, setEditingModel] = useState<AiModelConfigRow | null>(null);
  const [modelForm, setModelForm] = useState({
    providerId: 0,
    modelId: "",
    modelName: "",
    category: "CHAT",
    contextWindow: "128K",
    maxTokens: 4096,
    temperature: 0.7,
    isDefault: 0,
    status: "ENABLED"
  });

  const [deletingTarget, setDeletingTarget] = useState<{ kind: "provider" | "model" | "mcp"; id: number; name: string } | null>(null);

  // Prompt drawer state
  const [promptModalOpen, setPromptModalOpen] = useState(false);
  const [promptHistoryTarget, setPromptHistoryTarget] = useState<AiPromptRow | null>(null);
  const [promptForm, setPromptForm] = useState({
    promptCode: "",
    promptName: "",
    category: "GENERAL",
    systemPrompt: "",
    userTemplate: "",
    modelHint: "",
    changelog: "初始版本",
    publishImmediately: true
  });

  // MCP modal & probe state
  const [mcpModalOpen, setMcpModalOpen] = useState(false);
  const [editingMcp, setEditingMcp] = useState<AiMcpServerRow | null>(null);
  const [mcpProbe, setMcpProbe] = useState<AiMcpProbeResult | null>(null);
  const [mcpForm, setMcpForm] = useState({
    serverCode: "",
    serverName: "",
    transportType: "STREAMABLE_HTTP",
    endpointUrl: "",
    authHeaderName: "Authorization",
    authToken: "",
    status: "ENABLED",
    remark: ""
  });

  // Quota editor
  const [quotaForm, setQuotaForm] = useState({ monthlyTokenLimit: 10_000_000, rpmLimit: 120 });

  // Queries
  const presetsQuery = useQuery({ queryKey: queryKeys.ai.presets(), queryFn: fetchAiProviderPresets });
  const providersQuery = useQuery({ queryKey: ["ai", "providers"], queryFn: fetchAiProviders });
  const modelsQuery = useQuery({ queryKey: queryKeys.ai.models(), queryFn: () => fetchAiModels() });
  const promptsQuery = useQuery({
    queryKey: ["ai", "prompts"],
    queryFn: fetchAiPrompts,
    enabled: tab === "prompts"
  });
  const promptVersionsQuery = useQuery({
    queryKey: ["ai", "prompt-versions", promptHistoryTarget?.promptCode ?? ""],
    queryFn: () => fetchPromptVersions(promptHistoryTarget!.promptCode),
    enabled: Boolean(promptHistoryTarget)
  });
  const mcpQuery = useQuery({
    queryKey: ["ai", "mcp-servers"],
    queryFn: fetchMcpServers,
    enabled: tab === "mcp"
  });
  const toolsQuery = useQuery({
    queryKey: ["ai", "tools"],
    queryFn: fetchAiTools,
    enabled: tab === "mcp"
  });
  const quotaQuery = useQuery({
    queryKey: ["ai", "quota"],
    queryFn: fetchAiTenantQuota,
    enabled: tab === "governance"
  });
  const credentialsQuery = useQuery({
    queryKey: ["ai", "credentials"],
    queryFn: fetchAiCredentialRefs,
    enabled: tab === "governance"
  });
  const approvalsQuery = useQuery({
    queryKey: ["ai", "approvals"],
    queryFn: fetchPendingToolApprovals,
    enabled: tab === "governance"
  });
  const runsQuery = useQuery({
    queryKey: ["ai", "runs"],
    queryFn: fetchAiRuns,
    enabled: tab === "governance"
  });

  useEffect(() => {
    if (quotaQuery.data) {
      setQuotaForm({
        monthlyTokenLimit: quotaQuery.data.monthlyTokenLimit,
        rpmLimit: quotaQuery.data.rpmLimit
      });
    }
  }, [quotaQuery.data]);

  const providers = useMemo(() => providersQuery.data ?? [], [providersQuery.data]);
  const models = useMemo(() => modelsQuery.data ?? [], [modelsQuery.data]);
  const presets = useMemo(() => presetsQuery.data ?? [], [presetsQuery.data]);

  const filteredModels = useMemo(() => {
    if (!selectedProviderId) return models;
    return models.filter((m) => m.providerId === selectedProviderId);
  }, [models, selectedProviderId]);

  // Mutations
  const saveProviderMut = useMutation({
    mutationFn: () =>
      saveAiProvider({
        id: editingProvider?.id,
        providerCode: providerForm.providerCode.trim(),
        providerName: providerForm.providerName.trim(),
        providerType: providerForm.providerType,
        baseUrl: providerForm.baseUrl.trim(),
        ...(providerForm.apiKey.trim() ? { apiKey: providerForm.apiKey.trim() } : {}),
        status: providerForm.status,
        isDefault: providerForm.isDefault,
        remark: providerForm.remark.trim() || undefined
      }),
    onSuccess: () => {
      toast.success(editingProvider ? "供应商配置已更新" : "供应商已添加");
      setProviderModalOpen(false);
      void qc.invalidateQueries({ queryKey: ["ai", "providers"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "保存供应商失败"))
  });

  const saveModelMut = useMutation({
    mutationFn: () =>
      saveAiModel({
        id: editingModel?.id,
        providerId: modelForm.providerId,
        modelId: modelForm.modelId.trim(),
        modelName: modelForm.modelName.trim() || modelForm.modelId.trim(),
        category: modelForm.category,
        contextWindow: modelForm.contextWindow,
        maxTokens: modelForm.maxTokens,
        temperature: modelForm.temperature,
        isDefault: modelForm.isDefault,
        status: modelForm.status
      }),
    onSuccess: () => {
      toast.success(editingModel ? "模型配置已更新" : "模型已接入");
      setModelModalOpen(false);
      void qc.invalidateQueries({ queryKey: queryKeys.ai.models() });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "保存模型失败"))
  });

  const testConnMut = useMutation({
    mutationFn: (provider: AiProviderRow) =>
      testAiConnection({ providerId: provider.id, providerType: provider.providerType, baseUrl: provider.baseUrl }),
    onSuccess: (res) => {
      if (res.success) toast.success(`连通正常 (${res.latencyMillis}ms)：${res.message}`);
      else toast.warning(res.message);
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "连通性测试失败"))
  });

  const discoverMut = useMutation({
    mutationFn: (providerId: number) => discoverAiProviderModels(providerId),
    onSuccess: (list) => {
      toast.success(`发现 ${list.length} 个可用远端模型`);
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "模型探测失败"))
  });

  const deleteMut = useMutation({
    mutationFn: async (target: { kind: "provider" | "model" | "mcp"; id: number }) => {
      if (target.kind === "provider") return deleteAiProvider(target.id);
      if (target.kind === "model") return deleteAiModel(target.id);
      return deleteMcpServer(target.id);
    },
    onSuccess: () => {
      toast.success("已删除");
      setDeletingTarget(null);
      void qc.invalidateQueries({ queryKey: ["ai", "providers"] });
      void qc.invalidateQueries({ queryKey: queryKeys.ai.models() });
      void qc.invalidateQueries({ queryKey: ["ai", "mcp-servers"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "删除失败"))
  });

  const savePromptMut = useMutation({
    mutationFn: () => savePromptVersion(promptForm),
    onSuccess: () => {
      toast.success("提示词版本已保存");
      setPromptModalOpen(false);
      void qc.invalidateQueries({ queryKey: ["ai", "prompts"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "保存提示词失败"))
  });

  const publishPromptMut = useMutation({
    mutationFn: ({ code, version }: { code: string; version: number }) => publishPromptVersion(code, version),
    onSuccess: () => {
      toast.success("已发布为线上生效版本");
      void qc.invalidateQueries({ queryKey: ["ai", "prompts"] });
      if (promptHistoryTarget) {
        void qc.invalidateQueries({ queryKey: ["ai", "prompt-versions", promptHistoryTarget.promptCode] });
      }
    }
  });

  const saveMcpMut = useMutation({
    mutationFn: () =>
      saveMcpServer({
        id: editingMcp?.id,
        serverCode: mcpForm.serverCode.trim(),
        serverName: mcpForm.serverName.trim(),
        transportType: mcpForm.transportType,
        endpointUrl: mcpForm.endpointUrl.trim(),
        authHeaderName: mcpForm.authHeaderName.trim() || "Authorization",
        ...(mcpForm.authToken.trim() ? { authToken: mcpForm.authToken.trim() } : {}),
        status: mcpForm.status,
        remark: mcpForm.remark.trim() || undefined
      }),
    onSuccess: () => {
      toast.success("MCP 服务器配置已保存");
      setMcpModalOpen(false);
      void qc.invalidateQueries({ queryKey: ["ai", "mcp-servers"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "保存 MCP 失败"))
  });

  const probeMcpMut = useMutation({
    mutationFn: (id: number) => probeMcpServer(id),
    onSuccess: (res) => {
      setMcpProbe(res);
      if (res.success) toast.success(`探测成功：发现 ${res.discoveredTools.length} 个 MCP 工具 (${res.latencyMs}ms)`);
      else toast.warning(res.message);
      void qc.invalidateQueries({ queryKey: ["ai", "mcp-servers"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "MCP 探测失败"))
  });

  const toggleToolMut = useMutation({
    mutationFn: ({ id, whitelisted }: { id: number; whitelisted: boolean }) =>
      updateAiToolGovernance(id, { whitelisted }),
    onSuccess: () => {
      toast.success("工具白名单策略已更新");
      void qc.invalidateQueries({ queryKey: ["ai", "tools"] });
    }
  });

  const saveQuotaMut = useMutation({
    mutationFn: () => updateAiTenantQuota(quotaForm),
    onSuccess: () => {
      toast.success("租户 AI Token 与 RPM 配额已更新");
      void qc.invalidateQueries({ queryKey: ["ai", "quota"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "更新配额失败"))
  });

  const rotateVaultMut = useMutation({
    mutationFn: rotateAllVaultCredentials,
    onSuccess: (res) => {
      toast.success(res.message || `密钥轮换完成（当前版本 ${res.activeKeyVersion}）`);
      void qc.invalidateQueries({ queryKey: ["ai", "credentials"] });
      void qc.invalidateQueries({ queryKey: ["ai", "providers"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "密钥轮换失败"))
  });

  const approveCallMut = useMutation({
    mutationFn: (id: number) => approveAiToolCall(id, "控制台审批放行"),
    onSuccess: () => {
      toast.success("工具调用已批准放行");
      void qc.invalidateQueries({ queryKey: ["ai", "approvals"] });
      void qc.invalidateQueries({ queryKey: ["ai", "runs"] });
    }
  });

  const rejectCallMut = useMutation({
    mutationFn: (id: number) => rejectAiToolCall(id, "控制台审批驳回"),
    onSuccess: () => {
      toast.success("工具调用已驳回");
      void qc.invalidateQueries({ queryKey: ["ai", "approvals"] });
    }
  });

  const applyVendorPreset = (preset: AiVendorPreset) => {
    setEditingProvider(null);
    setProviderForm({
      providerCode: preset.vendorCode,
      providerName: preset.vendorName,
      providerType: preset.providerType,
      baseUrl: preset.defaultBaseUrl,
      apiKey: "",
      status: "ENABLED",
      isDefault: 0,
      remark: preset.authGuide
    });
    setProviderModalOpen(true);
  };

  const modelCols: ColumnDef<AiModelConfigRow, unknown>[] = [
    {
      accessorKey: "modelName",
      header: "模型名称 / ID",
      size: 210,
      cell: ({ row }) => (
        <div className="min-w-0 max-w-[210px]">
          <div className="flex items-center gap-1.5 font-medium text-fg min-w-0">
            <span className="truncate" title={row.original.modelName}>{row.original.modelName}</span>
            {row.original.isDefault === 1 && <StatusBadge tone="primary" className="shrink-0">默认</StatusBadge>}
          </div>
          <div className="truncate font-mono text-[11px] text-fg-muted" title={row.original.modelId}>{row.original.modelId}</div>
        </div>
      )
    },
    {
      accessorKey: "providerName",
      header: "供应商",
      size: 108,
      cell: ({ row }) => (
        <span className="block max-w-[100px] truncate text-xs text-fg-secondary" title={row.original.providerName || "-"}>
          {row.original.providerName || "-"}
        </span>
      )
    },
    {
      accessorKey: "category",
      header: "能力类别",
      size: 92,
      meta: { align: "center" },
      cell: ({ row }) => <StatusBadge tone="neutral" className="whitespace-nowrap">{row.original.category}</StatusBadge>
    },
    {
      id: "params",
      header: "窗口 / MaxTokens",
      size: 112,
      meta: { align: "center" },
      cell: ({ row }) => (
        <span className="whitespace-nowrap tabular-nums text-xs text-fg-secondary">
          {row.original.contextWindow || "-"} · {row.original.maxTokens}
        </span>
      )
    },
    {
      accessorKey: "status",
      header: "状态",
      size: 74,
      meta: { align: "center" },
      cell: ({ row }) => (
        <StatusBadge tone={row.original.status === "ENABLED" ? "success" : "neutral"} dot className="whitespace-nowrap">
          {row.original.status === "ENABLED" ? "启用" : "停用"}
        </StatusBadge>
      )
    },
    {
      id: "actions",
      header: "操作",
      size: 96,
      meta: { align: "right" },
      cell: ({ row }) =>
        canWrite ? (
          <div className="inline-flex items-center justify-end gap-0.5 whitespace-nowrap">
            <Button
              variant="ghost"
              size="xs"
              className="px-1.5"
              onClick={() => {
                setEditingModel(row.original);
                setModelForm({
                  providerId: row.original.providerId,
                  modelId: row.original.modelId,
                  modelName: row.original.modelName,
                  category: row.original.category,
                  contextWindow: row.original.contextWindow || "128K",
                  maxTokens: row.original.maxTokens || 4096,
                  temperature: row.original.temperature ?? 0.7,
                  isDefault: row.original.isDefault ?? 0,
                  status: row.original.status
                });
                setModelModalOpen(true);
              }}
            >
              编辑
            </Button>
            <Button
              variant="ghost"
              size="iconSm"
              onClick={() => setDeletingTarget({ kind: "model", id: row.original.id, name: row.original.modelName })}
            >
              <Trash2 className="h-3.5 w-3.5 text-danger" />
            </Button>
          </div>
        ) : (
          <span className="text-xs text-fg-muted">只读</span>
        )
    }
  ];

  const promptCols: ColumnDef<AiPromptRow, unknown>[] = [
    {
      accessorKey: "promptName",
      header: "提示词名称 / 编码",
      cell: ({ row }) => (
        <div>
          <div className="font-medium text-fg">{row.original.promptName}</div>
          <div className="font-mono text-[11px] text-fg-muted">{row.original.promptCode}</div>
        </div>
      )
    },
    { accessorKey: "category", header: "分类", size: 110 },
    {
      id: "ver",
      header: "线上版本",
      size: 90,
      meta: { align: "center" },
      cell: ({ row }) => <StatusBadge tone="primary">v{row.original.activeVersion}</StatusBadge>
    },
    { accessorKey: "modelHint", header: "推荐模型", size: 140 },
    {
      id: "actions",
      header: "操作",
      size: 130,
      meta: { align: "right" },
      cell: ({ row }) => (
        <div className="inline-flex gap-1">
          <Button variant="ghost" size="xs" onClick={() => setPromptHistoryTarget(row.original)}>
            版本历史
          </Button>
          {canWrite && (
            <Button
              variant="ghost"
              size="xs"
              onClick={() => {
                setPromptForm({
                  promptCode: row.original.promptCode,
                  promptName: row.original.promptName,
                  category: row.original.category,
                  systemPrompt: row.original.systemPrompt,
                  userTemplate: row.original.userTemplate || "",
                  modelHint: row.original.modelHint || "",
                  changelog: "新版本迭代",
                  publishImmediately: true
                });
                setPromptModalOpen(true);
              }}
            >
              新版本
            </Button>
          )}
        </div>
      )
    }
  ];

  const mcpCols: ColumnDef<AiMcpServerRow, unknown>[] = [
    {
      accessorKey: "serverName",
      header: "MCP 服务名称",
      cell: ({ row }) => (
        <div>
          <div className="font-medium text-fg">{row.original.serverName}</div>
          <div className="font-mono text-[11px] text-fg-muted">{row.original.endpointUrl}</div>
        </div>
      )
    },
    { accessorKey: "transportType", header: "传输协议", size: 140 },
    {
      id: "health",
      header: "健康态",
      size: 96,
      meta: { align: "center" },
      cell: ({ row }) => (
        <StatusBadge tone={row.original.healthStatus === "HEALTHY" ? "success" : "neutral"} dot>
          {row.original.healthStatus || "UNKNOWN"}
        </StatusBadge>
      )
    },
    {
      id: "actions",
      header: "操作",
      size: 150,
      meta: { align: "right" },
      cell: ({ row }) =>
        canWrite ? (
          <div className="inline-flex gap-1">
            <Button
              variant="ghost"
              size="xs"
              loading={probeMcpMut.isPending}
              onClick={() => probeMcpMut.mutate(row.original.id)}
            >
              <Plug className="h-3 w-3" />
              探测
            </Button>
            <Button
              variant="ghost"
              size="xs"
              onClick={() => {
                setEditingMcp(row.original);
                setMcpForm({
                  serverCode: row.original.serverCode,
                  serverName: row.original.serverName,
                  transportType: row.original.transportType,
                  endpointUrl: row.original.endpointUrl,
                  authHeaderName: row.original.authHeaderName || "Authorization",
                  authToken: "",
                  status: row.original.status,
                  remark: row.original.remark || ""
                });
                setMcpModalOpen(true);
              }}
            >
              编辑
            </Button>
            <Button
              variant="ghost"
              size="iconSm"
              onClick={() => setDeletingTarget({ kind: "mcp", id: row.original.id, name: row.original.serverName })}
            >
              <Trash2 className="h-3.5 w-3.5 text-danger" />
            </Button>
          </div>
        ) : (
          <span className="text-xs text-fg-muted">只读</span>
        )
    }
  ];

  const toolCols: ColumnDef<AiToolRow, unknown>[] = [
    {
      accessorKey: "toolName",
      header: "工具名称 / 编码",
      cell: ({ row }) => (
        <div>
          <div className="font-medium text-fg">{row.original.toolName}</div>
          <div className="font-mono text-[11px] text-fg-muted">{row.original.toolCode}</div>
        </div>
      )
    },
    { accessorKey: "adapterType", header: "适配器", size: 120 },
    {
      id: "risk",
      header: "风险等级",
      size: 96,
      meta: { align: "center" },
      cell: ({ row }) => (
        <StatusBadge tone={row.original.riskLevel === "HIGH" ? "danger" : row.original.riskLevel === "LOW" ? "warning" : "success"}>
          {row.original.riskLevel}
        </StatusBadge>
      )
    },
    {
      id: "whitelist",
      header: "白名单放行",
      size: 96,
      meta: { align: "center" },
      cell: ({ row }) => (
        <Switch
          checked={row.original.whitelisted}
          disabled={!canWrite || toggleToolMut.isPending}
          onCheckedChange={(v) => toggleToolMut.mutate({ id: row.original.id, whitelisted: v })}
        />
      )
    }
  ];

  const runCols: ColumnDef<AiRunRow, unknown>[] = [
    {
      accessorKey: "runNo",
      header: "运行流水号",
      size: 160,
      cell: ({ row }) => <span className="font-mono text-xs text-fg">{row.original.runNo}</span>
    },
    { accessorKey: "modelId", header: "模型", size: 150 },
    {
      id: "tokens",
      header: "Token / 耗时",
      size: 140,
      cell: ({ row }) => (
        <span className="tabular-nums text-xs text-fg-secondary">
          {Number(row.original.totalTokens ?? 0).toLocaleString()} tok · {row.original.latencyMs}ms
        </span>
      )
    },
    {
      accessorKey: "status",
      header: "状态",
      size: 90,
      meta: { align: "center" },
      cell: ({ row }) => (
        <StatusBadge tone={row.original.status === "SUCCEEDED" || row.original.status === "COMPLETED" ? "success" : "warning"}>
          {row.original.status}
        </StatusBadge>
      )
    },
    {
      id: "startedAt",
      header: "调用时间",
      size: 132,
      cell: ({ row }) => <span className="tabular-nums text-xs text-fg-muted">{formatDateTime(row.original.startedAt, false)}</span>
    }
  ];

  return (
    <ControlSurface
      title="AI 智能模型网关与治理中心"
      badge={<StatusBadge tone="primary">{providers.length} 供应商 · {models.length} 模型</StatusBadge>}
      actions={
        <SegmentedTabs
          value={tab}
          onChange={setTab}
          options={[
            { value: "providers", label: "模型与供应商", badge: models.length },
            { value: "prompts", label: "提示词版本库" },
            { value: "mcp", label: "MCP 与工具治理" },
            { value: "governance", label: "配额 / Vault / 审计" }
          ]}
        />
      }
    >
      {tab === "providers" && (
        <div className="flex flex-col gap-4">
          <AiQuickOnboardCard canWrite={canWrite} />
          {canWrite && presets.length > 0 && (
            <SurfaceCard padding="sm" className="flex flex-col gap-2.5">
              <div className="text-xs font-semibold text-fg-muted">主流厂商一键接入预设（含 Embedding / Rerank 模板）</div>
              <div className="flex flex-wrap gap-2">
                {presets.map((p) => (
                  <Button key={p.vendorCode} variant="outline" size="xs" onClick={() => applyVendorPreset(p)}>
                    <Sparkles className="h-3 w-3 text-brand" />
                    {p.vendorName}
                  </Button>
                ))}
              </div>
            </SurfaceCard>
          )}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[272px_minmax(0,1fr)] items-start">
            {/* Left Provider List */}
            <SurfaceCard padding="sm" className="flex flex-col gap-2">
              <div className="flex items-center justify-between px-1">
                <span className="text-[13px] font-semibold text-fg">接入供应商 ({providers.length})</span>
                {canWrite && (
                  <Button
                    variant="soft"
                    size="xs"
                    onClick={() => {
                      setEditingProvider(null);
                      setProviderForm({
                        providerCode: "",
                        providerName: "",
                        providerType: "OPENAI_COMPATIBLE",
                        baseUrl: "",
                        apiKey: "",
                        status: "ENABLED",
                        isDefault: 0,
                        remark: ""
                      });
                      setProviderModalOpen(true);
                    }}
                  >
                    <Plus className="h-3 w-3" />
                    新增
                  </Button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setSelectedProviderId(undefined)}
                className={`rounded-lg border px-3 py-2 text-left text-xs font-medium cursor-pointer transition-colors ${
                  !selectedProviderId
                    ? "border-brand-border bg-brand-soft text-brand-text"
                    : "border-transparent text-fg-secondary hover:bg-surface-subtle"
                }`}
              >
                全部模型 ({models.length})
              </button>

              {providers.map((prov) => {
                const active = selectedProviderId === prov.id;
                return (
                  <div
                    key={prov.id}
                    onClick={() => setSelectedProviderId(prov.id)}
                    className={`flex flex-col gap-1.5 rounded-lg border p-2.5 cursor-pointer transition-colors ${
                      active
                        ? "border-brand-border bg-brand-soft"
                        : "border-line-subtle bg-surface hover:border-line-strong"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[13px] font-semibold text-fg">{prov.providerName}</span>
                      <StatusBadge tone={prov.hasApiKey ? "success" : "warning"}>
                        {prov.hasApiKey ? "已密存" : "未设密钥"}
                      </StatusBadge>
                    </div>
                    <div className="truncate font-mono text-[11px] text-fg-muted">{prov.baseUrl}</div>
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[11px] text-fg-muted">{prov.providerType}</span>
                      {canWrite && (
                        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                          <Button variant="ghost" size="xs" onClick={() => testConnMut.mutate(prov)}>
                            测试
                          </Button>
                          <Button variant="ghost" size="xs" onClick={() => discoverMut.mutate(prov.id)}>
                            探测
                          </Button>
                          <Button
                            variant="ghost"
                            size="xs"
                            onClick={() => {
                              setEditingProvider(prov);
                              setProviderForm({
                                providerCode: prov.providerCode,
                                providerName: prov.providerName,
                                providerType: prov.providerType,
                                baseUrl: prov.baseUrl,
                                apiKey: "",
                                status: prov.status,
                                isDefault: prov.isDefault,
                                remark: prov.remark || ""
                              });
                              setProviderModalOpen(true);
                            }}
                          >
                            编辑
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </SurfaceCard>

            {/* Right Model Table */}
            <SurfaceCard className="min-w-0">
              <ProDataTable
                tableId="ai-model-configs"
                data={filteredModels}
                columns={modelCols}
                loading={modelsQuery.isLoading}
                enableColumnToggle={false}
                emptyText="当前供应商下暂无已配置模型"
                toolbarLeft={
                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-fg">
                    <Cpu className="h-4 w-4 text-brand" />
                    已接入模型清单 ({filteredModels.length})
                  </span>
                }
                toolbarRight={
                  canWrite ? (
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={providers.length === 0}
                      onClick={() => {
                        setEditingModel(null);
                        setModelForm({
                          providerId: selectedProviderId || providers[0]?.id || 0,
                          modelId: "",
                          modelName: "",
                          category: "CHAT",
                          contextWindow: "128K",
                          maxTokens: 4096,
                          temperature: 0.7,
                          isDefault: 0,
                          status: "ENABLED"
                        });
                        setModelModalOpen(true);
                      }}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      添加模型
                    </Button>
                  ) : undefined
                }
              />
            </SurfaceCard>
          </div>
        </div>
      )}

      {tab === "prompts" && (
        <SurfaceCard>
          <ProDataTable
            tableId="ai-prompts"
            data={promptsQuery.data ?? []}
            columns={promptCols}
            loading={promptsQuery.isLoading}
            enableColumnToggle={false}
            emptyText="暂无提示词模板"
            toolbarRight={
              canWrite ? (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    setPromptForm({
                      promptCode: "",
                      promptName: "",
                      category: "GENERAL",
                      systemPrompt: "",
                      userTemplate: "",
                      modelHint: "",
                      changelog: "初始版本",
                      publishImmediately: true
                    });
                    setPromptModalOpen(true);
                  }}
                >
                  <Plus className="h-3.5 w-3.5" />
                  新建提示词
                </Button>
              ) : undefined
            }
          />
        </SurfaceCard>
      )}

      {tab === "mcp" && (
        <div className="flex flex-col gap-4">
          {mcpProbe && (
            <InlineAlert
              tone={mcpProbe.success ? "success" : "warning"}
              closable
              onClose={() => setMcpProbe(null)}
              title={`MCP 探测结果 · ${mcpProbe.serverTitle} (${mcpProbe.protocolVersion}) · ${mcpProbe.latencyMs}ms`}
            >
              {mcpProbe.message}（发现 {mcpProbe.discoveredTools.length} 个工具）
            </InlineAlert>
          )}

          <SurfaceCard>
            <ProDataTable
              tableId="ai-mcp-servers"
              data={mcpQuery.data ?? []}
              columns={mcpCols}
              loading={mcpQuery.isLoading}
              enableColumnToggle={false}
              toolbarLeft={
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-fg">
                  <Server className="h-4 w-4 text-brand" />
                  MCP 协议服务器
                </span>
              }
              toolbarRight={
                canWrite ? (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      setEditingMcp(null);
                      setMcpForm({
                        serverCode: "",
                        serverName: "",
                        transportType: "STREAMABLE_HTTP",
                        endpointUrl: "",
                        authHeaderName: "Authorization",
                        authToken: "",
                        status: "ENABLED",
                        remark: ""
                      });
                      setMcpModalOpen(true);
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    注册 MCP 服务
                  </Button>
                ) : undefined
              }
            />
          </SurfaceCard>

          <SurfaceCard>
            <ProDataTable
              tableId="ai-tools-governance"
              data={toolsQuery.data ?? []}
              columns={toolCols}
              loading={toolsQuery.isLoading}
              enableColumnToggle={false}
              toolbarLeft={
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-fg">
                  <Wrench className="h-4 w-4 text-brand" />
                  受控工具注册表与白名单治理
                </span>
              }
            />
          </SurfaceCard>
        </div>
      )}

      {tab === "governance" && (
        <div className="flex flex-col gap-4">
          <KpiStrip
            columns={4}
            items={[
              {
                label: "本月已消耗 Token",
                value: Number(quotaQuery.data?.usedTokensMonth ?? 0).toLocaleString(),
                hint: `额度上限 ${Number(quotaQuery.data?.monthlyTokenLimit ?? 0).toLocaleString()}`,
                tone: "brand"
              },
              {
                label: "配额使用率",
                value: `${Number(quotaQuery.data?.usagePercent ?? 0).toFixed(1)}%`,
                hint: `RPM 限流 ${quotaQuery.data?.rpmLimit ?? 0} 次/分`
              },
              {
                label: "KMS Vault 密存凭据",
                value: credentialsQuery.data?.length ?? 0,
                tone: "success"
              },
              {
                label: "待人工审批工具调用",
                value: approvalsQuery.data?.length ?? 0,
                tone: (approvalsQuery.data?.length ?? 0) > 0 ? "warning" : "default"
              }
            ]}
          />

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <SurfaceCard className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-fg">租户 Token 与限流配额</span>
                {canWrite && (
                  <Button variant="primary" size="xs" loading={saveQuotaMut.isPending} onClick={() => saveQuotaMut.mutate()}>
                    保存配额
                  </Button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-xs text-fg-muted">月度 Token 上限</label>
                  <Input
                    type="number"
                    value={quotaForm.monthlyTokenLimit}
                    onChange={(e) => setQuotaForm({ ...quotaForm, monthlyTokenLimit: Number(e.target.value) || 0 })}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-xs text-fg-muted">每分钟请求上限 (RPM)</label>
                  <Input
                    type="number"
                    value={quotaForm.rpmLimit}
                    onChange={(e) => setQuotaForm({ ...quotaForm, rpmLimit: Number(e.target.value) || 60 })}
                  />
                </div>
              </div>
            </SurfaceCard>

            <SurfaceCard className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-fg">
                  <KeyRound className="h-4 w-4 text-brand" />
                  KMS 信封密钥 Vault 轮换
                </span>
                {canWrite && (
                  <Button variant="outline" size="xs" loading={rotateVaultMut.isPending} onClick={() => rotateVaultMut.mutate()}>
                    <RotateCw className="h-3 w-3" />
                    一键全量轮换主密钥
                  </Button>
                )}
              </div>
              <div className="divide-y divide-line-subtle text-xs">
                {(credentialsQuery.data ?? []).slice(0, 4).map((c) => (
                  <div key={c.id} className="flex items-center justify-between py-2">
                    <span className="font-mono text-fg">{c.keyAlias} ({c.maskedHint})</span>
                    <StatusBadge tone="success">{c.encryptionAlgo} · {c.keyVersion}</StatusBadge>
                  </div>
                ))}
                {(credentialsQuery.data ?? []).length === 0 && (
                  <div className="py-4 text-center text-fg-muted">暂无 Vault 托管密钥</div>
                )}
              </div>
            </SurfaceCard>
          </div>

          {(approvalsQuery.data ?? []).length > 0 && (
            <SurfaceCard className="flex flex-col gap-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-warning">
                <ShieldAlert className="h-4 w-4" />
                高风险 AI 工具调用待审批队列 ({approvalsQuery.data?.length})
              </div>
              <div className="divide-y divide-line-subtle">
                {(approvalsQuery.data ?? []).map((call) => (
                  <div key={call.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                    <div>
                      <div className="font-medium text-fg">
                        {call.toolCode} <StatusBadge tone="danger">{call.riskLevel}</StatusBadge>
                      </div>
                      <div className="mt-0.5 text-fg-muted">{call.argumentsSummary}</div>
                    </div>
                    {canWrite && (
                      <div className="flex gap-1.5">
                        <Button variant="primary" size="xs" onClick={() => approveCallMut.mutate(call.id)}>
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          批准
                        </Button>
                        <Button variant="dangerOutline" size="xs" onClick={() => rejectCallMut.mutate(call.id)}>
                          <XCircle className="h-3.5 w-3.5" />
                          驳回
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </SurfaceCard>
          )}

          <SurfaceCard>
            <ProDataTable
              tableId="ai-runs-audit"
              data={runsQuery.data ?? []}
              columns={runCols}
              loading={runsQuery.isLoading}
              enableColumnToggle={false}
              toolbarLeft={<span className="text-sm font-semibold text-fg">AI 推理与工具调用追踪流水</span>}
              toolbarRight={
                <Button variant="outline" size="xs" onClick={() => void runsQuery.refetch()}>
                  <RefreshCw className="h-3 w-3" />
                  刷新
                </Button>
              }
            />
          </SurfaceCard>
        </div>
      )}

      {/* Provider Modal */}
      <ModalDialog
        open={providerModalOpen}
        onOpenChange={setProviderModalOpen}
        title={editingProvider ? "编辑模型供应商" : "新增模型供应商"}
        footer={
          <>
            <Button variant="outline" onClick={() => setProviderModalOpen(false)}>取消</Button>
            <Button variant="primary" loading={saveProviderMut.isPending} onClick={() => saveProviderMut.mutate()}>
              保存供应商
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Input
              placeholder="编码（如 dashscope）"
              value={providerForm.providerCode}
              onChange={(e) => setProviderForm({ ...providerForm, providerCode: e.target.value })}
            />
            <Input
              placeholder="显示名称（如 通义千问）"
              value={providerForm.providerName}
              onChange={(e) => setProviderForm({ ...providerForm, providerName: e.target.value })}
            />
          </div>
          <Select
            value={providerForm.providerType}
            onValueChange={(v) => setProviderForm({ ...providerForm, providerType: v })}
            options={[
              { value: "OPENAI_COMPATIBLE", label: "OpenAI 兼容协议 (DashScope/DeepSeek/vLLM)" },
              { value: "ANTHROPIC", label: "Anthropic Claude 原生协议" },
              { value: "GEMINI", label: "Google Gemini 原生协议" },
              { value: "AZURE_OPENAI", label: "Azure OpenAI" },
              { value: "OLLAMA", label: "Ollama 本地部署" }
            ]}
          />
          <Input
            placeholder="Base URL（如 https://dashscope.aliyuncs.com/compatible-mode/v1）"
            value={providerForm.baseUrl}
            onChange={(e) => setProviderForm({ ...providerForm, baseUrl: e.target.value })}
          />
          <Input
            type="password"
            placeholder={editingProvider?.hasApiKey ? "留空保持已加密密钥不变" : "API Key（写入时自动 KMS 加密）"}
            value={providerForm.apiKey}
            onChange={(e) => setProviderForm({ ...providerForm, apiKey: e.target.value })}
          />
        </div>
      </ModalDialog>

      {/* Model Modal */}
      <ModalDialog
        open={modelModalOpen}
        onOpenChange={setModelModalOpen}
        title={editingModel ? "编辑模型配置" : "接入新模型"}
        footer={
          <>
            <Button variant="outline" onClick={() => setModelModalOpen(false)}>取消</Button>
            <Button variant="primary" loading={saveModelMut.isPending} onClick={() => saveModelMut.mutate()}>
              保存模型
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <Select
            value={String(modelForm.providerId)}
            onValueChange={(v) => setModelForm({ ...modelForm, providerId: Number(v) })}
            options={providers.map((p) => ({ value: String(p.id), label: p.providerName }))}
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              placeholder="Model ID（如 qwen-max / text-embedding-v3）"
              value={modelForm.modelId}
              onChange={(e) => setModelForm({ ...modelForm, modelId: e.target.value })}
            />
            <Input
              placeholder="展示名称"
              value={modelForm.modelName}
              onChange={(e) => setModelForm({ ...modelForm, modelName: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Select
              value={modelForm.category}
              onValueChange={(v) => setModelForm({ ...modelForm, category: v })}
              options={[
                { value: "CHAT", label: "对话 (CHAT)" },
                { value: "REASONING", label: "深度推理 (REASONING)" },
                { value: "CODER", label: "代码 (CODER)" },
                { value: "EMBEDDING", label: "向量嵌入 (EMBEDDING)" },
                { value: "RERANK", label: "精排重排 (RERANK)" }
              ]}
            />
            <Input
              placeholder="上下文窗口（如 128K）"
              value={modelForm.contextWindow}
              onChange={(e) => setModelForm({ ...modelForm, contextWindow: e.target.value })}
            />
            <Input
              type="number"
              placeholder="MaxTokens"
              value={modelForm.maxTokens}
              onChange={(e) => setModelForm({ ...modelForm, maxTokens: Number(e.target.value) || 4096 })}
            />
          </div>
          <Switch
            checked={modelForm.isDefault === 1}
            onCheckedChange={(v) => setModelForm({ ...modelForm, isDefault: v ? 1 : 0 })}
            label="设为租户默认模型"
          />
        </div>
      </ModalDialog>

      {/* Prompt Modal */}
      <ModalDialog
        open={promptModalOpen}
        onOpenChange={setPromptModalOpen}
        title="保存提示词新版本"
        maxWidth="620px"
        footer={
          <>
            <Button variant="outline" onClick={() => setPromptModalOpen(false)}>取消</Button>
            <Button variant="primary" loading={savePromptMut.isPending} onClick={() => savePromptMut.mutate()}>
              提交版本
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Input
              placeholder="提示词编码"
              value={promptForm.promptCode}
              onChange={(e) => setPromptForm({ ...promptForm, promptCode: e.target.value })}
            />
            <Input
              placeholder="提示词名称"
              value={promptForm.promptName}
              onChange={(e) => setPromptForm({ ...promptForm, promptName: e.target.value })}
            />
          </div>
          <Textarea
            rows={5}
            placeholder="System Prompt..."
            value={promptForm.systemPrompt}
            onChange={(e) => setPromptForm({ ...promptForm, systemPrompt: e.target.value })}
          />
          <Input
            placeholder="变更说明"
            value={promptForm.changelog}
            onChange={(e) => setPromptForm({ ...promptForm, changelog: e.target.value })}
          />
        </div>
      </ModalDialog>

      {/* Prompt History Drawer */}
      <WorkspaceDrawer
        open={Boolean(promptHistoryTarget)}
        onOpenChange={(open) => !open && setPromptHistoryTarget(null)}
        title={`版本历史 · ${promptHistoryTarget?.promptName || ""}`}
        width="560px"
      >
        <div className="flex flex-col gap-3">
          {(promptVersionsQuery.data ?? []).map((v) => (
            <div key={v.id} className="rounded-xl border border-line bg-surface-subtle p-3.5 text-xs flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <StatusBadge tone={v.isPublished === 1 ? "success" : "neutral"}>
                    v{v.versionNo} {v.isPublished === 1 ? "已发布" : "历史"}
                  </StatusBadge>
                  <span className="text-fg-muted">{v.changelog}</span>
                </div>
                {canWrite && v.isPublished !== 1 && promptHistoryTarget && (
                  <Button
                    variant="soft"
                    size="xs"
                    onClick={() => publishPromptMut.mutate({ code: promptHistoryTarget.promptCode, version: v.versionNo })}
                  >
                    回滚发布
                  </Button>
                )}
              </div>
              <pre className="whitespace-pre-wrap rounded-lg bg-surface p-2.5 text-[11.5px] text-fg-secondary border border-line-subtle">
                {v.systemPrompt}
              </pre>
            </div>
          ))}
        </div>
      </WorkspaceDrawer>

      {/* MCP Modal */}
      <ModalDialog
        open={mcpModalOpen}
        onOpenChange={setMcpModalOpen}
        title={editingMcp ? "编辑 MCP 服务器" : "注册 MCP 服务器"}
        footer={
          <>
            <Button variant="outline" onClick={() => setMcpModalOpen(false)}>取消</Button>
            <Button variant="primary" loading={saveMcpMut.isPending} onClick={() => saveMcpMut.mutate()}>
              保存配置
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Input
              placeholder="服务编码"
              value={mcpForm.serverCode}
              onChange={(e) => setMcpForm({ ...mcpForm, serverCode: e.target.value })}
            />
            <Input
              placeholder="服务名称"
              value={mcpForm.serverName}
              onChange={(e) => setMcpForm({ ...mcpForm, serverName: e.target.value })}
            />
          </div>
          <Select
            value={mcpForm.transportType}
            onValueChange={(v) => setMcpForm({ ...mcpForm, transportType: v })}
            options={[
              { value: "STREAMABLE_HTTP", label: "Streamable HTTP" },
              { value: "SSE", label: "SSE 远程端点" },
              { value: "BUILTIN_LOOPBACK", label: "内置回环 MCP" }
            ]}
          />
          <Input
            placeholder="Endpoint URL"
            value={mcpForm.endpointUrl}
            onChange={(e) => setMcpForm({ ...mcpForm, endpointUrl: e.target.value })}
          />
          <Input
            type="password"
            placeholder="鉴权 Token（可选，Vault 加密存储）"
            value={mcpForm.authToken}
            onChange={(e) => setMcpForm({ ...mcpForm, authToken: e.target.value })}
          />
        </div>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(deletingTarget)}
        onOpenChange={(open) => !open && setDeletingTarget(null)}
        title="确认删除？"
        description={`将永久删除「${deletingTarget?.name}」，此操作不可恢复。`}
        danger
        loading={deleteMut.isPending}
        onConfirm={() => {
          if (deletingTarget) deleteMut.mutate({ kind: deletingTarget.kind, id: deletingTarget.id });
        }}
      />
    </ControlSurface>
  );
}
