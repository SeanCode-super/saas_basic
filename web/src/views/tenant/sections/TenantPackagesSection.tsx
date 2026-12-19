import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { Check, Edit, Plus, RefreshCw, Trash2 } from "lucide-react";
import {
  createTenantPackage,
  deleteTenantPackage,
  fetchTenantPackages,
  updateTenantPackage,
  type TenantPackageRow
} from "@saas-basics/core-sdk/api/tenant";
import { extractApiErrorMessage, queryKeys } from "@saas-basics/core-sdk";
import { formatCurrency } from "@saas-basics/shared-domain";
import {
  Button,
  ConfirmDialog,
  InlineAlert,
  Input,
  KpiStrip,
  ModalDialog,
  ProDataTable,
  Select,
  StatusBadge,
  SurfaceCard,
  Textarea,
  cn
} from "@saas-basics/ui";
import { useAuthStore } from "@/stores/auth";
import {
  composePackageCommercialRemark,
  formatStorageFromMb,
  PACKAGE_FEATURE_OPTIONS,
  parsePackageCommercialMeta,
  parsePackageFeatureCodes
} from "../tenantHelpers";

interface PackageFormState {
  packageCode: string;
  packageName: string;
  packageType: string;
  status: string;
  maxUserCount: number;
  maxDeptCount: number;
  maxStorageMb: number;
  maxApiPerMinute: number;
  aiTokenQuotaWan: string;
  monthlyPrice: string;
  featureCodes: string[];
  sortNo: number;
  remark: string;
}

function buildInitialPackageForm(nextSortNo: number): PackageFormState {
  return {
    packageCode: "",
    packageName: "",
    packageType: "STANDARD",
    status: "ENABLED",
    maxUserCount: 200,
    maxDeptCount: 30,
    maxStorageMb: 20480,
    maxApiPerMinute: 10000,
    aiTokenQuotaWan: "500",
    monthlyPrice: "1999",
    featureCodes: ["iam", "workflow", "file", "integration"],
    sortNo: nextSortNo,
    remark: ""
  };
}

const PACKAGE_TYPE_LABELS: Record<string, string> = {
  STANDARD: "标准通用",
  ENTERPRISE: "中大企业",
  PLATFORM: "平台旗舰"
};

