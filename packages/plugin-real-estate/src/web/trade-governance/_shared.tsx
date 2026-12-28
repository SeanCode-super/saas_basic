import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { create } from "zustand";
import * as echarts from "echarts";
import type { ECharts, EChartsOption } from "echarts";
import { extractApiErrorMessage, getAuthBridge, queryKeys } from "@saas-basics/core-sdk";
import { fetchCurrentUser, type AuthCurrentUser } from "@saas-basics/core-sdk/api/auth";
import { fetchCurrentIamMenus, type IamMenuRow } from "@saas-basics/core-sdk/api/iam";
import {
  Button,
  Input,
  ModalDialog,
  Select,
  Textarea,
  cn
} from "@saas-basics/ui";
import {
  listReOpportunities,
  listReProjects,
  listReTeamUsers,
  type ReOpportunitySummary,
  type ReProjectRow,
  type ReTeamUser
} from "../../api";
import { getEstatePage } from "../../navigation";
import { useRePaneRoute } from "../RePaneRouteContext";

export type RePendingIntent =
  | { type: "SCHEDULE_VISIT"; opportunityId: number; projectCode?: string; unitLabel?: string }
  | { type: "CREATE_QUOTE"; opportunityId: number; projectId?: number; unitId?: number }
  | { type: "RECORD_RECEIPT"; orderId: number; projectId?: number }
  | { type: "CREATE_TICKET"; orderId: number; projectId?: number }
  | { type: "CREATE_REFERRAL"; salutation?: string; mobile?: string }
  | null;

interface MatchDraft {
  unitIds: number[];
  projectId?: number;
  maxBudget?: number;
  layoutKeyword?: string;
  productType?: string;
  minArea?: number;
  maxArea?: number;
  orientation?: string;
  floorBand?: string;
}

interface TradeGovernanceStoreState {
  matchDraft: MatchDraft;
  updateMatch: (oppId: number, patch: Partial<MatchDraft>) => void;
  opportunities: ReOpportunitySummary[];
  projects: ReProjectRow[];
  teamUsers: ReTeamUser[];
  selectedProjectId?: number;
  selectedOpportunityId?: number;
  selectedOrderId?: number;
  pendingIntent: RePendingIntent;
  setSelectedProjectId: (id?: number) => void;
  setSelectedOpportunityId: (id?: number) => void;
  setSelectedOrderId: (id?: number) => void;
  setPendingIntent: (intent: RePendingIntent) => void;
  consumeIntent: <T extends NonNullable<RePendingIntent>["type"]>(
    type: T
  ) => Extract<NonNullable<RePendingIntent>, { type: T }> | null;
  ensureOpportunities: (force?: boolean) => Promise<ReOpportunitySummary[]>;
  ensureProjects: (force?: boolean) => Promise<ReProjectRow[]>;
  ensureTeamUsers: (force?: boolean) => Promise<ReTeamUser[]>;
}

export const useTradeGovernanceStore = create<TradeGovernanceStoreState>((set, get) => ({
  opportunities: [],
  projects: [],
  teamUsers: [],
  selectedProjectId: undefined,
  selectedOpportunityId: undefined,
  selectedOrderId: undefined,
  pendingIntent: null,

  setSelectedProjectId: (id) => set({ selectedProjectId: id }),
  matchDraft: { unitIds: [] },
  updateMatch: (oppId, patch) => set((s) => s.selectedOpportunityId === oppId
    ? { matchDraft: { ...s.matchDraft, ...patch } } : s),
  setSelectedOpportunityId: (id) => set((s) => s.selectedOpportunityId === id
    ? s : { selectedOpportunityId: id, matchDraft: { unitIds: [] } }),
  setSelectedOrderId: (id) => set({ selectedOrderId: id }),
  setPendingIntent: (intent) => set({ pendingIntent: intent }),

  consumeIntent: (type) => {
    const current = get().pendingIntent;
    if (current && current.type === type) {
      set({ pendingIntent: null });
      return current as Extract<NonNullable<RePendingIntent>, { type: typeof type }>;
    }
    return null;
  },

  ensureOpportunities: async (force = false) => {
    const existing = get().opportunities;
    if (!force && existing.length > 0) return existing;
    const rows = await listReOpportunities({ page: 1, size: 100 });
    set({ opportunities: rows });
    return rows;
  },

  ensureProjects: async (force = false) => {
    const existing = get().projects;
    if (!force && existing.length > 0) return existing;
    const rows = await listReProjects(true);
    set({ projects: rows });
    return rows;
  },

  ensureTeamUsers: async (force = false) => {
    const existing = get().teamUsers;
    if (!force && existing.length > 0) return existing;
    const rows = await listReTeamUsers();
    set({ teamUsers: rows });
    return rows;
  }
}));

