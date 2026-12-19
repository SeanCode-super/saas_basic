import { useState } from "react";
import { Input, Text, View } from "@tarojs/components";
import { MobileHeader } from "@/components/MobileHeader";
import { mobileApi } from "@/services/api";
import { nav, ui } from "@/platform/bridge";

export default function ProfilePasswordPage() {
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPwd, setConfirmPwd] = useState("");
  const [saving, setSaving] = useState(false);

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
      await mobileApi.updatePassword(oldPassword, newPassword);
      ui.toast("密码修改成功", "success");
      nav.back();
    } catch (err) {
      ui.toast(err instanceof Error ? err.message : "修改失败");
    } finally {
      setSaving(false);
    }
  };

  return (
    <View className="m-page m-page--inner">
      <MobileHeader title="修改安全密码" showBack />
      <View className="m-container">
        <View className="m-card m-col" style={{ gap: "12px" }}>
          <Input className="m-input" password value={oldPassword} onInput={(e) => setOldPassword(e.detail.value)} placeholder="原密码" />
          <Input className="m-input" password value={newPassword} onInput={(e) => setNewPassword(e.detail.value)} placeholder="新密码（至少 8 位）" />
          <Input className="m-input" password value={confirmPwd} onInput={(e) => setConfirmPwd(e.detail.value)} placeholder="确认新密码" />
          <View className="m-btn m-btn-primary m-btn-block" onClick={() => { if (!saving) void handleSave(); }}>
            <Text>{saving ? "提交中..." : "确认修改密码"}</Text>
          </View>
        </View>
      </View>
    </View>
  );
}
