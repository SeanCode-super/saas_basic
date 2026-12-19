import { toast } from "sonner";
import { CheckCircle2, Copy, Download, KeyRound, RefreshCw } from "lucide-react";
import type { TransportSecurityOverview } from "@saas-basics/core-sdk/api/system";
import { Button, ModalDialog, StatusBadge } from "@saas-basics/ui";
import { useAuthStore } from "@/stores/auth";

export interface TransportKeyManagerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  overview?: TransportSecurityOverview;
  rotating: boolean;
  activating: boolean;
  onRotate: () => void;
  onActivate: (keyId: string) => void;
}

export function TransportKeyManagerDialog({
  open,
  onOpenChange,
  overview,
  rotating,
  activating,
  onRotate,
  onActivate
}: TransportKeyManagerDialogProps) {
  const canWrite = useAuthStore((s) => s.hasPermission("system:config:write"));
  const keys = overview?.keySummary?.retainedKeys ?? [];

  const copyText = (text: string, label: string) => {
    if (navigator.clipboard) {
      void navigator.clipboard.writeText(text);
    }
    toast.success(`已复制${label}`);
  };

  const exportKeyRingJson = () => {
    if (!overview) return;
    const blob = new Blob([JSON.stringify(overview, null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `transport-security-keyring-v${overview.policyVersion || 1}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("已导出当前密钥环与传输安全策略快照");
  };

  return (
    <ModalDialog
      open={open}
      onOpenChange={onOpenChange}
      maxWidth="760px"
      title="传输安全密钥环托管中心"
      description="支持无中断平滑轮换（Grace Window 多代密钥共存）、SHA-256 指纹核验与活跃密钥切换"
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <Button variant="secondary" size="sm" onClick={exportKeyRingJson}>
            <Download className="h-3.5 w-3.5" />
            导出策略与公钥快照
          </Button>
          <div className="flex items-center gap-2">
            {canWrite && (
              <Button variant="soft" size="sm" loading={rotating} onClick={onRotate}>
                <RefreshCw className="h-3.5 w-3.5" />
                立即轮换生成新密钥
              </Button>
            )}
            <Button variant="primary" size="sm" onClick={() => onOpenChange(false)}>
              关闭
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line-subtle bg-surface-subtle/60 px-3.5 py-2.5">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-brand" />
            <span className="font-medium text-fg">当前算法：{overview?.algorithm || "X25519 + AES-256-GCM"}</span>
          </div>
          <div className="flex items-center gap-3 text-fg-muted">
            <span>策略版本：v{overview?.policyVersion ?? 1}</span>
            <span>保留历史密钥：{keys.length} 代</span>
          </div>
        </div>

        <div className="max-h-[380px] space-y-2.5 overflow-y-auto">
          {keys.map((k) => (
            <div
              key={k.keyId}
              className="rounded-xl border border-line-subtle bg-surface p-3.5 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-fg">{k.keyId}</span>
                  {k.active ? (
                    <StatusBadge tone="success">
                      <CheckCircle2 className="mr-1 inline h-3 w-3" />
                      当前活跃密钥
                    </StatusBadge>
                  ) : (
                    <StatusBadge tone="neutral">宽限期保留</StatusBadge>
                  )}
                  <StatusBadge tone="primary">{k.keySource}</StatusBadge>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={() => copyText(k.fingerprintSha256, "SHA-256 指纹")}
                  >
                    <Copy className="h-3 w-3" />
                    复制指纹
                  </Button>
                  {canWrite && !k.active && (
                    <Button
                      variant="outline"
                      size="xs"
                      loading={activating}
                      onClick={() => onActivate(k.keyId)}
                    >
                      切换为活跃
                    </Button>
                  )}
                </div>
              </div>
              <div className="rounded-lg bg-surface-subtle px-2.5 py-1.5 font-mono text-[11px] text-fg-muted break-all">
                SHA-256: {k.fingerprintSha256}
              </div>
            </div>
          ))}
          {keys.length === 0 && (
            <div className="py-10 text-center text-fg-muted">暂无密钥环记录</div>
          )}
        </div>
      </div>
    </ModalDialog>
  );
}
