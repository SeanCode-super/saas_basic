import { useMemo } from "react";
import { AlertTriangle, CheckCircle2, Wrench } from "lucide-react";
import type { IamMenuRow } from "@saas-basics/core-sdk/api/iam";
import { Button, StatusBadge, SurfaceCard } from "@saas-basics/ui";

export interface MenuAnomalyItem {
  id: string;
  severity: "warning" | "danger";
  menu: IamMenuRow;
  reason: string;
}

export interface IamMenuExceptionPanelProps {
  menus: IamMenuRow[];
  onEditMenu?: (menu: IamMenuRow) => void;
}

export function IamMenuExceptionPanel({ menus, onEditMenu }: IamMenuExceptionPanelProps) {
  const anomalies = useMemo<MenuAnomalyItem[]>(() => {
    const list: MenuAnomalyItem[] = [];
    const byId = new Map<number, IamMenuRow>();
    const codeCounts = new Map<string, number>();

    for (const m of menus) {
      byId.set(m.id, m);
      codeCounts.set(m.menuCode, (codeCounts.get(m.menuCode) ?? 0) + 1);
    }

    for (const m of menus) {
      if ((codeCounts.get(m.menuCode) ?? 0) > 1) {
        list.push({
          id: `dup-${m.id}`,
          severity: "danger",
          menu: m,
          reason: `菜单编码 ${m.menuCode} 存在重复定义`
        });
      }
      if (m.parentId > 0 && !byId.has(m.parentId)) {
        list.push({
          id: `orphan-${m.id}`,
          severity: "danger",
          menu: m,
          reason: `父节点 #${m.parentId} 不存在（孤儿菜单）`
        });
      }
      if (m.menuType === "MENU" && m.status === "ENABLED" && !(m.routePath || "").trim()) {
        list.push({
          id: `nopath-${m.id}`,
          severity: "warning",
          menu: m,
          reason: "启用态页面菜单缺少路由路径 routePath"
        });
      }
      if (m.parentId > 0 && byId.has(m.parentId)) {
        const parent = byId.get(m.parentId)!;
        if (parent.status !== "ENABLED" && m.status === "ENABLED") {
          list.push({
            id: `disabled-parent-${m.id}`,
            severity: "warning",
            menu: m,
            reason: `父级目录「${parent.menuName}」已停用，导致该启用菜单不可达`
          });
        }
      }
    }
    return list;
  }, [menus]);

  if (anomalies.length === 0) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/8 px-3.5 py-2 text-xs text-emerald-700 dark:text-emerald-300">
        <CheckCircle2 className="h-4 w-4 shrink-0" />
        <span>菜单拓扑健康校验通过：0 重复编码、0 孤儿节点、0 断链路由。</span>
      </div>
    );
  }

  return (
    <SurfaceCard className="border-amber-500/30 bg-amber-500/5 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-300">
          <AlertTriangle className="h-4 w-4" />
          发现 {anomalies.length} 项菜单拓扑配置异常
        </div>
        <StatusBadge tone="warning">建议立即修复</StatusBadge>
      </div>
      <div className="max-h-40 divide-y divide-line-subtle overflow-y-auto rounded-lg border border-line-subtle bg-surface">
        {anomalies.map((item) => (
          <div key={item.id} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <StatusBadge tone={item.severity === "danger" ? "danger" : "warning"}>
                  {item.menu.menuType}
                </StatusBadge>
                <span className="font-medium text-fg">{item.menu.menuName}</span>
                <span className="font-mono text-[11px] text-fg-muted">{item.menu.menuCode}</span>
              </div>
              <div className="mt-0.5 text-[11.5px] text-fg-muted">{item.reason}</div>
            </div>
            {onEditMenu && (
              <Button variant="ghost" size="xs" onClick={() => onEditMenu(item.menu)}>
                <Wrench className="h-3 w-3" />
                修复
              </Button>
            )}
          </div>
        ))}
      </div>
    </SurfaceCard>
  );
}
