import { useEffect, useState } from "react";
import { Input, Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import { MobileHeader } from "@/components/MobileHeader";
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
      <View className="m-container">
        <View className="m-card m-col" style={{ gap: "12px" }}>
          <View className="m-col">
            <Text className="m-subtitle">显示昵称</Text>
            <Input className="m-input" value={nickname} onInput={(e) => setNickname(e.detail.value)} />
          </View>
          <View className="m-col">
            <Text className="m-subtitle">手机号码</Text>
            <Input className="m-input" value={mobile} onInput={(e) => setMobile(e.detail.value)} />
          </View>
          <View className="m-col">
            <Text className="m-subtitle">电子邮箱</Text>
            <Input className="m-input" value={email} onInput={(e) => setEmail(e.detail.value)} />
          </View>
          <View className="m-btn m-btn-primary m-btn-block" onClick={() => { if (!saving) void handleSave(); }}>
            <Text>{saving ? "保存中..." : "保存资料"}</Text>
          </View>
        </View>
      </View>
    </View>
  );
}
