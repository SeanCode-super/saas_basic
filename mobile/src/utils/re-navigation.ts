import Taro from "@tarojs/taro";
import catalog from "../../../server/saas-basics-module-real-estate/src/main/resources/real-estate-navigation.json";
import { currentMobileWorkspace } from "@/services/workspaces";
import { bumpSessionGeneration } from "./warm-cache";
import { getMobileLoginEpoch, getMobileUserRaw, request } from "@/services/request";
import {
  fetchCurrentMobileMenus,
  mapMobileIconName,
  parseMobileMeta,
  type MobileMenuRow
} from "./mobile-menus";

export const reDomains = catalog.domains;

export interface ReDomainPage {
  key: string;
  label: string;
  action?: string;
  routePath?: string;
  menuCode?: string;
  icon?: string;
  sortNo?: number;
}

export interface ReDomain {
  key: string;
  label: string;
  icon: string;
  pages: ReDomainPage[];
}

export type ReMenu = MobileMenuRow;
export type WorkspaceRole = { id: number; code?: string; name: string; department?: string; menus: string[] };

export function currentReUser(): Record<string, any> | undefined {
  return getMobileUserRaw<Record<string, any>>() || undefined;
}

export function hasReAction(action: string): boolean {
  try {
    const user = currentReUser();
    const current = currentMobileWorkspace();
    if (!current || current.kind === "PLATFORM") return false;
    if (["PERSONAL", "TEAM"].includes(current.kind) &&
        ["trade", "oa", "oa_review", "cooperate", "governance", "cashier", "cash_review", "manage"].includes(action)) return false;
    if (current.kind === "PERSONAL" && ["pool", "team", "analytics", "assign", "lead_dispatch"].includes(action)) return false;
    const restriction = selectedRoleActions();
    if (restriction && !restriction.has(action)) return false;
    return (
      Array.isArray(user?.permissions) &&
      user.permissions.some((p: string) => p === "*" || p === "*:*:*" || p === "biz_real_estate:" + action)
    );
  } catch {
    return false;
  }
}

export function accessiblePages(menus: ReMenu[]): ReDomain[] {
  const active = (menus || [])
    .filter((m) => m.visible && m.status === "ENABLED")
    .sort((a, b) => (a.sortNo ?? 0) - (b.sortNo ?? 0) || (a.id ?? 0) - (b.id ?? 0));

  // Primary path: standard clientType === 'MOBILE' dynamic menus from backend
  const mobileEstate = active.filter(
    (m) =>
      (m.clientType || "").toUpperCase() === "MOBILE" &&
      (m.appCode === "real_estate" || parseMobileMeta(m.metaJson).mobileCategory === "estate")
  );

  if (mobileEstate.length > 0) {
    const dirs = mobileEstate.filter((m) => m.menuType === "DIRECTORY");
    const pagesByParent = new Map<number, ReMenu[]>();
    for (const m of mobileEstate) {
      if (m.menuType !== "MENU" && m.menuType !== "LINK") continue;
      const pid = m.parentId || 0;
      const list = pagesByParent.get(pid) ?? [];
      list.push(m);
      pagesByParent.set(pid, list);
    }

    const groups: ReDomain[] = [];
    for (const dir of dirs) {
      const dirMeta = parseMobileMeta(dir.metaJson);
      const children = pagesByParent.get(dir.id) ?? [];
      if (children.length === 0) continue;
      const domainKey = dirMeta.reDomain || dir.menuCode;
      groups.push({
        key: domainKey,
        label: dir.menuName,
        icon: dirMeta.mobileIcon
          ? mapMobileIconName(dirMeta.mobileIcon, "building")
          : mapMobileIconName(dir.icon, "building"),
        pages: children.map((p) => {
          const pMeta = parseMobileMeta(p.metaJson);
          return {
            key: pMeta.rePage || p.menuCode,
            label: p.menuName,
            routePath: (p.routePath || "").trim() || undefined,
            menuCode: p.menuCode,
            icon: pMeta.mobileIcon ? mapMobileIconName(pMeta.mobileIcon, "") : mapMobileIconName(p.icon, ""),
            sortNo: p.sortNo
          };
        })
      });
    }

    const orphans = pagesByParent.get(0) ?? [];
    if (orphans.length > 0) {
      groups.push({
        key: "custom",
        label: "扩展房产功能",
        icon: "building",
        pages: orphans.map((p) => {
          const pMeta = parseMobileMeta(p.metaJson);
          return {
            key: pMeta.rePage || p.menuCode,
            label: p.menuName,
            routePath: (p.routePath || "").trim() || undefined,
            menuCode: p.menuCode,
            sortNo: p.sortNo
          };
        })
      });
    }
    return groups;
  }

  // Legacy fallback if PC menus were passed directly
  const paths = new Set(active.map((m) => m.routePath));
  return reDomains
    .map((d) => ({
      ...d,
      pages: d.pages.filter((p) => paths.has("/apps/real_estate/" + d.key + "/" + p.key))
    }))
    .filter((d) => d.pages.length > 0);
}

const roleSelections = new Map<string, WorkspaceRole>();

function roleKey() {
  const ws = currentMobileWorkspace();
  const u = currentReUser();
  return JSON.stringify([getMobileLoginEpoch(), ws?.workspacePublicId, ws?.version, u?.userId ?? u?.id]);
}
function selectedRoleActions() {
  const role = roleSelections.get(roleKey());
  if (!role) return null;
  const preset = catalog.roles.find((item) => item.code === role.code);
  return new Set(preset?.actions ?? catalog.domains.flatMap((domain) =>
    domain.pages.filter((page) => role.menus.includes("re_" + domain.key + "_" + page.key)).map((page) => page.action)));
}

