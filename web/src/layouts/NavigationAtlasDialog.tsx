import { useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { WorkspaceDrawer, cn } from "@saas-basics/ui";
import { resolveAppMeta, resolveClusterLabel } from "@/config/appTaxonomy";
import type { MenuNavItem } from "@/stores/menu";
import { descendantPages, firstMenuPage, isMenuExactActive } from "@/utils/menuNavigation";
import { MenuIcon } from "./menuIcons";

export interface NavigationAtlasDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  apps: MenuNavItem[];
  activeCode?: string;
  isPlatformScope: boolean;
  pathname: string;
  search: string;
  onSelect: (item: MenuNavItem) => void;
}

export function NavigationAtlasDialog({
  open,
  onOpenChange,
  apps,
  activeCode,
  isPlatformScope,
  pathname,
  search,
  onSelect
}: NavigationAtlasDialogProps) {
  const [keyword, setKeyword] = useState("");

  const groupedApps = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    const groups = new Map<string, { key: string; label: string; items: MenuNavItem[] }>();

    for (const app of apps) {
      const meta = resolveAppMeta(app.code, app.title, app.metaJson);
      const key = meta.standalone ? `standalone:${app.code}` : meta.cluster;
      const label = meta.standalone ? app.title : resolveClusterLabel(meta.cluster, isPlatformScope);
      const rawItems = meta.standalone ? app.children : [app];
      const filteredItems = kw
        ? rawItems
            .map((item) => {
              const pages = descendantPages(item);
              if (item.title.toLowerCase().includes(kw)) return item;
              const matchedPages = pages.filter((p) => p.title.toLowerCase().includes(kw));
              if (matchedPages.length > 0) return { ...item, children: matchedPages };
              return null;
            })
            .filter((x): x is MenuNavItem => x !== null)
        : rawItems;

      if (filteredItems.length === 0) continue;
      const current = groups.get(key) || { key, label, items: [] };
      current.items.push(...filteredItems);
      groups.set(key, current);
    }

    return Array.from(groups.values());
  }, [apps, isPlatformScope, keyword]);

  const handleSelect = (item: MenuNavItem) => {
    const target = item.path && item.menuType !== "DIR" && item.menuType !== "DIRECTORY" ? item : firstMenuPage(item);
    if (!target) return;
    onSelect(target);
    onOpenChange(false);
  };

  return (
    <WorkspaceDrawer
      open={open}
      onOpenChange={onOpenChange}
      title="功能索引"
      subtitle="按主域归类展示当前账号可访问的全部模块与功能页面"
      width="520px"
    >
      <div className="flex flex-col gap-4">
        <div className="flex h-9 items-center gap-2 rounded-lg border border-line bg-surface-subtle px-3 focus-within:border-brand">
          <Search className="h-3.5 w-3.5 shrink-0 text-fg-muted" />
          <input
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="输入模块或页面名称快速筛选..."
            className="w-full min-w-0 bg-transparent text-xs text-fg placeholder:text-fg-muted focus:outline-none"
          />
          {keyword && (
            <button
              type="button"
              onClick={() => setKeyword("")}
              className="text-fg-muted hover:text-fg cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {groupedApps.length === 0 ? (
          <div className="py-12 text-center text-xs text-fg-muted">未找到匹配的功能入口</div>
        ) : (
          <div className="flex flex-col gap-5">
            {groupedApps.map((group) => (
              <section key={group.key} className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11.5px] font-semibold tracking-wide text-fg-muted">{group.label}</span>
                  <span className="text-[11px] text-fg-muted tabular-nums">{group.items.length} 项</span>
                </div>
                <div className="grid grid-cols-1 gap-2">
                  {group.items.map((item) => {
                    const pages = descendantPages(item);
                    const active = activeCode === item.code || isMenuExactActive(item, pathname, search);
                    return (
                      <div
                        key={item.id}
                        className={cn(
                          "rounded-xl border border-line bg-surface p-3 transition-colors",
                          active && "border-brand-border shadow-[inset_3px_0_0_var(--color-brand,#1677ff)]"
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => handleSelect(item)}
                          className="flex w-full items-center gap-2 text-left text-[13.5px] font-semibold text-fg hover:text-brand cursor-pointer"
                        >
                          <MenuIcon name={item.icon} code={item.code} title={item.title} className="h-4 w-4 text-brand" />
                          <span>{item.title}</span>
                        </button>
                        {pages.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {pages.map((page) => {
                              const pageActive = isMenuExactActive(page, pathname, search);
                              return (
                                <button
                                  key={page.id}
                                  type="button"
                                  onClick={() => handleSelect(page)}
                                  className={cn(
                                    "rounded-md px-2 py-1 text-xs transition-colors cursor-pointer",
                                    pageActive
                                      ? "bg-brand-soft font-medium text-brand-text"
                                      : "bg-surface-subtle text-fg-secondary hover:bg-surface-hover hover:text-fg"
                                  )}
                                >
                                  {page.title}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </WorkspaceDrawer>
  );
}
