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

export function normalizeTabKey(rawPath: string): string {
  const clean = (rawPath || "").replace(/\/+$/, "") || "/";
  if (clean === "/dashboard") return "/dashboard";
  const detailMatch = clean.match(/^(\/apps\/[^/]+\/[^/]+\/[^/]+)(?:\/\d+)?$/);
  return detailMatch ? detailMatch[1] : clean;
}

interface TabsState {
  tabs: VisitedTab[];
  addTab: (tab: VisitedTab) => void;
  closeTab: (path: string) => VisitedTab | null;
  closeOthers: (path: string) => void;
  closeLeft: (path: string) => void;
  closeRight: (path: string) => void;
  closeAll: () => void;
  pruneTabs: (predicate: (tab: VisitedTab) => boolean) => void;
  setAnchorTab: (anchor: VisitedTab, dropPaths?: string[]) => void;
  reset: () => void;
}

export const useTabsStore = create<TabsState>((set, get) => ({
  tabs: [HOME_TAB],

  addTab(tab) {
    if (!tab.path || tab.path === "/" || tab.path === "/login") return;
    const key = normalizeTabKey(tab.path);
    const existing = get().tabs;
    const idx = existing.findIndex((t) => normalizeTabKey(t.path) === key);
    if (idx >= 0) {
      const next = [...existing];
      next[idx] = { ...next[idx], ...tab, path: key, affix: key === "/dashboard" || next[idx].affix };
      set({ tabs: next });
      return;
    }
    const next = [...existing, { ...tab, path: key, affix: key === "/dashboard" || tab.affix }].slice(-16);
    set({ tabs: next });
  },

  closeTab(path) {
    const key = normalizeTabKey(path);
    const existing = get().tabs;
    const targetIdx = existing.findIndex((t) => normalizeTabKey(t.path) === key);
    if (targetIdx < 0 || existing[targetIdx].affix) return null;
    const next = existing.filter((_, i) => i !== targetIdx);
    set({ tabs: next });
    return next[targetIdx] ?? next[Math.max(0, targetIdx - 1)] ?? HOME_TAB;
  },

  closeOthers(path) {
    const key = normalizeTabKey(path);
    set({
      tabs: get().tabs.filter((t) => t.affix || normalizeTabKey(t.path) === key)
    });
  },

  closeLeft(path) {
    const key = normalizeTabKey(path);
    const existing = get().tabs;
    const idx = existing.findIndex((t) => normalizeTabKey(t.path) === key);
    if (idx <= 0) return;
    set({
      tabs: existing.filter((t, i) => t.affix || i >= idx)
    });
  },

  closeRight(path) {
    const key = normalizeTabKey(path);
    const existing = get().tabs;
    const idx = existing.findIndex((t) => normalizeTabKey(t.path) === key);
    if (idx < 0) return;
    set({
      tabs: existing.filter((t, i) => t.affix || i <= idx)
    });
  },

  closeAll() {
    set({ tabs: [HOME_TAB] });
  },

  pruneTabs(predicate) {
    const next = get().tabs.filter((t) => t.affix || predicate(t));
    set({ tabs: next.length > 0 ? next : [HOME_TAB] });
  },

  setAnchorTab(anchor, dropPaths = []) {
    const anchorKey = normalizeTabKey(anchor.path);
    const dropSet = new Set(dropPaths.map(normalizeTabKey));
    const filtered = get().tabs.filter((t) => {
      const k = normalizeTabKey(t.path);
      return !dropSet.has(k);
    });
    const hasAnchor = filtered.some((t) => normalizeTabKey(t.path) === anchorKey);
    const next = hasAnchor
      ? filtered.map((t) =>
          normalizeTabKey(t.path) === anchorKey ? { ...t, ...anchor, path: anchorKey, affix: true } : t
        )
      : [{ ...anchor, path: anchorKey, affix: true }, ...filtered];
    set({ tabs: next });
  },

  reset() {
    set({ tabs: [HOME_TAB] });
  }
}));