export function TenantPackagesSection() {
  const qc = useQueryClient();
  const canCreate = useAuthStore(
    (s) => s.hasPermission("tenant:write") || s.hasPermission("tenant:create")
  );
  const canEdit = useAuthStore(
    (s) => s.hasPermission("tenant:write") || s.hasPermission("tenant:edit")
  );
  const canWrite = useAuthStore((s) => s.hasPermission("tenant:write"));

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingPkg, setEditingPkg] = useState<TenantPackageRow | null>(null);
  const [deletingPkg, setDeletingPkg] = useState<TenantPackageRow | null>(null);
  const [form, setForm] = useState<PackageFormState>(() => buildInitialPackageForm(10));

  const packagesQuery = useQuery({
    queryKey: queryKeys.tenants.packages(),
    queryFn: fetchTenantPackages
  });

  const packages = useMemo(() => packagesQuery.data ?? [], [packagesQuery.data]);

  const metrics = useMemo(() => {
    const enabledCount = packages.filter((p) => p.status === "ENABLED").length;
    const totalActiveTenants = packages.reduce((acc, p) => acc + (p.activeTenantCount ?? 0), 0);
    const maxSeats = packages.reduce((acc, p) => Math.max(acc, p.maxUserCount ?? 0), 0);
    const maxStorageMb = packages.reduce((acc, p) => Math.max(acc, p.maxStorageMb ?? 0), 0);
    const maxApiPerMin = packages.reduce((acc, p) => Math.max(acc, p.maxApiPerMinute ?? 0), 0);
    return { enabledCount, totalActiveTenants, maxSeats, maxStorageMb, maxApiPerMin };
  }, [packages]);

  const filteredPackages = useMemo(() => {
    const kw = search.trim().toLowerCase();
    return packages.filter((pkg) => {
      const matchKw =
        !kw ||
        pkg.packageCode.toLowerCase().includes(kw) ||
        pkg.packageName.toLowerCase().includes(kw) ||
        (pkg.remark ?? "").toLowerCase().includes(kw);
      const matchStatus = statusFilter === "ALL" || (pkg.status ?? "").toUpperCase() === statusFilter;
      return matchKw && matchStatus;
    });
  }, [packages, search, statusFilter]);

  const saveMut = useMutation({
    mutationFn: () => {
      const parsedPrice = form.monthlyPrice.trim() ? Number(form.monthlyPrice) : undefined;
      const parsedAiQuota = form.aiTokenQuotaWan.trim() ? Number(form.aiTokenQuotaWan) : undefined;
      const payload = {
        packageCode: form.packageCode.trim().toUpperCase(),
        packageName: form.packageName.trim(),
        packageType: form.packageType,
        status: form.status,
        maxUserCount: Math.max(1, Number(form.maxUserCount) || 1),
        maxDeptCount: Math.max(1, Number(form.maxDeptCount) || 1),
        maxStorageMb: Math.max(100, Number(form.maxStorageMb) || 1024),
        maxApiPerMinute: Math.max(100, Number(form.maxApiPerMinute) || 1000),
        featureFlagsJson: JSON.stringify(form.featureCodes),
        sortNo: Number(form.sortNo) || 0,
        remark: composePackageCommercialRemark(form.remark, parsedPrice, parsedAiQuota)
      };
      return editingPkg ? updateTenantPackage(editingPkg.id, payload) : createTenantPackage(payload);
    },
    onSuccess: (saved) => {
      toast.success(`商业套餐「${saved.packageName}」已${editingPkg ? "更新" : "创建"}`);
      setModalOpen(false);
      setEditingPkg(null);
      void qc.invalidateQueries({ queryKey: queryKeys.tenants.packages() });
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "保存商业套餐失败"))
  });

  const deleteMut = useMutation({
    mutationFn: (id: number) => deleteTenantPackage(id),
    onSuccess: () => {
      toast.success("商业套餐已删除");
      setDeletingPkg(null);
      void qc.invalidateQueries({ queryKey: queryKeys.tenants.packages() });
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "删除商业套餐失败"))
  });

  const openCreateModal = () => {
    setEditingPkg(null);
    setForm(buildInitialPackageForm((packages.length + 1) * 10));
    setModalOpen(true);
  };

  const openEditModal = (pkg: TenantPackageRow) => {
    const commercial = parsePackageCommercialMeta(pkg.remark);
    setEditingPkg(pkg);
    setForm({
      packageCode: pkg.packageCode,
      packageName: pkg.packageName,
      packageType: pkg.packageType || "STANDARD",
      status: pkg.status || "ENABLED",
      maxUserCount: pkg.maxUserCount,
      maxDeptCount: pkg.maxDeptCount,
      maxStorageMb: pkg.maxStorageMb,
      maxApiPerMinute: pkg.maxApiPerMinute,
      aiTokenQuotaWan:
        commercial.aiTokenQuotaWan !== undefined ? String(commercial.aiTokenQuotaWan) : "",
      monthlyPrice: commercial.monthlyPrice !== undefined ? String(commercial.monthlyPrice) : "",
      featureCodes: parsePackageFeatureCodes(pkg.featureFlagsJson),
      sortNo: pkg.sortNo ?? 0,
      remark: commercial.plainRemark
    });
    setModalOpen(true);
  };

  const toggleFeatureCode = (code: string) => {
    setForm((prev) => ({
      ...prev,
      featureCodes: prev.featureCodes.includes(code)
        ? prev.featureCodes.filter((c) => c !== code)
        : [...prev.featureCodes, code]
    }));
  };

  const columns = useMemo<ColumnDef<TenantPackageRow, unknown>[]>(
    () => [
      {
        accessorKey: "packageName",
        header: "商业套餐",
        cell: ({ row }) => {
          const features = parsePackageFeatureCodes(row.original.featureFlagsJson);
          return (
            <div className="min-w-0 max-w-[220px]">
              <div className="flex items-center gap-1.5">
                <span className="truncate font-semibold text-fg" title={row.original.packageName}>
                  {row.original.packageName}
                </span>
                <StatusBadge tone="neutral">
                  {PACKAGE_TYPE_LABELS[row.original.packageType] ?? row.original.packageType}
                </StatusBadge>
              </div>
              <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-fg-muted">
                <span className="font-mono">{row.original.packageCode}</span>
                <span>·</span>
                <span>{features.length} 项能力模块</span>
              </div>
            </div>
          );
        }
      },
      {
        id: "seats",
        header: "席位 / 部门",
        size: 118,
        cell: ({ row }) => (
          <div className="text-xs tabular-nums">
            <div className="font-medium text-fg">{Number(row.original.maxUserCount ?? 0).toLocaleString()} 席</div>
            <div className="text-[11px] text-fg-muted">{Number(row.original.maxDeptCount ?? 0).toLocaleString()} 部门</div>
          </div>
        )
      },
      {
        accessorKey: "maxStorageMb",
        header: "存储配额",
        size: 96,
        cell: ({ row }) => (
          <span className="tabular-nums text-xs font-medium text-fg">
            {formatStorageFromMb(row.original.maxStorageMb)}
          </span>
        )
      },
      {
        id: "aiQuota",
        header: "API / AI 配额",
        size: 148,
        cell: ({ row }) => {
          const commercial = parsePackageCommercialMeta(row.original.remark);
          return (
            <div className="text-xs tabular-nums">
              <div className="text-fg">{Number(row.original.maxApiPerMinute ?? 0).toLocaleString()} 次/分</div>
              <div className="text-[11px] text-fg-muted">
                {commercial.aiTokenQuotaWan !== undefined
                  ? `AI ${Number(commercial.aiTokenQuotaWan ?? 0).toLocaleString()} 万 Token/月`
                  : "按租户 API 配额共享"}
              </div>
            </div>
          );
        }
      },
      {
        id: "pricing",
        header: "商业定价",
        size: 112,
        meta: { align: "right" },
        cell: ({ row }) => {
          const commercial = parsePackageCommercialMeta(row.original.remark);
          return commercial.monthlyPrice !== undefined ? (
            <div className="tabular-nums text-xs">
              <span className="font-semibold text-fg">{formatCurrency(commercial.monthlyPrice)}</span>
              <span className="text-fg-muted">/月</span>
            </div>
          ) : (
            <span className="text-xs text-fg-muted">定制面议</span>
          );
        }
      },
      {
        accessorKey: "activeTenantCount",
        header: "在用租户",
        size: 84,
        meta: { align: "center" },
        cell: ({ row }) => (
          <StatusBadge tone={(row.original.activeTenantCount ?? 0) > 0 ? "primary" : "neutral"}>
            {row.original.activeTenantCount ?? 0} 家
          </StatusBadge>
        )
      },
      {
        accessorKey: "status",
        header: "状态",
        size: 92,
        meta: { align: "center" },
        cell: ({ row }) => (
          <StatusBadge tone={row.original.status === "ENABLED" ? "success" : "neutral"} dot>
            {row.original.status === "ENABLED" ? "开放订阅" : "已停用"}
          </StatusBadge>
        )
      },
      {
        id: "actions",
        header: "操作",
        size: 112,
        meta: { align: "right" },
        cell: ({ row }) => {
          const inUse = (row.original.activeTenantCount ?? 0) > 0;
          return (
            <div className="inline-flex items-center justify-end gap-1">
              {canEdit && (
                <Button variant="ghost" size="xs" onClick={() => openEditModal(row.original)}>
                  <Edit className="h-3.5 w-3.5" />
                  编辑
                </Button>
              )}
              {canWrite && (
                <Button
                  variant="ghost"
                  size="iconSm"
                  disabled={inUse}
                  title={inUse ? "仍有活跃租户正在使用该套餐，不可删除" : "删除套餐"}
                  onClick={() => setDeletingPkg(row.original)}
                >
                  <Trash2 className="h-3.5 w-3.5 text-danger" />
                </Button>
              )}
              {!canEdit && !canWrite && <span className="text-xs text-fg-muted">只读</span>}
            </div>
          );
        }
      }
    ],
    [canEdit, canWrite]
  );

  return (
    <div className="flex flex-col gap-4">
      <KpiStrip
        columns={4}
        items={[
          {
            label: "在架商业套餐",
            value: `${packages.length} 档`,
            hint: `开放订阅 ${metrics.enabledCount} 档`,
            tone: "brand"
          },
          {
            label: "已订阅租户总计",
            value: `${metrics.totalActiveTenants} 家`,
            hint: "跨套餐在网履约租户"
          },
          {
            label: "最高席位 / 存储上限",
            value: `${metrics.maxSeats.toLocaleString()} 席`,
            hint: `最大存储 ${formatStorageFromMb(metrics.maxStorageMb)}`
          },
          {
            label: "峰值 API / AI 限流",
            value: `${metrics.maxApiPerMin.toLocaleString()} 次/分`,
            hint: "配额超限自动触发硬熔断保护",
            tone: "success"
          }
        ]}
      />

      {packagesQuery.isError && (
        <InlineAlert tone="danger" title="加载商业订阅套餐失败">
          {extractApiErrorMessage(packagesQuery.error, "请检查平台权限或稍后重试")}
        </InlineAlert>
      )}

      <SurfaceCard>
        <ProDataTable
          tableId="tenant-packages-table"
          data={filteredPackages}
          columns={columns}
          loading={packagesQuery.isLoading}
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="搜索套餐编码、名称或权益说明..."
          enableColumnToggle={false}
          emptyText="暂无商业订阅套餐，点击右上角创建"
          toolbarLeft={
            <Select
              size="sm"
              value={statusFilter}
              onValueChange={setStatusFilter}
              className="w-32"
              options={[
                { value: "ALL", label: "全部状态" },
                { value: "ENABLED", label: "开放订阅" },
                { value: "DISABLED", label: "已停用" }
              ]}
            />
          }
          toolbarRight={
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void packagesQuery.refetch()}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                刷新
              </Button>
              {canCreate && (
                <Button variant="primary" size="sm" onClick={openCreateModal}>
                  <Plus className="h-3.5 w-3.5" />
                  新建商业套餐
                </Button>
              )}
            </>
          }
        />
      </SurfaceCard>

      {/* Create / Edit Package Modal */}
      <ModalDialog
        open={modalOpen}
        onOpenChange={(open) => {
          setModalOpen(open);
          if (!open) setEditingPkg(null);
        }}
        title={editingPkg ? `编辑商业套餐 · ${editingPkg.packageName}` : "新建商业订阅套餐"}
        description="统一定义账号席位、存储容量、API / AI 配额、订阅月价及默认授权能力模块。"
        maxWidth="660px"
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              取消
            </Button>
            <Button
              variant="primary"
              loading={saveMut.isPending}
              onClick={() => {
                if (!form.packageCode.trim() || !form.packageName.trim()) {
                  toast.warning("请填写完整的套餐编码与套餐名称");
                  return;
                }
                saveMut.mutate();
              }}
            >
              {editingPkg ? "保存套餐变更" : "确认创建套餐"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-fg-secondary">套餐编码 *</label>
              <Input
                value={form.packageCode}
                disabled={Boolean(editingPkg)}
                onChange={(e) => setForm({ ...form, packageCode: e.target.value })}
                placeholder="如 BASIC、PRO、ENTERPRISE"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-fg-secondary">套餐名称 *</label>
              <Input
                value={form.packageName}
                onChange={(e) => setForm({ ...form, packageName: e.target.value })}
                placeholder="如 企业成长版、旗舰尊享版"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-fg-secondary">定位类型</label>
              <Select
                value={form.packageType}
                onValueChange={(v) => setForm({ ...form, packageType: v })}
                options={[
                  { value: "STANDARD", label: "标准通用 (STANDARD)" },
                  { value: "ENTERPRISE", label: "中大企业 (ENTERPRISE)" },
                  { value: "PLATFORM", label: "平台旗舰 (PLATFORM)" }
                ]}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-fg-secondary">订阅状态</label>
              <Select
                value={form.status}
                onValueChange={(v) => setForm({ ...form, status: v })}
                options={[
                  { value: "ENABLED", label: "开放订阅 (ENABLED)" },
                  { value: "DISABLED", label: "暂停订阅 (DISABLED)" }
                ]}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-fg-secondary">排序权重</label>
              <Input
                type="number"
                min={0}
                max={999}
                value={form.sortNo}
                onChange={(e) => setForm({ ...form, sortNo: Number(e.target.value) || 0 })}
              />
            </div>
          </div>

          {/* Quotas & Pricing */}
          <div className="rounded-xl border border-line bg-surface-subtle/60 p-3.5 flex flex-col gap-3">
            <div className="text-xs font-semibold text-fg">核心资源配额与商业定价</div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-fg-secondary">最大账号席位 (席) *</label>
                <Input
                  type="number"
                  min={1}
                  value={form.maxUserCount}
                  onChange={(e) => setForm({ ...form, maxUserCount: Number(e.target.value) || 1 })}
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-fg-secondary">最大组织部门 (个) *</label>
                <Input
                  type="number"
                  min={1}
                  value={form.maxDeptCount}
                  onChange={(e) => setForm({ ...form, maxDeptCount: Number(e.target.value) || 1 })}
                />
              </div>
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-fg-secondary">存储容量上限 (MB) *</label>
                  <span className="text-[11px] text-fg-muted tabular-nums">
                    约 {formatStorageFromMb(form.maxStorageMb)}
                  </span>
                </div>
                <Input
                  type="number"
                  min={100}
                  step={1024}
                  value={form.maxStorageMb}
                  onChange={(e) => setForm({ ...form, maxStorageMb: Number(e.target.value) || 1024 })}
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-fg-secondary">API 速率限流 (次/分) *</label>
                <Input
                  type="number"
                  min={100}
                  step={500}
                  value={form.maxApiPerMinute}
                  onChange={(e) => setForm({ ...form, maxApiPerMinute: Number(e.target.value) || 1000 })}
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-fg-secondary">AI Token 月度配额 (万 Tokens)</label>
                <Input
                  type="number"
                  min={0}
                  value={form.aiTokenQuotaWan}
                  onChange={(e) => setForm({ ...form, aiTokenQuotaWan: e.target.value })}
                  placeholder="留空表示按 API 配额共享"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-fg-secondary">商业参考月价 (CNY ¥/月)</label>
                <Input
                  type="number"
                  min={0}
                  step={100}
                  value={form.monthlyPrice}
                  onChange={(e) => setForm({ ...form, monthlyPrice: e.target.value })}
                  placeholder="留空表示定制面议"
                />
              </div>
            </div>
          </div>

          {/* Feature Modules */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-fg-secondary">
                套餐包含的能力模块 ({form.featureCodes.length} / {PACKAGE_FEATURE_OPTIONS.length})
              </label>
              <Button
                variant="link"
                size="xs"
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    featureCodes:
                      prev.featureCodes.length === PACKAGE_FEATURE_OPTIONS.length
                        ? []
                        : PACKAGE_FEATURE_OPTIONS.map((o) => o.value)
                  }))
                }
              >
                {form.featureCodes.length === PACKAGE_FEATURE_OPTIONS.length ? "清空选择" : "全选模块"}
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {PACKAGE_FEATURE_OPTIONS.map((opt) => {
                const selected = form.featureCodes.includes(opt.value);
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => toggleFeatureCode(opt.value)}
                    className={cn(
                      "flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer",
                      selected
                        ? "border-brand-border bg-brand-soft text-brand-text font-medium"
                        : "border-line bg-surface text-fg-secondary hover:bg-surface-subtle"
                    )}
                  >
                    <span
                      className={cn(
                        "flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border",
                        selected ? "border-brand bg-brand text-brand-fg" : "border-line-strong bg-surface"
                      )}
                    >
                      {selected && <Check className="h-2.5 w-2.5" />}
                    </span>
                    <span className="truncate">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-fg-secondary">权益说明与 SLA 备注</label>
            <Textarea
              rows={2}
              value={form.remark}
              onChange={(e) => setForm({ ...form, remark: e.target.value })}
              placeholder="描述适用企业规模、SLA 服务等级及专属支持策略..."
            />
          </div>
        </div>
      </ModalDialog>

      {/* Delete Package Confirm */}
      <ConfirmDialog
        open={Boolean(deletingPkg)}
        onOpenChange={(open) => {
          if (!open) setDeletingPkg(null);
        }}
        title="确认删除商业订阅套餐"
        description={
          deletingPkg
            ? `确定删除商业套餐「${deletingPkg.packageName} (${deletingPkg.packageCode})」吗？删除后将无法恢复。`
            : ""
        }
        confirmLabel="确认删除"
        danger
        loading={deleteMut.isPending}
        onConfirm={() => {
          if (!deletingPkg) return;
          deleteMut.mutate(deletingPkg.id);
        }}
      />
    </div>
  );
}