export function tradeId(value: unknown): number | undefined {
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : undefined;
}

export function localDay(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function localMonth(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

export function errMsg(err: unknown, fallback: string): string {
  return extractApiErrorMessage(err, fallback);
}

export function useCurrentAuth() {
  const hasToken = Boolean(getAuthBridge().getAccessToken());
  const userQ = useQuery<AuthCurrentUser | null>({
    queryKey: queryKeys.auth.currentUser(),
    queryFn: async () => {
      try {
        return await fetchCurrentUser();
      } catch {
        return null;
      }
    },
    enabled: hasToken,
    staleTime: 5 * 60_000,
    retry: false
  });

  const menusQ = useQuery<IamMenuRow[]>({
    queryKey: queryKeys.menus.current(),
    queryFn: async () => {
      try {
        return await fetchCurrentIamMenus();
      } catch {
        return [];
      }
    },
    enabled: hasToken,
    staleTime: 5 * 60_000,
    retry: false
  });

  const user = userQ.data ?? null;
  const menus = menusQ.data ?? [];

  const hasPermission = useCallback(
    (code: string): boolean => {
      if (!user) return false;
      const perms = user.permissions || [];
      const buttons = user.buttonPermissions || [];
      if (perms.includes("*") || perms.includes("ROLE_ADMIN") || perms.includes("*:*:*")) return true;
      return perms.includes(code) || buttons.includes(code);
    },
    [user]
  );

  const hasMenuPath = useCallback(
    (routePath: string): boolean => {
      if (!menus.length) return true;
      return menus.some(
        (m) => m.visible && m.appCode === "real_estate" && m.menuType === "MENU" && m.routePath === routePath
      );
    },
    [menus]
  );

  const hasFeature = useCallback(
    (code: string): boolean => {
      if (!user) return false;
      return (user.featureFlags || []).includes(code);
    },
    [user]
  );

  return { user, menus, hasPermission, hasMenuPath, hasFeature };
}

export function useRePageAccess() {
  const { hasPermission, hasMenuPath } = useCurrentAuth();
  return useCallback(
    (handle: string): boolean => {
      const [domain, page] = handle.split("/");
      const definition = getEstatePage(domain, page);
      if (!definition) return false;
      return hasPermission("biz_real_estate:" + definition.action) && hasMenuPath("/apps/real_estate/" + handle);
    },
    [hasPermission, hasMenuPath]
  );
}

export function useReWorkPage() {
  const paneRoute = useRePaneRoute();
  const location = useLocation();
  const params = useParams<{ domain?: string; page?: string; recordId?: string }>();
  const [liveSearchParams] = useSearchParams();

  const searchParams = useMemo(
    () => (paneRoute ? new URLSearchParams(paneRoute.search) : liveSearchParams),
    [paneRoute, liveSearchParams]
  );

  if (paneRoute) {
    return {
      location: { ...location, pathname: paneRoute.pathname, search: paneRoute.search },
      searchParams,
      domain: paneRoute.domain,
      page: paneRoute.page,
      handle: paneRoute.handle,
      pageLabel: paneRoute.pageLabel,
      recordId: paneRoute.recordId,
      isActive: paneRoute.isActive
    };
  }

  const pathMatch = /^\/apps\/real_estate\/([^/]+)(?:\/([^/]+))?(?:\/(\d+))?/.exec(location.pathname);
  const domain = params.domain || pathMatch?.[1] || "";
  const page = params.page || pathMatch?.[2] || "";
  const handle = domain && page ? `${domain}/${page}` : "";
  const rawRecordId = params.recordId || pathMatch?.[3] || liveSearchParams.get("recordId") || "";
  const recordId = tradeId(rawRecordId);
  const pageLabel = getEstatePage(domain, page)?.label || "";

  return {
    location,
    searchParams: liveSearchParams,
    domain,
    page,
    handle,
    pageLabel,
    recordId,
    isActive: true
  };
}

export function useReTradeNavigation() {
  const navigate = useNavigate();
  const { searchParams, handle, recordId } = useReWorkPage();
  const allowed = useRePageAccess();

  const origin = useMemo(() => {
    const from = String(searchParams.get("from") || "");
    return /^(contracts|onsite)\/[a-z]+$/.test(from) && allowed(from) ? from : "";
  }, [searchParams, allowed]);

  const go = useCallback(
    (
      target: string,
      id?: number,
      context: { projectId?: number; opportunityId?: number; unitId?: number; newQuote?: string; batch?: string } = {}
    ) => {
      if (!allowed(target)) return;
      const qs = new URLSearchParams();
      if (context.projectId) qs.set("projectId", String(context.projectId));
      if (context.opportunityId) qs.set("opportunityId", String(context.opportunityId));
      if (context.unitId) qs.set("unitId", String(context.unitId));
      if (context.newQuote) qs.set("newQuote", context.newQuote);
      if (context.batch) qs.set("batch", context.batch);
      if (handle) qs.set("from", handle);
      if (recordId) qs.set("fromId", String(recordId));
      const search = qs.toString();
      navigate(`/apps/real_estate/${target}${id ? `/${id}` : ""}${search ? `?${search}` : ""}`);
    },
    [allowed, handle, navigate, recordId]
  );

  const back = useCallback(() => {
    if (!origin) return;
    const fromId = tradeId(searchParams.get("fromId"));
    const qs = new URLSearchParams();
    const pid = tradeId(searchParams.get("projectId"));
    const oid = tradeId(searchParams.get("opportunityId"));
    if (pid) qs.set("projectId", String(pid));
    if (oid) qs.set("opportunityId", String(oid));
    const search = qs.toString();
    navigate(`/apps/real_estate/${origin}${fromId ? `/${fromId}` : ""}${search ? `?${search}` : ""}`);
  }, [navigate, origin, searchParams]);

  const savedRecord = useCallback(
    (id: number, projectId: number, opportunityId: number) => {
      const qs = new URLSearchParams(searchParams);
      qs.set("projectId", String(projectId));
      qs.set("opportunityId", String(opportunityId));
      qs.delete("newQuote");
      qs.delete("unitId");
      if (!handle) return;
      navigate(`/apps/real_estate/${handle}/${id}?${qs.toString()}`, { replace: true });
    },
    [handle, navigate, searchParams]
  );

  return { go, allowed, origin, back, savedRecord };
}

export function useClientPagination<T>(rows: T[], defaultSize = 20) {
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(defaultSize);
  const total = rows.length;

  useEffect(() => {
    const maxPage = Math.max(1, Math.ceil(total / Math.max(1, size)));
    if (page > maxPage) setPage(maxPage);
  }, [total, size, page]);

  const pagedRows = useMemo(() => {
    const start = (page - 1) * size;
    return rows.slice(start, start + size);
  }, [rows, page, size]);

  const reset = useCallback(() => setPage(1), []);

  return { page, setPage, size, setSize, total, pagedRows, reset };
}

export interface ReTablePagerProps {
  total: number;
  page: number;
  size: number;
  pageSizes?: number[];
  hideWhenEmpty?: boolean;
  onPageChange: (page: number) => void;
  onSizeChange?: (size: number) => void;
}

export function ReTablePager({
  total,
  page,
  size,
  pageSizes = [10, 20, 50, 100],
  hideWhenEmpty = true,
  onPageChange,
  onSizeChange
}: ReTablePagerProps) {
  if (hideWhenEmpty && total <= 0) return null;
  const maxPage = Math.max(1, Math.ceil(total / Math.max(1, size)));

  return (
    <div className="mt-2 flex flex-wrap items-center justify-end gap-2 border-t border-line-subtle pt-3 text-xs text-fg-muted">
      <span>共 {total} 条</span>
      {onSizeChange && (
        <Select
          size="sm"
          className="w-[96px]"
          value={String(size)}
          onValueChange={(v) => {
            onSizeChange(Number(v));
            onPageChange(1);
          }}
          options={pageSizes.map((s) => ({ value: String(s), label: `${s} 条/页` }))}
        />
      )}
      <Button variant="outline" size="xs" disabled={page <= 1} onClick={() => onPageChange(Math.max(1, page - 1))}>
        上一页
      </Button>
      <span className="tabular-nums text-fg-secondary">
        {page} / {maxPage}
      </span>
      <Button variant="outline" size="xs" disabled={page >= maxPage} onClick={() => onPageChange(Math.min(maxPage, page + 1))}>
        下一页
      </Button>
    </div>
  );
}

export interface PromptModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  placeholder?: string;
  initialValue?: string;
  multiline?: boolean;
  required?: boolean;
  confirmLabel?: string;
  danger?: boolean;
  loading?: boolean;
  onConfirm: (value: string) => void | Promise<void>;
}

export function PromptModal({
  open,
  onOpenChange,
  title,
  description,
  placeholder,
  initialValue = "",
  multiline = false,
  required = true,
  confirmLabel = "确认",
  danger = false,
  loading = false,
  onConfirm
}: PromptModalProps) {
  const [val, setVal] = useState(initialValue);
  useEffect(() => {
    if (open) setVal(initialValue);
  }, [open, initialValue]);

  const handleConfirm = async () => {
    if (required && !val.trim()) return;
    await onConfirm(val.trim());
  };

  return (
    <ModalDialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      maxWidth="460px"
      footer={
        <>
          <Button variant="outline" size="sm" disabled={loading} onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button
            variant={danger ? "danger" : "primary"}
            size="sm"
            loading={loading}
            disabled={required && !val.trim()}
            onClick={() => void handleConfirm()}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      {multiline ? (
        <Textarea rows={3} value={val} onChange={(e) => setVal(e.target.value)} placeholder={placeholder} />
      ) : (
        <Input
          value={val}
          onChange={(e) => setVal(e.target.value)}
          placeholder={placeholder}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (!required || val.trim())) void handleConfirm();
          }}
        />
      )}
    </ModalDialog>
  );
}

