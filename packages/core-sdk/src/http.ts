import axios, { AxiosError, type AxiosRequestConfig, type InternalAxiosRequestConfig } from "axios";
import type { AuthCurrentUser, Workspace } from "./api/modules/auth";
import { buildPortalLoginUrl, extractSubdomainTenant } from "./utils/portal-context";
import {
  normalizeApiPathname,
  prepareEncryptedTransmission,
  shouldEncryptRequest,
  type PreparedTransmission,
  type PublicTransportPolicy,
  type TransportCryptoTrace
} from "./utils/transport-crypto";

declare module "axios" {
  export interface AxiosRequestConfig {
    transportEncrypt?: boolean;
    protectBinaryQuery?: boolean;
    onCryptoTrace?: (trace: TransportCryptoTrace) => void;
    _retry?: boolean;
    _cryptoRetry?: boolean;
    _cryptoSession?: PreparedTransmission;
    _plainUrl?: string;
    _plainParams?: unknown;
    _plainData?: unknown;
    /** Probe a freshly issued session, isolated from background request retries. */
    candidateToken?: string;
    skipSessionRecovery?: boolean;
    _sessionSignal?: AbortSignal;
  }
}

export interface AuthBridge {
  getAccessToken: () => string | null;
  getRefreshToken: () => string | null;
  setAccessToken: (token: string) => void;
  onSessionInvalidated: (reason?: string) => void;
  getTenantCodeOverride?: () => string | null;
  getSessionSignal?: () => AbortSignal;
  getWorkspaceContext?: () => { kind: Workspace["kind"]; paths: string[]; user: AuthCurrentUser } | null;
}

const DEFAULT_TOKEN_KEY = "sb-access-token";
const DEFAULT_REFRESH_KEY = "sb-refresh-token";
const DEFAULT_USER_KEY = "sb-current-user";

let authBridge: AuthBridge = {
  getAccessToken: () => (typeof localStorage !== "undefined" ? localStorage.getItem(DEFAULT_TOKEN_KEY) : null),
  getRefreshToken: () => (typeof localStorage !== "undefined" ? localStorage.getItem(DEFAULT_REFRESH_KEY) : null),
  setAccessToken: (token: string) => {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(DEFAULT_TOKEN_KEY, token);
    }
  },
  onSessionInvalidated: () => {
    if (typeof localStorage !== "undefined") {
      localStorage.removeItem(DEFAULT_TOKEN_KEY);
      localStorage.removeItem(DEFAULT_REFRESH_KEY);
      localStorage.removeItem(DEFAULT_USER_KEY);
    }
    if (typeof window !== "undefined" && window.location.pathname !== "/login") {
      const redirect = `${window.location.pathname}${window.location.search}`;
      window.location.href = buildPortalLoginUrl(redirect);
    }
  }
};

export function configureAuthBridge(bridge: AuthBridge): void {
  authBridge = bridge;
}

export function getAuthBridge(): AuthBridge {
  return authBridge;
}

