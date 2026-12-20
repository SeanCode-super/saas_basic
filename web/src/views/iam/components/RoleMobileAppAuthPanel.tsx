import { useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Info,
  Search,
  Smartphone
} from "lucide-react";
import type { IamMenuRow } from "@saas-basics/core-sdk/api/iam";
import { Button, Input, StatusBadge, Switch, cn } from "@saas-basics/ui";
import { MenuIcon } from "@/layouts/menuIcons";

interface MobileActionSpec {
  key: string;
  label: string;
  hint: string;
  match: (menu: IamMenuRow) => boolean;
}

interface MobileModuleSpec {
  key: string;
  title: string;
  zone: string;
  icon: string;
  description: string;
  actions: MobileActionSpec[];
}

function hasPerm(menu: IamMenuRow, codes: readonly string[]): boolean {
  const p = (menu.permissionCode || "").trim().toLowerCase();
  return Boolean(p && codes.some((c) => c.toLowerCase() === p));
}

function routeStarts(menu: IamMenuRow, prefixes: readonly string[]): boolean {
  const r = (menu.routePath || "").trim().toLowerCase();
  return Boolean(r && prefixes.some((pre) => r === pre || r.startsWith(`${pre}/`) || r.startsWith(`${pre}?`)));
}

/**
 * 平台通用移动端 App 能力与底层菜单权限码 1:1 映射
 */
const PLATFORM_MOBILE_MODULES: MobileModuleSpec[] = [
  {
    key: "mobile_workflow",
    title: "待办审批",
    zone: "底部栏 · Tab 2",
    icon: "Stamp",
    description: "控制手机端「待办审批」Tab 及工作台审批待办卡片的查看、办理与发起权限",
    actions: [
      {
        key: "wf_view",
        label: "查看待办 / 已办 / 我发起的",
        hint: "workflow:task:query / workflow:instance:query",
        match: (m) =>
          hasPerm(m, ["workflow:task:query", "workflow:instance:query", "workflow:definition:query"]) ||
          (routeStarts(m, ["/workflow"]) && m.menuType !== "BUTTON")
      },
      {
        key: "wf_handle",
        label: "审批通过 / 驳回办理",
        hint: "workflow:task:write",
        match: (m) => hasPerm(m, ["workflow:task:write"])
      },
      {
        key: "wf_apply",
        label: "发起新审批 / 撤销催办",
        hint: "workflow:instance:write",
        match: (m) => hasPerm(m, ["workflow:instance:write"])
      }
    ]
  },
  {
    key: "mobile_crm",
    title: "客户外勤",
    zone: "底部栏 · Tab 3",
    icon: "BriefcaseBusiness",
    description: "控制手机端「客户外勤」私海/公海列表、拨号与写跟进记录权限",
    actions: [
      {
        key: "crm_view",
        label: "查看私海与公海客户",
        hint: "crm:customer:query",
        match: (m) =>
          hasPerm(m, ["crm:customer:query"]) ||
          (routeStarts(m, ["/crm/customer"]) && m.menuType !== "BUTTON")
      },
      {
        key: "crm_create",
        label: "新建客户 / 写跟进记录",
        hint: "crm:customer:create",
        match: (m) => hasPerm(m, ["crm:customer:create", "crm:customer:write"])
      },
      {
        key: "crm_claim",
        label: "公海认领客户",
        hint: "crm:customer:claim",
        match: (m) => hasPerm(m, ["crm:customer:claim"])
      },
      {
        key: "crm_return",
        label: "退回客户至公海",
        hint: "crm:customer:return",
        match: (m) => hasPerm(m, ["crm:customer:return"])
      }
    ]
  },
  {
    key: "mobile_contact",
    title: "企业通讯录",
    zone: "底部栏 · Tab 4",
    icon: "Contact",
    description: "控制手机端「通讯录」组织成员检索、详情抽屉与一键拨号能力",
    actions: [
      {
        key: "contact_view",
        label: "查看组织成员与拨号",
        hint: "iam:user:query",
        match: (m) =>
          hasPerm(m, ["iam:user:query"]) &&
          (m.menuCode === "iam_user" || m.menuCode === "iam_users" || routeStarts(m, ["/iam/user"]))
      }
    ]
  },
  {
    key: "mobile_erp",
    title: "ERP 移动库存",
    zone: "工作台 · 平台服务",
    icon: "Warehouse",
    description: "控制手机端实时库存台账查询、流水查看与出入库调账操作",
    actions: [
      {
        key: "erp_view",
        label: "查看实时库存与流水",
        hint: "erp:inventory:query",
        match: (m) =>
          hasPerm(m, ["erp:inventory:query"]) ||
          (routeStarts(m, ["/erp/inventory"]) && m.menuType !== "BUTTON")
      },
      {
        key: "erp_adjust",
        label: "出入库调账 / 采购确认",
        hint: "erp:purchase:confirm",
        match: (m) => hasPerm(m, ["erp:purchase:confirm", "erp:inventory:write"])
      }
    ]
  },
  {
    key: "mobile_ai_file",
    title: "AI 知识问答与导出中心",
    zone: "工作台 · 平台服务",
    icon: "Sparkles",
    description: "控制手机端 AI 知识库问答与导出任务/文件下载查看权限",
    actions: [
      {
        key: "ai_chat",
        label: "AI 知识库问答",
        hint: "ai / 知识库入口",
        match: (m) => routeStarts(m, ["/ai/knowledge", "/ai"]) && m.menuType !== "BUTTON"
      },
      {
        key: "file_export",
        label: "文件与导出下载",
        hint: "file:object:query",
        match: (m) =>
          hasPerm(m, ["file:object:query", "export:task:query"]) ||
          (routeStarts(m, ["/file", "/export"]) && m.menuType !== "BUTTON")
      }
    ]
  },
  {
    key: "mobile_dynamic",
    title: "动态业务表单",
    zone: "工作台 · 平台服务",
    icon: "Code2",
    description: "控制手机端低代码动态业务模型的记录查看与提交权限",
    actions: [
      {
        key: "dyn_view",
        label: "查看动态模型数据",
        hint: "codegen:project:query",
        match: (m) => hasPerm(m, ["codegen:project:query"])
      },
      {
        key: "dyn_write",
        label: "新增 / 编辑动态记录",
        hint: "codegen:project:write",
        match: (m) => hasPerm(m, ["codegen:project:write"])
      }
    ]
  }
];