export function useEChart(option: EChartsOption | null) {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const chartRef = useRef<ECharts | null>(null);
  const ref = useCallback((node: HTMLDivElement | null) => setEl(node), []);

  useEffect(() => {
    if (!el) return;
    const inst = echarts.init(el);
    chartRef.current = inst;
    const ro = new ResizeObserver(() => inst.resize());
    ro.observe(el);
    return () => {
      ro.disconnect();
      inst.dispose();
      chartRef.current = null;
    };
  }, [el]);

  useEffect(() => {
    if (chartRef.current && option) {
      chartRef.current.setOption(option, { notMerge: true });
    }
  }, [option, el]);

  return ref;
}

export function formatDateTimeLocal(value?: string | number | Date | null, withSeconds = true): string {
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
    if (!Number.isNaN(parsed.getTime())) return formatLocalDate(parsed);
  }
  const normalized = raw.replace("T", " ").replace(/\.\d+$/, "");
  return withSeconds ? normalized.slice(0, 19) : normalized.slice(0, 16);
}

export function SectionCardHeader({
  title,
  extra,
  className
}: {
  title: ReactNode;
  extra?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle pb-2.5", className)}>
      <div className="text-[13.5px] font-semibold text-fg">{title}</div>
      {extra && <div className="flex flex-wrap items-center gap-2">{extra}</div>}
    </div>
  );
}

