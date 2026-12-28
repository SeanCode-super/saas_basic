import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useParams, useSearchParams } from "react-router-dom";
import { create } from "zustand";
import { toast } from "sonner";
import { getAuthBridge } from "@saas-basics/core-sdk";
import type { AuthCurrentUser } from "@saas-basics/core-sdk/api/auth";
import { isSuperAdminSubject, subjectHasPermission } from "@saas-basics/shared-domain";
import { estateDomains, getEstatePage } from "../../navigation";
import { useRePaneRoute } from "../RePaneRouteContext";
import {
  getReMenuBadges,
  listReOpportunities,
  listReProjects,
  listReTeamUsers,
  type ReMenuBadgesResponse,
  type ReOpportunitySummary,
  type ReProjectRow,
  type ReTeamUser
} from "../../api";

const USER_STORAGE_KEY = "sb-current-user";

export function localDay(date = new Date()): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return [date.getFullYear(), month, day].join("-");
}

export function extractErrMsg(error: unknown, fallback: string): string {
  if (!error) return fallback;
  const err = error as { response?: { data?: { message?: string } }; message?: string };
  return err?.response?.data?.message || err?.message || fallback;
}

export async function copyTextWithToast(text: string, label = "内容"): Promise<void> {
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    toast.success(`${label}已复制，可直接发送微信`);
  } catch {
    toast.info(text);
  }
}

export function readStoredAuthUser(): AuthCurrentUser | null {
  const { getWorkspaceContext } = getAuthBridge();
  if (getWorkspaceContext) return getWorkspaceContext()?.user ?? null;
  if (typeof localStorage === "undefined") return null;
  const raw = localStorage.getItem(USER_STORAGE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AuthCurrentUser;
  } catch {
    return null;
  }
}

