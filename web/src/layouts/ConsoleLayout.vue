<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import {
  ArrowDown,
  ArrowRight,
  Expand,
  Fold,
  Grid,
  Monitor,
  Search,
  Cpu,
  SwitchButton,
  User,
  Switch as SwitchIcon,
  Sunny,
  Moon
} from "@element-plus/icons-vue";
import { ElMessage } from "element-plus";
import { useRoute, useRouter } from "vue-router";
import MenuDirectoryPages from "@/components/platform/MenuDirectoryPages.vue";
import NavigationAtlas from "@/components/platform/NavigationAtlas.vue";
import NotificationCenter from "@/components/platform/NotificationCenter.vue";
import QuickLaunchpadPopover from "@/components/platform/QuickLaunchpadPopover.vue";
import AiAssistantDrawer from "@/components/platform/AiAssistantDrawer.vue";
import ReAdvisorAiToolkitDrawer from "@/views/real_estate/components/ReAdvisorAiToolkitDrawer.vue";
import CommandPaletteDialog from "@/components/platform/CommandPaletteDialog.vue";
import TagsView from "@/components/platform/TagsView.vue";
import TenantSwitcher from "@/components/platform/TenantSwitcher.vue";
import ConsolePreferencesDrawer from "./components/ConsolePreferencesDrawer.vue";
import ConsoleMobileDrawer from "./components/ConsoleMobileDrawer.vue";
import ProStatusDot from "@/components/pro/ProStatusDot.vue";
import TianshuLogo from "@/components/brand/TianshuLogo.vue";
import { resolveAppIcon } from "@/config/app-icons";
import { firstMenuPage, matchMenuTrail, menuPages } from "@/utils/menu-navigation";
import { resolveAppMeta, resolveSectionMeta } from "@/config/app-taxonomy";
import { resolveAuthorizedFileUrl } from "@/api/modules/file";
import { updateUserPreferences } from "@/api/modules/profile";
import type { UserWorkspacePreferences } from "@/api/modules/auth";
import { useAuthStore } from "@/stores/modules/auth";
import { useLocaleStore } from "@/stores/modules/locale";
import { useMenuStore, type MenuNavItem } from "@/stores/modules/menu";
import { useTenantStore } from "@/stores/modules/tenant";
import { useThemeStore } from "@/stores/modules/theme";
import { buildPortalLoginQuery } from "@/utils/portal-context";


export type LayoutMode = "mix" | "side" | "top";

type QuickEntry = {
  value: string;
  target: MenuNavItem;
};

const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();
const localeStore = useLocaleStore();
const menuStore = useMenuStore();
const tenantStore = useTenantStore();
const themeStore = useThemeStore();
const directoryVisible = ref(false);
const mobileDrawerVisible = ref(false);
const COMPACT_RAIL_QUERY = "(max-width: 1120px)";
const railCollapsed = ref(
  typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia(COMPACT_RAIL_QUERY).matches
    : false
);
const preCompactRailCollapsed = ref<boolean | null>(
  typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(COMPACT_RAIL_QUERY).matches
    ? false
    : null
);
let railCompactMediaQuery: MediaQueryList | null = null;

function syncRailForViewport(matches: boolean) {
  if (matches) {
    if (preCompactRailCollapsed.value === null) {
      preCompactRailCollapsed.value = railCollapsed.value;
    }
    railCollapsed.value = true;
  } else if (preCompactRailCollapsed.value !== null) {
    railCollapsed.value = preCompactRailCollapsed.value;
    preCompactRailCollapsed.value = null;
  }
}

function handleCompactViewportChange(e: MediaQueryListEvent) {
  syncRailForViewport(e.matches);
}

// Dual-Nav (Top-Side Mix) vs Classic Full Sidebar vs Top Menu Layout (默认采用企业推荐的顶层主域 + 左侧导航混合模式)
const layoutMode = ref<LayoutMode>(
  (localStorage.getItem("sb_layout_mode") as LayoutMode) || "mix"
);
const showBreadcrumbs = ref<boolean>(
  localStorage.getItem("sb_show_breadcrumbs") !== "false"
);
const sidebarAccordion = ref<boolean>(
  localStorage.getItem("sb_sidebar_accordion") === "true"
);
const settingsDrawerVisible = ref(false);
const commandPaletteVisible = ref(false);
const viewRefreshSeed = ref(0);
const routeViewKey = computed(() => {
  const userScope = `${authStore.currentUser?.tenantId ?? 0}:${authStore.currentUser?.userId ?? 0}:${authStore.currentUser?.subjectBindingPublicId ?? ""}`;
  if (route.path.startsWith("/apps/real_estate/")) {
    return `re-shell::${userScope}`;
  }
  return `${route.path}::${userScope}`;
});

const prefetchedRoutePaths = new Set<string>();
function prefetchRoutePath(path?: string) {
  if (!path || prefetchedRoutePaths.has(path)) return;
  prefetchedRoutePaths.add(path);
  try {
    const resolved = router.resolve(path);
    for (const record of resolved.matched) {
      const comp = record.components?.default as unknown;
      if (typeof comp === "function") {
        void Promise.resolve((comp as () => unknown)()).catch(() => {
          prefetchedRoutePaths.delete(path);
        });
      }
    }
  } catch {
    prefetchedRoutePaths.delete(path);
  }
}

function prefetchMenuItem(item?: MenuNavItem) {
  if (!item) return;
  const target = item.path ? item : firstMenuPage(item);
  if (target?.path) prefetchRoutePath(target.path);
}
const enableWatermark = ref(localStorage.getItem("sb_enable_watermark") === "true");
const RAIL_THEME_KEY = "sb_rail_theme_v4";
if (!localStorage.getItem(RAIL_THEME_KEY)) {
  localStorage.removeItem("sb_rail_theme_v2");
  localStorage.removeItem("sb_rail_theme_v3");
  localStorage.setItem(RAIL_THEME_KEY, "light");
  localStorage.setItem("sb_rail_theme", "light");
}
const railTheme = ref<"dark" | "light">(
  localStorage.getItem(RAIL_THEME_KEY) === "dark" ? "dark" : "light"
);
const userAvatarUrl = computed(() =>
  resolveAuthorizedFileUrl(authStore.currentUser?.avatarUrl, authStore.token)
);
const avatarLoadError = ref(false);
watch(userAvatarUrl, () => {
  avatarLoadError.value = false;
});

function handlePreferencesSynced(event: Event) {
  const detail = (event as CustomEvent)?.detail;
  if (!detail) return;
  if (detail.layoutMode === "mix" || detail.layoutMode === "side" || detail.layoutMode === "top") {
    layoutMode.value = detail.layoutMode;
  }
  if (detail.railTheme === "light" || (detail.railTheme === "dark" && localStorage.getItem(RAIL_THEME_KEY) === "dark")) {
    railTheme.value = detail.railTheme;
  }
  if (typeof detail.showBreadcrumbs === "boolean") {
    showBreadcrumbs.value = detail.showBreadcrumbs;
  }
  if (typeof detail.sidebarAccordion === "boolean") {
    sidebarAccordion.value = detail.sidebarAccordion;
  }
  if (typeof detail.enableWatermark === "boolean") {
    enableWatermark.value = detail.enableWatermark;
  }
}

function persistShellPreferences() {
  if (!authStore.isAuthenticated) return;
  const existing = authStore.currentUser?.preferences;
  const payload: UserWorkspacePreferences = {
    locale: localeStore.locale,
    timezone: authStore.currentUser?.timezone || existing?.timezone || "Asia/Shanghai",
    layoutMode: layoutMode.value,
    railTheme: railTheme.value,
    showBreadcrumbs: showBreadcrumbs.value,
    sidebarAccordion: sidebarAccordion.value,
    enableWatermark: enableWatermark.value,
    emailNotify: existing?.emailNotify ?? true,
    siteNotify: existing?.siteNotify ?? true,
    securityAlertNotify: existing?.securityAlertNotify ?? true,
    defaultAiModel: existing?.defaultAiModel ?? ""
  };
  authStore.updateUserSnapshot({ preferences: payload, locale: payload.locale });
  void updateUserPreferences(payload).catch(() => undefined);
}

