import { create } from "zustand";
import { queryClient } from "@/app/queryClient";
import { clearPersistedQueryCache } from "@/app/queryPersister";
import { clearCachedMenus, useMenuStore } from "@/stores/menu";
import { useTabsStore } from "@/stores/tabs";

import {
  fetchCurrentUser,
  fetchWorkspaceHome,
  loginByPassword,
  loginBySso,
  logoutSession,
  switchWorkspace,
  upgradeWorkspaceToTeam,
  verifyWorkspaceUser,
  type AuthCurrentUser,
  type AuthLoginRequest,
  type AuthLoginResponse,
  type WorkspaceHome
} from "@saas-basics/core-sdk/api/auth";
import { buildPortalLoginUrl, configureAuthBridge, http } from "@saas-basics/core-sdk";
import {
  isPlatformTenantSubject,
  isSuperAdminSubject,
  subjectHasButtonPermission,
  subjectHasFeature,
  subjectHasPermission
} from "@saas-basics/shared-domain";
import { activatePersistedQueryCache, buildCacheScope } from "@/app/queryPersister";
import {
  assertCurrentSession,
  commitExclusively,
  persistUser,
  readSessionKey,
  REFRESH_KEY,
  removeSession,
  replaceWorkspaceDocument,
  abortSession,
  sessionSignal,
  TOKEN_KEY,
  writeSession
} from "@/app/workspaceSession";
import { useTenantStore, validateHome } from "./tenant";
import { useThemeStore } from "./theme";

export type LoginPayload = AuthLoginRequest;

interface AuthState {
  token: string;
  refreshToken: string;
  currentUser: AuthCurrentUser | null;
  bootstrapped: boolean;
  bootstrapError: string;
  retiring: boolean;
  switching: boolean;
  bootstrap: () => Promise<void>;
  refreshCurrentUser: () => Promise<AuthCurrentUser | null>;
  refreshWorkspaces: () => Promise<WorkspaceHome>;
  switchTenant: (workspacePublicId: string, totpCode?: string) => Promise<void>;
  upgradePersonalWorkspaceToTeam: (teamName: string | undefined, requestId: string, totpCode?: string) => Promise<void>;
  login: (payload: LoginPayload) => Promise<AuthCurrentUser>;
  reauthenticateAfterPasswordReset: (payload: { username: string; password: string; tenantCode?: string }) => Promise<AuthCurrentUser>;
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
let homeRevision = 0;

function setVerifiedUser(user: AuthCurrentUser, home: WorkspaceHome) {
  useTenantStore.getState().syncWithUser(user, home);
  if (user.locale === "zh-CN" || user.locale === "en-US") useThemeStore.getState().setLocale(user.locale);
}

function cacheScope(user: AuthCurrentUser, home: WorkspaceHome) {
  const workspace = home.workspaces.find((row) => row.current)!;
  return JSON.stringify([
    buildCacheScope(user.tenantCode, user.userId), workspace.workspacePublicId, workspace.version,
    user.sessionPublicId || user.sessionId, user.organizationContext?.assignmentPublicId
  ]);
}

export function resetSessionData(retire = false) {
  abortSession(retire);
  clearPersistedQueryCache();
  queryClient.clear();
  clearCachedMenus();
  useMenuStore.getState().clear();
  useTabsStore.getState().reset();
  useTenantStore.getState().clear();
  try {
    sessionStorage.removeItem("re:studio:idea");
    // Legacy advisor cards are keyed only by a local user ID, which may overlap across tenants.
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key?.startsWith("re_advisor_card_")) localStorage.removeItem(key);
    }
  } catch {
    // In-memory state and requests have already been discarded.
  }
}

function leaveDocument(path: string) {
  if (useAuthStore.getState().retiring) return;
  useAuthStore.setState({ retiring: true, currentUser: null, token: "", refreshToken: "" });
  resetSessionData(true);
  replaceWorkspaceDocument(path);
}

function sessionChangedElsewhere() {
  const { token, retiring } = useAuthStore.getState();
  const next = readSessionKey(TOKEN_KEY);
  if (retiring || token === next) return;
  leaveDocument(next ? "/dashboard" : buildPortalLoginUrl());
}

async function completeLogin(response: AuthLoginResponse) {
  if (!response.accessToken || !response.currentUser?.userId) throw new Error("登录信息不完整，请重新登录");
  const { currentUser, accessToken } = response;
  const home = validateHome(currentUser, await fetchWorkspaceHome(accessToken));
  return commitExclusively("", () => {
    writeSession(response);
    resetSessionData();
    setVerifiedUser(currentUser, home);
    useAuthStore.setState({
      token: accessToken, refreshToken: response.refreshToken ?? "", currentUser,
      bootstrapped: true, bootstrapError: ""
    });
    void activatePersistedQueryCache(cacheScope(currentUser, home));
    return currentUser;
  });
}

