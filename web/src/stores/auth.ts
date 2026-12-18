import { create } from "zustand";
import {
  fetchCurrentUser,
  loginByPassword,
  loginBySso,
  logoutSession,
  type AuthCurrentUser
} from "@saas-basics/core-sdk/api/auth";
import { buildPortalLoginUrl, configureAuthBridge } from "@saas-basics/core-sdk";
import {
  isPlatformTenantSubject,
  isSuperAdminSubject,
  subjectHasButtonPermission,
  subjectHasFeature,
  subjectHasPermission
} from "@saas-basics/shared-domain";
import { queryClient } from "@/app/queryClient";
import {
  activatePersistedQueryCache,
  buildCacheScope,
  clearPersistedQueryCache
} from "@/app/queryPersister";
import { useTenantStore } from "./tenant";
import { useThemeStore } from "./theme";

const TOKEN_KEY = "sb-access-token";
const REFRESH_KEY = "sb-refresh-token";
const USER_KEY = "sb-current-user";

function readStoredUser(): AuthCurrentUser | null {
  if (typeof localStorage === "undefined") return null;
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AuthCurrentUser;
  } catch {
    return null;
  }
}

function persistUser(user: AuthCurrentUser | null): void {
  if (typeof localStorage === "undefined") return;
  if (user) {
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  } else {
    localStorage.removeItem(USER_KEY);
  }
}

export interface LoginPayload {
  tenantCode?: string;
  clientId?: string;
  terminalCode?: string;
  captchaId?: string;
  captchaCode?: string;
  totpCode?: string;
  username: string;
  password: string;
}

interface AuthState {
  token: string;
  refreshToken: string;
  currentUser: AuthCurrentUser | null;
  bootstrapped: boolean;
  bootstrap: () => Promise<void>;
  refreshCurrentUser: () => Promise<AuthCurrentUser | null>;
  login: (payload: LoginPayload) => Promise<AuthCurrentUser>;
  loginWithSso: (payload: { channel: string; authCode: string; state?: string; tenantCode?: string }) => Promise<AuthCurrentUser>;
  logout: () => Promise<void>;
  updateUserSnapshot: (partial: Partial<AuthCurrentUser>) => void;
  setAccessToken: (token: string) => void;
  isSuperAdmin: () => boolean;
  isPlatformTenant: () => boolean;
  hasPermission: (permissionCode?: string) => boolean;
  hasButtonPermission: (buttonCode?: string) => boolean;
  hasFeature: (featureFlag?: string) => boolean;
}

let inflightBootstrap: Promise<void> | null = null;