function handleLocaleChange(value: unknown) {
  const next = (String(value) === "en-US" ? "en-US" : "zh-CN") as "zh-CN" | "en-US";
  localeStore.setLocale(next);
  persistShellPreferences();
}

function toggleRailTheme() {
  railTheme.value = railTheme.value === "dark" ? "light" : "dark";
  localStorage.setItem(RAIL_THEME_KEY, railTheme.value);
  localStorage.setItem("sb_rail_theme", railTheme.value);
  persistShellPreferences();
  ElMessage.success(`已切换侧栏风格为「${railTheme.value === "dark" ? "深钛金灰" : "极简雅白"}」`);
}

const watermarkContent = computed(() => {
  if (!enableWatermark.value) return "";
  const u = authStore.currentUser?.nickname || authStore.currentUser?.username || "SaaS用户";
  const t = authStore.currentUser?.tenantCode || "platform";
  return `${u} [${t}]`;
});

function toggleWatermark(val: any) {
  enableWatermark.value = Boolean(val);
  localStorage.setItem("sb_enable_watermark", String(val));
  persistShellPreferences();
}


function handleGlobalKeydown(e: KeyboardEvent) {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    commandPaletteVisible.value = !commandPaletteVisible.value;
  }
}

const menuBadgeMap = ref<Record<string, number>>({});

function handleBadgesUpdated(event: Event) {
  const detail = (event as CustomEvent<Record<string, number>>).detail;
  if (detail && typeof detail === "object") {
    menuBadgeMap.value = detail;
  }
}

function nodeBadgeCount(node: { path?: string; children?: any[] }): number {
  let total = node.path ? Number(menuBadgeMap.value[node.path] || 0) : 0;
  if (Array.isArray(node.children)) {
    for (const child of node.children) {
      total += nodeBadgeCount(child);
    }
  }
  return total;
}

function groupBadgeCount(group: { items?: any[] }): number {
  if (!Array.isArray(group.items)) return 0;
  return group.items.reduce((sum, item) => sum + nodeBadgeCount(item), 0);
}

function handleRefreshActiveView() {
  viewRefreshSeed.value += 1;
}

onMounted(() => {
  if (localStorage.getItem(RAIL_THEME_KEY) !== "dark") {
    railTheme.value = "light";
  }
  window.addEventListener("keydown", handleGlobalKeydown);
  window.addEventListener("sb-preferences-synced", handlePreferencesSynced);
  window.addEventListener("sb-refresh-active-view", handleRefreshActiveView);
  window.addEventListener("re-badges-updated", handleBadgesUpdated);
  if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
    railCompactMediaQuery = window.matchMedia(COMPACT_RAIL_QUERY);
    syncRailForViewport(railCompactMediaQuery.matches);
    railCompactMediaQuery.addEventListener?.("change", handleCompactViewportChange);
  }
});

onUnmounted(() => {
  window.removeEventListener("keydown", handleGlobalKeydown);
  window.removeEventListener("sb-preferences-synced", handlePreferencesSynced);
  window.removeEventListener("sb-refresh-active-view", handleRefreshActiveView);
  window.removeEventListener("re-badges-updated", handleBadgesUpdated);
  railCompactMediaQuery?.removeEventListener?.("change", handleCompactViewportChange);
});

const activeCluster = ref<string>("overview");

const expandedAppIds = ref<number[]>([]);
const hasInitializedNav = ref(false);
const aiAssistantRef = ref<InstanceType<typeof AiAssistantDrawer> | null>(null);
const reAdvisorAiVisible = ref(false);
const canViewServerMonitor = computed(
  () => authStore.isSuperAdmin || authStore.hasPermission("system:monitor:query")
);
const showTenantSwitcher = computed(
  () => authStore.isSuperAdmin || authStore.currentUser?.userType === "TENANT_ADMIN"
);
const workspaceScopeLabel = computed(() => {
  if (authStore.isSuperAdmin) return "平台运营总控";
  if (authStore.hasPermission("biz_real_estate:governance")) return "房产总管理空间";
  if (authStore.hasPermission("biz_real_estate:manage") || authStore.hasPermission("biz_real_estate:assign")) return "门店管理工作台";
  if (route.path.startsWith("/apps/real_estate") || authStore.hasPermission("biz_real_estate:query")) return "置业顾问工作台";
  return "企业工作空间";
});

// 顶层父级目录展开/收起状态管理 (用于左侧侧栏一级折叠树模式)
const expandedClusterKeys = ref<string[]>(
  JSON.parse(
    localStorage.getItem("sb_expanded_clusters") ||
      '["overview", "foundation", "runtime", "engineering", "assurance", "governance", "delivery", "audit"]'
  )
);

function isClusterExpanded(key: string): boolean {
  return expandedClusterKeys.value.includes(key);
}

function toggleClusterExpanded(key: string) {
  if (expandedClusterKeys.value.includes(key)) {
    expandedClusterKeys.value = expandedClusterKeys.value.filter((k) => k !== key);
  } else {
    if (sidebarAccordion.value) {
      expandedClusterKeys.value = [key];
    } else {
      expandedClusterKeys.value = [...expandedClusterKeys.value, key];
    }
  }
  localStorage.setItem("sb_expanded_clusters", JSON.stringify(expandedClusterKeys.value));
}

function ensureClusterExpanded(key: string) {
  if (!expandedClusterKeys.value.includes(key)) {
    if (sidebarAccordion.value) {
      expandedClusterKeys.value = [key];
    } else {
      expandedClusterKeys.value = [...expandedClusterKeys.value, key];
    }
    localStorage.setItem("sb_expanded_clusters", JSON.stringify(expandedClusterKeys.value));
  }
}

function isClusterActive(group: { key: string; items: MenuNavItem[] }): boolean {
  return group.items.some((item) => isSectionActive(item));
}

function setCategoryPosition(pos: "top" | "side") {
  if (pos === "top") {
    setLayoutMode("mix");
  } else {
    setLayoutMode("side");
  }
}

function openAiAssistant() {
  if (route.path.startsWith("/apps/real_estate") && !authStore.isSuperAdmin) {
    reAdvisorAiVisible.value = true;
    return;
  }
  aiAssistantRef.value?.openDrawer();
}

function openDataScreen() {
  window.open("/screen", "_blank");
}

function openApiDocs() {
  window.open("/doc.html", "_blank");
}

function openWebhookCenter() {
  void router.push("/integration/callback");
}

function openServerMonitor() {
  router.push("/server-monitor");
}

function openDownloadCenter() {
  router.push("/file/download-center");
}

function isAppExpanded(appId: number): boolean {
  return expandedAppIds.value.includes(appId);
}

function toggleAppExpanded(appId: number) {
  if (expandedAppIds.value.includes(appId)) {
    expandedAppIds.value = expandedAppIds.value.filter((id) => id !== appId);
  } else {
    if (sidebarAccordion.value) {
      expandedAppIds.value = [appId];
    } else {
      expandedAppIds.value = [...expandedAppIds.value, appId];
    }
  }
}

function ensureAppExpanded(appId: number) {
  if (!expandedAppIds.value.includes(appId)) {
    if (sidebarAccordion.value) {
      expandedAppIds.value = [appId];
    } else {
      expandedAppIds.value = [...expandedAppIds.value, appId];
    }
  }
}

if (authStore.currentUser) {
  tenantStore.syncWithUser(authStore.currentUser);
} else if (!tenantStore.currentTenant) {
  tenantStore.bootstrap();
}

watch(
  () => authStore.currentUser,
  (user) => {
    if (user) {
      tenantStore.syncWithUser(user);
    }
  },
  { immediate: true }
);

const isPlatformScope = computed(
  () => !tenantStore.currentTenant?.code || tenantStore.currentTenant.code.toLowerCase() === "platform"
);

const apps = computed(() => menuStore.navigation);