export const useAuthStore = create<AuthState>((set, get) => ({
  token: readSessionKey(TOKEN_KEY),
  refreshToken: readSessionKey(REFRESH_KEY),
  currentUser: null,
  bootstrapped: false,
  bootstrapError: "",
  retiring: false,
  switching: false,

  setAccessToken(token) {
    assertCurrentSession(get().token);
    localStorage.setItem(TOKEN_KEY, token);
    set({ token });
  },

  updateUserSnapshot(partial) {
    const { currentUser, token, retiring } = get();
    if (!currentUser || retiring || (partial.tenantCode && partial.tenantCode !== currentUser.tenantCode) ||
        (partial.userId && String(partial.userId) !== String(currentUser.userId))) return;
    assertCurrentSession(token);
    const merged = { ...currentUser, ...partial };
    persistUser(merged);
    set({ currentUser: merged });
  },

  async refreshCurrentUser() {
    if (!get().token || get().retiring) return null;
    const signal = sessionSignal();
    const [user, home] = await Promise.all([fetchCurrentUser(), fetchWorkspaceHome()]);
    signal.throwIfAborted();
    assertCurrentSession(get().token);
    validateHome(user, home, useTenantStore.getState().current ?? undefined);
    persistUser(user);
    setVerifiedUser(user, home);
    set({ currentUser: user });
    return user;
  },

  async refreshWorkspaces() {
    const { currentUser, retiring } = get();
    const { current } = useTenantStore.getState();
    if (!currentUser || !current || retiring) throw new Error("请重新登录");
    const revision = ++homeRevision;
    const signal = sessionSignal();
    const home = await fetchWorkspaceHome();
    signal.throwIfAborted();
    assertCurrentSession(get().token);
    const next = home.workspaces.find((row) => row.current);
    if (revision === homeRevision && (!next || next.version !== current.version ||
        next.workspacePublicId !== current.workspacePublicId || home.accountCode !== useTenantStore.getState().home?.accountCode)) {
      // Never apply a new authorization version to an already mounted business view.
      leaveDocument("/dashboard");
      throw new Error("工作区权限已变化，正在重新核验。");
    }
    const verified = validateHome(currentUser, home, current);
    if (revision === homeRevision) useTenantStore.getState().syncWithUser(currentUser, verified);
    return verified;
  },

  async switchTenant(workspacePublicId, totpCode) {
    const { currentUser, token, switching, retiring } = get();
    const { home } = useTenantStore.getState();
    const target = home?.workspaces.find((row) => row.workspacePublicId === workspacePublicId);
    if (!currentUser || !token || retiring || !home?.accountCode || home.operator || isPlatformTenantSubject(currentUser) ||
        !target || target.current || target.kind === "PLATFORM" || !target.version) {
      throw new Error("该空间不在本人可切换的工作区内");
    }
    if (switching) throw new Error("正在切换工作区");
    assertCurrentSession(token);
    set({ switching: true });
    try {
      const response = await switchWorkspace({ workspacePublicId, version: target.version, totpCode });
      if (!response.accessToken || response.accessToken === token || !response.currentUser?.userId) {
        throw new Error("未取得新的工作区凭据，请重试");
      }
      const [user, nextHome] = await Promise.all([
        verifyWorkspaceUser(response.accessToken), fetchWorkspaceHome(response.accessToken)
      ]);
      const verified = validateHome(user, nextHome, target);
      if (verified.accountCode !== home.accountCode || String(user.userId) !== String(response.currentUser.userId) ||
          String(user.sessionId) !== String(response.currentUser.sessionId) ||
          String(user.tenantId) !== String(response.currentUser.tenantId)) {
        throw new Error("工作区身份不一致，请刷新列表后重试");
      }
      await commitExclusively(token, () => {
        writeSession({ ...response, currentUser: user });
        set({ retiring: true, currentUser: null, token: "", refreshToken: "" });
        resetSessionData(true);
        useTenantStore.getState().syncWithUser(user, verified);
        replaceWorkspaceDocument("/dashboard");
      });
    } finally {
      set({ switching: false });
    }
  },

  async upgradePersonalWorkspaceToTeam(teamName, requestId, totpCode) {
    const { currentUser, token, switching, retiring } = get();
    const { current, home } = useTenantStore.getState();
    if (!currentUser || !token || retiring || !home?.accountCode || home.operator || !current || current.kind !== "PERSONAL") {
      throw new Error("仅当前活跃的个人空间支持原地升级为团队空间");
    }
    if (switching) throw new Error("正在切换或升级工作区");
    assertCurrentSession(token);
    set({ switching: true });
    try {
      const response = await upgradeWorkspaceToTeam({ teamName, requestId, totpCode });
      if (!response.accessToken || !response.currentUser?.userId) {
        throw new Error("升级完成但未取得新的工作区凭据，请重新登录");
      }
      const [user, nextHome] = await Promise.all([
        verifyWorkspaceUser(response.accessToken),
        fetchWorkspaceHome(response.accessToken)
      ]);
      const verified = validateHome(user, nextHome);
      await commitExclusively(token, () => {
        writeSession({ ...response, currentUser: user });
        set({ retiring: true, currentUser: null, token: "", refreshToken: "" });
        resetSessionData(true);
        useTenantStore.getState().syncWithUser(user, verified);
        replaceWorkspaceDocument("/apps/real_estate/work/today");
      });
    } finally {
      set({ switching: false });
    }
  },

  async bootstrap() {
    if (inflightBootstrap) return inflightBootstrap;
    if (get().retiring || (get().bootstrapped && !get().bootstrapError)) return;
    if (!get().token) {
      set({ bootstrapped: true });
      return;
    }
    set({ bootstrapError: "", bootstrapped: false });
    const signal = sessionSignal();
    inflightBootstrap = get().refreshCurrentUser()
      .then(async (user) => {
        const { home } = useTenantStore.getState();
        if (!user || !home) throw new Error("未取得工作区授权");
        await activatePersistedQueryCache(cacheScope(user, home));
        signal.throwIfAborted();
        assertCurrentSession(get().token);
        set({ bootstrapped: true });
      })
      .catch(() => {
        if (get().retiring || signal.aborted) return;
        sessionChangedElsewhere();
        if (get().retiring) return;
        resetSessionData();
        set({ currentUser: null, bootstrapped: true, bootstrapError: "暂时无法核验工作区，请检查网络或重新登录。" });
      })
      .finally(() => { inflightBootstrap = null; });
    return inflightBootstrap;
  },

  async login(payload) {
    return completeLogin(await loginByPassword(payload));
  },

  async reauthenticateAfterPasswordReset(payload) {
    const oldToken = get().token;
    const response = await loginByPassword({
      username: payload.username,
      password: payload.password,
      tenantCode: payload.tenantCode
    });
    if (!response.accessToken || !response.currentUser?.userId) {
      throw new Error("新会话建立失败，请重新登录");
    }
    const { currentUser, accessToken } = response;
    const home = validateHome(currentUser, await fetchWorkspaceHome(accessToken));
    return commitExclusively(oldToken, () => {
      writeSession(response);
      resetSessionData();
      setVerifiedUser(currentUser, home);
      useAuthStore.setState({
        token: accessToken,
        refreshToken: response.refreshToken ?? "",
        currentUser,
        bootstrapped: true,
        bootstrapError: ""
      });
      void activatePersistedQueryCache(cacheScope(currentUser, home));
      return currentUser;
    });
  },

  async loginWithSso(payload) {
    return completeLogin(await loginBySso(payload));
  },

  async logout() {
    const signal = sessionSignal();
    if (get().token && !get().retiring) {
      try { await logoutSession(); } catch { /* Local sign-out must still work offline. */ }
    }
    if (signal.aborted || get().retiring) return;
    await commitExclusively(get().token, () => {
      removeSession();
      leaveDocument(buildPortalLoginUrl());
    });
  },

  isSuperAdmin: () => isSuperAdminSubject(get().currentUser),
  isPlatformTenant: () => isPlatformTenantSubject(get().currentUser),
  hasPermission: (code) => subjectHasPermission(get().currentUser, code),
  hasButtonPermission: (code) => subjectHasButtonPermission(get().currentUser, code),
  hasFeature: (flag) => subjectHasFeature(get().currentUser, flag)
}));

