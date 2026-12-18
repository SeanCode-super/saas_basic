import { useState } from "react";
import { Image, Input, Text, View } from "@tarojs/components";
import { useAuthStore } from "@/stores/auth";
import { nav, ui } from "@/platform/bridge";

export default function LoginPage() {
  const login = useAuthStore((s) => s.login);
  const [tenantCode, setTenantCode] = useState("platform");
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    if (!username.trim() || !password) {
      ui.toast("请输入账号和密码");
      return;
    }
    setLoading(true);
    try {
      await login({ tenantCode: tenantCode.trim() || "platform", username: username.trim(), password });
      ui.toast("登录成功", "success");
      nav.switchTab("/pages/index/index");
    } catch (err) {
      ui.toast(err instanceof Error ? err.message : "登录失败");
    } finally {
      setLoading(false);
    }
  };

  return (
    <View className="m-page" style={{ padding: "48px 20px 24px" }}>
      <View className="m-col" style={{ alignItems: "center", marginBottom: "28px", gap: "8px" }}>
        <Image
          src="/static/tianshu-logo.png"
          mode="aspectFit"
          style={{ width: "56px", height: "56px", borderRadius: "14px" }}
        />
        <Text style={{ fontSize: "20px", fontWeight: 700, color: "#0f172a" }}>天枢协同云平台</Text>
        <Text className="m-subtitle">Taro 4 · React 跨端企业移动工作台</Text>
      </View>

      <View className="m-card m-col" style={{ gap: "14px" }}>
        <View className="m-col">
          <Text style={{ fontSize: "12px", fontWeight: 600, color: "#475569" }}>企业空间编码</Text>
          <Input
            className="m-input"
            value={tenantCode}
            onInput={(e) => setTenantCode(e.detail.value)}
            placeholder="platform"
          />
        </View>
        <View className="m-col">
          <Text style={{ fontSize: "12px", fontWeight: 600, color: "#475569" }}>登录账号</Text>
          <Input
            className="m-input"
            value={username}
            onInput={(e) => setUsername(e.detail.value)}
            placeholder="请输入账号"
          />
        </View>
        <View className="m-col">
          <Text style={{ fontSize: "12px", fontWeight: 600, color: "#475569" }}>登录密码</Text>
          <Input
            className="m-input"
            password
            value={password}
            onInput={(e) => setPassword(e.detail.value)}
            placeholder="请输入密码"
          />
        </View>
        <View
          className="m-btn m-btn-primary m-btn-block"
          onClick={() => {
            if (!loading) void handleSubmit();
          }}
        >
          <Text>{loading ? "正在登录..." : "立即进入工作台"}</Text>
        </View>
      </View>
    </View>
  );
}
