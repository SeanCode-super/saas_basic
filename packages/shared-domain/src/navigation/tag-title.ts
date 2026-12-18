import { APP_TAXONOMY, resolveSectionMeta } from "../config/app-taxonomy";

export interface RouteNavNode {
  title: string;
  path?: string;
  query?: Record<string, string>;
  children?: RouteNavNode[];
}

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

function queriesMatch(expected: Record<string, string>, actual: Record<string, string>): boolean {
  const keys = Object.keys(expected);
  if (keys.length === 0) return true;
  return keys.every((key) => actual[key] === expected[key]);
}

function findMenuMatch(
  navigation: RouteNavNode[],
  cleanPath: string,
  actualQuery: Record<string, string>
): { app?: RouteNavNode; section?: RouteNavNode } | null {
  const normalizedTarget = cleanPath.replace(/^(\/apps\/[^/]+\/[^/]+\/[^/]+)\/\d+$/, "$1");

  const walk = (
    nodes: RouteNavNode[],
    rootApp?: RouteNavNode
  ): { app?: RouteNavNode; section?: RouteNavNode } | null => {
    for (const node of nodes) {
      const topApp = rootApp ?? node;
      const nodePath = node.path?.replace(/\/+$/, "") || "";
      if (
        nodePath &&
        (nodePath === cleanPath || nodePath === normalizedTarget) &&
        queriesMatch(node.query || {}, actualQuery)
      ) {
        return rootApp ? { app: topApp, section: node } : { app: node };
      }
      if (node.children?.length) {
        const nested = walk(node.children, topApp);
        if (nested) return nested;
      }
    }
    return null;
  };

  return walk(navigation);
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

export function resolveRouteTagTitle(params: {
  path: string;
  query?: Record<string, unknown>;
  routeTitle?: string;
  navigation?: RouteNavNode[];
}): string {
  const cleanPath = (params.path || "").replace(/\/+$/, "") || "/";
  if (cleanPath === "/dashboard") return "控制台首页";
  if (cleanPath === "/profile") return "个人中心";
  if (cleanPath === "/ai/knowledge") return "AI 企业知识库";
  if (cleanPath === "/ai/agents") return "智能体工坊";
  if (cleanPath === "/ai/data-copilot") return "AI 数据副驾驶";
  if (cleanPath === "/ai/models") return "AI 模型网关";
  if (cleanPath === "/ai/finetune") return "模型微调与评测";
  if (cleanPath === "/codegen/ai-builder") return "AI 应用工坊";
  if (cleanPath === "/iam" && params.query?.tab === "inspector") return "IAM · 权限诊断";
  if (cleanPath === "/iam" && params.query?.tab === "matrix") return "IAM · 权限矩阵";

  const normalizedQuery = normalizeQuery(params.query);
  const queryTab = normalizedQuery.view || normalizedQuery.tab;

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
      const subLabel = secMeta.label;
      if (subLabel && subLabel !== "控制面" && subLabel !== taxonomy.title) {
        if (subLabel.includes(taxonomy.badge) || subLabel.includes(taxonomy.title.slice(0, 2))) {
          return subLabel;
        }
        return `${taxonomy.badge} · ${subLabel}`;
      }
    }
  }

  if (params.navigation?.length) {
    const match = findMenuMatch(params.navigation, cleanPath, normalizedQuery);
    if (match?.section?.title) {
      const parentPrefix = taxonomy?.badge || match.app?.title;
      const childTitle = match.section.title;
      if (parentPrefix && childTitle !== parentPrefix && !childTitle.includes(parentPrefix)) {
        return `${parentPrefix} · ${childTitle}`;
      }
      return childTitle;
    }
    if (match?.app?.title) {
      return match.app.title;
    }
  }

  const CANONICAL_FALLBACKS: Record<string, string> = {
    "/system": "系统治理中心",
    "/file": "文件与对象存储",
    "/file/download-center": "导出与下载中心",
    "/export": "导出与下载中心",
    "/audit": "安全审计与风控",
    "/monitor": "服务器监控与 APM",
    "/server-monitor": "服务器监控与 APM",
    "/scheduler": "分布式任务调度",
    "/integration": "支付与消息集成",
    "/codegen": "低代码生成引擎",
    "/devops": "应用发布与 DevOps",
    "/crm": "客户关系管理 (CRM)",
    "/erp": "进销存与供应链 (ERP)",
    "/report/print": "单据打印与报表",
    "/print-center": "单据打印与报表",
    "/industry": "行业应用目录",
    "/industry/register": "行业插件登记",
    "/screen": "全域数字驾驶舱"
  };

  return CANONICAL_FALLBACKS[cleanPath] || params.routeTitle || "新标签";
}
