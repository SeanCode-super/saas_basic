import Taro from "@tarojs/taro";
import { operationId } from "@/utils/operation-id";
import { storage, ui } from "@/platform/bridge";

const TOKEN_KEY = "saas_mobile_access_token";
const REFRESH_KEY = "saas_mobile_refresh_token";
const TENANT_KEY = "saas_mobile_tenant_code";
const TENANT_ID_KEY = "saas_mobile_tenant_id";
let activeUser: unknown = null;
const USER_KEY = "saas_mobile_current_user";
export const EPOCH_KEY = "saas_mobile_login_epoch";

export function getMobileToken(): string {
  return storage.get<string>(TOKEN_KEY) || "";
}

export function setMobileAuthTokens(accessToken: string, refreshToken?: string): void {
  storage.set(TOKEN_KEY, accessToken);
  activeToken = getMobileToken();
  if (refreshToken) storage.set(REFRESH_KEY, refreshToken);
  else storage.remove(REFRESH_KEY);
}

export function clearMobileAuthTokens(): void {
  storage.remove(TOKEN_KEY);
  activeToken = "";
  storage.remove(REFRESH_KEY);
  activeUser = null;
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
  return currentMobileSession() && getMobileToken() ? activeUser as T | null : null;
}

export function setMobileUserRaw(user: unknown): void {
  activeUser = user;
  storage.remove(USER_KEY);
}

export function getMobileLoginEpoch(): string {
  return storage.get<string>(EPOCH_KEY) || "0";
}

export function bumpMobileLoginEpoch(): string {
  const next = operationId();
  Taro.setStorageSync(EPOCH_KEY, next);
  activeEpoch = next;
  revision++;
  return next;
}

// A second H5 tab must never borrow a freshly switched token for its old form.
let activeEpoch = getMobileLoginEpoch();
let activeToken = getMobileToken();
let revision = 0;
export function invalidateMobileRequests() {
  revision++;
}
export function currentMobileSession() {
  return activeEpoch === getMobileLoginEpoch() && activeToken === getMobileToken();
}
export function requestFence() {
  const ticket = revision;
  const token = getMobileToken();
  const check = () => {
    if (!currentMobileSession() || ticket !== revision || token !== getMobileToken()) {
      throw Object.assign(new Error("登录空间或岗位已变更，请重新打开"), { code: "STALE_SESSION" });
    }
  };
  check();
  return check;
}

export function getMobileApiOrigin(): string {
  if (process.env.TARO_ENV === "h5") return "";
  return String(process.env.TARO_APP_API_ORIGIN || "http://127.0.0.1:18082").replace(/\/+$/, "");
}

