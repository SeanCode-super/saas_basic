import { createContext, useContext } from "react";
import { getEstatePage } from "../navigation";

export interface RePaneRouteSnapshot {
  pathname: string;
  search: string;
  domain: string;
  page: string;
  handle: string;
  recordId?: number;
  pageLabel: string;
  isActive: boolean;
}

export function parseRealEstateRoute(pathname: string, search = "", isActive = true): RePaneRouteSnapshot {
  const pathMatch = /^\/apps\/real_estate\/([^/]+)(?:\/([^/]+))?(?:\/(\d+))?/.exec(pathname || "");
  const domain = pathMatch?.[1] || "";
  const page = pathMatch?.[2] || "";
  const handle = domain && page ? `${domain}/${page}` : "";
  const rawFromPath = pathMatch?.[3];
  const sp = new URLSearchParams(search || "");
  const rawId = Number(rawFromPath || sp.get("recordId") || 0);
  const recordId = Number.isSafeInteger(rawId) && rawId > 0 ? rawId : undefined;
  const pageLabel = getEstatePage(domain, page)?.label || "";
  return {
    pathname: pathname || "",
    search: search || "",
    domain,
    page,
    handle,
    recordId,
    pageLabel,
    isActive
  };
}

export function isOpportunityNotFoundError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const maybe = err as {
    code?: unknown;
    message?: unknown;
    response?: { data?: { code?: unknown; message?: unknown } };
  };
  const code = String(maybe.response?.data?.code ?? maybe.code ?? "");
  const msg = String(maybe.response?.data?.message ?? maybe.message ?? "");
  return code === "OPPORTUNITY_NOT_FOUND" || msg.includes("购房机会不存在") || msg.includes("客户档案不存在");
}

const RePaneRouteContext = createContext<RePaneRouteSnapshot | null>(null);

export const RePaneRouteProvider = RePaneRouteContext.Provider;

export function useRePaneRoute(): RePaneRouteSnapshot | null {
  return useContext(RePaneRouteContext);
}
