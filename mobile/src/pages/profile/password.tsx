import { useState } from "react";
import { Input, Text, View } from "@tarojs/components";
import { useLoad } from "@tarojs/taro";
import { MobileHeader } from "@/components/MobileHeader";
import { MobileFormGroup, MobileFormRow } from "@/components/ui/MobileFormGroup";
import { mobileApi } from "@/services/api";
import { useAuthStore } from "@/stores/auth";
import { nav, ui } from "@/platform/bridge";

export default function ProfilePasswordPage() {
  const [forced, setForced] = useState(false);
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPwd, setConfirmPwd] = useState("");
  const [saving, setSaving] = useState(false);

  useLoad((query) => {
    if (query?.forced === "1") {
      setForced(true);
    }
  });

  const handleSave = async () => {
    if (!oldPassword || !newPassword) {
      ui.toast("请填写原密码和新密码");
      return;
    }
    if (newPassword !== confirmPwd) {
      ui.toast("两次输入的新密码不一致");
      return;
    }
    setSaving(true);
    try {
      const currentUser = useAuthStore.getState().user;
      await mobileApi.updatePassword(oldPassword, newPassword);
      // Password update invalidates the workspace session bound to the previous password_changed_at.
      if (currentUser?.username) {
        try {
          await useAuthStore.getState().login({
            username: currentUser.username,
            password: newPassword,
            tenantCode: currentUser.tenantCode || undefined,
            terminalCode: "h5"
          });
          ui.toast("密码修改成功", "success");
          if (forced) {
            nav.switchTab("/pages/index/index");
          } else {
            nav.back();
          }
          return;
        } catch {
          // Fall back cleanly to login screen when MFA or extra check is required
        }
      }
      ui.toast("密码修改成功，请使用新密码登录", "success");
      await useAuthStore.getState().logout();
      nav.reLaunch("/pages/login/login");
    } catch (err) {
      ui.toast(err instanceof Error ? err.message : "修改失败");
    } finally {
      setSaving(false);
    }
  };

  return (
    <View className="m-page m-page--inner">
      <MobileHeader title={forced ? "首次登录设置新密码" : "修改安全密码"} showBack={!forced} />
      <View className="m-container" style={{ gap: "4px" }}>
        <MobileFormGroup
          title={forced ? "请替换管理员签发的初始临时密码" : "安全密码设置"}
          hint="8–32 位，需包含大小写字母、数字和特殊字符"
        >
          <MobileFormRow label={forced ? "初始临时密码" : "原密码"} required>
            <Input
              className="ds-form-input"
              password
              value={oldPassword}
              onInput={(e) => setOldPassword(e.detail.value)}
              placeholder={forced ? "请输入刚登录使用的临时密码" : "请输入原密码"}
            />
          </MobileFormRow>
          <MobileFormRow label="新密码" required>
            <Input
              className="ds-form-input"
              password
              value={newPassword}
              onInput={(e) => setNewPassword(e.detail.value)}
              placeholder="8–32 位含大小写字母、数字与符号"
            />
          </MobileFormRow>
          <MobileFormRow label="确认新密码" required>
            <Input
              className="ds-form-input"
              password
              value={confirmPwd}
              onInput={(e) => setConfirmPwd(e.detail.value)}
              placeholder="请再次输入新密码"
            />
          </MobileFormRow>
        </MobileFormGroup>

        <View
          className="ds-btn-primary-block"
          style={{ opacity: saving ? 0.6 : 1 }}
          onClick={() => { if (!saving) void handleSave(); }}
        >
          <Text>{saving ? "提交中..." : forced ? "确认修改并进入工作台" : "确认修改密码"}</Text>
        </View>
      </View>
    </View>
  );
}
