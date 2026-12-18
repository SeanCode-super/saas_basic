import Taro from "@tarojs/taro";
import { nav, storage, ui } from "@/platform/bridge";

const TOKEN_KEY = "saas_mobile_access_token";
const REFRESH_KEY = "saas_mobile_refresh_token";
const TENANT_KEY = "saas_mobile_tenant_code";
const TENANT_ID_KEY = "saas_mobile_tenant_id";
const USER_KEY = "saas_mobile_current_user";
const EPOCH_KEY = "saas_mobile_login_epoch";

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
  storage.remove(USER_KEY);
  storage.remove(TENANT_ID_KEY);
}

export function getMobileTenantCode(): string {
  return storage.get<string>(TENANT_KEY) || "platform";
}

export function setMobileTenantCode(code: string): void {
  storage.set(TENANT_KEY, code || "platform");
}

export function getMobileTenantId(): string {
  return String(storage.get<string | number>(TENANT_ID_KEY) || "1");
}

export function setMobileTenantId(id?: number | string): void {
  if (id !== undefined && id !== null && String(id) !== "") {
    storage.set(TENANT_ID_KEY, String(id));
  }
}

export function getMobileUserRaw<T = Record<string, any>>(): T | null {
  const raw = storage.get<string | T>(USER_KEY);
  if (!raw) return null;
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }
  return raw as T;
}

export function setMobileUserRaw(user: unknown): void {
  if (!user) {
    storage.remove(USER_KEY);
    return;
  }
  try {
    storage.set(USER_KEY, JSON.stringify(user));
  } catch {
    // ignore
  }
}

export function getMobileLoginEpoch(): string {
  return storage.get<string>(EPOCH_KEY) || "0";
}

export function bumpMobileLoginEpoch(): string {
  const next = String(Date.now());
  storage.set(EPOCH_KEY, next);
  return next;
}

export function getMobileApiOrigin(): string {
  if (process.env.TARO_ENV === "h5") return "";
  const configured = (process.env.TARO_APP_API_ORIGIN || "").trim().replace(/\/+$/, "");
  return configured || "http://127.0.0.1:18082";
}

function buildUrl(url: string, params?: Record<string, unknown>): string {
  const base = getMobileApiOrigin();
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
  header?: Record<string, string>;
  timeout?: number;
  silent?: boolean;
}

interface ApiEnvelope<T> {
  success?: boolean;
  code?: number | string;
  message?: string;
  data?: T;
}

export async function request<T>(options: RequestOptions): Promise<T> {
  const token = getMobileToken();
  const tenantCode = getMobileTenantCode();
  const tenantId = getMobileTenantId();
  const header: Record<string, string> = {
    "Content-Type": "application/json",
    "X-Tenant-Id": tenantId,
    ...(tenantCode ? { "X-Tenant-Code": tenantCode } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.header || {})
  };

  const res = await Taro.request<ApiEnvelope<T>>({
    url: buildUrl(options.url, options.params),
    method: options.method || "GET",
    data: options.data as Record<string, unknown> | undefined,
    timeout: options.timeout || 15000,
    header
  });

  const body = res.data;
  const code = body?.code;

  if (res.statusCode === 401) {
    clearMobileAuthTokens();
    if (!options.silent) {
      ui.toast("登录已过期，请重新登录");
      nav.reLaunch("/pages/login/login");
    }
    throw Object.assign(new Error("未认证或登录已过期"), { statusCode: 401, code: code || "AUTH_UNAUTHORIZED" });
  }

  const isCodeFail =
    (typeof code === "number" && code !== 0 && code !== 200) ||
    (body && body.success === false);

  if (res.statusCode >= 400 || isCodeFail) {
    const msg = body?.message || `请求失败 (${res.statusCode})`;
    if (!options.silent) ui.toast(msg);
    throw Object.assign(new Error(msg), { statusCode: res.statusCode, code });
  }

  if (body && typeof body === "object" && "data" in body) {
    return body.data as T;
  }
  return body as unknown as T;
}
