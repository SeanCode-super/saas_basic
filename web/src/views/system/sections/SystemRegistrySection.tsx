import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { Pencil, Plus, RefreshCw } from "lucide-react";
import {
  createSystemConfig,
  fetchSystemConfigs,
  upsertSystemConfigByKey,
  type SystemConfigRow
} from "@saas-basics/core-sdk/api/system";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import {
  Button,
  Input,
  ModalDialog,
  ProDataTable,
  Select,
  StatusBadge,
  SurfaceCard,
  Textarea
} from "@saas-basics/ui";
import { useAuthStore } from "@/stores/auth";

export function SystemRegistrySection() {
  const qc = useQueryClient();
  const tenantId = useAuthStore((s) => s.currentUser?.tenantId ?? 1);
  const canWrite = useAuthStore((s) => s.hasPermission("system:config:write"));
  const [groupFilter, setGroupFilter] = useState("ALL");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SystemConfigRow | null>(null);
  const [form, setForm] = useState({
    group: "SYSTEM",
    key: "",
    name: "",
    value: "",
    valueType: "STRING",
    status: "ENABLED",
    remark: ""
  });

  const configsQuery = useQuery({
    queryKey: ["system", "configs"],
    queryFn: fetchSystemConfigs
  });

  const configs = useMemo(() => configsQuery.data ?? [], [configsQuery.data]);
  const groups = useMemo(() => {
    const set = new Set(configs.map((c) => c.group).filter(Boolean));
    return ["ALL", ...Array.from(set).sort()];
  }, [configs]);

  const filtered = useMemo(
    () => (groupFilter === "ALL" ? configs : configs.filter((c) => c.group === groupFilter)),
    [configs, groupFilter]
  );

  const saveMut = useMutation({
    mutationFn: () => {
      const payload = { tenantId, ...form };
      return editing ? upsertSystemConfigByKey(payload) : createSystemConfig(payload);
    },
    onSuccess: () => {
      toast.success(editing ? "系统参数已更新" : "系统参数已新增");
      setModalOpen(false);
      void qc.invalidateQueries({ queryKey: ["system", "configs"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "保存系统参数失败"))
  });

  const openCreate = () => {
    setEditing(null);
    setForm({ group: "SYSTEM", key: "", name: "", value: "", valueType: "STRING", status: "ENABLED", remark: "" });
    setModalOpen(true);
  };

  const openEdit = (row: SystemConfigRow) => {
    setEditing(row);
    setForm({
      group: row.group,
      key: row.key,
      name: row.name,
      value: row.value,
      valueType: row.valueType || "STRING",
      status: row.status || "ENABLED",
      remark: row.remark || ""
    });
    setModalOpen(true);
  };

  const columns: ColumnDef<SystemConfigRow, unknown>[] = [
    {
      accessorKey: "group",
      header: "分组",
      size: 112,
      cell: ({ row }) => <StatusBadge tone="primary">{row.original.group}</StatusBadge>
    },
    {
      accessorKey: "name",
      header: "参数名称 / 键",
      cell: ({ row }) => (
        <div className="min-w-0">
          <div className="truncate font-medium text-fg">{row.original.name}</div>
          <div className="truncate font-mono text-[11px] text-fg-muted">{row.original.key}</div>
        </div>
      )
    },
    {
      accessorKey: "value",
      header: "参数值",
      cell: ({ row }) => (
        <span className="block max-w-[260px] truncate font-mono text-xs text-fg-secondary" title={row.original.value}>
          {row.original.value || "-"}
        </span>
      )
    },
    {
      accessorKey: "valueType",
      header: "类型",
      size: 92,
      meta: { align: "center" },
      cell: ({ row }) => <StatusBadge tone="neutral">{row.original.valueType || "STRING"}</StatusBadge>
    },
    {
      accessorKey: "status",
      header: "状态",
      size: 86,
      meta: { align: "center" },
      cell: ({ row }) => (
        <StatusBadge tone={row.original.status === "ENABLED" ? "success" : "neutral"} dot>
          {row.original.status === "ENABLED" ? "启用" : "停用"}
        </StatusBadge>
      )
    },
    {
      id: "ops",
      header: "操作",
      size: 84,
      meta: { align: "right" },
      cell: ({ row }) =>
        canWrite ? (
          <Button variant="ghost" size="xs" onClick={() => openEdit(row.original)}>
            <Pencil className="h-3.5 w-3.5" />
            编辑
          </Button>
        ) : (
          <span className="text-xs text-fg-muted">只读</span>
        )
    }
  ];

  return (
    <SurfaceCard>
      <ProDataTable
        tableId="system-configs"
        data={filtered}
        columns={columns}
        loading={configsQuery.isLoading}
        searchPlaceholder="搜索参数名称、键名或配置值..."
        toolbarLeft={
          <Select
            className="w-40"
            value={groupFilter}
            onValueChange={setGroupFilter}
            options={groups.map((g) => ({ value: g, label: g === "ALL" ? "全部分组" : g }))}
          />
        }
        toolbarRight={
          <>
            <Button variant="outline" size="xs" onClick={() => void configsQuery.refetch()}>
              <RefreshCw className="h-3.5 w-3.5" />
              刷新
            </Button>
            {canWrite && (
              <Button variant="primary" size="xs" onClick={openCreate}>
                <Plus className="h-3.5 w-3.5" />
                新增参数
              </Button>
            )}
          </>
        }
      />

      <ModalDialog
        open={modalOpen}
        onOpenChange={setModalOpen}
        title={editing ? `编辑系统参数 · ${editing.key}` : "新增系统参数"}
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)}>取消</Button>
            <Button variant="primary" loading={saveMut.isPending} onClick={() => saveMut.mutate()}>
              保存参数
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-fg-secondary">参数分组</label>
              <Input value={form.group} onChange={(e) => setForm({ ...form, group: e.target.value })} placeholder="SYSTEM" />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-fg-secondary">值类型</label>
              <Select
                value={form.valueType}
                onValueChange={(v) => setForm({ ...form, valueType: v })}
                options={[
                  { value: "STRING", label: "STRING" },
                  { value: "NUMBER", label: "NUMBER" },
                  { value: "BOOLEAN", label: "BOOLEAN" },
                  { value: "JSON", label: "JSON" }
                ]}
              />
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-fg-secondary">参数键 (Key)</label>
            <Input
              value={form.key}
              disabled={Boolean(editing)}
              onChange={(e) => setForm({ ...form, key: e.target.value })}
              placeholder="如 sys.site.title"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-fg-secondary">参数名称</label>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="业务说明名称" />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-fg-secondary">参数值</label>
            <Textarea rows={3} value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-fg-secondary">状态</label>
              <Select
                value={form.status}
                onValueChange={(v) => setForm({ ...form, status: v })}
                options={[
                  { value: "ENABLED", label: "启用" },
                  { value: "DISABLED", label: "停用" }
                ]}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-fg-secondary">备注</label>
              <Input value={form.remark} onChange={(e) => setForm({ ...form, remark: e.target.value })} />
            </div>
          </div>
        </div>
      </ModalDialog>
    </SurfaceCard>
  );
}
