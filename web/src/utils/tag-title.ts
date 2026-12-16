import { APP_TAXONOMY, resolveSectionMeta } from "@/config/app-taxonomy";
import { matchMenuTrail } from "@/utils/menu-navigation";
import type { MenuNavItem } from "@/stores/modules/menu";

function normalizeQuery(query?: Record<string, unknown>): Record<string, string> {
  if (!query) return {};
  const result: Record<string, string> = {};
  for (const [key, raw] of Object.entries(query)) {
    if (Array.isArray(raw)) {
      if (raw[0] != null) result[key] = String(raw[0]);
    } else if (raw != null && raw !== "") {
      result[key] = String(raw);
    }
  }
  return result;
}

function findMenuMatch(navigation: MenuNavItem[], path: string, query: Record<string, string>) {
  const trail = matchMenuTrail(navigation, path, query);
  return trail.length ? { app: trail[0], section: trail.length > 1 ? trail[trail.length - 1] : undefined } : null;
}

const APP_PATH_PREFIX_ALIAS: Record<string, string> = {
  "server-monitor": "system",
  "ai-copilot": "ai_center",
  "knowledge-base": "ai_center",
  "agent-studio": "ai_center",
  "ai-models": "ai_center",
  "finetune-studio": "ai_center",
  "print-center": "report_print"
};

const GENERIC_SECTION_LABELS = new Set(["总览", "概览", "列表", "配置", "设置", "管理", "日志", "监控"]);

function stripTechParens(label: string): string {
  return label
    .replace(/\s*\((?:NL2SQL|RAG|Agent Studio|CRM|ERP|IAM|SSO)\)\s*/gi, "")
    .trim();
}

export function resolveRouteTagTitle(params: {
  path: string;
  query?: Record<string, unknown>;
  routeTitle?: string;
  navigation?: MenuNavItem[];
}): string {
  const cleanPath = (params.path || "").replace(/\/+$/, "") || "/";
  if (cleanPath === "/dashboard") {
    return "控制台首页";
  }

  const normalizedQuery = normalizeQuery(params.query);
  const queryTab = normalizedQuery.view || normalizedQuery.tab;

  // 1. 优先查模块 Taxonomy（仅在子区名过于泛化时拼接模块简称，保持页签简洁统一）
  const segments = cleanPath.replace(/^\/+/, "").split("/").filter(Boolean);
  const firstSegment = segments[0] || "";
  const candidateAppCode = APP_PATH_PREFIX_ALIAS[firstSegment] || firstSegment;
  const taxonomy = APP_TAXONOMY[candidateAppCode];

  if (taxonomy) {
    const hasSubSection = segments.length > 1 || Boolean(queryTab);
    if (hasSubSection) {
      const secMeta = resolveSectionMeta({
        appCode: candidateAppCode,
        fallbackTitle: params.routeTitle,
        query: normalizedQuery,
        path: cleanPath
      });
      const subLabel = stripTechParens(secMeta.label || "");
      if (subLabel && subLabel !== "控制面" && subLabel !== taxonomy.title) {
        if (GENERIC_SECTION_LABELS.has(subLabel)) {
          return `${taxonomy.badge} · ${subLabel}`;
        }
        return subLabel;
      }
    }
  }

  // 2. 尝试动态菜单树匹配子功能名
  if (params.navigation?.length) {
    const match = findMenuMatch(params.navigation, cleanPath, normalizedQuery);
    if (match?.section?.title) {
      if (cleanPath.startsWith("/apps/real_estate/")) {
        const record = cleanPath.slice(match.section.path.length + 1);
        return /^[1-9]\d*$/.test(record) ? match.section.title + " #" + record : match.section.title;
      }
      const childTitle = stripTechParens(match.section.title);
      if (GENERIC_SECTION_LABELS.has(childTitle)) {
        const parentPrefix = taxonomy?.badge || match.app?.title;
        if (parentPrefix && childTitle !== parentPrefix) {
          return `${parentPrefix} · ${childTitle}`;
        }
      }
      return childTitle;
    }
    if (match?.app?.title) {
      return stripTechParens(match.app.title);
    }
  }

  return stripTechParens(params.routeTitle || "新标签") || "新标签";
}
