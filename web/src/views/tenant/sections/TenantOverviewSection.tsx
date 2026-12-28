import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  Building2,
  Layers,
  Package,
  Plus,
  ReceiptText,
  RefreshCw,
  ShieldCheck
} from "lucide-react";
import {
  fetchTenantBills,
  fetchTenantMeteringSummary,
  fetchTenantPackages,
  fetchTenantPage,
  type TenantBillRow
} from "@saas-basics/core-sdk/api/tenant";
import { extractApiErrorMessage, queryKeys } from "@saas-basics/core-sdk";
import { formatCurrency, formatDateTime } from "@saas-basics/shared-domain";
import {
  Button,
  InlineAlert,
  KpiStrip,
  ProDataTable,
  Select,
  StatusBadge,
  SurfaceCard
} from "@saas-basics/ui";
import { useAuthStore } from "@/stores/auth";
import {
  formatDateOnly,
  formatStorageFromMb,
  getBillStatusMeta,
  isTenantActive,
  normalizeIsolationMode,
  resolveCurrencySymbol,
  resolveTenantSpaceCategory,
  TENANT_QUERY_KEYS,
  type TenantTabKey
} from "../tenantHelpers";

export interface TenantOverviewSectionProps {
  onNavigateTab: (tab: TenantTabKey, options?: { openCreate?: boolean }) => void;
}

