import { useQuery } from "@tanstack/react-query";
import { ArrowUpCircle, Gauge, RefreshCw } from "lucide-react";
import { fetchTenantQuotas, type TenantQuotaItem, type TenantRow } from "@saas-basics/core-sdk/api/tenant";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import {
  Button,
  EmptyState,
  InlineAlert,
  Skeleton,
  StatusBadge,
  WorkspaceDrawer,
  useManualRefresh,
  cn
} from "@saas-basics/ui";
import { useAuthStore } from "@/stores/auth";
import { formatDateOnly, getTenantStatusMeta, TENANT_QUERY_KEYS } from "../tenantHelpers";

export interface TenantQuotaDrawerProps {
  tenant: TenantRow | null;
  onClose: () => void;
  onRequestUpgradePlan: (tenant: TenantRow) => void;
}

function getQuotaTone(status: TenantQuotaItem["status"]) {
  if (status === "DANGER") return { badge: "danger" as const, bar: "bg-danger", label: "超限告警" };
  if (status === "WARNING") return { badge: "warning" as const, bar: "bg-warning", label: "接近阈值" };
  return { badge: "success" as const, bar: "bg-brand", label: "健康充裕" };
}

export function TenantQuotaDrawer({ tenant, onClose, onRequestUpgradePlan }: TenantQuotaDrawerProps) {
  const canEdit = useAuthStore(
    (s) => s.hasPermission("tenant:write") || s.hasPermission("tenant:edit")
  );
  const quotaQuery = useQuery({
    queryKey: TENANT_QUERY_KEYS.quotas(tenant?.id),
    queryFn: () => fetchTenantQuotas(tenant!.id),
    enabled: Boolean(tenant?.id),
    placeholderData: undefined
  });

  const { refreshing: isManualRefreshing, trigger: handleManualRefresh } = useManualRefresh(() =>
    quotaQuery.refetch()
  );

  const data = quotaQuery.data;
  const statusMeta = getTenantStatusMeta(data?.lifecycleStatus ?? tenant?.status);

  return (
    <WorkspaceDrawer
      open={Boolean(tenant)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={
        <span className="inline-flex items-center gap-2">
          <Gauge className="h-4 w-4 text-brand" />
          租户资源配额水位
        </span>
      }
      subtitle={tenant ? `${tenant.tenantName} (${tenant.tenantCode})` : undefined}
      width="540px"
      footer={
        tenant ? (
          <>
            <Button
              variant="outline"
              size="sm"
              loading={isManualRefreshing}
              onClick={() => void handleManualRefresh()}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              刷新水位
            </Button>
            {canEdit && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  onClose();
                  onRequestUpgradePlan(tenant);
                }}
              >
                <ArrowUpCircle className="h-3.5 w-3.5" />
                升级订阅套餐
              </Button>
            )}
          </>
        ) : undefined
      }
    >
      {quotaQuery.isLoading && !data ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-20 w-full rounded-xl" />
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-24 w-full rounded-xl" />
        </div>
      ) : quotaQuery.isError ? (
        <InlineAlert tone="danger" title="加载租户配额失败">
          {extractApiErrorMessage(quotaQuery.error, "无法获取实时配额数据")}
        </InlineAlert>
      ) : data ? (
        <div className="flex flex-col gap-4">
          {/* Summary Banner */}
          <div className="rounded-xl border border-line bg-surface-subtle p-3.5 flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-fg">{data.tenantName}</div>
                <div className="text-xs font-mono text-fg-muted">{data.tenantCode}</div>
              </div>
              <StatusBadge tone={statusMeta.tone} dot>
                {statusMeta.label}
              </StatusBadge>
            </div>
            <div className="grid grid-cols-3 gap-2 border-t border-line-subtle pt-2.5 text-xs">
              <div>
                <div className="text-[11px] text-fg-muted">当前套餐</div>
                <div className="mt-0.5 font-medium text-fg">{data.packageName || "-"}</div>
              </div>
              <div>
                <div className="text-[11px] text-fg-muted">履约到期日</div>
                <div className="mt-0.5 tabular-nums font-medium text-fg">{formatDateOnly(data.expireAt)}</div>
              </div>
              <div>
                <div className="text-[11px] text-fg-muted">剩余周期</div>
                <div className="mt-0.5 tabular-nums font-medium text-fg">
                  {data.daysRemaining === null || data.daysRemaining === undefined
                    ? "永久有效"
                    : data.daysRemaining < 0
                      ? `逾期 ${Math.abs(data.daysRemaining)} 天`
                      : `剩余 ${data.daysRemaining} 天`}
                </div>
              </div>
            </div>
          </div>

          {/* Quota Meters */}
          {data.quotas.length === 0 ? (
            <EmptyState title="暂无配额监控项" description="当前套餐尚未初始化资源配额指标" />
          ) : (
            <div className="flex flex-col gap-2.5">
              {data.quotas.map((item) => {
                const tone = getQuotaTone(item.status);
                const clampedPercent = Math.max(0, Math.min(100, Number(item.usagePercent ?? 0)));
                return (
                  <div
                    key={item.quotaCode}
                    className="rounded-xl border border-line bg-surface p-3.5 flex flex-col gap-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold text-fg">{item.quotaName}</div>
                        <div className="text-[11px] font-mono text-fg-muted">{item.quotaCode}</div>
                      </div>
                      <StatusBadge tone={tone.badge}>{tone.label}</StatusBadge>
                    </div>

                    <div className="h-2 w-full overflow-hidden rounded-full bg-surface-subtle">
                      <div
                        className={cn("h-full rounded-full transition-all duration-300", tone.bar)}
                        style={{ width: `${clampedPercent}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between text-xs tabular-nums">
                      <span className="text-fg-secondary">
                        已用 <strong className="text-fg">{Number(item.usedValue ?? 0).toLocaleString()}</strong> / 上限{" "}
                        {Number(item.quotaValue ?? 0).toLocaleString()}
                      </span>
                      <span className="font-semibold text-fg">{clampedPercent.toFixed(1)}%</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}
    </WorkspaceDrawer>
  );
}
