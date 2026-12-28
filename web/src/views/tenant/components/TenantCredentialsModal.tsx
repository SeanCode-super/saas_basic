import { toast } from "sonner";
import { CheckCircle2, Copy, KeyRound, Link2 } from "lucide-react";
import type { TenantCreateReceipt } from "@saas-basics/core-sdk/api/tenant";
import { buildTenantSubdomainUrl } from "@saas-basics/core-sdk";
import { Button, InlineAlert, ModalDialog, StatusBadge } from "@saas-basics/ui";
import { copyTextToClipboard } from "../tenantHelpers";

export interface TenantCredentialsModalProps {
  receipt: TenantCreateReceipt | null;
  onClose: () => void;
}

export function TenantCredentialsModal({ receipt, onClose }: TenantCredentialsModalProps) {
  const isPersonalOrTeam = receipt?.workspaceKind === "PERSONAL" || receipt?.workspaceKind === "TEAM";
  const spaceLabel =
    receipt?.workspaceKind === "PERSONAL"
      ? "个人空间"
      : receipt?.workspaceKind === "TEAM"
        ? "团队空间"
        : "企业租户";
  const accountLabel = isPersonalOrTeam ? "登录账号" : "初始管理员账号";
  const loginUrl = receipt
    ? isPersonalOrTeam && typeof window !== "undefined"
      ? `${window.location.origin}/login`
      : buildTenantSubdomainUrl(receipt.tenantCode)
    : "";

  const handleCopy = async (value: string, label: string) => {
    const ok = await copyTextToClipboard(value);
    if (ok) {
      toast.success(`已复制${label}`);
    } else {
      toast.error(`复制${label}失败，请手动选中复制`);
    }
  };

  const handleCopyFullReceipt = async () => {
    if (!receipt) return;
    const text = [
      `${spaceLabel}：${receipt.tenantName}${isPersonalOrTeam ? "" : ` (${receipt.tenantCode})`}`,
      `${isPersonalOrTeam ? "登录地址" : "专属登录地址"}：${loginUrl}`,
      `${accountLabel}：${receipt.initialAdmin.username}`,
      `初始临时密码：${receipt.initialAdmin.temporaryPassword}`
    ].join("\n");
    await handleCopy(text, "完整交付凭据");
  };

  return (
    <ModalDialog
      open={Boolean(receipt)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={
        <span className="inline-flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-success" />
          {isPersonalOrTeam ? `${spaceLabel}已开通 · 初始登录凭据` : "租户已开通 · 初始管理员凭据回执"}
        </span>
      }
      description={
        isPersonalOrTeam
          ? "独立工作空间、房产模块及 14 天试用权益已自动初始化，可直接发送以下账号密码给客户登录。"
          : "底层权限基线与订阅配额已自动初始化完成，请安全交付以下登录信息。"
      }
      maxWidth="540px"
      footer={
        <>
          <Button variant="outline" onClick={() => void handleCopyFullReceipt()}>
            <Copy className="h-3.5 w-3.5" />
            一键复制全部凭据
          </Button>
          <Button variant="primary" onClick={onClose}>
            我已妥善保存
          </Button>
        </>
      }
    >
      {receipt && (
        <div className="flex flex-col gap-3.5">
          <InlineAlert tone="warning" title="初始临时密码仅在此回执中显示一次">
            关闭弹窗后系统将不再回显明文密码，建议管理员首次登录后立即修改密码并开启 MFA。
          </InlineAlert>

          <div className="rounded-xl border border-line bg-surface-subtle p-3.5 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 border-b border-line-subtle pb-2.5">
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-fg">{receipt.tenantName}</div>
                <div className="mt-0.5 text-xs font-mono text-fg-muted">{receipt.tenantCode}</div>
              </div>
              <StatusBadge tone="primary">{receipt.packageName || "默认套餐"}</StatusBadge>
            </div>

            <div className="flex flex-col gap-2 text-xs">
              <div className="flex items-center justify-between gap-2 rounded-lg border border-line bg-surface px-3 py-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] text-fg-muted">
                    <Link2 className="h-3 w-3" />
                    {isPersonalOrTeam ? "登录入口" : "专属登录入口"}
                  </div>
                  <div className="mt-0.5 truncate font-mono text-fg">{loginUrl}</div>
                </div>
                <Button variant="ghost" size="xs" onClick={() => void handleCopy(loginUrl, "登录地址")}>
                  <Copy className="h-3 w-3" />
                  复制
                </Button>
              </div>

              <div className="flex items-center justify-between gap-2 rounded-lg border border-line bg-surface px-3 py-2">
                <div className="min-w-0">
                  <div className="text-[11px] text-fg-muted">{accountLabel}</div>
                  <div className="mt-0.5 font-mono text-[13px] font-semibold text-fg select-all">
                    {receipt.initialAdmin.username}
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => void handleCopy(receipt.initialAdmin.username, accountLabel)}
                >
                  <Copy className="h-3 w-3" />
                  复制
                </Button>
              </div>

              <div className="flex items-center justify-between gap-2 rounded-lg border border-brand-border bg-brand-soft/45 px-3 py-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] text-brand-text">
                    <KeyRound className="h-3 w-3" />
                    初始临时密码
                  </div>
                  <div className="mt-0.5 font-mono text-[14px] font-bold tracking-wide text-fg select-all">
                    {receipt.initialAdmin.temporaryPassword}
                  </div>
                </div>
                <Button
                  variant="soft"
                  size="xs"
                  onClick={() => void handleCopy(receipt.initialAdmin.temporaryPassword, "临时密码")}
                >
                  <Copy className="h-3 w-3" />
                  复制密码
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </ModalDialog>
  );
}