export function TenantOverviewSection({ onNavigateTab }: TenantOverviewSectionProps) {
  const canCreateTenant = useAuthStore(
    (s) => s.hasPermission("tenant:write") || s.hasPermission("tenant:create")
  );
  const [billSearch, setBillSearch] = useState("");
  const [billStatusFilter, setBillStatusFilter] = useState("ALL");

  const tenantsQuery = useQuery({
    queryKey: queryKeys.tenants.list(),
    queryFn: fetchTenantPage
  });

  const meteringQuery = useQuery({
    queryKey: TENANT_QUERY_KEYS.meteringSummary(),
    queryFn: fetchTenantMeteringSummary
  });

  const billsQuery = useQuery({
    queryKey: TENANT_QUERY_KEYS.bills(),
    queryFn: fetchTenantBills
  });

  const packagesQuery = useQuery({
    queryKey: queryKeys.tenants.packages(),
    queryFn: fetchTenantPackages
  });

  const tenants = useMemo(() => tenantsQuery.data ?? [], [tenantsQuery.data]);
  const bills = useMemo(() => billsQuery.data ?? [], [billsQuery.data]);
  const packages = useMemo(() => packagesQuery.data ?? [], [packagesQuery.data]);
  const metering = meteringQuery.data;

  const tenantMetrics = useMemo(() => {
    let active = 0;
    let trial = 0;
    let expiring = 0;
    let highIsolation = 0;
    let personal = 0;
    let team = 0;
    let enterprise = 0;

    for (const row of tenants) {
      if (isTenantActive(row.status)) active += 1;
      if ((row.status ?? "").toUpperCase() === "TRIAL") trial += 1;
      const category = resolveTenantSpaceCategory(row);
      if (category === "PERSONAL") personal += 1;
      else if (category === "TEAM") team += 1;
      else if (category === "COMPANY" || category === "GROUP") enterprise += 1;
      if (
        (row.daysRemaining !== null && row.daysRemaining !== undefined && row.daysRemaining <= 15) ||
        (row.status ?? "").toUpperCase() === "EXPIRING"
      ) {
        expiring += 1;
      }
      const mode = normalizeIsolationMode(row.isolationMode);
      if (mode === "SEPARATE_SCHEMA" || mode === "SEPARATE_DB") {
        highIsolation += 1;
      }
    }
    return { total: tenants.length, active, trial, expiring, highIsolation, personal, team, enterprise };
  }, [tenants]);

  const unpaidBillsCount = useMemo(
    () =>
      bills.filter((b) => {
        const s = (b.status ?? "").toUpperCase();
        return s === "UNPAID" || s === "PENDING" || s === "OVERDUE" || s === "ISSUED";
      }).length,
    [bills]
  );

  const filteredBills = useMemo(() => {
    const kw = billSearch.trim().toLowerCase();
    return bills.filter((bill) => {
      const matchKw =
        !kw ||
        bill.billNo.toLowerCase().includes(kw) ||
        bill.tenantCode.toLowerCase().includes(kw) ||
        bill.billingCycle.toLowerCase().includes(kw);
      const matchStatus =
        billStatusFilter === "ALL" || (bill.status ?? "").toUpperCase() === billStatusFilter;
      return matchKw && matchStatus;
    });
  }, [bills, billSearch, billStatusFilter]);

  const billColumns = useMemo<ColumnDef<TenantBillRow, unknown>[]>(
    () => [
      {
        accessorKey: "billNo",
        header: "账单编号",
        size: 170,
        cell: ({ row }) => (
          <span className="font-mono text-xs font-medium text-fg" title={row.original.billNo}>
            {row.original.billNo}
          </span>
        )
      },
      {
        accessorKey: "tenantCode",
        header: "租户编码",
        size: 120,
        cell: ({ row }) => (
          <StatusBadge tone="neutral">{row.original.tenantCode}</StatusBadge>
        )
      },
      {
        accessorKey: "billingCycle",
        header: "计费周期",
        size: 112,
        cell: ({ row }) => (
          <span className="tabular-nums text-xs text-fg-secondary">{row.original.billingCycle}</span>
        )
      },
      {
        id: "usage",
        header: "计量资源消耗",
        cell: ({ row }) => (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs tabular-nums text-fg-secondary">
            <span>API {Number(row.original.apiCallsCount ?? 0).toLocaleString()} 次</span>
            <span className="text-fg-muted">·</span>
            <span>存储 {formatStorageFromMb(row.original.storageMb)}</span>
          </div>
        )
      },
      {
        accessorKey: "amount",
        header: "应结金额",
        size: 116,
        meta: { align: "right" },
        cell: ({ row }) => (
          <span className="tabular-nums font-semibold text-fg">
            {formatCurrency(row.original.amount, resolveCurrencySymbol(row.original.currency))}
          </span>
        )
      },
      {
        accessorKey: "status",
        header: "账单状态",
        size: 100,
        meta: { align: "center" },
        cell: ({ row }) => {
          const meta = getBillStatusMeta(row.original.status);
          return (
            <StatusBadge tone={meta.tone} dot>
              {meta.label}
            </StatusBadge>
          );
        }
      },
      {
        id: "settledTime",
        header: "支付 / 出账时间",
        size: 146,
        meta: { align: "right" },
        cell: ({ row }) => (
          <span className="tabular-nums text-xs text-fg-muted">
            {formatDateTime(row.original.paidAt || row.original.createdAt, false)}
          </span>
        )
      }
    ],
    []
  );

  const periodHint = metering?.periodStart
    ? `${formatDateOnly(metering.periodStart)} 至 ${formatDateOnly(metering.periodEnd)}`
    : "当前统计计量窗口";

  const quickActions = [
    ...(canCreateTenant
      ? [
          {
            title: "开通新租户空间",
            description: "创建企业租户并生成一次性管理员凭据",
            icon: Plus,
            onClick: () => onNavigateTab("ledger", { openCreate: true })
          }
        ]
      : []),
    {
      title: "管理租户台账与授权",
      description: "查看配额水位、应用开关及快照灾备",
      icon: Building2,
      onClick: () => onNavigateTab("ledger")
    },
    {
      title: "配置商业订阅套餐",
      description: "调整席位、存储、API/AI 配额与定价",
      icon: Package,
      onClick: () => onNavigateTab("packages")
    },
    {
      title: "巡检数据隔离拓扑",
      description: "查看三层隔离分布并管理隔离模式切换",
      icon: ShieldCheck,
      onClick: () => onNavigateTab("isolation")
    }
  ];

  return (
    <div className="flex flex-col gap-4">
      <KpiStrip
        columns={5}
        items={[
          {
            label: "活跃空间 / 总数",
            value: `${tenantMetrics.active} / ${tenantMetrics.total}`,
            hint: `个人 ${tenantMetrics.personal} · 团队 ${tenantMetrics.team} · 企业 ${tenantMetrics.enterprise} · 试用 ${tenantMetrics.trial}`,
            tone: tenantMetrics.expiring > 0 ? "warning" : "brand"
          },
          {
            label: "本期 API 调用总量",
            value: metering ? Number(metering.totalApiCalls ?? 0).toLocaleString() : "-",
            hint: periodHint
          },
          {
            label: "计量存储占用",
            value: metering ? formatStorageFromMb(metering.storageMb) : "-",
            hint: `计量活跃成员 ${metering?.activeUsers ?? 0} 人`
          },
          {
            label: "本期预估结算额",
            value: metering ? formatCurrency(metering.estimatedCost) : "-",
            hint: `累计账单 ${bills.length} 笔 · 待结 ${unpaidBillsCount} 笔`,
            tone: unpaidBillsCount > 0 ? "warning" : "success"
          },
          {
            label: "商业套餐 / 高隔离",
            value: `${packages.length} 档 / ${tenantMetrics.highIsolation} 家`,
            hint: `开放订阅 ${packages.filter((p) => p.status === "ENABLED").length} 档套餐`
          }
        ]}
      />

      {meteringQuery.isError && (
        <InlineAlert tone="warning" title="实时计量汇总暂时不可用">
          {extractApiErrorMessage(meteringQuery.error, "未能加载当前周期的租户资源计量数据")}
        </InlineAlert>
      )}

      {/* Quick Actions Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {quickActions.map((action) => {
          const Icon = action.icon;
          return (
            <button
              key={action.title}
              type="button"
              onClick={action.onClick}
              className="group flex items-start gap-3 rounded-xl border border-line bg-surface p-3.5 text-left transition-all hover:border-brand-border hover:bg-brand-soft/35 cursor-pointer"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand-text transition-colors group-hover:bg-brand group-hover:text-brand-fg">
                <Icon className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <div className="truncate text-[13px] font-semibold text-fg">{action.title}</div>
                <div className="mt-0.5 line-clamp-2 text-[11.5px] leading-relaxed text-fg-muted">
                  {action.description}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Tenant Bills Ledger */}
      <SurfaceCard className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ReceiptText className="h-4 w-4 text-brand" />
            <h2 className="text-sm font-semibold text-fg">租户计量与结算账单</h2>
            <StatusBadge tone="neutral">{bills.length} 笔</StatusBadge>
          </div>
          <div className="flex items-center gap-2 text-xs text-fg-muted">
            <Layers className="h-3.5 w-3.5" />
            <span>计费租户空间：{metering?.tenantName || "平台汇总"}</span>
          </div>
        </div>

        {billsQuery.isError && (
          <InlineAlert tone="danger" title="加载租户账单列表失败">
            {extractApiErrorMessage(billsQuery.error, "请检查 tenant:billing:query 权限或稍后重试")}
          </InlineAlert>
        )}

        <ProDataTable
          tableId="tenant-overview-bills"
          data={filteredBills}
          columns={billColumns}
          loading={billsQuery.isLoading}
          searchValue={billSearch}
          onSearchChange={setBillSearch}
          searchPlaceholder="搜索账单号、租户编码或账期..."
          enableColumnToggle={false}
          emptyText="当前暂无租户结算账单记录"
          toolbarLeft={
            <Select
              size="sm"
              value={billStatusFilter}
              onValueChange={setBillStatusFilter}
              className="w-32"
              options={[
                { value: "ALL", label: "全部状态" },
                { value: "PAID", label: "已结清" },
                { value: "UNPAID", label: "待结算" },
                { value: "OVERDUE", label: "已逾期" }
              ]}
            />
          }
          toolbarRight={
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                void meteringQuery.refetch();
                void billsQuery.refetch();
              }}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              刷新账单
            </Button>
          }
        />
      </SurfaceCard>
    </div>
  );
}
