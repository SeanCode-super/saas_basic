import { useState } from "react";
import { Text, View } from "@tarojs/components";
import { useDidShow } from "@tarojs/taro";
import { AppIcon } from "@/components/AppIcon";
import { mobileApi } from "@/services/api";
import { hasWorkspaceMembership } from "@/services/workspaces";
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
  const { user, home, logout, refreshUser } = useAuthStore();
  const [unreadCount, setUnreadCount] = useState(0);

  useDidShow(() => {
    if (useAuthStore.getState().token) {
      void refreshUser().catch(() => {});
      void mobileApi
        .unreadCount()
        .then((res) => setUnreadCount(Number(res?.unreadCount ?? res?.count ?? 0)))
        .catch(() => {});
    }
  });

  const handleLogout = async () => {
    const ok = await ui.confirm("退出登录", "确定退出当前账号并返回登录页吗？");
    if (!ok) return;
    await logout();
    nav.reLaunch("/pages/login/login");
  };

  const links = [
    ...(hasWorkspaceMembership(home) ? [{
      label: "我的空间",
      url: "/pages/profile/workspaces",
      icon: "building",
      color: "#215ad3",
      bg: "#eef4ff"
    }] : []),
    {
      label: "编辑个人资料",
      url: "/pages/profile/edit",
      icon: "edit",
      color: "#3370ff",
      bg: "#eef4ff"
    },
    {
      label: "修改登录密码",
      url: "/pages/profile/password",
      icon: "lock",
      color: "#5b5ce6",
      bg: "#f2f1ff"
    },
    {
      label: "在线登录设备",
      url: "/pages/profile/sessions",
      icon: "shield-check",
      color: "#00a85d",
      bg: "#eafaf2"
    },
    {
      label: "消息通知中心",
      url: "/pages/notify/index",
      icon: "bell",
      color: "#e67700",
      bg: "#fff6e8"
    }
  ];

  const displayName = user?.nickname || user?.username || "未登录";
  const avatarText = displayName.slice(0, 1).toUpperCase();

  return (
    <View className="ds-tab-page">
      {/* 方案 1 · 飞书原生 56px 单行白底顶栏 */}
      <View className="ds-feishu-bar">
        <View className="ds-feishu-bar-left" onClick={() => nav.to("/pages/profile/edit")}>
          <View className="ds-feishu-avatar">
            <Text>{avatarText}</Text>
            <View className="ds-feishu-online-dot" />
          </View>
          <View className="ds-feishu-titles">
            <Text className="ds-feishu-title">我的</Text>
            <Text className="ds-feishu-sub">{user?.tenantName || "平台管理中心"}</Text>
          </View>
        </View>
        <View className="ds-feishu-actions">
          <View className="ds-feishu-icon-btn" onClick={() => nav.to("/pages/notify/index")}>
            <AppIcon name="bell" size={16} color="#1f2329" />
            {unreadCount > 0 ? (
              <Text className="ds-feishu-badge">{unreadCount > 99 ? "99+" : unreadCount}</Text>
            ) : null}
          </View>
          <View className="ds-feishu-icon-btn" onClick={() => nav.to("/pages/profile/edit")}>
            <AppIcon name="settings" size={16} color="#1f2329" />
          </View>
        </View>
      </View>
      <View className="m-container" style={{ paddingTop: "0" }}>
        <View
          className="m-card m-row"
          style={{ gap: "12px", padding: "16px" }}
          onClick={() => nav.to("/pages/profile/edit")}
        >
          <View
            style={{
              width: "48px",
              height: "48px",
              borderRadius: "15px",
              background: "linear-gradient(135deg, #3370ff 0%, #5c8dff 100%)",
              color: "#ffffff",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "19px",
              fontWeight: 700,
              boxShadow: "0 4px 12px rgba(51, 112, 255, 0.24)",
              flexShrink: 0
            }}
          >
            <Text>{avatarText}</Text>
          </View>
          <View className="m-col" style={{ gap: "3px", flex: 1, minWidth: 0 }}>
            <Text
              style={{
                fontSize: "17.5px",
                fontWeight: 700,
                color: "#1f2329",
                letterSpacing: "-0.02em",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap"
              }}
            >
              {displayName}
            </Text>
            <Text
              style={{
                fontSize: "12.5px",
                color: "#646a73",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap"
              }}
            >
              账号：{user?.username || "-"}
            </Text>
          </View>
          <Text
            style={{
              padding: "3px 9px",
              borderRadius: "999px",
              backgroundColor: "rgba(51, 112, 255, 0.09)",
              color: "#3370ff",
              fontSize: "11.5px",
              fontWeight: 600,
              flexShrink: 0,
              whiteSpace: "nowrap"
            }}
          >
            {localizeUserType(user?.userType)}
          </Text>
        </View>

        <View className="m-card" style={{ padding: 0, overflow: "hidden" }}>
          {links.map((l, idx) => (
            <View
              key={l.url}
              className="m-row"
              style={{
                padding: "14px 16px",
                gap: "12px",
                borderBottom: idx === links.length - 1 ? "none" : "0.5px solid rgba(60, 60, 67, 0.09)"
              }}
              onClick={() => nav.to(l.url)}
            >
              <View
                style={{
                  width: "32px",
                  height: "32px",
                  borderRadius: "9px",
                  backgroundColor: l.bg,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0
                }}
              >
                <AppIcon name={l.icon} size={16} color={l.color} />
              </View>
              <Text style={{ fontSize: "15px", fontWeight: 500, color: "#1f2329", flex: 1, minWidth: 0 }}>
                {l.label}
              </Text>
              <AppIcon name="chevron-right" size={16} color="#c7c7cc" />
            </View>
          ))}
        </View>

        <View
          className="m-card"
          style={{
            padding: "14px 16px",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer"
          }}
          onClick={() => void handleLogout()}
        >
          <Text style={{ fontSize: "15px", fontWeight: 600, color: "#f54a45" }}>退出当前账号</Text>
        </View>
      </View>
    </View>
  );
}