export function resolveApiBaseUrl(): string {
  const viteBase =
    typeof import.meta !== "undefined" && (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_BASE_URL;
  return (viteBase || "/api").replace(/\/+$/, "");
}

export const http = axios.create({
  baseURL: resolveApiBaseUrl(),
  timeout: 15_000
});

let cachedPolicy: PublicTransportPolicy | null = null;
let policyLoadedAt = 0;
let inflightPolicyRequest: Promise<PublicTransportPolicy | null> | null = null;
const POLICY_TTL_MS = 60_000;

export async function getTransportPolicy(forceRefresh = false): Promise<PublicTransportPolicy | null> {
  const now = Date.now();
  if (!forceRefresh && cachedPolicy && now - policyLoadedAt < POLICY_TTL_MS) {
    return cachedPolicy;
  }
  if (inflightPolicyRequest && !forceRefresh) {
    return inflightPolicyRequest;
  }
  const base = resolveApiBaseUrl();
  inflightPolicyRequest = axios
    .get<{ success: boolean; data: PublicTransportPolicy }>(`${base}/security/transport/policy`, {
      timeout: 5_000
    })
    .then((res) => {
      const payload = res.data?.data;
      if (payload && payload.publicKey) {
        payload.clockOffsetMs = payload.serverTimestampMs ? payload.serverTimestampMs - Date.now() : 0;
        cachedPolicy = payload;
        policyLoadedAt = Date.now();
      }
      return cachedPolicy;
    })
    .catch(() => cachedPolicy)
    .finally(() => {
      inflightPolicyRequest = null;
    });
  return inflightPolicyRequest;
}

export function invalidateTransportPolicyCache(): void {
  policyLoadedAt = 0;
}

function syncPolicyFromResponseHeaders(headers: Record<string, unknown> | undefined): void {
  if (!headers) return;
  const rawVer = headers["x-transport-policy-version"] ?? headers["X-Transport-Policy-Version"];
  const rawMode = headers["x-transport-mode"] ?? headers["X-Transport-Mode"];
  if (rawVer !== undefined && cachedPolicy) {
    const serverVer = Number(rawVer);
    if (Number.isFinite(serverVer) && serverVer !== cachedPolicy.policyVersion) {
      invalidateTransportPolicyCache();
      if (rawMode === "OFF" || rawMode === "OPTIONAL" || rawMode === "REQUIRED") {
        cachedPolicy.mode = rawMode;
      }
    }
  }
}

function buildSerializedQuery(url: string | undefined, params: unknown): { cleanUrl: string; queryString: string } {
  const rawUrl = url || "";
  const qIdx = rawUrl.indexOf("?");
  let cleanUrl = qIdx >= 0 ? rawUrl.slice(0, qIdx) : rawUrl;
  const parts: string[] = [];
  if (qIdx >= 0 && qIdx + 1 < rawUrl.length) {
    parts.push(rawUrl.slice(qIdx + 1));
  }
  if (params && typeof params === "object") {
    for (const [k, v] of Object.entries(params as Record<string, unknown>)) {
      if (v === undefined || v === null || v === "") continue;
      if (Array.isArray(v)) {
        for (const item of v) {
          if (item !== undefined && item !== null) {
            parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(item))}`);
          }
        }
      } else {
        parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
      }
    }
  }
  if (!cleanUrl && rawUrl) {
    cleanUrl = rawUrl;
  }
  return { cleanUrl, queryString: parts.join("&") };
}

function isBinaryOrUploadRequest(config: AxiosRequestConfig): boolean {
  if (typeof FormData !== "undefined" && config.data instanceof FormData) return true;
  if (typeof Blob !== "undefined" && config.data instanceof Blob) return true;
  if (typeof ArrayBuffer !== "undefined" && config.data instanceof ArrayBuffer) return true;
  if (config.responseType === "blob" || config.responseType === "arraybuffer") return true;
  const contentType = String((config.headers as Record<string, unknown> | undefined)?.["Content-Type"] ?? "");
  return contentType.toLowerCase().startsWith("multipart/");
}

let pendingRefresh: { session?: AbortSignal; promise: Promise<string> } | undefined;

function assertActive(config?: AxiosRequestConfig) {
  const signal = config?._sessionSignal;
  if (signal && (signal.aborted || signal !== authBridge.getSessionSignal?.())) {
    throw new axios.CanceledError("工作区已变更，请在当前空间重新操作");
  }
}

http.interceptors.request.use(async (config: InternalAxiosRequestConfig) => {
  config._sessionSignal ??= authBridge.getSessionSignal?.();
  assertActive(config);
  if (config._sessionSignal) {
    if (!config.signal) config.signal = config._sessionSignal;
    else if (config.signal instanceof AbortSignal && AbortSignal.any) {
      config.signal = AbortSignal.any([config._sessionSignal, config.signal]);
    }
  }
  const token = config.candidateToken ?? authBridge.getAccessToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
    config.headers.delete("X-Tenant-Code");
  } else {
    const portal = authBridge.getTenantCodeOverride?.() || extractSubdomainTenant();
    if (portal) config.headers["X-Tenant-Code"] = portal;
  }

  if (isBinaryOrUploadRequest(config)) {
    return config;
  }

  const fullPath = normalizeApiPathname(config.baseURL, config._plainUrl ?? config.url);
  if (fullPath === "/api/security/transport/policy") {
    return config;
  }

  const policy = await getTransportPolicy();
  assertActive(config);
  if (shouldEncryptRequest(fullPath, policy, config.transportEncrypt) && policy) {
    if (config._plainUrl === undefined) {
      config._plainUrl = config.url;
      config._plainParams = config.params;
      config._plainData = config.data;
    }

    const { cleanUrl, queryString } = buildSerializedQuery(
      config._plainUrl ?? config.url,
      config._plainParams ?? config.params
    );
    const transmission = prepareEncryptedTransmission({
      policy,
      method: config.method || "GET",
      path: fullPath,
      body: config._plainData ?? config.data,
      queryString
    });

    for (const [hk, hv] of Object.entries(transmission.headers)) {
      config.headers.set(hk, hv);
    }
    if (queryString && policy.encryptQuery) {
      config.url = cleanUrl;
      config.params = undefined;
    }
    if (transmission.envelope) {
      config.data = transmission.envelope;
      config.headers.set("Content-Type", "application/json");
    }
    config._cryptoSession = transmission;
  }

  return config;
});

function tryDecryptAxiosPayload(
  config: AxiosRequestConfig | undefined,
  data: unknown,
  headers: Record<string, unknown> | undefined
): unknown {
  syncPolicyFromResponseHeaders(headers);
  const encryptedHeader = headers?.["x-transport-encrypted"] ?? headers?.["X-Transport-Encrypted"];
  const looksEncrypted =
    encryptedHeader === "1" ||
    (Boolean(data) && typeof data === "object" && (data as { encrypted?: boolean }).encrypted === true);
  if (looksEncrypted && config?._cryptoSession) {
    const plain = config._cryptoSession.decryptResponse(data);
    config.onCryptoTrace?.(config._cryptoSession.trace);
    return plain;
  }
  if (config?._cryptoSession && config.onCryptoTrace) {
    config.onCryptoTrace(config._cryptoSession.trace);
  }
  return data;
}

http.interceptors.response.use(
  (response) => {
    assertActive(response.config);
    response.data = tryDecryptAxiosPayload(
      response.config,
      response.data,
      response.headers as Record<string, unknown>
    );
    return response;
  },
  async (error) => {
    const originalRequest = error?.config as AxiosRequestConfig | undefined;
    assertActive(originalRequest);
    if (error?.response) {
      error.response.data = tryDecryptAxiosPayload(
        originalRequest,
        error.response.data,
        error.response.headers as Record<string, unknown>
      );
    }

    const responseCode = error?.response?.data?.code as string | undefined;
    const status = error?.response?.status as number | undefined;

    if (
      originalRequest &&
      !originalRequest._cryptoRetry &&
      (status === 428 ||
        responseCode === "TRANSPORT_KEY_EXPIRED" ||
        responseCode === "TRANSPORT_ENCRYPTION_REQUIRED" ||
        responseCode === "TRANSPORT_TIMESTAMP_EXPIRED")
    ) {
      originalRequest._cryptoRetry = true;
      originalRequest._cryptoSession = undefined;
      if (originalRequest._plainUrl !== undefined) {
        originalRequest.url = originalRequest._plainUrl;
        originalRequest.params = originalRequest._plainParams;
        originalRequest.data = originalRequest._plainData;
      }
      invalidateTransportPolicyCache();
      await getTransportPolicy(true);
      assertActive(originalRequest);
      return http(originalRequest);
    }

    if (originalRequest?.candidateToken || originalRequest?.skipSessionRecovery) {
      return Promise.reject(error);
    }

    if (
      (responseCode === "WORKSPACE_REVOKED" && originalRequest?.url === "/auth/workspaces") ||
      responseCode === "AUTH_SESSION_KICKED" ||
      responseCode === "AUTH_USER_DISABLED" ||
      responseCode === "AUTH_TENANT_DISABLED"
    ) {
      authBridge.onSessionInvalidated(responseCode);
      return Promise.reject(error);
    }

    if ((status === 401 || responseCode === "AUTH_UNAUTHORIZED") && originalRequest && !originalRequest._retry) {
      if (originalRequest.url?.includes("/auth/refresh-token") || originalRequest.url?.includes("/auth/login")) {
        authBridge.onSessionInvalidated("AUTH_UNAUTHORIZED");
        return Promise.reject(error);
      }

      const storedRefreshToken = authBridge.getRefreshToken();
      if (!storedRefreshToken) {
        authBridge.onSessionInvalidated("MISSING_REFRESH_TOKEN");
        return Promise.reject(error);
      }

      const prepareRetryRequest = (newToken: string) => {
        originalRequest._retry = true;
        originalRequest._cryptoSession = undefined;
        if (originalRequest._plainUrl !== undefined) {
          originalRequest.url = originalRequest._plainUrl;
          originalRequest.params = originalRequest._plainParams;
          originalRequest.data = originalRequest._plainData;
        }
        if (!originalRequest.headers) originalRequest.headers = {};
        (originalRequest.headers as Record<string, string>).Authorization = `Bearer ${newToken}`;
      };

      const session = originalRequest._sessionSignal;
      if (!pendingRefresh || pendingRefresh.session !== session) {
        const promise = http.post(
          "/auth/refresh-token", { refreshToken: storedRefreshToken },
          { _retry: true, _sessionSignal: session, skipSessionRecovery: true }
        ).then((result) => {
          assertActive(originalRequest);
          const token = result.data?.data?.accessToken as string | undefined;
          if (!token) throw new Error("刷新令牌未返回有效访问凭据");
          authBridge.setAccessToken(token);
          return token;
        }).catch((cause) => {
          assertActive(originalRequest);
          authBridge.onSessionInvalidated("REFRESH_FAILED");
          throw cause;
        }).finally(() => {
          if (pendingRefresh?.promise === promise) pendingRefresh = undefined;
        });
        pendingRefresh = { session, promise };
      }
      const token = await pendingRefresh.promise;
      assertActive(originalRequest);
      prepareRetryRequest(token);
      return http(originalRequest);
    }

    return Promise.reject(error);
  }
);

export function getApiErrorStatus(err: unknown): number | undefined {
  if (err instanceof AxiosError) {
    return err.response?.status;
  }
  return undefined;
}

export function extractApiErrorMessage(err: unknown, fallback = "请求失败，请稍后重试"): string {
  if (err instanceof AxiosError) {
    const data = err.response?.data as { message?: string; msg?: string } | undefined;
    if (data?.message) return data.message;
    if (data?.msg) return data.msg;
    if (err.message) return err.message;
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return fallback;
}
