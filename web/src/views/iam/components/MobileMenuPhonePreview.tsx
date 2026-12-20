import { useMemo } from "react";
import { ChevronRight, Pencil, Smartphone, Star } from "lucide-react";
import type { IamMenuRow } from "@saas-basics/core-sdk/api/iam";
import { StatusBadge, WorkspaceDrawer, cn } from "@saas-basics/ui";
import { MenuIcon } from "@/layouts/menuIcons";
import { getMobileToneSpec, parseMobileMenuMeta } from "./mobileMenuMeta";

export interface MobileMenuPhonePreviewProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mobileMenus: IamMenuRow[];
  onEditMenu?: (menu: IamMenuRow) => void;
}

export function MobileMenuPhonePreview({
  open,
  onOpenChange,
  mobileMenus,
  onEditMenu
}: MobileMenuPhonePreviewProps) {
  const activePages = useMemo(
    () =>
      mobileMenus
        .filter((m) => m.status === "ENABLED" && m.visible && (m.menuType === "MENU" || m.menuType === "LINK"))
        .sort((a, b) => a.sortNo - b.sortNo || a.id - b.id),
    [mobileMenus]
  );

  const shortcutApps = useMemo(
    () =>
      activePages
        .map((menu) => ({ menu, meta: parseMobileMenuMeta(menu.metaJson) }))
        .filter(({ meta }) => meta.mobileShortcut),
    [activePages]
  );

  const groups = useMemo(() => {
    const dirs = mobileMenus
      .filter((m) => m.status === "ENABLED" && m.visible && m.menuType === "DIRECTORY")
      .sort((a, b) => a.sortNo - b.sortNo || a.id - b.id);

    const byParent = new Map<number, IamMenuRow[]>();
    for (const p of activePages) {
      const list = byParent.get(p.parentId || 0) ?? [];
      list.push(p);
      byParent.set(p.parentId || 0, list);
    }

    const mapped = dirs
      .map((dir) => ({
        dir,
        items: byParent.get(dir.id) ?? []
      }))
      .filter((g) => g.items.length > 0);

    const ungrouped = byParent.get(0) ?? [];
    if (ungrouped.length > 0) {
      mapped.push({
        dir: {
          id: 0,
          tenantId: 0,
          parentId: 0,
          menuType: "DIRECTORY",
          clientType: "MOBILE",
          menuCode: "ungrouped",
          menuName: "未分组应用",
          visible: true,
          keepAlive: false,
          sortNo: 999,
          status: "ENABLED"
        },
        items: ungrouped
      });
    }
    return mapped;
  }, [mobileMenus, activePages]);

  return (
    <WorkspaceDrawer
      open={open}
      onOpenChange={onOpenChange}
      title="移动端 App 工作台实时预览"
      subtitle="以下预览直接基于当前已启用且可见的移动端菜单实时渲染，点击任意图标即可编辑配置"
      width="480px"
    >
      <div className="flex flex-col items-center gap-4">
        {/* 仿真轻色 iPhone / 飞书风格手机框 */}
        <div className="w-full max-w-[390px] overflow-hidden rounded-[28px] border border-line-strong bg-[#f2f3f5] shadow-sm">
          {/* 顶部工作台栏 */}
          <div className="flex items-center justify-between border-b border-line-subtle bg-white px-4 py-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand text-xs font-semibold text-white">
                天
              </span>
              <div>
                <div className="text-[14px] font-semibold leading-tight text-fg">工作台</div>
                <div className="text-[11px] text-fg-muted">天枢协同移动应用</div>
              </div>
            </div>
            <StatusBadge tone="primary">
              <Smartphone className="h-3 w-3" />
              实时联动
            </StatusBadge>
          </div>

          <div className="max-h-[68vh] space-y-3 overflow-y-auto p-3">
            {/* 常用应用快捷宫格 */}
            <div className="rounded-2xl bg-white p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <div className="mb-3 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-fg">
                  <Star className="h-3.5 w-3.5 text-amber-500" />
                  常用应用
                </span>
                <span className="text-[11px] text-fg-muted tabular-nums">{shortcutApps.length} 项置顶</span>
              </div>
              {shortcutApps.length === 0 ? (
                <div className="rounded-xl bg-[#f7f8fa] py-5 text-center text-xs text-fg-muted">
                  暂未配置置顶的常用应用，编辑任意 App 页面并开启「置顶常用应用」即可显示
                </div>
              ) : (
                <div className="grid grid-cols-4 gap-y-3 gap-x-2">
                  {shortcutApps.map(({ menu, meta }) => {
                    const tone = getMobileToneSpec(meta.mobileTone);
                    return (
                      <button
                        key={menu.id}
                        type="button"
                        onClick={() => onEditMenu?.(menu)}
                        title={`点击编辑「${menu.menuName}」`}
                        className="group flex flex-col items-center gap-1.5 rounded-xl p-1 transition-colors hover:bg-surface-subtle cursor-pointer"
                      >
                        <span
                          className={cn(
                            "flex h-10 w-10 items-center justify-center rounded-2xl transition-transform group-hover:scale-105",
                            tone.bgClass,
                            tone.textClass
                          )}
                        >
                          <MenuIcon name={menu.icon} code={menu.menuCode} title={menu.menuName} className="h-4.5 w-4.5" />
                        </span>
                        <span className="line-clamp-1 w-full text-center text-[11px] font-medium text-fg">
                          {meta.mobileShortcutLabel || menu.menuName}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 全部分组目录 */}
            {groups.map(({ dir, items }) => (
              <div
                key={dir.id}
                className="rounded-2xl bg-white p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
              >
                <div className="mb-2.5 flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <MenuIcon name={dir.icon} code={dir.menuCode} title={dir.menuName} className="h-3.5 w-3.5 text-brand" />
                    <span className="text-[13px] font-semibold text-fg">{dir.menuName}</span>
                  </div>
                  <span className="text-[11px] text-fg-muted tabular-nums">{items.length} 项</span>
                </div>
                <div className="divide-y divide-slate-100">
                  {items.map((item) => {
                    const meta = parseMobileMenuMeta(item.metaJson);
                    const tone = getMobileToneSpec(meta.mobileTone);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onEditMenu?.(item)}
                        className="flex w-full items-center justify-between gap-2.5 py-2 text-left transition-colors hover:bg-surface-subtle/60 rounded-lg px-1 cursor-pointer"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            className={cn(
                              "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg",
                              tone.bgClass,
                              tone.textClass
                            )}
                          >
                            <MenuIcon name={item.icon} code={item.menuCode} title={item.menuName} className="h-3.5 w-3.5" />
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-xs font-medium text-fg">{item.menuName}</span>
                              {meta.mobileShortcut && (
                                <span className="rounded bg-amber-50 px-1 py-0.2 text-[10px] font-medium text-amber-700">
                                  常用
                                </span>
                              )}
                            </div>
                            <div className="truncate font-mono text-[10px] text-fg-muted">
                              {item.routePath || "-"}
                            </div>
                          </div>
                        </div>
                        <span className="flex shrink-0 items-center gap-1 text-[11px] text-fg-muted">
                          <Pencil className="h-3 w-3 opacity-60" />
                          <ChevronRight className="h-3.5 w-3.5" />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* 底部 TabBar 示意 */}
          <div className="grid grid-cols-5 border-t border-line-subtle bg-white py-2 text-center text-[10px] text-fg-muted">
            <span className="font-semibold text-brand">工作台</span>
            <span>待办审批</span>
            <span>客户外勤</span>
            <span>通讯录</span>
            <span>我的</span>
          </div>
        </div>
      </div>
    </WorkspaceDrawer>
  );
}
