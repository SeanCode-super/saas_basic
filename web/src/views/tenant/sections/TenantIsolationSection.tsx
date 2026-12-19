import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { Database, Lock, RefreshCw, Server, ShieldCheck } from "lucide-react";
import {
  fetchTenantPage,
  updateTenantIsolationMode,
  type TenantRow
} from "@saas-basics/core-sdk/api/tenant";
import { extractApiErrorMessage, queryKeys } from "@saas-basics/core-sdk";
import {
  Button,
  ConfirmDialog,
  InlineAlert,
  KpiStrip,
  ProDataTable,
  Select,
  StatusBadge,
  SurfaceCard
} from "@saas-basics/ui";
import { useAuthStore } from "@/stores/auth";
import {
  getIsolationModeMeta,
  getTenantStatusMeta,
  ISOLATION_TIERS,
  normalizeIsolationMode,
  type IsolationModeCode
} from "../tenantHelpers";

const TIER_ICONS = {
  SHARED_SCHEMA: Server,
  SEPARATE_SCHEMA: Database,
  SEPARATE_DB: Lock
} as const;

export function TenantIsolationSection() {
  const qc = useQueryClient();
  const canWrite = useAuthStore(
    (s) => s.hasPermission("tenant:write") || s.hasPermission("tenant:edit")
  );

  const [search, setSearch] = useState("");
  const [modeFilter, setModeFilter] = useState("ALL");
  const [pendingSwitch, setPendingSwitch] = useState<{
    tenant: TenantRow;
    targetMode: IsolationModeCode;
  } | null>(null);

  const tenantsQuery = useQuery({
    queryKey: queryKeys.tenants.list(),
    queryFn: fetchTenantPage
  });

  const tenants = useMemo(() => tenantsQuery.data ?? [], [tenantsQuery.data]);

  const counts = useMemo(() => {
    let shared = 0;
    let separateSchema = 0;
    let separateDb = 0;
    for (const row of tenants) {
      const normalized = normalizeIsolationMode(row.isolationMode);
      if (normalized === "SEPARATE_SCHEMA") separateSchema += 1;
      else if (normalized === "SEPARATE_DB") separateDb += 1;
      else shared += 1;
    }
    return { total: tenants.length, shared, separateSchema, separateDb };
  }, [tenants]);

  const filteredTenants = useMemo(() => {
    const kw = search.trim().toLowerCase();
    return tenants.filter((row) => {
      const matchKw =
        !kw ||
        row.tenantCode.toLowerCase().includes(kw) ||
        row.tenantName.toLowerCase().includes(kw) ||
        (row.packageName ?? "").toLowerCase().includes(kw);
      const normalized = normalizeIsolationMode(row.isolationMode);
      const matchMode = modeFilter === "ALL" || normalized === modeFilter;
      return matchKw && matchMode;
    });
  }, [tenants, search, modeFilter]);

  const switchIsolationMut = useMutation({
    mutationFn: ({ id, isolationMode }: { id: number; isolationMode: IsolationModeCode }) =>
      updateTenantIsolationMode(id, isolationMode),
    onSuccess: (updated) => {
      const meta = getIsolationModeMeta(updated.isolationMode);
      toast.success(`租户「${updated.tenantName}」隔离模式已切换为「${meta.label}」`);
      setPendingSwitch(null);
      void qc.invalidateQueries({ queryKey: queryKeys.tenants.all });
    },
    onError: (err) => {
      setPendingSwitch(null);
      toast.error(extractApiErrorMessage(err, "切换租户隔离模式失败"));
    }
  });

  const modeOptions = useMemo(
    () =>
      ISOLATION_TIERS.map((tier) => ({
        value: tier.code,
        label: `${tier.label} (${tier.code})`
      })),
    []
  );

  const columns = useMemo<ColumnDef<TenantRow, unknown>[]>(
    () => [
      {
        accessorKey: "tenantName",
        header: "租户空间",
        cell: ({ row }) => (
          <div className="min-w-0 max-w-[220px]">
            <div className="truncate font-semibold text-fg" title={row.original.tenantName}>
              {row.original.tenantName}
            </div>
            <div className="font-mono text-[11px] text-fg-muted">{row.original.tenantCode}</div>
          </div>
        )
      },
      {
        accessorKey: "packageName",
        header: "订阅套餐",
        size: 120,
        cell: ({ row }) => (
          <StatusBadge tone="neutral">{row.original.packageName || "未分配"}</StatusBadge>
        )
      },
      {
        accessorKey: "status",
        header: "状态",
        size: 98,
        cell: ({ row }) => {
          const meta = getTenantStatusMeta(row.original.status);
          return (
            <StatusBadge tone={meta.tone} dot>
              {meta.label}
            </StatusBadge>
          );
        }
      },
      {
        accessorKey: "isolationMode",
        header: "当前拓扑层级",
        size: 144,
        cell: ({ row }) => {
          const meta = getIsolationModeMeta(row.original.isolationMode);
          return (
            <div className="flex items-center gap-1.5">
              <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
              <span className="hidden text-[11px] text-fg-muted xl:inline">{meta.shortLabel}</span>
            </div>
          );
        }
      },
      {
        id: "switchMode",
        header: "实时切换隔离模式",
        size: 214,
        meta: { align: "right" },
        cell: ({ row }) => {
          const isRoot = row.original.id === 1;
          const currentNormalized = normalizeIsolationMode(row.original.isolationMode);
          const selectVal: IsolationModeCode =
            currentNormalized === "PLATFORM" ? "SHARED_SCHEMA" : currentNormalized;
          const busy =
            switchIsolationMut.isPending && switchIsolationMut.variables?.id === row.original.id;

          if (isRoot) {
            return <span className="text-xs text-fg-muted">平台根租户受保护</span>;
          }

          if (!canWrite) {
            return <span className="text-xs text-fg-muted">只读</span>;
          }

          return (
            <div className="inline-block w-[200px] text-left">
              <Select
                size="sm"
                value={selectVal}
                disabled={busy}
                options={modeOptions}
                onValueChange={(nextVal) => {
                  const targetMode = nextVal as IsolationModeCode;
                  if (targetMode === selectVal) return;
                  setPendingSwitch({ tenant: row.original, targetMode });
                }}
              />
            </div>
          );
        }
      }
    ],
    [canWrite, modeOptions, switchIsolationMut.isPending, switchIsolationMut.variables?.id]
  );

  const tierCountMap: Record<IsolationModeCode, number> = {
    SHARED_SCHEMA: counts.shared,
    SEPARATE_SCHEMA: counts.separateSchema,
    SEPARATE_DB: counts.separateDb
  };

  return (
    <div className="flex flex-col gap-4">
      <KpiStrip
        columns={4}
        items={[
          {
            label: "纳入拓扑租户",
            value: `${counts.total} 家`,
            hint: "覆盖全部多租户运行实例"
          },
          {
            label: "共享 Schema (SHARED_SCHEMA)",
            value: `${counts.shared} 家`,
            hint: "行级 tenant_id AST 强制拦截",
            tone: "brand"
          },
          {
            label: "独立 Schema (SEPARATE_SCHEMA)",
            value: `${counts.separateSchema} 家`,
            hint: "独立表空间逻辑隔离",
            tone: "warning"
          },
          {
            label: "独立数据库 (SEPARATE_DB)",
            value: `${counts.separateDb} 家`,
            hint: "物理独立 RDS 实例与连接池",
            tone: "danger"
          }
        ]}
      />

      {/* 3-Tier Isolation Architecture Topology Cards */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        {ISOLATION_TIERS.map((tier) => {
          const code = tier.code as IsolationModeCode;
          const Icon = TIER_ICONS[code];
          const count = tierCountMap[code];
          return (
            <SurfaceCard key={tier.code} className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-surface-subtle text-brand">
                    <Icon className="h-4 w-4" />
                  </span>
                  <div>
                    <div className="text-[13.5px] font-semibold text-fg">{tier.label}</div>
                    <div className="font-mono text-[11px] text-fg-muted">{tier.code}</div>
                  </div>
                </div>
                <StatusBadge tone={tier.tone}>{count} 家租户</StatusBadge>
              </div>
              <p className="text-xs leading-relaxed text-fg-secondary">{tier.boundary}</p>
              <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-line-subtle pt-2 text-[11.5px] text-fg-muted">
                <span>{tier.compliance}</span>
                <span>{tier.overhead}</span>
              </div>
            </SurfaceCard>
          );
        })}
      </div>

      {/* Live Isolation Matrix */}
      <SurfaceCard className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-brand" />
            <h2 className="text-sm font-semibold text-fg">租户数据隔离拓扑矩阵</h2>
          </div>
          <span className="text-xs text-fg-muted">
            每次隔离层级切换均实时写入合规审计日志（UPDATE_ISOLATION_MODE）
          </span>
        </div>

        {tenantsQuery.isError && (
          <InlineAlert tone="danger" title="加载租户隔离拓扑失败">
            {extractApiErrorMessage(tenantsQuery.error, "无法读取租户列表")}
          </InlineAlert>
        )}

        <ProDataTable
          tableId="tenant-isolation-matrix"
          data={filteredTenants}
          columns={columns}
          loading={tenantsQuery.isLoading}
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="搜索租户编码、企业名称或套餐..."
          enableColumnToggle={false}
          emptyText="暂无租户隔离拓扑记录"
          toolbarLeft={
            <Select
              size="sm"
              value={modeFilter}
              onValueChange={setModeFilter}
              className="w-40"
              options={[
                { value: "ALL", label: "全部隔离层级" },
                { value: "SHARED_SCHEMA", label: "共享 Schema" },
                { value: "SEPARATE_SCHEMA", label: "独立 Schema" },
                { value: "SEPARATE_DB", label: "独立数据库" }
              ]}
            />
          }
          toolbarRight={
            <Button
              variant="outline"
              size="sm"
              onClick={() => void tenantsQuery.refetch()}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              刷新拓扑
            </Button>
          }
        />
      </SurfaceCard>

      {/* Security & Compliance Notes */}
      <SurfaceCard className="flex flex-col gap-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-fg">
          <Lock className="h-4 w-4 text-brand" />
          多租户数据安全与隔离演进基线说明
        </div>
        <InlineAlert tone="info" title="物理独立数据源前置校验护栏">
          切换至 SEPARATE_SCHEMA 或 SEPARATE_DB 前，后端 TenantDataSourceRegistry 将强制校验目标租户是否已注册独立物理数据源连接池；若尚未完成物理库迁移注册，系统将安全拦截变更并保持原有隔离模式不变，避免业务断流。
        </InlineAlert>
        <div className="grid grid-cols-1 gap-3 text-xs text-fg-secondary md:grid-cols-3">
          <div className="rounded-lg border border-line-subtle bg-surface-subtle/60 p-3">
            <div className="font-semibold text-fg">1. SQL AST 租户行级护栏</div>
            <p className="mt-1 leading-relaxed">
              所有业务查询自动注入 tenant_id 过滤条件，杜绝跨租户越权读取与水平越权写入。
            </p>
          </div>
          <div className="rounded-lg border border-line-subtle bg-surface-subtle/60 p-3">
            <div className="font-semibold text-fg">2. 缓存与存储命名空间隔离</div>
            <p className="mt-1 leading-relaxed">
              Redis 业务缓存统一采用 saas:t:&#123;tenantId&#125; 前缀隔离，对象存储与备份快照按租户目录分桶落盘。
            </p>
          </div>
          <div className="rounded-lg border border-line-subtle bg-surface-subtle/60 p-3">
            <div className="font-semibold text-fg">3. 二级子域浏览器强隔离</div>
            <p className="mt-1 leading-relaxed">
              企业租户通过专属二级子域访问控制台，浏览器 Origin 级隔离 Token、Cookie 与本地缓存上下文。
            </p>
          </div>
        </div>
      </SurfaceCard>

      <ConfirmDialog
        open={Boolean(pendingSwitch)}
        onOpenChange={(open) => {
          if (!open) setPendingSwitch(null);
        }}
        title="确认切换租户数据隔离模式"
        description={
          pendingSwitch
            ? `确定将租户「${pendingSwitch.tenant.tenantName}」的隔离模式从「${getIsolationModeMeta(pendingSwitch.tenant.isolationMode).label}」切换为「${getIsolationModeMeta(pendingSwitch.targetMode).label} (${pendingSwitch.targetMode})」吗？升级至独立 Schema 或独立数据库要求该租户已在后端完成独立数据源注册。`
            : ""
        }
        confirmLabel="确认切换模式"
        danger={pendingSwitch?.targetMode === "SEPARATE_DB"}
        loading={switchIsolationMut.isPending}
        onConfirm={() => {
          if (!pendingSwitch) return;
          switchIsolationMut.mutate({
            id: pendingSwitch.tenant.id,
            isolationMode: pendingSwitch.targetMode
          });
        }}
      />
    </div>
  );
}
