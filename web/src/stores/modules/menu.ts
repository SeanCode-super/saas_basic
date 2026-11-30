import { computed, ref } from "vue";
import { defineStore } from "pinia";
import { fetchCurrentIamMenus } from "@/api/modules/iam";
import type { IamMenuRow } from "@/api/modules/iam";
import { parseMenuTarget } from "@/router/menu-registry";
import { useAuthStore } from "./auth";
import { useEstateJobStore } from "./estate-job";

const MENU_FETCH_TIMEOUT = 15000;

type MenuBootstrapSource = "remote" | "empty";

export type NavPosition = "AUTO" | "TOP" | "SIDE" | "BOTH";

export function resolveNavPosition(metaJson?: string): NavPosition {
  if (!metaJson) return "AUTO";
  try {
    const parsed = typeof metaJson === "string" ? JSON.parse(metaJson) : metaJson;
    if (parsed.navPosition && ["AUTO", "TOP", "SIDE", "BOTH"].includes(parsed.navPosition)) {
      return parsed.navPosition;
    }
  } catch {}
  return "AUTO";
}

export interface MenuNavItem {
  id: number;
  code: string;
  parentId: number;
  title: string;
  icon?: string;
  path: string;
  query: Record<string, string>;
  permissionCode?: string;
  menuType: string;
  sortNo: number;
  visible: boolean;
  metaJson?: string;
  navPosition: NavPosition;
  children: MenuNavItem[];
}

export const useMenuStore = defineStore("menu", () => {
  const rawMenus = ref<IamMenuRow[]>([]);
  const bootstrapped = ref(false);
  const routesReady = ref(false);
  const loading = ref(false);
  const bootstrapSource = ref<MenuBootstrapSource>("empty");
  const lastError = ref("");
  const authStore = useAuthStore();
  const jobs = useEstateJobStore();
  let pendingBootstrap: Promise<void> | null = null;
  let generation = 0;

  const enabledMenus = computed(() =>
    rawMenus.value
      .filter((item) => item.status === "ENABLED")
      .filter((item) => authStore.hasPermission(item.permissionCode ?? undefined) && jobs.allows(item))
  );

  const navigation = computed(() => buildNavigationTree(enabledMenus.value));

  const firstEntry = computed(() => findFirstEntry(navigation.value));

  async function bootstrap(force = false) {
    if (pendingBootstrap) {
      return pendingBootstrap;
    }

    if (bootstrapped.value && !force) {
      return;
    }

    pendingBootstrap = refreshFromRemote(++generation);
    await pendingBootstrap;
  }

  async function refresh() {
    await bootstrap(true);
  }

  function clear() {
    generation++;
    pendingBootstrap = null;
    rawMenus.value = [];
    bootstrapped.value = false;
    routesReady.value = false;
    loading.value = false;
    bootstrapSource.value = "empty";
    lastError.value = "";
  }

  function markRoutesReady() {
    routesReady.value = true;
  }

  return {
    rawMenus,
    bootstrapped,
    routesReady,
    loading,
    bootstrapSource,
    lastError,
    enabledMenus,
    navigation,
    firstEntry,
    bootstrap,
    refresh,
    clear,
    markRoutesReady
  };

  function resetToEmpty() {
    rawMenus.value = [];
    bootstrapped.value = false;
    bootstrapSource.value = "empty";
  }

  async function refreshFromRemote(request: number) {
    loading.value = true;
    lastError.value = "";

    try {
      const menus = await fetchCurrentIamMenus({ timeout: MENU_FETCH_TIMEOUT });
      if (request !== generation) return;
      const changed = !bootstrapped.value || JSON.stringify(rawMenus.value) !== JSON.stringify(menus);
      rawMenus.value = menus;
      bootstrapped.value = true;
      bootstrapSource.value = "remote";
      if (changed) routesReady.value = false;
    } catch (error: any) {
      if (request !== generation) return;
      lastError.value = error?.response?.data?.message ?? error?.message ?? "菜单加载失败";
      resetToEmpty();
    } finally {
      if (request === generation) {
        loading.value = false;
        pendingBootstrap = null;
      }
    }
  }
});

function buildNavigationTree(menus: IamMenuRow[]): MenuNavItem[] {
  const visibleMenus = menus
    .filter((item) => item.visible && item.menuType !== "BUTTON")
    .sort((left, right) => {
      const sortDiff = left.sortNo - right.sortNo;
      return sortDiff !== 0 ? sortDiff : left.id - right.id;
    });

  const nodeMap = new Map<number, MenuNavItem>();
  const roots: MenuNavItem[] = [];

  for (const menu of visibleMenus) {
    const target = parseMenuTarget(menu.routePath);
    nodeMap.set(menu.id, {
      id: menu.id,
      code: menu.menuCode,
      parentId: menu.parentId,
      title: menu.menuName,
      icon: menu.icon ?? undefined,
      path: target.path,
      query: target.query,
      permissionCode: menu.permissionCode ?? undefined,
      menuType: menu.menuType,
      sortNo: menu.sortNo,
      visible: menu.visible,
      metaJson: menu.metaJson ?? undefined,
      navPosition: resolveNavPosition(menu.metaJson),
      children: []
    });
  }

  for (const node of nodeMap.values()) {
    const parent = nodeMap.get(node.parentId);
    if (parent) {
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  }

  return sortTree(roots, new Set(visibleMenus.filter(row => row.appCode === "real_estate").map(row => row.id)));
}

function sortTree(nodes: MenuNavItem[], estateIds: Set<number>): MenuNavItem[] {
  return nodes
    .sort((left, right) => {
      const sortDiff = left.sortNo - right.sortNo;
      return sortDiff !== 0 ? sortDiff : left.id - right.id;
    })
    .map((node) => ({
      ...node,
      children: sortTree(node.children, estateIds)
    }))
    .filter(node => !estateIds.has(node.id) || node.menuType !== "DIRECTORY" || node.children.length > 0);
}

function findFirstEntry(nodes: MenuNavItem[]): MenuNavItem | null {
  for (const node of nodes) {
    if (node.children && node.children.length > 0) {
      const child = findFirstEntry(node.children);
      if (child) {
        return child;
      }
    } else if (node.path && node.menuType !== "DIR" && node.menuType !== "DIRECTORY") {
      return node;
    }
  }
  return null;
}
