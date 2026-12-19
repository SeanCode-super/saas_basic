import { useMemo, useState } from "react";
import {
  Briefcase,
  Building2,
  GitBranch,
  GitCompare,
  Plus,
  RefreshCw,
  UserPlus
} from "lucide-react";
import {
  Button,
  ControlSurface,
  KpiStrip,
  SegmentedTabs,
  StatusBadge,
  useManualRefresh,
  type KpiItem
} from "@saas-basics/ui";
import { useAuthStore } from "@/stores/auth";
import { useTenantStore } from "@/stores/tenant";
import { OrgTreeWorkbench, useOrgTreeController } from "./components/OrgTreeWorkbench";
import { LegalEntityWorkbench, useLegalEntityController } from "./components/LegalEntityWorkbench";

type OrganizationTab = "org-tree" | "legal-entities";

export default function OrganizationView() {
  const [activeTab, setActiveTab] = useState<OrganizationTab>("org-tree");
  const tenantIdFromTenant = useTenantStore((s) => s.currentTenant.id);
  const tenantIdFromAuth = useAuthStore((s) => s.currentUser?.tenantId ?? 0);
  const canWriteOrgTree = useAuthStore(
    (s) => s.hasPermission("organization:write") || s.hasPermission("iam:user:write")
  );
  const canWriteLegalOrg = useAuthStore((s) => s.hasPermission("organization:write"));
  const currentTenantId = tenantIdFromTenant || tenantIdFromAuth || 1;

  const orgTreeController = useOrgTreeController(currentTenantId);
  const legalController = useLegalEntityController(true);

  const kpiItems = useMemo<KpiItem[]>(() => {
    const depts = orgTreeController.departments;
    const emps = orgTreeController.employees;
    const rootCount = depts.filter((d) => Number(d.parentId ?? 0) <= 0).length;
    const enabledDeptCount = depts.filter((d) => d.status === "ENABLED").length;
    const activeEmpCount = emps.filter((e) => e.employeeStatus === "ACTIVE").length;
    const boundCount = emps.filter((e) => Number(e.boundUserCount ?? 0) > 0).length;
    const bindRate = emps.length > 0 ? Math.round((boundCount / emps.length) * 100) : 0;

    return [
      {
        label: "顶级法人 / 根组织",
        value: rootCount,
        hint: `启用组织 ${enabledDeptCount} / ${depts.length}`,
        tone: "brand"
      },
      {
        label: "组织架构单元",
        value: depts.length,
        hint: `岗位体系 ${orgTreeController.positions.length} 个`,
        tone: "default"
      },
      {
        label: "在册员工总数",
        value: emps.length,
        hint: `在职 ${activeEmpCount} 人`,
        tone: "success"
      },
      {
        label: "账号已开通率",
        value: `${bindRate}%`,
        hint: `已绑定 ${boundCount} / ${emps.length} 人`,
        tone: bindRate >= 80 ? "success" : "warning"
      }
    ];
  }, [
    orgTreeController.departments,
    orgTreeController.employees,
    orgTreeController.positions.length
  ]);

  const { refreshing: isRefreshing, trigger: handleRefresh } = useManualRefresh(async () => {
    if (activeTab === "org-tree") {
      await orgTreeController.refreshAll();
    } else {
      await legalController.refreshAll();
    }
  });

  return (
    <ControlSurface
      title="组织与成员中心"
      badge={<StatusBadge tone="primary">组织主数据</StatusBadge>}
      actions={
        <>
          <Button
            variant="outline"
            size="sm"
            loading={isRefreshing}
            onClick={handleRefresh}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            刷新
          </Button>

          {activeTab === "org-tree" ? (
            canWriteOrgTree ? (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={orgTreeController.openPositionCreate}
                >
                  <Briefcase className="h-3.5 w-3.5" />
                  新建岗位
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => orgTreeController.openDeptCreate(0)}
                >
                  <Plus className="h-3.5 w-3.5" />
                  新建根组织
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => orgTreeController.openEmployeeCreate(0)}
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  员工入职一表通
                </Button>
              </>
            ) : null
          ) : (
            <>
              <Button
                variant="outline"
                size="sm"
                loading={legalController.verifyMigrationMut.isPending}
                onClick={legalController.openVerifyQuick}
              >
                <GitCompare className="h-3.5 w-3.5" />
                核验迁移状态
              </Button>
              {canWriteLegalOrg && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={legalController.openCreateOrg}
                >
                  <Building2 className="h-3.5 w-3.5" />
                  新建法人实体
                </Button>
              )}
            </>
          )}
        </>
      }
    >
      <div className="space-y-4">
        <KpiStrip items={kpiItems} columns={4} />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <SegmentedTabs<OrganizationTab>
            value={activeTab}
            onChange={setActiveTab}
            options={[
              {
                value: "org-tree",
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <GitBranch className="h-3.5 w-3.5" />
                    <span>组织树与在岗成员</span>
                  </span>
                ),
                badge: orgTreeController.departments.length
              },
              {
                value: "legal-entities",
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <Building2 className="h-3.5 w-3.5" />
                    <span>多法人实体与双层组织</span>
                  </span>
                ),
                badge:
                  activeTab === "legal-entities"
                    ? legalController.organizations.length
                    : undefined
              }
            ]}
          />
        </div>

        {activeTab === "org-tree" ? (
          <OrgTreeWorkbench controller={orgTreeController} />
        ) : (
          <LegalEntityWorkbench controller={legalController} />
        )}
      </div>
    </ControlSurface>
  );
}