export function normalizeFloorPlanUrl(url?: string | null): string {
  const raw = (url || "").trim();
  if (!raw) return "/static/floor-plans/layout-3r2h2b.svg";
  if (/^https?:\/\//i.test(raw) || raw.startsWith("data:")) return raw;
  if (raw.startsWith("/static/floor-plans/")) return raw;
  if (raw.startsWith("/floor-plans/")) return `/static${raw}`;
  if (raw.startsWith("floor-plans/")) return `/static/${raw}`;
  return raw;
}

export function resolveMobileFileUrl(url?: string | null): string {
  if (!url) return "";
  const base = getMobileApiOrigin();
  const full = /^https?:\/\//i.test(url) ? url : `${base}${url.startsWith("/") ? "" : "/"}${url}`;
  const needsToken = full.includes("/api/file/raw-download/")
    || (full.includes("/api/real-estate/workphone/calls/") && full.includes("/audio"));
  if (!needsToken || full.includes("token=")) {
    return full;
  }
  const token = getMobileToken();
  if (!token) return full;
  const sep = full.includes("?") ? "&" : "?";
  return `${full}${sep}token=${encodeURIComponent(token)}`;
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
  /** Verify the just-issued session before replacing a still-valid local session. */
  candidateToken?: string;
}

interface ApiEnvelope<T> {
  success?: boolean;
  code?: number | string;
  message?: string;
  data?: T;
}

export async function request<T>(options: RequestOptions): Promise<T> {
  const check = requestFence();
  if (options.candidateToken && !["/api/auth/me", "/api/auth/workspaces"].includes(options.url)) {
    throw new Error("该接口不支持校验新会话");
  }
  const login = options.url === "/api/auth/login";
  const token = login ? "" : options.candidateToken || getMobileToken();
  const header: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.header || {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {})
  };
  const res = await Taro.request<ApiEnvelope<T>>({
    url: buildUrl(options.url, options.params),
    method: options.method || "GET",
    data: options.data as Record<string, unknown> | undefined,
    timeout: options.timeout || 15000,
    header
  }).catch((reason) => {
    check();
    throw reason;
  });
  check();

  const body = res.data;
  const code = body?.code;

  if (
    options.url.startsWith("/api/real-estate/") &&
    (code === "TENANT_FEATURE_NOT_SUBSCRIBED" || code === "TENANT_APP_VERSION_UNAVAILABLE")
  ) {
    Taro.eventCenter.trigger(
      "estate-access-lost",
      code === "TENANT_FEATURE_NOT_SUBSCRIBED" ? "subscription" : "version"
    );
  }

  const authRead = options.url === "/api/auth/me" || options.url === "/api/auth/workspaces";
  const revoked = (authRead && (res.statusCode === 403 || code === "AUTH_FORBIDDEN")) ||
    ((authRead || options.url.startsWith("/api/real-estate/")) && code === "WORKSPACE_REVOKED");
  if ((res.statusCode === 401 || revoked) && token && !options.candidateToken &&
      options.url !== "/api/auth/workspaces/switch" && code !== "AUTH_MFA_REQUIRED") {
    Taro.eventCenter.trigger("mobile-session-expired");
    throw Object.assign(new Error("未认证或登录已过期"), { statusCode: 401, code: code || "AUTH_UNAUTHORIZED" });
  }

  const isCodeFail =
    (typeof code === "number" && code !== 0 && code !== 200) ||
    (body && body.success === false);

  if (res.statusCode >= 400 || isCodeFail) {
    if (!options.candidateToken && options.url.startsWith("/api/real-estate/") &&
        ((options.url === "/api/real-estate/access" && res.statusCode === 403) ||
        ["WORKSPACE_REVOKED", "WORKSPACE_VERSION_CHANGED", "WORKSPACE_ACCESS_DENIED"].includes(String(code)))) {
      Taro.eventCenter.trigger("estate-access-lost", "permission");
    }
    const msg = body?.message || `请求失败 (${res.statusCode})`;
    if (!options.silent) ui.toast(msg);
    throw Object.assign(new Error(msg), { statusCode: res.statusCode, code });
  }

  if (body && typeof body === "object" && "data" in body) {
    return body.data as T;
  }
  return body as unknown as T;
}

export function uploadFile<T = unknown>(options: {
  url: string;
  filePath: string;
  name?: string;
  formData?: Record<string, string>;
  timeout?: number;
}): Promise<T> {
  const token = getMobileToken();
  const check = requestFence();
  const fullUrl = buildUrl(options.url);
  return new Promise((resolve, reject) => {
    Taro.uploadFile({
      url: fullUrl,
      filePath: options.filePath,
      name: options.name || "file",
      formData: options.formData || {},
      timeout: options.timeout || 90000,
      header: {
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      success: (res) => {
        try {
          check();
          if (res.statusCode === 401) Taro.eventCenter.trigger("mobile-session-expired");
          const parsed = (typeof res.data === "string" ? JSON.parse(res.data) : res.data) as ApiEnvelope<T>;
          if (res.statusCode >= 200 && res.statusCode < 300 && parsed?.success !== false) {
            resolve((parsed && "data" in parsed ? parsed.data : parsed) as T);
          } else {
            reject(new Error(parsed?.message || `上传失败 (${res.statusCode})`));
          }
        } catch {
          reject(new Error("上传响应解析失败"));
        }
      },
      fail: (err) => reject(new Error(err?.errMsg || "网络上传失败"))
    });
  });
}

export async function uploadBlob<T = unknown>(options: {
  url: string;
  file: Blob;
  filename: string;
  name?: string;
  formData?: Record<string, string>;
}): Promise<T> {
  const token = getMobileToken();
  const check = requestFence();
  const fullUrl = buildUrl(options.url);
  const fd = new FormData();
  fd.append(options.name || "file", options.file, options.filename);
  Object.entries(options.formData || {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") fd.append(k, String(v));
  });
  const res = await fetch(fullUrl, {
    method: "POST",
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: fd
  });
  const text = await res.text();
  check();
  if (res.status === 401) Taro.eventCenter.trigger("mobile-session-expired");
  let parsed: ApiEnvelope<T> | undefined;
  try {
    parsed = JSON.parse(text) as ApiEnvelope<T>;
  } catch {
    throw new Error(`上传响应解析失败 (${res.status})`);
  }
  if (!res.ok || parsed?.success === false) {
    throw new Error(parsed?.message || `上传失败 (${res.status})`);
  }
  return (parsed && "data" in parsed ? parsed.data : parsed) as T;
}
