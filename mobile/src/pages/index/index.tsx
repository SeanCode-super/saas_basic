import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Taro, { useDidShow, usePullDownRefresh } from "@tarojs/taro";
import { Button, ScrollView, Text, Textarea, View } from "@tarojs/components";
import AppIcon from "@/components/AppIcon";
import AppModal from "@/components/AppModal";
import AppSkeleton from "@/components/AppSkeleton";
import { MobileAiBriefingCard } from "@/components/MobileAiBriefingCard";
import { mobileApi, type MobileIndustryEntry, type MobileWorkflowTask } from "@/services/api";
import { getMobileToken, getMobileUserRaw, request, setMobileUserRaw } from "@/services/request";
import { useAuthStore } from "@/stores/auth";
import { formatUserDisplayName } from "@/utils/dict";
import { hasMobileAnyPermission, hasMobilePermission, useMobileUser } from "@/utils/permissions";
import { getCachedData, sessionGeneration, setCachedData } from "@/utils/warm-cache";
import {
  buildMobileHubApps,
  fetchCurrentMobileMenus,
  openMobileMenuRoute,
  type MobileMenuRow
} from "@/utils/mobile-menus";
import "./index.scss";

interface AppMenu {
  menuName: string;
  routePath?: string;
  visible: boolean;
  status: string;
}

const APP_CATEGORIES = [
  { key: "all", label: "全部中心" },
  { key: "ai", label: "AI与导出" },
  { key: "flow", label: "流程审批" },
  { key: "crm", label: "客户外勤" },
  { key: "erp", label: "智能仓储" },
  { key: "team", label: "组织协同" }
];

const ALL_HUB_APPS = [
  { id: "ai-copilot", category: "ai", label: "AI查数助手", icon: "flash", iconColor: "#2563eb", iconClass: "icon-blue", url: "/pages/ai/index" },
  { id: "export-center", category: "ai", label: "下载中心", icon: "shield", iconColor: "#059669", iconClass: "icon-emerald", url: "/pages/ai/index?tab=exports" },
  { id: "flow", category: "flow", label: "待办审批", icon: "workflow", iconColor: "#0284c7", iconClass: "icon-blue", url: "/pages/workflow/list" },
  { id: "crm-pool", category: "crm", label: "客户公海", icon: "building", iconColor: "#d97706", iconClass: "icon-amber", url: "/pages/crm/customers" },
  { id: "crm-visit", category: "crm", label: "外勤拜访", icon: "edit", iconColor: "#7c3aed", iconClass: "icon-purple", url: "/pages/crm/follow-up" },
  { id: "erp-stock", category: "erp", label: "智能仓储", icon: "box", iconColor: "#059669", iconClass: "icon-emerald", url: "/pages/erp/inventory" },
  { id: "erp-scan", category: "erp", label: "扫码盘点", icon: "shield", iconColor: "#0891b2", iconClass: "icon-cyan", isScan: true },
  { id: "team-users", category: "team", label: "组织通讯", icon: "users", iconColor: "#e11d48", iconClass: "icon-rose", url: "/pages/contact/index" },
  { id: "team-notify", category: "team", label: "消息公告", icon: "bell", iconColor: "#4f46e5", iconClass: "icon-indigo", url: "/pages/notify/index" },
  { id: "team-tenant", category: "team", label: "企业空间", icon: "settings", iconColor: "#475569", iconClass: "icon-slate", url: "/pages/profile/profile" }
];

const TAB_BAR_PAGES = [
  "/pages/index/index",
  "/pages/workflow/list",
  "/pages/crm/customers",
  "/pages/contact/index",
  "/pages/profile/profile"
];