export function DataTableShell({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("overflow-x-auto rounded-lg border border-line-subtle", className)}>
      <table className="w-full border-collapse text-left text-xs">{children}</table>
    </div>
  );
}

export const TH_CLS =
  "whitespace-nowrap border-b border-line-subtle bg-surface-subtle px-3 py-2 font-medium text-fg-secondary";
export const TD_CLS = "border-b border-line-subtle px-3 py-2 text-fg align-middle";

export const SENTINEL_NONE = "__NONE__";
export const SENTINEL_ALL = "__ALL__";

// ============ Display Format & Dept Helpers ============

const ENUM_LABELS: Record<string, string> = {
  COMPANY: "公司",
  DEPARTMENT: "部门",
  STORE: "门店",
  TEAM: "小组",
  GROUP: "集团",
  REGION: "区域",
  PROJECT: "项目",
  USER: "个人",
  PENDING: "待审核",
  APPROVED: "已通过",
  REJECTED: "已驳回",
  DRAFT: "草稿",
  ACTIVE: "生效中",
  PUBLISHED: "已发布",
  ARCHIVED: "已归档",
  OPEN: "待处理",
  RESOLVED: "已处理",
  CLOSED: "已关闭",
  FILING_PROTECTION_DAYS: "报备保护期",
  POOL_RECLAIM_DAYS: "公海自动回收期",
  RESIDENT: "同住长辈",
  PAYER: "出资人",
  DECISION_MAKER: "核心决策人",
  SPOUSE: "配偶",
  PRIMARY: "主联系人",
  BUYER: "主购房人",
  UNKNOWN: "未记录来源",
  ON_CREATE: "建档自动触发",
  ON_UPDATE: "需求变更触发",
  ON_BUDGET_UPDATE: "预算变更触发",
  ON_UNIT_RELEASE: "房源释放触发",
  MANUAL: "手动推盘",
  MANUAL_RECALC: "手动重算"
};

