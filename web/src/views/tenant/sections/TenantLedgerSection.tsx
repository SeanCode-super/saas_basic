import { useCallback, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import {
  Archive,
  ArrowUpCircle,
  Blocks,
  Edit,
  Gauge,
  Link2,
  MoreHorizontal,
  Plus,
  Power,
  RefreshCw,
  UserPlus
} from "lucide-react";
import {
  createTenant,
  fetchTenantAppCatalog,
  fetchTenantPackages,
  fetchTenantPage,
  fetchTenantQuotas,
  updateTenant,
  updateTenantPlan,
  updateTenantStatus,
  type TenantCreateReceipt,
  type TenantRow
} from "@saas-basics/core-sdk/api/tenant";
import { buildTenantSubdomainUrl, extractApiErrorMessage, queryKeys } from "@saas-basics/core-sdk";
import {
  Button,
  ConfirmDialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  InlineAlert,
  Input,
  ModalDialog,
  ProDataTable,
  Select,
  StatusBadge,
  SurfaceCard,
  Switch,
  Textarea,
  gateOpen
} from "@saas-basics/ui";
import { useAuthStore } from "@/stores/auth";
import { TenantCredentialsModal } from "../components/TenantCredentialsModal";
import { ProvisionWorkspaceModal } from "../components/ProvisionWorkspaceModal";
import { TenantQuotaDrawer } from "../components/TenantQuotaDrawer";
import { TenantAppAuthDrawer } from "../components/TenantAppAuthDrawer";
import { TenantSnapshotModal } from "../components/TenantSnapshotModal";
import {
  copyTextToClipboard,
  formatDateOnly,
  formatStorageFromMb,
  getDefaultExpireDate,
  getIsolationModeMeta,
  getTenantSpaceCategoryMeta,
  getTenantStatusMeta,
  isTenantActive,
  ISOLATION_TIERS,
  normalizeIsolationMode,
  resolveTenantSpaceCategory,
  TENANT_QUERY_KEYS,
  type TenantSpaceCategory
} from "../tenantHelpers";

export interface TenantLedgerSectionProps {
  isOnboarding?: boolean;
  isAppsRoute?: boolean;
  initialOpenCreate?: boolean;
  initialAppsTenantId?: number;
  onClearCreateIntent?: () => void;
}

interface TenantFormState {
  tenantCode: string;
  tenantName: string;
  packageId: string;
  status: string;
  isolationMode: string;
  expireAt: string;
  contactName: string;
  contactMobile: string;
  contactEmail: string;
  remark: string;
  enableRealEstate: boolean;
}

function buildEmptyTenantForm(defaultPackageId?: number): TenantFormState {
  return {
    tenantCode: "",
    tenantName: "",
    packageId: String(defaultPackageId ?? 1),
    status: "ACTIVE",
    isolationMode: "SHARED_SCHEMA",
    expireAt: getDefaultExpireDate(365),
    contactName: "",
    contactMobile: "",
    contactEmail: "",
    remark: "",
    enableRealEstate: true
  };
}

export function TenantLedgerSection({
  isOnboarding = false,
  isAppsRoute = false,
  initialOpenCreate = false,
  initialAppsTenantId,
  onClearCreateIntent
}: TenantLedgerSectionProps) {
  const qc = useQueryClient();
  const canCreate = useAuthStore(
    (s) => s.hasPermission("tenant:write") || s.hasPermission("tenant:create")
  );
  const canEdit = useAuthStore(
    (s) => s.hasPermission("tenant:write") || s.hasPermission("tenant:edit")
  );
  const canToggle = useAuthStore(
    (s) => s.hasPermission("tenant:write") || s.hasPermission("tenant:toggle")
  );
  const canSnapshot = useAuthStore(
    (s) =>
      s.hasPermission("tenant:snapshot:export") ||
      s.hasPermission("tenant:snapshot:restore") ||
      s.hasPermission("tenant:write")
  );

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [spaceFilter, setSpaceFilter] = useState<"ALL" | TenantSpaceCategory>("ALL");

  // Create & Credentials Receipt
  const [createOpen, setCreateOpen] = useState(() => initialOpenCreate && canCreate);
  const [provisionOpen, setProvisionOpen] = useState(false);
  const [createForm, setCreateForm] = useState<TenantFormState>(() => buildEmptyTenantForm());
  const [createdReceipt, setCreatedReceipt] = useState<TenantCreateReceipt | null>(null);

  // Edit Tenant
  const [editingTenant, setEditingTenant] = useState<TenantRow | null>(null);
  const [editForm, setEditForm] = useState<TenantFormState>(() => buildEmptyTenantForm());

  // Enable / Disable confirmation
  const [statusTarget, setStatusTarget] = useState<{ tenant: TenantRow; nextStatus: string } | null>(null);

  // Upgrade Plan Modal
  const [planTenant, setPlanTenant] = useState<TenantRow | null>(null);
  const fixedSeats = !!planTenant?.workspaceKind;
  const [planForm, setPlanForm] = useState({ packageId: "1", expireAt: "", remark: "" });

  // Drawers & Snapshot Modal
  const [quotaTenant, setQuotaTenant] = useState<TenantRow | null>(null);
  const [appAuthTenant, setAppAuthTenant] = useState<TenantRow | null>(null);
  const [dismissedInitialAppDrawer, setDismissedInitialAppDrawer] = useState(false);
  const [snapshotTenant, setSnapshotTenant] = useState<TenantRow | null>(null);

  const tenantsQuery = useQuery({
    queryKey: queryKeys.tenants.list(),
    queryFn: fetchTenantPage
  });

  const packagesQuery = useQuery({
    queryKey: queryKeys.tenants.packages(),
    queryFn: fetchTenantPackages
  });

  const tenants = useMemo(() => tenantsQuery.data ?? [], [tenantsQuery.data]);
  const packages = useMemo(() => packagesQuery.data ?? [], [packagesQuery.data]);

  useEffect(() => {
    if (isAppsRoute || initialAppsTenantId) {
      setDismissedInitialAppDrawer(false);
    }
  }, [isAppsRoute, initialAppsTenantId]);

  const effectiveAppAuthTenant = useMemo(() => {
    if (appAuthTenant) return appAuthTenant;
    if (!dismissedInitialAppDrawer) {
      if (initialAppsTenantId) {
        return tenants.find((t) => t.id === initialAppsTenantId) ?? tenants[0] ?? null;
      }
      if (isAppsRoute) {
        return tenants[0] ?? null;
      }
    }
    return null;
  }, [appAuthTenant, dismissedInitialAppDrawer, initialAppsTenantId, isAppsRoute, tenants]);

  const packageSelectOptions = useMemo(
    () =>
      packages.map((p) => ({
        value: String(p.id),
        label: `${p.packageName} (${p.packageCode}) · ${p.maxUserCount}席 · ${formatStorageFromMb(p.maxStorageMb)}`
      })),
    [packages]
  );

  const spaceCounts = useMemo(() => {
    const counts: Record<"ALL" | TenantSpaceCategory, number> = {
      ALL: tenants.length,
      PERSONAL: 0,
      TEAM: 0,
      COMPANY: 0,
      GROUP: 0,
      PLATFORM: 0
    };
    for (const item of tenants) {
      counts[resolveTenantSpaceCategory(item)] += 1;
    }
    return counts;
  }, [tenants]);

  const filteredTenants = useMemo(() => {
    const kw = search.trim().toLowerCase();
    return tenants.filter((item) => {
      const matchKw =
        !kw ||
        item.tenantCode.toLowerCase().includes(kw) ||
        item.tenantName.toLowerCase().includes(kw) ||
        (item.packageName ?? "").toLowerCase().includes(kw) ||
        (item.contactName ?? "").toLowerCase().includes(kw);
      const normalizedStatus = (item.status ?? "").toUpperCase();
      const matchStatus =
        statusFilter === "ALL" ||
        normalizedStatus === statusFilter ||
        (statusFilter === "ACTIVE" && normalizedStatus === "ENABLED");
      const matchSpace =
        spaceFilter === "ALL" || resolveTenantSpaceCategory(item) === spaceFilter;
      return matchKw && matchStatus && matchSpace;
    });
  }, [tenants, search, statusFilter, spaceFilter]);

  const createMut = useMutation({
    mutationFn: () =>
      createTenant({
        tenantCode: createForm.tenantCode.trim(),
        tenantName: createForm.tenantName.trim(),
        packageId: Number(createForm.packageId) || packages[0]?.id || 1,
        status: createForm.status,
        isolationMode: createForm.isolationMode,
        expireAt: createForm.expireAt ? `${createForm.expireAt} 23:59:59` : undefined,
        contactName: createForm.contactName.trim() || undefined,
        contactMobile: createForm.contactMobile.trim() || undefined,
        contactEmail: createForm.contactEmail.trim() || undefined,
        remark: createForm.remark.trim() || undefined,
        enableRealEstate: createForm.enableRealEstate
      }),
    onSuccess: (receipt) => {
      setCreateOpen(false);
      onClearCreateIntent?.();
      setCreatedReceipt(receipt);
      setCreateForm(buildEmptyTenantForm(packages[0]?.id));
      toast.success(`租户「${receipt.tenantName}」开通成功，请保存初始管理员凭据`);
      void qc.invalidateQueries({ queryKey: queryKeys.tenants.all });
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "创建租户空间失败"))
  });

  const updateMut = useMutation({
    mutationFn: () =>
      updateTenant(editingTenant!.id, {
        tenantCode: editForm.tenantCode.trim(),
        tenantName: editForm.tenantName.trim(),
        packageId: editingTenant!.packageId ?? 0,
        status: editForm.status,
        isolationMode: editForm.isolationMode,
        expireAt: undefined,
        contactName: editForm.contactName.trim() || undefined,
        contactMobile: editForm.contactMobile.trim() || undefined,
        contactEmail: editForm.contactEmail.trim() || undefined,
        remark: editForm.remark.trim() || undefined
      }),
    onSuccess: (updated) => {
      toast.success(`租户「${updated.tenantName}」基础档案已更新`);
      setEditingTenant(null);
      void qc.invalidateQueries({ queryKey: queryKeys.tenants.all });
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "更新租户信息失败"))
  });

  const toggleStatusMut = useMutation({
    mutationFn: ({ id, status }: { id: number; status: string }) => updateTenantStatus(id, status),
    onSuccess: (updated) => {
      const enabled = isTenantActive(updated.status) || updated.status === "EXPIRED";
      toast.success(`租户「${updated.tenantName}」已${enabled ? "恢复启用" : "停用挂起"}`);
      setStatusTarget(null);
      void qc.invalidateQueries({ queryKey: queryKeys.tenants.all });
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "切换租户状态失败"))
  });

  const upgradePlanMut = useMutation({
    mutationFn: () =>
      updateTenantPlan(planTenant!.id, {
        packageId: Number(planForm.packageId),
        expireAt: planForm.expireAt && planForm.expireAt !== planTenant!.expireAt?.slice(0,10) ? `${planForm.expireAt} 23:59:59` : undefined,
        remark: planForm.remark.trim() || undefined
      }),
    onSuccess: (updated) => {
      toast.success(fixedSeats ? "已更新服务期限，原席位和赠额不变" : `租户「${updated.tenantName}」已升级至「${updated.packageName}」`);
      const targetId = planTenant?.id;
      setPlanTenant(null);
      void qc.invalidateQueries({ queryKey: queryKeys.tenants.all });
      if (targetId) {
        void qc.invalidateQueries({ queryKey: TENANT_QUERY_KEYS.quotas(targetId) });
      }
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "升级订阅套餐失败"))
  });

  const openCreateModal = () => {
    setCreateForm(buildEmptyTenantForm(packages[0]?.id));
    setCreateOpen(true);
  };

  const openEditModal = useCallback(
    (row: TenantRow) => {
      setEditingTenant(row);
      setEditForm({
        tenantCode: row.tenantCode,
        tenantName: row.tenantName,
        packageId: String(row.packageId ?? packages[0]?.id ?? 1),
        status: row.status || "ACTIVE",
        isolationMode: row.isolationMode || "SHARED_SCHEMA",
        expireAt: row.expireAt ? row.expireAt.slice(0, 10) : "",
        contactName: row.contactName || "",
        contactMobile: row.contactMobile || "",
        contactEmail: row.contactEmail || "",
        remark: row.remark || "",
        enableRealEstate: false
      });
    },
    [packages]
  );

  const openPlanModal = useCallback(
    (row: TenantRow) => {
      setPlanTenant(row);
      setPlanForm({
        packageId: String(row.packageId ?? packages[0]?.id ?? 1),
        expireAt: row.expireAt ? row.expireAt.slice(0, 10) : getDefaultExpireDate(365),
        remark: row.remark || ""
      });
    },
    [packages]
  );

  const requestStatusToggle = useCallback(
    (row: TenantRow, nextEnabled: boolean) => {
      if (row.id === 1 && !nextEnabled) {
        toast.warning("平台根租户受保护，不可停用");
        return;
      }
      const nextStatus = nextEnabled ? "ACTIVE" : "DISABLED";
      if (!nextEnabled) {
        setStatusTarget({ tenant: row, nextStatus });
      } else {
        toggleStatusMut.mutate({ id: row.id, status: nextStatus });
      }
    },
    [toggleStatusMut]
  );

  const handleCopySubdomain = useCallback(async (row: TenantRow) => {
    const url = buildTenantSubdomainUrl(row.tenantCode);
    const ok = await copyTextToClipboard(url);
    if (ok) {
      toast.success(`已复制「${row.tenantName}」专属子域名：${url}`);
    } else {
      toast.info(`专属子域名：${url}`);
    }
  }, []);

  const columns = useMemo<ColumnDef<TenantRow, unknown>[]>(
    () => [
      {
        accessorKey: "tenantName",
        header: "租户空间",
        cell: ({ row }) => {
          const category = resolveTenantSpaceCategory(row.original);
          const spaceMeta = getTenantSpaceCategoryMeta(category);
          return (
            <div className="min-w-0 max-w-[240px]">
              <div className="flex items-center gap-1.5">
                <span className="truncate font-semibold text-fg" title={row.original.tenantName}>
                  {row.original.tenantName}
                </span>
                <StatusBadge tone={spaceMeta.tone}>{spaceMeta.label}</StatusBadge>
              </div>
              <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-fg-muted">
                <span className="font-mono truncate">{row.original.tenantCode}</span>
                {row.original.contactName && (
                  <>
                    <span>·</span>
                    <span className="truncate">{row.original.contactName}</span>
                  </>
                )}
              </div>
            </div>
          );
        }
      },
      {
        accessorKey: "packageName",
        header: "订阅套餐",
        size: 118,
        cell: ({ row }) => (
          <StatusBadge tone="primary">{row.original.packageName || "未分配"}</StatusBadge>
        )
      },
      {
        accessorKey: "isolationMode",
        header: "隔离模式",
        size: 108,
        cell: ({ row }) => {
          const meta = getIsolationModeMeta(row.original.isolationMode);
          return <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>;
        }
      },
      {
        accessorKey: "expireAt",
        header: "履约到期",
        size: 130,
        cell: ({ row }) => {
          const days = row.original.daysRemaining;
          return (
            <div className="flex flex-col text-xs tabular-nums">
              <span className="text-fg">{formatDateOnly(row.original.expireAt)}</span>
              {days !== null && days !== undefined ? (
                <span
                  className={
                    days < 0
                      ? "text-[11px] font-medium text-danger"
                      : days <= 15
                        ? "text-[11px] font-medium text-warning"
                        : "text-[11px] text-fg-muted"
                  }
                >
                  {days < 0 ? `已逾期 ${Math.abs(days)} 天` : `剩余 ${days} 天`}
                </span>
              ) : (
                <span className="text-[11px] text-fg-muted">长期有效</span>
              )}
            </div>
          );
        }
      },
      {
        accessorKey: "status",
        header: "状态 / 启停",
        size: 134,
        cell: ({ row }) => {
          const meta = getTenantStatusMeta(row.original.status);
          const active = isTenantActive(row.original.status) || row.original.status === "EXPIRED";
          const busy = toggleStatusMut.isPending && toggleStatusMut.variables?.id === row.original.id;
          return (
            <div className="flex items-center gap-2">
              <Switch
                checked={active}
                disabled={!canToggle || busy || (row.original.id === 1 && active)}
                onCheckedChange={(checked) => requestStatusToggle(row.original, checked)}
                aria-label={`切换租户 ${row.original.tenantName} 启停状态`}
              />
              <StatusBadge tone={meta.tone} dot>
                {meta.label}
              </StatusBadge>
            </div>
          );
        }
      },
      {
        id: "actions",
        header: "操作",
        size: 174,
        meta: { align: "right" },
        cell: ({ row }) => {
          const active = isTenantActive(row.original.status) || row.original.status === "EXPIRED";
          return (
            <div className="inline-flex items-center justify-end gap-1">
              <Button
                variant="ghost"
                size="xs"
                onMouseEnter={() => {
                  const id = row.original.id;
                  void qc.prefetchQuery({
                    queryKey: TENANT_QUERY_KEYS.quotas(id),
                    queryFn: () => fetchTenantQuotas(id)
                  });
                }}
                onPointerDown={() => {
                  const id = row.original.id;
                  void qc.prefetchQuery({
                    queryKey: TENANT_QUERY_KEYS.quotas(id),
                    queryFn: () => fetchTenantQuotas(id)
                  });
                }}
                onClick={() => {
                  const id = row.original.id;
                  void gateOpen(
                    () =>
                      qc.prefetchQuery({
                        queryKey: TENANT_QUERY_KEYS.quotas(id),
                        queryFn: () => fetchTenantQuotas(id)
                      }),
                    () => setQuotaTenant(row.original),
                    150
                  );
                }}
              >
                <Gauge className="h-3.5 w-3.5" />
                配额
              </Button>
              <Button
                variant="ghost"
                size="xs"
                onMouseEnter={() => {
                  const id = row.original.id;
                  void qc.prefetchQuery({
                    queryKey: queryKeys.tenants.extensions(id),
                    queryFn: () => fetchTenantAppCatalog(id)
                  });
                }}
                onPointerDown={() => {
                  const id = row.original.id;
                  void qc.prefetchQuery({
                    queryKey: queryKeys.tenants.extensions(id),
                    queryFn: () => fetchTenantAppCatalog(id)
                  });
                }}
                onClick={() => {
                  const id = row.original.id;
                  void gateOpen(
                    () =>
                      qc.prefetchQuery({
                        queryKey: queryKeys.tenants.extensions(id),
                        queryFn: () => fetchTenantAppCatalog(id)
                      }),
                    () => setAppAuthTenant(row.original),
                    150
                  );
                }}
              >
                <Blocks className="h-3.5 w-3.5" />
                应用
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="iconSm" aria-label="更多租户操作">
                    <MoreHorizontal className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuLabel>{row.original.tenantCode}</DropdownMenuLabel>
                  {canEdit && (
                    <>
                      <DropdownMenuItem onSelect={() => openEditModal(row.original)}>
                        <Edit className="h-3.5 w-3.5" />
                        编辑租户档案
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => openPlanModal(row.original)}>
                        <ArrowUpCircle className="h-3.5 w-3.5" />
                        {row.original.workspaceKind ? "调整服务期限" : "升级 / 续期套餐"}
                      </DropdownMenuItem>
                    </>
                  )}
                  {canSnapshot && (
                    <DropdownMenuItem onSelect={() => setSnapshotTenant(row.original)}>
                      <Archive className="h-3.5 w-3.5" />
                      ZIP 快照备份与恢复
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem onSelect={() => void handleCopySubdomain(row.original)}>
                    <Link2 className="h-3.5 w-3.5" />
                    复制专属子域名
                  </DropdownMenuItem>
                  {canToggle && (
                    <>
                      <DropdownMenuSeparator />
                      {active && row.original.id !== 1 && <DropdownMenuItem
                        onSelect={() => setStatusTarget({ tenant: row.original, nextStatus: "SUSPENDED" })}>
                        冻结租户空间
                      </DropdownMenuItem>}
                      <DropdownMenuItem
                        danger={active}
                        disabled={row.original.id === 1 && active}
                        onSelect={() => requestStatusToggle(row.original, !active)}
                      >
                        <Power className="h-3.5 w-3.5" />
                        {active ? "停用租户空间" : "启用租户空间"}
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          );
        }
      }
    ],
    [
      canEdit,
      canSnapshot,
      canToggle,
      handleCopySubdomain,
      openEditModal,
      openPlanModal,
      qc,
      requestStatusToggle,
      toggleStatusMut.isPending,
      toggleStatusMut.variables?.id
    ]
  );

  const isolationSelectOptions = useMemo(
    () =>
      ISOLATION_TIERS.map((tier) => ({
        value: tier.code,
        label: `${tier.label} (${tier.shortLabel})`
      })),
    []
  );

  return (
    <div className="flex flex-col gap-4">
      {isAppsRoute && (
        <InlineAlert tone="info" title="租户应用授权工作台">
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <span>
              点击下方任意租户行的「应用」按钮即可管理其应用商店模块授权与套餐基线，或立即打开默认租户的应用授权抽屉。
            </span>
            {tenants.length > 0 && (
              <Button
                variant="primary"
                size="xs"
                onClick={() => {
                  const target =
                    (initialAppsTenantId ? tenants.find((t) => t.id === initialAppsTenantId) : undefined) ??
                    tenants[0];
                  if (target) {
                    setDismissedInitialAppDrawer(false);
                    setAppAuthTenant(target);
                  }
                }}
              >
                <Blocks className="h-3.5 w-3.5" />
                打开应用授权
              </Button>
            )}
          </div>
        </InlineAlert>
      )}

      {isOnboarding && (
        <InlineAlert tone="info" title="租户开通交付工作台">
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <span>
              标准交付流程：填写全局唯一租户编码与商业套餐 → 自动初始化配额水位与应用授权基线 → 签发一次性管理员初始凭据。
            </span>
            {canCreate && (
              <Button variant="primary" size="xs" onClick={openCreateModal}>
                <Plus className="h-3.5 w-3.5" />
                立即开通新租户
              </Button>
            )}
          </div>
        </InlineAlert>
      )}

      {tenantsQuery.isError && (
        <InlineAlert tone="danger" title="加载租户台账失败">
          {extractApiErrorMessage(tenantsQuery.error, "无法获取平台租户列表")}
        </InlineAlert>
      )}

      {(spaceFilter === "PERSONAL" || spaceFilter === "TEAM") && (
        <InlineAlert tone="info" title={spaceFilter === "PERSONAL" ? "独立顾问个人空间（1 席位强隔离）" : "销售团队空间（5 席位强隔离）"}>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <span>
              个人版与团队版空间均作为独立租户隔离运行，不会混入平台方内部组织架构；支持后台直接开通账号或发放邀请码。
            </span>
            {canCreate && (
              <Button variant="primary" size="xs" onClick={() => setProvisionOpen(true)}>
                <UserPlus className="h-3.5 w-3.5" />
                开通{spaceFilter === "TEAM" ? "团队空间" : "个人空间"}
              </Button>
            )}
          </div>
        </InlineAlert>
      )}

      <SurfaceCard>
        <div className="flex flex-wrap items-center gap-1.5 border-b border-line-subtle px-4 py-3">
          {(
            [
              { key: "ALL", label: "全部空间" },
              { key: "PERSONAL", label: "个人版" },
              { key: "TEAM", label: "团队版" },
              { key: "COMPANY", label: "公司版" },
              { key: "GROUP", label: "集团版" },
              { key: "PLATFORM", label: "平台空间" }
            ] as const
          ).map((item) => {
            const active = spaceFilter === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setSpaceFilter(item.key)}
                className={
                  active
                    ? "inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-brand-soft px-3 py-1 text-xs font-medium text-brand-text ring-1 ring-brand-border"
                    : "inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-surface-subtle px-3 py-1 text-xs font-medium text-fg-secondary transition-colors hover:bg-surface-hover hover:text-fg"
                }
              >
                <span>{item.label}</span>
                <span className="tabular-nums opacity-75">{spaceCounts[item.key]}</span>
              </button>
            );
          })}
        </div>
        <ProDataTable
          tableId="tenant-ledger-table"
          data={filteredTenants}
          columns={columns}
          loading={tenantsQuery.isLoading}
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="搜索租户编码、企业名称、套餐或联系人..."
          enableColumnToggle={false}
          emptyText="暂无符合条件的租户记录"
          toolbarLeft={
            <Select
              size="sm"
              value={statusFilter}
              onValueChange={setStatusFilter}
              className="w-36"
              options={[
                { value: "ALL", label: "全部生命周期" },
                { value: "ACTIVE", label: "正常履约" },
                { value: "TRIAL", label: "试用中" },
                { value: "EXPIRING", label: "临期预警" },
                { value: "EXPIRED", label: "已到期" },
                { value: "SUSPENDED", label: "已冻结" },
                { value: "DISABLED", label: "已停用" }
              ]}
            />
          }
          toolbarRight={
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void tenantsQuery.refetch()}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                刷新
              </Button>
              {canCreate && (
                <>
                  <Button variant="outline" size="sm" onClick={() => setProvisionOpen(true)}>
                    <UserPlus className="h-3.5 w-3.5" />
                    开通个人 / 团队空间
                  </Button>
                  <Button variant="primary" size="sm" onClick={openCreateModal}>
                    <Plus className="h-3.5 w-3.5" />
                    开通企业空间
                  </Button>
                </>
              )}
            </>
          }
        />
      </SurfaceCard>

      {/* Create Tenant Modal */}
      <ModalDialog
        open={createOpen}
        onOpenChange={(open) => {
          setCreateOpen(open);
          if (!open) onClearCreateIntent?.();
        }}
        title="新建企业租户空间"
        description="开通后将自动初始化套餐配额、权限基线并签发一次性初始管理员凭据。"
        maxWidth="620px"
        footer={
          <>
            <Button
              variant="outline"
              onClick={() => {
                setCreateOpen(false);
                onClearCreateIntent?.();
              }}
            >
              取消
            </Button>
            <Button
              variant="primary"
              loading={createMut.isPending}
              onClick={() => {
                if (!createForm.tenantCode.trim()) {
                  toast.warning("请填写全局唯一租户编码");
                  return;
                }
                if (!createForm.tenantName.trim()) {
                  toast.warning("请填写企业或租户全称");
                  return;
                }
                createMut.mutate();
              }}
            >
              确认开通并签发凭据
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-fg-secondary">租户编码 *</label>
              <Input
                value={createForm.tenantCode}
                onChange={(e) => setCreateForm({ ...createForm, tenantCode: e.target.value })}
                placeholder="英文小写标识，如 acme_corp"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-fg-secondary">企业 / 租户全称 *</label>
              <Input
                value={createForm.tenantName}
                onChange={(e) => setCreateForm({ ...createForm, tenantName: e.target.value })}
                placeholder="如 某某科技有限公司"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-fg-secondary">订阅商业套餐 *</label>
            <Select
              value={createForm.packageId}
              onValueChange={(v) => setCreateForm({ ...createForm, packageId: v })}
              options={
                packageSelectOptions.length > 0
                  ? packageSelectOptions
                  : [{ value: "1", label: "默认标准套餐" }]
              }
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-fg-secondary">初始状态</label>
              <Select
                value={createForm.status}
                onValueChange={(v) => setCreateForm({ ...createForm, status: v })}
                options={[
                  { value: "ACTIVE", label: "正常履约 (ACTIVE)" },
                  { value: "TRIAL", label: "试用体验 (TRIAL)" },
                  { value: "DISABLED", label: "预先停用 (DISABLED)" }
                ]}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-fg-secondary">数据隔离模式</label>
              <Select
                value={createForm.isolationMode}
                onValueChange={(v) => setCreateForm({ ...createForm, isolationMode: v })}
                options={isolationSelectOptions}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-fg-secondary">履约到期日</label>
              <Input
                type="date"
                value={createForm.expireAt}
                onChange={(e) => setCreateForm({ ...createForm, expireAt: e.target.value })}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-fg-secondary">主联系人</label>
              <Input
                value={createForm.contactName}
                onChange={(e) => setCreateForm({ ...createForm, contactName: e.target.value })}
                placeholder="选填"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-fg-secondary">联系电话</label>
              <Input
                value={createForm.contactMobile}
                onChange={(e) => setCreateForm({ ...createForm, contactMobile: e.target.value })}
                placeholder="选填"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-fg-secondary">联系邮箱</label>
              <Input
                type="email"
                value={createForm.contactEmail}
                onChange={(e) => setCreateForm({ ...createForm, contactEmail: e.target.value })}
                placeholder="选填"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-lg border border-brand-border bg-brand-soft/45 px-3 py-2.5">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-fg">自动开通「房地产销售平台」业务模块</div>
              <div className="mt-0.5 text-[11px] text-fg-secondary">
                创建企业空间后同步初始化房产 14 大业务模块与预设岗位角色，企业管理员首次登录即可直接使用。
              </div>
            </div>
            <Switch
              checked={createForm.enableRealEstate}
              onCheckedChange={(checked) => setCreateForm({ ...createForm, enableRealEstate: checked })}
              aria-label="自动开通房地产销售平台业务模块"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-fg-secondary">备注说明</label>
            <Textarea
              rows={2}
              value={createForm.remark}
              onChange={(e) => setCreateForm({ ...createForm, remark: e.target.value })}
              placeholder="商务合同编号、所属行业或交付备注..."
            />
          </div>
        </div>
      </ModalDialog>

      {/* Edit Tenant Modal */}
      <ModalDialog
        open={Boolean(editingTenant)}
        onOpenChange={(open) => {
          if (!open) setEditingTenant(null);
        }}
        title="编辑租户档案"
        description={editingTenant ? `租户编码：${editingTenant.tenantCode}` : undefined}
        maxWidth="620px"
        footer={
          <>
            <Button variant="outline" onClick={() => setEditingTenant(null)}>
              取消
            </Button>
            <Button
              variant="primary"
              loading={updateMut.isPending}
              onClick={() => {
                if (!editForm.tenantName.trim()) {
                  toast.warning("企业/租户全称不能为空");
                  return;
                }
                updateMut.mutate();
              }}
            >
              保存更改
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-fg-secondary">租户编码</label>
              <Input value={editForm.tenantCode} disabled />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-fg-secondary">企业 / 租户全称 *</label>
              <Input
                value={editForm.tenantName}
                onChange={(e) => setEditForm({ ...editForm, tenantName: e.target.value })}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-fg-secondary">生命周期状态</label>
              <Input value={getTenantStatusMeta(editingTenant?.status).label} disabled />
              <p className="text-xs text-fg-muted">请在租户操作中调整状态。</p>
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-fg-secondary">数据隔离模式</label>
              <Select
                value={
                  normalizeIsolationMode(editForm.isolationMode) === "PLATFORM"
                    ? "SHARED_SCHEMA"
                    : normalizeIsolationMode(editForm.isolationMode)
                }
                disabled={editingTenant?.id === 1}
                onValueChange={(v) => setEditForm({ ...editForm, isolationMode: v })}
                options={isolationSelectOptions}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-fg-secondary">履约到期日</label>
              <Input value={editingTenant?.expireAt || "未设置"} disabled />
              <p className="text-xs text-fg-muted">请在订阅套餐中调整服务期限。</p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-fg-secondary">主联系人</label>
              <Input
                value={editForm.contactName}
                onChange={(e) => setEditForm({ ...editForm, contactName: e.target.value })}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-fg-secondary">联系电话</label>
              <Input
                value={editForm.contactMobile}
                onChange={(e) => setEditForm({ ...editForm, contactMobile: e.target.value })}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-fg-secondary">联系邮箱</label>
              <Input
                type="email"
                value={editForm.contactEmail}
                onChange={(e) => setEditForm({ ...editForm, contactEmail: e.target.value })}
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-lg border border-brand-border bg-brand-soft/45 px-3 py-2.5">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-fg">自动开通「房地产销售平台」业务模块</div>
              <div className="mt-0.5 text-[11px] text-fg-secondary">
                创建企业空间后同步初始化房产 14 大业务模块与预设岗位角色，企业管理员首次登录即可直接使用。
              </div>
            </div>
            <Switch
              checked={createForm.enableRealEstate}
              onCheckedChange={(checked) => setCreateForm({ ...createForm, enableRealEstate: checked })}
              aria-label="自动开通房地产销售平台业务模块"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-fg-secondary">备注说明</label>
            <Textarea
              rows={2}
              value={editForm.remark}
              onChange={(e) => setEditForm({ ...editForm, remark: e.target.value })}
            />
          </div>
        </div>
      </ModalDialog>

      {/* Upgrade Plan Modal */}
      <ModalDialog
        open={Boolean(planTenant)}
        onOpenChange={(open) => {
          if (!open) setPlanTenant(null);
        }}
        title={fixedSeats ? "调整服务期限" : "升级 / 续期租户订阅套餐"}
        description={
          planTenant
            ? `${planTenant.tenantName} (${planTenant.tenantCode}) · 当前：${planTenant.packageName || "默认套餐"}`
            : undefined
        }
        maxWidth="540px"
        footer={
          <>
            <Button variant="outline" onClick={() => setPlanTenant(null)}>
              取消
            </Button>
            <Button
              variant="primary"
              loading={upgradePlanMut.isPending}
              onClick={() => upgradePlanMut.mutate()}
            >
              {fixedSeats ? "确认调整期限" : "确认变更套餐并刷新配额"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3.5">
          {fixedSeats ? <InlineAlert tone="info" title="保留现有席位和赠额">
            本次只调整服务期限，不变更套餐，不自动扣款。已停用或冻结的空间仍须单独启用。
          </InlineAlert> : <>
          <InlineAlert tone="info" title="实时同步配额基线与特性缓存">
            套餐变更提交后，系统将自动更新该租户的账号席位、存储容量与 API 限流上限，并立即刷新功能特性缓存。
          </InlineAlert>

          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-fg-secondary">目标订阅套餐</label>
            <Select
              value={planForm.packageId}
              onValueChange={(v) => setPlanForm({ ...planForm, packageId: v })}
              options={
                packageSelectOptions.length > 0
                  ? packageSelectOptions
                  : [{ value: "1", label: "默认标准套餐" }]
              }
            />
          </div></>}

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-fg-secondary">新履约到期时间</label>
              <div className="flex items-center gap-1">
                {[
                  { label: "+30天", days: 30 },
                  { label: "+180天", days: 180 },
                  { label: "+1年", days: 365 }
                ].map((preset) => (
                  <Button
                    key={preset.days}
                    variant="ghost"
                    size="xs"
                    onClick={() =>
                      setPlanForm((prev) => ({ ...prev, expireAt: getDefaultExpireDate(preset.days) }))
                    }
                  >
                    {preset.label}
                  </Button>
                ))}
              </div>
            </div>
            <Input
              type="date"
              value={planForm.expireAt}
              onChange={(e) => setPlanForm({ ...planForm, expireAt: e.target.value })}
            />
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-fg-secondary">变更 / 续费批注</label>
            <Textarea
              rows={2}
              value={planForm.remark}
              onChange={(e) => setPlanForm({ ...planForm, remark: e.target.value })}
              placeholder="如：年度增购续费合同 #2026-089"
            />
          </div>
        </div>
      </ModalDialog>

      {/* Disable Confirmation */}
      <ConfirmDialog
        open={Boolean(statusTarget)}
        onOpenChange={(open) => {
          if (!open) setStatusTarget(null);
        }}
        title={statusTarget?.nextStatus === "SUSPENDED" ? "确认冻结租户空间" : "确认停用租户空间"}
        description={
          statusTarget
            ? `确定将租户「${statusTarget.tenant.tenantName} (${statusTarget.tenant.tenantCode})」置为${statusTarget.nextStatus === "SUSPENDED" ? "冻结" : "停用"}状态吗？该租户下所有成员会话将被即时阻断。`
            : ""
        }
        confirmLabel={statusTarget?.nextStatus === "SUSPENDED" ? "确认冻结" : "确认停用"}
        danger
        loading={toggleStatusMut.isPending}
        onConfirm={() => {
          if (!statusTarget) return;
          toggleStatusMut.mutate({ id: statusTarget.tenant.id, status: statusTarget.nextStatus });
        }}
      />

      {/* Direct Personal / Team Workspace Provisioning Modal */}
      <ProvisionWorkspaceModal
        key={provisionOpen ? `open-${spaceFilter}` : "closed"}
        open={provisionOpen}
        defaultKind={spaceFilter === "TEAM" ? "TEAM" : "PERSONAL"}
        onClose={() => setProvisionOpen(false)}
        onProvisioned={(receipt) => {
          setProvisionOpen(false);
          setCreatedReceipt({
            id: receipt.id,
            tenantCode: receipt.tenantCode,
            tenantName: receipt.tenantName,
            workspaceKind: receipt.workspaceKind,
            packageName: receipt.packageName,
            status: "TRIAL",
            isolationMode: "SHARED_SCHEMA",
            initialAdmin: {
              username: receipt.username,
              temporaryPassword: receipt.temporaryPassword
            }
          });
          toast.success(`${receipt.packageName}「${receipt.tenantName}」开通成功，请保存一次性初始密码`);
          void qc.invalidateQueries({ queryKey: queryKeys.tenants.all });
        }}
      />

      {/* Initial Admin Credentials Receipt Modal */}
      <TenantCredentialsModal
        receipt={createdReceipt}
        onClose={() => setCreatedReceipt(null)}
      />

      {/* Tenant Quota Drawer */}
      <TenantQuotaDrawer
        tenant={quotaTenant}
        onClose={() => setQuotaTenant(null)}
        onRequestUpgradePlan={(t) => openPlanModal(t)}
      />

      {/* Tenant App Store Authorization Drawer */}
      <TenantAppAuthDrawer
        tenant={effectiveAppAuthTenant}
        onClose={() => {
          setAppAuthTenant(null);
          setDismissedInitialAppDrawer(true);
        }}
      />

      {/* Tenant ZIP Snapshot Export & Restore Modal */}
      <TenantSnapshotModal
        tenant={snapshotTenant}
        onClose={() => setSnapshotTenant(null)}
      />
    </div>
  );
}
