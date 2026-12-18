import { Suspense, useEffect, useMemo, useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Building2,
  ChevronDown,
  ChevronRight,
  Command as CommandIcon,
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
  cn
} from "@saas-basics/ui";
import { useAuthStore } from "@/stores/auth";
import { useMenuStore, type MenuNavItem } from "@/stores/menu";
import { useTabsStore } from "@/stores/tabs";
import { useTenantStore } from "@/stores/tenant";
import { useThemeStore, type ThemeMode, type ThemePreset } from "@/stores/theme";
import { CommandPalette } from "./CommandPalette";
import { NotificationPopover } from "./NotificationPopover";
import { MenuIcon } from "./menuIcons";
import { TianshuLogo } from "@/components/brand/TianshuLogo";

const PRESET_SWATCHES: Array<{ value: ThemePreset; label: string; color: string }> = [
  { value: "standard", label: "商务蓝", color: "#1677ff" },
  { value: "graphite", label: "石墨", color: "#1f2937" },
  { value: "sage", label: "青黛", color: "#0f766e" },
  { value: "warm", label: "暖纸", color: "#7c5338" },
  { value: "navy", label: "藏蓝", color: "#1e3a8a" }
];

function buildNavLink(item: MenuNavItem): string {
  const qs = new URLSearchParams(item.query).toString();
  return qs ? `${item.path}?${qs}` : item.path;
}

function isItemActive(item: MenuNavItem, pathname: string, search: string): boolean {
  if (!item.path) return false;
  if (pathname !== item.path && !pathname.startsWith(`${item.path}/`)) return false;
  const expectedEntries = Object.entries(item.query || {});
  if (expectedEntries.length === 0) return true;
  const params = new URLSearchParams(search);
  return expectedEntries.every(([k, v]) => params.get(k) === v);
}

function hasActiveChild(item: MenuNavItem, pathname: string, search: string): boolean {
  return item.children.some(
    (c) => isItemActive(c, pathname, search) || hasActiveChild(c, pathname, search)
  );
}

