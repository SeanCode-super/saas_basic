import { useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Info,
  Search,
  Settings2,
  Smartphone,
  Star
} from "lucide-react";
import type { IamMenuRow } from "@saas-basics/core-sdk/api/iam";
import { Button, Input, StatusBadge, Switch, cn } from "@saas-basics/ui";
import { MenuIcon } from "@/layouts/menuIcons";
import { getMobileToneSpec, parseMobileMenuMeta } from "./mobileMenuMeta";

interface MobilePageGroupEntry {
  menu: IamMenuRow;
  subtreeIds: number[];
  buttons: IamMenuRow[];
  shortcut: boolean;
  toneBg: string;
  toneText: string;
}

interface MobileGroupCard {
  id: number;
  root: IamMenuRow;
  isPlatform: boolean;
  allMenuIds: number[];
  pages: MobilePageGroupEntry[];
  enabledPageCount: number;
  enabledButtonCount: number;
  totalButtonCount: number;
}

function filterMobileGroups(list: MobileGroupCard[], kw: string): MobileGroupCard[] {
  if (!kw) return list;
  return list
    .map((g) => {
      const rootHit =
        g.root.menuName.toLowerCase().includes(kw) || g.root.menuCode.toLowerCase().includes(kw);
      const matchedPages = rootHit
        ? g.pages
        : g.pages.filter(
            (p) =>
              p.menu.menuName.toLowerCase().includes(kw) ||
              p.menu.menuCode.toLowerCase().includes(kw) ||
              (p.menu.routePath || "").toLowerCase().includes(kw) ||
              (p.menu.permissionCode || "").toLowerCase().includes(kw) ||
              p.buttons.some(
                (b) =>
                  b.menuName.toLowerCase().includes(kw) ||
                  (b.permissionCode || "").toLowerCase().includes(kw)
              )
          );
      return { ...g, pages: matchedPages };
    })
    .filter((g) => g.pages.length > 0);
}

export interface RoleMobileAppAuthPanelProps {
  /** 仅传 clientType === 'MOBILE' 的真实后端移动端菜单树 */
  menus: IamMenuRow[];
  effectiveMenuIdSet: Set<number>;
  canWrite: boolean;
  onToggleIds: (ids: number[], checked: boolean) => void;
  onOpenTenantApps?: () => void;
  onOpenMobileMenuCenter?: () => void;
}

