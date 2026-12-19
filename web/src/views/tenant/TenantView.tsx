import { useMemo } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { fetchTenantPage } from "@saas-basics/core-sdk/api/tenant";
import { queryKeys } from "@saas-basics/core-sdk";
import { Button, ControlSurface, SegmentedTabs, StatusBadge } from "@saas-basics/ui";
import { TenantOverviewSection } from "./sections/TenantOverviewSection";
import { TenantLedgerSection } from "./sections/TenantLedgerSection";
import { TenantPackagesSection } from "./sections/TenantPackagesSection";
import { TenantIsolationSection } from "./sections/TenantIsolationSection";
import {
  isTenantActive,
  resolveTenantRouteState,
  TENANT_TAB_PATHS,
  type TenantTabKey
} from "./tenantHelpers";

export interface TenantViewProps {
  section?: string;
}

export default function TenantView({ section }: TenantViewProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const routeState = useMemo(
    () => resolveTenantRouteState(location.pathname, location.search, section),
    [location.pathname, location.search, section]
  );

  const tenantsQuery = useQuery({
    queryKey: queryKeys.tenants.list(),
    queryFn: fetchTenantPage
  });

  const tenants = tenantsQuery.data ?? [];
  const activeCount = tenants.filter((t) => isTenantActive(t.status)).length;

  const handleTabChange = (nextTab: TenantTabKey, options?: { openCreate?: boolean }) => {
    const basePath = TENANT_TAB_PATHS[nextTab];
    const target = options?.openCreate ? `${basePath}?action=create` : basePath;
    navigate(target);
  };

  const handleRefreshAll = () => {
    void qc.invalidateQueries({ queryKey: queryKeys.tenants.all });
  };

  const handleClearCreateIntent = () => {
    if (location.search.includes("action=create")) {
      navigate(location.pathname, { replace: true });
    }
  };

  return (
    <ControlSurface
      title="多租户运营中心"
      badge={
        <StatusBadge tone="primary" dot>
          在网活跃 {activeCount} / {tenants.length} 家
        </StatusBadge>
      }
      actions={
        <>
          <SegmentedTabs
            value={routeState.tab}
            onChange={(tab) => handleTabChange(tab)}
            options={[
              { value: "overview", label: "总览与账单" },
              { value: "ledger", label: "租户台账", badge: tenants.length },
              { value: "packages", label: "商业套餐" },
              { value: "isolation", label: "隔离拓扑" }
            ]}
          />
          <Button
            variant="outline"
            size="sm"
            onClick={handleRefreshAll}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            刷新
          </Button>
        </>
      }
    >
      {routeState.tab === "overview" && <TenantOverviewSection onNavigateTab={handleTabChange} />}
      {routeState.tab === "ledger" && (
        <TenantLedgerSection
          isOnboarding={routeState.isOnboarding}
          isAppsRoute={routeState.isAppsRoute}
          initialOpenCreate={routeState.openCreateOnMount}
          initialAppsTenantId={routeState.initialAppsTenantId}
          onClearCreateIntent={handleClearCreateIntent}
        />
      )}
      {routeState.tab === "packages" && <TenantPackagesSection />}
      {routeState.tab === "isolation" && <TenantIsolationSection />}
    </ControlSurface>
  );
}
