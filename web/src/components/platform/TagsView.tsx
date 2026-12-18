import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  ArrowLeftToLine,
  ArrowRightToLine,
  ChevronDown,
  CircleX,
  RefreshCw,
  X,
  XCircle
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  cn
} from "@saas-basics/ui";
import { normalizeTabKey, useTabsStore, type VisitedTab } from "../../stores/tabs";
import { navigateSmooth, prefetchRoute } from "../../router/prefetch";

export interface TagsViewProps {
  onRefreshActiveView?: () => void;
}

export function TagsView({ onRefreshActiveView }: TagsViewProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const smoothNavigate = useCallback(
    (to: string) => {
      void navigateSmooth(navigate, to, { maxGateMs: 120 });
    },
    [navigate]
  );
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const { tabs, closeTab, closeOthers, closeLeft, closeRight, closeAll } = useTabsStore();
  const [ctxMenu, setCtxMenu] = useState<{ open: boolean; x: number; y: number; tag: VisitedTab | null }>({
    open: false,
    x: 0,
    y: 0,
    tag: null
  });

  const currentKey = normalizeTabKey(location.pathname);

  const isActive = useCallback(
    (tab: VisitedTab) => normalizeTabKey(tab.path) === currentKey,
    [currentKey]
  );

  const getActiveTab = useCallback(
    () => tabs.find((t) => normalizeTabKey(t.path) === currentKey) ?? tabs[0],
    [currentKey, tabs]
  );

  // Scroll active tab into view on route change
  useEffect(() => {
    const container = scrollRef.current;
    if (!container) return;
    const activeEl = container.querySelector<HTMLElement>("[data-active-tab='true']");
    activeEl?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
  }, [currentKey, tabs.length]);

  // Alt+W closes active tab
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === "w") {
        const active = getActiveTab();
        if (active && !active.affix) {
          e.preventDefault();
          const fallback = closeTab(active.path);
          if (fallback) smoothNavigate(fallback.fullPath);
        }
      }
      if (e.key === "Escape") {
        setCtxMenu((prev) => (prev.open ? { ...prev, open: false } : prev));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [closeTab, getActiveTab, smoothNavigate]);

  // Dismiss context menu on outside click/scroll/resize
  useEffect(() => {
    if (!ctxMenu.open) return;
    const dismiss = () => setCtxMenu((prev) => ({ ...prev, open: false }));
    document.addEventListener("click", dismiss);
    window.addEventListener("scroll", dismiss, true);
    window.addEventListener("resize", dismiss);
    return () => {
      document.removeEventListener("click", dismiss);
      window.removeEventListener("scroll", dismiss, true);
      window.removeEventListener("resize", dismiss);
    };
  }, [ctxMenu.open]);

  const handleClose = useCallback(
    (tab: VisitedTab, e?: React.MouseEvent) => {
      e?.stopPropagation();
      if (tab.affix) return;
      const wasActive = isActive(tab);
      const fallback = closeTab(tab.path);
      if (wasActive && fallback) {
        smoothNavigate(fallback.fullPath);
      }
    },
    [closeTab, isActive, smoothNavigate]
  );

  const handleRefresh = useCallback(
    async (target?: VisitedTab | null) => {
      const tag = target ?? getActiveTab();
      setCtxMenu((prev) => ({ ...prev, open: false }));
      if (!tag) return;
      if (!isActive(tag)) {
        await navigateSmooth(navigate, tag.fullPath, { maxGateMs: 120 });
      }
      onRefreshActiveView?.();
      window.dispatchEvent(new CustomEvent("sb-refresh-active-view"));
    },
    [getActiveTab, isActive, navigate, onRefreshActiveView]
  );

  const handleCloseOthers = useCallback(
    (target?: VisitedTab | null) => {
      const tag = target ?? getActiveTab();
      setCtxMenu((prev) => ({ ...prev, open: false }));
      if (!tag) return;
      closeOthers(tag.path);
      if (!isActive(tag)) smoothNavigate(tag.fullPath);
    },
    [closeOthers, getActiveTab, isActive, smoothNavigate]
  );

  const handleCloseLeft = useCallback(
    (target?: VisitedTab | null) => {
      const tag = target ?? getActiveTab();
      setCtxMenu((prev) => ({ ...prev, open: false }));
      if (!tag) return;
      closeLeft(tag.path);
      if (!isActive(tag)) smoothNavigate(tag.fullPath);
    },
    [closeLeft, getActiveTab, isActive, smoothNavigate]
  );

  const handleCloseRight = useCallback(
    (target?: VisitedTab | null) => {
      const tag = target ?? getActiveTab();
      setCtxMenu((prev) => ({ ...prev, open: false }));
      if (!tag) return;
      closeRight(tag.path);
      if (!isActive(tag)) smoothNavigate(tag.fullPath);
    },
    [closeRight, getActiveTab, isActive, smoothNavigate]
  );

  const handleCloseAll = useCallback(() => {
    setCtxMenu((prev) => ({ ...prev, open: false }));
    closeAll();
    smoothNavigate("/dashboard");
  }, [closeAll, smoothNavigate]);

  const openContextMenu = (tag: VisitedTab, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const menuWidth = 176;
    const menuHeight = 224;
    const margin = 8;
    const x = Math.min(Math.max(margin, e.clientX), Math.max(margin, window.innerWidth - menuWidth - margin));
    const y = Math.min(Math.max(margin, e.clientY + 4), Math.max(margin, window.innerHeight - menuHeight - margin));
    setCtxMenu({ open: true, x, y, tag });
  };

  return (
    <div className="relative flex h-9 shrink-0 items-center border-b border-line-subtle bg-surface/90 px-3">
      <div
        ref={scrollRef}
        onWheel={(e) => {
          const el = scrollRef.current;
          if (!el || el.scrollWidth <= el.clientWidth) return;
          if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
            el.scrollLeft += e.deltaY;
          }
        }}
        className="flex flex-1 items-center gap-1 overflow-x-auto py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {tabs.map((tab) => {
          const active = isActive(tab);
          return (
            <div
              key={tab.path}
              data-active-tab={active ? "true" : "false"}
              title={`${tab.title}（右键更多操作 / 中键关闭 / Alt+W 关闭当前）`}
              onMouseEnter={() => {
                if (!active) void prefetchRoute(tab.fullPath);
              }}
              onPointerDown={() => {
                if (!active) void prefetchRoute(tab.fullPath);
              }}
              onClick={() => {
                if (!active) smoothNavigate(tab.fullPath);
              }}
              onAuxClick={(e) => {
                if (e.button === 1 && !tab.affix) {
                  e.preventDefault();
                  handleClose(tab, e);
                }
              }}
              onContextMenu={(e) => openContextMenu(tab, e)}
              className={cn(
                "group inline-flex h-[26px] shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-xs transition-all cursor-pointer select-none",
                active
                  ? "border-brand-border bg-brand-soft text-brand-text font-medium shadow-2xs"
                  : "border-transparent text-fg-muted hover:bg-surface-hover hover:text-fg"
              )}
            >
              {active && <span className="h-1.5 w-1.5 rounded-full bg-brand" />}
              <span className="max-w-[144px] truncate">{tab.title}</span>
              {!tab.affix && (
                <button
                  type="button"
                  aria-label={`关闭 ${tab.title}`}
                  onClick={(e) => handleClose(tab, e)}
                  className="rounded p-0.5 text-fg-muted opacity-65 transition-opacity hover:bg-fg/10 hover:text-fg group-hover:opacity-100 cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Right toolbar dropdown */}
      <div className="ml-2 shrink-0 border-l border-line-subtle pl-2">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              title="标签页操作"
              aria-label="标签页操作"
              className="flex h-6 w-6 items-center justify-center rounded-md border border-transparent text-fg-muted transition-colors hover:border-line hover:bg-surface-hover hover:text-fg cursor-pointer"
            >
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-40">
            <DropdownMenuItem onClick={() => handleRefresh()}>
              <RefreshCw className="h-3.5 w-3.5" />
              刷新当前页
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => handleCloseOthers()}>
              <CircleX className="h-3.5 w-3.5" />
              关闭其他页签
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => handleCloseRight()}>
              <ArrowRightToLine className="h-3.5 w-3.5" />
              关闭右侧页签
            </DropdownMenuItem>
            <DropdownMenuItem onClick={handleCloseAll}>
              <XCircle className="h-3.5 w-3.5" />
              关闭全部页签
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Right-click context menu */}
      {ctxMenu.open && ctxMenu.tag && (
        <div
          style={{ left: ctxMenu.x, top: ctxMenu.y }}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-[100] w-44 rounded-xl border border-line bg-surface-elevated p-1 text-xs shadow-xl"
        >
          <button
            type="button"
            onClick={() => handleRefresh(ctxMenu.tag)}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-fg hover:bg-surface-hover cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5 text-fg-muted" />
            刷新当前页
          </button>
          {!ctxMenu.tag.affix && (
            <button
              type="button"
              onClick={() => {
                const target = ctxMenu.tag;
                setCtxMenu((prev) => ({ ...prev, open: false }));
                if (target) handleClose(target);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-fg hover:bg-surface-hover cursor-pointer"
            >
              <X className="h-3.5 w-3.5 text-fg-muted" />
              关闭当前页签
            </button>
          )}
          <div className="my-1 h-px bg-line-subtle" />
          <button
            type="button"
            onClick={() => handleCloseOthers(ctxMenu.tag)}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-fg hover:bg-surface-hover cursor-pointer"
          >
            <CircleX className="h-3.5 w-3.5 text-fg-muted" />
            关闭其他页签
          </button>
          <button
            type="button"
            onClick={() => handleCloseLeft(ctxMenu.tag)}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-fg hover:bg-surface-hover cursor-pointer"
          >
            <ArrowLeftToLine className="h-3.5 w-3.5 text-fg-muted" />
            关闭左侧页签
          </button>
          <button
            type="button"
            onClick={() => handleCloseRight(ctxMenu.tag)}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-fg hover:bg-surface-hover cursor-pointer"
          >
            <ArrowRightToLine className="h-3.5 w-3.5 text-fg-muted" />
            关闭右侧页签
          </button>
          <div className="my-1 h-px bg-line-subtle" />
          <button
            type="button"
            onClick={handleCloseAll}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-danger hover:bg-danger/10 cursor-pointer"
          >
            <XCircle className="h-3.5 w-3.5" />
            关闭全部页签
          </button>
        </div>
      )}
    </div>
  );
}
