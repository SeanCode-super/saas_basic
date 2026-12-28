import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as auth from "@saas-basics/core-sdk/api/auth";
import * as session from "@/app/workspaceSession";
import { before, after, initialUser, teamSession, teamUser, team } from "./workspaceFixtures.spec-helper";
import { queryClient } from "@/app/queryClient";
import { resetSessionData, useAuthStore } from "./auth";
import { parseMenuTarget } from "./menu";
import { useTabsStore } from "./tabs";
import { useTenantStore } from "./tenant";

describe("web-react enterprise stores", () => {
  beforeEach(() => {
    useTabsStore.getState().reset();
    queryClient.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetSessionData();
    useAuthStore.setState(useAuthStore.getInitialState());
    vi.unstubAllGlobals();
  });

  it("flushes entire TanStack Query cache when switching tenant context", async () => {
    const entries = new Map([["sb-access-token", "original"]]);
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, value: string) => entries.set(key, value),
      removeItem: (key: string) => entries.delete(key)
    });
    useAuthStore.setState({ currentUser: initialUser, token: "original" });
    useTenantStore.getState().syncWithUser(initialUser, before);
    const replace = vi.spyOn(session, "replaceWorkspaceDocument").mockImplementation(() => undefined);
    const switchCall = vi.spyOn(auth, "switchWorkspace").mockResolvedValue(teamSession);
    const verify = vi.spyOn(auth, "verifyWorkspaceUser").mockResolvedValue(teamUser);
    vi.spyOn(auth, "fetchWorkspaceHome").mockResolvedValue(after);
    const clearSpy = vi.spyOn(queryClient, "clear");
    queryClient.setQueryData(["customers"], ["original"]);
    useTabsStore.getState().addTab({ path: "/previous", title: "旧客户", fullPath: "/previous" });

    await useAuthStore.getState().switchTenant(team.workspacePublicId);
    expect(useTenantStore.getState().currentTenant.code).toBe("acme");
    expect(clearSpy).toHaveBeenCalledTimes(1);
    expect(switchCall).toHaveBeenCalledWith({ workspacePublicId: "t1", version: "t-v1" });
    expect(verify).toHaveBeenCalledWith("next");
    expect(entries.get("sb-access-token")).toBe("next");
    expect(entries.get("sb-refresh-token")).toBe("next-renew");
    expect(queryClient.getQueryData(["customers"])).toBeUndefined();
    expect(useTabsStore.getState().tabs).toHaveLength(1);
    expect(replace).toHaveBeenCalledWith("/dashboard");
    clearSpy.mockRestore();
  });

  it("enforces super-admin and fine-grained RBAC checks", () => {
    useAuthStore.setState({
      currentUser: {
        sessionId: 1,
        tenantId: 2,
        tenantCode: "acme",
        userId: 10,
        username: "alice",
        nickname: "Alice",
        userType: "TENANT_USER",
        sessionStatus: "ACTIVE",
        expireAt: "",
        permissions: ["iam:user:query"],
        buttonPermissions: ["iam:user:export"],
        featureFlags: ["workflow"],
        sessionPublicId: "s-1",
        userPublicId: "u-1"
      }
    });

    const auth = useAuthStore.getState();
    expect(auth.isSuperAdmin()).toBe(false);
    expect(auth.isPlatformTenant()).toBe(false);
    expect(auth.hasPermission("iam:user:query")).toBe(true);
    expect(auth.hasPermission("tenant:manage")).toBe(false);
    expect(auth.hasButtonPermission("iam:user:export")).toBe(true);
    expect(auth.hasFeature("workflow")).toBe(true);
  });

  it("parses menu route targets with query parameters cleanly", () => {
    expect(parseMenuTarget("/iam/users?tab=active&org=10")).toEqual({
      path: "/iam/users",
      query: { tab: "active", org: "10" }
    });
  });

  it("manages visited console tabs while preserving pinned home tab", () => {
    const store = useTabsStore.getState();
    store.addTab({ path: "/ai/knowledge", fullPath: "/ai/knowledge", title: "AI 企业知识库" });
    store.addTab({ path: "/profile", fullPath: "/profile", title: "个人中心" });
    expect(useTabsStore.getState().tabs).toHaveLength(3);

    const fallback = store.closeTab("/profile");
    expect(fallback?.path).toBe("/ai/knowledge");
    expect(useTabsStore.getState().tabs).toHaveLength(2);

    // Home tab cannot be closed
    expect(store.closeTab("/dashboard")).toBeNull();
  });
});
