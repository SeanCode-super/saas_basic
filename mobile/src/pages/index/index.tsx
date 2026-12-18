import { useCallback, useEffect, useState } from "react";
import { Text, View } from "@tarojs/components";
import { useDidShow } from "@tarojs/taro";
import { MobileHeader } from "@/components/MobileHeader";
import { mobileApi, type MobileIndustryEntry, type MobileWorkflowTask } from "@/services/api";
import { useAuthStore } from "@/stores/auth";
import { nav } from "@/platform/bridge";

export default function WorkbenchPage() {
  const { token, user, bootstrapped } = useAuthStore();
  const [pendingCount, setPendingCount] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);
  const [customerCount, setCustomerCount] = useState(0);
  const [lowStockCount, setLowStockCount] = useState(0);
  const [pendingList, setPendingList] = useState<MobileWorkflowTask[]>([]);
  const [industryApps, setIndustryApps] = useState<MobileIndustryEntry[]>([]);

  const loadDashboard = useCallback(async () => {
    if (!useAuthStore.getState().token) return;
    const [tasks, unread, crmStats, inv, apps] = await Promise.all([
      mobileApi.pendingTasks().catch(() => []),
      mobileApi.unreadCount().catch(() => ({ count: 0 })),
      mobileApi.crmStats().catch(() => ({ totalCustomerCount: 0 })),
      mobileApi.inventory().catch(() => []),
      mobileApi.industryEntries().catch(() => [])
    ]);
    setPendingList((tasks || []).slice(0, 4));
    setPendingCount((tasks || []).length);
    setUnreadCount(Number(unread?.count ?? 0));
    setCustomerCount(Number(crmStats?.totalCustomerCount ?? 0));
    setLowStockCount((inv || []).filter((i) => i.isLowStock).length);
    setIndustryApps(apps || []);
  }, []);

  useEffect(() => {
    if (bootstrapped && !token) {
      nav.reLaunch("/pages/login/login");
      return;
    }
    if (token) void loadDashboard();
  }, [bootstrapped, token, loadDashboard]);

  useDidShow(() => {
    if (useAuthStore.getState().token) void loadDashboard();
  });

  const shortcuts = [
    { badge: "AI", label: "AI 助手", action: () => nav.to("/pages/ai/index") },
    { badge: "批", label: "发起审批", action: () => nav.to("/pages/workflow/apply") },
    { badge: "库", label: "ERP 库存", action: () => nav.to("/pages/erp/inventory") },
    { badge: "讯", label: "消息通知", action: () => nav.to("/pages/notify/index") }
  ];

  return (
    <View className="m-page">
      <MobileHeader
        title={`你好，${user?.nickname || user?.username || "工作台"}`}
        subtitle={`${user?.tenantName || user?.tenantCode || "平台空间"}`}
        right={
          <View className="m-btn m-btn-soft" onClick={() => nav.to("/pages/notify/index")}>
            <Text>消息 {unreadCount > 0 ? `(${unreadCount})` : ""}</Text>
          </View>
        }
      />

      <View className="m-container">
        <View className="m-kpi-grid">
          <View className="m-kpi-item" onClick={() => nav.switchTab("/pages/workflow/list")}>
            <Text className="m-kpi-label">待我审批</Text>
            <View className="m-kpi-val m-kpi-val-brand"><Text>{pendingCount}</Text></View>
          </View>
          <View className="m-kpi-item" onClick={() => nav.switchTab("/pages/crm/customers")}>
            <Text className="m-kpi-label">CRM 客户总数</Text>
            <View className="m-kpi-val m-kpi-val-success"><Text>{customerCount}</Text></View>
          </View>
          <View className="m-kpi-item" onClick={() => nav.to("/pages/erp/inventory")}>
            <Text className="m-kpi-label">低库存预警</Text>
            <View className="m-kpi-val m-kpi-val-warn"><Text>{lowStockCount}</Text></View>
          </View>
          <View className="m-kpi-item" onClick={() => nav.to("/pages/notify/index")}>
            <Text className="m-kpi-label">未读站内信</Text>
            <View className="m-kpi-val"><Text>{unreadCount}</Text></View>
          </View>
        </View>

        <View className="m-card m-col" style={{ gap: "10px" }}>
          <Text style={{ fontWeight: 600, fontSize: "14px" }}>常用功能快捷入口</Text>
          <View className="m-grid-4">
            {shortcuts.map((s) => (
              <View key={s.label} className="m-action-tile" onClick={s.action}>
                <View className="m-action-badge"><Text>{s.badge}</Text></View>
                <Text className="m-action-label">{s.label}</Text>
              </View>
            ))}
          </View>
        </View>

        {industryApps.length > 0 && (
          <View className="m-card m-col" style={{ gap: "10px" }}>
            <Text style={{ fontWeight: 600, fontSize: "14px" }}>已装配行业应用</Text>
            {industryApps.map((app) => (
              <View
                key={app.code}
                className="m-row"
                style={{ padding: "8px 0", borderBottom: "1px solid #f1f5f9" }}
                onClick={() =>
                  nav.to(
                    app.code === "real_estate"
                      ? "/pages/real-estate/workbench"
                      : `/pages/industry/app?code=${encodeURIComponent(app.code)}&name=${encodeURIComponent(app.name)}`
                  )
                }
              >
                <View className="m-col" style={{ gap: "2px" }}>
                  <Text style={{ fontWeight: 600 }}>{app.name}</Text>
                  <Text className="m-subtitle">{app.code} · {app.kind}</Text>
                </View>
                <Text className="m-tag m-tag-brand">进入</Text>
              </View>
            ))}
          </View>
        )}

        <View className="m-card m-col" style={{ gap: "10px" }}>
          <View className="m-row">
            <Text style={{ fontWeight: 600, fontSize: "14px" }}>最新待办审批</Text>
            <Text style={{ fontSize: "12px", color: "#1677ff" }} onClick={() => nav.switchTab("/pages/workflow/list")}>
              查看全部
            </Text>
          </View>
          {pendingList.length === 0 ? (
            <View className="m-empty"><Text>当前暂无待处理的审批事项</Text></View>
          ) : (
            pendingList.map((item) => (
              <View
                key={item.id}
                className="m-row"
                style={{ padding: "8px 0", borderBottom: "1px solid #f1f5f9" }}
                onClick={() => nav.switchTab("/pages/workflow/list")}
              >
                <View className="m-col" style={{ gap: "2px" }}>
                  <Text style={{ fontWeight: 600 }}>{item.title || item.processTitle || `审批单 #${item.id}`}</Text>
                  <Text className="m-subtitle">{item.nodeName || "审批节点"} · {item.applicantName || "申请人"}</Text>
                </View>
                <Text className="m-tag m-tag-warn">待审批</Text>
              </View>
            ))
          )}
        </View>
      </View>
    </View>
  );
}