export function formatEnumLabel(value?: string | null, fallback = "-"): string {
  const key = String(value || "").trim().toUpperCase();
  if (!key) return fallback;
  return ENUM_LABELS[key] || String(value);
}

const ENTITY_TABLE_LABELS: Record<string, string> = {
  re_opportunity: "购房客户/机会",
  re_project: "楼盘项目",
  re_unit: "房源台账",
  re_order: "成交订单",
  re_quote: "报价单",
  re_visit: "带看记录",
  re_commission: "佣金台账",
  re_payment: "收退款单",
  re_policy_rule: "规则条款",
  re_approval: "审批单",
  re_oa_request: "OA 申请"
};

export function formatEntityTableName(table?: string | null): string {
  const key = String(table || "").trim().toLowerCase();
  if (!key) return "-";
  return ENTITY_TABLE_LABELS[key] || String(table);
}

export function formatUserDisplay(
  name?: string | null,
  fallbackId?: number | string | null
): string {
  const trimmed = String(name || "").trim();
  if (trimmed) return trimmed;
  if (fallbackId !== undefined && fallbackId !== null && String(fallbackId).trim() !== "") {
    return `用户 #${fallbackId}`;
  }
  return "-";
}

const DEPT_TYPE_LABELS: Record<string, string> = {
  GROUP: "集团",
  COMPANY: "公司",
  REGION: "区域",
  DEPARTMENT: "部门",
  STORE: "门店",
  TEAM: "小组"
};

export function localizeDeptType(value?: string | null): string {
  const key = String(value || "DEPARTMENT").toUpperCase();
  return DEPT_TYPE_LABELS[key] || "部门";
}

export function deptTypeTagTone(
  value?: string | null
): "neutral" | "primary" | "success" | "warning" | "danger" {
  switch (String(value || "").toUpperCase()) {
    case "GROUP":
      return "danger";
    case "COMPANY":
      return "primary";
    case "REGION":
      return "warning";
    case "STORE":
      return "success";
    default:
      return "neutral";
  }
}

// ============ CSV / TSV Legacy Import & Export Helpers ============

export function parseCsvOrTsvMatrix(text: string): string[][] {
  const normalized = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
  if (!normalized) return [];
  const firstLine = normalized.split("\n")[0] || "";
  const delimiter = firstLine.includes("\t") ? "\t" : ",";

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    const next = normalized[i + 1];
    if (inQuotes) {
      if (ch === "\"" && next === "\"") {
        cell += "\"";
        i++;
      } else if (ch === "\"") {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === "\"") {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\n") {
      row.push(cell.trim());
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c !== "")) rows.push(row);
  return rows;
}

export interface ParsedLegacyImportRow {
  customerSalutation?: string;
  customerMobile?: string;
  opportunityTitle?: string;
  projectCode?: string;
  pendingOrderAmount?: number;
  sourceRef?: string;
  ownerUserId?: number;
  opportunityRef?: string;
  opportunityId?: number;
  scheduledAt?: string;
  unitLabel?: string;
  orderNo?: string;
  settlementMonth?: string;
  unit?: {
    buildingCode?: string;
    unitNo?: string;
    roomNo?: string;
    unitLabel?: string;
    layoutText?: string;
    areaSqm?: number;
    totalPrice?: number;
    filedPrice?: number;
    productType?: string;
  };
}

export const legacyTemplates = {
  OPPORTUNITY: ["外部编号", "客户称呼", "手机号", "购房机会标题", "负责人账号ID"],
  UNIT: ["外部编号", "项目编码", "楼栋", "单元", "房号", "显示房号", "产品类型", "户型", "建筑面积", "在售总价", "备案总价"],
  VISIT: ["外部编号", "客户外部编号", "机会ID", "项目编码", "预约时间", "接待顾问ID", "显示房号"],
  COMMISSION_OPENING: ["外部编号", "原成交单号", "项目编码", "受益人账号ID", "结算月", "期初佣金余额"]
};