export function getReRoleId(): number {
  return roleSelections.get(roleKey())?.id || 0;
}

export function estateViewScope(): string {
  const user = currentReUser();
  return JSON.stringify([
    getMobileLoginEpoch(),
    currentMobileWorkspace()?.workspacePublicId,
    currentMobileWorkspace()?.version,
    user?.tenantId,
    user?.userId ?? user?.id,
    getReRoleId(),
    [...(user?.roleIds || [])].sort(),
    [...(user?.permissions || [])].sort(),
    [...(user?.featureFlags || [])].sort()
  ]);
}

export function setReRole(role?: WorkspaceRole): void {
  if (String(role?.id || 0) === String(getReRoleId())) return;
  if (role) roleSelections.set(roleKey(), role);
  else roleSelections.delete(roleKey());
  bumpSessionGeneration();
  Taro.eventCenter.trigger("re-workspace-role-change");
}

export function estateAccessDenied(error: any): boolean {
  return (
    error?.statusCode === 401 ||
    error?.statusCode === 403 ||
    ["AUTH_FORBIDDEN", "AUTH_UNAUTHORIZED", "TENANT_FEATURE_NOT_SUBSCRIBED", "TENANT_APP_VERSION_UNAVAILABLE"].includes(
      error?.code
    )
  );
}

export function matchesAllowedRoleMenu(menu: ReMenu, allowed: Set<string>): boolean {
  if (menu.menuType === "DIRECTORY") return true;
  if (!menu.menuCode) return false;
  if (allowed.has(menu.menuCode)) return true;
  if (menu.menuCode.startsWith("mob_") && allowed.has(menu.menuCode.slice(4))) return true;
  return false;
}

async function readNavigation(scope: string, currentMenus?: ReMenu[]) {
  const [menus, roles] = await Promise.all([
    currentMenus ?? fetchCurrentMobileMenus(),
    request<WorkspaceRole[]>({ url: "/api/auth/workspace-roles", params: { appCode: "real_estate" }, silent: true })
  ]);
  if (scope !== estateViewScope()) throw new Error("岗位已变更");
  const active = (roles || []).find((r) => String(r.id) === String(getReRoleId()));
  if (!active && getReRoleId()) setReRole();
  const allowed = active ? new Set(active.menus) : null;
  const scopedMenus = (menus || []).filter((m) => {
    if (m.appCode !== "real_estate" && parseMobileMeta(m.metaJson).mobileCategory !== "estate") return true;
    if (!hasReAction("query") || (allowed && !matchesAllowedRoleMenu(m, allowed))) return false;
    if (m.menuType === "DIRECTORY") return true;
    const action = m.permissionCode?.split("biz_real_estate:")[1];
    return !action || hasReAction(action);
  });
  return {
    groups: accessiblePages(scopedMenus),
    roles: roles || [],
    active,
    mobileMenus: scopedMenus
  };
}

const navigationRequests = new Map<string, ReturnType<typeof readNavigation>>();

export function workspaceNavigation(currentMenus?: ReMenu[]) {
  const scope = estateViewScope();
  const running = navigationRequests.get(scope);
  if (running) return running;
  const next = readNavigation(scope, currentMenus).finally(() => navigationRequests.delete(scope));
  navigationRequests.set(scope, next);
  return next;
}

export async function loadReDirectory() {
  return (await workspaceNavigation()).groups;
}

export function mobileWorkUrl(domain: string, page: string, id?: string | number): string {
  if (domain === "projects" && page === "map") {
    return (
      mobileWorkUrl("projects", "list") +
      (Number.isSafeInteger(Number(id)) && Number(id) > 0 ? "&mapFocus=" + Number(id) + "&mapTab=nearby" : "")
    );
  }
  const link = domain + "/" + page;
  const native: Record<string, [string, string?]> = {
    "work/today": ["workbench", "today"],
    "work/calendar": ["workbench", "today"],
    "work/tasks": ["workbench", "today"],
    "customers/families": ["opportunities"],
    "customers/opportunities": ["opportunities"],
    "customers/pool": ["workbench", "pool"],
    "customers/dispatch": ["dispatch"],
    "visits/schedule": ["workbench", "today"],
    "oa/leave": ["workbench", "leave"],
    "projects/list": ["projects"],
    "projects/inventory": ["projects"],
    "projects/materials": ["projects"],
    "projects/checks": ["projects"],
    "projects/pricing": ["projects"],
    "matching/selection": ["projects"],
    "matching/recommendations": ["projects"],
    "matching/shares": ["projects"],
    "funds/expenses": ["finance", "expenses"],
    "contracts/orders": ["trade", "orders"],
    "contracts/buyers": ["trade", "orders"],
    "contracts/quotes": ["trade", "quotes"],
    "contracts/claims": ["trade", "orphan"],
    "onsite/holds": ["trade", "holds"],
    "commissions/mine": ["finance", "ledgers"],
    "commissions/disputes": ["finance", "disputes"],
    "team/roster": ["team"],
    "team/pipeline": ["team", "opportunities"],
    "team/coaching": ["team"],
    "analytics/targets": ["team"],
    "analytics/rankings": ["team"]
  };
  const target = native[link];
  return (
    "/pages/real-estate/" +
    (target?.[0] || "queue") +
    "?domain=" +
    encodeURIComponent(domain) +
    "&page=" +
    encodeURIComponent(page) +
    (target?.[1] ? "&tab=" + target[1] : "") +
    (id !== undefined && id !== "" ? "&recordId=" + encodeURIComponent(String(id)) : "")
  );
}
