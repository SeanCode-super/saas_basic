import { useEffect, useState } from "react";
import { Input, Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import { MobileHeader } from "@/components/MobileHeader";
import { MobileFormGroup, MobileFormRow } from "@/components/ui/MobileFormGroup";
import { mobileApi } from "@/services/api";
import { useAuthStore } from "@/stores/auth";
import { nav, ui } from "@/platform/bridge";

export default function ProfileEditPage() {
  const { user, refreshUser } = useAuthStore();
  const [nickname, setNickname] = useState(user?.nickname || "");
  const [mobile, setMobile] = useState(user?.mobile || "");
  const [email, setEmail] = useState(user?.email || "");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void mobileApi.profile().then((p) => {
      setNickname(p.nickname || "");
      setMobile(p.mobile || "");
      setEmail(p.email || "");
    }).catch((err) => {
      void Taro.showToast({
        title: err instanceof Error ? err.message : "加载个人资料失败",
        icon: "none"
      });
    });
  }, []);

  const handleSave = async () => {
    if (!nickname.trim()) {
      ui.toast("请输入显示昵称");
      return;
    }
    setSaving(true);
    try {
      await mobileApi.updateProfile({ nickname: nickname.trim(), mobile: mobile.trim(), email: email.trim() });
      await refreshUser();
      ui.toast("个人资料已更新", "success");
      nav.back();
    } catch (err) {
      ui.toast(err instanceof Error ? err.message : "保存失败");
    } finally {
      setSaving(false);
    }
  };

  return (
    <View className="m-page m-page--inner">
      <MobileHeader title="编辑个人资料" showBack />
      <View className="m-container" style={{ gap: "4px" }}>
        <MobileFormGroup title="基本信息" hint="用于个人展示与联系">
          <MobileFormRow label="显示昵称" required>
            <Input
              className="ds-form-input"
              value={nickname}
              onInput={(e) => setNickname(e.detail.value)}
              placeholder="请输入显示昵称"
            />
          </MobileFormRow>
          <MobileFormRow label="手机号码">
            <Input
              className="ds-form-input"
              value={mobile}
              onInput={(e) => setMobile(e.detail.value)}
              placeholder="请输入手机号码"
            />
          </MobileFormRow>
          <MobileFormRow label="电子邮箱">
            <Input
              className="ds-form-input"
              value={email}
              onInput={(e) => setEmail(e.detail.value)}
              placeholder="请输入电子邮箱"
            />
          </MobileFormRow>
        </MobileFormGroup>

        <View
          className="ds-btn-primary-block"
          style={{ opacity: saving ? 0.6 : 1 }}
          onClick={() => { if (!saving) void handleSave(); }}
        >
          <Text>{saving ? "保存中..." : "保存资料"}</Text>
        </View>
      </View>
    </View>
  );
}
