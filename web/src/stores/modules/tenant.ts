import { ref } from "vue";
import { defineStore } from "pinia";
import type { AuthCurrentUser } from "@/api/modules/auth/types";
import { extractSubdomainTenant, rememberPortalContext } from "@/utils/portal-context";
import { fetchTenantPage } from "@/api/modules/tenant/service";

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

export const useTenantStore = defineStore("tenant", () => {
  const currentTenant = ref<TenantSnapshot | null>(null);
  const tenantOptions = ref<TenantSnapshot[]>([]);
  let loadedAt = 0;
  let pending: Promise<void> | undefined;
  let scope = "";


  function syncWithUser(user: AuthCurrentUser | null) {
    if (!user) {
      bootstrap();
      return;
    }
    const nextScope = user.tenantId + ":" + user.userId;
    if (scope !== nextScope) {
      scope = nextScope;
      loadedAt = 0;
      pending = undefined;
      tenantOptions.value = [];
    }
    const isPlatform = !user.tenantCode || user.tenantCode.toLowerCase() === "platform";
    const name = user.tenantName || (isPlatform ? "平台空间" : user.tenantCode);
    const snapshot: TenantSnapshot = {
      id: user.tenantId,
      code: user.tenantCode,
      name,
      plan: isPlatform ? "SUPREME" : "ENTERPRISE",
      isolationMode: isPlatform ? "PLATFORM" : "SHARED_SCHEMA"
    };

    currentTenant.value = snapshot;

    if (!isPlatform) {
      tenantOptions.value = [snapshot];
    } else {
      if (!tenantOptions.value.some((t) => t.code === snapshot.code)) {
        tenantOptions.value = [snapshot, ...tenantOptions.value];
      }
      if (user.permissions?.some(permission => ["*", "*:*:*", "tenant:query"].includes(permission))) {
        void loadPlatformTenants();
      }
    }
  }

  async function loadPlatformTenants() {
    if (pending) return pending;
    if (Date.now() - loadedAt < 30000) return;
    const requestedScope = scope;
    pending = requestTenants(requestedScope).finally(() => {
      if (requestedScope === scope) pending = undefined;
    });
    return pending;
  }

  async function requestTenants(requestedScope: string) {
    try {
      const rows = await fetchTenantPage();
      if (requestedScope !== scope) return;
      loadedAt = Date.now();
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
        tenantOptions.value = mapped;
      }
    } catch {
      // Ignore if user doesn't have tenant:query permission
    }
  }

  function bootstrap(user?: AuthCurrentUser | null) {
    if (user) {
      syncWithUser(user);
      return;
    }

    scope = "";
    pending = undefined;
    loadedAt = 0;
    const subdomain = extractSubdomainTenant();
    if (subdomain && subdomain !== "platform") {
      const tenantSnap: TenantSnapshot = {
        id: 0,
        code: subdomain,
        name: subdomain,
        plan: "ENTERPRISE",
        isolationMode: "SHARED_SCHEMA"
      };
      currentTenant.value = tenantSnap;
      tenantOptions.value = [tenantSnap];
      return;
    }

    currentTenant.value = { ...PLATFORM_DEFAULT };
    tenantOptions.value = [{ ...PLATFORM_DEFAULT }];
  }

  function switchTenant(code: string, redirect = "/") {
    if (code === currentTenant.value?.code) return;
    if (!/^[a-z0-9][a-z0-9_-]*$/i.test(code)) return;
    const target = new URL("/login", window.location.origin);
    const subdomain = extractSubdomainTenant();
    if (subdomain) target.hostname = code + target.hostname.slice(subdomain.length);
    rememberPortalContext({ tenantCode: code });
    const destination = /^\/(?!\/)/.test(redirect) ? redirect : "/";
    target.search = new URLSearchParams({ tenantCode: code, switchSpace: "1", redirect: destination }).toString();
    window.location.assign(target.href);
  }

  return {
    currentTenant,
    tenantOptions,
    bootstrap,
    syncWithUser,
    switchTenant,
    loadPlatformTenants
  };
});
