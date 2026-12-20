import { useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger, cn } from "@saas-basics/ui";
import { ALL_MENU_ICON_COUNT, MENU_ICON_GROUPS } from "@/layouts/menuIconCatalog";
import { MenuIcon } from "@/layouts/menuIcons";

export interface IconPickerProps {
  value: string;
  onChange: (iconName: string) => void;
}

export function IconPicker({ value, onChange }: IconPickerProps) {
  const [open, setOpen] = useState(false);
  const [keyword, setKeyword] = useState("");
  const [activeGroup, setActiveGroup] = useState<string>("ALL");

  const selectedMeta = useMemo(() => {
    const clean = (value || "").trim().toLowerCase();
    if (!clean) return null;
    for (const g of MENU_ICON_GROUPS) {
      const hit = g.items.find((item) => item.name.toLowerCase() === clean);
      if (hit) return hit;
    }
    return null;
  }, [value]);

  const filteredGroups = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    const source = activeGroup === "ALL" ? MENU_ICON_GROUPS : MENU_ICON_GROUPS.filter((g) => g.key === activeGroup);
    if (!kw) return source;
    return source
      .map((g) => ({
        ...g,
        items: g.items.filter(
          (i) =>
            i.name.toLowerCase().includes(kw) ||
            i.label.toLowerCase().includes(kw) ||
            g.label.toLowerCase().includes(kw)
        )
      }))
      .filter((g) => g.items.length > 0);
  }, [keyword, activeGroup]);

  const totalMatched = useMemo(
    () => filteredGroups.reduce((sum, g) => sum + g.items.length, 0),
    [filteredGroups]
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="flex h-8 w-full items-center justify-between gap-2 rounded-lg border border-line bg-surface px-2.5 text-xs text-fg hover:border-line-strong cursor-pointer"
        >
          <span className="flex min-w-0 items-center gap-2 truncate">
            <MenuIcon name={value} className="h-4 w-4 shrink-0 text-brand" />
            <span className="truncate font-mono">{value || "选择图标..."}</span>
            {selectedMeta && <span className="truncate text-[11px] text-fg-muted">{selectedMeta.label}</span>}
          </span>
          <span className="shrink-0 text-[11px] text-fg-muted">选择</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={6} className="w-[460px] max-w-[92vw] p-3 space-y-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-fg-muted" />
          <input
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder={`搜索 ${ALL_MENU_ICON_COUNT} 个图标（支持中文如：审批 / 财务 / 建筑 / AI）...`}
            className="h-8 w-full rounded-lg border border-line bg-surface-subtle pl-8 pr-7 text-xs text-fg focus:border-brand focus:bg-surface focus:outline-none"
          />
          {keyword && (
            <button
              type="button"
              onClick={() => setKeyword("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-fg-muted hover:text-fg cursor-pointer"
              aria-label="清空搜索"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* 分类筛选标签 */}
        <div className="flex flex-wrap gap-1">
          <button
            type="button"
            onClick={() => setActiveGroup("ALL")}
            className={cn(
              "rounded-md px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer",
              activeGroup === "ALL"
                ? "bg-brand text-white"
                : "bg-surface-subtle text-fg-secondary hover:bg-surface-hover hover:text-fg"
            )}
          >
            全部 ({ALL_MENU_ICON_COUNT})
          </button>
          {MENU_ICON_GROUPS.map((g) => (
            <button
              key={g.key}
              type="button"
              onClick={() => setActiveGroup(g.key)}
              className={cn(
                "rounded-md px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer",
                activeGroup === g.key
                  ? "bg-brand text-white"
                  : "bg-surface-subtle text-fg-secondary hover:bg-surface-hover hover:text-fg"
              )}
            >
              {g.label}
            </button>
          ))}
        </div>

        <div className="max-h-72 space-y-3 overflow-y-auto pr-1">
          {filteredGroups.length === 0 ? (
            <div className="py-8 text-center text-xs text-fg-muted">
              未找到匹配「{keyword}」的图标，可尝试输入中文词或英文名
            </div>
          ) : (
            filteredGroups.map((group) => (
              <div key={group.key} className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-medium text-fg-muted">
                  <span>{group.label}</span>
                  <span className="tabular-nums">{group.items.length}</span>
                </div>
                <div className="grid grid-cols-8 gap-1">
                  {group.items.map((item) => {
                    const active = (value || "").toLowerCase() === item.name.toLowerCase();
                    const IconComp = item.icon;
                    return (
                      <button
                        key={item.name}
                        type="button"
                        title={`${item.label} (${item.name})`}
                        onClick={() => {
                          onChange(item.name);
                          setOpen(false);
                        }}
                        className={cn(
                          "flex h-9 items-center justify-center rounded-lg border transition-colors cursor-pointer",
                          active
                            ? "border-brand bg-brand-soft text-brand-text shadow-xs"
                            : "border-transparent bg-surface-subtle text-fg-secondary hover:border-line hover:bg-surface hover:text-fg"
                        )}
                      >
                        <IconComp className="h-4 w-4" />
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="flex items-center justify-between border-t border-line pt-2 text-[11px] text-fg-muted">
          <span>
            共 {totalMatched} 个可选图标
          </span>
          {value ? (
            <span className="font-mono text-fg-secondary">
              当前：{selectedMeta ? `${selectedMeta.label} (${value})` : value}
            </span>
          ) : (
            <span>点击任意图标即可应用</span>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
