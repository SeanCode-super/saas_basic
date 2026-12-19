import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import {
  CheckCircle2,
  ExternalLink,
  HardDrive,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  Zap
} from "lucide-react";
import {
  createFileLifecyclePolicy,
  createFileStorage,
  createFileUploadRoute,
  deleteFileStorage,
  deleteFileUploadRoute,
  fetchFileAccessLogs,
  fetchFileCapability,
  fetchFileLifecyclePolicies,
  fetchFileObjects,
  fetchFileStorages,
  fetchFileStorageStatus,
  fetchFileUploadRoutes,
  fetchFileUploadSessions,
  resolveAuthorizedFileUrl,
  setDefaultFileStorage,
  testFileStorage,
  updateFileLifecyclePolicy,
  updateFileStorage,
  updateFileUploadRoute,
  uploadRawFile,
  type FileAccessLogRow,
  type FileLifecyclePolicyRow,
  type FileObjectRow,
  type FileStorageRow,
  type FileStorageTestResult,
  type FileUploadRouteRow
} from "@saas-basics/core-sdk/api/file";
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
  Switch
} from "@saas-basics/ui";
import { useAuthStore } from "@/stores/auth";

export type FileTabKey = "overview" | "storage" | "upload" | "lifecycle" | "audit";

function formatBytes(bytes?: number | null): string {
  const n = Number(bytes ?? 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function FileCenterView({ initialTab = "overview" }: { initialTab?: FileTabKey }) {
  const qc = useQueryClient();
  const tenantId = useAuthStore((s) => s.currentUser?.tenantId ?? 1);
  const accessToken = useAuthStore((s) => s.token);
  const canWrite = useAuthStore((s) => s.hasPermission("file:storage:write"));
  const [tab, setTab] = useState<FileTabKey>(initialTab);
  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const [bizType, setBizType] = useState("COMMON");
  const [storageModalOpen, setStorageModalOpen] = useState(false);
  const [editingStorage, setEditingStorage] = useState<FileStorageRow | null>(null);
  const [storageForm, setStorageForm] = useState({
    storageCode: "",
    storageName: "",
    storageType: "LOCAL",
    endpoint: "",
    bucketDefault: "",
    basePath: "",
    defaultFolder: "",
    maxFileMb: 50,
    status: "ENABLED",
    uploadMode: "SERVER_PROXY"
  });
  const [deletingStorage, setDeletingStorage] = useState<FileStorageRow | null>(null);
  const [testResult, setTestResult] = useState<FileStorageTestResult | null>(null);

  const [routeModalOpen, setRouteModalOpen] = useState(false);
  const [editingRoute, setEditingRoute] = useState<FileUploadRouteRow | null>(null);
  const [routeForm, setRouteForm] = useState({
    bizType: "COMMON",
    routeName: "",
    targetDir: "common",
    pathPattern: "{yyyy}/{MM}",
    maxFileMb: 20,
    allowedExts: "pdf,png,jpg,docx,xlsx",
    priority: 10,
    status: "ENABLED"
  });

  const [policyModalOpen, setPolicyModalOpen] = useState(false);
  const [editingPolicy, setEditingPolicy] = useState<FileLifecyclePolicyRow | null>(null);
  const [policyForm, setPolicyForm] = useState({
    policyCode: "",
    policyName: "",
    fileScope: "ALL",
    retentionDays: 365,
    archiveAfterDays: 90,
    deleteAfterDays: 730,
    deduplicateEnabled: true,
    versionRetentionCount: 5,
    status: "ENABLED"
  });

  const capQ = useQuery({ queryKey: ["file", "capability"], queryFn: fetchFileCapability });
  const statusQ = useQuery({ queryKey: ["file", "status", bizType], queryFn: () => fetchFileStorageStatus(bizType) });
  const storagesQ = useQuery({ queryKey: ["file", "storages"], queryFn: fetchFileStorages });
  const routesQ = useQuery({ queryKey: ["file", "routes"], queryFn: fetchFileUploadRoutes, enabled: tab === "storage" });
  const objectsQ = useQuery({ queryKey: ["file", "objects"], queryFn: fetchFileObjects });
  const sessionsQ = useQuery({ queryKey: ["file", "sessions"], queryFn: fetchFileUploadSessions, enabled: tab === "upload" });
  const policiesQ = useQuery({ queryKey: ["file", "policies"], queryFn: fetchFileLifecyclePolicies, enabled: tab === "lifecycle" });
  const logsQ = useQuery({ queryKey: ["file", "logs"], queryFn: fetchFileAccessLogs, enabled: tab === "audit" });

  const uploadMut = useMutation({
    mutationFn: (file: File) => uploadRawFile(file, bizType),
    onSuccess: (res) => {
      toast.success(`文件「${res.fileName}」已上传至 ${res.storageCode}`);
      void qc.invalidateQueries({ queryKey: ["file", "objects"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "文件上传失败"))
  });

  const saveStorageMut = useMutation({
    mutationFn: () => {
      const payload = { tenantId, ...storageForm };
      return editingStorage ? updateFileStorage(editingStorage.id, payload) : createFileStorage(payload);
    },
    onSuccess: () => {
      toast.success(editingStorage ? "存储源已更新" : "存储源已新增");
      setStorageModalOpen(false);
      void qc.invalidateQueries({ queryKey: ["file", "storages"] });
      void qc.invalidateQueries({ queryKey: ["file", "status"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "保存存储源失败"))
  });

  const setDefaultMut = useMutation({
    mutationFn: (id: number) => setDefaultFileStorage(id),
    onSuccess: () => {
      toast.success("默认存储源已切换");
      void qc.invalidateQueries({ queryKey: ["file", "storages"] });
      void qc.invalidateQueries({ queryKey: ["file", "status"] });
    }
  });

  const testStorageMut = useMutation({
    mutationFn: (id: number) => testFileStorage(id),
    onSuccess: (res) => {
      setTestResult(res);
      if (res.reachable) toast.success(res.summary || "存储连通性探测通过");
      else toast.error(res.summary || "存储不可达");
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "存储连通测试失败"))
  });

  const deleteStorageMut = useMutation({
    mutationFn: (id: number) => deleteFileStorage(id),
    onSuccess: () => {
      toast.success("存储源已删除");
      setDeletingStorage(null);
      void qc.invalidateQueries({ queryKey: ["file", "storages"] });
    }
  });

  const saveRouteMut = useMutation({
    mutationFn: () => {
      const payload = { tenantId, ...routeForm };
      return editingRoute ? updateFileUploadRoute(editingRoute.id, payload) : createFileUploadRoute(payload);
    },
    onSuccess: () => {
      toast.success("上传路由已保存");
      setRouteModalOpen(false);
      void qc.invalidateQueries({ queryKey: ["file", "routes"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "保存上传路由失败"))
  });

  const deleteRouteMut = useMutation({
    mutationFn: (id: number) => deleteFileUploadRoute(id),
    onSuccess: () => {
      toast.success("上传路由已删除");
      void qc.invalidateQueries({ queryKey: ["file", "routes"] });
    }
  });

  const savePolicyMut = useMutation({
    mutationFn: () => {
      const payload = { tenantId, ...policyForm };
      return editingPolicy ? updateFileLifecyclePolicy(editingPolicy.id, payload) : createFileLifecyclePolicy(payload);
    },
    onSuccess: () => {
      toast.success("生命周期策略已保存");
      setPolicyModalOpen(false);
      void qc.invalidateQueries({ queryKey: ["file", "policies"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "保存策略失败"))
  });

  const storageCols: ColumnDef<FileStorageRow, unknown>[] = [
    {
      accessorKey: "storageName",
      header: "存储源名称 / 编码",
      cell: ({ row }) => (
        <div className="flex items-center gap-1.5">
          <div>
            <div className="font-medium text-fg">{row.original.storageName}</div>
            <div className="font-mono text-[11px] text-fg-muted">{row.original.storageCode}</div>
          </div>
          {row.original.isDefault && <StatusBadge tone="primary">默认</StatusBadge>}
        </div>
      )
    },
    {
      accessorKey: "storageType",
      header: "引擎类型",
      size: 100,
      meta: { align: "center" },
      cell: ({ row }) => <StatusBadge tone="neutral">{row.original.storageType}</StatusBadge>
    },
    {
      id: "target",
      header: "桶 / 路径",
      cell: ({ row }) => (
        <span className="font-mono text-xs text-fg-secondary">
          {row.original.bucketDefault || row.original.basePath || "-"}
        </span>
      )
    },
    {
      accessorKey: "status",
      header: "状态",
      size: 82,
      meta: { align: "center" },
      cell: ({ row }) => (
        <StatusBadge tone={row.original.status === "ENABLED" ? "success" : "neutral"} dot>
          {row.original.status === "ENABLED" ? "启用" : "停用"}
        </StatusBadge>
      )
    },
    {
      id: "ops",
      header: "操作",
      size: 210,
      meta: { align: "right" },
      cell: ({ row }) =>
        canWrite ? (
          <div className="inline-flex gap-1">
            <Button variant="outline" size="xs" onClick={() => testStorageMut.mutate(row.original.id)}>
              <Zap className="h-3 w-3" />
              测通
            </Button>
            {!row.original.isDefault && (
              <Button variant="soft" size="xs" onClick={() => setDefaultMut.mutate(row.original.id)}>
                设为默认
              </Button>
            )}
            <Button
              variant="ghost"
              size="iconSm"
              onClick={() => {
                setEditingStorage(row.original);
                setStorageForm({
                  storageCode: row.original.storageCode,
                  storageName: row.original.storageName,
                  storageType: row.original.storageType,
                  endpoint: row.original.endpoint || "",
                  bucketDefault: row.original.bucketDefault || "",
                  basePath: row.original.basePath || "",
                  defaultFolder: row.original.defaultFolder || "",
                  maxFileMb: row.original.maxFileMb ?? 50,
                  status: row.original.status,
                  uploadMode: row.original.uploadMode || "SERVER_PROXY"
                });
                setStorageModalOpen(true);
              }}
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button variant="ghost" size="iconSm" onClick={() => setDeletingStorage(row.original)}>
              <Trash2 className="h-3.5 w-3.5 text-danger" />
            </Button>
          </div>
        ) : (
          <span className="text-xs text-fg-muted">只读</span>
        )
    }
  ];

  const objectCols: ColumnDef<FileObjectRow, unknown>[] = [
    {
      accessorKey: "fileName",
      header: "文件名 / Object Key",
      cell: ({ row }) => (
        <div className="min-w-0">
          <div className="truncate font-medium text-fg">{row.original.fileName}</div>
          <div className="truncate font-mono text-[11px] text-fg-muted">{row.original.objectKey}</div>
        </div>
      )
    },
    {
      accessorKey: "bizType",
      header: "业务域",
      size: 100,
      cell: ({ row }) => <StatusBadge tone="neutral">{row.original.bizType || "COMMON"}</StatusBadge>
    },
    {
      accessorKey: "fileSize",
      header: "大小",
      size: 96,
      meta: { align: "right" },
      cell: ({ row }) => <span className="tabular-nums text-xs">{formatBytes(row.original.fileSize)}</span>
    },
    {
      accessorKey: "visibility",
      header: "可见性",
      size: 88,
      meta: { align: "center" },
      cell: ({ row }) => <StatusBadge tone="primary">{row.original.visibility}</StatusBadge>
    },
    {
      id: "ops",
      header: "下载",
      size: 88,
      meta: { align: "right" },
      cell: ({ row }) => {
        const href = resolveAuthorizedFileUrl(row.original.publicUrl, accessToken);
        return href ? (
          <a
            href={href}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-xs font-medium text-brand-text hover:underline"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            访问
          </a>
        ) : (
          <span className="text-xs text-fg-muted">-</span>
        );
      }
    }
  ];

  const routeCols: ColumnDef<FileUploadRouteRow, unknown>[] = [
    { accessorKey: "routeName", header: "路由名称" },
    { accessorKey: "bizType", header: "业务类型", size: 110, cell: ({ row }) => <StatusBadge tone="primary">{row.original.bizType}</StatusBadge> },
    { accessorKey: "targetDir", header: "目标目录", cell: ({ row }) => <span className="font-mono text-xs">{row.original.targetDir}</span> },
    { accessorKey: "allowedExts", header: "允许扩展名", cell: ({ row }) => <span className="font-mono text-[11px] text-fg-muted">{row.original.allowedExts || "*"}</span> },
    {
      id: "ops",
      header: "操作",
      size: 96,
      meta: { align: "right" },
      cell: ({ row }) =>
        canWrite ? (
          <div className="inline-flex gap-1">
            <Button
              variant="ghost"
              size="iconSm"
              onClick={() => {
                setEditingRoute(row.original);
                setRouteForm({
                  bizType: row.original.bizType,
                  routeName: row.original.routeName,
                  targetDir: row.original.targetDir,
                  pathPattern: row.original.pathPattern || "{yyyy}/{MM}",
                  maxFileMb: row.original.maxFileMb ?? 20,
                  allowedExts: row.original.allowedExts || "",
                  priority: row.original.priority ?? 10,
                  status: row.original.status
                });
                setRouteModalOpen(true);
              }}
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button variant="ghost" size="iconSm" onClick={() => deleteRouteMut.mutate(row.original.id)}>
              <Trash2 className="h-3.5 w-3.5 text-danger" />
            </Button>
          </div>
        ) : (
          <span className="text-xs text-fg-muted">只读</span>
        )
    }
  ];

  const policyCols: ColumnDef<FileLifecyclePolicyRow, unknown>[] = [
    { accessorKey: "policyName", header: "策略名称" },
    { accessorKey: "fileScope", header: "作用域", size: 100 },
    { accessorKey: "retentionDays", header: "保留(天)", size: 92, meta: { align: "right" } },
    { accessorKey: "archiveAfterDays", header: "归档(天)", size: 92, meta: { align: "right" } },
    {
      accessorKey: "deduplicateEnabled",
      header: "去重",
      size: 80,
      meta: { align: "center" },
      cell: ({ row }) => <StatusBadge tone={row.original.deduplicateEnabled ? "success" : "neutral"}>{row.original.deduplicateEnabled ? "开启" : "关闭"}</StatusBadge>
    },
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
              setEditingPolicy(row.original);
              setPolicyForm({
                policyCode: row.original.policyCode,
                policyName: row.original.policyName,
                fileScope: row.original.fileScope,
                retentionDays: row.original.retentionDays,
                archiveAfterDays: row.original.archiveAfterDays,
                deleteAfterDays: row.original.deleteAfterDays,
                deduplicateEnabled: row.original.deduplicateEnabled,
                versionRetentionCount: row.original.versionRetentionCount,
                status: row.original.status
              });
              setPolicyModalOpen(true);
            }}
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
        ) : (
          <span className="text-xs text-fg-muted">只读</span>
        )
    }
  ];

  const logCols: ColumnDef<FileAccessLogRow, unknown>[] = [
    { accessorKey: "fileId", header: "文件 ID", size: 92 },
    { accessorKey: "accessType", header: "访问类型", size: 110, cell: ({ row }) => <StatusBadge tone="primary">{row.original.accessType}</StatusBadge> },
    { accessorKey: "operatorIp", header: "客户端 IP", size: 135, cell: ({ row }) => <span className="font-mono text-xs">{row.original.operatorIp || "-"}</span> },
    {
      accessorKey: "success",
      header: "结果",
      size: 86,
      meta: { align: "center" },
      cell: ({ row }) => <StatusBadge tone={row.original.success ? "success" : "danger"}>{row.original.success ? "成功" : "失败"}</StatusBadge>
    },
    {
      accessorKey: "occurredAt",
      header: "时间",
      size: 160,
      cell: ({ row }) => <span className="tabular-nums text-xs text-fg-muted">{formatDateTime(row.original.occurredAt)}</span>
    }
  ];

  return (
    <ControlSurface
      title="企业文件与对象存储中心"
      actions={
        <SegmentedTabs
          value={tab}
          onChange={setTab}
          options={[
            { value: "overview", label: "存储总览" },
            { value: "storage", label: "存储源与路由" },
            { value: "upload", label: "文件对象" },
            { value: "lifecycle", label: "生命周期" },
            { value: "audit", label: "访问审计" }
          ]}
        />
      }
    >
      <div className="flex flex-col gap-4">
        <KpiStrip
          columns={4}
          items={[
            { label: "已配置存储源", value: storagesQ.data?.length ?? 0, tone: "brand" },
            { label: "托管文件对象", value: objectsQ.data?.length ?? 0 },
            { label: "支持存储引擎", value: capQ.data?.providers?.length || 4 },
            { label: "默认路由状态", value: statusQ.data?.configured ? "就绪" : "待配置", tone: statusQ.data?.configured ? "success" : "warning" }
          ]}
        />

        {tab === "overview" && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <SurfaceCard className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold text-fg">
                  <Upload className="h-4 w-4 text-brand" />
                  快捷文件上传验证
                </div>
                <Input className="w-36" value={bizType} onChange={(e) => setBizType(e.target.value)} placeholder="bizType" />
              </div>
              <InlineAlert tone={statusQ.data?.configured ? "success" : "warning"} title={statusQ.data?.storageName || "存储探测"}>
                {statusQ.data?.message || "正在检查默认存储源可用性..."}
              </InlineAlert>
              {canWrite ? (
                <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line-strong bg-surface-subtle p-6 text-center transition-colors hover:border-brand">
                  <Upload className="h-6 w-6 text-brand" />
                  <span className="text-xs font-medium text-fg">
                    {uploadMut.isPending ? "正在上传文件..." : "点击选择任意本地文件立即上传至当前生效存储源"}
                  </span>
                  <input
                    type="file"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) uploadMut.mutate(f);
                      e.target.value = "";
                    }}
                  />
                </label>
              ) : (
                <div className="rounded-xl border border-dashed border-line-strong bg-surface-subtle p-6 text-center text-xs text-fg-muted">
                  当前为只读模式，需要文件存储写权限（file:storage:write）方可上传文件。
                </div>
              )}
            </SurfaceCard>

            <SurfaceCard className="flex flex-col gap-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-fg">
                <HardDrive className="h-4 w-4 text-brand" />
                平台存储能力矩阵
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(capQ.data?.providers ?? ["LOCAL", "MINIO", "OSS", "S3"]).map((p) => (
                  <StatusBadge key={p} tone="primary">{p}</StatusBadge>
                ))}
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="rounded-lg border border-line-subtle bg-surface-subtle p-3">
                  <div className="text-fg-muted">前端直传</div>
                  <div className="mt-1 font-semibold text-fg">{capQ.data?.directUploadEnabled ? "已启用" : "服务端代理"}</div>
                </div>
                <div className="rounded-lg border border-line-subtle bg-surface-subtle p-3">
                  <div className="text-fg-muted">分片断点续传</div>
                  <div className="mt-1 font-semibold text-fg">{capQ.data?.chunkUploadEnabled ? "支持" : "关闭"}</div>
                </div>
                <div className="rounded-lg border border-line-subtle bg-surface-subtle p-3">
                  <div className="text-fg-muted">下载访问审计</div>
                  <div className="mt-1 font-semibold text-fg">{capQ.data?.auditEnabled ? "全链路开启" : "关闭"}</div>
                </div>
              </div>
            </SurfaceCard>
          </div>
        )}

        {tab === "storage" && (
          <div className="flex flex-col gap-4">
            {testResult && (
              <InlineAlert tone={testResult.reachable ? "success" : "danger"} title={`${testResult.storageName} 连通探测：${testResult.summary}`}>
                <div className="flex flex-wrap gap-3 text-xs">
                  {testResult.steps.map((st, idx) => (
                    <span key={idx} className="inline-flex items-center gap-1">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {st.step}: {st.status} ({st.latency})
                    </span>
                  ))}
                </div>
              </InlineAlert>
            )}
            <SurfaceCard>
              <ProDataTable
                tableId="file-storages"
                data={storagesQ.data ?? []}
                columns={storageCols}
                loading={storagesQ.isLoading}
                toolbarRight={
                  canWrite ? (
                    <Button
                      variant="primary"
                      size="xs"
                      onClick={() => {
                        setEditingStorage(null);
                        setStorageForm({
                          storageCode: "",
                          storageName: "",
                          storageType: "LOCAL",
                          endpoint: "",
                          bucketDefault: "",
                          basePath: "./uploads",
                          defaultFolder: "common",
                          maxFileMb: 50,
                          status: "ENABLED",
                          uploadMode: "SERVER_PROXY"
                        });
                        setStorageModalOpen(true);
                      }}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      新增存储源
                    </Button>
                  ) : undefined
                }
              />
            </SurfaceCard>
            <SurfaceCard>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-sm font-semibold text-fg">业务域上传路由规则</span>
                {canWrite && (
                  <Button
                    variant="soft"
                    size="xs"
                    onClick={() => {
                      setEditingRoute(null);
                      setRouteForm({
                        bizType: "COMMON",
                        routeName: "",
                        targetDir: "common",
                        pathPattern: "{yyyy}/{MM}",
                        maxFileMb: 20,
                        allowedExts: "pdf,png,jpg,docx,xlsx",
                        priority: 10,
                        status: "ENABLED"
                      });
                      setRouteModalOpen(true);
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    新增路由
                  </Button>
                )}
              </div>
              <ProDataTable tableId="file-routes" data={routesQ.data ?? []} columns={routeCols} loading={routesQ.isLoading} enableColumnToggle={false} />
            </SurfaceCard>
          </div>
        )}

        {tab === "upload" && (
          <SurfaceCard>
            <ProDataTable
              tableId="file-objects"
              data={objectsQ.data ?? []}
              columns={objectCols}
              loading={objectsQ.isLoading}
              searchPlaceholder="搜索文件名、Object Key 或业务域..."
              toolbarRight={
                <div className="flex items-center gap-1.5">
                  <StatusBadge tone="neutral">活跃分片会话 {sessionsQ.data?.length ?? 0}</StatusBadge>
                  <Button variant="outline" size="xs" onClick={() => void objectsQ.refetch()}>
                    <RefreshCw className="h-3.5 w-3.5" />
                    刷新
                  </Button>
                </div>
              }
            />
          </SurfaceCard>
        )}

        {tab === "lifecycle" && (
          <SurfaceCard>
            <ProDataTable
              tableId="file-policies"
              data={policiesQ.data ?? []}
              columns={policyCols}
              loading={policiesQ.isLoading}
              toolbarRight={
                canWrite ? (
                  <Button
                    variant="primary"
                    size="xs"
                    onClick={() => {
                      setEditingPolicy(null);
                      setPolicyForm({
                        policyCode: "",
                        policyName: "",
                        fileScope: "ALL",
                        retentionDays: 365,
                        archiveAfterDays: 90,
                        deleteAfterDays: 730,
                        deduplicateEnabled: true,
                        versionRetentionCount: 5,
                        status: "ENABLED"
                      });
                      setPolicyModalOpen(true);
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    新增生命周期策略
                  </Button>
                ) : undefined
              }
            />
          </SurfaceCard>
        )}

        {tab === "audit" && (
          <SurfaceCard>
            <ProDataTable
              tableId="file-access-logs"
              data={logsQ.data ?? []}
              columns={logCols}
              loading={logsQ.isLoading}
              searchPlaceholder="搜索 IP 或访问类型..."
            />
          </SurfaceCard>
        )}
      </div>

      {/* Storage Modal */}
      <ModalDialog
        open={storageModalOpen}
        onOpenChange={setStorageModalOpen}
        title={editingStorage ? "编辑存储源" : "新增存储源"}
        footer={
          <>
            <Button variant="outline" onClick={() => setStorageModalOpen(false)}>取消</Button>
            <Button variant="primary" loading={saveStorageMut.isPending} onClick={() => saveStorageMut.mutate()}>保存</Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Input value={storageForm.storageCode} disabled={Boolean(editingStorage)} onChange={(e) => setStorageForm({ ...storageForm, storageCode: e.target.value })} placeholder="存储编码" />
            <Input value={storageForm.storageName} onChange={(e) => setStorageForm({ ...storageForm, storageName: e.target.value })} placeholder="存储名称" />
          </div>
          <Select
            value={storageForm.storageType}
            onValueChange={(v) => setStorageForm({ ...storageForm, storageType: v })}
            options={[
              { value: "LOCAL", label: "本地磁盘 (LOCAL)" },
              { value: "MINIO", label: "MinIO S3" },
              { value: "OSS", label: "阿里云 OSS" },
              { value: "S3", label: "AWS S3" }
            ]}
          />
          <Input value={storageForm.endpoint} onChange={(e) => setStorageForm({ ...storageForm, endpoint: e.target.value })} placeholder="Endpoint URL（对象存储必填）" />
          <div className="grid grid-cols-2 gap-3">
            <Input value={storageForm.bucketDefault} onChange={(e) => setStorageForm({ ...storageForm, bucketDefault: e.target.value })} placeholder="默认 Bucket" />
            <Input value={storageForm.basePath} onChange={(e) => setStorageForm({ ...storageForm, basePath: e.target.value })} placeholder="本地根目录" />
          </div>
        </div>
      </ModalDialog>

      {/* Route Modal */}
      <ModalDialog
        open={routeModalOpen}
        onOpenChange={setRouteModalOpen}
        title={editingRoute ? "编辑上传路由" : "新增上传路由"}
        footer={
          <>
            <Button variant="outline" onClick={() => setRouteModalOpen(false)}>取消</Button>
            <Button variant="primary" loading={saveRouteMut.isPending} onClick={() => saveRouteMut.mutate()}>保存</Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <Input value={routeForm.routeName} onChange={(e) => setRouteForm({ ...routeForm, routeName: e.target.value })} placeholder="路由名称" />
          <div className="grid grid-cols-2 gap-3">
            <Input value={routeForm.bizType} onChange={(e) => setRouteForm({ ...routeForm, bizType: e.target.value })} placeholder="业务类型（如 AVATAR）" />
            <Input value={routeForm.targetDir} onChange={(e) => setRouteForm({ ...routeForm, targetDir: e.target.value })} placeholder="目标目录" />
          </div>
          <Input value={routeForm.allowedExts} onChange={(e) => setRouteForm({ ...routeForm, allowedExts: e.target.value })} placeholder="允许后缀（逗号分隔）" />
        </div>
      </ModalDialog>

      {/* Policy Modal */}
      <ModalDialog
        open={policyModalOpen}
        onOpenChange={setPolicyModalOpen}
        title={editingPolicy ? "编辑生命周期策略" : "新增生命周期策略"}
        footer={
          <>
            <Button variant="outline" onClick={() => setPolicyModalOpen(false)}>取消</Button>
            <Button variant="primary" loading={savePolicyMut.isPending} onClick={() => savePolicyMut.mutate()}>保存</Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Input value={policyForm.policyCode} disabled={Boolean(editingPolicy)} onChange={(e) => setPolicyForm({ ...policyForm, policyCode: e.target.value })} placeholder="策略编码" />
            <Input value={policyForm.policyName} onChange={(e) => setPolicyForm({ ...policyForm, policyName: e.target.value })} placeholder="策略名称" />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <Input type="number" value={policyForm.retentionDays} onChange={(e) => setPolicyForm({ ...policyForm, retentionDays: Number(e.target.value) || 365 })} placeholder="保留天" />
            <Input type="number" value={policyForm.archiveAfterDays} onChange={(e) => setPolicyForm({ ...policyForm, archiveAfterDays: Number(e.target.value) || 90 })} placeholder="归档天" />
            <Input type="number" value={policyForm.deleteAfterDays} onChange={(e) => setPolicyForm({ ...policyForm, deleteAfterDays: Number(e.target.value) || 730 })} placeholder="销毁天" />
          </div>
          <div className="flex items-center justify-between rounded-lg border border-line px-3 py-2 text-xs">
            <span>启用 SHA-256 重复文件去重</span>
            <Switch checked={policyForm.deduplicateEnabled} onCheckedChange={(v) => setPolicyForm({ ...policyForm, deduplicateEnabled: v })} />
          </div>
        </div>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(deletingStorage)}
        onOpenChange={(o) => !o && setDeletingStorage(null)}
        title="确认删除存储源？"
        description={`将移除存储源配置「${deletingStorage?.storageName}」。`}
        danger
        loading={deleteStorageMut.isPending}
        onConfirm={() => {
          if (deletingStorage) deleteStorageMut.mutate(deletingStorage.id);
        }}
      />
    </ControlSurface>
  );
}

export default FileCenterView;