const clusterMetaMap = computed<Record<string, { label: string; icon: string }>>(() => ({
  overview: { label: isPlatformScope.value ? "平台总览" : "工作台", icon: "DataBoard" },
  business: { label: "日常业务", icon: "Briefcase" },
  foundation: { label: "组织与管理", icon: "Setting" },
  runtime: { label: "文件与集成", icon: "Cpu" },
  real_estate: { label: "房地产销售平台", icon: "OfficeBuilding" },
  engineering: { label: "开发与扩展", icon: "Promotion" },
  assurance: { label: "安全与审计", icon: "DocumentChecked" },
  platform: { label: isPlatformScope.value ? "平台总览" : "企业总览", icon: "DataBoard" },
  governance: { label: "组织与管理", icon: "Setting" },
  delivery: { label: "开发与扩展", icon: "Promotion" },
  audit: { label: "安全与审计", icon: "DocumentChecked" }
}));

const navKeyword = ref("");

const quickFoundMenus = computed(() => {
  const kw = navKeyword.value.trim().toLowerCase();
  if (!kw) return [];
  const results: Array<{ item: MenuNavItem; parentTitle?: string }> = [];
  for (const app of apps.value) {
    if (app.path && app.title.toLowerCase().includes(kw)) {
      results.push({ item: app });
    }
    for (const child of app.children || []) {
      if (
        child.path &&
        (child.title.toLowerCase().includes(kw) || app.title.toLowerCase().includes(kw))
      ) {
        results.push({ item: child, parentTitle: app.title });
      }
    }
  }
  return results.slice(0, 12);
});

function handleQuickMenuJump(item: MenuNavItem) {
  navKeyword.value = "";
  go(item);
}

const appGroups = computed(() => {
  const groups = new Map<string, { key: string; label: string; icon?: string; items: MenuNavItem[] }>();

  for (const app of apps.value) {
    const meta = resolveAppMeta(app.code, app.title, app.metaJson);
    if (meta.standalone) {
      const groupKey = app.code || meta.cluster;
      groups.set(groupKey, {
        key: groupKey,
        label: app.title,
        icon: app.icon || clusterMetaMap.value[meta.cluster]?.icon || "OfficeBuilding",
        items: app.children
      });
      continue;
    }
    const current = groups.get(meta.cluster) ?? {
      key: meta.cluster,
      label: clusterMetaMap.value[meta.cluster]?.label || localeStore.t(`cluster.${meta.cluster}`),
      icon: clusterMetaMap.value[meta.cluster]?.icon,
      items: []
    };
    current.items.push(app);
    groups.set(meta.cluster, current);
  }

  return Array.from(groups.values());
});

const pinnedTopApps = computed(() => {
  return apps.value.filter((app) => app.navPosition === "TOP" || app.navPosition === "BOTH");
});

const isPinnedActive = computed(() => {
  return pinnedTopApps.value.some((app) => isSectionActive(app));
});

const clusterTabs = computed(() => {
  return appGroups.value
    .filter((group) => {
      // 若该分组下所有模块均已作为独立顶部菜单 pinnedTopApps 直接呈现，则不在顶部重复展示该主域大类按钮
      const remaining = group.items.filter((app) => !pinnedTopApps.value.some((p) => p.id === app.id));
      return remaining.length > 0;
    })
    .map((group) => ({
      key: group.key,
      label: clusterMetaMap.value[group.key]?.label || group.label,
      icon: group.icon || clusterMetaMap.value[group.key]?.icon || "Grid",
      items: group.items.filter((app) => app.navPosition !== "SIDE")
    }))
    .filter((group) => group.items.length > 0);
});

const displayedGroups = computed(() => {
  let baseGroups = appGroups.value;
  if (layoutMode.value === "mix") {
    const target = appGroups.value.find((g) => g.key === activeCluster.value);
    const hasSideItems = target && target.items.some((app) => app.navPosition !== "TOP");
    if (target && hasSideItems) {
      baseGroups = [target];
    } else {
      const firstWithSide = appGroups.value.find((g) => g.items.some((app) => app.navPosition !== "TOP"));
      baseGroups = firstWithSide ? [firstWithSide] : appGroups.value;
    }
  }

  return baseGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((app) => app.navPosition !== "TOP")
    }))
    .filter((group) => group.items.length > 0);
});

const topMenuApps = computed(() => {
  return apps.value.filter((app) => app.navPosition !== "SIDE");
});

const currentApp = computed<MenuNavItem | null>(() => {
  for (const item of apps.value) {
    if (isSectionActive(item)) {
      return item;
    }
  }
  return apps.value[0] ?? null;
});

// Sync active cluster and expand active menu on initial navigation or route module change
watch(
  () => currentApp.value,
  (newApp, oldApp) => {
    if (newApp) {
      const meta = resolveAppMeta(newApp.code, newApp.title, newApp.metaJson);
      const groupKey = meta?.standalone ? (newApp.code || meta.cluster) : meta?.cluster;
      if (groupKey) {
        activeCluster.value = groupKey;
        ensureClusterExpanded(groupKey);
      }
      if (!hasInitializedNav.value || (oldApp && oldApp.id !== newApp.id)) {
        ensureAppExpanded(newApp.id);
        hasInitializedNav.value = true;
      }
    }
  },
  { immediate: true }
);

const activeTrail = computed(() => matchMenuTrail(apps.value, route.path, route.query));
const currentSection = computed(() => activeTrail.value[activeTrail.value.length - 1] ?? currentApp.value);
watch(activeTrail, (trail) => {
  const parent = trail[trail.length - 2];
  if (parent && trail.length > 2) ensureAppExpanded(parent.id);
}, { immediate: true });

function descendantPages(app: MenuNavItem) {
  return menuPages(app.children).map((trail) => trail[trail.length - 1]);
}

const currentSectionMeta = computed(() =>
  resolveSectionMeta({
    appCode: currentApp.value?.code,
    fallbackTitle: currentSection.value?.title,
    query: currentSection.value?.query,
    path: currentSection.value?.path
  })
);

const quickEntries = computed<QuickEntry[]>(() =>
  menuPages(apps.value).map((trail) => ({
    value: trail.map((item) => item.title).join(" / "),
    target: trail[trail.length - 1]
  }))
);

const userInitial = computed(() =>
  (authStore.currentUser?.nickname || authStore.currentUser?.username || "U").trim().slice(0, 1).toUpperCase()
);

function go(item: MenuNavItem) {
  const target = item.path ? item : firstMenuPage(item);
  if (target) router.push({ path: target.path, query: target.query });
}

function switchApp(app: MenuNavItem) {
  ensureAppExpanded(app.id);
  const target = firstMenuPage(app);
  if (target) go(target);
}

function handleAppClick(app: MenuNavItem) {
  if (app.children.length > 0) {
    toggleAppExpanded(app.id);
  } else {
    switchApp(app);
  }
}

function handleCollapsedAppClick(app: MenuNavItem) {
  if (app.children.length > 0) {
    railCollapsed.value = false;
    ensureAppExpanded(app.id);
    return;
  }
  switchApp(app);
}

function handleCollapsedClusterClick(key: string) {
  railCollapsed.value = false;
  activeCluster.value = key;
  ensureClusterExpanded(key);
}

function switchCluster(key: string) {
  activeCluster.value = key;
  ensureClusterExpanded(key);
  const targetGroup = appGroups.value.find((g) => g.key === key);
  if (targetGroup && targetGroup.items.length > 0) {
    const isCurrentInGroup = targetGroup.items.some(isSectionActive);
    if (!isCurrentInGroup) {
      const firstApp = targetGroup.items[0];
      switchApp(firstApp);
    }
  }
}

const layoutModeOptions = [
  {
    key: "mix" as LayoutMode,
    title: "顶层主域置顶模式 (Top-Side Mix)",
    badge: "企业推荐",
    desc: "基础治理/运行支撑等顶层主域置于顶部，左侧专注对应二级功能"
  },
  {
    key: "side" as LayoutMode,
    title: "左侧多级折叠树模式 (Sidebar Tree)",
    badge: "经典树形",
    desc: "基础治理/运行支撑等顶层主域作为左侧一级折叠菜单，支持整树展开/收起"
  },
  {
    key: "top" as LayoutMode,
    title: "全顶部横向模式 (Full Horizontal)",
    badge: "最大画布",
    desc: "菜单导航完全横向置顶展开，隐藏侧边栏，最大化工作区空间"
  }
];

