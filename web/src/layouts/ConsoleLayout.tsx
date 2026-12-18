import { Fragment, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import {
  ArrowLeftRight,
  Building2,
  ChevronDown,
  ChevronRight,
  Command as CommandIcon,
  Grid2x2,
  LogOut,
  Monitor,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  SlidersHorizontal,
  Sparkles,
  Sun,
  User as UserIcon,
  X
} from "lucide-react";
import { pluginRegistry } from "@saas-basics/plugin-sdk";
import { resolveRouteTagTitle, translate } from "@saas-basics/shared-domain";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  ErrorBoundary,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Skeleton,
  Switch,
  cn
} from "@saas-basics/ui";
import { TianshuLogo } from "@/components/brand/TianshuLogo";
import { APP_CLUSTER_ICONS, resolveAppMeta, resolveClusterLabel } from "@/config/appTaxonomy";
import { useAuthStore } from "@/stores/auth";
import { useMenuStore, type MenuNavItem } from "@/stores/menu";
import { useTabsStore } from "@/stores/tabs";
import { useTenantStore } from "@/stores/tenant";
import { useThemeStore, type ThemeMode, type ThemePreset } from "@/stores/theme";
import {
  buildNavLink,
  descendantPages,
  firstMenuPage,
  isMenuExactActive,
  isMenuSectionActive,
  matchMenuTrail
} from "@/utils/menuNavigation";
import { CommandPalette } from "./CommandPalette";
import { MenuIcon } from "./menuIcons";
import { NavigationAtlasDialog } from "./NavigationAtlasDialog";
import { NotificationPopover } from "./NotificationPopover";
import "./ConsoleLayout.css";

export type LayoutMode = "side" | "mix" | "top";

interface NavClusterGroup {
  key: string;
  label: string;
  icon: string;
  standalone?: boolean;
  items: MenuNavItem[];
}

const PRESET_SWATCHES: Array<{ value: ThemePreset; label: string; color: string }> = [
  { value: "standard", label: "商务蓝", color: "#1677ff" },
  { value: "graphite", label: "石墨", color: "#1f2937" },
  { value: "sage", label: "青黛", color: "#0f766e" },
  { value: "warm", label: "暖纸", color: "#7c5338" },
  { value: "navy", label: "藏蓝", color: "#1e3a8a" }
];

const LAYOUT_OPTIONS: Array<{ value: LayoutMode; label: string; desc: string }> = [
  { value: "side", label: "左侧折叠树", desc: "主域大类在左侧分级折叠" },
  { value: "mix", label: "主域置顶", desc: "主域放顶栏，左侧聚焦当前域" },
  { value: "top", label: "全顶部菜单", desc: "隐藏侧栏，最大化工作画布" }
];

const LAYOUT_STORAGE_KEY = "sb_layout_mode";
const RAIL_THEME_KEY = "sb_rail_theme_v4";
const EXPANDED_CLUSTERS_KEY = "sb_expanded_clusters_v2";
const ACCORDION_KEY = "sb_sidebar_accordion";
const BREADCRUMBS_KEY = "sb_show_breadcrumbs";

function readInitialLayoutMode(): LayoutMode {
  try {
    const saved = localStorage.getItem(LAYOUT_STORAGE_KEY);
    if (saved === "mix" || saved === "side" || saved === "top") return saved;
  } catch {
    // ignore
  }
  return "side";
}

