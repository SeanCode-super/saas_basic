import Taro from "@tarojs/taro";
import { currentMobileWorkspace } from "@/services/workspaces";
import { request } from "@/services/request";

export interface MobileMenuRow {
  id: number;
  tenantId?: number;
  parentId: number;
  menuType: string;
  clientType?: string;
  menuCode: string;
  appCode?: string;
  menuName: string;
  routePath?: string;
  permissionCode?: string;
  icon?: string;
  visible: boolean;
  sortNo: number;
  status: string;
  metaJson?: string;
  remark?: string;
}

export interface ParsedMobileMeta {
  mobileShortcut: boolean;
  mobileShortcutLabel: string;
  mobileTone: string;
  mobileIcon: string;
  mobileCategory: string;
  reDomain?: string;
  rePage?: string;
}

export interface MobileHubApp {
  id: string;
  menuId: number;
  menuCode: string;
  parentId: number;
  appCode: string;
  label: string;
  shortcutLabel: string;
  icon: string;
  tone: string;
  url: string;
  category: string;
  shortcut: boolean;
  isLink: boolean;
  sortNo: number;
  reDomain?: string;
  rePage?: string;
}

export interface MobileMenuGroup {
  id: number;
  key: string;
  menuCode: string;
  appCode: string;
  label: string;
  icon: string;
  tone: string;
  category: string;
  sortNo: number;
  items: MobileHubApp[];
}

const TAB_BAR_PATHS = new Set([
  "/pages/index/index",
  "/pages/workflow/list",
  "/pages/crm/customers",
  "/pages/contact/index",
  "/pages/profile/profile"
]);

const LUCIDE_TO_APP_ICON: Record<string, string> = {
  stamp: "workflow",
  workflow: "workflow",
  gitbranch: "workflow",
  users: "users",
  usersround: "users",
  userfilled: "users",
  contact: "contacts",
  contacts: "contacts",
  user: "user",
  userplus: "user-plus",
  building: "building",
  building2: "building",
  officebuilding: "building",
  home: "building",
  clock: "clock",
  calendarclock: "clock",
  calendar: "calendar",
  wallet: "wallet",
  coins: "wallet",
  coin: "wallet",
  sparkles: "flash",
  zap: "flash",
  flash: "flash",
  cpu: "cpu",
  bell: "bell",
  notify: "bell",
  package: "box",
  box: "box",
  warehouse: "inventory",
  inventory: "inventory",
  clipboardedit: "edit",
  edit: "edit",
  clipboard: "clipboard",
  filecheck2: "clipboard",
  notebookpen: "workflow",
  notebook: "workflow",
  download: "download",
  search: "search",
  mappin: "locate",
  location: "locate",
  locate: "locate",
  scan: "scan",
  barchart3: "chart",
  dataanalysis: "chart",
  trendingup: "chart",
  chart: "chart",
  headset: "chat",
  service: "chat",
  messagecircle: "chat",
  chat: "chat",
  settings: "settings",
  setting: "settings",
  shield: "shield",
  layoutgrid: "grid",
  code2: "grid",
  grid: "grid",
  visit: "visit"
};

export function mapMobileIconName(icon?: string, fallback = "grid"): string {
  const key = (icon || "").trim().toLowerCase();
  if (!key) return fallback;
  return LUCIDE_TO_APP_ICON[key] ?? fallback;
}

export function parseMobileMeta(metaJson?: string): ParsedMobileMeta {
  const fallback: ParsedMobileMeta = {
    mobileShortcut: false,
    mobileShortcutLabel: "",
    mobileTone: "icon-blue",
    mobileIcon: "",
    mobileCategory: "platform"
  };
  if (!metaJson) return fallback;
  try {
    const parsed = JSON.parse(metaJson) as Record<string, unknown>;
    return {
      mobileShortcut: Boolean(parsed.mobileShortcut),
      mobileShortcutLabel: typeof parsed.mobileShortcutLabel === "string" ? parsed.mobileShortcutLabel.trim() : "",
      mobileTone: typeof parsed.mobileTone === "string" && parsed.mobileTone ? parsed.mobileTone : "icon-blue",
      mobileIcon: typeof parsed.mobileIcon === "string" ? parsed.mobileIcon.trim() : "",
      mobileCategory:
        typeof parsed.mobileCategory === "string" && parsed.mobileCategory ? parsed.mobileCategory : "platform",
      reDomain: typeof parsed.reDomain === "string" ? parsed.reDomain.trim() : undefined,
      rePage: typeof parsed.rePage === "string" ? parsed.rePage.trim() : undefined
    };
  } catch {
    return fallback;
  }
}

export async function fetchCurrentMobileMenus(): Promise<MobileMenuRow[]> {
  const space = currentMobileWorkspace();
  if (space?.kind === "PERSONAL" || space?.kind === "TEAM") {
    // These provisioned spaces only receive explicitly granted PC estate
    // pages. Convert them with the native route catalog in re-navigation.
    const list = await request<MobileMenuRow[]>({
      url: "/api/iam/menus/current", params: { clientType: "PC" }, silent: true
    });
    return list.filter((item) => item.appCode === "real_estate" && item.routePath?.startsWith("/apps/real_estate/"));
  }
  const rows = await request<MobileMenuRow[]>({
    url: "/api/iam/menus/current",
    params: { clientType: "MOBILE" },
    silent: true
  });
  if (!Array.isArray(rows)) return [];
  if (space?.kind === "PLATFORM") return rows.filter((item) =>
    item.appCode !== "real_estate" && parseMobileMeta(item.metaJson).mobileCategory !== "estate" &&
    !item.routePath?.includes("/pages/real-estate/"));
  return rows;
}

