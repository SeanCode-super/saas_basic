import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { FileText, Hammer, Pencil, Play, Plus, RefreshCw, RotateCcw, Square, Terminal, Trash2, Upload } from "lucide-react";
import {
  checkAppServicePort,
  deleteAppService,
  fetchAppArtifacts,
  fetchAppBuildLogs,
  fetchAppBuildRecords,
  fetchAppRecentLogs,
  fetchAppServices,
  restartAppService,
  rollbackAppArtifact,
  saveAppService,
  startAppService,
  stopAppService,
  triggerAppBuild,
  uploadAppArtifact,
  type AppServiceItem
} from "@saas-basics/core-sdk/api/devops";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import { formatDateTime } from "@saas-basics/shared-domain";
import {
  Button,
  ConfirmDialog,
  ControlSurface,
  Input,
  KpiStrip,
  ModalDialog,
  ProDataTable,
  SegmentedTabs,
  Select,
  StatusBadge,
  SurfaceCard,
  WorkspaceDrawer
} from "@saas-basics/ui";

export default function AppServiceView() {
  const qc = useQueryClient();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AppServiceItem | null>(null);
  const [deleting, setDeleting] = useState<AppServiceItem | null>(null);
  const [inspectSvc, setInspectSvc] = useState<AppServiceItem | null>(null);
  const [drawerTab, setDrawerTab] = useState<"logs" | "builds" | "artifacts">("logs");
  const [selectedBuildId, setSelectedBuildId] = useState<number | null>(null);
  const [uploadingArtifact, setUploadingArtifact] = useState(false);

  const [form, setForm] = useState<Partial<AppServiceItem>>({
    serviceCode: "",
    serviceName: "",
    serviceType: "JAR",
    serviceGroup: "CORE",
    driverType: "HOST_PROCESS",
    workDir: ".",
    startCmd: "",
    port: 8080,
    healthUrl: ""
  });

  const servicesQ = useQuery({ queryKey: ["devops", "services"], queryFn: fetchAppServices });
  const logsQ = useQuery({
    queryKey: ["devops", "logs", inspectSvc?.id ?? 0],
    queryFn: () => fetchAppRecentLogs(inspectSvc!.id, 200),
    enabled: Boolean(inspectSvc && drawerTab === "logs")
  });
  const buildsQ = useQuery({
    queryKey: ["devops", "builds", inspectSvc?.id ?? 0],
    queryFn: () => fetchAppBuildRecords(inspectSvc!.id),
    enabled: Boolean(inspectSvc && drawerTab === "builds")
  });
  const artifactsQ = useQuery({
    queryKey: ["devops", "artifacts", inspectSvc?.id ?? 0],
    queryFn: () => fetchAppArtifacts(inspectSvc!.id),
    enabled: Boolean(inspectSvc && drawerTab === "artifacts")
  });
  const buildLogsQ = useQuery({
    queryKey: ["devops", "build-logs", selectedBuildId ?? 0],
    queryFn: () => fetchAppBuildLogs(selectedBuildId!),
    enabled: Boolean(selectedBuildId && drawerTab === "builds")
  });

  const saveMut = useMutation({
    mutationFn: () => saveAppService(form, editing?.id),
    onSuccess: () => {
      toast.success(editing ? "服务配置已更新" : "应用服务已注册");
      setModalOpen(false);
      void qc.invalidateQueries({ queryKey: ["devops", "services"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "保存服务失败"))
  });

  const opMut = useMutation({
    mutationFn: async ({ id, op }: { id: number; op: "start" | "stop" | "restart" | "build" }): Promise<void> => {
      if (op === "start") await startAppService(id);
      else if (op === "stop") await stopAppService(id);
      else if (op === "restart") await restartAppService(id);
      else await triggerAppBuild(id);
    },
    onSuccess: () => {
      toast.success("运维指令已下发执行");
      void qc.invalidateQueries({ queryKey: ["devops", "services"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "执行运维操作失败"))
  });

  const deleteMut = useMutation({
    mutationFn: (id: number) => deleteAppService(id),
    onSuccess: () => {
      toast.success("应用服务已移除");
      setDeleting(null);
      void qc.invalidateQueries({ queryKey: ["devops", "services"] });
    }
  });

  const rollbackMut = useMutation({
    mutationFn: ({ serviceId, artifactId }: { serviceId: number; artifactId: number }) =>
      rollbackAppArtifact(serviceId, artifactId),
    onSuccess: (res) => {
      toast.success(res.message || "已触发版本回滚");
      void qc.invalidateQueries({ queryKey: ["devops", "services"] });
      void qc.invalidateQueries({ queryKey: ["devops", "artifacts", inspectSvc?.id ?? 0] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "版本回滚失败"))
  });

  const services = servicesQ.data ?? [];

  const columns: ColumnDef<AppServiceItem, unknown>[] = [
    {
      accessorKey: "serviceName",
      header: "应用服务 / 编码",
      cell: ({ row }) => (
        <div>
          <div className="font-medium text-fg">{row.original.serviceName}</div>
          <div className="font-mono text-[11px] text-fg-muted">{row.original.serviceCode} · {row.original.serviceType}</div>
        </div>
      )
    },
    {
      accessorKey: "port",
      header: "端口 / PID",
      size: 132,
      cell: ({ row }) => (
        <span className="font-mono text-xs">
          :{row.original.port ?? "-"} {row.original.currentPid ? `(PID ${row.original.currentPid})` : ""}
        </span>
      )
    },
    {
      accessorKey: "status",
      header: "运行态",
      size: 108,
      meta: { align: "center" },
      cell: ({ row }) => (
        <StatusBadge
          tone={
            row.original.status === "RUNNING"
              ? "success"
              : row.original.status === "ERROR"
                ? "danger"
                : "neutral"
          }
          dot
        >
          {row.original.status}
        </StatusBadge>
      )
    },
    {
      id: "ops",
      header: "发布与生命周期",
      size: 260,
      meta: { align: "right" },
      cell: ({ row }) => (
        <div className="inline-flex gap-1">
          {row.original.status === "RUNNING" ? (
            <>
              <Button variant="outline" size="xs" onClick={() => opMut.mutate({ id: row.original.id, op: "restart" })}>
                <RotateCcw className="h-3 w-3" />
                重启
              </Button>
              <Button variant="dangerOutline" size="xs" onClick={() => opMut.mutate({ id: row.original.id, op: "stop" })}>
                <Square className="h-3 w-3" />
                停止
              </Button>
            </>
          ) : (
            <Button variant="soft" size="xs" onClick={() => opMut.mutate({ id: row.original.id, op: "start" })}>
              <Play className="h-3 w-3" />
              启动
            </Button>
          )}
          <Button variant="ghost" size="iconSm" onClick={() => opMut.mutate({ id: row.original.id, op: "build" })} title="触发构建">
            <Hammer className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="iconSm"
            onClick={() => {
              setInspectSvc(row.original);
              setDrawerTab("logs");
            }}
            title="日志与版本制品"
          >
            <Terminal className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="iconSm"
            onClick={() => {
              setEditing(row.original);
              setForm(row.original);
              setModalOpen(true);
            }}
            title="编辑"
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button variant="ghost" size="iconSm" onClick={() => setDeleting(row.original)} title="删除">
            <Trash2 className="h-3.5 w-3.5 text-danger" />
          </Button>
        </div>
      )
    }
  ];

  return (
    <ControlSurface title="应用发布与 DevOps 服务托管">
      <div className="flex flex-col gap-4">
        <KpiStrip
          columns={4}
          items={[
            { label: "托管服务总数", value: services.length, tone: "brand" },
            { label: "运行中服务", value: services.filter((s) => s.status === "RUNNING").length, tone: "success" },
            { label: "已停止服务", value: services.filter((s) => s.status === "STOPPED").length },
            { label: "健康检查通过", value: services.filter((s) => s.healthOk).length, tone: "success" }
          ]}
        />

        <SurfaceCard>
          <ProDataTable
            tableId="devops-services"
            data={services}
            columns={columns}
            loading={servicesQ.isLoading}
            searchPlaceholder="搜索服务名称、编码或端口..."
            toolbarRight={
              <>
                <Button variant="outline" size="xs" onClick={() => void servicesQ.refetch()}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  刷新状态
                </Button>
                <Button
                  variant="primary"
                  size="xs"
                  onClick={() => {
                    setEditing(null);
                    setForm({
                      serviceCode: "",
                      serviceName: "",
                      serviceType: "JAR",
                      serviceGroup: "CORE",
                      driverType: "HOST_PROCESS",
                      workDir: ".",
                      startCmd: "",
                      port: 8080,
                      healthUrl: ""
                    });
                    setModalOpen(true);
                  }}
                >
                  <Plus className="h-3.5 w-3.5" />
                  注册应用服务
                </Button>
              </>
            }
          />
        </SurfaceCard>
      </div>

      <ModalDialog
        open={modalOpen}
        onOpenChange={setModalOpen}
        title={editing ? `编辑服务 · ${editing.serviceCode}` : "注册 DevOps 应用服务"}
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)}>取消</Button>
            <Button variant="primary" loading={saveMut.isPending} onClick={() => saveMut.mutate()}>保存</Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Input value={form.serviceCode ?? ""} disabled={Boolean(editing)} onChange={(e) => setForm({ ...form, serviceCode: e.target.value })} placeholder="服务编码" />
            <Input value={form.serviceName ?? ""} onChange={(e) => setForm({ ...form, serviceName: e.target.value })} placeholder="服务名称" />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <Select
              value={form.serviceType ?? "JAR"}
              onValueChange={(v) => setForm({ ...form, serviceType: v as AppServiceItem["serviceType"] })}
              options={[
                { value: "JAR", label: "Java JAR" },
                { value: "NODE", label: "Node.js" },
                { value: "DOCKER", label: "Docker" },
                { value: "SCRIPT", label: "Shell Script" }
              ]}
            />
            <Input type="number" value={form.port ?? 8080} onChange={(e) => setForm({ ...form, port: Number(e.target.value) || 8080 })} placeholder="端口" />
            <Button
              variant="outline"
              size="md"
              onClick={() =>
                void checkAppServicePort(form.port ?? 8080, editing?.id).then((res) =>
                  res.available ? toast.success(res.message || "端口可用") : toast.warning(res.message || "端口已占用")
                )
              }
            >
              检测端口
            </Button>
          </div>
          <Input value={form.workDir ?? ""} onChange={(e) => setForm({ ...form, workDir: e.target.value })} placeholder="工作目录" />
          <Input value={form.startCmd ?? ""} onChange={(e) => setForm({ ...form, startCmd: e.target.value })} placeholder="启动命令" />
          <Input value={form.healthUrl ?? ""} onChange={(e) => setForm({ ...form, healthUrl: e.target.value })} placeholder="健康检查 URL" />
        </div>
      </ModalDialog>

      <WorkspaceDrawer
        open={Boolean(inspectSvc)}
        onOpenChange={(o) => !o && setInspectSvc(null)}
        title={`运维控制台 · ${inspectSvc?.serviceName || ""}`}
        width="680px"
      >
        <div className="flex flex-col gap-3">
          <SegmentedTabs
            value={drawerTab}
            onChange={setDrawerTab}
            options={[
              { value: "logs", label: "实时运行日志" },
              { value: "builds", label: "构建记录" },
              { value: "artifacts", label: "版本制品回滚" }
            ]}
          />
          {drawerTab === "logs" && (
            <pre className="max-h-[540px] overflow-auto rounded-xl border border-line bg-surface-subtle p-3 font-mono text-[11.5px] leading-relaxed text-fg-secondary">
              {(logsQ.data ?? []).join("\n") || "暂无最近运行日志"}
            </pre>
          )}
          {drawerTab === "builds" && (
            <div className="flex flex-col gap-2">
              {(buildsQ.data ?? []).map((b) => (
                <div key={b.id} className="rounded-xl border border-line bg-surface-subtle p-3 text-xs space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-fg">{b.buildNo}</span>
                    <div className="flex items-center gap-1.5">
                      <StatusBadge tone={b.status === "SUCCESS" ? "success" : "warning"}>{b.status}</StatusBadge>
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={() => setSelectedBuildId((cur) => (cur === b.id ? null : b.id))}
                      >
                        <FileText className="h-3 w-3" />
                        {selectedBuildId === b.id ? "收起日志" : "构建日志"}
                      </Button>
                    </div>
                  </div>
                  <div className="text-[11px] text-fg-muted">{formatDateTime(b.startTime)} · {b.durationMs ?? 0}ms</div>
                  {selectedBuildId === b.id && (
                    <pre className="max-h-60 overflow-auto rounded-lg bg-slate-950 p-2.5 font-mono text-[11px] text-slate-200">
                      {buildLogsQ.isLoading
                        ? "加载构建日志中..."
                        : (buildLogsQ.data ?? []).join("\n") || "暂无构建日志输出"}
                    </pre>
                  )}
                </div>
              ))}
            </div>
          )}
          {drawerTab === "artifacts" && (
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between rounded-xl border border-dashed border-line bg-surface-subtle/50 px-3 py-2 text-xs">
                <span className="text-fg-secondary">支持上传本地构建产物（.jar / .zip / .tar.gz）并登记版本</span>
                <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-brand px-2.5 py-1 text-xs font-medium text-white hover:opacity-90">
                  <Upload className="h-3.5 w-3.5" />
                  {uploadingArtifact ? "上传中..." : "上传制品包"}
                  <input
                    type="file"
                    className="hidden"
                    disabled={uploadingArtifact || !inspectSvc}
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file || !inspectSvc) return;
                      setUploadingArtifact(true);
                      try {
                        await uploadAppArtifact(inspectSvc.id, file, `手动上传 ${file.name}`);
                        toast.success(`制品 ${file.name} 已上传归档`);
                        void qc.invalidateQueries({ queryKey: ["devops", "artifacts", inspectSvc.id] });
                      } catch (err) {
                        toast.error(extractApiErrorMessage(err, "上传制品失败"));
                      } finally {
                        setUploadingArtifact(false);
                        e.target.value = "";
                      }
                    }}
                  />
                </label>
              </div>
              {(artifactsQ.data ?? []).map((a) => (
                <div key={a.id} className="flex items-center justify-between rounded-xl border border-line bg-surface-subtle p-3 text-xs">
                  <div>
                    <div className="font-mono font-semibold text-fg">{a.versionTag} · {a.fileName}</div>
                    <div className="text-[11px] text-fg-muted">{formatDateTime(a.createdAt)} · MD5 {a.fileMd5?.slice(0, 10)}</div>
                  </div>
                  {a.isCurrent ? (
                    <StatusBadge tone="success">当前版本</StatusBadge>
                  ) : (
                    <Button
                      variant="outline"
                      size="xs"
                      onClick={() => inspectSvc && rollbackMut.mutate({ serviceId: inspectSvc.id, artifactId: a.id })}
                    >
                      回滚至此版
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </WorkspaceDrawer>

      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="确认移除应用服务？"
        description={`将移除「${deleting?.serviceName}」的托管配置。`}
        danger
        loading={deleteMut.isPending}
        onConfirm={() => {
          if (deleting) deleteMut.mutate(deleting.id);
        }}
      />
    </ControlSurface>
  );
}
