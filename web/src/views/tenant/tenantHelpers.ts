import type { StatusBadgeProps } from "@saas-basics/ui";

export type TenantTabKey = "overview" | "ledger" | "packages" | "isolation";

export type IsolationModeCode = "SHARED_SCHEMA" | "SEPARATE_SCHEMA" | "SEPARATE_DB";

export type TenantSpaceCategory = "PERSONAL" | "TEAM" | "COMPANY" | "GROUP" | "PLATFORM";

export function resolveTenantSpaceCategory(row: {
  id?: number;
  tenantCode?: string | null;
  tenantType?: string | null;
  workspaceKind?: string | null;
  isolationMode?: string | null;
}): TenantSpaceCategory {
  const workspaceKind = (row.workspaceKind ?? "").toUpperCase();
  if (workspaceKind === "PERSONAL") return "PERSONAL";
  if (workspaceKind === "TEAM") return "TEAM";
  const tenantType = (row.tenantType ?? "").toUpperCase();
  if (tenantType === "GROUP") return "GROUP";
  if (
    tenantType === "PLATFORM" ||
    row.id === 1 ||
    (row.tenantCode ?? "").toLowerCase() === "platform" ||
    (row.isolationMode ?? "").toUpperCase() === "PLATFORM"
  ) {
    return "PLATFORM";
  }
  return "COMPANY";
}

export function getTenantSpaceCategoryMeta(category: TenantSpaceCategory): {
  label: string;
  tone: StatusBadgeProps["tone"];
} {
  switch (category) {
    case "PERSONAL":
      return { label: "个人版", tone: "primary" };
    case "TEAM":
      return { label: "团队版", tone: "success" };
    case "GROUP":
      return { label: "集团版", tone: "warning" };
    case "PLATFORM":
      return { label: "平台空间", tone: "neutral" };
    default:
      return { label: "公司版", tone: "neutral" };
  }
}

export const TENANT_TAB_PATHS: Record<TenantTabKey, string> = {
  overview: "/tenant/overview",
  ledger: "/tenant/ledger",
  packages: "/tenant/package",
  isolation: "/tenant/isolation"
};

export interface TenantRouteState {
  tab: TenantTabKey;
  isOnboarding: boolean;
  isAppsRoute: boolean;
  openCreateOnMount: boolean;
  initialAppsTenantId?: number;
}

export function resolveTenantRouteState(
  pathname: string,
  search: string,
  forcedSection?: string
): TenantRouteState {
  const params = new URLSearchParams(search);
  const querySection = (params.get("section") ?? params.get("tab") ?? params.get("view") ?? "").toLowerCase();
  const normalizedPath = pathname.replace(/\/+$/, "").toLowerCase();
  const pathTail = normalizedPath.startsWith("/tenant/") ? normalizedPath.slice("/tenant/".length).split("/")[0] : "";
  const rawSection = (forcedSection || pathTail || querySection || "overview").toLowerCase();

  const tenantIdParam = params.get("tenantId");
  const parsedTenantId = tenantIdParam ? Number(tenantIdParam) : NaN;
  const initialAppsTenantId =
    Number.isFinite(parsedTenantId) && parsedTenantId > 0 ? parsedTenantId : undefined;

  const isOnboarding = rawSection === "onboarding";
  const isAppsRoute = rawSection === "apps";
  const openCreateOnMount = params.get("action") === "create";

  if (rawSection === "package" || rawSection === "packages") {
    return { tab: "packages", isOnboarding: false, isAppsRoute: false, openCreateOnMount: false };
  }
  if (rawSection === "isolation") {
    return { tab: "isolation", isOnboarding: false, isAppsRoute: false, openCreateOnMount: false };
  }
  if (rawSection === "ledger" || rawSection === "onboarding" || rawSection === "apps") {
    return {
      tab: "ledger",
      isOnboarding,
      isAppsRoute,
      openCreateOnMount,
      initialAppsTenantId: isAppsRoute ? initialAppsTenantId : undefined
    };
  }
  return { tab: "overview", isOnboarding: false, isAppsRoute: false, openCreateOnMount: false };
}

export function isTenantActive(status?: string | null): boolean {
  const code = (status ?? "").toUpperCase();
  return code === "ACTIVE" || code === "ENABLED" || code === "TRIAL" || code === "EXPIRING";
}

export function getTenantStatusMeta(status?: string | null): {
  label: string;
  tone: StatusBadgeProps["tone"];
} {
  const code = (status ?? "").toUpperCase();
  switch (code) {
    case "ACTIVE":
    case "ENABLED":
      return { label: "正常履约", tone: "success" };
    case "TRIAL":
      return { label: "试用中", tone: "primary" };
    case "EXPIRING":
      return { label: "临期预警", tone: "warning" };
    case "EXPIRED":
      return { label: "已到期", tone: "danger" };
    case "SUSPENDED":
      return { label: "已冻结", tone: "danger" };
    case "DISABLED":
      return { label: "已停用", tone: "neutral" };
    default:
      return { label: status || "未知", tone: "neutral" };
  }
}

