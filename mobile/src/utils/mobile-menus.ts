import Taro from "@tarojs/taro";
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
  iconColor: string;
  url: string;
  category: string;
  shortcut: boolean;
  isLink: boolean;
  sortNo: number;
}

const TAB_BAR_PATHS = new Set([
  "/pages/index/index",
  "/pages/workflow/list",
  "/pages/crm/customers",
  "/pages/contact/index",
  "/pages/profile/profile"
]);

const TONE_COLOR_MAP: Record<string, string> = {
  "icon-blue": "#2563eb",
  "icon-indigo": "#4f46e5",
  "icon-emerald": "#059669",
  "icon-amber": "#d97706",
  "icon-purple": "#7c3aed",
  "icon-cyan": "#0891b2",
  "icon-rose": "#e11d48",
  "icon-slate": "#475569"
};

const LUCIDE_TO_APP_ICON: Record<string, string> = {
  stamp: "workflow",
  workflow: "workflow",
  gitbranch: "workflow",
  users: "users",
  usersround: "users",
  contact: "contacts",
  contacts: "contacts",
  user: "user",
  building: "building",
  building2: "building",
  clock: "clock",
  calendar: "calendar",
  wallet: "wallet",
  sparkles: "flash",
  zap: "flash",
  flash: "flash",
  bell: "bell",
  package: "box",
  box: "box",
  warehouse: "inventory",
  clipboardedit: "edit",
  edit: "edit",
  clipboard: "clipboard",
  download: "download",
  search: "search",
  scan: "scan",
  barchart3: "chart",
  chart: "chart",
  settings: "settings",
  shield: "shield",
  layoutgrid: "grid",
  code2: "grid",
  grid: "grid"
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
        typeof parsed.mobileCategory === "string" && parsed.mobileCategory ? parsed.mobileCategory : "platform"
    };
  } catch {
    return fallback;
  }
}

export async function fetchCurrentMobileMenus(): Promise<MobileMenuRow[]> {
  const rows = await request<MobileMenuRow[]>({
    url: "/api/iam/menus/current",
    params: { clientType: "MOBILE" },
    silent: true
  });
  return Array.isArray(rows) ? rows : [];
}

export function buildMobileHubApps(rows: MobileMenuRow[]): MobileHubApp[] {
  const active = rows
    .filter((m) => m.status === "ENABLED" && m.visible && (m.menuType === "MENU" || m.menuType === "LINK"))
    .sort((a, b) => (a.sortNo ?? 0) - (b.sortNo ?? 0) || a.id - b.id);

  return active
    .filter((m) => Boolean((m.routePath || "").trim()))
    .map((m) => {
      const meta = parseMobileMeta(m.metaJson);
      const tone = meta.mobileTone || "icon-blue";
      const icon = meta.mobileIcon
        ? mapMobileIconName(meta.mobileIcon, mapMobileIconName(m.icon, "grid"))
        : mapMobileIconName(m.icon, "grid");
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
        iconColor: TONE_COLOR_MAP[tone] ?? "#2563eb",
        url: (m.routePath || "").trim(),
        category: meta.mobileCategory || "platform",
        shortcut: meta.mobileShortcut,
        isLink: m.menuType === "LINK" || /^https?:\/\//i.test((m.routePath || "").trim()),
        sortNo: m.sortNo ?? 0
      };
    });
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
