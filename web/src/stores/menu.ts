import { create } from "zustand";
import { fetchCurrentIamMenus, type IamMenuRow } from "@saas-basics/core-sdk/api/iam";
import { useAuthStore } from "./auth";

const MENU_CACHE_PREFIX = "sb-menus-v1::";

function currentMenuCacheKey(): string {
  const user = useAuthStore.getState().currentUser;
  if (!user?.userId) return "";
  const tenant = (user.tenantCode || "platform").trim().toLowerCase();
  return `${MENU_CACHE_PREFIX}${tenant}:${user.userId}`;
}

function readCachedMenus(): IamMenuRow[] | null {
  if (typeof localStorage === "undefined") return null;
  const key = currentMenuCacheKey();
  if (!key) return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt?: number; menus?: IamMenuRow[] };
    if (!Array.isArray(parsed.menus) || parsed.menus.length === 0) return null;
    if (parsed.savedAt && Date.now() - parsed.savedAt > 12 * 60 * 60 * 1000) return null;
    return parsed.menus;
  } catch {
    return null;
  }
}

function persistCachedMenus(menus: IamMenuRow[]): void {
  if (typeof localStorage === "undefined") return;
  const key = currentMenuCacheKey();
  if (!key || menus.length === 0) return;
  try {
    localStorage.setItem(key, JSON.stringify({ savedAt: Date.now(), menus }));
  } catch {
    // ignore storage quota errors
  }
}

export function clearCachedMenus(): void {
  if (typeof localStorage === "undefined") return;
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith(MENU_CACHE_PREFIX)) {
        localStorage.removeItem(k);
      }
    }
  } catch {
    // ignore
  }
}

export type NavPosition = "AUTO" | "TOP" | "SIDE" | "BOTH";

export interface MenuNavItem {
  id: number;
  code: string;
  parentId: number;
  title: string;
  icon?: string;
  path: string;
  query: Record<string, string>;
  appCode?: string;
  componentPath?: string;
  permissionCode?: string;
  menuType: string;
  sortNo: number;
  visible: boolean;
  metaJson?: string;
  navPosition: NavPosition;
  children: MenuNavItem[];
}

export function parseMenuTarget(routePath?: string | null): { path: string; query: Record<string, string> } {
  if (!routePath) return { path: "", query: {} };
  const url = new URL(routePath, "https://saas-basics.local");
  const query: Record<string, string> = {};
  url.searchParams.forEach((value, key) => {
    query[key] = value;
  });
  return { path: url.pathname, query };
}

function resolveNavPosition(metaJson?: string | null): NavPosition {
  if (!metaJson) return "AUTO";
  try {
    const parsed = typeof metaJson === "string" ? (JSON.parse(metaJson) as { navPosition?: string }) : metaJson;
    if (parsed.navPosition && ["AUTO", "TOP", "SIDE", "BOTH"].includes(parsed.navPosition)) {
      return parsed.navPosition as NavPosition;
    }
  } catch {
    // ignore malformed metaJson
  }
  return "AUTO";
}

function sortTree(nodes: MenuNavItem[], pruneEmptyDirectoryIds: Set<number>): MenuNavItem[] {
  return [...nodes]
    .sort((a, b) => (a.sortNo !== b.sortNo ? a.sortNo - b.sortNo : a.id - b.id))
    .map((node) => ({ ...node, children: sortTree(node.children, pruneEmptyDirectoryIds) }))
    .filter(
      (node) =>
        !pruneEmptyDirectoryIds.has(node.id) ||
        (node.menuType !== "DIRECTORY" && node.menuType !== "DIR") ||
        node.children.length > 0
    );
}