export const useAuthStore = create<AuthState>((set, get) => ({
  token: typeof localStorage !== "undefined" ? localStorage.getItem(TOKEN_KEY) ?? "" : "",
  refreshToken: typeof localStorage !== "undefined" ? localStorage.getItem(REFRESH_KEY) ?? "" : "",
  currentUser: readStoredUser(),
  bootstrapped: false,

  setAccessToken(token) {
    if (typeof localStorage !== "undefined") localStorage.setItem(TOKEN_KEY, token);
    set({ token });
  },

  updateUserSnapshot(partial) {
    const curr = get().currentUser;
    if (!curr) return;
    const merged = { ...curr, ...partial };
    persistUser(merged);
    set({ currentUser: merged });
    useTenantStore.getState().syncWithUser(merged);
  },

  async refreshCurrentUser() {
    const token = get().token;
    if (!token) return null;
    const user = await fetchCurrentUser();
    if (get().token !== token) return null;
    persistUser(user);
    set({ currentUser: user });
    if (user.locale === "zh-CN" || user.locale === "en-US") {
      useThemeStore.getState().setLocale(user.locale);
    }
    useTenantStore.getState().syncWithUser(user);
    return user;
  },

  async bootstrap() {
    if (inflightBootstrap) return inflightBootstrap;
    if (get().bootstrapped) return;
    if (!get().token) {
      set({ bootstrapped: true });
      useTenantStore.getState().bootstrap();
      return;
    }

    const cachedUser = get().currentUser;
    if (cachedUser?.userId) {
      // Local-First SWR boot: hydrate tenant + IndexedDB Query cache in ~10ms so F5 renders
      // populated workspace immediately without splash screen, while revalidating session silently.
      useTenantStore.getState().syncWithUser(cachedUser);
      const scope = buildCacheScope(cachedUser.tenantCode, cachedUser.userId);
      inflightBootstrap = activatePersistedQueryCache(scope)
        .catch(() => false)
        .then(() => {
          set({ bootstrapped: true });
          // Silent background session verification
          void get()
            .refreshCurrentUser()
            .catch(async () => {
              await get().logout();
            });
        })
        .finally(() => {
          inflightBootstrap = null;
        });
      return inflightBootstrap;
    }

    inflightBootstrap = get()
      .refreshCurrentUser()
      .then(async (user) => {
        if (user?.userId) {
          await activatePersistedQueryCache(buildCacheScope(user.tenantCode, user.userId));
        }
        set({ bootstrapped: true });
      })
      .catch(async () => {
        await get().logout();
        set({ bootstrapped: true });
      })
      .finally(() => {
        inflightBootstrap = null;
      });
    return inflightBootstrap;
  },

  async login(payload) {
    const res = await loginByPassword(payload);
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(TOKEN_KEY, res.accessToken);
      if (res.refreshToken) localStorage.setItem(REFRESH_KEY, res.refreshToken);
      else localStorage.removeItem(REFRESH_KEY);
    }
    persistUser(res.currentUser);
    queryClient.clear();
    void activatePersistedQueryCache(buildCacheScope(res.currentUser.tenantCode, res.currentUser.userId));
    set({
      token: res.accessToken,
      refreshToken: res.refreshToken ?? "",
      currentUser: res.currentUser,
      bootstrapped: true
    });
    useTenantStore.getState().syncWithUser(res.currentUser);
    return res.currentUser;
  },

  async loginWithSso(payload) {
    const res = await loginBySso(payload);
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(TOKEN_KEY, res.accessToken);
      if (res.refreshToken) localStorage.setItem(REFRESH_KEY, res.refreshToken);
      else localStorage.removeItem(REFRESH_KEY);
    }
    persistUser(res.currentUser);
    queryClient.clear();
    void activatePersistedQueryCache(buildCacheScope(res.currentUser.tenantCode, res.currentUser.userId));
    set({
      token: res.accessToken,
      refreshToken: res.refreshToken ?? "",
      currentUser: res.currentUser,
      bootstrapped: true
    });
    useTenantStore.getState().syncWithUser(res.currentUser);
    return res.currentUser;
  },

  async logout() {
    const token = get().token;
    const prevUser = get().currentUser;
    if (token) {
      try {
        await logoutSession();
      } catch {
        // Ignore network errors during logout
      }
    }
    if (typeof localStorage !== "undefined") {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(REFRESH_KEY);
      localStorage.removeItem(USER_KEY);
    }
    clearPersistedQueryCache(buildCacheScope(prevUser?.tenantCode, prevUser?.userId));
    queryClient.clear();
    set({ token: "", refreshToken: "", currentUser: null, bootstrapped: true });
    useTenantStore.getState().bootstrap();
  },

  isSuperAdmin: () => isSuperAdminSubject(get().currentUser),
  isPlatformTenant: () => isPlatformTenantSubject(get().currentUser),
  hasPermission: (code) => subjectHasPermission(get().currentUser, code),
  hasButtonPermission: (code) => subjectHasButtonPermission(get().currentUser, code),
  hasFeature: (flag) => subjectHasFeature(get().currentUser, flag)
}));

// Wire framework-agnostic HTTP AuthBridge immediately
configureAuthBridge({
  getAccessToken: () => useAuthStore.getState().token || null,
  getRefreshToken: () => useAuthStore.getState().refreshToken || null,
  setAccessToken: (token) => useAuthStore.getState().setAccessToken(token),
  onSessionInvalidated: () => {
    if (typeof localStorage !== "undefined") {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(REFRESH_KEY);
      localStorage.removeItem(USER_KEY);
    }
    clearPersistedQueryCache();
    queryClient.clear();
    useAuthStore.setState({ token: "", refreshToken: "", currentUser: null, bootstrapped: true });
    if (typeof window !== "undefined" && window.location.pathname !== "/login") {
      const redirect = `${window.location.pathname}${window.location.search}`;
      window.location.href = buildPortalLoginUrl(redirect);
    }
  }
});

// Cross-tab logout synchronization
if (typeof window !== "undefined") {
  window.addEventListener("storage", (ev) => {
    if (ev.key === TOKEN_KEY && !ev.newValue && useAuthStore.getState().token) {
      queryClient.clear();
      useAuthStore.setState({ token: "", refreshToken: "", currentUser: null, bootstrapped: true });
    }
  });
}