function setLayoutMode(mode: LayoutMode, silent = false) {
  layoutMode.value = mode;
  localStorage.setItem("sb_layout_mode", mode);
  persistShellPreferences();
  if (!silent) {
    const match = layoutModeOptions.find((opt) => opt.key === mode);
    ElMessage.success(`已切换至「${match?.title || mode}」`);
  }
}

function toggleBreadcrumbs(val: any, syncServer = true) {
  showBreadcrumbs.value = Boolean(val);
  localStorage.setItem("sb_show_breadcrumbs", String(showBreadcrumbs.value));
  if (syncServer) {
    persistShellPreferences();
  }
}

function toggleSidebarAccordion(val: any, syncServer = true) {
  sidebarAccordion.value = Boolean(val);
  localStorage.setItem("sb_sidebar_accordion", String(sidebarAccordion.value));
  if (sidebarAccordion.value && currentApp.value) {
    expandedAppIds.value = [currentApp.value.id];
  }
  if (syncServer) {
    persistShellPreferences();
  }
}

function resetLayoutSettings() {
  railTheme.value = "light";
  localStorage.setItem(RAIL_THEME_KEY, "light");
  localStorage.setItem("sb_rail_theme", "light");
  toggleBreadcrumbs(true, false);
  toggleSidebarAccordion(false, false);
  themeStore.setSurface("matte");
  setLayoutMode("mix", true);
  ElMessage.success("已恢复平台默认布局与素净实底设置");
}

function isExactActive(item: MenuNavItem): boolean {
  if (!item.path) {
    return false;
  }
  const pathMatches =
    route.path === item.path ||
    (item.path !== "/" && route.path.startsWith(`${item.path}/`));
  if (!pathMatches) {
    return false;
  }
  return Object.entries(item.query).every(([key, value]) => String(route.query[key] ?? "") === value);
}

function isSectionActive(item: MenuNavItem): boolean {
  return isExactActive(item) || item.children.some((child) => isSectionActive(child));
}

function querySearch(keyword: string, callback: (items: QuickEntry[]) => void) {
  const normalized = keyword.trim().toLowerCase();
  callback(
    quickEntries.value
      .filter((item) => !normalized || item.value.toLowerCase().includes(normalized))
      .slice(0, 10)
  );
}

function handleQuickSelect(item: Record<string, unknown>) {
  const target = item.target as MenuNavItem | undefined;
  if (target) {
    go(target);
  }
}

function handleAtlasSelect(item: MenuNavItem) {
  directoryVisible.value = false;
  mobileDrawerVisible.value = false;
  const target = firstMenuPage(item);
  if (target) go(target);
}

async function handleLogout() {
  await authStore.logout();
  router.push({ path: "/login", query: buildPortalLoginQuery() });
}

async function handleRefreshNavigation() {
  await menuStore.refresh();
  if (!menuStore.routesReady) {
    router.replace({ path: route.path, query: route.query, hash: route.hash });
  }
}

const navScrollRef = ref<HTMLElement | null>(null);
const navHoverPill = ref({ x: 8, y: 0, w: 200, h: 32, show: false });
const navActiveIndicator = ref({ x: 8, y: 0, h: 20, show: false });

function handleNavPointerOver(ev: MouseEvent) {
  const nav = navScrollRef.value;
  if (!nav || railCollapsed.value) {
    navHoverPill.value.show = false;
    return;
  }
  const btn = (ev.target as Element | null)?.closest<HTMLElement>(
    "button.console-shell__cluster-parent, button.console-shell__rail-app, button.console-shell__submenu-item"
  );
  if (!btn || !nav.contains(btn)) return;
  const navRect = nav.getBoundingClientRect();
  const btnRect = btn.getBoundingClientRect();
  navHoverPill.value = {
    x: btnRect.left - navRect.left,
    y: btnRect.top - navRect.top + nav.scrollTop,
    w: btnRect.width,
    h: btnRect.height,
    show: true
  };
}

function handleNavPointerLeave() {
  navHoverPill.value.show = false;
}

function syncActiveSpringBar() {
  void nextTick(() => {
    const nav = navScrollRef.value;
    if (!nav || railCollapsed.value) {
      navActiveIndicator.value.show = false;
      return;
    }
    const active = nav.querySelector<HTMLElement>(
      ".console-shell__submenu-item.is-active, .console-shell__rail-app:not(.has-children).is-active, .console-shell__cluster-parent--single.is-active"
    );
    if (!active) {
      navActiveIndicator.value.show = false;
      return;
    }
    const navRect = nav.getBoundingClientRect();
    const actRect = active.getBoundingClientRect();
    navActiveIndicator.value = {
      x: Math.max(4, actRect.left - navRect.left),
      y: actRect.top - navRect.top + nav.scrollTop + 6,
      h: Math.max(14, actRect.height - 12),
      show: true
    };
  });
}

watch(
  () => [route.fullPath, layoutMode.value, railCollapsed.value, menuStore.navigation.length],
  () => {
    syncActiveSpringBar();
    window.setTimeout(syncActiveSpringBar, 190);
  }
);

onMounted(() => {
  if (!menuStore.bootstrapped && !menuStore.lastError) {
    void menuStore.bootstrap();
  }
  void authStore.bootstrap();
  syncActiveSpringBar();
  window.setTimeout(syncActiveSpringBar, 320);
});
</script>

