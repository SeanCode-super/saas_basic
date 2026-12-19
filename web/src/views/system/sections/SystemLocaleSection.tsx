import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { Copy, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import {
  createSystemDictItem,
  createSystemDictType,
  deleteSystemDictItem,
  deleteSystemDictType,
  fetchSystemDictItems,
  fetchSystemDictTypes,
  refreshSystemDictCache,
  updateSystemDictItem,
  updateSystemDictItemStatus,
  updateSystemDictType,
  updateSystemDictTypeStatus,
  type SystemDictItemRow,
  type SystemDictTypeRow
} from "@saas-basics/core-sdk/api/system";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import {
  Button,
  ConfirmDialog,
  Input,
  ModalDialog,
  ProDataTable,
  Select,
  StatusBadge,
  SurfaceCard,
  Switch,
  cn
} from "@saas-basics/ui";
import { useAuthStore } from "@/stores/auth";

export function SystemLocaleSection() {
  const qc = useQueryClient();
  const tenantId = useAuthStore((s) => s.currentUser?.tenantId ?? 1);
  const canWrite = useAuthStore((s) => s.hasPermission("system:config:write"));
  const [typeSearch, setTypeSearch] = useState("");
  const [selectedTypeId, setSelectedTypeId] = useState<number | null>(null);

  const [typeModalOpen, setTypeModalOpen] = useState(false);
  const [editingType, setEditingType] = useState<SystemDictTypeRow | null>(null);
  const [typeForm, setTypeForm] = useState({
    dictCode: "",
    dictName: "",
    dictScope: "TENANT",
    status: "ENABLED",
    cacheable: true,
    remark: ""
  });
  const [deletingType, setDeletingType] = useState<SystemDictTypeRow | null>(null);

  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<SystemDictItemRow | null>(null);
  const [itemForm, setItemForm] = useState({
    itemLabel: "",
    itemValue: "",
    itemColor: "",
    sortNo: 10,
    status: "ENABLED",
    defaultItem: false,
    remark: ""
  });
  const [deletingItem, setDeletingItem] = useState<SystemDictItemRow | null>(null);

  const typesQuery = useQuery({
    queryKey: ["system", "dict-types"],
    queryFn: fetchSystemDictTypes
  });

  const dictTypes = useMemo(() => typesQuery.data ?? [], [typesQuery.data]);
  const filteredTypes = useMemo(() => {
    const kw = typeSearch.trim().toLowerCase();
    if (!kw) return dictTypes;
    return dictTypes.filter(
      (t) => t.dictName.toLowerCase().includes(kw) || t.dictCode.toLowerCase().includes(kw)
    );
  }, [dictTypes, typeSearch]);

  useEffect(() => {
    if (!selectedTypeId && dictTypes.length > 0) {
      setSelectedTypeId(dictTypes[0].id);
    }
  }, [dictTypes, selectedTypeId]);

  const activeType = useMemo(
    () => dictTypes.find((t) => t.id === selectedTypeId) ?? null,
    [dictTypes, selectedTypeId]
  );

  const itemsQuery = useQuery({
    queryKey: ["system", "dict-items", selectedTypeId ?? 0],
    queryFn: () => fetchSystemDictItems(selectedTypeId!),
    enabled: Boolean(selectedTypeId)
  });

  const saveTypeMut = useMutation({
    mutationFn: () => {
      const payload = { tenantId, ...typeForm };
      return editingType ? updateSystemDictType(editingType.id, payload) : createSystemDictType(payload);
    },
    onSuccess: (saved) => {
      toast.success(editingType ? "字典分类已更新" : "字典分类已创建");
      setTypeModalOpen(false);
      setSelectedTypeId(saved.id);
      void qc.invalidateQueries({ queryKey: ["system", "dict-types"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "保存字典分类失败"))
  });

  const toggleTypeMut = useMutation({
    mutationFn: (row: SystemDictTypeRow) =>
      updateSystemDictTypeStatus(row.id, {
        tenantId,
        status: row.status === "ENABLED" ? "DISABLED" : "ENABLED"
      }),
    onSuccess: () => {
      toast.success("分类状态已切换");
      void qc.invalidateQueries({ queryKey: ["system", "dict-types"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "更新状态失败"))
  });

  const deleteTypeMut = useMutation({
    mutationFn: (id: number) => deleteSystemDictType(id),
    onSuccess: () => {
      toast.success("字典分类已删除");
      setDeletingType(null);
      setSelectedTypeId(null);
      void qc.invalidateQueries({ queryKey: ["system", "dict-types"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "删除字典分类失败"))
  });

  const saveItemMut = useMutation({
    mutationFn: () => {
      const payload = { tenantId, dictTypeId: selectedTypeId!, ...itemForm };
      return editingItem ? updateSystemDictItem(editingItem.id, payload) : createSystemDictItem(selectedTypeId!, payload);
    },
    onSuccess: () => {
      toast.success(editingItem ? "字典项已更新" : "字典项已新增");
      setItemModalOpen(false);
      void qc.invalidateQueries({ queryKey: ["system", "dict-items", selectedTypeId ?? 0] });
      void qc.invalidateQueries({ queryKey: ["system", "dict-types"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "保存字典项失败"))
  });

  const toggleItemMut = useMutation({
    mutationFn: (row: SystemDictItemRow) =>
      updateSystemDictItemStatus(row.id, {
        tenantId,
        status: row.status === "ENABLED" ? "DISABLED" : "ENABLED"
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["system", "dict-items", selectedTypeId ?? 0] });
    }
  });

  const deleteItemMut = useMutation({
    mutationFn: (id: number) => deleteSystemDictItem(id),
    onSuccess: () => {
      toast.success("字典项已删除");
      setDeletingItem(null);
      void qc.invalidateQueries({ queryKey: ["system", "dict-items", selectedTypeId ?? 0] });
      void qc.invalidateQueries({ queryKey: ["system", "dict-types"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "删除字典项失败"))
  });

  const refreshCacheMut = useMutation({
    mutationFn: refreshSystemDictCache,
    onSuccess: () => toast.success("全平台字典缓存已刷新"),
    onError: (e) => toast.error(extractApiErrorMessage(e, "刷新字典缓存失败"))
  });

  const itemCols: ColumnDef<SystemDictItemRow, unknown>[] = [
    {
      accessorKey: "itemLabel",
      header: "展示标签",
      cell: ({ row }) => (
        <div className="flex items-center gap-1.5">
          <span className="font-medium text-fg">{row.original.itemLabel}</span>
          {row.original.defaultItem && <StatusBadge tone="primary">默认</StatusBadge>}
        </div>
      )
    },
    {
      accessorKey: "itemValue",
      header: "字典值",
      cell: ({ row }) => <span className="font-mono text-xs text-fg-secondary">{row.original.itemValue}</span>
    },
    { accessorKey: "sortNo", header: "排序", size: 70, meta: { align: "center" } },
    {
      accessorKey: "status",
      header: "启用",
      size: 76,
      meta: { align: "center" },
      cell: ({ row }) => (
        <Switch
          checked={row.original.status === "ENABLED"}
          disabled={!canWrite}
          onCheckedChange={() => toggleItemMut.mutate(row.original)}
        />
      )
    },
    {
      id: "ops",
      header: "操作",
      size: 108,
      meta: { align: "right" },
      cell: ({ row }) =>
        canWrite ? (
          <div className="inline-flex gap-1">
            <Button
              variant="ghost"
              size="iconSm"
              onClick={() => {
                setEditingItem(row.original);
                setItemForm({
                  itemLabel: row.original.itemLabel,
                  itemValue: row.original.itemValue,
                  itemColor: row.original.itemColor || "",
                  sortNo: row.original.sortNo ?? 10,
                  status: row.original.status,
                  defaultItem: row.original.defaultItem,
                  remark: row.original.remark || ""
                });
                setItemModalOpen(true);
              }}
              title="编辑"
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="iconSm"
              onClick={() => setDeletingItem(row.original)}
              title="删除"
            >
              <Trash2 className="h-3.5 w-3.5 text-danger" />
            </Button>
          </div>
        ) : (
          <span className="text-xs text-fg-muted">只读</span>
        )
    }
  ];

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[290px_minmax(0,1fr)] items-start">
      <SurfaceCard padding="sm" className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between px-1">
          <span className="text-[13px] font-semibold text-fg">字典分类 ({dictTypes.length})</span>
          {canWrite && (
            <div className="flex gap-1">
              <Button
                variant="ghost"
                size="iconSm"
                onClick={() => refreshCacheMut.mutate()}
                title="刷新字典缓存"
              >
                <RefreshCw className={cn("h-3.5 w-3.5", refreshCacheMut.isPending && "animate-spin")} />
              </Button>
              <Button
                variant="soft"
                size="xs"
                onClick={() => {
                  setEditingType(null);
                  setTypeForm({ dictCode: "", dictName: "", dictScope: "TENANT", status: "ENABLED", cacheable: true, remark: "" });
                  setTypeModalOpen(true);
                }}
              >
                <Plus className="h-3 w-3" />
                新建
              </Button>
            </div>
          )}
        </div>
        <Input
          value={typeSearch}
          onChange={(e) => setTypeSearch(e.target.value)}
          placeholder="筛选字典名称或编码..."
        />
        <div className="flex max-h-[540px] flex-col gap-1 overflow-y-auto">
          {filteredTypes.map((t) => {
            const active = t.id === selectedTypeId;
            return (
              <div
                key={t.id}
                onClick={() => setSelectedTypeId(t.id)}
                className={cn(
                  "flex flex-col gap-1 rounded-lg border px-2.5 py-2 cursor-pointer transition-colors",
                  active ? "border-brand-border bg-brand-soft" : "border-transparent hover:bg-surface-subtle"
                )}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="truncate text-xs font-semibold text-fg">{t.dictName}</span>
                  <StatusBadge tone={t.status === "ENABLED" ? "success" : "neutral"}>{t.itemCount ?? 0} 项</StatusBadge>
                </div>
                <div className="flex items-center justify-between text-[11px] text-fg-muted">
                  <span className="truncate font-mono">{t.dictCode}</span>
                  <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      title="复制编码"
                      onClick={() => {
                        void navigator.clipboard?.writeText(t.dictCode);
                        toast.success(`已复制 ${t.dictCode}`);
                      }}
                      className="hover:text-fg"
                    >
                      <Copy className="h-3 w-3" />
                    </button>
                    {canWrite && (
                      <>
                        <button
                          type="button"
                          title="编辑分类"
                          onClick={() => {
                            setEditingType(t);
                            setTypeForm({
                              dictCode: t.dictCode,
                              dictName: t.dictName,
                              dictScope: t.dictScope,
                              status: t.status,
                              cacheable: t.cacheable,
                              remark: t.remark || ""
                            });
                            setTypeModalOpen(true);
                          }}
                          className="hover:text-fg"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          title="删除分类"
                          onClick={() => setDeletingType(t)}
                          className="text-danger opacity-70 hover:opacity-100"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </SurfaceCard>

      <SurfaceCard>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle pb-3">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-fg">{activeType?.dictName || "请选择字典分类"}</span>
            {activeType && (
              <>
                <StatusBadge tone="neutral">{activeType.dictCode}</StatusBadge>
                <Switch
                  checked={activeType.status === "ENABLED"}
                  disabled={!canWrite}
                  onCheckedChange={() => toggleTypeMut.mutate(activeType)}
                />
              </>
            )}
          </div>
          {canWrite && (
            <Button
              variant="primary"
              size="xs"
              disabled={!activeType}
              onClick={() => {
                setEditingItem(null);
                setItemForm({ itemLabel: "", itemValue: "", itemColor: "", sortNo: 10, status: "ENABLED", defaultItem: false, remark: "" });
                setItemModalOpen(true);
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              新增字典项
            </Button>
          )}
        </div>
        <ProDataTable
          tableId="system-dict-items"
          data={itemsQuery.data ?? []}
          columns={itemCols}
          loading={itemsQuery.isLoading}
          enableColumnToggle={false}
          searchPlaceholder="搜索标签或值..."
          emptyText="该字典分类下暂无数据项"
        />
      </SurfaceCard>

      <ModalDialog
        open={typeModalOpen}
        onOpenChange={setTypeModalOpen}
        title={editingType ? "编辑字典分类" : "新建字典分类"}
        footer={
          <>
            <Button variant="outline" onClick={() => setTypeModalOpen(false)}>取消</Button>
            <Button variant="primary" loading={saveTypeMut.isPending} onClick={() => saveTypeMut.mutate()}>保存</Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <Input
            value={typeForm.dictCode}
            disabled={Boolean(editingType)}
            onChange={(e) => setTypeForm({ ...typeForm, dictCode: e.target.value })}
            placeholder="字典编码（如 order_status）"
          />
          <Input
            value={typeForm.dictName}
            onChange={(e) => setTypeForm({ ...typeForm, dictName: e.target.value })}
            placeholder="字典名称"
          />
          <Select
            value={typeForm.dictScope}
            onValueChange={(v) => setTypeForm({ ...typeForm, dictScope: v })}
            options={[
              { value: "PLATFORM", label: "平台全局 (PLATFORM)" },
              { value: "TENANT", label: "租户级 (TENANT)" }
            ]}
          />
          <Input
            value={typeForm.remark}
            onChange={(e) => setTypeForm({ ...typeForm, remark: e.target.value })}
            placeholder="备注说明"
          />
        </div>
      </ModalDialog>

      <ModalDialog
        open={itemModalOpen}
        onOpenChange={setItemModalOpen}
        title={editingItem ? "编辑字典项" : "新增字典项"}
        footer={
          <>
            <Button variant="outline" onClick={() => setItemModalOpen(false)}>取消</Button>
            <Button variant="primary" loading={saveItemMut.isPending} onClick={() => saveItemMut.mutate()}>保存</Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <Input
            value={itemForm.itemLabel}
            onChange={(e) => setItemForm({ ...itemForm, itemLabel: e.target.value })}
            placeholder="展示名称 (Label)"
          />
          <Input
            value={itemForm.itemValue}
            onChange={(e) => setItemForm({ ...itemForm, itemValue: e.target.value })}
            placeholder="枚举值 (Value)"
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              type="number"
              value={itemForm.sortNo}
              onChange={(e) => setItemForm({ ...itemForm, sortNo: Number(e.target.value) || 0 })}
              placeholder="排序号"
            />
            <div className="flex items-center justify-between rounded-lg border border-line px-3">
              <span className="text-xs text-fg-secondary">默认项</span>
              <Switch
                checked={itemForm.defaultItem}
                onCheckedChange={(v) => setItemForm({ ...itemForm, defaultItem: v })}
              />
            </div>
          </div>
        </div>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(deletingType)}
        onOpenChange={(o) => !o && setDeletingType(null)}
        title="确认删除字典分类？"
        description={`将删除分类「${deletingType?.dictName}」及其下属全部字典项。`}
        danger
        loading={deleteTypeMut.isPending}
        onConfirm={() => {
          if (deletingType) deleteTypeMut.mutate(deletingType.id);
        }}
      />

      <ConfirmDialog
        open={Boolean(deletingItem)}
        onOpenChange={(o) => !o && setDeletingItem(null)}
        title="确认删除字典项？"
        description={`将移除字典项「${deletingItem?.itemLabel}」。`}
        danger
        loading={deleteItemMut.isPending}
        onConfirm={() => {
          if (deletingItem) deleteItemMut.mutate(deletingItem.id);
        }}
      />
    </div>
  );
}
