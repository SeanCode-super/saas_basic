import { create } from "zustand";
import { fetchEstateWorkspaceRoles, type WorkspaceRoleView } from "../api";

const STORAGE_PREFIX = "sb-estate-role-view:";

interface EstateJobState {
  roles: WorkspaceRoleView[];
  selectedId: number;
  ready: boolean;
  identity: string;
  error: string;
  load: (identity: string, force?: boolean) => Promise<void>;
  select: (id: number) => void;
  clear: () => void;
}

export const useEstateJobStore = create<EstateJobState>((set, get) => ({
  roles: [],
  selectedId: 0,
  ready: false,
  identity: "",
  error: "",

  load: async (identity, force = false) => {
    const state = get();
    if (!force && state.ready && state.identity === identity) return;
    try {
      const roles = await fetchEstateWorkspaceRoles();
      const saved =
        typeof localStorage !== "undefined" ? Number(localStorage.getItem(STORAGE_PREFIX + identity)) || 0 : 0;
      const validId = roles.some((r) => r.id === saved) ? saved : 0;
      const activeRole = roles.find((r) => r.id === validId);
      set({ roles, selectedId: validId, ready: true, identity, error: "" });
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("sb-menu-filter-changed", {
            detail: { appCode: "real_estate", allowedMenus: activeRole ? activeRole.menus : null }
          })
        );
      }
    } catch (e) {
      set({
        roles: [],
        ready: false,
        identity,
        error: e instanceof Error ? e.message : "岗位视角加载失败"
      });
    }
  },

  select: (id) => {
    const { roles, identity } = get();
    const nextId = roles.some((r) => r.id === id) ? id : 0;
    const activeRole = roles.find((r) => r.id === nextId);
    if (identity && typeof localStorage !== "undefined") {
      localStorage.setItem(STORAGE_PREFIX + identity, String(nextId));
    }
    set({ selectedId: nextId });
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("sb-menu-filter-changed", {
          detail: { appCode: "real_estate", allowedMenus: activeRole ? activeRole.menus : null }
        })
      );
    }
  },

  clear: () => {
    set({ roles: [], selectedId: 0, ready: false, identity: "", error: "" });
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("sb-menu-filter-changed", {
          detail: { appCode: "real_estate", allowedMenus: null }
        })
      );
    }
  }
}));
