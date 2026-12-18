import { lazy, type ComponentType, type LazyExoticComponent } from "react";
import { pluginRegistry } from "@saas-basics/plugin-sdk";

type ViewLoader = () => Promise<{ default: ComponentType<Record<string, unknown>> }>;

const viewModules = import.meta.glob<{ default: ComponentType<Record<string, unknown>> }>("../views/**/*.tsx");
const lazyCache = new Map<string, LazyExoticComponent<ComponentType<Record<string, unknown>>>>();

function getOrWrapLazy(key: string, loader: ViewLoader) {
  let cached = lazyCache.get(key);
  if (!cached) {
    cached = lazy(loader);
    lazyCache.set(key, cached);
  }
  return cached;
}

/**
 * Resolves database menu `componentPath` (which may end with `.vue`, e.g. `@/views/iam/IamView.vue`)
 * to its corresponding React `.tsx` view or a registered industry plugin view.
 */
export function resolveMenuViewComponent(
  componentPath?: string | null
): LazyExoticComponent<ComponentType<Record<string, unknown>>> | null {
  if (!componentPath) return null;
  const trimmed = componentPath.trim();

  // 1. Check industry plugins first
  const pluginLoader = pluginRegistry.resolveViewComponent(trimmed);
  if (pluginLoader) {
    return getOrWrapLazy(`plugin:${trimmed}`, pluginLoader);
  }

  // 2. Match built-in React views by normalizing `@/views/.../*.vue` -> `../views/.../*.tsx`
  const relativeTarget = trimmed
    .replace(/^@\/views\//, "")
    .replace(/^\/?views\//, "")
    .replace(/\.vue$/i, ".tsx");
  const normalizedTarget = relativeTarget.endsWith(".tsx") ? relativeTarget : `${relativeTarget}.tsx`;

  const matchedKey = Object.keys(viewModules).find(
    (k) => k === `../views/${normalizedTarget}` || k.endsWith(`/${normalizedTarget}`)
  );

  if (matchedKey && viewModules[matchedKey]) {
    return getOrWrapLazy(matchedKey, viewModules[matchedKey]);
  }
  return null;
}
