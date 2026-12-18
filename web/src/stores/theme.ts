import { create } from "zustand";
import type { AppLocale } from "@saas-basics/shared-domain";

export type ThemeMode = "light" | "dark" | "system";
export type ThemePreset = "standard" | "graphite" | "sage" | "warm" | "navy";
export type TableDensity = "comfortable" | "compact";

const MODE_KEY = "sb-theme-mode";
const PRESET_KEY = "sb-theme-preset-v3";
const DENSITY_KEY = "sb-table-density";
const LOCALE_KEY = "sb-locale";
const SIDEBAR_KEY = "sb-sidebar-collapsed";

function getSystemDark(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function readMode(): ThemeMode {
  if (typeof localStorage === "undefined") return "light";
  const v = localStorage.getItem(MODE_KEY);
  return v === "dark" || v === "system" ? v : "light";
}

function readPreset(): ThemePreset {
  if (typeof localStorage === "undefined") return "standard";
  const v = localStorage.getItem(PRESET_KEY);
  if (v === "graphite" || v === "sage" || v === "warm" || v === "navy") return v;
  return "standard";
}

function readDensity(): TableDensity {
  if (typeof localStorage === "undefined") return "comfortable";
  return localStorage.getItem(DENSITY_KEY) === "compact" ? "compact" : "comfortable";
}

function readLocale(): AppLocale {
  if (typeof localStorage === "undefined") return "zh-CN";
  return localStorage.getItem(LOCALE_KEY) === "en-US" ? "en-US" : "zh-CN";
}

function applyThemeToDom(mode: ThemeMode, preset: ThemePreset, density: TableDensity): boolean {
  const dark = mode === "system" ? getSystemDark() : mode === "dark";
  if (typeof document !== "undefined") {
    document.documentElement.classList.toggle("dark", dark);
    document.documentElement.style.colorScheme = dark ? "dark" : "light";
    document.documentElement.dataset.preset = preset;
    document.documentElement.dataset.density = density;
  }
  return dark;
}

interface ThemeState {
  mode: ThemeMode;
  preset: ThemePreset;
  density: TableDensity;
  locale: AppLocale;
  sidebarCollapsed: boolean;
  isDark: boolean;
  setMode: (mode: ThemeMode) => void;
  setPreset: (preset: ThemePreset) => void;
  setDensity: (density: TableDensity) => void;
  setLocale: (locale: AppLocale) => void;
  toggleSidebar: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  syncDom: () => void;
}

const initialMode = readMode();
const initialPreset = readPreset();
const initialDensity = readDensity();
const initialDark = applyThemeToDom(initialMode, initialPreset, initialDensity);

export const useThemeStore = create<ThemeState>((set, get) => ({
  mode: initialMode,
  preset: initialPreset,
  density: initialDensity,
  locale: readLocale(),
  sidebarCollapsed: typeof localStorage !== "undefined" && localStorage.getItem(SIDEBAR_KEY) === "1",
  isDark: initialDark,

  setMode(mode) {
    if (typeof localStorage !== "undefined") localStorage.setItem(MODE_KEY, mode);
    const isDark = applyThemeToDom(mode, get().preset, get().density);
    set({ mode, isDark });
  },

  setPreset(preset) {
    if (typeof localStorage !== "undefined") localStorage.setItem(PRESET_KEY, preset);
    const isDark = applyThemeToDom(get().mode, preset, get().density);
    set({ preset, isDark });
  },

  setDensity(density) {
    if (typeof localStorage !== "undefined") localStorage.setItem(DENSITY_KEY, density);
    applyThemeToDom(get().mode, get().preset, density);
    set({ density });
  },

  setLocale(locale) {
    if (typeof localStorage !== "undefined") localStorage.setItem(LOCALE_KEY, locale);
    set({ locale });
  },

  toggleSidebar() {
    const next = !get().sidebarCollapsed;
    if (typeof localStorage !== "undefined") localStorage.setItem(SIDEBAR_KEY, next ? "1" : "0");
    set({ sidebarCollapsed: next });
  },

  setSidebarCollapsed(collapsed) {
    if (typeof localStorage !== "undefined") localStorage.setItem(SIDEBAR_KEY, collapsed ? "1" : "0");
    set({ sidebarCollapsed: collapsed });
  },

  syncDom() {
    const { mode, preset, density } = get();
    const isDark = applyThemeToDom(mode, preset, density);
    set({ isDark });
  }
}));

if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", () => {
    if (useThemeStore.getState().mode === "system") {
      useThemeStore.getState().syncDom();
    }
  });
}
