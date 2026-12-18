import type { ComponentType, LazyExoticComponent, ReactNode } from "react";

export type PluginViewComponent = ComponentType<Record<string, unknown>> | LazyExoticComponent<ComponentType<Record<string, unknown>>>;

export interface PluginRouteRecord {
  path: string;
  title: string;
  component: PluginViewComponent;
  layout?: "console" | "blank";
  public?: boolean;
  permissionCode?: string;
  featureFlag?: string;
}

export interface PluginSlotContext {
  activeKbId?: number;
  activeKbCode?: string;
  activeKbCategory?: string;
  onKnowledgeSynced?: (kbId?: number) => void;
  currentTenantId?: number;
  currentTenantCode?: string;
  currentTenantName?: string;
  isPlatformScope?: boolean;
  isSuperAdmin?: boolean;
  currentUser?: unknown;
  onUserUpdated?: (user: unknown) => void;
  enabledRealEstatePaths?: string[];
  hasPermission: (code?: string) => boolean;
  hasFeature: (flag?: string) => boolean;
}

export type PluginSlotName =
  | "shell.header.right"
  | "shell.notification.replace"
  | "shell.sidebar.header"
  | "ai.knowledge.header-actions"
  | "dashboard.widgets"
  | "dashboard.override";

export interface PluginSlotContribution {
  id: string;
  slot: PluginSlotName;
  order?: number;
  render: (ctx: PluginSlotContext) => ReactNode;
}

export interface MobilePluginPageManifest {
  path: string;
  title: string;
  tabBar?: boolean;
  icon?: string;
  permissionCode?: string;
}

export interface FrontendPluginManifest {
  id: string;
  name: string;
  version: string;
  appCode?: string;
  routes?: PluginRouteRecord[];
  /**
   * Maps legacy/database menu `componentPath` keys (e.g. `@/views/real_estate/...`)
   * to lazy React page components without modifying core router code.
   */
  viewResolvers?: Record<string, () => Promise<{ default: ComponentType<Record<string, unknown>> }>>;
  slots?: PluginSlotContribution[];
  mobilePages?: MobilePluginPageManifest[];
  /** Optional route data/chunk prefetcher invoked on hover, pointerdown, and atomic navigation. */
  prefetchRoute?: (path: string, queryClient: unknown) => Promise<void> | void;
  onMount?: () => void;
  onUnmount?: () => void;
}

type Listener = () => void;

const plugins = new Map<string, FrontendPluginManifest>();
const listeners = new Set<Listener>();

function notify(): void {
  listeners.forEach((fn) => fn());
}

export const pluginRegistry = {
  register(manifest: FrontendPluginManifest): void {
    if (plugins.has(manifest.id)) {
      plugins.get(manifest.id)?.onUnmount?.();
    }
    plugins.set(manifest.id, manifest);
    manifest.onMount?.();
    notify();
  },

  unregister(id: string): void {
    const existing = plugins.get(id);
    if (!existing) return;
    existing.onUnmount?.();
    plugins.delete(id);
    notify();
  },

  getAll(): FrontendPluginManifest[] {
    return Array.from(plugins.values());
  },

  getRoutes(): PluginRouteRecord[] {
    return Array.from(plugins.values()).flatMap((p) => p.routes ?? []);
  },

  getSlots(slot: PluginSlotName): PluginSlotContribution[] {
    return Array.from(plugins.values())
      .flatMap((p) => p.slots ?? [])
      .filter((item) => item.slot === slot)
      .sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
  },

  resolveViewComponent(
    componentPath: string
  ): (() => Promise<{ default: ComponentType<Record<string, unknown>> }>) | null {
    const normalized = componentPath.trim().replace(/\.vue$/i, "");
    for (const plugin of plugins.values()) {
      if (!plugin.viewResolvers) continue;
      for (const [key, loader] of Object.entries(plugin.viewResolvers)) {
        const cleanKey = key.trim().replace(/\.vue$/i, "").replace(/\.tsx$/i, "");
        if (cleanKey === normalized || normalized.endsWith(cleanKey) || cleanKey.endsWith(normalized)) {
          return loader;
        }
      }
    }
    return null;
  },

  async prefetchRoute(path: string, queryClient: unknown): Promise<void> {
    const tasks: Array<Promise<void>> = [];
    for (const plugin of plugins.values()) {
      if (typeof plugin.prefetchRoute === "function") {
        const res = plugin.prefetchRoute(path, queryClient);
        if (res && typeof (res as Promise<void>).then === "function") {
          tasks.push((res as Promise<void>).catch(() => undefined));
        }
      }
    }
    if (tasks.length > 0) {
      await Promise.all(tasks);
    }
  },

  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }
};
