import { create } from "zustand";
import { fetchCurrentIamMenus, type IamMenuRow } from "@saas-basics/core-sdk/api/iam";
import { useAuthStore } from "./auth";

export type NavPosition = "AUTO" | "TOP" | "SIDE" | "BOTH";

export interface MenuNavItem {
  id: number;
  code: string;
  parentId: number;
  title: string;
  icon?: string;
  path: string;
  query: Record<string, string>;
  componentPath?: string;
  permissionCode?: string;
  menuType: string;
  sortNo: number;
  visible: boolean;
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

function sortTree(nodes: MenuNavItem[]): MenuNavItem[] {
  return [...nodes]
    .sort((a, b) => (a.sortNo !== b.sortNo ? a.sortNo - b.sortNo : a.id - b.id))
    .map((node) => ({ ...node, children: sortTree(node.children) }));
}

function buildNavigationTree(menus: IamMenuRow[]): MenuNavItem[] {
  const visible = menus
    .filter((item) => item.visible && item.menuType !== "BUTTON")
    .sort((a, b) => (a.sortNo !== b.sortNo ? a.sortNo - b.sortNo : a.id - b.id));

  const map = new Map<number, MenuNavItem>();
  const roots: MenuNavItem[] = [];

  for (const m of visible) {
    const target = parseMenuTarget(m.routePath);
    map.set(m.id, {
      id: m.id,
      code: m.menuCode,
      parentId: m.parentId,
      title: m.menuName,
      icon: m.icon ?? undefined,
      path: target.path,
      query: target.query,
      componentPath: m.componentPath ?? undefined,
      permissionCode: m.permissionCode ?? undefined,
      menuType: m.menuType,
      sortNo: m.sortNo,
      visible: m.visible,
      navPosition: resolveNavPosition(m.metaJson),
      children: []
    });
  }

  for (const node of map.values()) {
    const parent = map.get(node.parentId);
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  return sortTree(roots);
}

function findFirstEntry(nodes: MenuNavItem[]): MenuNavItem | null {
  for (const n of nodes) {
    if (n.children.length > 0) {
      const child = findFirstEntry(n.children);
      if (child) return child;
    } else if (n.path && n.menuType !== "DIR") {
      return n;
    }
  }
  return null;
}

interface MenuState {
  rawMenus: IamMenuRow[];
  enabledMenus: IamMenuRow[];
  navigation: MenuNavItem[];
  firstEntry: MenuNavItem | null;
  bootstrapped: boolean;
  loading: boolean;
  error: string;
  bootstrap: (force?: boolean) => Promise<void>;
  clear: () => void;
}

let inflightMenus: Promise<void> | null = null;

export const useMenuStore = create<MenuState>((set, get) => ({
  rawMenus: [],
  enabledMenus: [],
  navigation: [],
  firstEntry: null,
  bootstrapped: false,
  loading: false,
  error: "",

  async bootstrap(force = false) {
    if (inflightMenus && !force) return inflightMenus;
    if (get().bootstrapped && !force) return;

    inflightMenus = (async () => {
      set({ loading: true, error: "" });
      try {
        const menus = await fetchCurrentIamMenus({ timeout: 5000 });
        const hasPerm = useAuthStore.getState().hasPermission;
        const enabled = menus.filter((m) => m.status === "ENABLED" && hasPerm(m.permissionCode ?? undefined));
        const navigation = buildNavigationTree(enabled);
        set({
          rawMenus: menus,
          enabledMenus: enabled,
          navigation,
          firstEntry: findFirstEntry(navigation),
          bootstrapped: true,
          loading: false
        });
      } catch (err) {
        set({
          rawMenus: [],
          enabledMenus: [],
          navigation: [],
          firstEntry: null,
          bootstrapped: true,
          loading: false,
          error: err instanceof Error ? err.message : "菜单加载失败"
        });
      } finally {
        inflightMenus = null;
      }
    })();

    return inflightMenus;
  },

  clear() {
    set({
      rawMenus: [],
      enabledMenus: [],
      navigation: [],
      firstEntry: null,
      bootstrapped: false,
      loading: false,
      error: ""
    });
  }
}));
