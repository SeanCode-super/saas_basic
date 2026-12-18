import { create } from "zustand";

export interface VisitedTab {
  path: string;
  fullPath: string;
  title: string;
  affix?: boolean;
}

const HOME_TAB: VisitedTab = {
  path: "/dashboard",
  fullPath: "/dashboard",
  title: "控制台首页",
  affix: true
};

interface TabsState {
  tabs: VisitedTab[];
  addTab: (tab: VisitedTab) => void;
  closeTab: (path: string) => VisitedTab | null;
  closeOthers: (path: string) => void;
  reset: () => void;
}

export const useTabsStore = create<TabsState>((set, get) => ({
  tabs: [HOME_TAB],

  addTab(tab) {
    if (!tab.path || tab.path === "/login") return;
    const existing = get().tabs;
    const idx = existing.findIndex((t) => t.path === tab.path);
    if (idx >= 0) {
      if (existing[idx].title !== tab.title || existing[idx].fullPath !== tab.fullPath) {
        const next = [...existing];
        next[idx] = { ...next[idx], ...tab };
        set({ tabs: next });
      }
      return;
    }
    const next = [...existing, tab].slice(-12);
    set({ tabs: next });
  },

  closeTab(path) {
    const existing = get().tabs;
    const targetIdx = existing.findIndex((t) => t.path === path);
    if (targetIdx < 0 || existing[targetIdx].affix) return null;
    const next = existing.filter((t) => t.path !== path);
    set({ tabs: next });
    return next[Math.max(0, targetIdx - 1)] ?? HOME_TAB;
  },

  closeOthers(path) {
    set({
      tabs: get().tabs.filter((t) => t.affix || t.path === path)
    });
  },

  reset() {
    set({ tabs: [HOME_TAB] });
  }
}));
