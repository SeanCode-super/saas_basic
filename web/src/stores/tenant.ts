import { create } from "zustand";
import { fetchTenantPage } from "@saas-basics/core-sdk/api/tenant";
import type { AuthCurrentUser } from "@saas-basics/core-sdk/api/auth";
import { extractSubdomainTenant } from "@saas-basics/core-sdk";
import { queryClient } from "@/app/queryClient";
import { activatePersistedQueryCache, buildCacheScope } from "@/app/queryPersister";

export interface TenantSnapshot {
  id: number;
  code: string;
  name: string;
  plan: string;
  isolationMode: string;
}

const PLATFORM_DEFAULT: TenantSnapshot = {
  id: 1,
  code: "platform",
  name: "平台空间",
  plan: "SUPREME",
  isolationMode: "PLATFORM"
};

interface TenantState {
  currentTenant: TenantSnapshot;
  tenantOptions: TenantSnapshot[];
  syncWithUser: (user: AuthCurrentUser | null) => void;
  bootstrap: (user?: AuthCurrentUser | null) => void;
  loadPlatformTenants: () => Promise<void>;
  switchTenant: (code: string) => void;
}

export const useTenantStore = create<TenantState>((set, get) => ({
  currentTenant: { ...PLATFORM_DEFAULT },
  tenantOptions: [{ ...PLATFORM_DEFAULT }],

  syncWithUser(user) {
    if (!user) {
      get().bootstrap();
      return;
    }
    const isPlatform = !user.tenantCode || user.tenantCode.toLowerCase() === "platform";
    const snapshot: TenantSnapshot = {
      id: user.tenantId,
      code: user.tenantCode,
      name: user.tenantName || (isPlatform ? "平台空间" : user.tenantCode),
      plan: isPlatform ? "SUPREME" : "ENTERPRISE",
      isolationMode: isPlatform ? "PLATFORM" : "SHARED_SCHEMA"
    };

    if (!isPlatform) {
      set({ currentTenant: snapshot, tenantOptions: [snapshot] });
    } else {
      const existing = get().tenantOptions;
      const nextOptions = existing.some((t) => t.code === snapshot.code) ? existing : [snapshot, ...existing];
      set({ currentTenant: snapshot, tenantOptions: nextOptions });
      void get().loadPlatformTenants();
    }
  },

  bootstrap(user) {
    if (user) {
      get().syncWithUser(user);
      return;
    }
    const sub = extractSubdomainTenant();
    if (sub && sub !== "platform") {
      const snap: TenantSnapshot = {
        id: 0,
        code: sub,
        name: sub,
        plan: "ENTERPRISE",
        isolationMode: "SHARED_SCHEMA"
      };
      set({ currentTenant: snap, tenantOptions: [snap] });
      return;
    }
    set({ currentTenant: { ...PLATFORM_DEFAULT }, tenantOptions: [{ ...PLATFORM_DEFAULT }] });
  },

  async loadPlatformTenants() {
    try {
      const rows = await fetchTenantPage();
      if (Array.isArray(rows) && rows.length > 0) {
        const mapped: TenantSnapshot[] = [
          PLATFORM_DEFAULT,
          ...rows
            .filter((r) => r.tenantCode.toLowerCase() !== "platform")
            .map((r) => ({
              id: r.id,
              code: r.tenantCode,
              name: r.tenantName,
              plan: r.packageName || "ENTERPRISE",
              isolationMode: r.isolationMode || "SHARED_SCHEMA"
            }))
        ];
        set({ tenantOptions: mapped });
      }
    } catch {
      // User lacks tenant:query permission
    }
  },

  switchTenant(code) {
    const target = get().tenantOptions.find((t) => t.code === code);
    if (!target || target.code === get().currentTenant.code) return;
    set({ currentTenant: target });
    // Strict enterprise isolation: flush entire server cache on tenant switch
    queryClient.clear();
    try {
      const rawUser = typeof localStorage !== "undefined" ? localStorage.getItem("sb-current-user") : null;
      const uid = rawUser ? (JSON.parse(rawUser) as { userId?: number }).userId : undefined;
      if (uid) {
        void activatePersistedQueryCache(buildCacheScope(target.code, uid));
      }
    } catch {
      // ignore
    }
  }
}));
