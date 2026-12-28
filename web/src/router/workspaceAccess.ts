import type { Workspace } from "@saas-basics/core-sdk/api/auth";
import type { IamMenuRow } from "@saas-basics/core-sdk/api/iam";
import { isPilotWorkspace } from "@/stores/tenant";

const estatePrefix = "/apps/real_estate/";
const operatorBlocked = /^\/(?:apps\/real_estate|crm|real-estate-screen|(?:re\/)?wecom-sidebar|industry\/real_estate)(?:\/|$)/i;
const personalBlocked = /^\/apps\/real_estate\/(?:team|oa|analytics|customers\/(?:pool|dispatch|assignments))(?:\/|$)/i;

function pathOnly(path: string) {
  const raw = path.split(/[?#]/)[0];
  try {
    return decodeURIComponent(raw).replace(/[\\/]+/g, "/").replace(/\/+$/, "") || "/";
  } catch {
    return raw;
  }
}

export function allowedWorkspaceMenu(current: Workspace | null, row: IamMenuRow) {
  if (!current) return false;
  const path = pathOnly(row.routePath ?? "");
  if (current.kind === "PLATFORM") {
    return row.appCode !== "real_estate" && row.appCode !== "crm" && !operatorBlocked.test(path) &&
      !row.componentPath?.includes("/real_estate/");
  }
  if (/^\/tenant(?:\/|$)/i.test(path) || row.appCode === "tenant") return false;
  if (!isPilotWorkspace(current)) return true;
  if (row.appCode !== "real_estate") return false;
  if (current.kind === "PERSONAL" && personalBlocked.test(path)) return false;
  return path.startsWith(estatePrefix) || row.menuType === "DIRECTORY" || row.menuType === "DIR" || row.menuType === "BUTTON";
}

export function pilotLanding(menus: IamMenuRow[]) {
  const pages = menus.filter((m) => m.visible && m.menuType === "MENU" && m.routePath?.startsWith(estatePrefix));
  return (pages.find((m) => m.routePath === estatePrefix + "work/today") ?? pages[0])?.routePath;
}

export function allowedWorkspacePath(current: Workspace | null, menus: IamMenuRow[], rawPath: string) {
  if (!current) return false;
  const path = pathOnly(rawPath);
  if (["/", "/dashboard", "/profile"].includes(path)) return true;
  if (current.kind === "PLATFORM") return !operatorBlocked.test(path);
  if (/^\/tenant(?:\/|$)/i.test(path)) return false;
  const granted = (m: IamMenuRow) =>
    Boolean(m.visible && m.menuType === "MENU" && m.routePath && allowedWorkspaceMenu(current, m));
  const matchesGrantedMenu = () =>
    menus.some((m) => {
      if (!granted(m)) return false;
      const target = pathOnly(m.routePath!);
      return target === path || (path.startsWith(target + "/") && /^\d+$/.test(path.slice(target.length + 1)));
    });
  if (isPilotWorkspace(current)) {
    return matchesGrantedMenu();
  }
  if (path === "/real-estate-screen" || path === "/screen") {
    return menus.some((m) => granted(m) && (
      pathOnly(m.routePath!) === "/real-estate-screen"
      || pathOnly(m.routePath!).startsWith("/apps/real_estate/analytics/")
    ));
  }
  if (path === "/wecom-sidebar" || path === "/re/wecom-sidebar") {
    return menus.some((m) => granted(m) && pathOnly(m.routePath!).startsWith(estatePrefix));
  }
  if (path === "/apps/real_estate" || path.startsWith(estatePrefix)) {
    return matchesGrantedMenu();
  }
  if (matchesGrantedMenu()) return true;
  // For Company/Group platform modules seeded as leaf MENU routes (e.g. /iam/accounts, /file/upload),
  // permit module root & sibling sub-routes when at least one visible menu under the same module prefix is granted.
  const firstSegment = "/" + (path.split("/").filter(Boolean)[0] ?? "");
  if (firstSegment === "/") return false;
  return menus.some((m) => {
    if (!granted(m)) return false;
    const target = pathOnly(m.routePath!);
    return target === firstSegment || target.startsWith(firstSegment + "/");
  });
}
