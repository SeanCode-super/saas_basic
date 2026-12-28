import { useState, type FormEvent } from "react";
import { KeyRound, LogOut, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import { updateUserPassword } from "@saas-basics/core-sdk/api/profile";
import { Button, InlineAlert, Input, ModalDialog } from "@saas-basics/ui";
import { useAuthStore } from "@/stores/auth";

const PASSWORD_RULE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9\s]).{8,20}$/;

export function ForcePasswordResetModal() {
  const currentUser = useAuthStore((s) => s.currentUser);
  const reauthenticateAfterPasswordReset = useAuthStore((s) => s.reauthenticateAfterPasswordReset);
  const logout = useAuthStore((s) => s.logout);

  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const open = Boolean(currentUser?.needResetPassword);
  if (!open) return null;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    if (!oldPassword) {
      setError("请输入当前使用的初始临时密码。");
      return;
    }
    if (!PASSWORD_RULE.test(newPassword) || newPassword.trim() !== newPassword) {
      setError("新密码须为 8–20 位，且同时包含大写字母、小写字母、数字和特殊字符（首尾不含空格）。");
      return;
    }
    if (newPassword === oldPassword) {
      setError("新密码不能与初始临时密码相同。");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("两次输入的新密码不一致。");
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      await updateUserPassword({ oldPassword, newPassword });
      // Password update revokes workspace session tokens bound to the old password_changed_at.
      // Cleanly re-authenticate with the new password so the workspace session binds to the new revision.
      const username = currentUser?.username;
      const tenantCode = currentUser?.tenantCode;
      setOldPassword("");
      setNewPassword("");
      setConfirmPassword("");
      if (username) {
        try {
          await reauthenticateAfterPasswordReset({
            username,
            password: newPassword,
            tenantCode: tenantCode || undefined
          });
          toast.success("新密码设置成功，已为您刷新安全会话");
          return;
        } catch {
          // If MFA or secondary check is required, fall back cleanly to login screen
        }
      }
      toast.success("新密码设置成功，请使用新密码重新登录");
      await logout();
    } catch (err) {
      setError(extractApiErrorMessage(err, "修改密码失败，请核对初始密码后重试"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onOpenChange={() => {
        // Blocking security dialog until user sets their own password or signs out
      }}
      title={
        <span className="inline-flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-warning" />
          首次登录安全校验 · 请设置新密码
        </span>
      }
      description="当前账号正在使用管理员签发的一次性临时密码。为保障客户与交易数据安全，请先修改为您的个人密码后再继续使用。"
      maxWidth="460px"
    >
      <form noValidate onSubmit={(e) => void handleSubmit(e)}>
        <fieldset disabled={submitting} className="grid gap-3">
          <InlineAlert tone="info" title="密码复杂度要求">
            长度 8–20 位，必须包含大写字母、小写字母、数字和特殊字符（如 @#$%!）。
          </InlineAlert>

          <label className="grid gap-1 text-xs text-fg-secondary">
            <span>当前初始临时密码</span>
            <Input
              type="password"
              value={oldPassword}
              autoComplete="current-password"
              placeholder="输入刚登录使用的初始临时密码"
              onChange={(e) => {
                setOldPassword(e.target.value);
                if (error) setError("");
              }}
            />
          </label>

          <label className="grid gap-1 text-xs text-fg-secondary">
            <span>设置新密码</span>
            <Input
              type="password"
              value={newPassword}
              autoComplete="new-password"
              placeholder="8–20 位，含大小写字母、数字和特殊字符"
              onChange={(e) => {
                setNewPassword(e.target.value);
                if (error) setError("");
              }}
            />
          </label>

          <label className="grid gap-1 text-xs text-fg-secondary">
            <span>确认新密码</span>
            <Input
              type="password"
              value={confirmPassword}
              autoComplete="new-password"
              placeholder="再次输入新密码"
              onChange={(e) => {
                setConfirmPassword(e.target.value);
                if (error) setError("");
              }}
            />
          </label>

          {error && (
            <p className="text-xs text-danger" role="alert">
              {error}
            </p>
          )}

          <div className="mt-1 flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={submitting}
              onClick={() => void logout()}
            >
              <LogOut className="h-3.5 w-3.5" />
              退出登录
            </Button>
            <Button type="submit" variant="primary" size="md" loading={submitting}>
              <KeyRound className="h-3.5 w-3.5" />
              确认修改并进入工作台
            </Button>
          </div>
        </fieldset>
      </form>
    </ModalDialog>
  );
}