export function getBillStatusMeta(status?: string | null): {
  label: string;
  tone: StatusBadgeProps["tone"];
} {
  const code = (status ?? "").toUpperCase();
  switch (code) {
    case "PAID":
    case "SETTLED":
      return { label: "已结清", tone: "success" };
    case "UNPAID":
    case "PENDING":
    case "ISSUED":
      return { label: "待结算", tone: "warning" };
    case "OVERDUE":
      return { label: "已逾期", tone: "danger" };
    case "VOID":
    case "CANCELLED":
      return { label: "已作废", tone: "neutral" };
    default:
      return { label: status || "未知", tone: "neutral" };
  }
}

export interface IsolationModeMeta {
  code: string;
  normalized: IsolationModeCode | "PLATFORM";
  label: string;
  shortLabel: string;
  tone: StatusBadgeProps["tone"];
  boundary: string;
  compliance: string;
  overhead: string;
}

export const ISOLATION_TIERS: ReadonlyArray<IsolationModeMeta> = [
  {
    code: "SHARED_SCHEMA",
    normalized: "SHARED_SCHEMA",
    label: "共享 Schema",
    shortLabel: "行级隔离",
    tone: "primary",
    boundary: "共享 MySQL 实例与表结构，基于 tenant_id SQL AST 强制重写及 Redis 键前缀隔离。",
    compliance: "标准 SaaS 多租户合规",
    overhead: "极低资源成本，弹性秒级开通"
  },
  {
    code: "SEPARATE_SCHEMA",
    normalized: "SEPARATE_SCHEMA",
    label: "独立 Schema",
    shortLabel: "表级隔离",
    tone: "warning",
    boundary: "租户独享独立数据库 Schema 与表空间，避免同表大流量互相干扰，支持独立索引调优。",
    compliance: "政企 / 行业中大型客户合规",
    overhead: "中等连接池开销，需绑定独立 Schema 数据源"
  },
  {
    code: "SEPARATE_DB",
    normalized: "SEPARATE_DB",
    label: "独立数据库",
    shortLabel: "物理独库",
    tone: "danger",
    boundary: "租户独享物理 RDS 数据库实例、连接池与独立备份策略，彻底物理隔离数据落盘。",
    compliance: "金融 / 央国企强监管合规",
    overhead: "高隔离成本，需预注册物理独立数据源"
  }
];

export function normalizeIsolationMode(mode?: string | null): IsolationModeCode | "PLATFORM" {
  const code = (mode ?? "").toUpperCase();
  if (code === "PLATFORM") return "PLATFORM";
  if (code === "SEPARATE_SCHEMA" || code === "ISOLATED_SCHEMA") return "SEPARATE_SCHEMA";
  if (code === "SEPARATE_DB" || code === "DEDICATED_DATABASE") return "SEPARATE_DB";
  return "SHARED_SCHEMA";
}

export function getIsolationModeMeta(mode?: string | null): IsolationModeMeta {
  const normalized = normalizeIsolationMode(mode);
  if (normalized === "PLATFORM") {
    return {
      code: "PLATFORM",
      normalized: "PLATFORM",
      label: "平台底座",
      shortLabel: "根租户",
      tone: "neutral",
      boundary: "平台超级运营空间，负责全局租户元数据、套餐配额与底层基础设施治理。",
      compliance: "平台核心控制面",
      overhead: "系统核心保留实例"
    };
  }
  return ISOLATION_TIERS.find((item) => item.code === normalized) ?? ISOLATION_TIERS[0];
}

export function formatStorageFromMb(mb?: number | null): string {
  if (mb === undefined || mb === null || Number.isNaN(mb)) return "-";
  if (mb >= 1024 * 1024) {
    const tb = mb / (1024 * 1024);
    return `${tb >= 10 ? tb.toFixed(0) : tb.toFixed(1)} TB`;
  }
  if (mb >= 1024) {
    const gb = mb / 1024;
    return `${Number.isInteger(gb) ? gb : gb.toFixed(1)} GB`;
  }
  return `${Math.round(mb)} MB`;
}

export function formatDateOnly(value?: string | null): string {
  if (!value) return "永久有效";
  return value.length >= 10 ? value.slice(0, 10) : value;
}

