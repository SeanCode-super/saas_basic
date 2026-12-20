import type { IamMenuRow, MenuClientType } from "@saas-basics/core-sdk/api/iam";

export type MobileToneKey =
  | "icon-blue"
  | "icon-indigo"
  | "icon-emerald"
  | "icon-amber"
  | "icon-purple"
  | "icon-cyan"
  | "icon-rose"
  | "icon-slate";

export interface MobileMenuMeta {
  mobileShortcut: boolean;
  mobileShortcutLabel: string;
  mobileTone: MobileToneKey;
  mobileIcon: string;
  mobileCategory: string;
}

export interface MobileToneSpec {
  value: MobileToneKey;
  label: string;
  bgClass: string;
  textClass: string;
  swatchHex: string;
}

export const MOBILE_TONE_OPTIONS: MobileToneSpec[] = [
  { value: "icon-blue", label: "天枢蓝", bgClass: "bg-blue-50", textClass: "text-blue-600", swatchHex: "#2563eb" },
  { value: "icon-indigo", label: "靛青蓝", bgClass: "bg-indigo-50", textClass: "text-indigo-600", swatchHex: "#4f46e5" },
  { value: "icon-emerald", label: "翡翠绿", bgClass: "bg-emerald-50", textClass: "text-emerald-600", swatchHex: "#059669" },
  { value: "icon-amber", label: "琥珀橙", bgClass: "bg-amber-50", textClass: "text-amber-600", swatchHex: "#d97706" },
  { value: "icon-purple", label: "星云紫", bgClass: "bg-purple-50", textClass: "text-purple-600", swatchHex: "#7c3aed" },
  { value: "icon-cyan", label: "湖水青", bgClass: "bg-cyan-50", textClass: "text-cyan-600", swatchHex: "#0891b2" },
  { value: "icon-rose", label: "珊瑚红", bgClass: "bg-rose-50", textClass: "text-rose-600", swatchHex: "#e11d48" },
  { value: "icon-slate", label: "沉稳灰", bgClass: "bg-slate-100", textClass: "text-slate-600", swatchHex: "#475569" }
];

export interface MobileRoutePreset {
  label: string;
  value: string;
  group: string;
}

export const MOBILE_ROUTE_PRESETS: MobileRoutePreset[] = [
  { group: "核心底部页", label: "待办审批 (/pages/workflow/list)", value: "/pages/workflow/list" },
  { group: "核心底部页", label: "客户公海 (/pages/crm/customers)", value: "/pages/crm/customers" },
  { group: "核心底部页", label: "企业通讯录 (/pages/contact/index)", value: "/pages/contact/index" },
  { group: "核心底部页", label: "个人中心 (/pages/profile/profile)", value: "/pages/profile/profile" },
  { group: "平台服务", label: "发起新审批 (/pages/workflow/apply)", value: "/pages/workflow/apply" },
  { group: "平台服务", label: "外勤拜访录入 (/pages/crm/follow-up)", value: "/pages/crm/follow-up" },
  { group: "平台服务", label: "智能仓储库存 (/pages/erp/inventory)", value: "/pages/erp/inventory" },
  { group: "平台服务", label: "AI 查数助手 (/pages/ai/index)", value: "/pages/ai/index" },
  { group: "平台服务", label: "导出与下载中心 (/pages/ai/index?tab=exports)", value: "/pages/ai/index?tab=exports" },
  { group: "平台服务", label: "消息公告中心 (/pages/notify/index)", value: "/pages/notify/index" },
  { group: "平台服务", label: "动态业务表单 (/pages/dynamic/records)", value: "/pages/dynamic/records" },
  { group: "扩展应用", label: "行业扩展应用容器 (/pages/industry/app)", value: "/pages/industry/app" }
];