export type LegacyKind = keyof typeof legacyTemplates;

export function parseLegacyRowsFromTableText(
  text: string,
  kind: LegacyKind = "OPPORTUNITY"
): { rows: ParsedLegacyImportRow[]; errors: string[] } {
  const matrix = parseCsvOrTsvMatrix(text);
  if (matrix.length === 0) return { rows: [], errors: ["内容为空"] };
  const header = matrix[0].map((value) => value.trim());
  if (header.includes("外部编号") || kind !== "OPPORTUNITY") {
    if (!header.includes("外部编号")) {
      return { rows: [], errors: ["请使用本类资料的 CSV 模板并保留表头"] };
    }
    const rows = matrix.slice(1).map((cells) => {
      const get = (name: string) => cells[header.indexOf(name)]?.trim() || undefined;
      const num = (name: string) => {
        const value = get(name);
        return value === undefined ? undefined : Number(value);
      };
      const row: ParsedLegacyImportRow = { sourceRef: get("外部编号"), projectCode: get("项目编码") };
      if (kind === "OPPORTUNITY") {
        Object.assign(row, {
          customerSalutation: get("客户称呼"),
          customerMobile: get("手机号"),
          opportunityTitle: get("购房机会标题"),
          ownerUserId: num("负责人账号ID")
        });
      }
      if (kind === "UNIT") {
        row.unit = {
          buildingCode: get("楼栋"),
          unitNo: get("单元"),
          roomNo: get("房号"),
          unitLabel: get("显示房号"),
          productType: get("产品类型"),
          layoutText: get("户型"),
          areaSqm: num("建筑面积"),
          totalPrice: num("在售总价"),
          filedPrice: num("备案总价")
        };
      }
      if (kind === "VISIT") {
        Object.assign(row, {
          opportunityRef: get("客户外部编号"),
          opportunityId: num("机会ID"),
          scheduledAt: get("预约时间")?.replace(" ", "T"),
          ownerUserId: num("接待顾问ID"),
          unitLabel: get("显示房号")
        });
      }
      if (kind === "COMMISSION_OPENING") {
        Object.assign(row, {
          orderNo: get("原成交单号"),
          ownerUserId: num("受益人账号ID"),
          settlementMonth: get("结算月"),
          pendingOrderAmount: num("期初佣金余额")
        });
      }
      return row;
    });
    return { rows, errors: [] };
  }
  const hasHeader = /称呼|客户|salutation|姓名/i.test(matrix[0][0] || "");
  const dataRows = hasHeader ? matrix.slice(1) : matrix;

  const rows: ParsedLegacyImportRow[] = [];
  const errors: string[] = [];

  dataRows.forEach((cols, idx) => {
    const lineNo = hasHeader ? idx + 2 : idx + 1;
    const customerSalutation = (cols[0] || "").trim();
    const customerMobile = (cols[1] || "").trim() || undefined;
    const opportunityTitle = (cols[2] || "").trim() || undefined;
    const projectCode = (cols[3] || "").trim() || undefined;
    const amountRaw = cols[4] ? Number(cols[4].replace(/[,¥元]/g, "")) : undefined;
    if (!customerSalutation) {
      errors.push(`第 ${lineNo} 行缺少客户称呼`);
      return;
    }
    rows.push({
      customerSalutation,
      customerMobile,
      opportunityTitle,
      projectCode,
      pendingOrderAmount: amountRaw && Number.isFinite(amountRaw) ? amountRaw : undefined
    });
  });
  return { rows, errors };
}

export function downloadCsvFile(
  filename: string,
  headers: string[],
  records: Array<Array<string | number | undefined | null>>
): void {
  const escape = (v: unknown) => {
    const s = v === undefined || v === null ? "" : String(v);
    return /[,"\n\r]/.test(s) ? `"${s.replace(/"/g, "\"\"")}"` : s;
  };
  const lines = [headers.map(escape).join(","), ...records.map((r) => r.map(escape).join(","))];
  const blob = new Blob([`\uFEFF${lines.join("\r\n")}`], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