function readInitialRailTheme(): "light" | "dark" {
  try {
    return localStorage.getItem(RAIL_THEME_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

function readInitialExpandedClusters(): string[] {
  try {
    const raw = localStorage.getItem(EXPANDED_CLUSTERS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map(String);
    }
  } catch {
    // ignore
  }
  return [];
}

export function ConsoleLayout() {
  const location = useLocation();
  const navigate = useNavigate();

  const { currentUser, logout, isSuperAdmin, hasPermission, hasFeature } = useAuthStore();
  const { navigation, loading: menusLoading, error: menusError, bootstrap: bootstrapMenus } = useMenuStore();
  const { currentTenant, tenantOptions, switchTenant } = useTenantStore();
  const { tabs, addTab, closeTab, closeOthers } = useTabsStore();
  const {
    mode,
    preset,
    density,
    locale,
    isDark,
    sidebarCollapsed,
    setMode,
    setPreset,
    setDensity,
    setLocale,
    toggleSidebar
  } = useThemeStore();

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [atlasOpen, setAtlasOpen] = useState(false);
  const [sidebarSearch, setSidebarSearch] = useState("");
  const [layoutMode, setLayoutModeState] = useState<LayoutMode>(readInitialLayoutMode);
  const [railTheme, setRailTheme] = useState<"light" | "dark">(readInitialRailTheme);
  const [sidebarAccordion, setSidebarAccordion] = useState<boolean>(() => {
    try {
      return localStorage.getItem(ACCORDION_KEY) === "true";
    } catch {
      return false;
    }
  });
  const [showBreadcrumbs, setShowBreadcrumbs] = useState<boolean>(() => {
    try {
      return localStorage.getItem(BREADCRUMBS_KEY) !== "false";
    } catch {
      return true;
    }
  });

  const [activeCluster, setActiveCluster] = useState<string>("overview");
  const [expandedClusters, setExpandedClusters] = useState<string[]>(readInitialExpandedClusters);
  const [expandedAppIds, setExpandedAppIds] = useState<number[]>([]);
  const [menuBadgeMap, setMenuBadgeMap] = useState<Record<string, number>>({});
  const [activeBar, setActiveBar] = useState<{ y: number; h: number; visible: boolean }>({
    y: 0,
    h: 18,
    visible: false
  });
  const navRef = useRef<HTMLElement | null>(null);

  const isPlatformScope = !currentTenant?.code || currentTenant.code.toLowerCase() === "platform";

  useEffect(() => {
    const onBadges = (ev: Event) => {
      const detail = (ev as CustomEvent<Record<string, number>>).detail;
      if (detail && typeof detail === "object") {
        setMenuBadgeMap(detail);
      }
    };
    window.addEventListener("re-badges-updated", onBadges);
    window.addEventListener("plugin-badges-updated", onBadges);
    return () => {
      window.removeEventListener("re-badges-updated", onBadges);
      window.removeEventListener("plugin-badges-updated", onBadges);
    };
  }, []);

  const nodeBadgeCount = useCallback(
    (node: MenuNavItem): number => {
      let total = node.path ? Number(menuBadgeMap[node.path] || 0) : 0;
      for (const c of node.children) total += nodeBadgeCount(c);
      return total;
    },
    [menuBadgeMap]
  );

  const groupBadgeCount = useCallback(
    (group: NavClusterGroup): number => group.items.reduce((sum, item) => sum + nodeBadgeCount(item), 0),
    [nodeBadgeCount]
  );

  const workspaceScopeLabel = useMemo(() => {
    if (isSuperAdmin()) return "平台运营总控";
    if (hasPermission("biz_real_estate:governance")) return "房产总管理空间";
    if (hasPermission("biz_real_estate:manage") || hasPermission("biz_real_estate:assign")) return "门店管理工作台";
    if (location.pathname.startsWith("/apps/real_estate") || hasPermission("biz_real_estate:query")) return "置业顾问工作台";
    return "企业工作空间";
  }, [hasPermission, isSuperAdmin, location.pathname]);

  const t = (key: string) => translate(locale, key);

  // Build 7-domain cluster groups matching archived Vue ConsoleLayout + app-taxonomy 1:1
  const appGroups = useMemo<NavClusterGroup[]>(() => {
    const groups = new Map<string, NavClusterGroup>();
    for (const app of navigation) {
      const meta = resolveAppMeta(app.code, app.title, app.metaJson);
      if (meta.standalone && app.children.length > 0) {
        const groupKey = app.code || meta.cluster;
        groups.set(groupKey, {
          key: groupKey,
          label: app.title,
          icon: app.icon || APP_CLUSTER_ICONS[meta.cluster] || "OfficeBuilding",
          standalone: true,
          items: app.children
        });
        continue;
      }
      const existing = groups.get(meta.cluster) ?? {
        key: meta.cluster,
        label: resolveClusterLabel(meta.cluster, isPlatformScope),
        icon: APP_CLUSTER_ICONS[meta.cluster] || "Grid",
        items: []
      };
      existing.items.push(app);
      groups.set(meta.cluster, existing);
    }
    return Array.from(groups.values());
  }, [navigation, isPlatformScope]);

  const pinnedTopApps = useMemo(
    () => navigation.filter((app) => app.navPosition === "TOP" || app.navPosition === "BOTH"),
    [navigation]
  );

  const clusterTabs = useMemo(
    () =>
      appGroups
        .filter((group) => group.items.some((app) => !pinnedTopApps.some((p) => p.id === app.id)))
        .map((group) => ({
          ...group,
          items: group.items.filter((app) => app.navPosition !== "SIDE")
        }))
        .filter((group) => group.items.length > 0),
    [appGroups, pinnedTopApps]
  );

  const displayedGroups = useMemo(() => {
    let base = appGroups;
    if (layoutMode === "mix") {
      const target = appGroups.find((g) => g.key === activeCluster);
      const hasSide = target && target.items.some((app) => app.navPosition !== "TOP");
      if (target && hasSide) {
        base = [target];
      } else {
        const firstWithSide = appGroups.find((g) => g.items.some((app) => app.navPosition !== "TOP"));
        base = firstWithSide ? [firstWithSide] : appGroups;
      }
    }
    return base
      .map((group) => ({
        ...group,
        items: group.items.filter((app) => app.navPosition !== "TOP")
      }))
      .filter((group) => group.items.length > 0);
  }, [appGroups, layoutMode, activeCluster]);

  const topMenuApps = useMemo(() => navigation.filter((app) => app.navPosition !== "SIDE"), [navigation]);

  const activeTrail = useMemo(
    () => matchMenuTrail(navigation, location.pathname, location.search),
    [navigation, location.pathname, location.search]
  );

  const currentApp = useMemo<MenuNavItem | null>(() => {
    for (const item of navigation) {
      if (isMenuSectionActive(item, location.pathname, location.search)) return item;
    }
    return navigation[0] ?? null;
  }, [navigation, location.pathname, location.search]);

  // Quick search matches across all apps & descendant pages
  const quickFoundMenus = useMemo(() => {
    const kw = sidebarSearch.trim().toLowerCase();
    if (!kw) return [];
    const results: Array<{ item: MenuNavItem; parentTitle?: string }> = [];
    for (const app of navigation) {
      if (app.path && app.menuType !== "DIR" && app.menuType !== "DIRECTORY" && app.title.toLowerCase().includes(kw)) {
        results.push({ item: app });
      }
      for (const page of descendantPages(app)) {
        if (page.title.toLowerCase().includes(kw) || app.title.toLowerCase().includes(kw)) {
          results.push({ item: page, parentTitle: app.title });
        }
      }
    }
    return results.slice(0, 14);
  }, [navigation, sidebarSearch]);

  const go = useCallback(
    (item: MenuNavItem) => {
      const target =
        item.path && item.menuType !== "DIR" && item.menuType !== "DIRECTORY" ? item : firstMenuPage(item);
      if (target?.path) {
        navigate(buildNavLink(target));
      }
    },
    [navigate]
  );

  const persistExpandedClusters = useCallback((next: string[]) => {
    try {
      localStorage.setItem(EXPANDED_CLUSTERS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }, []);

  const toggleClusterExpanded = (key: string) => {
    setExpandedClusters((prev) => {
      const next = prev.includes(key) ? prev.filter((k) => k !== key) : sidebarAccordion ? [key] : [...prev, key];
      persistExpandedClusters(next);
      return next;
    });
  };

  const toggleAppExpanded = (appId: number) => {
    setExpandedAppIds((prev) =>
      prev.includes(appId) ? prev.filter((id) => id !== appId) : sidebarAccordion ? [appId] : [...prev, appId]
    );
  };

  const setLayoutMode = (next: LayoutMode, silent = false) => {
    setLayoutModeState(next);
    try {
      localStorage.setItem(LAYOUT_STORAGE_KEY, next);
    } catch {
      // ignore
    }
    if (!silent) {
      const opt = LAYOUT_OPTIONS.find((o) => o.value === next);
      toast.success(`已切换至「${opt?.label || next}」模式`);
    }
  };

  const toggleRailTheme = () => {
    setRailTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      try {
        localStorage.setItem(RAIL_THEME_KEY, next);
      } catch {
        // ignore
      }
      toast.success(`已切换侧栏风格为「${next === "dark" ? "深钛金灰" : "极简雅白"}」`);
      return next;
    });
  };

  const switchCluster = (key: string) => {
    setActiveCluster(key);
    setExpandedClusters((prev) => {
      if (prev.includes(key)) return prev;
      const next = sidebarAccordion ? [key] : [...prev, key];
      persistExpandedClusters(next);
      return next;
    });
    const group = appGroups.find((g) => g.key === key);
    if (group && group.items.length > 0) {
      const alreadyInside = group.items.some((item) =>
        isMenuSectionActive(item, location.pathname, location.search)
      );
      if (!alreadyInside) {
        go(group.items[0]);
      }
    }
  };

  // Sync open tabs, active cluster, and expand active branch on route change
  useEffect(() => {
    const queryObj: Record<string, string> = {};
    new URLSearchParams(location.search).forEach((v, k) => {
      queryObj[k] = v;
    });
    const title = resolveRouteTagTitle({
      path: location.pathname,
      query: queryObj,
      navigation
    });
    addTab({
      path: location.pathname,
      fullPath: `${location.pathname}${location.search}`,
      title
    });

    if (currentApp) {
      const meta = resolveAppMeta(currentApp.code, currentApp.title, currentApp.metaJson);
      const groupKey = meta.standalone && currentApp.children.length > 0 ? currentApp.code || meta.cluster : meta.cluster;
      if (groupKey) {
        setActiveCluster(groupKey);
        setExpandedClusters((prev) => {
          if (prev.includes(groupKey)) return prev;
          const next = sidebarAccordion ? [groupKey] : [...prev, groupKey];
          persistExpandedClusters(next);
          return next;
        });
      }
    }

    const activeParentIds: number[] = [];
    const collect = (nodes: MenuNavItem[]) => {
      for (const n of nodes) {
        if (n.children.length > 0 && isMenuSectionActive(n, location.pathname, location.search)) {
          activeParentIds.push(n.id);
          collect(n.children);
        }
      }
    };
    collect(navigation);
    if (activeParentIds.length > 0) {
      setExpandedAppIds((prev) => Array.from(new Set([...prev, ...activeParentIds])));
    }
  }, [location.pathname, location.search, navigation, currentApp, addTab, sidebarAccordion, persistExpandedClusters]);

  // Sync spring active indicator inside left rail
  useEffect(() => {
    const update = () => {
      const nav = navRef.current;
      if (!nav || sidebarCollapsed || layoutMode === "top") {
        setActiveBar((b) => (b.visible ? { ...b, visible: false } : b));
        return;
      }
      const activeEl = nav.querySelector<HTMLElement>("[data-nav-leaf-active='true']");
      if (!activeEl) {
        setActiveBar((b) => (b.visible ? { ...b, visible: false } : b));
        return;
      }
      const navRect = nav.getBoundingClientRect();
      const actRect = activeEl.getBoundingClientRect();
      setActiveBar({
        y: actRect.top - navRect.top + nav.scrollTop + 6,
        h: Math.max(14, actRect.height - 12),
        visible: true
      });
    };
    const t1 = window.setTimeout(update, 30);
    const t2 = window.setTimeout(update, 220);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [location.pathname, location.search, layoutMode, sidebarCollapsed, expandedClusters, expandedAppIds, navigation]);

  const headerRightPluginSlots = pluginRegistry.getSlots("shell.header.right");
  const currentTabTitle = tabs.find((tab) => tab.path === location.pathname)?.title ?? "工作台";
  const isDarkRail = railTheme === "dark";

  const renderAppItem = (app: MenuNavItem, nested = false) => {
    const pages = descendantPages(app);
    const hasChildren = app.children.length > 0;
    const exactActive = isMenuExactActive(app, location.pathname, location.search);
    const sectionActive = isMenuSectionActive(app, location.pathname, location.search);
    const expanded = expandedAppIds.includes(app.id);
    const badge = nodeBadgeCount(app);

    if (sidebarCollapsed) {
      if (hasChildren) {
        return (
          <Popover key={app.id}>
            <PopoverTrigger asChild>
              <button
                type="button"
                title={app.title}
                className={cn(
                  "console-rail__item relative flex h-9 w-full items-center justify-center rounded-lg transition-colors cursor-pointer",
                  sectionActive ? "console-rail__item--active bg-brand-soft text-brand-text" : "text-fg-secondary hover:bg-surface-hover hover:text-fg"
                )}
              >
                <MenuIcon name={app.icon} className="h-4 w-4 shrink-0" />
                {badge > 0 && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-rose-500" />}
              </button>
            </PopoverTrigger>
            <PopoverContent side="right" align="start" sideOffset={10} className="w-52 p-2">
              <div className="mb-1.5 flex items-center gap-2 border-b border-line-subtle px-2 pb-1.5 text-xs font-semibold text-fg">
                <MenuIcon name={app.icon} className="h-3.5 w-3.5 text-brand" />
                <span className="truncate">{app.title}</span>
              </div>
              <div className="flex flex-col gap-0.5">
                {pages.map((page) => {
                  const pActive = isMenuExactActive(page, location.pathname, location.search);
                  const pBadge = nodeBadgeCount(page);
                  return (
                    <button
                      key={page.id}
                      type="button"
                      onClick={() => go(page)}
                      className={cn(
                        "flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors cursor-pointer",
                        pActive ? "bg-brand-soft font-medium text-brand-text" : "text-fg-secondary hover:bg-surface-hover hover:text-fg"
                      )}
                    >
                      <span className="truncate">{page.title}</span>
                      {pBadge > 0 && <span className="console-badge-pill">{pBadge > 99 ? "99+" : pBadge}</span>}
                    </button>
                  );
                })}
              </div>
            </PopoverContent>
          </Popover>
        );
      }
      return (
        <button
          key={app.id}
          type="button"
          title={app.title}
          onClick={() => go(app)}
          className={cn(
            "console-rail__item relative flex h-9 w-full items-center justify-center rounded-lg transition-colors cursor-pointer",
            exactActive ? "console-rail__item--active bg-brand-soft text-brand-text" : "text-fg-secondary hover:bg-surface-hover hover:text-fg"
          )}
        >
          <MenuIcon name={app.icon} className="h-4 w-4 shrink-0" />
          {badge > 0 && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-rose-500" />}
        </button>
      );
    }

    if (hasChildren) {
      return (
        <div key={app.id} className="flex flex-col gap-0.5">
          <button
            type="button"
            onClick={() => toggleAppExpanded(app.id)}
            className={cn(
              "console-rail__item flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-[13px] font-medium transition-colors cursor-pointer",
              nested && "text-[12.5px]",
              sectionActive
                ? isDarkRail
                  ? "console-rail__cluster-active"
                  : "bg-surface-hover/80 text-fg"
                : "text-fg-secondary hover:bg-surface-hover hover:text-fg"
            )}
          >
            <span className="flex min-w-0 items-center gap-2">
              <MenuIcon name={app.icon} className={cn("h-3.5 w-3.5 shrink-0", sectionActive ? "text-brand" : "console-rail__muted text-fg-muted")} />
              <span className="truncate">{app.title}</span>
            </span>
            <span className="flex shrink-0 items-center gap-1.5">
              {badge > 0 && <span className="console-badge-pill">{badge > 99 ? "99+" : badge}</span>}
              {expanded ? (
                <ChevronDown className="h-3.5 w-3.5 console-rail__muted text-fg-muted" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 console-rail__muted text-fg-muted" />
              )}
            </span>
          </button>
          {expanded && (
            <div className="console-rail__tree-line ml-3.5 flex flex-col gap-0.5 border-l border-line-subtle pl-2">
              {pages.map((page) => {
                const pActive = isMenuExactActive(page, location.pathname, location.search);
                const pBadge = nodeBadgeCount(page);
                return (
                  <button
                    key={page.id}
                    type="button"
                    data-nav-leaf-active={pActive ? "true" : undefined}
                    onClick={() => go(page)}
                    className={cn(
                      "console-rail__item flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] transition-colors cursor-pointer",
                      pActive
                        ? "console-rail__item--active bg-brand-soft font-medium text-brand-text"
                        : "text-fg-secondary hover:bg-surface-hover hover:text-fg"
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <MenuIcon name={page.icon} className={cn("h-3.5 w-3.5 shrink-0", pActive ? "text-brand" : "console-rail__muted text-fg-muted")} />
                      <span className="truncate">{page.title}</span>
                    </span>
                    {pBadge > 0 && <span className="console-badge-pill">{pBadge > 99 ? "99+" : pBadge}</span>}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      );
    }

    return (
      <button
        key={app.id}
        type="button"
        data-nav-leaf-active={exactActive ? "true" : undefined}
        onClick={() => go(app)}
        className={cn(
          "console-rail__item flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left transition-colors cursor-pointer",
          nested ? "text-[12.5px]" : "text-[13px]",
          exactActive
            ? "console-rail__item--active bg-brand-soft font-medium text-brand-text"
            : "text-fg-secondary hover:bg-surface-hover hover:text-fg"
        )}
      >
        <span className="flex min-w-0 items-center gap-2">
          <MenuIcon name={app.icon} className={cn("h-4 w-4 shrink-0", exactActive ? "text-brand" : "console-rail__muted text-fg-muted")} />
          <span className="truncate">{app.title}</span>
        </span>
        {badge > 0 && <span className="console-badge-pill">{badge > 99 ? "99+" : badge}</span>}
      </button>
    );
  };

  const renderSideCluster = (group: NavClusterGroup) => {
    const isSingleLeaf = group.items.length === 1 && group.items[0].children.length === 0;
    const clusterActive = group.items.some((item) => isMenuSectionActive(item, location.pathname, location.search));
    const clusterExpanded = expandedClusters.includes(group.key);
    const badge = groupBadgeCount(group);

    if (isSingleLeaf) {
      const only = group.items[0];
      const active = isMenuExactActive(only, location.pathname, location.search);
      return (
        <button
          key={group.key}
          type="button"
          data-nav-leaf-active={active ? "true" : undefined}
          title={sidebarCollapsed ? group.label : undefined}
          onClick={() => go(only)}
          className={cn(
            "console-rail__item flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors cursor-pointer",
            sidebarCollapsed && "justify-center px-0",
            active
              ? "console-rail__item--active bg-brand-soft text-brand-text"
              : "text-fg-secondary hover:bg-surface-hover hover:text-fg"
          )}
        >
          <MenuIcon name={only.icon || group.icon} className={cn("h-4 w-4 shrink-0", active ? "text-brand" : "console-rail__muted text-fg-muted")} />
          {!sidebarCollapsed && <span className="min-w-0 flex-1 truncate text-left">{only.title}</span>}
          {!sidebarCollapsed && badge > 0 && <span className="console-badge-pill">{badge > 99 ? "99+" : badge}</span>}
        </button>
      );
    }

    if (sidebarCollapsed) {
      return (
        <Popover key={group.key}>
          <PopoverTrigger asChild>
            <button
              type="button"
              title={group.label}
              className={cn(
                "console-rail__item relative flex h-9 w-full items-center justify-center rounded-lg transition-colors cursor-pointer",
                clusterActive ? "console-rail__item--active bg-brand-soft text-brand-text" : "text-fg-secondary hover:bg-surface-hover hover:text-fg"
              )}
            >
              <MenuIcon name={group.icon} className="h-4 w-4 shrink-0" />
              {badge > 0 && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-rose-500" />}
            </button>
          </PopoverTrigger>
          <PopoverContent side="right" align="start" sideOffset={10} className="w-60 max-h-[70vh] overflow-y-auto p-2.5">
            <div className="mb-2 flex items-center justify-between border-b border-line-subtle pb-1.5">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-fg">
                <MenuIcon name={group.icon} className="h-3.5 w-3.5 text-brand" />
                {group.label}
              </span>
              {badge > 0 && <span className="console-badge-pill">{badge > 99 ? "99+" : badge}</span>}
            </div>
            <div className="flex flex-col gap-1.5">
              {group.items.map((app) => {
                const pages = descendantPages(app);
                if (pages.length === 0) {
                  const active = isMenuExactActive(app, location.pathname, location.search);
                  return (
                    <button
                      key={app.id}
                      type="button"
                      onClick={() => go(app)}
                      className={cn(
                        "flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs cursor-pointer",
                        active ? "bg-brand-soft font-medium text-brand-text" : "text-fg-secondary hover:bg-surface-hover hover:text-fg"
                      )}
                    >
                      <span className="truncate">{app.title}</span>
                      {nodeBadgeCount(app) > 0 && <span className="console-badge-pill">{nodeBadgeCount(app)}</span>}
                    </button>
                  );
                }
                return (
                  <div key={app.id} className="flex flex-col gap-0.5">
                    <div className="px-2 pt-1 text-[11px] font-semibold text-fg-muted">{app.title}</div>
                    {pages.map((p) => {
                      const pActive = isMenuExactActive(p, location.pathname, location.search);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => go(p)}
                          className={cn(
                            "flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs cursor-pointer",
                            pActive ? "bg-brand-soft font-medium text-brand-text" : "text-fg-secondary hover:bg-surface-hover hover:text-fg"
                          )}
                        >
                          <span className="truncate">{p.title}</span>
                          {nodeBadgeCount(p) > 0 && <span className="console-badge-pill">{nodeBadgeCount(p)}</span>}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </PopoverContent>
        </Popover>
      );
    }

    return (
      <section key={group.key} className="flex flex-col gap-0.5">
        <button
          type="button"
          aria-expanded={clusterExpanded}
          onClick={() => toggleClusterExpanded(group.key)}
          className={cn(
            "console-rail__item flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-[13px] font-semibold transition-colors cursor-pointer",
            clusterActive
              ? isDarkRail
                ? "console-rail__cluster-active"
                : "bg-surface-hover/75 text-fg"
              : "text-fg hover:bg-surface-hover"
          )}
        >
          <span className="flex min-w-0 items-center gap-2.5">
            <MenuIcon name={group.icon} className={cn("h-4 w-4 shrink-0", clusterActive ? "text-brand" : "console-rail__muted text-fg-muted")} />
            <span className="truncate">{group.label}</span>
          </span>
          <span className="flex shrink-0 items-center gap-1.5">
            {badge > 0 && <span className="console-badge-pill">{badge > 99 ? "99+" : badge}</span>}
            {clusterExpanded ? (
              <ChevronDown className="h-3.5 w-3.5 console-rail__muted text-fg-muted" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 console-rail__muted text-fg-muted" />
            )}
          </span>
        </button>

        {clusterExpanded && (
          <div className="console-rail__tree-line ml-3.5 flex flex-col gap-0.5 border-l border-line-subtle pl-2 py-0.5">
            {group.items.map((item) => renderAppItem(item, true))}
          </div>
        )}
      </section>
    );
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-canvas text-fg">
      {/* Left Enterprise Sidebar (hidden in full top mode) */}
      {layoutMode !== "top" && (
        <aside
          className={cn(
            "console-rail flex h-full shrink-0 flex-col border-r border-line bg-surface",
            isDarkRail && "console-rail--dark",
            sidebarCollapsed ? "w-[60px]" : "w-[232px]"
          )}
        >
          {/* Brand Header */}
          <div className="console-rail__border-b flex h-13 shrink-0 items-center justify-between gap-2 border-b border-line-subtle px-3">
            <button
              type="button"
              onClick={() => (sidebarCollapsed ? toggleSidebar() : navigate("/dashboard"))}
              title={sidebarCollapsed ? "点击展开左侧主导航" : "返回控制台首页"}
              className="flex min-w-0 items-center gap-2 text-left cursor-pointer"
            >
              <TianshuLogo size={26} showText={!sidebarCollapsed} theme={isDarkRail || isDark ? "dark" : "light"} animated />
            </button>
          </div>

          {/* Sidebar Quick Search with Jump Results */}
          {!sidebarCollapsed && (
            <div className="relative px-2.5 pt-2.5 pb-1.5">
              <div className="console-rail__search flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface-subtle px-2.5 text-xs focus-within:border-brand">
                <Search className="h-3.5 w-3.5 shrink-0 console-rail__muted text-fg-muted" />
                <input
                  value={sidebarSearch}
                  onChange={(e) => setSidebarSearch(e.target.value)}
                  placeholder="搜功能（如：客户、审批、导出）"
                  className="w-full min-w-0 bg-transparent text-xs text-fg placeholder:text-fg-muted focus:outline-none"
                />
                {sidebarSearch && (
                  <button type="button" onClick={() => setSidebarSearch("")} className="text-fg-muted hover:text-fg cursor-pointer">
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>

              {sidebarSearch.trim() && (
                <div className="absolute left-2.5 right-2.5 top-[44px] z-40 max-h-72 overflow-y-auto rounded-xl border border-line bg-surface-elevated p-1.5 shadow-xl">
                  {quickFoundMenus.length === 0 ? (
                    <div className="px-2.5 py-4 text-center text-xs text-fg-muted">
                      未找到匹配功能，可尝试输入“客户 / 审批 / 员工 / AI”
                    </div>
                  ) : (
                    quickFoundMenus.map(({ item, parentTitle }) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setSidebarSearch("");
                          go(item);
                        }}
                        className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-fg hover:bg-surface-hover cursor-pointer"
                      >
                        <span className="truncate font-medium">{item.title}</span>
                        {parentTitle && <span className="shrink-0 text-[10.5px] text-fg-muted">{parentTitle}</span>}
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          )}

          {/* Navigation Tree (Mode A: Mix Active Cluster vs Mode B: Side Grouped Tree) */}
          <nav ref={navRef} className="console-rail__nav flex-1 overflow-y-auto px-2 py-2 flex flex-col gap-1" aria-label="主导航">
            <span
              className={cn("console-rail__active-bar", activeBar.visible && "is-visible")}
              style={{ transform: `translate3d(0, ${activeBar.y}px, 0)`, height: `${activeBar.h}px` }}
              aria-hidden="true"
            />

            {layoutMode === "mix" ? (
              <>
                {!sidebarCollapsed && (
                  <div className="px-2.5 pt-0.5 pb-1 text-[11px] font-semibold tracking-wide console-rail__muted text-fg-muted">
                    {displayedGroups[0]?.label || resolveClusterLabel(activeCluster, isPlatformScope)}
                  </div>
                )}
                {displayedGroups.map((group) => (
                  <div key={group.key} className="flex flex-col gap-0.5">
                    {group.items.map((item) => renderAppItem(item, false))}
                  </div>
                ))}
              </>
            ) : (
              displayedGroups.map((group) => renderSideCluster(group))
            )}

            {(menusLoading || menusError) && (
              <div className="mt-2 flex items-center justify-between rounded-lg bg-surface-subtle px-2.5 py-1.5 text-[11px] text-fg-muted">
                <span>{menusLoading ? "导航加载中..." : "导航加载失败"}</span>
                <button
                  type="button"
                  onClick={() => void bootstrapMenus(true)}
                  className="font-medium text-brand hover:underline cursor-pointer"
                >
                  重试
                </button>
              </div>
            )}
          </nav>

          {/* Sidebar Footer Toolbar: 功能索引 + 主域位置切换 + 侧栏风格切换 + 收起 */}
          <footer className="console-rail__border-t flex h-11 shrink-0 items-center justify-between gap-1 border-t border-line-subtle px-2">
            {sidebarCollapsed ? (
              <button
                type="button"
                onClick={toggleSidebar}
                title="展开侧栏主导航"
                className="console-rail__footer-btn flex h-8 w-full items-center justify-center rounded-lg text-fg-muted hover:bg-surface-hover hover:text-fg cursor-pointer"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setAtlasOpen(true)}
                  title="功能索引（按主域查看全部功能地图）"
                  className="console-rail__footer-btn flex h-7 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-fg-secondary hover:bg-surface-hover hover:text-fg cursor-pointer"
                >
                  <Grid2x2 className="h-3.5 w-3.5" />
                  <span>功能索引</span>
                </button>

                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => setLayoutMode(layoutMode === "side" ? "mix" : "side")}
                    title={layoutMode === "side" ? "切换为「顶层主域置顶模式」" : "切换为「左侧多级折叠树模式」"}
                    className="console-rail__footer-btn flex h-7 w-7 items-center justify-center rounded-md text-fg-muted hover:bg-surface-hover hover:text-fg cursor-pointer"
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={toggleRailTheme}
                    title={isDarkRail ? "切换为「极简雅白」侧栏" : "切换为「深钛金灰」侧栏"}
                    className="console-rail__footer-btn flex h-7 w-7 items-center justify-center rounded-md text-fg-muted hover:bg-surface-hover hover:text-fg cursor-pointer"
                  >
                    {isDarkRail ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={toggleSidebar}
                    title="收起侧栏"
                    className="console-rail__footer-btn flex h-7 w-7 items-center justify-center rounded-md text-fg-muted hover:bg-surface-hover hover:text-fg cursor-pointer"
                  >
                    <PanelLeftClose className="h-3.5 w-3.5" />
                  </button>
                </div>
              </>
            )}
          </footer>
        </aside>
      )}

      {/* Main Content Column */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top Bar */}
        <header className="flex h-13 shrink-0 items-center justify-between gap-3 border-b border-line bg-surface px-4">
          <div className="flex min-w-0 flex-1 items-center gap-2.5 text-[13px]">
            {layoutMode !== "top" ? (
              <button
                type="button"
                onClick={toggleSidebar}
                title={sidebarCollapsed ? "展开左侧菜单" : "收起左侧菜单"}
                className="flex h-7 shrink-0 items-center gap-1 rounded-md border border-line-subtle bg-surface-subtle px-2 text-xs font-medium text-fg-secondary transition-colors hover:border-line-strong hover:text-fg cursor-pointer"
              >
                {sidebarCollapsed ? <PanelLeftOpen className="h-3.5 w-3.5" /> : <PanelLeftClose className="h-3.5 w-3.5" />}
                <span className="hidden sm:inline">{sidebarCollapsed ? "展开" : "收起"}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigate("/dashboard")}
                className="flex shrink-0 items-center gap-2 cursor-pointer"
              >
                <TianshuLogo size={24} showText theme={isDark ? "dark" : "light"} />
              </button>
            )}

            {/* Mode A: Mix Top Domain Bar */}
            {layoutMode === "mix" && (
              <div className="console-topbar__domains">
                {clusterTabs.map((cluster) => {
                  const active = activeCluster === cluster.key;
                  const cBadge = groupBadgeCount(cluster);
                  return (
                    <button
                      key={cluster.key}
                      type="button"
                      onClick={() => switchCluster(cluster.key)}
                      className={cn(
                        "flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors cursor-pointer",
                        active
                          ? "bg-brand-soft text-brand-text font-semibold"
                          : "text-fg-secondary hover:bg-surface-hover hover:text-fg"
                      )}
                    >
                      <MenuIcon name={cluster.icon} className="h-3.5 w-3.5 shrink-0" />
                      <span>{cluster.label}</span>
                      {cBadge > 0 && <span className="console-badge-pill">{cBadge > 99 ? "99+" : cBadge}</span>}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Mode B: Side Breadcrumbs */}
            {layoutMode === "side" && showBreadcrumbs && (
              <div className="flex min-w-0 items-center gap-1.5 text-xs">
                {activeTrail.length > 0 ? (
                  activeTrail.map((node, idx) => (
                    <span key={node.id} className="flex min-w-0 items-center gap-1.5">
                      {idx > 0 && <span className="text-fg-muted">/</span>}
                      <span
                        className={cn(
                          "truncate",
                          idx === activeTrail.length - 1 ? "font-semibold text-fg" : "text-fg-muted"
                        )}
                      >
                        {node.title}
                      </span>
                    </span>
                  ))
                ) : (
                  <span className="truncate font-semibold text-fg">{currentTabTitle}</span>
                )}
              </div>
            )}

            {layoutMode === "side" && !showBreadcrumbs && (
              <span className="truncate font-semibold text-fg">{currentTabTitle}</span>
            )}

            {/* Mode C: Full Horizontal Top Menu */}
            {layoutMode === "top" && (
              <div className="console-topbar__domains">
                {topMenuApps.map((app) => {
                  const pages = descendantPages(app);
                  const active = isMenuSectionActive(app, location.pathname, location.search);
                  if (pages.length === 0) {
                    return (
                      <button
                        key={app.id}
                        type="button"
                        onClick={() => go(app)}
                        className={cn(
                          "flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors cursor-pointer",
                          active ? "bg-brand-soft text-brand-text font-semibold" : "text-fg-secondary hover:bg-surface-hover hover:text-fg"
                        )}
                      >
                        <MenuIcon name={app.icon} className="h-3.5 w-3.5" />
                        <span>{app.title}</span>
                      </button>
                    );
                  }
                  return (
                    <DropdownMenu key={app.id}>
                      <DropdownMenuTrigger asChild>
                        <button
                          type="button"
                          className={cn(
                            "flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors cursor-pointer",
                            active ? "bg-brand-soft text-brand-text font-semibold" : "text-fg-secondary hover:bg-surface-hover hover:text-fg"
                          )}
                        >
                          <MenuIcon name={app.icon} className="h-3.5 w-3.5" />
                          <span>{app.title}</span>
                          <ChevronDown className="h-3 w-3 opacity-60" />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="start" className="max-h-80 overflow-y-auto">
                        <DropdownMenuLabel>{app.title}</DropdownMenuLabel>
                        {pages.map((page) => (
                          <DropdownMenuItem
                            key={page.id}
                            onClick={() => go(page)}
                            className={isMenuExactActive(page, location.pathname, location.search) ? "text-brand-text font-medium" : ""}
                          >
                            <MenuIcon name={page.icon} className="h-3.5 w-3.5" />
                            <span>{page.title}</span>
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {/* Global Cmd+K Trigger */}
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="hidden lg:flex h-8 w-44 items-center justify-between gap-2 rounded-lg border border-line bg-surface-subtle px-2.5 text-xs text-fg-muted transition-colors hover:border-line-strong hover:text-fg cursor-pointer"
            >
              <span className="flex items-center gap-1.5 truncate">
                <Search className="h-3.5 w-3.5" />
                搜索功能...
              </span>
              <kbd className="inline-flex items-center gap-0.5 rounded border border-line bg-surface px-1 py-0.2 text-[10px] font-medium">
                <CommandIcon className="h-2.5 w-2.5" />K
              </kbd>
            </button>

            <span className="hidden 2xl:inline-flex h-7 items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              运行正常
            </span>

            <span className="hidden xl:inline-flex h-7 items-center rounded-full border border-brand-border bg-brand-soft px-2.5 text-[11px] font-medium text-brand-text">
              {workspaceScopeLabel}
            </span>

            {/* Quick AI Workbench Entry */}
            <Button variant="soft" size="xs" onClick={() => navigate("/ai/knowledge")}>
              <Sparkles className="h-3.5 w-3.5" />
              AI 知识库
            </Button>

            {/* Plugin Header Slots */}
            {headerRightPluginSlots.map((slot) => (
              <Fragment key={slot.id}>{slot.render({ hasPermission, hasFeature })}</Fragment>
            ))}

            {/* Appearance & Navigation Layout Popover */}
            <Popover>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  aria-label="布局、主题与偏好"
                  title="布局、主题与偏好"
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-transparent text-fg-secondary hover:border-line hover:bg-surface-hover hover:text-fg cursor-pointer"
                >
                  <SlidersHorizontal className="h-4 w-4" />
                </button>
              </PopoverTrigger>
              <PopoverContent align="end" sideOffset={8} className="w-76 p-3.5 flex flex-col gap-3.5">
                <div>
                  <div className="mb-1.5 text-[11.5px] font-medium text-fg-muted">导航布局模式</div>
                  <div className="grid grid-cols-3 gap-1 rounded-lg bg-surface-subtle p-1 border border-line-subtle">
                    {LAYOUT_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        title={opt.desc}
                        onClick={() => setLayoutMode(opt.value)}
                        className={cn(
                          "rounded-md py-1.5 text-[11.5px] font-medium cursor-pointer transition-colors",
                          layoutMode === opt.value ? "bg-surface text-brand-text shadow-xs" : "text-fg-muted hover:text-fg"
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 text-[11.5px] font-medium text-fg-muted">{t("launchpad.theme")}</div>
                  <div className="grid grid-cols-3 gap-1 rounded-lg bg-surface-subtle p-1 border border-line-subtle">
                    {(
                      [
                        { v: "light", l: "浅色", I: Sun },
                        { v: "dark", l: "暗色", I: Moon },
                        { v: "system", l: "自动", I: Monitor }
                      ] as Array<{ v: ThemeMode; l: string; I: typeof Sun }>
                    ).map(({ v, l, I }) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setMode(v)}
                        className={cn(
                          "flex items-center justify-center gap-1 rounded-md py-1 text-xs font-medium cursor-pointer",
                          mode === v ? "bg-surface text-fg shadow-xs" : "text-fg-muted hover:text-fg"
                        )}
                      >
                        <I className="h-3.5 w-3.5" />
                        {l}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 text-[11.5px] font-medium text-fg-muted">{t("launchpad.preset")}</div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {PRESET_SWATCHES.map((sw) => (
                      <button
                        key={sw.value}
                        type="button"
                        onClick={() => setPreset(sw.value)}
                        className={cn(
                          "flex flex-col items-center gap-1 rounded-lg border py-1.5 text-[11px] cursor-pointer transition-colors",
                          preset === sw.value
                            ? "border-brand bg-brand-soft text-brand-text font-medium"
                            : "border-line-subtle bg-surface hover:border-line-strong text-fg-muted"
                        )}
                      >
                        <span className="h-3.5 w-3.5 rounded-full" style={{ backgroundColor: sw.color }} />
                        <span>{sw.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col gap-2 pt-2 border-t border-line-subtle">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-fg-muted">手风琴模式（仅展开一项）</span>
                    <Switch
                      checked={sidebarAccordion}
                      onCheckedChange={(checked) => {
                        setSidebarAccordion(checked);
                        try {
                          localStorage.setItem(ACCORDION_KEY, String(checked));
                        } catch {
                          // ignore
                        }
                        if (checked && activeCluster) {
                          setExpandedClusters([activeCluster]);
                          persistExpandedClusters([activeCluster]);
                        }
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-fg-muted">顶部面包屑导航</span>
                    <Switch
                      checked={showBreadcrumbs}
                      onCheckedChange={(checked) => {
                        setShowBreadcrumbs(checked);
                        try {
                          localStorage.setItem(BREADCRUMBS_KEY, String(checked));
                        } catch {
                          // ignore
                        }
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-fg-muted">表格密度</span>
                    <div className="flex gap-1">
                      <Button
                        size="xs"
                        variant={density === "comfortable" ? "soft" : "ghost"}
                        onClick={() => setDensity("comfortable")}
                      >
                        舒适
                      </Button>
                      <Button
                        size="xs"
                        variant={density === "compact" ? "soft" : "ghost"}
                        onClick={() => setDensity("compact")}
                      >
                        紧凑
                      </Button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-fg-muted">界面语言</span>
                    <div className="flex gap-1">
                      <Button
                        size="xs"
                        variant={locale === "zh-CN" ? "soft" : "ghost"}
                        onClick={() => setLocale("zh-CN")}
                      >
                        中文
                      </Button>
                      <Button
                        size="xs"
                        variant={locale === "en-US" ? "soft" : "ghost"}
                        onClick={() => setLocale("en-US")}
                      >
                        EN
                      </Button>
                    </div>
                  </div>
                </div>
              </PopoverContent>
            </Popover>

            {/* Notifications */}
            <NotificationPopover />

            {/* Tenant Context Switcher */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="hidden md:flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface-subtle px-2.5 text-xs font-medium text-fg transition-colors hover:border-line-strong cursor-pointer"
                >
                  <Building2 className="h-3.5 w-3.5 text-brand" />
                  <span className="max-w-[110px] truncate">{currentTenant.name}</span>
                  {tenantOptions.length > 1 && <ChevronDown className="h-3 w-3 text-fg-muted" />}
                </button>
              </DropdownMenuTrigger>
              {tenantOptions.length > 1 && (
                <DropdownMenuContent align="end">
                  <DropdownMenuLabel>切换租户上下文</DropdownMenuLabel>
                  {tenantOptions.map((item) => (
                    <DropdownMenuItem
                      key={item.code}
                      onClick={() => switchTenant(item.code)}
                      className={item.code === currentTenant.code ? "text-brand-text font-medium" : ""}
                    >
                      <Building2 className="h-3.5 w-3.5" />
                      <span className="truncate">{item.name}</span>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              )}
            </DropdownMenu>

            {/* User Profile Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="flex h-8 items-center gap-2 rounded-lg border border-transparent px-1.5 text-left transition-colors hover:border-line hover:bg-surface-hover cursor-pointer"
                >
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-soft text-xs font-semibold text-brand-text">
                    {(currentUser?.nickname || currentUser?.username || "U").slice(0, 1).toUpperCase()}
                  </span>
                  <span className="hidden lg:flex flex-col leading-tight">
                    <span className="text-xs font-medium text-fg max-w-[96px] truncate">
                      {currentUser?.nickname || currentUser?.username || "管理员"}
                    </span>
                  </span>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>
                  {currentUser?.nickname || currentUser?.username} ({currentUser?.tenantCode || "platform"})
                </DropdownMenuLabel>
                <DropdownMenuItem onClick={() => navigate("/profile")}>
                  <UserIcon className="h-3.5 w-3.5" />
                  个人设置与安全中心
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  danger
                  onClick={async () => {
                    await logout();
                    navigate("/login", { replace: true });
                  }}
                >
                  <LogOut className="h-3.5 w-3.5" />
                  安全退出登录
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        {/* Visited Tabs Bar */}
        <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-line-subtle bg-surface/75 px-3">
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {tabs.map((tab) => {
              const active = tab.path === location.pathname;
              return (
                <div
                  key={tab.path}
                  onClick={() => navigate(tab.fullPath)}
                  className={cn(
                    "group flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-xs whitespace-nowrap transition-colors cursor-pointer select-none",
                    active
                      ? "border-brand-border bg-brand-soft text-brand-text font-medium"
                      : "border-transparent text-fg-muted hover:bg-surface-hover hover:text-fg"
                  )}
                >
                  {active && <span className="h-1.5 w-1.5 rounded-full bg-brand" />}
                  <span>{tab.title}</span>
                  {!tab.affix && (
                    <button
                      type="button"
                      aria-label={`关闭 ${tab.title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        const fallback = closeTab(tab.path);
                        if (active && fallback) {
                          navigate(fallback.fullPath);
                        }
                      }}
                      className="rounded p-0.5 opacity-60 hover:bg-line-subtle hover:opacity-100"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          {tabs.length > 2 && (
            <button
              type="button"
              onClick={() => closeOthers(location.pathname)}
              className="shrink-0 text-[11px] text-fg-muted hover:text-fg cursor-pointer px-1.5"
            >
              关闭其它
            </button>
          )}
        </div>

        {/* Main Workspace Canvas */}
        <main className="flex-1 overflow-y-auto px-5 py-4">
          <ErrorBoundary key={location.pathname}>
            <Suspense
              fallback={
                <div className="mx-auto max-w-[1680px] flex flex-col gap-4">
                  <Skeleton className="h-8 w-52" />
                  <div className="grid grid-cols-4 gap-3">
                    <Skeleton className="h-20" />
                    <Skeleton className="h-20" />
                    <Skeleton className="h-20" />
                    <Skeleton className="h-20" />
                  </div>
                  <Skeleton className="h-72" />
                </div>
              }
            >
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>

      <NavigationAtlasDialog
        open={atlasOpen}
        onOpenChange={setAtlasOpen}
        apps={navigation}
        activeCode={currentApp?.code}
        isPlatformScope={isPlatformScope}
        pathname={location.pathname}
        search={location.search}
        onSelect={go}
      />
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </div>
  );
}