const LUCIDE_TO_MOBILE_ICON: Record<string, string> = {
  stamp: "workflow",
  workflow: "workflow",
  gitbranch: "workflow",
  users: "users",
  usersround: "users",
  userfilled: "users",
  contact: "contacts",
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
  cpu: "cpu",
  bell: "bell",
  package: "box",
  warehouse: "inventory",
  box: "box",
  clipboardedit: "edit",
  clipboard: "clipboard",
  filecheck2: "clipboard",
  notebookpen: "workflow",
  notebook: "workflow",
  download: "download",
  search: "search",
  mappin: "locate",
  location: "locate",
  scan: "scan",
  barchart3: "chart",
  dataanalysis: "chart",
  trendingup: "chart",
  headset: "chat",
  service: "chat",
  messagecircle: "chat",
  settings: "settings",
  setting: "settings",
  shield: "shield",
  layoutgrid: "grid",
  code2: "grid"
};

export function inferMobileIconFromLucide(iconName?: string): string {
  const key = (iconName || "").trim().toLowerCase();
  if (!key) return "grid";
  return LUCIDE_TO_MOBILE_ICON[key] ?? "grid";
}

export function resolveClientType(row?: Pick<IamMenuRow, "clientType"> | null): MenuClientType {
  return (row?.clientType || "PC").toUpperCase() === "MOBILE" ? "MOBILE" : "PC";
}

export function getMobileToneSpec(tone?: string): MobileToneSpec {
  return MOBILE_TONE_OPTIONS.find((item) => item.value === tone) ?? MOBILE_TONE_OPTIONS[0];
}

export function parseMobileMenuMeta(metaJson?: string): MobileMenuMeta {
  const fallback: MobileMenuMeta = {
    mobileShortcut: false,
    mobileShortcutLabel: "",
    mobileTone: "icon-blue",
    mobileIcon: "grid",
    mobileCategory: "platform"
  };
  if (!metaJson) return fallback;
  try {
    const parsed = JSON.parse(metaJson) as Record<string, unknown>;
    const tone = typeof parsed.mobileTone === "string" ? parsed.mobileTone : "icon-blue";
    const validTone = MOBILE_TONE_OPTIONS.some((t) => t.value === tone)
      ? (tone as MobileToneKey)
      : "icon-blue";
    return {
      mobileShortcut: Boolean(parsed.mobileShortcut),
      mobileShortcutLabel: typeof parsed.mobileShortcutLabel === "string" ? parsed.mobileShortcutLabel : "",
      mobileTone: validTone,
      mobileIcon: typeof parsed.mobileIcon === "string" && parsed.mobileIcon ? parsed.mobileIcon : "grid",
      mobileCategory: typeof parsed.mobileCategory === "string" && parsed.mobileCategory ? parsed.mobileCategory : "platform"
    };
  } catch {
    return fallback;
  }
}

export function mergeMobileMenuMeta(
  rawMetaJson: string,
  next: Partial<MobileMenuMeta>,
  fallbackIcon?: string
): string | undefined {
  let obj: Record<string, unknown> = {};
  if (rawMetaJson.trim()) {
    try {
      const parsed = JSON.parse(rawMetaJson) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        obj = { ...(parsed as Record<string, unknown>) };
      }
    } catch {
      return rawMetaJson.trim();
    }
  }
  if (next.mobileShortcut !== undefined) {
    obj.mobileShortcut = next.mobileShortcut;
  }
  if (next.mobileShortcutLabel !== undefined) {
    const trimmed = next.mobileShortcutLabel.trim();
    if (trimmed) obj.mobileShortcutLabel = trimmed;
    else delete obj.mobileShortcutLabel;
  }
  if (next.mobileTone !== undefined) {
    obj.mobileTone = next.mobileTone;
  }
  if (next.mobileCategory !== undefined) {
    obj.mobileCategory = next.mobileCategory || "platform";
  }
  const resolvedMobileIcon =
    next.mobileIcon && next.mobileIcon.trim()
      ? next.mobileIcon.trim()
      : inferMobileIconFromLucide(fallbackIcon);
  obj.mobileIcon = resolvedMobileIcon;

  return Object.keys(obj).length > 0 ? JSON.stringify(obj) : undefined;
}