<template>
  <div class="console-shell" :class="{ 'console-shell--collapsed': railCollapsed, [`layout--${layoutMode}`]: true }">
    <!-- 左侧主导航（仅在非顶部模式时显示） -->
    <aside v-if="layoutMode !== 'top'" class="console-shell__rail" :class="`rail-theme--${railTheme}`">
      <div
        class="console-shell__brand"
        :class="{ 'is-clickable': railCollapsed }"
        :title="railCollapsed ? '点击展开左侧主导航' : ''"
        @click="railCollapsed ? (railCollapsed = false) : null"
      >
        <TianshuLogo
          :size="26"
          :show-text="!railCollapsed"
          :theme="railTheme"
        />
      </div>

      <div v-if="!railCollapsed" class="console-shell__nav-search">
        <el-input
          v-model="navKeyword"
          size="small"
          clearable
          placeholder="搜功能（如：客户、审批、导出）"
          aria-label="快速搜索菜单功能"
        />
        <div v-if="navKeyword.trim()" class="console-shell__nav-search-results">
          <button
            v-for="entry in quickFoundMenus"
            :key="entry.item.id"
            type="button"
            class="console-shell__nav-search-hit"
            @click="handleQuickMenuJump(entry.item)"
          >
            <span class="hit-title">{{ entry.item.title }}</span>
            <span v-if="entry.parentTitle" class="hit-parent">{{ entry.parentTitle }}</span>
          </button>
          <div v-if="quickFoundMenus.length === 0" class="console-shell__nav-search-empty">
            未找到匹配功能，可尝试输入“客户 / 审批 / 员工 / AI”
          </div>
        </div>
      </div>

      <nav
        ref="navScrollRef"
        class="console-shell__navigation"
        aria-label="主导航"
        @mouseover="handleNavPointerOver"
        @mouseleave="handleNavPointerLeave"
        @click="syncActiveSpringBar"
      >
        <!-- 悬浮跟随微光底衬 + 激活弹簧滑移竖条 -->
        <span
          class="nav-hover-spotlight"
          :class="{ 'is-visible': navHoverPill.show }"
          :style="{
            transform: `translate3d(${navHoverPill.x}px, ${navHoverPill.y}px, 0)`,
            width: `${navHoverPill.w}px`,
            height: `${navHoverPill.h}px`
          }"
          aria-hidden="true"
        />
        <span
          class="nav-active-spring-bar"
          :class="{ 'is-visible': navActiveIndicator.show }"
          :style="{
            transform: `translate3d(${navActiveIndicator.x}px, ${navActiveIndicator.y}px, 0)`,
            height: `${navActiveIndicator.h}px`
          }"
          aria-hidden="true"
        />
        <!-- 模式 A：顶层父级置顶模式 (Top-Side Mix) 侧栏展示当前主域下的二级应用 -->
        <template v-if="layoutMode === 'mix'">
          <div v-if="!railCollapsed" class="console-shell__cluster-title">
            {{ clusterMetaMap[activeCluster]?.label || '模块导航' }}
          </div>
          <section v-for="group in displayedGroups" :key="group.key" class="console-shell__rail-group">
            <div v-for="app in group.items" :key="app.id" class="console-shell__app-group">
              <!-- 折叠状态下：浮层菜单 -->
              <el-popover
                v-if="railCollapsed && app.children && app.children.length"
                placement="right-start"
                trigger="hover"
                :offset="12"
                :show-after="100"
                :popper-class="railTheme === 'dark' ? 'rail-collapsed-popover rail-collapsed-popover--dark' : 'rail-collapsed-popover'"
                :width="210"
              >
                <template #reference>
                  <button
                    class="console-shell__rail-app"
                    :class="{
                      'is-active': isSectionActive(app)
                    }"
                    @click="handleCollapsedAppClick(app)"
                  >
                    <el-icon class="console-shell__rail-icon">
                      <component :is="resolveAppIcon(app.code, app.icon, app.title)" />
                    </el-icon>
                  </button>
                </template>
                <div class="rail-popover-menu">
                  <div class="rail-popover-header">
                    <span class="rail-popover-title">{{ app.title }}</span>
                  </div>
                  <div class="rail-popover-sub-list">
                    <div
                      v-for="item in descendantPages(app)"
                      :key="item.id"
                      class="rail-popover-sub-item"
                      :class="{ 'is-active': isExactActive(item) }"
                      @click="go(item)"
                    >
                      <el-icon class="rail-popover-sub-icon">
                        <component :is="resolveAppIcon(item.code, item.icon, item.title)" />
                      </el-icon>
                      <span class="rail-popover-sub-text">{{ item.title }}</span>
                    </div>
                  </div>
                </div>
              </el-popover>
              <el-tooltip
                v-else-if="railCollapsed"
                :content="app.title"
                placement="right"
                :offset="14"
              >
                <button
                  class="console-shell__rail-app"
                  :class="{ 'is-active': isSectionActive(app) }"
                  @click="handleAppClick(app)"
                >
                  <el-icon class="console-shell__rail-icon">
                    <component :is="resolveAppIcon(app.code, app.icon, app.title)" />
                  </el-icon>
                </button>
              </el-tooltip>

              <!-- 展开状态下：原装完整折叠项 -->
              <template v-else>
                <button
                  class="console-shell__rail-app"
                  :class="{
                    'is-active': isSectionActive(app),
                    'is-expanded': isAppExpanded(app.id),
                    'has-children': app.children.length > 0
                  }"
                  :title="app.title"
                  @click="handleAppClick(app)"
                >
                  <el-icon class="console-shell__rail-icon">
                    <component :is="resolveAppIcon(app.code, app.icon, app.title)" />
                  </el-icon>
                  <span class="console-shell__rail-title">{{ app.title }}</span>
                  <span v-if="nodeBadgeCount(app) > 0" class="re-nav-badge">{{ nodeBadgeCount(app) > 99 ? "99+" : nodeBadgeCount(app) }}</span>
                  <el-icon v-if="app.children.length" class="console-shell__rail-arrow" :class="{ 'is-open': isAppExpanded(app.id) }">
                    <ArrowRight />
                  </el-icon>
                </button>

                <!-- 三级子菜单 -->
                <transition name="submenu-slide">
                  <div
                    v-if="isAppExpanded(app.id) && app.children.length"
                    class="console-shell__submenu"
                  >
                    <button
                      v-for="item in descendantPages(app)"
                      :key="item.id"
                      class="console-shell__submenu-item"
                            :aria-current="isExactActive(item) ? 'page' : undefined"
                      :class="{ 'is-active': isExactActive(item) }"
                      @click="go(item)"
                    >
                      <el-icon class="console-shell__submenu-icon">
                        <component :is="resolveAppIcon(item.code, item.icon, item.title)" />
                      </el-icon>
                      <span class="console-shell__submenu-text">{{ item.title }}</span>
                      <span v-if="nodeBadgeCount(item) > 0" class="re-nav-badge">{{ nodeBadgeCount(item) > 99 ? "99+" : nodeBadgeCount(item) }}</span>
                    </button>
                  </div>
                </transition>
              </template>
            </div>
          </section>
        </template>

        <!-- 模式 B：顶层父级在左侧模式 (Sidebar Tree) 顶级主域作为一级可折叠父菜单 -->
        <template v-else-if="layoutMode === 'side'">
          <section v-for="group in displayedGroups" :key="group.key" class="console-shell__cluster-section">
            <!-- 单一无子模块独立大类 (如平台总览) -->
            <div v-if="group.items.length === 1 && (!group.items[0].children || group.items[0].children.length === 0)" class="console-shell__cluster-parent-wrap">
              <el-tooltip
                :disabled="!railCollapsed"
                :content="group.label"
                placement="right"
                :offset="14"
              >
                <button
                  class="console-shell__cluster-parent console-shell__cluster-parent--single"
                  :class="{ 'is-active': isSectionActive(group.items[0]) }"
                  :title="railCollapsed ? '' : group.label"
                  @click="handleAppClick(group.items[0])"
                >
                  <el-icon class="cluster-parent-icon">
                    <component :is="group.icon || clusterMetaMap[group.key]?.icon || 'DataBoard'" />
                  </el-icon>
                  <span class="cluster-parent-title">{{ group.label }}</span>
                </button>
              </el-tooltip>
            </div>

            <!-- 包含多个二级模块的顶层父级 (如基础治理、运行支撑、工程交付、审计追踪) -->
            <div v-else class="console-shell__cluster-group">
              <!-- 折叠状态下：悬浮气泡二级/三级菜单 (完美解决收起后二级菜单不明显/出不来的问题) -->
              <el-popover
                v-if="railCollapsed"
                placement="right-start"
                trigger="hover"
                :offset="12"
                :show-after="100"
                :popper-class="railTheme === 'dark' ? 'rail-collapsed-popover rail-collapsed-popover--dark' : 'rail-collapsed-popover'"
                :width="230"
              >
                <template #reference>
                  <button
                    class="console-shell__cluster-parent"
                    :class="{
                      'is-active': isClusterActive(group)
                    }"
                    @click="handleCollapsedClusterClick(group.key)"
                  >
                    <el-icon class="cluster-parent-icon">
                      <component :is="group.icon || clusterMetaMap[group.key]?.icon || 'Grid'" />
                    </el-icon>
                    <span class="cluster-parent-title">{{ group.label }}</span>
                  </button>
                </template>

                <!-- 浮层内容：该模块大类下的完整菜单树 -->
                <div class="rail-popover-menu">
                  <div class="rail-popover-header">
                    <el-icon class="rail-popover-icon">
                      <component :is="group.icon || clusterMetaMap[group.key]?.icon || 'Grid'" />
                    </el-icon>
                    <span class="rail-popover-title">{{ group.label }}</span>
                  </div>
                  <div class="rail-popover-body">
                    <div v-for="app in group.items" :key="app.id" class="rail-popover-item-wrap">
                      <div
                        class="rail-popover-app"
                        :class="{ 'is-active': isSectionActive(app) }"
                        @click="handleAppClick(app)"
                      >
                        <el-icon class="rail-popover-app-icon">
                          <component :is="resolveAppIcon(app.code, app.icon, app.title)" />
                        </el-icon>
                        <span class="rail-popover-app-title">{{ app.title }}</span>
                      </div>
                      <div v-if="app.children && app.children.length" class="rail-popover-sub-list">
                        <div
                          v-for="item in descendantPages(app)"
                          :key="item.id"
                          class="rail-popover-sub-item"
                          :class="{ 'is-active': isExactActive(item) }"
                          @mouseenter="prefetchMenuItem(item)"
                          @click="go(item)"
                        >
                          <el-icon class="rail-popover-sub-icon">
                            <component :is="resolveAppIcon(item.code, item.icon, item.title)" />
                          </el-icon>
                          <span class="rail-popover-sub-text">{{ item.title }}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </el-popover>

              <!-- 正常展开状态下：内嵌完整树展开 -->
              <template v-else>
                <button
                  class="console-shell__cluster-parent"
                  :class="{
                    'is-expanded': isClusterExpanded(group.key),
                    'is-active': isClusterActive(group)
                  }"
                  :aria-expanded="isClusterExpanded(group.key)"
                  :title="`${group.label} (点击展开/折叠)`"
                  @click="toggleClusterExpanded(group.key)"
                >
                  <el-icon class="cluster-parent-icon">
                    <component :is="group.icon || clusterMetaMap[group.key]?.icon || 'Grid'" />
                  </el-icon>
                  <span class="cluster-parent-title">{{ group.label }}</span>
                  <span v-if="groupBadgeCount(group) > 0" class="re-nav-badge">{{ groupBadgeCount(group) > 99 ? "99+" : groupBadgeCount(group) }}</span>
                  <el-icon class="cluster-parent-arrow" :class="{ 'is-open': isClusterExpanded(group.key) }">
                    <ArrowRight />
                  </el-icon>
                </button>

                <!-- 展开后的二级应用列表 (轻量内缩进树) -->
                <transition name="cluster-slide">
                  <div v-if="isClusterExpanded(group.key)" class="console-shell__cluster-children">
                    <div v-for="app in group.items" :key="app.id" class="console-shell__app-group">
                      <button
                        class="console-shell__rail-app console-shell__rail-app--nested"
                        :class="{
                          'is-active': isSectionActive(app),
                          'is-expanded': isAppExpanded(app.id),
                          'has-children': app.children.length > 0
                        }"
                        :title="app.title"
                        :aria-expanded="app.children.length ? isAppExpanded(app.id) : undefined"
                        @mouseenter="prefetchMenuItem(app)"
                        @click="handleAppClick(app)"
                      >
                        <el-icon class="console-shell__rail-icon">
                          <component :is="resolveAppIcon(app.code, app.icon, app.title)" />
                        </el-icon>
                        <span class="console-shell__rail-title">{{ app.title }}</span>
                        <span v-if="nodeBadgeCount(app) > 0" class="re-nav-badge">{{ nodeBadgeCount(app) > 99 ? "99+" : nodeBadgeCount(app) }}</span>
                        <el-icon v-if="app.children.length" class="console-shell__rail-arrow" :class="{ 'is-open': isAppExpanded(app.id) }">
                          <ArrowRight />
                        </el-icon>
                      </button>

                      <!-- 三级子功能菜单 -->
                      <transition name="submenu-slide">
                        <div
                          v-if="isAppExpanded(app.id) && app.children.length"
                          class="console-shell__submenu console-shell__submenu--nested"
                        >
                          <button
                            v-for="item in descendantPages(app)"
                            :key="item.id"
                            class="console-shell__submenu-item"
                            :aria-current="isExactActive(item) ? 'page' : undefined"
                            :class="{ 'is-active': isExactActive(item) }"
                            @mouseenter="prefetchMenuItem(item)"
                            @click="go(item)"
                          >
                            <el-icon class="console-shell__submenu-icon">
                              <component :is="resolveAppIcon(item.code, item.icon, item.title)" />
                            </el-icon>
                            <span class="console-shell__submenu-text">{{ item.title }}</span>
                            <span v-if="nodeBadgeCount(item) > 0" class="re-nav-badge">{{ nodeBadgeCount(item) > 99 ? "99+" : nodeBadgeCount(item) }}</span>
                          </button>
                        </div>
                      </transition>
                    </div>
                  </div>
                </transition>
              </template>
            </div>
          </section>
        </template>
      </nav>

      <div v-if="menuStore.loading || menuStore.lastError" class="console-shell__nav-state">
        <span>{{ menuStore.loading ? "导航加载中" : "导航加载失败" }}</span>
        <el-button link :loading="menuStore.loading" @click="handleRefreshNavigation">重试</el-button>
      </div>

      <footer class="console-shell__rail-footer" :class="{ 'is-collapsed': railCollapsed }">
        <template v-if="railCollapsed">
          <button
            class="console-shell__collapsed-expand-bar"
            title="点击展开左侧主导航"
            aria-label="展开导航"
            @click="railCollapsed = false"
          >
            <el-icon class="expand-icon"><Expand /></el-icon>
            <span class="expand-label">展开</span>
          </button>
        </template>
        <template v-else>
          <button class="console-shell__directory-trigger" title="功能索引 (快捷导航地图)" @click="directoryVisible = true">
            <Grid class="console-shell__directory-icon" />
            <span>{{ localeStore.t("shell.directory") }}</span>
          </button>

          <div class="console-shell__footer-actions">
            <!-- 顶层父级位置便捷切换按钮 (在顶部 vs 在左侧) -->
            <el-tooltip :content="layoutMode === 'side' ? '点击切换为「顶层主域置顶模式」' : '点击切换为「左侧多级折叠树模式」'" placement="top">
              <button
                class="console-shell__footer-icon-btn"
                :aria-label="layoutMode === 'side' ? '切换为顶层主域置顶模式' : '切换为左侧折叠树模式'"
                @click="setCategoryPosition(layoutMode === 'side' ? 'top' : 'side')"
              >
                <el-icon><SwitchIcon /></el-icon>
              </button>
            </el-tooltip>

            <!-- 侧栏风格切换 (深钛金灰 vs 极简雅白) -->
            <el-tooltip :content="railTheme === 'dark' ? '点击切换为「极简雅白」侧栏' : '点击切换为「深钛金灰」侧栏'" placement="top">
              <button
                class="console-shell__footer-icon-btn"
                :aria-label="railTheme === 'dark' ? '切换为极简雅白侧栏' : '切换为深钛金灰侧栏'"
                @click="toggleRailTheme"
              >
                <el-icon><component :is="railTheme === 'dark' ? Sunny : Moon" /></el-icon>
              </button>
            </el-tooltip>

            <button
              class="console-shell__collapse-trigger"
              title="收起侧栏主导航"
              aria-label="收起导航"
              @click="railCollapsed = true"
            >
              <Fold />
            </button>
          </div>
        </template>
      </footer>
    </aside>

    <div class="console-shell__main">
      <div class="console-shell__top-dock">
        <header class="console-shell__topbar">
        <!-- 移动端汉堡导航菜单按钮 (<760px 显示) -->
        <button
          class="console-shell__mobile-menu-btn"
          aria-label="打开移动端导航抽屉"
          title="打开导航"
          @click="mobileDrawerVisible = true"
        >
          <el-icon class="mobile-menu-icon"><Fold /></el-icon>
        </button>

        <!-- 侧栏折叠/展开常驻快捷按钮 (醒目快捷键：直接点击切换展开/收起) -->
        <button
          v-if="layoutMode !== 'top'"
          class="console-shell__rail-toggle-pill"
          :class="{ 'is-collapsed': railCollapsed }"
          :title="railCollapsed ? '展开左侧菜单' : '收起左侧菜单'"
          :aria-label="railCollapsed ? '展开左侧菜单' : '收起左侧菜单'"
          @click="railCollapsed = !railCollapsed"
        >
          <el-icon class="toggle-icon"><component :is="railCollapsed ? Expand : Fold" /></el-icon>
          <span class="toggle-text">{{ railCollapsed ? '展开菜单' : '收起' }}</span>
        </button>

        <!-- 顶部菜单模式下的品牌展示 -->
        <div v-if="layoutMode === 'top'" class="console-shell__brand console-shell__brand--top">
          <TianshuLogo
            :size="26"
            show-text
            :theme="railTheme"
          />
        </div>

        <!-- 侧栏模式下的面包屑导航 (mix 模式顶栏主域导航优先，避免双栏挤压截断) -->
        <div v-else-if="showBreadcrumbs && layoutMode !== 'mix'" class="console-shell__breadcrumb-bar">
          <span class="console-shell__breadcrumb-app">{{ currentApp?.title ?? "控制台" }}</span>
          <template
            v-for="node in activeTrail.slice(1).filter((n, idx, arr) => n.title && n.title !== (idx === 0 ? currentApp?.title : arr[idx - 1].title))"
            :key="node.id"
          >
            <span class="console-shell__breadcrumb-sep">/</span>
            <span class="console-shell__breadcrumb-page">{{ node.title }}</span>
          </template>
        </div>
        <div v-else-if="layoutMode !== 'mix'" class="console-shell__title-block console-shell__title-block--minimal">
          <h1>{{ currentSectionMeta.label }}</h1>
        </div>

        <!-- 混合双导航模式 (Top-Side Mix) 顶部主域导航 -->
        <div v-if="layoutMode === 'mix'" class="console-shell__top-domains">
          <!-- 独立置顶模块 (如平台总览等直接在顶部点击的模块) -->
          <template v-for="app in pinnedTopApps" :key="`mix-pinned-${app.id}`">
            <button
              v-if="!app.children || app.children.length === 0"
              class="console-shell__domain-tab console-shell__domain-tab--pinned"
              :class="{ 'is-active': isSectionActive(app) }"
              :title="app.title"
              @click="switchApp(app)"
            >
              <el-icon class="console-shell__domain-icon">
                <component :is="resolveAppIcon(app.code, app.icon, app.title)" />
              </el-icon>
              <span class="console-shell__domain-label">{{ app.title }}</span>
            </button>
            <el-dropdown
              v-else
              trigger="hover"
              placement="bottom-start"
              popper-class="console-shell__top-dropdown"
            >
              <button
                class="console-shell__domain-tab console-shell__domain-tab--pinned"
                :class="{ 'is-active': isSectionActive(app) }"
                :title="app.title"
                @click="handleAppClick(app)"
              >
                <el-icon class="console-shell__domain-icon">
                  <component :is="resolveAppIcon(app.code, app.icon, app.title)" />
                </el-icon>
                <span class="console-shell__domain-label">{{ app.title }}</span>
                <el-icon class="console-shell__top-nav-arrow" style="font-size: 11px; margin-left: 2px;">
                  <ArrowDown />
                </el-icon>
              </button>
              <template #dropdown>
                <el-dropdown-menu class="console-shell__top-flyout">
                  <div class="console-shell__top-flyout-header">
                    <span class="console-shell__top-flyout-icon">
                      <component :is="resolveAppIcon(app.code, app.icon, app.title)" />
                    </span>
                    <strong>{{ app.title }}</strong>
                    <span class="console-shell__top-flyout-count">{{ descendantPages(app).length }} 个功能</span>
                  </div>
                  <MenuDirectoryPages v-if="app.children.some((child) => child.children.length)" :nodes="app.children" @select="go" />
                  <el-dropdown-item
                    v-for="sub in app.children.some((child) => child.children.length) ? [] : descendantPages(app)"
                    :key="sub.id"
                    :class="{ 'is-sub-active': isExactActive(sub) }"
                    @click="go(sub)"
                  >
                    <div class="console-shell__flyout-item">
                      <el-icon v-if="sub.icon" class="flyout-icon">
                        <component :is="sub.icon" />
                      </el-icon>
                      <span v-else class="flyout-bullet" />
                      <span class="flyout-label">{{ sub.title }}</span>
                    </div>
                  </el-dropdown-item>
                </el-dropdown-menu>
              </template>
            </el-dropdown>
          </template>

          <span v-if="pinnedTopApps.length > 0 && clusterTabs.length > 0" class="console-shell__domain-divider" />

          <!-- 主域集群切换按钮 -->
          <button
            v-for="cluster in clusterTabs"
            :key="cluster.key"
            class="console-shell__domain-tab"
            :class="{ 'is-active': !isPinnedActive && activeCluster === cluster.key }"
            @click="switchCluster(cluster.key)"
          >
            <el-icon class="console-shell__domain-icon">
              <component :is="cluster.icon" />
            </el-icon>
            <span class="console-shell__domain-label">{{ cluster.label }}</span>
            <span v-if="cluster.items.length" class="console-shell__domain-badge">{{ cluster.items.length }}</span>
          </button>
        </div>

        <!-- 左侧菜单模式 (Side Menu) 且存在置顶/双显项目时的顶部快捷导航 -->
        <div v-else-if="layoutMode === 'side' && pinnedTopApps.length > 0" class="console-shell__header-pinned-wrap">
          <span class="console-shell__header-vdivider" />
          <div class="console-shell__pinned-pill-group">
            <template v-for="app in pinnedTopApps" :key="`side-pinned-${app.id}`">
              <!-- 无子菜单直接点击导航 -->
              <button
                v-if="!app.children || app.children.length === 0"
                class="console-shell__pinned-pill"
                :class="{ 'is-active': isSectionActive(app) }"
                :title="app.title"
                @click="switchApp(app)"
              >
                <el-icon class="pinned-pill-icon">
                  <component :is="resolveAppIcon(app.code, app.icon, app.title)" />
                </el-icon>
                <span class="pinned-pill-text">{{ app.title }}</span>
              </button>

              <!-- 拥有子菜单使用下拉浮层 -->
              <el-dropdown
                v-else
                trigger="hover"
                placement="bottom-start"
                popper-class="console-shell__top-dropdown"
              >
                <button
                  class="console-shell__pinned-pill"
                  :class="{ 'is-active': isSectionActive(app) }"
                  :title="app.title"
                  @click="handleAppClick(app)"
                >
                  <el-icon class="pinned-pill-icon">
                    <component :is="resolveAppIcon(app.code, app.icon, app.title)" />
                  </el-icon>
                  <span class="pinned-pill-text">{{ app.title }}</span>
                  <el-icon class="pinned-pill-arrow">
                    <ArrowDown />
                  </el-icon>
                </button>
                <template #dropdown>
                  <el-dropdown-menu class="console-shell__top-flyout">
                    <div class="console-shell__top-flyout-header">
                      <span class="console-shell__top-flyout-icon">
                        <component :is="resolveAppIcon(app.code, app.icon, app.title)" />
                      </span>
                      <strong>{{ app.title }}</strong>
                      <span class="console-shell__top-flyout-count">{{ descendantPages(app).length }} 个功能</span>
                    </div>
                    <MenuDirectoryPages v-if="app.children.some((child) => child.children.length)" :nodes="app.children" @select="go" />
                  <el-dropdown-item
                    v-for="sub in app.children.some((child) => child.children.length) ? [] : descendantPages(app)"
                      :key="sub.id"
                      :class="{ 'is-sub-active': isExactActive(sub) }"
                      @click="go(sub)"
                    >
                      <div class="console-shell__flyout-item">
                        <el-icon v-if="sub.icon" class="flyout-icon">
                          <component :is="sub.icon" />
                        </el-icon>
                        <span v-else class="flyout-bullet" />
                        <span class="flyout-label">{{ sub.title }}</span>
                      </div>
                    </el-dropdown-item>
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
            </template>
          </div>
        </div>

        <!-- 顶部菜单模式 (Top Menu) 横向主菜单与下拉 -->
        <div v-else-if="layoutMode === 'top'" class="console-shell__top-menu-bar">
          <template v-for="app in topMenuApps" :key="app.id">
            <!-- 无子菜单直接点击导航 -->
            <button
              v-if="!app.children || app.children.length === 0"
              class="console-shell__top-nav-item"
              :class="{ 'is-active': currentApp?.id === app.id }"
              :title="app.title"
              @click="switchApp(app)"
            >
              <span class="console-shell__top-nav-icon">
                <component :is="resolveAppIcon(app.code, app.icon, app.title)" />
              </span>
              <span class="console-shell__top-nav-title">{{ app.title }}</span>
            </button>

            <!-- 拥有子菜单使用下拉浮层 -->
            <el-dropdown
              v-else
              trigger="hover"
              placement="bottom-start"
              popper-class="console-shell__top-dropdown"
            >
              <button
                class="console-shell__top-nav-item"
                :class="{ 'is-active': currentApp?.id === app.id }"
                :title="app.title"
                @click="handleAppClick(app)"
              >
                <span class="console-shell__top-nav-icon">
                  <component :is="resolveAppIcon(app.code, app.icon, app.title)" />
                </span>
                <span class="console-shell__top-nav-title">{{ app.title }}</span>
                <el-icon class="console-shell__top-nav-arrow">
                  <ArrowDown />
                </el-icon>
              </button>
              <template #dropdown>
                <el-dropdown-menu class="console-shell__top-flyout">
                  <div class="console-shell__top-flyout-header">
                    <span class="console-shell__top-flyout-icon">
                      <component :is="resolveAppIcon(app.code, app.icon, app.title)" />
                    </span>
                    <strong>{{ app.title }}</strong>
                    <span class="console-shell__top-flyout-count">{{ descendantPages(app).length }} 个功能</span>
                  </div>
                  <MenuDirectoryPages v-if="app.children.some((child) => child.children.length)" :nodes="app.children" @select="go" />
                  <el-dropdown-item
                    v-for="sub in app.children.some((child) => child.children.length) ? [] : descendantPages(app)"
                    :key="sub.id"
                    :class="{ 'is-sub-active': isExactActive(sub) }"
                    @click="go(sub)"
                  >
                    <div class="console-shell__flyout-item">
                      <el-icon v-if="sub.icon" class="flyout-icon">
                        <component :is="sub.icon" />
                      </el-icon>
                      <span v-else class="flyout-bullet" />
                      <span class="flyout-label">{{ sub.title }}</span>
                      <span v-if="sub.code === 'iam_role'" class="flyout-badge">矩阵/抽屉</span>
                      <span v-else-if="sub.code === 'iam_user'" class="flyout-badge">诊断器</span>
                    </div>
                  </el-dropdown-item>
                </el-dropdown-menu>
              </template>
            </el-dropdown>
          </template>
        </div>

        <div class="console-shell__topbar-actions">
          <div id="console-context-actions" class="console-shell__context-actions" />

          <div class="console-shell__quick-jump" @click="commandPaletteVisible = true">
            <el-autocomplete
              popper-class="console-shell__quick-popper"
              :fetch-suggestions="querySearch"
              placeholder="搜索功能 (⌘K)..."
              clearable
              @select="handleQuickSelect"
            >
              <template #prefix>
                <Search />
              </template>
              <template #default="{ item }">
                <span class="console-shell__quick-option">{{ item.value }}</span>
              </template>
            </el-autocomplete>
          </div>

          <!-- 系统运行状态指示器 -->
          <div class="console-shell__sla-pill" title="系统各服务模块运行正常，数据传输稳定">
            <span class="sla-dot-pulse" />
            <span class="sla-text">运行正常</span>
          </div>

          <!-- 快捷中枢与主题/语言/布局聚合面板 -->
          <QuickLaunchpadPopover
            :layout-mode="layoutMode"
            @open-data-screen="openDataScreen"
            @open-download-center="openDownloadCenter"
            @open-server-monitor="openServerMonitor"
            @open-webhook-center="openWebhookCenter"
            @open-api-docs="openApiDocs"
            @open-settings="settingsDrawerVisible = true"
            @change-layout="setLayoutMode"
            @change-locale="handleLocaleChange"
          />

          <el-tooltip
            :content="route.path.startsWith('/apps/real_estate') && !authStore.isSuperAdmin ? '顾问 AI 实战副驾驶（客户话术 / 对练）' : 'AI 智能助手'"
            placement="bottom"
          >
            <button
              class="console-shell__ai-btn sb-ai-beam"
              type="button"
              aria-label="打开 AI 助手"
              @click="openAiAssistant"
            >
              <el-icon class="ai-sparkle-icon"><Cpu /></el-icon>
              <span class="ai-btn-label">{{ route.path.startsWith('/apps/real_estate') && !authStore.isSuperAdmin ? "AI 副驾驶" : "AI 助手" }}</span>
            </button>
          </el-tooltip>

          <NotificationCenter />

          <span
            class="console-shell__scope-badge"
            :class="authStore.isSuperAdmin ? 'is-platform' : 'is-tenant'"
            :title="workspaceScopeLabel"
          >
            {{ workspaceScopeLabel }}
          </span>

          <TenantSwitcher v-if="showTenantSwitcher" />

          <el-dropdown trigger="click">
            <button class="console-shell__user-trigger" aria-label="用户菜单">
              <span class="console-shell__user-avatar">
                <img
                  v-if="userAvatarUrl && !avatarLoadError"
                  :src="userAvatarUrl"
                  alt="avatar"
                  class="console-shell__user-avatar-img"
                  @error="avatarLoadError = true"
                />
                <template v-else>{{ userInitial }}</template>
              </span>
              <div class="console-shell__user-details">
                <span class="console-shell__user-name">
                  {{ authStore.currentUser?.nickname || authStore.currentUser?.username || "用户" }}
                </span>
                <span class="console-shell__user-tag">
                  {{
                    authStore.isSuperAdmin
                      ? '超级管理员'
                      : authStore.currentUser?.userType === 'TENANT_ADMIN'
                      ? '企业管理员'
                      : authStore.currentUser?.userType === 'TENANT_USER'
                      ? '企业普通员工'
                      : '普通用户'
                  }}
                </span>
              </div>
            </button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item disabled>
                  <ProStatusDot status="success" text="当前会话正常 (ONLINE)" />
                </el-dropdown-item>
                <el-dropdown-item @click="router.push('/profile')">
                  <el-icon><User /></el-icon>
                  <span>个人中心</span>
                </el-dropdown-item>
                <el-dropdown-item v-if="canViewServerMonitor" @click="openServerMonitor">
                  <el-icon><Monitor /></el-icon>
                  <span>服务监控</span>
                </el-dropdown-item>
                <el-dropdown-item divided @click="handleLogout">
                  <el-icon><SwitchButton /></el-icon>
                  <span>退出登录</span>
                </el-dropdown-item>
              </el-dropdown-menu>
            </template>

          </el-dropdown>
        </div>
      </header>

      <!-- 多标签页 TagsView 导航条：合并到统一 Top Dock 底座中（常驻避免切换首页高度抖动） -->
      <TagsView />
      </div>

      <el-watermark class="console-shell__watermark-wrap" :content="watermarkContent" :font="{ color: 'rgba(0, 0, 0, 0.015)', fontSize: 13 }">
        <div id="sb-workspace-stage" class="console-shell__stage">
          <main class="console-shell__workspace">
            <router-view v-slot="{ Component }">
              <KeepAlive :max="8">
                <component :is="Component" :key="`${routeViewKey}::${viewRefreshSeed}`" />
              </KeepAlive>
            </router-view>
          </main>
        </div>
      </el-watermark>
    </div>


    <!-- 功能索引抽屉 -->
    <el-drawer v-model="directoryVisible" title="功能索引" size="480px">
      <NavigationAtlas :apps="apps" :active-code="currentApp?.code" compact @select="handleAtlasSelect" />
    </el-drawer>

    <!-- 偏好与系统布局配置抽屉 -->
    <ConsolePreferencesDrawer
      v-model:visible="settingsDrawerVisible"
      :layout-mode="layoutMode"
      :show-breadcrumbs="showBreadcrumbs"
      :sidebar-accordion="sidebarAccordion"
      :enable-watermark="enableWatermark"
      :is-platform-scope="isPlatformScope"
      @set-layout-mode="setLayoutMode"
      @toggle-breadcrumbs="toggleBreadcrumbs"
      @toggle-sidebar-accordion="toggleSidebarAccordion"
      @toggle-watermark="toggleWatermark"
      @reset="resetLayoutSettings"
    />

    <!-- AI 大模型智能助手抽屉 -->
    <AiAssistantDrawer ref="aiAssistantRef" />
    <ReAdvisorAiToolkitDrawer v-model="reAdvisorAiVisible" initial-tab="agent" />

    <!-- 全局 ⌘K 盲打搜索与指令中心 -->
    <CommandPaletteDialog v-model:visible="commandPaletteVisible" />

    <!-- 移动端侧滑导航抽屉 -->
    <ConsoleMobileDrawer
      v-model:visible="mobileDrawerVisible"
      :apps="apps"
      :active-code="currentApp?.code"
      :user-initial="userInitial"
      :user-name="authStore.currentUser?.nickname || authStore.currentUser?.username || '用户'"
      :tenant-name="tenantStore.currentTenant?.name || '当前空间'"
      @select="handleAtlasSelect"
      @open-profile="router.push('/profile')"
      @open-settings="settingsDrawerVisible = true"
      @logout="handleLogout"
    />
  </div>
</template>


<style scoped lang="scss" src="./console-layout.scss"></style>
<style lang="scss" src="./console-layout-global.scss"></style>