export function buildMobileWorkbenchModel(rows: MobileMenuRow[]): {
  shortcuts: MobileHubApp[];
  platformApps: MobileHubApp[];
  platformGroups: MobileMenuGroup[];
  allApps: MobileHubApp[];
  allGroups: MobileMenuGroup[];
} {
  const active = rows
    .filter((m) => m.status === "ENABLED" && m.visible)
    .sort((a, b) => (a.sortNo ?? 0) - (b.sortNo ?? 0) || a.id - b.id);

  const dirById = new Map<number, MobileMenuRow>();
  for (const row of active) {
    if (row.menuType === "DIRECTORY") dirById.set(row.id, row);
  }

  const pages = active.filter((m) => m.menuType === "MENU" || m.menuType === "LINK");
  const allApps: MobileHubApp[] = pages
    .filter((m) => Boolean((m.routePath || "").trim()))
    .map((m) => {
      const meta = parseMobileMeta(m.metaJson);
      const parentDir = dirById.get(m.parentId || 0);
      const parentMeta = parentDir ? parseMobileMeta(parentDir.metaJson) : null;
      const icon = meta.mobileIcon
        ? mapMobileIconName(meta.mobileIcon, mapMobileIconName(m.icon, "grid"))
        : mapMobileIconName(m.icon, parentMeta?.mobileIcon ? mapMobileIconName(parentMeta.mobileIcon, "grid") : "grid");
      const tone = meta.mobileTone || parentMeta?.mobileTone || "icon-blue";
      const category = meta.mobileCategory || parentMeta?.mobileCategory || "platform";
      return {
        id: m.menuCode || `mob-${m.id}`,
        menuId: m.id,
        menuCode: m.menuCode,
        parentId: m.parentId || 0,
        appCode: (m.appCode || "platform").trim(),
        label: m.menuName,
        shortcutLabel: meta.mobileShortcutLabel || m.menuName,
        icon,
        tone,
        url: (m.routePath || "").trim(),
        category,
        shortcut: meta.mobileShortcut,
        isLink: m.menuType === "LINK" || /^https?:\/\//i.test((m.routePath || "").trim()),
        sortNo: m.sortNo ?? 0,
        reDomain: meta.reDomain,
        rePage: meta.rePage
      };
    });

  const appsByParent = new Map<number, MobileHubApp[]>();
  for (const app of allApps) {
    const list = appsByParent.get(app.parentId) ?? [];
    list.push(app);
    appsByParent.set(app.parentId, list);
  }

  const allGroups: MobileMenuGroup[] = [];
  for (const dir of active) {
    if (dir.menuType !== "DIRECTORY") continue;
    const items = appsByParent.get(dir.id) ?? [];
    if (items.length === 0) continue;
    const meta = parseMobileMeta(dir.metaJson);
    allGroups.push({
      id: dir.id,
      key: meta.reDomain || dir.menuCode,
      menuCode: dir.menuCode,
      appCode: (dir.appCode || "platform").trim(),
      label: dir.menuName,
      icon: meta.mobileIcon ? mapMobileIconName(meta.mobileIcon, "grid") : mapMobileIconName(dir.icon, "grid"),
      tone: meta.mobileTone || "icon-blue",
      category: meta.mobileCategory || "platform",
      sortNo: dir.sortNo ?? 0,
      items
    });
  }

  const ungrouped = appsByParent.get(0) ?? [];
  if (ungrouped.length > 0) {
    allGroups.push({
      id: 0,
      key: "ungrouped",
      menuCode: "mob_grp_ungrouped",
      appCode: "platform",
      label: "扩展应用",
      icon: "grid",
      tone: "icon-blue",
      category: "platform",
      sortNo: 999,
      items: ungrouped
    });
  }

  const isEstateApp = (app: MobileHubApp) =>
    app.appCode === "real_estate" || app.category === "estate" || Boolean(app.reDomain);

  const shortcuts = allApps.filter((a) => a.shortcut);
  const platformApps = allApps.filter((a) => !isEstateApp(a));
  const platformGroups = allGroups.filter(
    (g) => g.appCode !== "real_estate" && g.category !== "estate"
  );

  return { shortcuts, platformApps, platformGroups, allApps, allGroups };
}

export function openMobileMenuRoute(url: string, isLink?: boolean): void {
  const target = (url || "").trim();
  if (!target) return;

  if (isLink || /^https?:\/\//i.test(target)) {
    if (process.env.TARO_ENV === "h5" && typeof window !== "undefined") {
      window.open(target, "_blank", "noopener,noreferrer");
      return;
    }
    void Taro.setClipboardData({ data: target }).then(() => {
      void Taro.showToast({ title: "链接已复制，请在浏览器打开", icon: "none" });
    });
    return;
  }

  const basePath = target.split("?")[0];
  if (TAB_BAR_PATHS.has(basePath)) {
    void Taro.switchTab({ url: basePath });
  } else {
    void Taro.navigateTo({ url: target });
  }
}
