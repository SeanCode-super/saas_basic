import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Archive, CheckCircle2, Download, FileUp, ShieldAlert, Upload } from "lucide-react";
import {
  downloadTenantSnapshotBlob,
  exportTenantSnapshot,
  restoreTenantSnapshot,
  type TenantRow,
  type TenantSnapshotExportResult,
  type TenantSnapshotRestoreResult
} from "@saas-basics/core-sdk/api/tenant";
import { extractApiErrorMessage, queryKeys } from "@saas-basics/core-sdk";
import { formatBytes, formatDateTime } from "@saas-basics/shared-domain";
import {
  Button,
  ConfirmDialog,
  InlineAlert,
  ModalDialog,
  SegmentedTabs,
  StatusBadge
} from "@saas-basics/ui";
import { useAuthStore } from "@/stores/auth";

export interface TenantSnapshotModalProps {
  tenant: TenantRow | null;
  onClose: () => void;
}

type SnapshotTab = "export" | "restore";

export function TenantSnapshotModal({ tenant, onClose }: TenantSnapshotModalProps) {
  const qc = useQueryClient();
  const canExportSnapshot = useAuthStore(
    (s) => s.hasPermission("tenant:snapshot:export") || s.hasPermission("tenant:write")
  );
  const canRestoreSnapshot = useAuthStore(
    (s) => s.hasPermission("tenant:snapshot:restore") || s.hasPermission("tenant:write")
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [tab, setTab] = useState<SnapshotTab>("export");
  const [exportResult, setExportResult] = useState<TenantSnapshotExportResult | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [restoreResult, setRestoreResult] = useState<TenantSnapshotRestoreResult | null>(null);
  const [applyConfirmOpen, setApplyConfirmOpen] = useState(false);

  const exportMut = useMutation({
    mutationFn: () => exportTenantSnapshot(tenant!.id),
    onSuccess: (res) => {
      setExportResult(res);
      toast.success(`租户「${tenant?.tenantName}」ZIP 数据快照已生成`);
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "生成租户数据快照失败"))
  });

  const downloadMut = useMutation({
    mutationFn: async (snapshotId: string) => {
      const blob = await downloadTenantSnapshotBlob(snapshotId);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${snapshotId}.zip`;
      anchor.click();
      URL.revokeObjectURL(url);
    },
    onSuccess: () => toast.success("ZIP 灾备归档包已开始下载"),
    onError: (err) => toast.error(extractApiErrorMessage(err, "下载快照归档包失败"))
  });

  const restoreMut = useMutation({
    mutationFn: ({ file, apply }: { file: File; apply: boolean }) =>
      restoreTenantSnapshot(file, tenant!.id, apply),
    onSuccess: (res, vars) => {
      setRestoreResult(res);
      setApplyConfirmOpen(false);
      toast.success(res.message || (vars.apply ? "租户快照已正式恢复" : "快照校验演练通过"));
      if (vars.apply) {
        void qc.invalidateQueries({ queryKey: queryKeys.tenants.all });
      }
    },
    onError: (err) => {
      setApplyConfirmOpen(false);
      toast.error(extractApiErrorMessage(err, "处理租户快照归档失败"));
    }
  });

  const handleClose = () => {
    setExportResult(null);
    setSelectedFile(null);
    setRestoreResult(null);
    setApplyConfirmOpen(false);
    setTab("export");
    onClose();
  };

  const archiveSize = exportResult?.archiveSizeBytes ?? exportResult?.fileSizeBytes;
  const checksum = exportResult?.checksumSha256 ?? exportResult?.checksum;
  const generatedAt = exportResult?.generatedAt ?? exportResult?.createdAt;

  return (
    <>
      <ModalDialog
        open={Boolean(tenant)}
        onOpenChange={(open) => {
          if (!open) handleClose();
        }}
        title={
          <span className="inline-flex items-center gap-2">
            <Archive className="h-4 w-4 text-brand" />
            租户 ZIP 快照备份与灾备恢复
          </span>
        }
        description={tenant ? `${tenant.tenantName} (${tenant.tenantCode})` : undefined}
        maxWidth="620px"
        footer={
          <Button variant="outline" onClick={handleClose}>
            关闭
          </Button>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <SegmentedTabs
              size="sm"
              value={tab}
              onChange={setTab}
              options={[
                { value: "export", label: "导出 ZIP 备份快照" },
                { value: "restore", label: "上传校验与灾备恢复" }
              ]}
            />
          </div>

          {tab === "export" && (
            <div className="flex flex-col gap-3.5">
              <InlineAlert tone="info" title="按租户边界打包业务快照">
                系统将生成包含 SHA-256 完整性校验与业务表统计的标准化 ZIP 灾备归档包，支持离线冷备与跨环境迁移恢复。
              </InlineAlert>

              <div className="flex items-center gap-2">
                {canExportSnapshot && (
                  <Button
                    variant="primary"
                    size="md"
                    loading={exportMut.isPending}
                    onClick={() => exportMut.mutate()}
                  >
                    <Archive className="h-4 w-4" />
                    {exportResult ? "重新生成最新快照" : "立即生成 ZIP 快照"}
                  </Button>
                )}
                {canExportSnapshot && exportResult?.snapshotId && (
                  <Button
                    variant="soft"
                    size="md"
                    loading={downloadMut.isPending}
                    onClick={() => downloadMut.mutate(exportResult.snapshotId)}
                  >
                    <Download className="h-4 w-4" />
                    下载 ZIP 归档包
                  </Button>
                )}
              </div>

              {exportResult && (
                <div className="rounded-xl border border-line bg-surface-subtle p-4 flex flex-col gap-3 text-xs">
                  <div className="flex items-center justify-between gap-2 border-b border-line-subtle pb-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-fg">
                      <CheckCircle2 className="h-4 w-4 text-success" />
                      快照归档已就绪
                    </span>
                    <StatusBadge tone="success">已生成</StatusBadge>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div>
                      <span className="text-fg-muted">快照编号</span>
                      <div className="mt-0.5 font-mono font-medium text-fg break-all">
                        {exportResult.snapshotId}
                      </div>
                    </div>
                    <div>
                      <span className="text-fg-muted">归档体积 / 生成时间</span>
                      <div className="mt-0.5 tabular-nums text-fg">
                        {formatBytes(archiveSize)} · {formatDateTime(generatedAt)}
                      </div>
                    </div>
                  </div>

                  {checksum && (
                    <div>
                      <span className="text-fg-muted">SHA-256 完整性校验和</span>
                      <div className="mt-0.5 rounded-md border border-line bg-surface px-2.5 py-1.5 font-mono text-[11px] text-fg-secondary break-all">
                        {checksum}
                      </div>
                    </div>
                  )}

                  {exportResult.entityCounts && Object.keys(exportResult.entityCounts).length > 0 && (
                    <div>
                      <span className="text-fg-muted">归档数据表统计</span>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {Object.entries(exportResult.entityCounts).map(([entity, count]) => (
                          <StatusBadge key={entity} tone="neutral">
                            {entity}: {count}
                          </StatusBadge>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {tab === "restore" && (
            <div className="flex flex-col gap-3.5">
              <InlineAlert tone="warning" title="建议先执行演练校验，再执行正式恢复">
                演练校验（Dry-Run）仅解析并验证 ZIP/JSON 归档签名与结构，不会修改任何业务数据；正式恢复将回滚该租户业务表至备份时点。
              </InlineAlert>

              <input
                ref={fileInputRef}
                type="file"
                accept=".zip,.json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null;
                  e.target.value = "";
                  if (file) {
                    setSelectedFile(file);
                    setRestoreResult(null);
                  }
                }}
              />

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line-strong bg-surface-subtle/60 px-4 py-6 text-center transition-colors hover:border-brand hover:bg-brand-soft/30 cursor-pointer"
              >
                <FileUp className="h-6 w-6 text-brand" />
                {selectedFile ? (
                  <div className="flex flex-col items-center gap-0.5">
                    <span className="text-[13px] font-semibold text-fg">{selectedFile.name}</span>
                    <span className="text-xs text-fg-muted tabular-nums">
                      {formatBytes(selectedFile.size)} · 点击可重新选择归档文件
                    </span>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-0.5">
                    <span className="text-[13px] font-medium text-fg">点击选择租户备份归档文件</span>
                    <span className="text-xs text-fg-muted">支持 .zip 或 .json 格式快照包</span>
                  </div>
                )}
              </button>

              {canRestoreSnapshot ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="outline"
                    size="md"
                    disabled={!selectedFile}
                    loading={restoreMut.isPending && !restoreMut.variables?.apply}
                    onClick={() => {
                      if (!selectedFile) return;
                      restoreMut.mutate({ file: selectedFile, apply: false });
                    }}
                  >
                    <Upload className="h-3.5 w-3.5" />
                    仅演练校验 (Dry-Run)
                  </Button>
                  <Button
                    variant="danger"
                    size="md"
                    disabled={!selectedFile}
                    loading={restoreMut.isPending && Boolean(restoreMut.variables?.apply)}
                    onClick={() => setApplyConfirmOpen(true)}
                  >
                    <ShieldAlert className="h-3.5 w-3.5" />
                    执行正式覆盖恢复
                  </Button>
                </div>
              ) : (
                <InlineAlert tone="info" title="只读模式">
                  当前账号缺少租户快照恢复权限（tenant:snapshot:restore）。
                </InlineAlert>
              )}

              {restoreResult && (
                <div className="rounded-xl border border-line bg-surface-subtle p-4 flex flex-col gap-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-fg">{restoreResult.message || "快照处理完成"}</span>
                    <StatusBadge tone="success">{restoreResult.status}</StatusBadge>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-fg-secondary">
                    <div>
                      批次号：<span className="font-mono text-fg">{restoreResult.restoreBatchNo}</span>
                    </div>
                    <div>
                      处理时间：<span className="tabular-nums text-fg">{formatDateTime(restoreResult.restoredAt)}</span>
                    </div>
                  </div>
                  {restoreResult.restoredCounts && Object.keys(restoreResult.restoredCounts).length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {Object.entries(restoreResult.restoredCounts).map(([table, count]) => (
                        <StatusBadge key={table} tone="neutral">
                          {table}: {count} 条
                        </StatusBadge>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </ModalDialog>

      <ConfirmDialog
        open={applyConfirmOpen}
        onOpenChange={setApplyConfirmOpen}
        title="高危确认：正式恢复租户快照"
        description={
          tenant
            ? `确认使用归档「${selectedFile?.name ?? ""}」将租户「${tenant.tenantName}」的业务数据回滚至备份时点吗？备份时间之后新增或变更的数据将被覆盖清除，该操作不可撤销。`
            : ""
        }
        confirmLabel="确认覆盖恢复"
        danger
        loading={restoreMut.isPending}
        onConfirm={() => {
          if (!selectedFile) return;
          restoreMut.mutate({ file: selectedFile, apply: true });
        }}
      />
    </>
  );
}
