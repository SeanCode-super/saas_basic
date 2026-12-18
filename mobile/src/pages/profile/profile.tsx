import { Text, View } from "@tarojs/components";
import { useDidShow } from "@tarojs/taro";
import { MobileHeader } from "@/components/MobileHeader";
import { useAuthStore } from "@/stores/auth";
import { nav, ui } from "@/platform/bridge";

const USER_TYPE_LABELS: Record<string, string> = {
  SUPER_ADMIN: "超级管理员",
  SYSTEM: "系统管理",
  PLATFORM: "平台账号",
  TENANT_ADMIN: "租户管理员",
  TENANT: "租户账号",
  TENANT_USER: "企业成员",
  EMPLOYEE: "员工账号",
  EXTERNAL: "外部账号",
  NORMAL: "业务用户",
  MEMBER: "企业成员"
};

function localizeUserType(userType?: string): string {
  const key = (userType || "").toUpperCase();
  return USER_TYPE_LABELS[key] || userType || "企业成员";
}

export default function ProfilePage() {
  const { user, logout, refreshUser } = useAuthStore();

  useDidShow(() => {
    if (useAuthStore.getState().token) {
      void refreshUser().catch(() => {});
    }
  });

  const handleLogout = async () => {
    const ok = await ui.confirm("退出登录", "确定退出当前账号并返回登录页吗？");
    if (!ok) return;
    await logout();
    nav.reLaunch("/pages/login/login");
  };

  const links = [
    { label: "编辑个人资料", desc: "修改昵称、手机号与联系邮箱", url: "/pages/profile/edit" },
    { label: "修改登录密码", desc: "定期轮换账号安全密码", url: "/pages/profile/password" },
    { label: "在线登录设备", desc: "查看并管理多端在线会话", url: "/pages/profile/sessions" },
    { label: "消息通知中心", desc: "查看待办提醒与系统公告", url: "/pages/notify/index" }
  ];

  return (
    <View className="m-page">
      <MobileHeader title="个人中心" />
      <View className="m-container">
        <View className="m-card m-row">
          <View className="m-col" style={{ gap: "4px" }}>
            <Text style={{ fontSize: "18px", fontWeight: 700 }}>{user?.nickname || user?.username || "未登录"}</Text>
            <Text className="m-subtitle">
              账号：{user?.username || "-"} · 空间：{user?.tenantName || user?.tenantCode || "platform"}
            </Text>
          </View>
          <Text className="m-tag m-tag-brand">{localizeUserType(user?.userType)}</Text>
        </View>

        <View className="m-card m-col" style={{ gap: "0px", padding: "4px 14px" }}>
          {links.map((l, idx) => (
            <View
              key={l.url}
              className="m-row"
              style={{
                padding: "14px 0",
                borderBottom: idx === links.length - 1 ? "none" : "1px solid #f1f5f9"
              }}
              onClick={() => nav.to(l.url)}
            >
              <View className="m-col" style={{ gap: "2px" }}>
                <Text style={{ fontWeight: 600 }}>{l.label}</Text>
                <Text className="m-subtitle">{l.desc}</Text>
              </View>
              <Text className="m-subtitle">&gt;</Text>
            </View>
          ))}
        </View>

        <View className="m-btn m-btn-danger m-btn-block" onClick={() => void handleLogout()}>
          <Text>退出当前账号</Text>
        </View>
      </View>
    </View>
  );
}