export function useWorkbenchAuth() {
  const [currentUser, setCurrentUser] = useState<AuthCurrentUser | null>(() => readStoredAuthUser());

  useEffect(() => {
    const sync = () => setCurrentUser(readStoredAuthUser());
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  const hasPermission = useCallback(
    (permissionCode?: string): boolean => {
      if (!permissionCode) return true;
      return subjectHasPermission(currentUser, permissionCode);
    },
    [currentUser]
  );

  const isSuperAdmin = useMemo(() => isSuperAdminSubject(currentUser), [currentUser]);

  const isCompanyAdmin = useMemo(
    () =>
      isSuperAdmin ||
      hasPermission("biz_real_estate:governance"),
    [hasPermission, isSuperAdmin]
  );

  const isTeamManager = useMemo(
    () =>
      isCompanyAdmin ||
      hasPermission("biz_real_estate:manage") ||
      hasPermission("biz_real_estate:assign") ||
      hasPermission("biz_real_estate:lead_dispatch"),
    [hasPermission, isCompanyAdmin]
  );

  const workspace = getAuthBridge().getWorkspaceContext?.();
  const workspaceKind = workspace?.kind;
  const enabledRealEstatePaths = useMemo(() => {
    const { getWorkspaceContext } = getAuthBridge();
    const menus = getWorkspaceContext ? new Set(getWorkspaceContext()?.paths) : null;
    const set = new Set<string>();
    for (const domain of estateDomains) {
      for (const page of domain.pages) {
        const handle = `${domain.key}/${page.key}`;
        if (menus && !menus.has("/apps/real_estate/" + handle)) continue;
        if (!page.action || hasPermission("biz_real_estate:" + page.action)) {
          set.add(handle);
        }
      }
    }
    return set;
  }, [hasPermission]);

  return {
    currentUser,
    hasPermission,
    isSuperAdmin,
    isCompanyAdmin,
    isTeamManager,
    workspaceKind,
    enabledRealEstatePaths
  };
}

export function useReWorkPage() {
  const paneRoute = useRePaneRoute();
  const params = useParams<{ domain?: string; page?: string; recordId?: string }>();
  const location = useLocation();
  const [liveSearchParams] = useSearchParams();
  const { enabledRealEstatePaths } = useWorkbenchAuth();

  const searchParams = useMemo(
    () => (paneRoute ? new URLSearchParams(paneRoute.search) : liveSearchParams),
    [paneRoute, liveSearchParams]
  );

  const resolved = useMemo(() => {
    if (paneRoute) {
      return {
        domain: paneRoute.domain,
        page: paneRoute.page,
        handle: paneRoute.handle,
        recordId: paneRoute.recordId,
        pageLabel: paneRoute.pageLabel,
        isActive: paneRoute.isActive
      };
    }
    const pathMatch = /^\/apps\/real_estate\/([^/]+)\/([^/]+)(?:\/(\d+))?/.exec(location.pathname);
    const domain = String(params.domain || pathMatch?.[1] || "");
    const page = String(params.page || pathMatch?.[2] || "");
    const rawId = Number(params.recordId || pathMatch?.[3]);
    const recordId = Number.isSafeInteger(rawId) && rawId > 0 ? rawId : undefined;
    const handle = domain && page ? `${domain}/${page}` : "";
    const pageLabel = getEstatePage(domain, page)?.label || "";
    return { domain, page, handle, recordId, pageLabel, isActive: true };
  }, [paneRoute, location.pathname, params.domain, params.page, params.recordId]);

  const canVisit = useCallback(
    (targetHandle: string) => enabledRealEstatePaths.has(targetHandle),
    [enabledRealEstatePaths]
  );

  return {
    ...resolved,
    searchParams,
    location: paneRoute
      ? { ...location, pathname: paneRoute.pathname, search: paneRoute.search }
      : location,
    canVisit
  };
}

export async function dispatchReBadgesUpdate(): Promise<ReMenuBadgesResponse | null> {
  if (!getAuthBridge().getAccessToken()) return null;
  try {
    const res = await getReMenuBadges();
    window.dispatchEvent(new CustomEvent("re-badges-updated", { detail: res?.badges || {} }));
    window.dispatchEvent(new CustomEvent("re-refresh-reminders"));
    return res;
  } catch {
    window.dispatchEvent(new CustomEvent("re-refresh-reminders"));
    return null;
  }
}

export type RePendingIntent =
  | { type: "SCHEDULE_VISIT"; opportunityId: number; projectCode?: string; unitLabel?: string }
  | { type: "CREATE_QUOTE"; opportunityId: number; projectId?: number; unitId?: number }
  | { type: "RECORD_RECEIPT"; orderId: number; projectId?: number }
  | { type: "CREATE_TICKET"; orderId: number; projectId?: number }
  | { type: "CREATE_REFERRAL"; salutation?: string; mobile?: string }
  | null;

interface WorkbenchDataState {
  opportunities: ReOpportunitySummary[];
  projects: ReProjectRow[];
  teamUsers: ReTeamUser[];
  selectedProjectId?: number;
  selectedOpportunityId?: number;
  selectedOrderId?: number;
  pendingIntent: RePendingIntent;
  workbenchFilter: {
    viewScope: "MY" | "TEAM";
    calendarMode: "DAY" | "WEEK";
    activeDate: string;
  };
  setSelectedProjectId: (id?: number) => void;
  setSelectedOpportunityId: (id?: number) => void;
  setWorkbenchFilter: (patch: Partial<WorkbenchDataState["workbenchFilter"]>) => void;
  setPendingIntent: (intent: RePendingIntent) => void;
  consumeIntent: <T extends NonNullable<RePendingIntent>["type"]>(
    type: T
  ) => Extract<NonNullable<RePendingIntent>, { type: T }> | null;
  ensureOpportunities: (force?: boolean) => Promise<ReOpportunitySummary[]>;
  ensureProjects: (force?: boolean) => Promise<ReProjectRow[]>;
  ensureTeamUsers: (force?: boolean) => Promise<ReTeamUser[]>;
}

export const useWorkbenchDataStore = create<WorkbenchDataState>((set, get) => ({
  opportunities: [],
  projects: [],
  teamUsers: [],
  selectedProjectId: undefined,
  selectedOpportunityId: undefined,
  selectedOrderId: undefined,
  pendingIntent: null,
  workbenchFilter: {
    viewScope: "MY",
    calendarMode: "DAY",
    activeDate: localDay()
  },

  setSelectedProjectId: (id) => set({ selectedProjectId: id }),
  setSelectedOpportunityId: (id) => set({ selectedOpportunityId: id }),
  setWorkbenchFilter: (patch) =>
    set((s) => ({ workbenchFilter: { ...s.workbenchFilter, ...patch } })),
  setPendingIntent: (intent) => set({ pendingIntent: intent }),

  consumeIntent: (type) => {
    const curr = get().pendingIntent;
    if (curr && curr.type === type) {
      set({ pendingIntent: null });
      return curr as Extract<NonNullable<RePendingIntent>, { type: typeof type }>;
    }
    return null;
  },

  ensureOpportunities: async (force = false) => {
    if (!force && get().opportunities.length > 0) return get().opportunities;
    const list = await listReOpportunities({ page: 1, size: 100 });
    set({ opportunities: list });
    return list;
  },

  ensureProjects: async (force = false) => {
    if (!force && get().projects.length > 0) return get().projects;
    const list = await listReProjects(true);
    set({ projects: list });
    return list;
  },

  ensureTeamUsers: async (force = false) => {
    if (!force && get().teamUsers.length > 0) return get().teamUsers;
    const list = await listReTeamUsers();
    set({ teamUsers: list });
    return list;
  }
}));

// ---------- Display formatting (1:1 faithful port of display-format.ts) ----------

export function formatDisplayDateTime(value?: string | number | Date | null, withSeconds = true): string {
  if (value === undefined || value === null || value === "") return "-";
  const formatLocalDate = (d: Date) => {
    const pad = (n: number) => String(n).padStart(2, "0");
    const base = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    return withSeconds ? `${base}:${pad(d.getSeconds())}` : base;
  };
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? "-" : formatLocalDate(value);
  }
  const raw = String(value).trim();
  if (!raw) return "-";
  if (/(Z|[+-]\d{2}:?\d{2})$/i.test(raw)) {
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) {
      return formatLocalDate(parsed);
    }
  }
  const normalized = raw.replace("T", " ").replace(/\.\d+$/, "");
  return withSeconds ? normalized.slice(0, 19) : normalized.slice(0, 16);
}