// The server independently verifies these offline preconditions against the bearer session.
http.interceptors.request.use((config) => {
  const path = config._plainUrl ?? config.url ?? "";
  if (/^\/(?:api\/)?(?:real-estate\/)?offline\//.test(path)) {
    const { current } = useTenantStore.getState();
    if (!current?.workspacePublicId || !current.version || current.kind === "PLATFORM") {
      throw new Error("离线操作前请先核验工作区");
    }
    config.headers.set("X-Workspace-Id", current.workspacePublicId);
    config.headers.set("X-Workspace-Version", current.version);
  }
  return config;
});

configureAuthBridge({
  getWorkspaceContext: () => {
    const { currentUser, retiring } = useAuthStore.getState();
    const { current } = useTenantStore.getState();
    if (!currentUser || !current || retiring) return null;
    const paths = useMenuStore.getState().enabledMenus
      .filter((item) => item.visible && item.menuType === "MENU" && item.routePath)
      .map((item) => item.routePath!.split("?")[0].replace(/\/+$/, ""));
    return { kind: current.kind, user: currentUser, paths };
  },
  getSessionSignal: () => {
    sessionChangedElsewhere();
    return sessionSignal();
  },
  getAccessToken: () => useAuthStore.getState().token || null,
  getRefreshToken: () => useAuthStore.getState().refreshToken || null,
  setAccessToken: (token) => useAuthStore.getState().setAccessToken(token),
  onSessionInvalidated: () => {
    const { token, retiring } = useAuthStore.getState();
    if (!token || retiring) return;
    if (token !== readSessionKey(TOKEN_KEY)) return sessionChangedElsewhere();
    removeSession();
    leaveDocument(buildPortalLoginUrl());
  }
});

if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key === TOKEN_KEY || event.key === null) sessionChangedElsewhere();
  });
  window.addEventListener("pagehide", (event) => {
    if (event.persisted && useAuthStore.getState().token) {
      document.documentElement.style.visibility = "hidden";
      resetSessionData(true);
    }
  });
  window.addEventListener("pageshow", (event) => {
    if (event.persisted && sessionSignal().aborted) replaceWorkspaceDocument("/dashboard");
    else sessionChangedElsewhere();
  });
}
