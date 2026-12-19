import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowUpRight, Blocks, RefreshCw, RotateCcw, Search } from "lucide-react";
import {
  fetchTenantAppCatalog,
  resetTenantPackageBaseline,
  toggleTenantAppAuthorization,
  upgradeTenantApp,
  type TenantAppCatalogItem,
  type TenantRow
} from "@saas-basics/core-sdk/api/tenant";
import { extractApiErrorMessage, queryKeys } from "@saas-basics/core-sdk";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  InlineAlert,
  Input,
  Select,
  Skeleton,
  StatusBadge,
  Switch,
  WorkspaceDrawer,
  useManualRefresh
} from "@saas-basics/ui";
import { useAuthStore } from "@/stores/auth";

export interface TenantAppAuthDrawerProps {
  tenant: TenantRow | null;
  onClose: () => void;
}

const CATEGORY_LABELS: Record<string, string> = {
  SYSTEM: "核心底座",
  CORE: "核心底座",
  COLLABORATION: "协同引擎",
  BUSINESS: "业务中台",
  INFRA: "基础工具",
  SECURITY: "安全风控",
  INTEGRATION: "开放集成",
  DEV: "研发运维"
};

function getAppStatusMeta(status: TenantAppCatalogItem["status"]) {
  switch (status) {
    case "ENABLED":
      return { label: "已授权", tone: "success" as const };
    case "TRIAL":
      return { label: "试用中", tone: "primary" as const };
    case "EXPIRED":
      return { label: "已到期", tone: "danger" as const };
    default:
      return { label: "未授权", tone: "neutral" as const };
  }
}

