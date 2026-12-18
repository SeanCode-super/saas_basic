import { beforeEach, describe, expect, it, vi } from "vitest";
import { queryClient } from "@/app/queryClient";
import { useAuthStore } from "./auth";
import { parseMenuTarget } from "./menu";
import { useTabsStore } from "./tabs";
import { useTenantStore } from "./tenant";

describe("web-react enterprise stores", () => {
  beforeEach(() => {
    useTabsStore.getState().reset();
    queryClient.clear();
  });

  it("flushes entire TanStack Query cache when switching tenant context", () => {
    const clearSpy = vi.spyOn(queryClient, "clear");
    useTenantStore.setState({
      currentTenant: { id: 1, code: "platform", name: "平台空间", plan: "SUPREME", isolationMode: "PLATFORM" },
      tenantOptions: [
        { id: 1, code: "platform", name: "平台空间", plan: "SUPREME", isolationMode: "PLATFORM" },
        { id: 2, code: "acme", name: "ACME 企业", plan: "ENTERPRISE", isolationMode: "SHARED_SCHEMA" }
      ]
    });

    useTenantStore.getState().switchTenant("acme");
    expect(useTenantStore.getState().currentTenant.code).toBe("acme");
    expect(clearSpy).toHaveBeenCalledTimes(1);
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