export function ConsoleLayout() {
  const location = useLocation();
  const navigate = useNavigate();

  const { currentUser, logout, isSuperAdmin, hasPermission, hasFeature } = useAuthStore();
  const { navigation } = useMenuStore();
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
  const [sidebarSearch, setSidebarSearch] = useState("");
  const [expandedIds, setExpandedIds] = useState<Set<number>>(() => new Set());
  const [menuBadgeMap, setMenuBadgeMap] = useState<Record<string, number>>({});

  useEffect(() => {
    const onBadges = (ev: Event) => {
      const detail = (ev as CustomEvent<Record<string, number>>).detail;
      if (detail && typeof detail === "object") {
        setMenuBadgeMap(detail);
      }
    };
    window.addEventListener("re-badges-updated", onBadges);
    return () => window.removeEventListener("re-badges-updated", onBadges);
  }, []);

  const nodeBadgeCount = (node: MenuNavItem): number => {
    let total = node.path ? Number(menuBadgeMap[node.path] || 0) : 0;
    for (const c of node.children) total += nodeBadgeCount(c);
    return total;
  };

  const workspaceScopeLabel = useMemo(() => {
    if (isSuperAdmin()) return "平台运营总控";
    if (hasPermission("biz_real_estate:governance")) return "房产总管理空间";
    if (hasPermission("biz_real_estate:manage") || hasPermission("biz_real_estate:assign")) return "门店管理工作台";
    if (location.pathname.startsWith("/apps/real_estate") || hasPermission("biz_real_estate:query")) return "置业顾问工作台";
    return "企业工作空间";
  }, [hasPermission, isSuperAdmin, location.pathname]);

  const t = (key: string) => translate(locale, key);

  // Sync open tabs and expand active sidebar branch on navigation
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

    const activeParents = new Set<number>();
    const collect = (nodes: MenuNavItem[]) => {
      for (const n of nodes) {
        if (n.children.length > 0 && hasActiveChild(n, location.pathname, location.search)) {
          activeParents.add(n.id);
          collect(n.children);
        }
      }
    };
    collect(navigation);
    if (activeParents.size > 0) {
      setExpandedIds((prev) => new Set([...prev, ...activeParents]));
    }
  }, [location.pathname, location.search, navigation, addTab]);

  const filteredNav = useMemo(() => {
    const kw = sidebarSearch.trim().toLowerCase();
    if (!kw) return navigation;
    const filterNodes = (nodes: MenuNavItem[]): MenuNavItem[] => {
      const out: MenuNavItem[] = [];
      for (const n of nodes) {
        const matchedChildren = filterNodes(n.children);
        if (n.title.toLowerCase().includes(kw) || matchedChildren.length > 0) {
          out.push({ ...n, children: matchedChildren });
        }
      }
      return out;
    };
    return filterNodes(navigation);
  }, [navigation, sidebarSearch]);

  const toggleExpand = (id: number) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const headerRightPluginSlots = pluginRegistry.getSlots("shell.header.right");
  const currentTabTitle = tabs.find((tab) => tab.path === location.pathname)?.title ?? "工作台";

  const renderMenuNodes = (nodes: MenuNavItem[], depth = 0) =>
    nodes.map((node) => {
      const hasChildren = node.children.length > 0;
      const active = isItemActive(node, location.pathname, location.search);
      const childActive = hasChildren && hasActiveChild(node, location.pathname, location.search);
      const expanded = Boolean(sidebarSearch.trim()) || expandedIds.has(node.id);

      if (hasChildren) {
        return (
          <div key={node.id} className="flex flex-col gap-0.5">
            <button
              type="button"
              onClick={() => {
                if (sidebarCollapsed) {
                  toggleSidebar();
                  setExpandedIds((prev) => new Set([...prev, node.id]));
                } else {
                  toggleExpand(node.id);
                }
              }}
              title={sidebarCollapsed ? node.title : undefined}
              className={cn(
                "flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors cursor-pointer",
                childActive ? "text-fg bg-surface-hover/70" : "text-fg-secondary hover:bg-surface-hover hover:text-fg",
                depth > 0 && !sidebarCollapsed && "pl-7"
              )}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <MenuIcon
                  name={node.icon}
                  className={cn("h-4 w-4 shrink-0", childActive ? "text-brand" : "text-fg-muted")}
                />
                {!sidebarCollapsed && <span className="truncate">{node.title}</span>}
              </span>
              {!sidebarCollapsed && (
                <span className="flex items-center gap-1.5 shrink-0">
                  {nodeBadgeCount(node) > 0 && (
                    <span className="inline-flex min-w-[18px] items-center justify-center rounded-full bg-rose-500 px-1.5 py-0.2 text-[10px] font-bold text-white tabular-nums">
                      {nodeBadgeCount(node) > 99 ? "99+" : nodeBadgeCount(node)}
                    </span>
                  )}
                  {expanded ? (
                    <ChevronDown className="h-3.5 w-3.5 text-fg-muted" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 text-fg-muted" />
                  )}
                </span>
              )}
            </button>
            {!sidebarCollapsed && expanded && (
              <div className="ml-3 flex flex-col gap-0.5 border-l border-line-subtle pl-2">
                {renderMenuNodes(node.children, depth + 1)}
              </div>
            )}
          </div>
        );
      }

      return (
        <button
          key={node.id}
          type="button"
          onClick={() => navigate(buildNavLink(node))}
          title={sidebarCollapsed ? node.title : undefined}
          className={cn(
            "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] transition-colors cursor-pointer",
            active
              ? "bg-brand-soft font-medium text-brand-text"
              : "text-fg-secondary hover:bg-surface-hover hover:text-fg",
            depth > 0 && !sidebarCollapsed && "py-1.5 text-[12.5px]"
          )}
        >
          <MenuIcon
            name={node.icon}
            className={cn("h-4 w-4 shrink-0", active ? "text-brand" : "text-fg-muted")}
          />
          {!sidebarCollapsed && <span className="min-w-0 flex-1 truncate text-left">{node.title}</span>}
          {!sidebarCollapsed && nodeBadgeCount(node) > 0 && (
            <span className="inline-flex min-w-[18px] shrink-0 items-center justify-center rounded-full bg-rose-500 px-1.5 py-0.2 text-[10px] font-bold text-white tabular-nums">
              {nodeBadgeCount(node) > 99 ? "99+" : nodeBadgeCount(node)}
            </span>
          )}
        </button>
      );
    });

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-canvas text-fg">
      {/* Left Enterprise Sidebar */}
      <aside
        className={cn(
          "flex h-full shrink-0 flex-col border-r border-line bg-surface transition-[width] duration-200",
          sidebarCollapsed ? "w-[60px]" : "w-[228px]"
        )}
      >
        {/* Brand Header */}
        <div className="flex h-13 shrink-0 items-center justify-between gap-2 border-b border-line-subtle px-3">
          <button
            type="button"
            onClick={() => navigate("/dashboard")}
            className="flex min-w-0 items-center gap-2 text-left cursor-pointer"
          >
            <TianshuLogo size={28} showText={!sidebarCollapsed} theme={isDark ? "dark" : "light"} animated />
          </button>
        </div>

        {/* Sidebar Quick Filter */}
        {!sidebarCollapsed && (
          <div className="px-2.5 pt-2.5 pb-1.5">
            <div className="flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface-subtle px-2.5 text-xs focus-within:border-brand">
              <Search className="h-3.5 w-3.5 text-fg-muted shrink-0" />
              <input
                value={sidebarSearch}
                onChange={(e) => setSidebarSearch(e.target.value)}
                placeholder="筛选菜单..."
                className="w-full min-w-0 bg-transparent text-xs text-fg placeholder:text-fg-muted focus:outline-none"
              />
              {sidebarSearch && (
                <button type="button" onClick={() => setSidebarSearch("")} className="text-fg-muted hover:text-fg">
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Navigation Tree */}
        <nav className="flex-1 overflow-y-auto px-2 py-2 flex flex-col gap-0.5">
          {renderMenuNodes(filteredNav)}
        </nav>

        {/* Sidebar Footer */}
        <div className="flex h-11 shrink-0 items-center justify-between border-t border-line-subtle px-2.5">
          <button
            type="button"
            onClick={toggleSidebar}
            className="flex h-7 w-7 items-center justify-center rounded-md text-fg-muted hover:bg-surface-hover hover:text-fg cursor-pointer"
            title={sidebarCollapsed ? "展开侧栏" : "收起侧栏"}
          >
            {sidebarCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
          {!sidebarCollapsed && (
            <span className="text-[11px] font-medium text-fg-muted">天枢协同云平台</span>
          )}
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top Bar */}
        <header className="flex h-13 shrink-0 items-center justify-between gap-3 border-b border-line bg-surface px-4">
          <div className="flex min-w-0 items-center gap-2 text-[13px]">
            <span className="font-medium text-fg truncate">{currentTabTitle}</span>
          </div>

          <div className="flex items-center gap-2">
            {/* Global Cmd+K Trigger */}
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="hidden sm:flex h-8 w-52 items-center justify-between gap-2 rounded-lg border border-line bg-surface-subtle px-2.5 text-xs text-fg-muted transition-colors hover:border-line-strong hover:text-fg cursor-pointer"
            >
              <span className="flex items-center gap-1.5 truncate">
                <Search className="h-3.5 w-3.5" />
                搜索功能...
              </span>
              <kbd className="inline-flex items-center gap-0.5 rounded border border-line bg-surface px-1 py-0.2 text-[10px] font-medium">
                <CommandIcon className="h-2.5 w-2.5" />K
              </kbd>
            </button>

            <span className="hidden xl:inline-flex h-7 items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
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

            {/* Plugin Header Slots (e.g., Industry Role Switcher) */}
            {headerRightPluginSlots.map((slot) => (
              <div key={slot.id}>
                {slot.render({ hasPermission, hasFeature })}
              </div>
            ))}

            {/* Appearance Launchpad Popover */}
            <Popover>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  aria-label="主题与偏好"
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-transparent text-fg-secondary hover:border-line hover:bg-surface-hover hover:text-fg cursor-pointer"
                >
                  <SlidersHorizontal className="h-4 w-4" />
                </button>
              </PopoverTrigger>
              <PopoverContent
                align="end"
                sideOffset={8}
                className="w-72 p-3.5 flex flex-col gap-3.5"
              >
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

                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-line-subtle">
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

      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </div>
  );
}
