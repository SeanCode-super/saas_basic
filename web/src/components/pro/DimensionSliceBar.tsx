import { useEffect, useMemo, useState } from "react";
import { Plus, RotateCcw, Tag, X } from "lucide-react";
import {
  computeDimensionFacets,
  type DimensionAxisConfig,
  type SavedDimensionView
} from "@saas-basics/core-sdk/utils";
import { useAuthStore } from "@/stores/auth";
import { Button, cn } from "@saas-basics/ui";

export interface DimensionSliceBarProps {
  axes: DimensionAxisConfig[];
  rows: object[];
  value: Record<string, string>;
  onChange: (next: Record<string, string>) => void;
  storageKey?: string;
  className?: string;
}

function loadSavedViews(fullKey: string): SavedDimensionView[] {
  if (!fullKey || typeof localStorage === "undefined") return [];
  try {
    const raw = localStorage.getItem(fullKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedDimensionView =>
        Boolean(item && typeof item.id === "string" && typeof item.name === "string" && typeof item.selections === "object")
    );
  } catch {
    return [];
  }
}

export function DimensionSliceBar({
  axes,
  rows,
  value,
  onChange,
  storageKey,
  className
}: DimensionSliceBarProps) {
  const user = useAuthStore((state) => state.currentUser);
  const storageFullKey = storageKey && user ? `sb_dim_views_${user.tenantCode}:${user.userId}:${storageKey}` : "";
  const [savedViews, setSavedViews] = useState<SavedDimensionView[]>(() => loadSavedViews(storageFullKey));
  const [savingView, setSavingView] = useState(false);
  const [draftName, setDraftName] = useState("");

  useEffect(() => {
    setSavedViews(loadSavedViews(storageFullKey));
  }, [storageFullKey]);

  const facets = useMemo(() => computeDimensionFacets(rows, axes, value), [axes, rows, value]);
  const hasActiveSelection = useMemo(() => axes.some((axis) => Boolean(value[axis.key])), [axes, value]);

  if (facets.length === 0) return null;

  const persistViews = (next: SavedDimensionView[]) => {
    setSavedViews(next);
    if (storageFullKey && typeof localStorage !== "undefined") {
      try {
        localStorage.setItem(storageFullKey, JSON.stringify(next));
      } catch {
        // ignore quota errors
      }
    }
  };

  const selectOption = (axisKey: string, nextVal: string) => {
    const next = { ...value };
    if (!nextVal || next[axisKey] === nextVal) {
      delete next[axisKey];
    } else {
      next[axisKey] = nextVal;
    }
    onChange(next);
  };

  const isViewActive = (view: SavedDimensionView) =>
    axes.every((axis) => (value[axis.key] || "") === (view.selections[axis.key] || ""));

  const commitSaveBookmark = () => {
    const name = draftName.trim();
    if (!name) {
      setSavingView(false);
      return;
    }
    const cleanSelections: Record<string, string> = {};
    for (const axis of axes) {
      const v = value[axis.key];
      if (v) cleanSelections[axis.key] = v;
    }
    const next: SavedDimensionView[] = [
      ...savedViews.filter((item) => item.name !== name),
      {
        id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        name,
        selections: cleanSelections
      }
    ];
    persistViews(next);
    setSavingView(false);
    setDraftName("");
  };

  return (
    <div
      className={cn(
        "flex flex-col gap-2 rounded-xl border border-line-subtle bg-surface-subtle/50 px-3.5 py-2.5 text-xs",
        className
      )}
    >
      {storageKey && (
        <div className="flex flex-wrap items-center gap-2 border-b border-dashed border-line-subtle pb-2">
          <span className="inline-flex items-center gap-1 font-medium text-fg-muted">
            <Tag className="h-3 w-3" />
            维度视图
          </span>
          <div className="flex flex-1 flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onChange({})}
              className={cn(
                "rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium transition-colors cursor-pointer",
                !hasActiveSelection
                  ? "border-brand bg-brand-soft text-brand-text"
                  : "border-line bg-surface text-fg-secondary hover:border-line-strong"
              )}
            >
              全部数据
            </button>
            {savedViews.map((view) => {
              const active = isViewActive(view);
              return (
                <div
                  key={view.id}
                  className={cn(
                    "inline-flex items-center overflow-hidden rounded-full border text-[11.5px] transition-colors",
                    active
                      ? "border-brand bg-brand-soft text-brand-text"
                      : "border-line bg-surface text-fg-secondary"
                  )}
                >
                  <button
                    type="button"
                    onClick={() => onChange({ ...view.selections })}
                    className="px-2.5 py-0.5 font-medium cursor-pointer"
                  >
                    {view.name}
                  </button>
                  <button
                    type="button"
                    aria-label="删除维度视图"
                    onClick={() => persistViews(savedViews.filter((item) => item.id !== view.id))}
                    className="pr-2 text-fg-muted hover:text-danger cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              );
            })}

            {hasActiveSelection &&
              (savingView ? (
                <div className="inline-flex items-center gap-1">
                  <input
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") commitSaveBookmark();
                    }}
                    placeholder="输入视图名称"
                    className="h-6 w-32 rounded-md border border-line bg-surface px-2 text-xs text-fg focus:border-brand focus:outline-none"
                  />
                  <Button variant="primary" size="xs" onClick={commitSaveBookmark}>
                    保存
                  </Button>
                  <Button variant="ghost" size="xs" onClick={() => setSavingView(false)}>
                    取消
                  </Button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setDraftName("");
                    setSavingView(true);
                  }}
                  className="inline-flex items-center gap-1 rounded-full border border-dashed border-line-strong px-2.5 py-0.5 text-[11px] text-fg-muted hover:border-brand hover:text-brand-text cursor-pointer"
                >
                  <Plus className="h-3 w-3" />
                  存为维度视图
                </button>
              ))}
          </div>

          {hasActiveSelection && (
            <button
              type="button"
              onClick={() => onChange({})}
              className="inline-flex items-center gap-1 text-[11.5px] text-fg-muted hover:text-brand-text cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              重置筛选
            </button>
          )}
        </div>
      )}

      <div className="space-y-1.5">
        {facets.map((facet) => (
          <div key={facet.key} className="flex flex-wrap items-center gap-1.5">
            <span className="min-w-[68px] text-[11.5px] font-medium text-fg-muted">{facet.label}</span>
            <button
              type="button"
              onClick={() => selectOption(facet.key, "")}
              className={cn(
                "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11.5px] transition-colors cursor-pointer",
                !value[facet.key]
                  ? "bg-brand text-brand-fg font-medium"
                  : "bg-surface text-fg-secondary hover:bg-surface-hover"
              )}
            >
              <span>全部</span>
              <span className="opacity-75 tabular-nums">{facet.totalCount}</span>
            </button>
            {facet.options.map((opt) => {
              const active = value[facet.key] === opt.value;
              const empty = (opt.count ?? 0) === 0 && !active;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => selectOption(facet.key, opt.value)}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11.5px] transition-colors cursor-pointer",
                    active
                      ? "bg-brand text-brand-fg font-medium"
                      : empty
                        ? "bg-surface/60 text-fg-muted/60 hover:bg-surface-hover"
                        : "bg-surface text-fg-secondary hover:bg-surface-hover"
                  )}
                >
                  <span>{opt.label}</span>
                  <span className="opacity-75 tabular-nums">{opt.count ?? 0}</span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
