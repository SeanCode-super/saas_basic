import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Picker, Text, Textarea, View } from "@tarojs/components";
import Taro, { useDidShow, usePullDownRefresh } from "@tarojs/taro";
import { AppIcon } from "@/components/AppIcon";
import { AppSkeleton } from "@/components/AppSkeleton";
import { AppModal } from "@/components/AppModal";
import { ReHomeMetrics } from "@/components/real-estate/ReHomeMetrics";
import { ReBusinessDirectory } from "@/components/real-estate/ReBusinessDirectory";
import { EstateHomeTasks } from "@/components/real-estate/EstateHomeTasks";
import { mobileApi, type MobileUser, type MobileWorkflowTask } from "@/services/api";
import { getMobileTenantCode, getMobileToken, getMobileUserRaw, request } from "@/services/request";
import { useAuthStore } from "@/stores/auth";
import {
  estateAccessDenied,
  estateViewScope,
  hasReAction,
  mobileWorkUrl,
  setReRoleId,
  type ReDomain,
  type WorkspaceRole
} from "@/utils/re-navigation";
import { cachedHomeDirectory, loadHomeDirectory, type HomeDirectory } from "@/utils/re-home-data";
import { canReadPlatformCustomers, openCrm } from "@/utils/crm-navigation";
import { getCachedData, sessionGeneration, setCachedData } from "@/utils/warm-cache";
import { formatUserDisplayName } from "@/utils/dict";
import { workflowAccess } from "@/utils/workflow-access";
import "./index.scss";

type HubApp = { id: string; label: string; icon: string; tone: string; url: string };

const SHORTCUTS: Array<[string, string, string, string]> = [
  ["work/today", "今日工作", "clock", "icon-blue"],
  ["customers/opportunities", "我的客户", "users", "icon-emerald"],
  ["customers/dispatch", "客资管理", "users", "icon-blue"],
  ["projects/list", "在售项目", "building", "icon-amber"],
  ["visits/followups", "跟进记录", "chat", "icon-indigo"],
  ["visits/schedule", "带看排班", "visit", "icon-cyan"],
  ["contracts/orders", "认购与签约", "clipboard", "icon-purple"],
  ["commissions/mine", "我的佣金", "wallet", "icon-emerald"]
];

const TAB_BAR_PATHS = new Set([
  "/pages/index/index",
  "/pages/workflow/list",
  "/pages/crm/customers",
  "/pages/contact/index",
  "/pages/profile/profile"
]);

function hasFeatureFlag(flags: string[] | undefined, feature: string): boolean {
  return Boolean(
    flags?.some(
      (flag) =>
        flag === "*" || flag === feature || flag === "saas." + feature || flag.startsWith("saas." + feature + ".")
    )
  );
}