const COMMON_ENUM_LABELS: Record<string, string> = {
  ENABLED: "已启用",
  DISABLED: "已停用",
  ACTIVE: "正常",
  INACTIVE: "已停用",
  RUNNING: "运行中",
  STOPPED: "已停止",
  COMPLETED: "已完成",
  SUCCESS: "成功",
  SUCCEEDED: "成功",
  FAILED: "失败",
  ERROR: "异常",
  PENDING: "待处理",
  PROCESSING: "处理中",
  QUEUED: "排队中",
  CANCELLED: "已取消",
  CANCELED: "已取消",
  APPROVED: "已通过",
  REJECTED: "已驳回",
  APPROVING: "审批中",
  DRAFT: "草稿",
  PUBLISHED: "已发布",
  ONLINE: "在线",
  OFFLINE: "离线",
  PASSED: "已通过",
  EXPIRED: "已过期",
  true: "是",
  false: "否",
  REFERRAL: "转介绍",
  ONLINE_AD: "线上推广",
  WALK_IN: "自然到访",
  EXHIBITION: "展会活动",
  PHONE: "电话咨询",
  COLD_CALL: "电话拓展",
  CALL: "电话",
  VISIT: "上门拜访",
  EMAIL: "邮件",
  INVITATION: "邀约",
  APPOINTMENT: "带看",
  HANDOVER: "交接",
  BANK_TRANSFER: "对公转账",
  WECHAT: "微信支付",
  ALIPAY: "支付宝",
  CHANNEL: "渠道报备",
  SELF_DEV: "顾问自拓",
  POOL: "公海认领",
  HIGH: "高风险",
  CRITICAL: "严重风险",
  MEDIUM: "中风险",
  LOW: "低风险",
  FILING_PROTECTION_DAYS: "报备保护期",
  VISIT_PROTECT_DAYS: "带看保护期",
  POOL_RECLAIM_DAYS: "公海回收周期",
  LEAVE: "请假申请",
  EXPENSE: "费用报销",
  URGENT: "紧急",
  NORMAL: "普通",
  ALL: "全部数据",
  SELF: "仅本人数据",
  DEPT: "本部门数据",
  DEPT_AND_SUB: "本部门及下级",
  CUSTOM: "自定义部门",
  CONFLICT_PENDING: "待处理冲突",
  SUBMITTED: "已递交银行",
  BANK_APPROVED: "银行已批贷",
  MORTGAGE_REGISTERED: "已办抵押登记",
  BANK_DISBURSED: "已放款"
};

export function formatEnumLabel(value?: unknown, customMap?: Record<string, string>): string {
  if (value === undefined || value === null || value === "") return "-";
  const raw = String(value).trim();
  if (!raw) return "-";
  if (customMap && customMap[raw] !== undefined) return customMap[raw];
  if (COMMON_ENUM_LABELS[raw] !== undefined) return COMMON_ENUM_LABELS[raw];
  const upper = raw.toUpperCase();
  if (customMap && customMap[upper] !== undefined) return customMap[upper];
  if (COMMON_ENUM_LABELS[upper] !== undefined) return COMMON_ENUM_LABELS[upper];
  return raw;
}

export function formatUserDisplay(value?: string | null): string {
  if (!value) return "-";
  const raw = String(value).trim().replace(/^@/, "");
  const lower = raw.toLowerCase();
  if (lower === "admin") return "系统管理员";
  if (lower === "scheduler") return "定时任务引擎";
  if (lower === "lead_gateway") return "线索接入网关";
  if (lower === "system") return "平台系统";
  return raw;
}
