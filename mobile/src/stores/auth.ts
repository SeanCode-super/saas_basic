import { create } from "zustand";
import { mobileApi, type MobileUser } from "@/services/api";
import {
  clearMobileAuthTokens,
  getMobileTenantCode,
  getMobileToken,
  setMobileAuthTokens,
  setMobileTenantCode
} from "@/services/request";

interface MobileAuthState {
  token: string;
  tenantCode: string;
  user: MobileUser | null;
  bootstrapped: boolean;
  bootstrap: () => Promise<void>;
  login: (payload: { tenantCode: string; username: string; password: string }) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

export const useAuthStore = create<MobileAuthState>((set) => ({
  token: getMobileToken(),
  tenantCode: getMobileTenantCode(),
  user: null,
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
      set({ token, tenantCode: user.tenantCode || tenantCode, user, bootstrapped: true });
    } catch {
      clearMobileAuthTokens();
      set({ token: "", tenantCode, user: null, bootstrapped: true });
    }
  },

  login: async ({ tenantCode, username, password }) => {
    setMobileTenantCode(tenantCode);
    const res = await mobileApi.login({ tenantCode, username, password });
    setMobileAuthTokens(res.accessToken, res.refreshToken);
    const user = res.currentUser || (await mobileApi.me());
    set({ token: res.accessToken, tenantCode: user.tenantCode || tenantCode, user, bootstrapped: true });
  },

  logout: async () => {
    try {
      await mobileApi.logout();
    } catch {
      // ignore
    }
    clearMobileAuthTokens();
    set({ token: "", user: null, bootstrapped: true });
  },

  refreshUser: async () => {
    const user = await mobileApi.me();
    set({ user });
  }
}));