function buildNavigationTree(menus: IamMenuRow[]): MenuNavItem[] {
  const visible = menus
    .filter((item) => item.visible && item.menuType !== "BUTTON")
    .sort((a, b) => (a.sortNo !== b.sortNo ? a.sortNo - b.sortNo : a.id - b.id));

  const map = new Map<number, MenuNavItem>();
  const roots: MenuNavItem[] = [];
  const pruneIds = new Set<number>();

  for (const m of visible) {
    const target = parseMenuTarget(m.routePath);
    if (m.appCode && m.appCode !== "platform" && m.appCode !== "core") {
      pruneIds.add(m.id);
    }
    map.set(m.id, {
      id: m.id,
      code: m.menuCode,
      parentId: m.parentId,
      title: m.menuName,
      icon: m.icon ?? undefined,
      path: target.path,
      query: target.query,
      appCode: m.appCode ?? undefined,
      componentPath: m.componentPath ?? undefined,
      permissionCode: m.permissionCode ?? undefined,
      menuType: m.menuType,
      sortNo: m.sortNo,
      visible: m.visible,
      metaJson: m.metaJson ?? undefined,
      navPosition: resolveNavPosition(m.metaJson),
      children: []
    });
  }

  for (const node of map.values()) {
    const parent = map.get(node.parentId);
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  return sortTree(roots, pruneIds);
}

function findFirstEntry(nodes: MenuNavItem[]): MenuNavItem | null {
  for (const n of nodes) {
    if (n.children.length > 0) {
      const child = findFirstEntry(n.children);
      if (child) return child;
    } else if (n.path && n.menuType !== "DIR" && n.menuType !== "DIRECTORY") {
      return n;
    }
  }
  return null;
}

function recomputeMenus(
  rawMenus: IamMenuRow[],
  appAllowedMenus: Record<string, string[] | null>
): { enabledMenus: IamMenuRow[]; navigation: MenuNavItem[]; firstEntry: MenuNavItem | null } {
  const hasPerm = useAuthStore.getState().hasPermission;
  const enabledMenus = rawMenus.filter((m) => {
    if (m.status !== "ENABLED" || !hasPerm(m.permissionCode ?? undefined)) return false;
    if (m.appCode && Object.prototype.hasOwnProperty.call(appAllowedMenus, m.appCode)) {
      const allowed = appAllowedMenus[m.appCode];
      if (Array.isArray(allowed) && m.menuType !== "DIRECTORY" && m.menuType !== "DIR") {
        return allowed.includes(m.menuCode);
      }
    }
    return true;
  });
  const navigation = buildNavigationTree(enabledMenus);
  return {
    enabledMenus,
    navigation,
    firstEntry: findFirstEntry(navigation)
  };
}

interface MenuState {
  rawMenus: IamMenuRow[];
  enabledMenus: IamMenuRow[];
  navigation: MenuNavItem[];
  firstEntry: MenuNavItem | null;
  appAllowedMenus: Record<string, string[] | null>;
  bootstrapped: boolean;
  loading: boolean;
  error: string;
  bootstrap: (force?: boolean) => Promise<void>;
  hydrateFromCache: () => boolean;
  setAppMenuFilter: (appCode: string, allowedMenuCodes: string[] | null) => void;
  clear: () => void;
}

let inflightMenus: Promise<void> | null = null;

export const useMenuStore = create<MenuState>((set, get) => ({
  rawMenus: [],
  enabledMenus: [],
  navigation: [],
  firstEntry: null,
  appAllowedMenus: {},
  bootstrapped: false,
  loading: false,
  error: "",

  hydrateFromCache() {
    if (get().rawMenus.length > 0 && get().bootstrapped) return true;
    const cached = readCachedMenus();
    if (!cached) return false;
    const computed = recomputeMenus(cached, get().appAllowedMenus);
    set({
      rawMenus: cached,
      ...computed,
      bootstrapped: true,
      loading: false,
      error: ""
    });
    return true;
  },

  async bootstrap(force = false) {
    if (inflightMenus && !force) return inflightMenus;
    if (get().bootstrapped && !force) return;

    // Instant SWR hydration before background network revalidation
    const hadCache = !force && get().hydrateFromCache();

    inflightMenus = (async () => {
      if (!hadCache && get().rawMenus.length === 0) {
        set({ loading: true, error: "" });
      }
      try {
        const menus = await fetchCurrentIamMenus({ timeout: 5000 });
        persistCachedMenus(menus);
        const computed = recomputeMenus(menus, get().appAllowedMenus);
        set({
          rawMenus: menus,
          ...computed,
          bootstrapped: true,
          loading: false,
          error: ""
        });
      } catch (err) {
        if (get().rawMenus.length > 0) {
          set({ bootstrapped: true, loading: false });
        } else {
          set({
            rawMenus: [],
            enabledMenus: [],
            navigation: [],
            firstEntry: null,
            bootstrapped: true,
            loading: false,
            error: err instanceof Error ? err.message : "菜单加载失败"
          });
        }
      } finally {
        inflightMenus = null;
      }
    })();

    return inflightMenus;
  },

  setAppMenuFilter(appCode, allowedMenuCodes) {
    const nextFilter = { ...get().appAllowedMenus, [appCode]: allowedMenuCodes };
    const computed = recomputeMenus(get().rawMenus, nextFilter);
    set({
      appAllowedMenus: nextFilter,
      ...computed
    });
  },

  clear() {
    set({
      rawMenus: [],
      enabledMenus: [],
      navigation: [],
      firstEntry: null,
      appAllowedMenus: {},
      bootstrapped: false,
      loading: false,
      error: ""
    });
  }
}));

if (typeof window !== "undefined") {
  window.addEventListener("sb-menu-filter-changed", (ev: Event) => {
    const detail = (ev as CustomEvent<{ appCode?: string; allowedMenus?: string[] | null }>).detail;
    if (detail?.appCode) {
      useMenuStore.getState().setAppMenuFilter(detail.appCode, detail.allowedMenus ?? null);
    }
  });
}
