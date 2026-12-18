import { create } from "zustand";
import { mobileApi, type MobileUser } from "@/services/api";
import {
  bumpMobileLoginEpoch,
  clearMobileAuthTokens,
  getMobileTenantCode,
  getMobileToken,
  getMobileUserRaw,
  setMobileAuthTokens,
  setMobileTenantCode,
  setMobileTenantId,
  setMobileUserRaw
} from "@/services/request";

interface MobileAuthState {
  token: string;
  tenantCode: string;
  user: MobileUser | null;
  bootstrapped: boolean;
  bootstrap: () => Promise<void>;
  login: (payload: {
    tenantCode?: string;
    clientId?: string;
    terminalCode?: string;
    totpCode?: string;
    username: string;
    password: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<MobileUser | null>;
}

function persistUser(user: MobileUser | null) {
  setMobileUserRaw(user);
  if (user?.tenantCode) setMobileTenantCode(user.tenantCode);
  if (user?.tenantId) setMobileTenantId(user.tenantId);
}

export const useAuthStore = create<MobileAuthState>((set) => ({
  token: getMobileToken(),
  tenantCode: getMobileTenantCode(),
  user: getMobileUserRaw<MobileUser>(),
  bootstrapped: false,

  bootstrap: async () => {
    const token = getMobileToken();
    const tenantCode = getMobileTenantCode();
    if (!token) {
      set({ token: "", tenantCode, user: null, bootstrapped: true });
      return;
    }
    try {
      const user = await mobileApi.me();
      persistUser(user);
      set({ token, tenantCode: user.tenantCode || tenantCode, user, bootstrapped: true });
    } catch {
      clearMobileAuthTokens();
      bumpMobileLoginEpoch();
      set({ token: "", tenantCode, user: null, bootstrapped: true });
    }
  },

  login: async ({ tenantCode, clientId, terminalCode, totpCode, username, password }) => {
    const cleanTenant = tenantCode?.trim() || "platform";
    setMobileTenantCode(cleanTenant);
    const res = await mobileApi.login({
      tenantCode: tenantCode?.trim() || undefined,
      clientId,
      terminalCode: terminalCode || "h5",
      totpCode,
      username,
      password
    });
    setMobileAuthTokens(res.accessToken, res.refreshToken);
    bumpMobileLoginEpoch();
    const user = res.currentUser || (await mobileApi.me());
    persistUser(user);
    set({ token: res.accessToken, tenantCode: user.tenantCode || cleanTenant, user, bootstrapped: true });
  },

  logout: async () => {
    try {
      await mobileApi.logout();
    } catch {
      // ignore
    }
    clearMobileAuthTokens();
    bumpMobileLoginEpoch();
    set({ token: "", user: null, bootstrapped: true });
  },

  refreshUser: async () => {
    const user = await mobileApi.me();
    persistUser(user);
    set({ user, tenantCode: user.tenantCode || getMobileTenantCode() });
    return user;
  }
}));
