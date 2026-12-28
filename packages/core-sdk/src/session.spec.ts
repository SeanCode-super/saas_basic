import axios, { AxiosError, type InternalAxiosRequestConfig } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configureAuthBridge, getAuthBridge, http } from "./http";
import { streamSsePost } from "./sse";
import { fetchWorkspaceHome, switchWorkspace } from "./api/modules/auth/workspaces";

const defaultAdapter = http.defaults.adapter;
const defaultBridge = getAuthBridge();
const setToken = vi.fn();
const invalidate = vi.fn();
let current: AbortController;

function rejectRequest(config: InternalAxiosRequestConfig, code: string, status = 401): never {
  throw new AxiosError(code, "ERR_BAD_REQUEST", config, {}, {
    config, status, statusText: "denied", headers: {}, data: { code }
  });
}

beforeEach(() => {
  current = new AbortController();
  configureAuthBridge({
    getSessionSignal: () => current.signal,
    getAccessToken: () => "current",
    getRefreshToken: () => "refresh",
    getTenantCodeOverride: () => "obsolete",
    setAccessToken: setToken,
    onSessionInvalidated: invalidate
  });
  vi.spyOn(axios, "get").mockResolvedValue({ data: {} });
});

afterEach(() => {
  http.defaults.adapter = defaultAdapter;
  configureAuthBridge(defaultBridge);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("session-bound network traffic", () => {
  it("keeps MFA and candidate-token failures separate from live session recovery", async () => {
    const headers: unknown[] = [];
    http.defaults.adapter = async (config) => {
      headers.push(config.headers.Authorization);
      expect(config.headers.has("X-Tenant-Code")).toBe(false);
      return rejectRequest(config, config.candidateToken ? "AUTH_SESSION_KICKED" : "AUTH_MFA_REQUIRED");
    };
    await expect(switchWorkspace({ workspacePublicId: "team", version: "v1" })).rejects.toThrow("AUTH_MFA_REQUIRED");
    await expect(fetchWorkspaceHome("candidate")).rejects.toThrow("AUTH_SESSION_KICKED");
    expect(headers).toEqual(["Bearer current", "Bearer candidate"]);
    expect(invalidate).not.toHaveBeenCalled();
    expect(setToken).not.toHaveBeenCalled();
  });

  it("rejects even a successful response if the session identity changed while pending", async () => {
    http.defaults.adapter = async (config) => {
      expect(config.headers.has("X-Tenant-Code")).toBe(false);
      current = new AbortController();
      return { config, status: 200, statusText: "OK", headers: {}, data: { private: true } };
    };
    await expect(http.get("/real-estate/projects", { headers: { "X-Tenant-Code": "other" } }))
      .rejects.toMatchObject({ code: "ERR_CANCELED" });
  });

  it("never publishes an old refresh result or signs out a replacement session", async () => {
    const calls: string[] = [];
    http.defaults.adapter = async (config) => {
      calls.push(config.url!);
      if (config.url !== "/auth/refresh-token") return rejectRequest(config, "AUTH_UNAUTHORIZED");
      current = new AbortController();
      return { config, status: 200, statusText: "OK", headers: {}, data: { data: { accessToken: "obsolete" } } };
    };
    await expect(http.get("/auth/me")).rejects.toMatchObject({ code: "ERR_CANCELED" });
    expect(calls).toEqual(["/auth/me", "/auth/refresh-token"]);
    expect(invalidate).not.toHaveBeenCalled();
    expect(setToken).not.toHaveBeenCalled();
  });

  it("invalidates only a revoked current workspace", async () => {
    http.defaults.adapter = async (config) => rejectRequest(config, "WORKSPACE_REVOKED", 403);
    await expect(fetchWorkspaceHome("candidate")).rejects.toThrow();
    expect(invalidate).not.toHaveBeenCalled();
    await expect(fetchWorkspaceHome()).rejects.toThrow();
    expect(invalidate).toHaveBeenCalledWith("WORKSPACE_REVOKED");
  });

  it("stops already-buffered events when a workspace is retired", async () => {
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      const headers = new Headers(init.headers);
      expect(headers.get("authorization")).toBe("Bearer current");
      expect(headers.has("x-tenant-code")).toBe(false);
      return new Response("data: first\n\ndata: stale\n\n");
    });
    const received: string[] = [];
    await expect(streamSsePost({
      path: "/events",
      headers: { "X-Tenant-Code": "obsolete" },
      signal: new AbortController().signal,
      onEvent: ({ data }) => {
        received.push(data);
        current.abort();
      }
    })).rejects.toMatchObject({ name: "AbortError" });
    expect(received).toEqual(["first"]);
  });
});
