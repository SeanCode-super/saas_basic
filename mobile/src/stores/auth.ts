import { create } from "zustand";
import Taro from "@tarojs/taro";
import { storage } from "@/platform/bridge";
import { mobileApi, type MobileUser } from "@/services/api";
import { currentMobileWorkspace, setCurrentWorkspace, workspaceApi, type Workspace, type WorkspaceHome } from "@/services/workspaces";
import {
  bumpMobileLoginEpoch, clearMobileAuthTokens, currentMobileSession, getMobileTenantCode,
  getMobileToken, getMobileUserRaw, request, requestFence, setMobileAuthTokens,
  setMobileTenantCode, setMobileTenantId, setMobileUserRaw
} from "@/services/request";
import { bumpSessionGeneration } from "@/utils/warm-cache";
import {
  authorizeReOffline, clearLegacyCaches, isOfflineNetworkError, resumeReOffline,
  suspendReOfflineSession, wipeReOfflineSnapshotsOnRevoke
} from "@/utils/re-offline-cache";
import { verifiedWorkspace } from "@/utils/workspace-policy";

interface MobileAuthState {
  token: string;
  tenantCode: string;
  user: MobileUser | null;
  home: WorkspaceHome | null;
  bootstrapped: boolean;
  offline: boolean;
  issue: string;
  bootstrap: () => Promise<void>;
  login: (payload: Parameters<typeof mobileApi.login>[0]) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<MobileUser>;
  switchWorkspace: (workspace: Workspace, totpCode?: string) => Promise<void>;
  expire: () => void;
}

const SIGN_IN_TENANT = "saas_mobile_sign_in_tenant";

function persistUser(user: MobileUser, ws: Workspace) {
  setCurrentWorkspace(ws);
  setMobileUserRaw(user);
  setMobileTenantCode(user.tenantCode);
  setMobileTenantId(user.tenantId);
}

async function verify(candidateToken?: string, expected?: Workspace) {
  const start = Date.now();
  const [user, home] = await Promise.all([
    request<MobileUser>({ url: "/api/auth/me", silent: true, candidateToken }),
    workspaceApi.home(candidateToken)
  ]);
  const workspace = verifiedWorkspace(home, user, expected);
  return { user, home, workspace, start };
}

function authorizationStamp(user: MobileUser, ws: Workspace) {
  return JSON.stringify([ws.workspacePublicId, ws.version, ws.kind, ws.role, String(user.userId ?? user.id),
    user.userPublicId, [...(user.permissions || [])].sort(), [...(user.roleIds || [])].sort(), [...(user.featureFlags || [])].sort()]);
}

export const useAuthStore = create<MobileAuthState>((set, get) => {
  let refreshing: Promise<MobileUser> | undefined;
  let switching = false;

  function expire() {
    if (!currentMobileSession()) return;
    refreshing = undefined;
    clearMobileAuthTokens();
    const signInTenant = storage.get<string>(SIGN_IN_TENANT);
    if (signInTenant) setMobileTenantCode(signInTenant);
    setCurrentWorkspace(null);
    wipeReOfflineSnapshotsOnRevoke();
    bumpSessionGeneration();
    bumpMobileLoginEpoch();
    set({ token: "", user: null, home: null, offline: false, bootstrapped: true, issue: "" });
  }

  async function apply(session: Awaited<ReturnType<typeof mobileApi.login>>, expected?: Workspace) {
    const check = requestFence();
    if (!session.accessToken) throw new Error("未收到有效会话，请重试");
    const { user, home, workspace, start } = await verify(session.accessToken, expected);
    check();
    if (session.currentUser && (String(session.currentUser.tenantId) !== String(user.tenantId) ||
        String(session.currentUser.userId ?? session.currentUser.id) !== String(user.userId ?? user.id))) {
      throw new Error("目标空间身份不一致，请刷新后重试");
    }
    refreshing = undefined;
    if (expected) suspendReOfflineSession();
    else {
      wipeReOfflineSnapshotsOnRevoke();
      storage.set(SIGN_IN_TENANT, user.tenantCode);
    }
    bumpSessionGeneration();
    setMobileAuthTokens(session.accessToken, session.refreshToken);
    if (getMobileToken() !== session.accessToken) throw new Error("无法保存会话，请检查本机存储");
    bumpMobileLoginEpoch();
    persistUser(user, workspace);
    await authorizeReOffline(user, workspace, home, start);
    set({ token: session.accessToken, tenantCode: user.tenantCode, user, home, bootstrapped: true, offline: false, issue: "" });
  }

  async function refresh() {
    const check = requestFence();
    const token = getMobileToken();
    if (!token) throw new Error("请先登录");
    try {
      const { user, home, workspace, start } = await verify();
      check();
      const old = getMobileUserRaw<MobileUser>();
      const previous = currentMobileWorkspace();
      const changed = old && previous && authorizationStamp(old, previous) !== authorizationStamp(user, workspace);
      if (changed) {
        wipeReOfflineSnapshotsOnRevoke();
        bumpSessionGeneration();
      }
      persistUser(user, workspace);
      await authorizeReOffline(user, workspace, home, start);
      set({ token, tenantCode: user.tenantCode, user, home, bootstrapped: true, offline: false, issue: "" });
      if (changed && typeof window !== "undefined") window.location.replace(window.location.pathname + "#/pages/index/index");
      return user;
    } catch (error: any) {
      check();
      if (error?.statusCode === 403 || ["WORKSPACE_VERSION_CHANGED", "WORKSPACE_REVOKED", "AUTH_FORBIDDEN"].includes(error?.code)) {
        Taro.eventCenter.trigger("mobile-session-expired");
      }
      throw error;
    }
  }

  return {
    token: getMobileToken(), tenantCode: getMobileTenantCode(), user: null, home: null,
    bootstrapped: false, offline: false, issue: "", expire,
    bootstrap: async () => {
      clearLegacyCaches();
      if (!getMobileToken()) {
        set({ bootstrapped: true, token: "", issue: "" });
        return;
      }
      try {
        await get().refreshUser();
      } catch (error: any) {
        if (error?.code === "STALE_SESSION" || !getMobileToken()) return;
        const restored = isOfflineNetworkError(error) && await resumeReOffline();
        if (restored) {
          persistUser(restored.user, restored.workspace);
          set({ user: restored.user, tenantCode: restored.user.tenantCode, offline: true, home: null, bootstrapped: true, issue: "" });
          return;
        }
        set({ bootstrapped: true, issue: "无法核实当前登录空间，请联网重试" });
      }
    },
    login: async (payload) => {
      const session = await mobileApi.login({ ...payload, tenantCode: payload.tenantCode?.trim() || undefined,
        terminalCode: payload.terminalCode || "h5" });
      await apply(session);
    },
    switchWorkspace: async (target, totpCode) => {
      const home = get().home;
      const member = home?.workspaces.find((w) => w.workspacePublicId === target.workspacePublicId && w.version === target.version);
      if (switching || home?.operator || !member || member.current || member.kind === "PLATFORM") {
        throw new Error("当前无法切换到该空间，请刷新列表");
      }
      switching = true;
      try {
        const session = await workspaceApi.switch(member, totpCode);
        await apply(session, member);
      } finally { switching = false; }
    },
    logout: async () => {
      const check = requestFence();
      try { await mobileApi.logout(); } catch { /* offline logout must still erase data */ }
      if (!getMobileToken()) return;
      check();
      expire();
    },
    refreshUser: () => {
      if (refreshing) return refreshing;
      const pending = refresh().finally(() => { if (refreshing === pending) refreshing = undefined; });
      refreshing = pending;
      return pending;
    }
  };
});