export default function IndexPage() {
  const { token, bootstrapped, refreshUser } = useAuthStore();
  const [userProfile, setUserProfile] = useState<MobileUser | null>(() => getMobileUserRaw<MobileUser>());
  const [tasks, setTasks] = useState<MobileWorkflowTask[]>(() => getCachedData<MobileWorkflowTask[]>("INDEX_TASKS", []));
  const [loading, setLoading] = useState(() => getCachedData<unknown[] | null>("INDEX_TASKS", null) === null);
  const [taskIssue, setTaskIssue] = useState("");
  const [unreadCount, setUnreadCount] = useState(0);
  const [homeRevision, setHomeRevision] = useState(0);

  const [groups, setGroups] = useState<ReDomain[]>(() => cachedHomeDirectory()?.groups ?? []);
  const [roles, setRoles] = useState<WorkspaceRole[]>(() => cachedHomeDirectory()?.roles ?? []);
  const [selectedRole, setSelectedRole] = useState<number>(() => cachedHomeDirectory()?.active?.id ?? 0);
  const [integrated, setIntegrated] = useState<boolean>(() => cachedHomeDirectory()?.integrated ?? false);
  const [directoryError, setDirectoryError] = useState("");
  const [directoryReady, setDirectoryReady] = useState<boolean>(() => Boolean(cachedHomeDirectory()));
  const [activeCategory, setActiveCategory] = useState<"common" | "estate" | "platform">("common");

  // 快捷审批弹窗
  const [quickModalVisible, setQuickModalVisible] = useState(false);
  const [quickSubmitting, setQuickSubmitting] = useState(false);
  const [selectedTask, setSelectedTask] = useState<MobileWorkflowTask | null>(null);
  const [quickComment, setQuickComment] = useState("情况属实，同意办理");

  const dataSequenceRef = useRef(0);
  const directoryRequestRef = useRef(0);
  const directoryScopeRef = useRef("");
  const integratedRef = useRef(integrated);
  integratedRef.current = integrated;

  const workflow = useMemo(() => workflowAccess(userProfile), [userProfile]);
  const canReadCustomers = useMemo(() => canReadPlatformCustomers(userProfile), [userProfile]);
  const enabledFeatures = useMemo(
    () => (Number(userProfile?.tenantId) === 1 ? ["*"] : userProfile?.featureFlags),
    [userProfile]
  );

  const userName = userProfile?.nickname || userProfile?.username || "用户";
  const currentTenantCode = userProfile?.tenantCode || getMobileTenantCode() || "";
  const currentTenantName = useMemo(() => {
    if (!currentTenantCode) return "企业空间";
    if (currentTenantCode === "platform") return "平台管理中心";
    return userProfile?.tenantName || `${currentTenantCode.toUpperCase()} 企业空间`;
  }, [currentTenantCode, userProfile?.tenantName]);

  const greetingPrefix = useMemo(() => {
    const h = new Date().getHours();
    if (h < 6) return "夜深了";
    if (h < 9) return "早上好";
    if (h < 12) return "上午好";
    if (h < 14) return "中午好";
    if (h < 18) return "下午好";
    return "晚上好";
  }, []);

  const currentDateStr = useMemo(() => {
    const d = new Date();
    const weeks = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
    return `${d.getMonth() + 1}月${d.getDate()}日 ${weeks[d.getDay()]}`;
  }, []);

  const estatePaths = useMemo(
    () => groups.flatMap((g) => g.pages.map((p) => `${g.key}/${p.key}`)),
    [groups]
  );

  const roleOptions = useMemo(() => [{ id: 0, name: "全部岗位" }, ...roles], [roles]);
  const roleIndex = useMemo(
    () => Math.max(0, roleOptions.findIndex((r) => r.id === selectedRole)),
    [roleOptions, selectedRole]
  );

  const hubTabs = useMemo(
    () => [
      { key: "common" as const, label: "常用应用" },
      ...(groups.length ? [{ key: "estate" as const, label: "房产业务" }] : []),
      { key: "platform" as const, label: "平台服务" }
    ],
    [groups.length]
  );

  const platformApps = useMemo<HubApp[]>(
    () => [
      ...(hasFeatureFlag(enabledFeatures, "crm") && canReadCustomers
        ? [{ id: "crm-pool", label: "客户公海", icon: "users", tone: "icon-blue", url: "/pages/crm/customers" }]
        : []),
      ...(workflow.mine || workflow.apply
        ? [{ id: "workflow", label: "待办审批", icon: "workflow", tone: "icon-indigo", url: "/pages/workflow/list" }]
        : []),
      { id: "notify", label: "消息公告", icon: "bell", tone: "icon-amber", url: "/pages/notify/index" }
    ],
    [enabledFeatures, canReadCustomers, workflow.mine, workflow.apply]
  );

  const visibleApps = useMemo<HubApp[]>(() => {
    if (activeCategory === "platform") return platformApps;
    const estate = SHORTCUTS.filter(([path]) => estatePaths.includes(path)).map(([id, label, icon, tone]) => {
      const [domain, leaf] = id.split("/");
      return { id, label, icon, tone, url: mobileWorkUrl(domain, leaf) };
    });
    return [...estate, ...platformApps];
  }, [activeCategory, estatePaths, platformApps]);

  const navTo = useCallback((url: string) => {
    if (TAB_BAR_PATHS.has(url)) {
      void Taro.switchTab({ url });
    } else {
      void Taro.navigateTo({ url });
    }
  }, []);

  const openHubApp = useCallback(
    (app: HubApp) => {
      if (app.id === "crm-pool") openCrm();
      else navTo(app.url);
    },
    [navTo]
  );

  const displayDirectory = useCallback((nav?: HomeDirectory) => {
    setDirectoryReady(Boolean(nav));
    setGroups(nav?.groups ?? []);
    setRoles(nav?.roles ?? []);
    setSelectedRole(nav?.active?.id ?? 0);
    setIntegrated(nav?.integrated ?? false);
    integratedRef.current = nav?.integrated ?? false;
  }, []);

  const syncUserProfile = useCallback(() => {
    const rawUser = getMobileUserRaw<MobileUser>() || useAuthStore.getState().user;
    if (rawUser) setUserProfile(rawUser);
    return rawUser;
  }, []);

  const syncDirectoryScope = useCallback(
    (u?: MobileUser | null) => {
      const scope = estateViewScope();
      if (scope === directoryScopeRef.current) return;
      directoryScopeRef.current = scope;
      displayDirectory(cachedHomeDirectory());
      setActiveCategory("common");
      setUnreadCount(0);
      const wf = workflowAccess(u ?? getMobileUserRaw<MobileUser>());
      const recentTasks = wf.tasks ? getCachedData<MobileWorkflowTask[] | null>("INDEX_TASKS", null) : null;
      setTasks(recentTasks ?? []);
      setLoading(wf.tasks && recentTasks === null);
      setDirectoryError("");
    },
    [displayDirectory]
  );

  const loadData = useCallback(async (_isRefresh = false) => {
    if (!getMobileToken()) {
      Taro.stopPullDownRefresh();
      return;
    }
    const u = syncUserProfile();
    const wf = workflowAccess(u);
    const flags = Number(u?.tenantId) === 1 ? ["*"] : u?.featureFlags;
    setLoading(wf.tasks && getCachedData<unknown[] | null>("INDEX_TASKS", null) === null);
    try {
      const generation = sessionGeneration();
      const ticket = ++dataSequenceRef.current;
      let issue = "";
      const [taskList, unread] = await Promise.all([
        wf.tasks
          ? mobileApi.pendingTasks().catch((error: any) => {
              issue = error?.statusCode === 403 ? "当前岗位没有审批待办权限" : "审批待办读取失败";
              return null;
            })
          : Promise.resolve(null),
        mobileApi.unreadCount().catch(() => null)
      ]);
      if (generation !== sessionGeneration() || ticket !== dataSequenceRef.current) return;
      const finalIssue = issue || (!hasFeatureFlag(flags, "workflow") ? "当前企业未开通审批" : "");
      setTaskIssue(finalIssue);
      if (finalIssue) {
        setTasks([]);
        setCachedData("INDEX_TASKS", null);
      }
      if (Array.isArray(taskList)) {
        const formatted = taskList.map((t) => ({
          ...t,
          instanceNo: t.instanceNo || `#${t.id}`,
          instanceTitle: t.instanceTitle || t.title || t.processTitle || "审批单据",
          initiatorName: formatUserDisplayName(t.initiatorName || t.applicantName, "平台管理员")
        }));
        setTasks(formatted);
        setCachedData("INDEX_TASKS", formatted);
      }

      if (unread) {
        let estateUnread = 0;
        if (integratedRef.current) {
          try {
            estateUnread = await request<number>({ url: "/api/real-estate/notifications/unread-count", silent: true });
          } catch {
            // inbox can retry separately
          }
        }
        if (generation !== sessionGeneration() || ticket !== dataSequenceRef.current) return;
        setUnreadCount(Number(unread?.unreadCount ?? unread?.count ?? 0) + Number(estateUnread || 0));
      }
    } finally {
      setLoading(false);
      Taro.stopPullDownRefresh();
    }
  }, [syncUserProfile]);

  const refreshDirectory = useCallback(async () => {
    const session = sessionGeneration();
    const current = ++directoryRequestRef.current;
    if (!getMobileToken()) return;
    const isValid = () => current === directoryRequestRef.current && session === sessionGeneration();
    try {
      syncDirectoryScope();
      const user = await refreshUser().catch(() => syncUserProfile());
      if (!isValid()) return;
      if (user) setUserProfile(user);
      syncDirectoryScope(user);
      const nav = await loadHomeDirectory();
      if (!isValid()) return;
      directoryScopeRef.current = estateViewScope();
      displayDirectory(nav);
      if (!nav.groups.length) setActiveCategory((prev) => (prev === "estate" ? "common" : prev));
      setDirectoryError("");
      setHomeRevision((r) => r + 1);
    } catch (error) {
      if (!isValid()) return;
      if (estateAccessDenied(error)) {
        setCachedData("ESTATE_DIRECTORY", null);
        setCachedData("ESTATE_METRICS", null);
        displayDirectory();
        setActiveCategory("common");
      }
      setDirectoryError("应用目录读取失败");
    }
  }, [displayDirectory, refreshUser, syncDirectoryScope, syncUserProfile]);

  const refreshHome = useCallback(async () => {
    syncUserProfile();
    await refreshDirectory();
    await loadData(true);
  }, [loadData, refreshDirectory, syncUserProfile]);

  useEffect(() => {
    if (bootstrapped && !token) {
      const code = getMobileTenantCode().trim();
      void Taro.reLaunch({
        url: "/pages/login/login" + (code && code !== "platform" ? `?tenantCode=${encodeURIComponent(code)}` : "")
      });
      return;
    }
    if (token) {
      void refreshHome();
    }
  }, [bootstrapped, token, refreshHome]);

  useDidShow(() => {
    if (getMobileToken()) {
      void refreshHome();
      return;
    }
    const code = getMobileTenantCode().trim();
    void Taro.reLaunch({
      url: "/pages/login/login" + (code && code !== "platform" ? `?tenantCode=${encodeURIComponent(code)}` : "")
    });
  });

  usePullDownRefresh(() => {
    void refreshHome();
  });

  const chooseRole = (e: any) => {
    const role = roleOptions[Number(e?.detail?.value)];
    if (role) {
      setReRoleId(role.id);
      void refreshDirectory();
    }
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
      await mobileApi.handleTask(
        selectedTask.taskId || selectedTask.id,
        "AGREE",
        quickComment.trim() || "移动工作台一键同意"
      );
      void Taro.showToast({ title: "已审批核准通过", icon: "success" });
      setQuickModalVisible(false);
      void loadData(true);
    } catch (err: any) {
      void Taro.showToast({ title: err?.message || "审批失败", icon: "none" });
    } finally {
      setQuickSubmitting(false);
    }
  };

  return (
    <View className="mobile-workbench">
      {/* 顶部品牌与租户问候栏 */}
      <View className="workbench-header">
        <View className="header-left">
          <View className="tenant-pill" onClick={() => navTo("/pages/profile/profile")}>
            <View className="tenant-dot" />
            <Text className="tenant-name">{currentTenantName}</Text>
            {currentTenantCode ? <Text className="tenant-code-badge">#{currentTenantCode}</Text> : null}
          </View>
          <Text className="greeting-text">
            {greetingPrefix}，{userName}
          </Text>
          <Text className="greeting-sub">{currentDateStr}</Text>
        </View>
        <View className="header-right" onClick={() => navTo("/pages/notify/index")}>
          <View className="bell-btn">
            <AppIcon name="bell" size={18} color="#38bdf8" />
            {unreadCount > 0 ? (
              <Text className="bell-badge">{unreadCount > 99 ? "99+" : unreadCount}</Text>
            ) : null}
          </View>
        </View>
      </View>

      {groups.length > 0 ? (
        <ReHomeMetrics
          key={`metrics-${selectedRole}`}
          paths={estatePaths}
          revision={homeRevision}
          crm={hasFeatureFlag(enabledFeatures, "crm") && canReadCustomers}
          integrated={integrated}
        />
      ) : !directoryReady && !directoryError && hasReAction("query") ? (
        <View className="metric-reserve">
          {[1, 2, 3, 4].map((n) => (
            <View key={n} className="metric-reserve-cell" />
          ))}
        </View>
      ) : null}

      <View className="app-hub-section">
        <View className="section-title-row">
          <Text className="section-title">企业移动应用中心</Text>
          {roles.length > 0 && (
            <Picker mode="selector" range={roleOptions} rangeKey="name" value={roleIndex} onChange={chooseRole}>
              <View className="hub-role">
                <Text>{roleOptions[roleIndex]?.name}</Text>
                <AppIcon name="chevron-right" size={12} />
              </View>
            </Picker>
          )}
        </View>

        <View className="hub-tabs">
          {hubTabs.map((tab) => (
            <Button
              key={tab.key}
              className={`hub-tab-btn${activeCategory === tab.key ? " selected" : ""}`}
              onClick={() => setActiveCategory(tab.key)}
            >
              {tab.label}
            </Button>
          ))}
        </View>

        {directoryError ? (
          <Button className="directory-retry" onClick={() => void refreshDirectory()}>
            {directoryError} · 重试
          </Button>
        ) : null}

        {activeCategory === "estate" ? (
          <ReBusinessDirectory groups={groups} integratedPool={integrated && canReadCustomers} />
        ) : (
          <View className="grid-box">
            {visibleApps.map((app) => (
              <Button key={app.id} className="grid-item" onClick={() => openHubApp(app)}>
                <View className={`icon-circle ${app.tone}`}>
                  <AppIcon name={app.icon} size={21} />
                </View>
                <Text className="grid-label">{app.label}</Text>
              </Button>
            ))}
          </View>
        )}
      </View>

      {integrated && groups.length > 0 && (
        <EstateHomeTasks key={`tasks-${selectedRole}`} revision={homeRevision} paths={estatePaths} />
      )}

      {/* 最新待办速览卡片 */}
      {workflow.tasks && (
        <View className="recent-tasks-section">
          <View className="section-title-row">
            <Text className="section-title">待处理审批任务</Text>
            <Text className="more-link" onClick={() => navTo("/pages/workflow/list")}>
              查看全部 &gt;
            </Text>
          </View>

          {loading ? (
            <AppSkeleton type="list" count={2} />
          ) : taskIssue ? (
            <View className="empty-box">
              <Text className="empty-text">{taskIssue}</Text>
              <Button className="directory-retry" onClick={() => void loadData(true)}>
                重新读取
              </Button>
            </View>
          ) : tasks.length === 0 ? (
            <View className="empty-box">
              <AppIcon name="workflow" size={32} color="#64748b" />
              <Text className="empty-text">当前暂无积压待办事项</Text>
            </View>
          ) : (
            <View className="task-list">
              {tasks.slice(0, 3).map((t) => (
                <View key={t.id} className="task-item" onClick={() => navTo("/pages/workflow/list")}>
                  <View className="task-top">
                    <Text className="task-no">{t.instanceNo || `#${t.id}`}</Text>
                    <Text className="task-node">{t.nodeName || "审批中"}</Text>
                  </View>
                  <Text className="task-title">{t.instanceTitle || t.title || t.processTitle}</Text>
                  <View className="task-foot">
                    <Text className="task-initiator">发起人：{t.initiatorName || t.applicantName || "平台管理员"}</Text>
                    {workflow.handle && (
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
                    )}
                  </View>
                </View>
              ))}
            </View>
          )}
        </View>
      )}

      {/* 首页快速审批确认弹窗 */}
      <AppModal
        visible={quickModalVisible}
        title="工作台快捷审批"
        confirmText="确认同意"
        confirmType="success"
        loading={quickSubmitting}
        onClose={() => setQuickModalVisible(false)}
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