interface ResolvedAction {
  key: string;
  label: string;
  hint: string;
  menuIds: number[];
  enabled: boolean;
}

interface ResolvedModule {
  key: string;
  title: string;
  zone: string;
  icon: string;
  description: string;
  allMenuIds: number[];
  enabledCount: number;
  totalCount: number;
  actions: ResolvedAction[];
}

interface ExtensionDomainCard {
  root: IamMenuRow;
  allMenuIds: number[];
  pages: Array<{
    menu: IamMenuRow;
    subtreeIds: number[];
    buttons: IamMenuRow[];
  }>;
  enabledNodeCount: number;
}

export interface RoleMobileAppAuthPanelProps {
  menus: IamMenuRow[];
  effectiveMenuIdSet: Set<number>;
  canWrite: boolean;
  onToggleIds: (ids: number[], checked: boolean) => void;
  onOpenTenantApps?: () => void;
}

export function RoleMobileAppAuthPanel({
  menus,
  effectiveMenuIdSet,
  canWrite,
  onToggleIds,
  onOpenTenantApps
}: RoleMobileAppAuthPanelProps) {
  const [search, setSearch] = useState("");
  const [expandedDomainIds, setExpandedDomainIds] = useState<Set<number>>(() => new Set());

  // 1. 解析平台通用 App 模块
  const platformModules = useMemo<ResolvedModule[]>(() => {
    const enabledMenus = menus.filter((m) => m.status !== "DISABLED");
    return PLATFORM_MOBILE_MODULES.map((spec) => {
      const actions: ResolvedAction[] = spec.actions
        .map((act) => {
          const matchedIds = enabledMenus.filter(act.match).map((m) => m.id);
          const uniqueIds = Array.from(new Set(matchedIds));
          const enabled = uniqueIds.length > 0 && uniqueIds.some((id) => effectiveMenuIdSet.has(id));
          return {
            key: act.key,
            label: act.label,
            hint: act.hint,
            menuIds: uniqueIds,
            enabled
          };
        })
        .filter((a) => a.menuIds.length > 0);

      const allMenuIds = Array.from(new Set(actions.flatMap((a) => a.menuIds)));
      const enabledCount = actions.filter((a) => a.enabled).length;
      return {
        key: spec.key,
        title: spec.title,
        zone: spec.zone,
        icon: spec.icon,
        description: spec.description,
        allMenuIds,
        enabledCount,
        totalCount: actions.length,
        actions
      };
    }).filter((m) => m.actions.length > 0);
  }, [menus, effectiveMenuIdSet]);

  // 2. 自动动态发现所有已安装的扩展业务 App 目录（/apps/*，无硬编码行业名）
  const extensionDomains = useMemo<ExtensionDomainCard[]>(() => {
    const byParent = new Map<number, IamMenuRow[]>();
    for (const m of menus) {
      if (m.status === "DISABLED") continue;
      const list = byParent.get(m.parentId || 0) ?? [];
      list.push(m);
      byParent.set(m.parentId || 0, list);
    }

    const collectAll = (id: number): IamMenuRow[] => {
      const res: IamMenuRow[] = [];
      const stack = [...(byParent.get(id) ?? [])];
      while (stack.length > 0) {
        const cur = stack.shift()!;
        res.push(cur);
        const kids = byParent.get(cur.id);
        if (kids?.length) stack.push(...kids);
      }
      return res;
    };

    const topRoots = (byParent.get(0) ?? [])
      .filter((m) => (m.routePath || "").startsWith("/apps/") && m.visible !== false)
      .sort((a, b) => a.sortNo - b.sortNo || a.id - b.id);

    return topRoots
      .map((root) => {
        const descendants = collectAll(root.id);
        const pageMenus = descendants
          .filter((m) => m.menuType === "MENU" || m.menuType === "LINK")
          .sort((a, b) => a.sortNo - b.sortNo || a.id - b.id);

        const pages = pageMenus.map((pm) => {
          const btns = (byParent.get(pm.id) ?? []).filter((b) => b.menuType === "BUTTON");
          return {
            menu: pm,
            subtreeIds: [pm.id, ...btns.map((b) => b.id)],
            buttons: btns
          };
        });

        const allMenuIds = [root.id, ...descendants.map((d) => d.id)];
        const enabledNodeCount = pages.filter((p) => effectiveMenuIdSet.has(p.menu.id)).length;
        return {
          root,
          allMenuIds,
          pages,
          enabledNodeCount
        };
      })
      .filter((d) => d.pages.length > 0 || d.allMenuIds.length > 1);
  }, [menus, effectiveMenuIdSet]);

  const kw = search.trim().toLowerCase();

  const filteredPlatform = useMemo(() => {
    if (!kw) return platformModules;
    return platformModules.filter(
      (m) =>
        m.title.toLowerCase().includes(kw) ||
        m.description.toLowerCase().includes(kw) ||
        m.actions.some((a) => a.label.toLowerCase().includes(kw) || a.hint.toLowerCase().includes(kw))
    );
  }, [platformModules, kw]);

  const filteredExtensions = useMemo(() => {
    if (!kw) return extensionDomains;
    return extensionDomains
      .map((d) => {
        const rootHit = d.root.menuName.toLowerCase().includes(kw);
        const matchedPages = rootHit
          ? d.pages
          : d.pages.filter(
              (p) =>
                p.menu.menuName.toLowerCase().includes(kw) ||
                (p.menu.permissionCode || "").toLowerCase().includes(kw) ||
                p.buttons.some(
                  (b) =>
                    b.menuName.toLowerCase().includes(kw) ||
                    (b.permissionCode || "").toLowerCase().includes(kw)
                )
            );
        return { ...d, pages: matchedPages };
      })
      .filter((d) => d.pages.length > 0);
  }, [extensionDomains, kw]);

  const allMobileMenuIds = useMemo(() => {
    const set = new Set<number>();
    for (const m of platformModules) m.allMenuIds.forEach((id) => set.add(id));
    for (const d of extensionDomains) d.allMenuIds.forEach((id) => set.add(id));
    return Array.from(set);
  }, [platformModules, extensionDomains]);

  const toggleDomainExpand = (id: number) => {
    setExpandedDomainIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="flex flex-col gap-3">
      {/* 双层授权说明提示条 */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-border/60 bg-brand-soft/45 px-3 py-2 text-xs text-fg-secondary">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <Info className="h-3.5 w-3.5 shrink-0 text-brand" />
          <span>
            移动端 App 与 PC 端共用同一套权限码，在此开关手机端应用与按钮会实时联动菜单权限；点击底部「保存权限」后生效。
          </span>
        </div>
        {onOpenTenantApps && (
          <Button variant="ghost" size="xs" onClick={onOpenTenantApps} className="shrink-0 text-brand-text">
            租户应用开通
            <ExternalLink className="h-3 w-3" />
          </Button>
        )}
      </div>

      {/* 搜索与快捷操作 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="搜索 App 入口、业务页面或按钮..."
          leadingIcon={<Search className="h-3.5 w-3.5" />}
          className="w-60 flex-1 min-w-[200px]"
        />
        {canWrite && (
          <div className="flex items-center gap-1.5">
            <Button
              variant="soft"
              size="xs"
              onClick={() => onToggleIds(allMobileMenuIds, true)}
            >
              全开 App 权限
            </Button>
            <Button
              variant="ghost"
              size="xs"
              onClick={() => onToggleIds(allMobileMenuIds, false)}
            >
              清空 App 权限
            </Button>
          </div>
        )}
      </div>

      {/* 第一区块：App 底部导航栏与平台通用服务 */}
      {filteredPlatform.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between px-0.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-fg">
              <Smartphone className="h-3.5 w-3.5 text-brand" />
              App 底部导航与平台服务
            </span>
            <span className="text-[11px] text-fg-muted tabular-nums">
              {filteredPlatform.filter((m) => m.enabledCount > 0).length} / {filteredPlatform.length} 项已开启
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2.5">
            {filteredPlatform.map((mod) => {
              const allOn = mod.enabledCount === mod.totalCount && mod.totalCount > 0;
              const someOn = mod.enabledCount > 0;
              return (
                <div
                  key={mod.key}
                  className={cn(
                    "rounded-xl border p-3 transition-colors",
                    someOn ? "border-brand-border/60 bg-surface" : "border-line bg-surface-subtle/40"
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span
                        className={cn(
                          "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
                          someOn ? "bg-brand-soft text-brand-text" : "bg-surface-subtle text-fg-muted"
                        )}
                      >
                        <MenuIcon name={mod.icon} className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[13px] font-semibold text-fg">{mod.title}</span>
                          <StatusBadge tone={someOn ? "primary" : "neutral"}>{mod.zone}</StatusBadge>
                          {someOn && !allOn && (
                            <StatusBadge tone="warning">
                              部分开启 ({mod.enabledCount}/{mod.totalCount})
                            </StatusBadge>
                          )}
                        </div>
                        <p className="mt-0.5 text-[11.5px] leading-relaxed text-fg-muted">{mod.description}</p>
                      </div>
                    </div>
                    <Switch
                      checked={someOn}
                      disabled={!canWrite}
                      onCheckedChange={(checked) => onToggleIds(mod.allMenuIds, checked)}
                    />
                  </div>

                  {/* 细粒度功能与按钮开关胶囊 */}
                  <div className="mt-2.5 flex flex-wrap gap-1.5 pl-10">
                    {mod.actions.map((act) => (
                      <button
                        key={act.key}
                        type="button"
                        disabled={!canWrite}
                        title={act.hint}
                        onClick={() => onToggleIds(act.menuIds, !act.enabled)}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-60",
                          act.enabled
                            ? "border-brand/40 bg-brand-soft text-brand-text"
                            : "border-line bg-surface text-fg-secondary hover:border-line-strong hover:text-fg"
                        )}
                      >
                        <span
                          className={cn(
                            "flex h-3.5 w-3.5 items-center justify-center rounded-sm border",
                            act.enabled
                              ? "border-brand bg-brand text-white"
                              : "border-line-strong bg-surface"
                          )}
                        >
                          {act.enabled && <Check className="h-2.5 w-2.5" />}
                        </span>
                        <span>{act.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 第二区块：自动发现的扩展业务 App 工作台模块（默认收起，点开精细勾选） */}
      {filteredExtensions.length > 0 && (
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between px-0.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-fg">
              <MenuIcon name="LayoutGrid" className="h-3.5 w-3.5 text-brand" />
              业务应用移动端功能
            </span>
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-fg-muted tabular-nums">
                {filteredExtensions.length} 个业务域
              </span>
              <button
                type="button"
                className="text-[11px] font-medium text-brand-text hover:underline cursor-pointer"
                onClick={() => {
                  if (expandedDomainIds.size >= filteredExtensions.length) {
                    setExpandedDomainIds(new Set());
                  } else {
                    setExpandedDomainIds(new Set(filteredExtensions.map((d) => d.root.id)));
                  }
                }}
              >
                {expandedDomainIds.size >= filteredExtensions.length ? "全部收起" : "全部展开"}
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {filteredExtensions.map((domain) => {
              const expanded = Boolean(kw) || expandedDomainIds.has(domain.root.id);
              const totalPages = domain.pages.length;
              const someOn = domain.enabledNodeCount > 0 || effectiveMenuIdSet.has(domain.root.id);
              const allOn = totalPages > 0 && domain.enabledNodeCount === totalPages;

              return (
                <div
                  key={domain.root.id}
                  className={cn(
                    "rounded-xl border transition-colors",
                    someOn ? "border-brand-border/55 bg-surface" : "border-line bg-surface-subtle/40"
                  )}
                >
                  <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                    <button
                      type="button"
                      onClick={() => toggleDomainExpand(domain.root.id)}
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
                          name={domain.root.icon}
                          code={domain.root.menuCode}
                          title={domain.root.menuName}
                          className="h-3.5 w-3.5"
                        />
                      </span>
                      <span className="truncate text-[13px] font-semibold text-fg">{domain.root.menuName}</span>
                      <StatusBadge tone={allOn ? "success" : someOn ? "primary" : "neutral"}>
                        {domain.enabledNodeCount} / {totalPages} 页面
                      </StatusBadge>
                    </button>
                    <Switch
                      checked={someOn}
                      disabled={!canWrite}
                      onCheckedChange={(checked) => onToggleIds(domain.allMenuIds, checked)}
                    />
                  </div>

                  {expanded && (
                    <div className="border-t border-line-subtle px-3 py-2.5 space-y-2">
                      <div className="flex flex-wrap gap-1.5">
                        {domain.pages.map(({ menu: pm, subtreeIds, buttons }) => {
                          const pageOn = effectiveMenuIdSet.has(pm.id);
                          return (
                            <div key={pm.id} className="inline-flex flex-wrap items-center gap-1">
                              <button
                                type="button"
                                disabled={!canWrite}
                                title={pm.permissionCode || pm.routePath || pm.menuCode}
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
            })}
          </div>
        </div>
      )}

      {filteredPlatform.length === 0 && filteredExtensions.length === 0 && (
        <div className="rounded-xl border border-line bg-surface-subtle/40 py-10 text-center text-xs text-fg-muted">
          未找到匹配「{search}」的移动端 App 功能
        </div>
      )}
    </div>
  );
}
