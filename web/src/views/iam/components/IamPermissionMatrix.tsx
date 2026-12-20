import { useMemo, useState } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { Check, Grid3x3, Minus, Monitor, Search, Smartphone } from "lucide-react";
import {
  fetchIamDataPermissionRules,
  fetchIamMenus,
  fetchIamRoles,
  fetchRoleMenuIds,
  type IamMenuRow,
  type IamRoleRow
} from "@saas-basics/core-sdk/api/iam";
import { Input, SegmentedTabs, StatusBadge, SurfaceCard, cn } from "@saas-basics/ui";
import { resolveClientType } from "./mobileMenuMeta";

export interface IamPermissionMatrixProps {
  onSelectRole?: (role: IamRoleRow) => void;
}

const SCOPE_LABELS: Record<string, string> = {
  ALL: "全部数据",
  TENANT: "全企业",
  COMPANY: "本公司",
  ORG_AND_CHILDREN: "本公司及分支",
  DEPT_AND_CHILDREN: "本部门及下级",
  DEPT_ONLY: "仅本部门",
  DEPT: "仅本部门",
  SELF_AND_SUBORDINATES: "本人及下级",
  SELF: "仅本人",
  CUSTOM: "自定义部门"
};

export function IamPermissionMatrix({ onSelectRole }: IamPermissionMatrixProps) {
  const [keyword, setKeyword] = useState("");
  const [onlyActiveRoles, setOnlyActiveRoles] = useState(true);
  const [clientFilter, setClientFilter] = useState<"ALL" | "PC" | "MOBILE">("ALL");

  const rolesQ = useQuery({ queryKey: ["iam", "roles"], queryFn: fetchIamRoles });
  const menusQ = useQuery({ queryKey: ["iam", "menus"], queryFn: () => fetchIamMenus() });
  const rulesQ = useQuery({ queryKey: ["iam", "data-permission-rules"], queryFn: fetchIamDataPermissionRules });

  const roles = useMemo(() => {
    const all = rolesQ.data ?? [];
    return onlyActiveRoles ? all.filter((r) => r.status === "ENABLED") : all;
  }, [onlyActiveRoles, rolesQ.data]);

  const roleMenuQueries = useQueries({
    queries: roles.map((role) => ({
      queryKey: ["iam", "role-menus", role.id],
      queryFn: () => fetchRoleMenuIds(role.id),
      staleTime: 60_000
    }))
  });

  const roleMenuMap = useMemo(() => {
    const map = new Map<number, Set<number>>();
    roles.forEach((role, idx) => {
      const ids = roleMenuQueries[idx]?.data ?? [];
      map.set(role.id, new Set(ids));
    });
    return map;
  }, [roleMenuQueries, roles]);

  const roleScopeMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const rule of rulesQ.data ?? []) {
      if (rule.subjectType === "ROLE" && rule.status === "ENABLED") {
        map.set(rule.subjectValue, rule.scopeType);
      }
    }
    return map;
  }, [rulesQ.data]);

  // Group leaf menus by top-level directory/root module
  const moduleGroups = useMemo(() => {
    const menus = (menusQ.data ?? []).filter(
      (m) => clientFilter === "ALL" || resolveClientType(m) === clientFilter
    );
    const byId = new Map<number, IamMenuRow>();
    menus.forEach((m) => byId.set(m.id, m));

    const findRoot = (m: IamMenuRow): IamMenuRow => {
      let cur = m;
      const visited = new Set<number>([cur.id]);
      while (cur.parentId && byId.has(cur.parentId) && !visited.has(cur.parentId)) {
        cur = byId.get(cur.parentId)!;
        visited.add(cur.id);
      }
      return cur;
    };

    const grouped = new Map<number, { root: IamMenuRow; leaves: IamMenuRow[] }>();
    for (const m of menus) {
      if (m.status !== "ENABLED") continue;
      const root = findRoot(m);
      if (!grouped.has(root.id)) {
        grouped.set(root.id, { root, leaves: [] });
      }
      if (m.menuType !== "DIRECTORY") {
        grouped.get(root.id)!.leaves.push(m);
      }
    }

    const kw = keyword.trim().toLowerCase();
    return Array.from(grouped.values())
      .filter((g) => g.leaves.length > 0 || g.root.menuType === "MENU")
      .filter((g) => {
        if (!kw) return true;
        return (
          g.root.menuName.toLowerCase().includes(kw) ||
          g.root.menuCode.toLowerCase().includes(kw) ||
          g.leaves.some((l) => l.menuName.toLowerCase().includes(kw))
        );
      })
      .sort((a, b) => (a.root.sortNo ?? 0) - (b.root.sortNo ?? 0));
  }, [clientFilter, keyword, menusQ.data]);

  return (
    <SurfaceCard className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Grid3x3 className="h-4 w-4 text-brand" />
          <span className="text-sm font-semibold text-fg">角色 × 功能域权限全景矩阵</span>
          <StatusBadge tone="neutral">
            {roles.length} 角色 · {moduleGroups.length} 功能域
          </StatusBadge>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <SegmentedTabs
            size="sm"
            value={clientFilter}
            onChange={(val) => setClientFilter(val as "ALL" | "PC" | "MOBILE")}
            options={[
              { value: "ALL", label: "全部终端" },
              {
                value: "PC",
                label: (
                  <span className="inline-flex items-center gap-1">
                    <Monitor className="h-3 w-3" />
                    PC 端
                  </span>
                )
              },
              {
                value: "MOBILE",
                label: (
                  <span className="inline-flex items-center gap-1">
                    <Smartphone className="h-3 w-3" />
                    移动端 App
                  </span>
                )
              }
            ]}
          />
          <label className="inline-flex items-center gap-1.5 text-xs text-fg-secondary cursor-pointer">
            <input
              type="checkbox"
              checked={onlyActiveRoles}
              onChange={(e) => setOnlyActiveRoles(e.target.checked)}
              className="rounded border-line text-brand"
            />
            仅看启用角色
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-fg-muted" />
            <Input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="筛选功能模块..."
              className="w-52 pl-8"
            />
          </div>
        </div>
      </div>

      <div className="overflow-auto rounded-xl border border-line-subtle max-h-[600px]">
        <table className="w-full border-collapse text-xs">
          <thead className="sticky top-0 z-10 bg-surface-subtle">
            <tr>
              <th className="sticky left-0 z-20 min-w-[200px] border-b border-r border-line-subtle bg-surface-subtle px-3 py-2.5 text-left font-semibold text-fg">
                功能模块 / 菜单项数
              </th>
              {roles.map((role) => {
                const scope =
                  role.dataScopeType ||
                  roleScopeMap.get(String(role.id)) ||
                  roleScopeMap.get(role.roleCode) ||
                  "ALL";
                return (
                  <th
                    key={role.id}
                    className="min-w-[128px] border-b border-line-subtle px-2.5 py-2 text-center font-medium text-fg"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectRole?.(role)}
                      className="inline-flex flex-col items-center gap-1 hover:text-brand-text cursor-pointer"
                    >
                      <span className="max-w-[116px] truncate font-semibold">{role.roleName}</span>
                      <span className="rounded bg-surface px-1.5 py-0.5 text-[10px] font-normal text-fg-muted border border-line-subtle">
                        {SCOPE_LABELS[scope] || scope}
                      </span>
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-line-subtle">
            {moduleGroups.map(({ root, leaves }) => {
              const targetIds = leaves.length > 0 ? leaves.map((l) => l.id) : [root.id];
              return (
                <tr key={root.id} className="hover:bg-surface-hover/40">
                  <td className="sticky left-0 z-10 border-r border-line-subtle bg-surface px-3 py-2">
                    <div className="font-medium text-fg">{root.menuName}</div>
                    <div className="font-mono text-[10.5px] text-fg-muted">
                      {root.menuCode} · {targetIds.length} 项
                    </div>
                  </td>
                  {roles.map((role) => {
                    const granted = roleMenuMap.get(role.id) ?? new Set<number>();
                    const isSuper = role.roleCode === "SUPER_ADMIN" || role.roleCode === "PLATFORM_ADMIN";
                    const hitCount = isSuper
                      ? targetIds.length
                      : targetIds.filter((id) => granted.has(id)).length;
                    const full = hitCount === targetIds.length && targetIds.length > 0;
                    const partial = hitCount > 0 && hitCount < targetIds.length;
                    return (
                      <td key={role.id} className="px-2.5 py-2 text-center">
                        <button
                          type="button"
                          onClick={() => onSelectRole?.(role)}
                          title={`${role.roleName} · ${root.menuName}: ${hitCount}/${targetIds.length}`}
                          className={cn(
                            "inline-flex items-center justify-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer",
                            full
                              ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                              : partial
                                ? "bg-brand-soft text-brand-text"
                                : "bg-surface-subtle text-fg-muted/60"
                          )}
                        >
                          {full ? (
                            <>
                              <Check className="h-3 w-3" />
                              全部 ({hitCount})
                            </>
                          ) : partial ? (
                            <span>
                              部分 {hitCount}/{targetIds.length}
                            </span>
                          ) : (
                            <Minus className="h-3 w-3" />
                          )}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </SurfaceCard>
  );
}
