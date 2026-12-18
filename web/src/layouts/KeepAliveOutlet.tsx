import { Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocation, useOutlet } from "react-router-dom";
import { ErrorBoundary, Skeleton } from "@saas-basics/ui";
import { normalizeTabKey, useTabsStore } from "@/stores/tabs";

const MAX_CACHED_PANES = 10;

interface CachedPane {
  key: string;
  node: ReactNode;
  version: number;
  lastUsed: number;
}

export interface KeepAliveOutletProps {
  /** Scope string (e.g. `${tenantId}:${userId}`) — changing scope clears all cached views. */
  userScope: string;
  /** Incremented whenever the user clicks "刷新当前页" in TagsView. */
  refreshCounter: number;
}

function resolvePaneKey(pathname: string, userScope: string): string {
  const clean = (pathname || "/").replace(/\/+$/, "") || "/";
  // Plugin namespaces with internal multi-page shells share a single mounted shell pane
  const appMatch = clean.match(/^(\/apps\/[^/]+)(?:\/|$)/);
  if (appMatch) {
    return `plugin-shell:${appMatch[1]}::${userScope}`;
  }
  // Multi-tab platform shells share one pane so switching sub-tabs never remounts
  if (clean === "/iam" || clean.startsWith("/iam/")) return `/iam::${userScope}`;
  if (clean === "/organization" || clean.startsWith("/organization/")) return `/organization::${userScope}`;
  if (clean === "/tenant" || clean.startsWith("/tenant/")) return `/tenant::${userScope}`;
  if (clean === "/workflow" || clean.startsWith("/workflow/")) return `/workflow::${userScope}`;
  if (clean === "/crm" || clean.startsWith("/crm/")) return `/crm::${userScope}`;
  if (clean === "/erp" || clean.startsWith("/erp/")) return `/erp::${userScope}`;
  if (clean === "/audit" || clean.startsWith("/audit/")) return `/audit::${userScope}`;
  if (clean === "/integration" || clean.startsWith("/integration/")) return `/integration::${userScope}`;
  if (clean === "/codegen" || clean.startsWith("/codegen/")) return `/codegen::${userScope}`;
  return `${normalizeTabKey(clean)}::${userScope}`;
}

function paneMatchesOpenTabs(paneKey: string, openTabPaths: string[], userScope: string): boolean {
  for (const tabPath of openTabPaths) {
    if (resolvePaneKey(tabPath, userScope) === paneKey) {
      return true;
    }
  }
  return false;
}

const suspenseFallback = (
  <div className="mx-auto max-w-[1680px] flex flex-col gap-4">
    <Skeleton className="h-8 w-52" />
    <div className="grid grid-cols-4 gap-3">
      <Skeleton className="h-20" />
      <Skeleton className="h-20" />
      <Skeleton className="h-20" />
      <Skeleton className="h-20" />
    </div>
    <Skeleton className="h-72" />
  </div>
);

/**
 * React 19 KeepAlive route cache synchronized with TagsView.
 * Switching between visited routes toggles `display: none` instead of unmounting,
 * eliminating remount refetches, blank flashes, and lost scroll/filter state.
 */
export function KeepAliveOutlet({ userScope, refreshCounter }: KeepAliveOutletProps) {
  const location = useLocation();
  const outlet = useOutlet();
  const tabs = useTabsStore((s) => s.tabs);

  const activeKey = resolvePaneKey(location.pathname, userScope);
  const lastRefreshRef = useRef(refreshCounter);
  const lastScopeRef = useRef(userScope);

  const [panes, setPanes] = useState<CachedPane[]>(() =>
    outlet ? [{ key: activeKey, node: outlet, version: 0, lastUsed: Date.now() }] : []
  );

  // Clear entire cache on user/tenant context switch
  useEffect(() => {
    if (lastScopeRef.current !== userScope) {
      lastScopeRef.current = userScope;
      setPanes(outlet ? [{ key: activeKey, node: outlet, version: 0, lastUsed: Date.now() }] : []);
    }
  }, [userScope, activeKey, outlet]);

  // Register/activate current route pane & refresh active pane when requested
  useEffect(() => {
    if (!outlet) return;
    const isManualRefresh = lastRefreshRef.current !== refreshCounter;
    if (isManualRefresh) {
      lastRefreshRef.current = refreshCounter;
    }

    setPanes((prev) => {
      const now = Date.now();
      const idx = prev.findIndex((p) => p.key === activeKey);
      if (idx >= 0) {
        const current = prev[idx];
        const updated = [...prev];
        updated[idx] = isManualRefresh
          ? { key: activeKey, node: outlet, version: current.version + 1, lastUsed: now }
          : { ...current, node: outlet, lastUsed: now };
        return updated;
      }
      const next = [...prev, { key: activeKey, node: outlet, version: 0, lastUsed: now }];
      if (next.length > MAX_CACHED_PANES) {
        // Evict least-recently-used non-active pane
        let evictIdx = -1;
        let oldest = Infinity;
        for (let i = 0; i < next.length; i++) {
          if (next[i].key !== activeKey && next[i].lastUsed < oldest) {
            oldest = next[i].lastUsed;
            evictIdx = i;
          }
        }
        if (evictIdx >= 0) next.splice(evictIdx, 1);
      }
      return next;
    });
  }, [activeKey, outlet, refreshCounter]);

  // Evict closed tabs when user closes them in TagsView
  useEffect(() => {
    const openPaths = tabs.map((t) => t.path);
    setPanes((prev) => {
      const filtered = prev.filter(
        (p) => p.key === activeKey || paneMatchesOpenTabs(p.key, openPaths, userScope)
      );
      return filtered.length === prev.length ? prev : filtered;
    });
  }, [tabs, activeKey, userScope]);

  // Include active pane synchronously under its final stable key so first-visit routes
  // NEVER mount as a temporary branch and unmount/remount after useEffect commits.
  const renderPanes = useMemo<CachedPane[]>(() => {
    if (!outlet) return panes;
    const idx = panes.findIndex((p) => p.key === activeKey);
    if (idx >= 0) {
      // Keep the active pane's rendered node synced with the current outlet synchronously
      const current = panes[idx];
      if (current.node === outlet) return panes;
      const next = [...panes];
      next[idx] = { ...current, node: outlet };
      return next;
    }
    return [...panes, { key: activeKey, node: outlet, version: 0, lastUsed: 0 }];
  }, [panes, activeKey, outlet]);

  return (
    <>
      {renderPanes.map((pane) => {
        const isActive = pane.key === activeKey;
        return (
          <div
            key={`${pane.key}::v${pane.version}`}
            style={{ display: isActive ? "block" : "none" }}
            aria-hidden={!isActive || undefined}
          >
            <ErrorBoundary resetKey={`${pane.key}:${pane.version}`}>
              <Suspense fallback={suspenseFallback}>{pane.node}</Suspense>
            </ErrorBoundary>
          </div>
        );
      })}
    </>
  );
}