export function RoleMobileAppAuthPanel({
  menus,
  effectiveMenuIdSet,
  canWrite,
  onToggleIds,
  onOpenTenantApps,
  onOpenMobileMenuCenter
}: RoleMobileAppAuthPanelProps) {
  const [search, setSearch] = useState("");
  const [expandedGroupIds, setExpandedGroupIds] = useState<Set<number>>(() => new Set());

  const { platformGroups, businessGroups, allMobileMenuIds } = useMemo(() => {
    const enabledMenus = menus.filter((m) => m.status !== "DISABLED");
    const byParent = new Map<number, IamMenuRow[]>();
    for (const m of enabledMenus) {
      const pid = m.parentId || 0;
      const list = byParent.get(pid) ?? [];
      list.push(m);
      byParent.set(pid, list);
    }

    const collectDescendants = (rootId: number): IamMenuRow[] => {
      const result: IamMenuRow[] = [];
      const queue = [...(byParent.get(rootId) ?? [])];
      while (queue.length > 0) {
        const cur = queue.shift()!;
        result.push(cur);
        const kids = byParent.get(cur.id);
        if (kids?.length) queue.push(...kids);
      }
      return result;
    };

    const topNodes = [...(byParent.get(0) ?? [])].sort((a, b) => a.sortNo - b.sortNo || a.id - b.id);
    const directories = topNodes.filter((n) => n.menuType === "DIRECTORY");
    const standalonePages = topNodes.filter((n) => n.menuType === "MENU" || n.menuType === "LINK");

    const buildGroup = (root: IamMenuRow, directPages: IamMenuRow[], extraDescendantIds: number[]): MobileGroupCard => {
      const pages: MobilePageGroupEntry[] = directPages
        .sort((a, b) => a.sortNo - b.sortNo || a.id - b.id)
        .map((pm) => {
          const buttons = [...(byParent.get(pm.id) ?? [])]
            .filter((b) => b.menuType === "BUTTON")
            .sort((a, b) => a.sortNo - b.sortNo || a.id - b.id);
          const meta = parseMobileMenuMeta(pm.metaJson);
          const tone = getMobileToneSpec(meta.mobileTone);
          return {
            menu: pm,
            subtreeIds: [pm.id, ...buttons.map((b) => b.id)],
            buttons,
            shortcut: meta.mobileShortcut,
            toneBg: tone.bgClass,
            toneText: tone.textClass
          };
        });

      const allIds = Array.from(
        new Set([
          ...(root.id > 0 ? [root.id] : []),
          ...extraDescendantIds,
          ...pages.flatMap((p) => p.subtreeIds)
        ])
      );
      const enabledPageCount = pages.filter((p) => effectiveMenuIdSet.has(p.menu.id)).length;
      const allButtons = pages.flatMap((p) => p.buttons);
      const enabledButtonCount = allButtons.filter((b) => effectiveMenuIdSet.has(b.id)).length;
      const meta = parseMobileMenuMeta(root.metaJson);
      const isPlatform =
        root.menuCode === "mob_grp_platform" ||
        meta.mobileCategory === "platform" ||
        (!root.appCode || root.appCode === "platform");

      return {
        id: root.id,
        root,
        isPlatform,
        allMenuIds: allIds,
        pages,
        enabledPageCount,
        enabledButtonCount,
        totalButtonCount: allButtons.length
      };
    };

    const groups: MobileGroupCard[] = [];
    for (const dir of directories) {
      const descendants = collectDescendants(dir.id);
      const pageNodes = descendants.filter((d) => d.menuType === "MENU" || d.menuType === "LINK");
      groups.push(buildGroup(dir, pageNodes, descendants.map((d) => d.id)));
    }

    if (standalonePages.length > 0) {
      const syntheticRoot: IamMenuRow = {
        id: -1,
        tenantId: standalonePages[0].tenantId,
        parentId: 0,
        appCode: "platform",
        menuType: "DIRECTORY",
        clientType: "MOBILE",
        menuCode: "mob_grp_standalone",
        menuName: "独立移动端入口",
        icon: "Smartphone",
        visible: true,
        keepAlive: false,
        sortNo: 999,
        status: "ENABLED"
      };
      groups.push(buildGroup(syntheticRoot, standalonePages, []));
    }

    const platform = groups.filter((g) => g.isPlatform && g.pages.length > 0);
    const business = groups.filter((g) => !g.isPlatform && g.pages.length > 0);
    const allIds = enabledMenus.map((m) => m.id);

    return { platformGroups: platform, businessGroups: business, allMobileMenuIds: allIds };
  }, [menus, effectiveMenuIdSet]);

  const kw = search.trim().toLowerCase();

  const filteredPlatform = useMemo(() => filterMobileGroups(platformGroups, kw), [platformGroups, kw]);
  const filteredBusiness = useMemo(() => filterMobileGroups(businessGroups, kw), [businessGroups, kw]);

  const toggleExpand = (id: number) => {
    setExpandedGroupIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const renderGroupCard = (group: MobileGroupCard, defaultExpanded: boolean) => {
    const expanded = Boolean(kw) || (defaultExpanded ? !expandedGroupIds.has(-group.id) : expandedGroupIds.has(group.id));
    const toggleKey = defaultExpanded ? -group.id : group.id;
    const totalPages = group.pages.length;
    const someOn = group.enabledPageCount > 0 || (group.root.id > 0 && effectiveMenuIdSet.has(group.root.id));
    const allOn = totalPages > 0 && group.enabledPageCount === totalPages;

    return (
      <div
        key={group.id}
        className={cn(
          "rounded-xl border transition-colors",
          someOn ? "border-brand-border/55 bg-surface" : "border-line bg-surface-subtle/40"
        )}
      >
        <div className="flex items-center justify-between gap-3 px-3 py-2.5">
          <button
            type="button"
            onClick={() => toggleExpand(toggleKey)}
            className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
          >
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-fg-muted hover:bg-surface-hover">
              {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            </span>
            <span
              className={cn(
                "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg",
                someOn ? "bg-brand-soft text-brand-text" : "bg-surface-subtle text-fg-muted"
              )}
            >
              <MenuIcon
                name={group.root.icon}
                code={group.root.menuCode}
                title={group.root.menuName}
                className="h-3.5 w-3.5"
              />
            </span>
            <span className="truncate text-[13px] font-semibold text-fg">{group.root.menuName}</span>
            <StatusBadge tone={allOn ? "success" : someOn ? "primary" : "neutral"}>
              {group.enabledPageCount} / {totalPages} 应用
            </StatusBadge>
            {group.totalButtonCount > 0 && (
              <span className="text-[11px] text-fg-muted tabular-nums">
                按钮 {group.enabledButtonCount}/{group.totalButtonCount}
              </span>
            )}
          </button>
          <Switch
            checked={someOn}
            disabled={!canWrite}
            onCheckedChange={(checked) => onToggleIds(group.allMenuIds, checked)}
          />
        </div>

        {expanded && (
          <div className="border-t border-line-subtle px-3 py-2.5 space-y-2">
            <div className="flex flex-wrap gap-1.5">
              {group.pages.map(({ menu: pm, subtreeIds, buttons, shortcut }) => {
                const pageOn = effectiveMenuIdSet.has(pm.id);
                return (
                  <div key={pm.id} className="inline-flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      disabled={!canWrite}
                      title={`${pm.routePath || pm.menuCode}${pm.permissionCode ? ` (${pm.permissionCode})` : ""}`}
                      onClick={() => onToggleIds(subtreeIds, !pageOn)}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-60",
                        pageOn
                          ? "border-brand/40 bg-brand-soft text-brand-text"
                          : "border-line bg-surface text-fg-secondary hover:border-line-strong hover:text-fg"
                      )}
                    >
                      <span
                        className={cn(
                          "flex h-3.5 w-3.5 items-center justify-center rounded-sm border",
                          pageOn
                            ? "border-brand bg-brand text-white"
                            : "border-line-strong bg-surface"
                        )}
                      >
                        {pageOn && <Check className="h-2.5 w-2.5" />}
                      </span>
                      <span>{pm.menuName}</span>
                      {shortcut && <Star className="h-2.5 w-2.5 text-amber-500" />}
                    </button>
                    {buttons.map((btn) => {
                      const btnOn = effectiveMenuIdSet.has(btn.id);
                      return (
                        <button
                          key={btn.id}
                          type="button"
                          disabled={!canWrite}
                          title={btn.permissionCode || btn.menuCode}
                          onClick={() => onToggleIds([btn.id], !btnOn)}
                          className={cn(
                            "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-60",
                            btnOn
                              ? "border-emerald-300 bg-emerald-50 text-emerald-700"
                              : "border-line-subtle bg-surface-subtle text-fg-muted hover:text-fg"
                          )}
                        >
                          {btnOn && <Check className="h-2.5 w-2.5" />}
                          <span>{btn.menuName}</span>
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  };

  const allBusinessExpanded =
    filteredBusiness.length > 0 && filteredBusiness.every((g) => expandedGroupIds.has(g.id));

  return (
    <div className="flex flex-col gap-3">
      {/* 顶部说明与快捷管理入口 */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-border/60 bg-brand-soft/45 px-3 py-2 text-xs text-fg-secondary">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <Info className="h-3.5 w-3.5 shrink-0 text-brand" />
          <span>
            此处直接关联「菜单中心 · 移动端 App 菜单」真实菜单树，与 PC 菜单共享统一授权提交且互不覆盖。
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {onOpenMobileMenuCenter && (
            <Button variant="ghost" size="xs" onClick={onOpenMobileMenuCenter} className="text-brand-text">
              <Settings2 className="h-3 w-3" />
              维护 App 菜单
            </Button>
          )}
          {onOpenTenantApps && (
            <Button variant="ghost" size="xs" onClick={onOpenTenantApps} className="text-brand-text">
              租户应用开通
              <ExternalLink className="h-3 w-3" />
            </Button>
          )}
        </div>
      </div>

      {/* 搜索与快捷操作 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="搜索 App 分组、应用名称、路由或权限码..."
          leadingIcon={<Search className="h-3.5 w-3.5" />}
          className="w-60 flex-1 min-w-[200px]"
        />
        {canWrite && (
          <div className="flex items-center gap-1.5">
            <Button variant="soft" size="xs" onClick={() => onToggleIds(allMobileMenuIds, true)}>
              全开 App 权限
            </Button>
            <Button variant="ghost" size="xs" onClick={() => onToggleIds(allMobileMenuIds, false)}>
              清空 App 权限
            </Button>
          </div>
        )}
      </div>

      {/* 平台通用移动应用 */}
      {filteredPlatform.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between px-0.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-fg">
              <Smartphone className="h-3.5 w-3.5 text-brand" />
              平台移动服务应用
            </span>
            <span className="text-[11px] text-fg-muted tabular-nums">
              {filteredPlatform.reduce((s, g) => s + g.enabledPageCount, 0)} /{" "}
              {filteredPlatform.reduce((s, g) => s + g.pages.length, 0)} 项已开启
            </span>
          </div>
          <div className="space-y-2">
            {filteredPlatform.map((g) => renderGroupCard(g, true))}
          </div>
        </div>
      )}

      {/* 扩展业务移动应用分组（默认收起） */}
      {filteredBusiness.length > 0 && (
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between px-0.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-fg">
              <MenuIcon name="LayoutGrid" className="h-3.5 w-3.5 text-brand" />
              业务域移动应用
            </span>
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-fg-muted tabular-nums">
                {filteredBusiness.length} 个分组
              </span>
              <button
                type="button"
                className="text-[11px] font-medium text-brand-text hover:underline cursor-pointer"
                onClick={() => {
                  setExpandedGroupIds((prev) => {
                    const next = new Set(prev);
                    if (allBusinessExpanded) {
                      filteredBusiness.forEach((g) => next.delete(g.id));
                    } else {
                      filteredBusiness.forEach((g) => next.add(g.id));
                    }
                    return next;
                  });
                }}
              >
                {allBusinessExpanded ? "全部收起" : "全部展开"}
              </button>
            </div>
          </div>
          <div className="space-y-2">
            {filteredBusiness.map((g) => renderGroupCard(g, false))}
          </div>
        </div>
      )}

      {filteredPlatform.length === 0 && filteredBusiness.length === 0 && (
        <div className="rounded-xl border border-line bg-surface-subtle/40 py-10 text-center text-xs text-fg-muted">
          {menus.length === 0
            ? "当前尚未配置移动端 App 菜单，请前往「菜单中心 -> 移动端 App 菜单」创建。"
            : `未找到匹配「${search}」的移动端 App 菜单`}
        </div>
      )}
    </div>
  );
}