export function TenantAppAuthDrawer({ tenant, onClose }: TenantAppAuthDrawerProps) {
  const qc = useQueryClient();
  const canWrite = useAuthStore(
    (s) => s.hasPermission("tenant:write") || s.hasPermission("tenant:edit") || s.hasPermission("tenant:toggle")
  );
  const [keyword, setKeyword] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  const catalogQuery = useQuery({
    queryKey: queryKeys.tenants.extensions(tenant?.id),
    queryFn: () => fetchTenantAppCatalog(tenant!.id),
    enabled: Boolean(tenant?.id),
    placeholderData: undefined
  });

  const { refreshing: isManualRefreshing, trigger: handleManualRefresh } = useManualRefresh(() =>
    catalogQuery.refetch()
  );

  const toggleMut = useMutation({
    mutationFn: ({ app, enabled }: { app: TenantAppCatalogItem; enabled: boolean }) =>
      toggleTenantAppAuthorization(
        {
          appCode: app.appCode,
          enabled,
          remark: enabled ? "运营中心授权开通应用" : "运营中心停用回收应用"
        },
        tenant!.id
      ),
    onSuccess: (_data, vars) => {
      toast.success(
        `应用「${vars.app.appName}」已${vars.enabled ? "授权开通" : "回收停用"}`
      );
      void qc.invalidateQueries({ queryKey: queryKeys.tenants.extensions(tenant?.id) });
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "更新应用授权失败"))
  });

  const upgradeMut = useMutation({
    mutationFn: ({ code, revision }: { code: string; revision: number; appName: string }) =>
      upgradeTenantApp(code, revision, tenant!.id),
    onSuccess: (_data, vars) => {
      toast.success(`扩展应用「${vars.appName}」已升级至版本 r${vars.revision}`);
      void qc.invalidateQueries({ queryKey: queryKeys.tenants.extensions(tenant?.id) });
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "升级扩展应用版本失败"))
  });

  const resetBaselineMut = useMutation({
    mutationFn: () => resetTenantPackageBaseline(tenant!.id),
    onSuccess: () => {
      toast.success("已将租户应用授权对齐至当前订阅套餐基线");
      setResetConfirmOpen(false);
      void qc.invalidateQueries({ queryKey: queryKeys.tenants.extensions(tenant?.id) });
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "重置套餐基线失败"))
  });

  const items = useMemo(() => catalogQuery.data ?? [], [catalogQuery.data]);
  const enabledCount = useMemo(
    () => items.filter((item) => item.status === "ENABLED" || item.status === "TRIAL").length,
    [items]
  );

  const filteredItems = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return items.filter((item) => {
      const matchKw =
        !kw ||
        item.appName.toLowerCase().includes(kw) ||
        item.appCode.toLowerCase().includes(kw) ||
        (item.description ?? "").toLowerCase().includes(kw);
      const matchStatus = statusFilter === "ALL" || item.status === statusFilter;
      return matchKw && matchStatus;
    });
  }, [items, keyword, statusFilter]);

  return (
    <>
      <WorkspaceDrawer
        open={Boolean(tenant)}
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
        title={
          <span className="inline-flex items-center gap-2">
            <Blocks className="h-4 w-4 text-brand" />
            租户应用商店授权管控
          </span>
        }
        subtitle={
          tenant
            ? `${tenant.tenantName} (${tenant.tenantCode}) · ${tenant.packageName || "默认套餐"}`
            : undefined
        }
        width="640px"
        footer={
          tenant ? (
            <div className="flex w-full items-center justify-between gap-2">
              <span className="text-xs text-fg-muted tabular-nums">
                已开启 <strong className="text-fg">{enabledCount}</strong> / 共 {items.length} 项应用
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  loading={isManualRefreshing}
                  onClick={() => void handleManualRefresh()}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  刷新目录
                </Button>
                {canWrite && (
                  <Button variant="soft" size="sm" onClick={() => setResetConfirmOpen(true)}>
                    <RotateCcw className="h-3.5 w-3.5" />
                    对齐套餐基线
                  </Button>
                )}
              </div>
            </div>
          ) : undefined
        }
      >
        <div className="flex flex-col gap-3.5">
          <InlineAlert tone="info" title="顶级应用开关即时生效">
            停用某项应用后，该租户下的所有菜单入口、角色分配项及接口访问权限将同步回收屏蔽。
          </InlineAlert>

          {/* Filter Bar */}
          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索应用名称、编码或说明..."
              leadingIcon={<Search className="h-3.5 w-3.5" />}
              className="flex-1 min-w-[180px]"
            />
            <Select
              size="md"
              value={statusFilter}
              onValueChange={setStatusFilter}
              className="w-32"
              options={[
                { value: "ALL", label: "全部状态" },
                { value: "ENABLED", label: "已授权" },
                { value: "TRIAL", label: "试用中" },
                { value: "DISABLED", label: "未授权" },
                { value: "EXPIRED", label: "已到期" }
              ]}
            />
          </div>

          {catalogQuery.isLoading && filteredItems.length === 0 ? (
            <div className="flex flex-col gap-2.5">
              <Skeleton className="h-20 w-full rounded-xl" />
              <Skeleton className="h-20 w-full rounded-xl" />
              <Skeleton className="h-20 w-full rounded-xl" />
            </div>
          ) : catalogQuery.isError ? (
            <InlineAlert tone="danger" title="获取应用授权目录失败">
              {extractApiErrorMessage(catalogQuery.error, "请检查平台权限或稍后重试")}
            </InlineAlert>
          ) : filteredItems.length === 0 ? (
            <EmptyState title="未找到匹配的租户应用" description="请尝试调整搜索词或状态筛选条件" />
          ) : (
            <div className="flex flex-col gap-2.5">
              {filteredItems.map((app) => {
                const statusMeta = getAppStatusMeta(app.status);
                const isAuthorized = app.status === "ENABLED";
                const canUpgrade =
                  app.latestRevision != null &&
                  (app.installedRevision == null || app.installedRevision < app.latestRevision);
                const togglingThis =
                  toggleMut.isPending && toggleMut.variables?.app.appCode === app.appCode;
                const upgradingThis =
                  upgradeMut.isPending && upgradeMut.variables?.code === app.appCode;

                return (
                  <div
                    key={app.appCode}
                    className="rounded-xl border border-line bg-surface p-3.5 flex items-start justify-between gap-3 transition-colors hover:border-line-strong"
                  >
                    <div className="min-w-0 flex-1 flex flex-col gap-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[13.5px] font-semibold text-fg">{app.appName}</span>
                        <span className="rounded bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] text-fg-muted">
                          {app.appCode}
                        </span>
                        <StatusBadge tone={statusMeta.tone} dot>
                          {statusMeta.label}
                        </StatusBadge>
                        <StatusBadge tone="neutral">
                          {CATEGORY_LABELS[(app.category || "").toUpperCase()] ?? app.category}
                        </StatusBadge>
                        {app.isIncludedInPlan && <StatusBadge tone="primary">套餐内置</StatusBadge>}
                      </div>
                      <p className="text-xs leading-relaxed text-fg-secondary">
                        {app.description || "平台标准化应用能力模块"}
                      </p>
                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-fg-muted">
                        <span>最低档位：{app.requiredTier || "基础版"}</span>
                        {app.installedRevision != null && (
                          <span className="font-mono">当前版本 r{app.installedRevision}</span>
                        )}
                        {app.isTrial && app.daysRemaining != null && (
                          <span className="text-warning">试用剩余 {app.daysRemaining} 天</span>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-col items-end gap-2">
                      <Switch
                        checked={isAuthorized}
                        disabled={!canWrite || togglingThis || resetBaselineMut.isPending}
                        onCheckedChange={(checked) => toggleMut.mutate({ app, enabled: checked })}
                        aria-label={`切换 ${app.appName} 授权`}
                      />
                      {canWrite && canUpgrade && app.latestRevision != null && (
                        <Button
                          variant="soft"
                          size="xs"
                          loading={upgradingThis}
                          onClick={() =>
                            upgradeMut.mutate({
                              code: app.appCode,
                              revision: app.latestRevision!,
                              appName: app.appName
                            })
                          }
                        >
                          <ArrowUpRight className="h-3 w-3" />
                          升至 r{app.latestRevision}
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </WorkspaceDrawer>

      <ConfirmDialog
        open={resetConfirmOpen}
        onOpenChange={setResetConfirmOpen}
        title="对齐订阅套餐应用基线"
        description={
          tenant
            ? `确定将租户「${tenant.tenantName}」的应用授权重置为其所属套餐（${tenant.packageName || "默认套餐"}）的标准基线吗？所有手动覆盖配置将被清除。`
            : ""
        }
        confirmLabel="确认对齐基线"
        loading={resetBaselineMut.isPending}
        onConfirm={() => resetBaselineMut.mutate()}
      />
    </>
  );
}
