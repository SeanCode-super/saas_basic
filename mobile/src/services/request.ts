import Taro from "@tarojs/taro";
import { nav, storage, ui } from "@/platform/bridge";

const TOKEN_KEY = "saas_mobile_access_token";
const REFRESH_KEY = "saas_mobile_refresh_token";
const TENANT_KEY = "saas_mobile_tenant_code";

export function getMobileToken(): string {
  return storage.get<string>(TOKEN_KEY) || "";
}

export function setMobileAuthTokens(accessToken: string, refreshToken?: string): void {
  storage.set(TOKEN_KEY, accessToken);
  if (refreshToken) storage.set(REFRESH_KEY, refreshToken);
}

export function clearMobileAuthTokens(): void {
  storage.remove(TOKEN_KEY);
  storage.remove(REFRESH_KEY);
}

export function getMobileTenantCode(): string {
  return storage.get<string>(TENANT_KEY) || "platform";
}

export function setMobileTenantCode(code: string): void {
  storage.set(TENANT_KEY, code || "platform");
}

function buildUrl(url: string, params?: Record<string, unknown>): string {
  const base = process.env.TARO_ENV === "h5" ? "" : "http://127.0.0.1:18082";
  let full = url.startsWith("http") ? url : `${base}${url}`;
  if (params) {
    const pairs = Object.entries(params)
      .filter(([, v]) => v !== undefined && v !== null && v !== "")
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
    if (pairs.length > 0) {
      full += (full.includes("?") ? "&" : "?") + pairs.join("&");
    }
  }
  return full;
}

export interface RequestOptions {
  url: string;
  method?: "GET" | "POST" | "PUT" | "DELETE";
  data?: Record<string, unknown> | unknown;
  params?: Record<string, unknown>;
  silent?: boolean;
}

interface ApiEnvelope<T> {
  code?: number;
  message?: string;
  data?: T;
}

export async function request<T>(options: RequestOptions): Promise<T> {
  const token = getMobileToken();
  const tenantCode = getMobileTenantCode();
  const header: Record<string, string> = {
    "Content-Type": "application/json",
    "X-Tenant-Code": tenantCode
  };
  if (token) {
    header.Authorization = `Bearer ${token}`;
  }

  const res = await Taro.request<ApiEnvelope<T>>({
    url: buildUrl(options.url, options.params),
    method: options.method || "GET",
    data: options.data as Record<string, unknown> | undefined,
    header
  });

  if (res.statusCode === 401) {
    clearMobileAuthTokens();
    if (!options.silent) {
      ui.toast("登录已过期，请重新登录");
      nav.reLaunch("/pages/login/login");
    }
    throw new Error("未认证或登录已过期");
  }

  const body = res.data;
  if (res.statusCode >= 400 || (body && typeof body.code === "number" && body.code !== 0 && body.code !== 200)) {
    const msg = body?.message || `请求失败 (${res.statusCode})`;
    if (!options.silent) ui.toast(msg);
    throw new Error(msg);
  }

  if (body && "data" in body) {
    return body.data as T;
  }
  return body as unknown as T;
}