export function getDefaultExpireDate(daysAhead = 365): string {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export function resolveCurrencySymbol(currency?: string | null): string {
  const code = (currency ?? "CNY").toUpperCase();
  if (code === "USD") return "$";
  if (code === "EUR") return "€";
  return "¥";
}

export interface PackageFeatureOption {
  value: string;
  label: string;
}

export const PACKAGE_FEATURE_OPTIONS: ReadonlyArray<PackageFeatureOption> = [
  { value: "iam", label: "身份权限 (iam)" },
  { value: "system", label: "系统配置 (system)" },
  { value: "workflow", label: "审批工作流 (workflow)" },
  { value: "file", label: "文件存储 (file)" },
  { value: "crm", label: "客户管理 (crm)" },
  { value: "erp", label: "进销存 (erp)" },
  { value: "integration", label: "开放集成与 AI (integration)" },
  { value: "scheduler", label: "任务调度 (scheduler)" },
  { value: "codegen", label: "代码生成 (codegen)" },
  { value: "audit", label: "合规审计 (audit)" },
  { value: "report", label: "报表套打 (report)" },
  { value: "tenant", label: "平台租户治理 (tenant)" }
];

const LEGACY_FEATURE_ALIAS: Record<string, string> = {
  organization: "iam",
  ai_center: "integration",
  report_print: "report",
  "saas.iam.basic": "iam",
  "saas.org.basic": "iam",
  "saas.workflow.basic": "workflow",
  "saas.file.basic": "file",
  "saas.scheduler.basic": "scheduler",
  "saas.audit.basic": "audit",
  "saas.codegen.basic": "codegen",
  "saas.integration.basic": "integration"
};

export function parsePackageFeatureCodes(featureFlagsJson?: string | null): string[] {
  if (!featureFlagsJson) return [];
  const allowed = new Set(PACKAGE_FEATURE_OPTIONS.map((o) => o.value));
  if (featureFlagsJson.includes("*")) {
    return PACKAGE_FEATURE_OPTIONS.map((o) => o.value);
  }
  try {
    const parsed: unknown = JSON.parse(featureFlagsJson);
    if (!Array.isArray(parsed)) return [];
    const normalized = parsed
      .map((entry) => {
        const raw = String(entry).trim();
        return LEGACY_FEATURE_ALIAS[raw] ?? raw;
      })
      .filter((code) => allowed.has(code));
    return Array.from(new Set(normalized));
  } catch {
    return [];
  }
}

export interface PackageCommercialMeta {
  plainRemark: string;
  monthlyPrice?: number;
  aiTokenQuotaWan?: number;
}

const COMMERCIAL_META_REGEX = /\s*\[COMMERCIAL:([^\]]+)\]\s*$/;

export function parsePackageCommercialMeta(remark?: string | null): PackageCommercialMeta {
  const source = remark ?? "";
  const match = COMMERCIAL_META_REGEX.exec(source);
  if (!match) {
    return { plainRemark: source.trim() };
  }
  const plainRemark = source.replace(COMMERCIAL_META_REGEX, "").trim();
  let monthlyPrice: number | undefined;
  let aiTokenQuotaWan: number | undefined;
  for (const part of match[1].split(";")) {
    const [k, v] = part.split("=");
    const num = Number(v);
    if (k === "price" && Number.isFinite(num) && num >= 0) {
      monthlyPrice = num;
    } else if (k === "aiWan" && Number.isFinite(num) && num >= 0) {
      aiTokenQuotaWan = num;
    }
  }
  return { plainRemark, monthlyPrice, aiTokenQuotaWan };
}

export function composePackageCommercialRemark(
  plainRemark: string,
  monthlyPrice?: number,
  aiTokenQuotaWan?: number
): string | undefined {
  const segments: string[] = [];
  if (monthlyPrice !== undefined && Number.isFinite(monthlyPrice) && monthlyPrice >= 0) {
    segments.push(`price=${monthlyPrice}`);
  }
  if (aiTokenQuotaWan !== undefined && Number.isFinite(aiTokenQuotaWan) && aiTokenQuotaWan >= 0) {
    segments.push(`aiWan=${aiTokenQuotaWan}`);
  }
  const cleanRemark = plainRemark.trim();
  if (segments.length === 0) {
    return cleanRemark || undefined;
  }
  const tag = `[COMMERCIAL:${segments.join(";")}]`;
  return cleanRemark ? `${cleanRemark} ${tag}` : tag;
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    const el = document.createElement("textarea");
    el.value = text;
    el.style.position = "fixed";
    el.style.opacity = "0";
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

export const TENANT_QUERY_KEYS = {
  meteringSummary: () => ["tenants", "metering", "summary"] as const,
  bills: () => ["tenants", "billing", "bills"] as const,
  quotas: (tenantId?: number) => ["tenants", "quotas", tenantId ?? 0] as const
};