export default function WorkbenchPage() {
  const { token, bootstrapped } = useAuthStore();
  const mobileUser = useMobileUser();
  const canWorkflowTasks = hasMobilePermission(mobileUser, "workflow:task:query");
  const canWorkflowHandle = canWorkflowTasks && hasMobilePermission(mobileUser, "workflow:task:write");
  const canCrmQuery = hasMobilePermission(mobileUser, "crm:customer:query");
  const canErpQuery = hasMobilePermission(mobileUser, "erp:inventory:query");
  const canContacts = hasMobilePermission(mobileUser, "iam:user:query");
  const initialKpi = useMemo(
    () =>
      getCachedData("INDEX_KPIS", {
        pendingCount: 0,
        poolCustomerCount: 0,
        lowStockCount: 0,
        memberCount: 0,
        unreadCount: 0
      }),
    []
  );

  const [currentTenantName, setCurrentTenantName] = useState("");
  const [userName, setUserName] = useState("");
  const [enabledFeatures, setEnabledFeatures] = useState<string[] | undefined>(undefined);
  const [loading, setLoading] = useState(false);

  const [pendingCount, setPendingCount] = useState(initialKpi.pendingCount);
  const [poolCustomerCount, setPoolCustomerCount] = useState(initialKpi.poolCustomerCount);
  const [lowStockCount, setLowStockCount] = useState(initialKpi.lowStockCount);
  const [memberCount, setMemberCount] = useState(initialKpi.memberCount);
  const [unreadCount, setUnreadCount] = useState(initialKpi.unreadCount);
  const [tasks, setTasks] = useState<MobileWorkflowTask[]>(() => getCachedData("INDEX_TASKS", []));

  const [activeAppCategory, setActiveAppCategory] = useState("all");
  const [installed, setInstalled] = useState<MobileIndustryEntry[]>([]);
  const [modelMenus, setModelMenus] = useState<AppMenu[]>([]);
  const [mobileMenus, setMobileMenus] = useState<MobileMenuRow[]>([]);
  const [directoryError, setDirectoryError] = useState("");

  const [quickModalVisible, setQuickModalVisible] = useState(false);
  const [quickSubmitting, setQuickSubmitting] = useState(false);
  const [selectedTask, setSelectedTask] = useState<MobileWorkflowTask | null>(null);
  const [quickComment, setQuickComment] = useState("情况属实，同意办理");

  const directorySessionRef = useRef(-1);
  const directoryRequestRef = useRef(0);
  const enabledFeaturesRef = useRef<string[] | undefined>(enabledFeatures);
  enabledFeaturesRef.current = enabledFeatures;

  const avatarText = (userName || "用").slice(0, 1).toUpperCase();

  const hasFeature = useCallback((feature: string, list?: string[]) => {
    const flags = list ?? enabledFeaturesRef.current;
    return Boolean(
      flags?.some(
        (flag) =>
          flag === "*" || flag === feature || flag === "saas." + feature || flag.startsWith("saas." + feature + ".")
      )
    );
  }, []);

  const syncUserProfile = useCallback(() => {
    const u = getMobileUserRaw<Record<string, any>>();
    if (u) {
      const nextFlags = Number(u.tenantId) === 1 ? ["*"] : (u.featureFlags as string[] | undefined);
      enabledFeaturesRef.current = nextFlags;
      setEnabledFeatures(nextFlags);
      setUserName(u.nickname || u.username || "用户");
      if (u.tenantCode) {
        if (u.tenantCode === "platform") setCurrentTenantName("平台管理中心");
        else setCurrentTenantName(u.tenantName || `${String(u.tenantCode).toUpperCase()} 企业空间`);
      }
      return nextFlags;
    }
    return enabledFeaturesRef.current;
  }, []);

  const loadData = useCallback(
    async (isRefresh = false) => {
      if (!getMobileToken()) {
        void Promise.resolve(Taro.stopPullDownRefresh()).catch(() => {});
        return;
      }
      if (!isRefresh && tasks.length === 0) setLoading(true);
      const flags = syncUserProfile();
      try {
        const generation = sessionGeneration();
        const u = getMobileUserRaw<Record<string, any>>();
        const [taskList, customers, invList, members, unread] = await Promise.all(
          [
            hasFeature("workflow", flags) && hasMobilePermission(u, "workflow:task:query")
              ? mobileApi.pendingTasks()
              : Promise.resolve(null),
            hasFeature("crm", flags) && hasMobilePermission(u, "crm:customer:query")
              ? mobileApi.customers(1)
              : Promise.resolve(null),
            hasFeature("erp", flags) && hasMobilePermission(u, "erp:inventory:query")
              ? mobileApi.inventory()
              : Promise.resolve(null),
            hasMobilePermission(u, "iam:user:query") ? mobileApi.contacts() : Promise.resolve(null),
            mobileApi.unreadCount()
          ].map((p) => p.catch(() => null))
        );
        if (generation !== sessionGeneration()) return;

        let nextPending = pendingCount;
        let nextPool = poolCustomerCount;
        let nextLow = lowStockCount;
        let nextMember = memberCount;
        let nextUnread = unreadCount;

        if (Array.isArray(taskList)) {
          const formatted = taskList.map((t: any) => ({
            ...t,
            initiatorName: formatUserDisplayName(t.initiatorName || t.applicantName, "平台管理员")
          }));
          setTasks(formatted);
          nextPending = formatted.length;
          setPendingCount(nextPending);
          setCachedData("INDEX_TASKS", formatted);
        }
        if (Array.isArray(customers)) {
          nextPool = customers.filter((c: any) => c.inPool || c.isPool === 1).length;
          setPoolCustomerCount(nextPool);
        }
        if (Array.isArray(invList)) {
          nextLow = invList.filter((i: any) => i.isLowStock || i.stockQuantity <= (i.minStock || 5)).length;
          setLowStockCount(nextLow);
        }
        if (Array.isArray(members)) {
          nextMember = members.length;
          setMemberCount(nextMember);
        }
        if (unread) {
          nextUnread = Number((unread as any)?.unreadCount ?? (unread as any)?.count ?? 0);
          setUnreadCount(nextUnread);
        }
        setCachedData("INDEX_KPIS", {
          pendingCount: nextPending,
          poolCustomerCount: nextPool,
          lowStockCount: nextLow,
          memberCount: nextMember,
          unreadCount: nextUnread
        });
      } finally {
        setLoading(false);
        void Promise.resolve(Taro.stopPullDownRefresh()).catch(() => {});
      }
    },
    [hasFeature, lowStockCount, memberCount, pendingCount, poolCustomerCount, syncUserProfile, tasks.length, unreadCount]
  );

  const refreshDirectory = useCallback(async () => {
    const session = sessionGeneration();
    const current = ++directoryRequestRef.current;
    if (directorySessionRef.current !== session || !getMobileToken()) {
      setInstalled([]);
      setModelMenus([]);
      setMobileMenus([]);
      setDirectoryError("");
      directorySessionRef.current = session;
    }
    if (!getMobileToken()) return;
    const isCurrent = () => session === sessionGeneration() && current === directoryRequestRef.current;
    const changes = await Promise.allSettled([
      mobileApi.industryEntries().then((entries) => {
        if (isCurrent()) setInstalled(entries || []);
      }),
      fetchCurrentMobileMenus().then((menus) => {
        if (isCurrent()) setMobileMenus(menus || []);
      }),
      request<AppMenu[]>({ url: "/api/iam/menus/current", silent: true }).then((menus) => {
        if (isCurrent()) {
          setModelMenus(
            (menus || []).filter(
              (menu) => menu.visible && menu.status === "ENABLED" && /^\/dynamic\/[a-z0-9_]+$/.test(menu.routePath || "")
            )
          );
        }
      }),
      mobileApi.me().then((user) => {
        if (!isCurrent()) return;
        setMobileUserRaw(user);
        syncUserProfile();
      })
    ]);
    if (isCurrent()) {
      setDirectoryError(changes.some((c) => c.status === "rejected") ? "应用目录未完全更新，点此重试" : "");
    }
  }, [syncUserProfile]);

  useEffect(() => {
    if (bootstrapped && !token) {
      void Taro.reLaunch({ url: "/pages/login/login" });
      return;
    }
    if (token) {
      void refreshDirectory();
      void loadData();
    }
  }, [bootstrapped, token, loadData, refreshDirectory]);

  useDidShow(() => {
    if (getMobileToken()) {
      void refreshDirectory();
      void loadData(true);
    }
  });

  usePullDownRefresh(() => {
    void refreshDirectory();
    void loadData(true);
  });

  const dynamicHubApps = useMemo(() => buildMobileHubApps(mobileMenus), [mobileMenus]);

  const filteredHubApps = useMemo(() => {
    const moduleFor: Record<string, string> = {
      "ai-copilot": "integration",
      "export-center": "file",
      flow: "workflow",
      "crm-pool": "crm",
      "crm-visit": "crm",
      "erp-stock": "erp",
      "erp-scan": "erp",
      "team-users": "iam",
      "team-notify": "system"
    };
    const permFor: Record<string, string[]> = {
      "export-center": ["file:object:query"],
      flow: ["workflow:task:query", "workflow:instance:query", "workflow:instance:write"],
      "crm-pool": ["crm:customer:query"],
      "crm-visit": ["crm:customer:create"],
      "erp-stock": ["erp:inventory:query"],
      "erp-scan": ["erp:inventory:query"],
      "team-users": ["iam:user:query"]
    };
    const coreApps: Array<Record<string, any>> =
      dynamicHubApps.length > 0
        ? dynamicHubApps.map((app) => ({
            id: app.id,
            category: app.category,
            label: app.label,
            icon: app.icon,
            iconColor: app.iconColor,
            iconClass: app.tone,
            url: app.url,
            isLink: app.isLink
          }))
        : ALL_HUB_APPS.filter(
            (app) =>
              (!moduleFor[app.id] || hasFeature(moduleFor[app.id])) &&
              (!permFor[app.id] || hasMobileAnyPermission(mobileUser, permFor[app.id]))
          );
    const apps: Array<Record<string, any>> = [
      ...coreApps,
      ...installed.map((app) => ({
        id: "industry-" + app.code,
        category: "industry",
        label: app.name,
        icon: "box",
        iconColor: "#2563eb",
        iconClass: "icon-blue",
        url: "/pages/industry/app?code=" + encodeURIComponent(app.code)
      })),
      ...modelMenus.map((menu) => ({
        id: menu.routePath,
        category: "industry",
        label: menu.menuName,
        icon: "box",
        iconColor: "#2563eb",
        iconClass: "icon-blue",
        url: "/pages/dynamic/records?code=" + encodeURIComponent(menu.routePath!.slice(9))
      }))
    ];
    if (activeAppCategory === "all") return apps;
    return apps.filter((app) => app.category === activeAppCategory);
  }, [activeAppCategory, dynamicHubApps, hasFeature, installed, mobileUser, modelMenus]);

  const categories = useMemo(
    () =>
      installed.length || modelMenus.length || directoryError
        ? [...APP_CATEGORIES, { key: "industry", label: "行业应用" }]
        : APP_CATEGORIES,
    [directoryError, installed.length, modelMenus.length]
  );

  const navTo = (url: string) => {
    const isTabBar = TAB_BAR_PAGES.some((tab) => url.startsWith(tab));
    if (isTabBar) void Taro.switchTab({ url });
    else void Taro.navigateTo({ url });
  };

  const handleScanCode = () => {
    Taro.scanCode({
      success: (res) => {
        void Taro.showModal({
          title: "扫码核验成功",
          content: `条码内容: ${res.result}\n编码类型: ${res.scanType}`,
          showCancel: false
        });
      },
      fail: () => {
        void Taro.showToast({ title: "未能读取条码", icon: "none" });
      }
    });
  };

  const handleAppItemClick = (app: Record<string, any>) => {
    if (app.isScan) handleScanCode();
    else if (app.url) openMobileMenuRoute(app.url, Boolean(app.isLink));
  };

  const openWorkbenchAgreeModal = (t: MobileWorkflowTask) => {
    setSelectedTask(t);
    setQuickComment("情况属实，同意办理");
    setQuickModalVisible(true);
  };

  const submitQuickAgree = async () => {
    if (!selectedTask) return;
    setQuickSubmitting(true);
    try {
      await mobileApi.handleTask(selectedTask.id, "AGREE", quickComment.trim() || "移动工作台一键同意");
      void Taro.showToast({ title: "已审批核准通过", icon: "success" });
      setQuickModalVisible(false);
      await loadData(true);
    } catch (err: any) {
      void Taro.showToast({ title: err?.message || "审批失败", icon: "none" });
    } finally {
      setQuickSubmitting(false);
    }
  };

  return (
    <View className="mobile-workbench">
      <View className="ds-feishu-bar workbench-header">
        <View className="ds-feishu-bar-left" onClick={() => navTo("/pages/profile/profile")}>
          <View className="ds-feishu-avatar">
            <Text>{avatarText}</Text>
            <View className="ds-feishu-online-dot" />
          </View>
          <View className="ds-feishu-titles">
            <Text className="ds-feishu-title">工作台</Text>
            <Text className="ds-feishu-sub">{currentTenantName || "企业空间"}</Text>
          </View>
        </View>
        <View className="ds-feishu-actions">
          {canContacts ? (
            <View className="ds-feishu-icon-btn" onClick={() => navTo("/pages/contact/index")}>
              <AppIcon name="search" size={16} color="#1f2329" />
            </View>
          ) : null}
          <View className="ds-feishu-icon-btn" onClick={() => navTo("/pages/notify/index")}>
            <AppIcon name="bell" size={16} color="#1f2329" />
            {unreadCount > 0 ? (
              <Text className="ds-feishu-badge">{unreadCount > 99 ? "99+" : unreadCount}</Text>
            ) : null}
          </View>
        </View>
      </View>

      <View className="notice-bar" onClick={() => navTo("/pages/notify/index")}>
        <Text className="notice-tag">公告</Text>
        <Text className="notice-text">各业务模块平稳运行，待办审批请及时查阅办理</Text>
        <AppIcon name="chevron-right" size={14} color="#64748b" />
      </View>

      {loading ? (
        <View className="kpi-grid">
          <AppSkeleton type="stats" />
        </View>
      ) : (
        <View className="kpi-grid">
          <MobileAiBriefingCard onNavigate={navTo} />

      {canWorkflowTasks ? (
            <View className="kpi-card bg-blue" onClick={() => navTo("/pages/workflow/list")}>
              <Text className="kpi-num">{pendingCount}</Text>
              <Text className="kpi-label">待我审批</Text>
              <Text className="kpi-badge">待办</Text>
            </View>
          ) : null}
          {canCrmQuery ? (
            <View className="kpi-card bg-indigo" onClick={() => navTo("/pages/crm/customers")}>
              <Text className="kpi-num">{poolCustomerCount}</Text>
              <Text className="kpi-label">客户公海</Text>
              <Text className="kpi-badge">商机</Text>
            </View>
          ) : null}
          {canErpQuery ? (
            <View className="kpi-card bg-amber" onClick={() => navTo("/pages/erp/inventory")}>
              <Text className="kpi-num">{lowStockCount}</Text>
              <Text className="kpi-label">库存预警</Text>
              <Text className="kpi-badge">物资</Text>
            </View>
          ) : null}
          {canContacts ? (
            <View className="kpi-card bg-emerald" onClick={() => navTo("/pages/contact/index")}>
              <Text className="kpi-num">{memberCount}</Text>
              <Text className="kpi-label">在册员工</Text>
              <Text className="kpi-badge">通讯录</Text>
            </View>
          ) : null}
        </View>
      )}

      <View className="app-hub-section">
        <View className="section-title-row">
          <Text className="section-title">企业移动应用中心</Text>
          <Text className="section-sub">全栈协同与移动办公</Text>
        </View>

        <ScrollView scrollX className="ios27-chip-scroll" showScrollbar={false}>
          <View className="ios27-chip-group">
            {categories.map((cat) => (
              <View
                key={cat.key}
                className={`ios27-chip ${activeAppCategory === cat.key ? "is-active" : ""}`}
                onClick={() => setActiveAppCategory(cat.key)}
              >
                <Text>{cat.label}</Text>
              </View>
            ))}
          </View>
        </ScrollView>

        {directoryError ? <Button onClick={() => void refreshDirectory()}>{directoryError}</Button> : null}

        <View className="grid-box">
          {filteredHubApps.map((app) => (
            <View key={app.id} className="grid-item" onClick={() => handleAppItemClick(app)}>
              <View className={`icon-circle ${app.iconClass}`}>
                <AppIcon name={app.icon} size={22} color={app.iconColor} />
              </View>
              <Text className="grid-label">{app.label}</Text>
            </View>
          ))}
        </View>
      </View>

      <MobileAiBriefingCard onNavigate={navTo} />

      {canWorkflowTasks ? (
        <View className="recent-tasks-section">
          <View className="section-title-row">
            <Text className="section-title">待处理审批任务</Text>
            <Text className="more-link" onClick={() => navTo("/pages/workflow/list")}>
              查看全部 &gt;
            </Text>
          </View>

          {loading ? (
            <AppSkeleton type="list" count={2} />
          ) : tasks.length === 0 ? (
            <View className="empty-box">
              <AppIcon name="workflow" size={32} color="#64748b" />
              <Text className="empty-text">当前暂无积压待办事项</Text>
            </View>
          ) : (
            <View className="task-list">
              {tasks.slice(0, 3).map((t, idx) => (
                <View key={`home-task-${t.id}-${t.taskId ?? ""}-${idx}`} className="task-item" onClick={() => navTo("/pages/workflow/list")}>
                  <View className="task-top">
                    <Text className="task-no">{t.instanceNo || `#${t.id}`}</Text>
                    <Text className="task-node">{t.nodeName || "审批节点"}</Text>
                  </View>
                  <Text className="task-title">{t.instanceTitle || t.title || t.processTitle}</Text>
                  <View className="task-foot">
                    <Text className="task-initiator">发起人：{t.initiatorName || t.applicantName || "平台管理员"}</Text>
                    {canWorkflowHandle ? (
                      <View className="task-inline-btns">
                        <Button
                          className="inline-btn is-agree"
                          onClick={(e) => {
                            e.stopPropagation();
                            openWorkbenchAgreeModal(t);
                          }}
                        >
                          快速审批
                        </Button>
                      </View>
                    ) : null}
                  </View>
                </View>
              ))}
            </View>
          )}
        </View>
      ) : null}

      <AppModal
        visible={quickModalVisible}
        title="工作台快捷审批"
        confirmText="确认同意"
        confirmType="success"
        loading={quickSubmitting}
        onClose={() => setQuickModalVisible(false)}
        onCancel={() => setQuickModalVisible(false)}
        onConfirm={() => void submitQuickAgree()}
      >
        {selectedTask && (
          <View className="quick-modal-body">
            <Text className="quick-hint">
              正在核准单据：<Text className="text-bold">{selectedTask.instanceNo || `#${selectedTask.id}`}</Text>
            </Text>
            <Text className="quick-title">{selectedTask.instanceTitle || selectedTask.title}</Text>
            <Textarea
              value={quickComment}
              className="quick-textarea"
              placeholder="请输入审批同意意见批注 (如: 情况属实，同意办理)..."
              onInput={(e) => setQuickComment(e.detail.value)}
            />
          </View>
        )}
      </AppModal>
    </View>
  );
}
