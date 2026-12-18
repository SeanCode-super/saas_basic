import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import {
  createIamApiResource,
  fetchIamApiResources,
  updateIamApiResource,
  updateIamApiResourceStatus,
  type IamApiResourceRow
} from "@saas-basics/core-sdk/api/iam";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import {
  Button,
  ConfirmDialog,
  Input,
  ModalDialog,
  ProDataTable,
  Select,
  StatusBadge,
  Switch,
  Textarea
} from "@saas-basics/ui";
import { useAuthStore } from "@/stores/auth";
import { useTenantStore } from "@/stores/tenant";
import { HTTP_METHOD_OPTIONS, httpMethodTone, iamQueryKeys } from "../iamMeta";

interface ApiResourceFormState {
  resourceCode: string;
  resourceName: string;
  httpMethod: string;
  urlPattern: string;
  authRequired: boolean;
  status: string;
  remark: string;
}

function emptyApiForm(): ApiResourceFormState {
  return {
    resourceCode: "",
    resourceName: "",
    httpMethod: "GET",
    urlPattern: "/api/",
    authRequired: true,
    status: "ENABLED",
    remark: ""
  };
}

export function IamPermissionsSection() {
  const qc = useQueryClient();
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const currentUser = useAuthStore((s) => s.currentUser);
  const currentTenant = useTenantStore((s) => s.currentTenant);
  const tenantId = currentUser?.tenantId ?? currentTenant.id ?? 1;
  const canWrite = hasPermission("iam:api-resource:write");

  // Filters
  const [search, setSearch] = useState("");
  const [methodFilter, setMethodFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");

  // Modal & Confirm
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingRow, setEditingRow] = useState<IamApiResourceRow | null>(null);
  const [form, setForm] = useState<ApiResourceFormState>(emptyApiForm);
  const [deleteTarget, setDeleteTarget] = useState<IamApiResourceRow | null>(null);

  // Query
  const apiQuery = useQuery({
    queryKey: iamQueryKeys.apiResources(),
    queryFn: fetchIamApiResources
  });

  const rows = useMemo(() => apiQuery.data ?? [], [apiQuery.data]);

  const filteredRows = useMemo(() => {
    const kw = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (methodFilter !== "ALL" && r.httpMethod.toUpperCase() !== methodFilter) return false;
      if (statusFilter !== "ALL" && r.status !== statusFilter) return false;
      if (!kw) return true;
      return (
        r.resourceName.toLowerCase().includes(kw) ||
        r.resourceCode.toLowerCase().includes(kw) ||
        r.urlPattern.toLowerCase().includes(kw) ||
        (r.remark || "").toLowerCase().includes(kw)
      );
    });
  }, [rows, search, methodFilter, statusFilter]);

  // Mutations
  const saveMut = useMutation({
    mutationFn: async () => {
      if (!form.resourceName.trim()) throw new Error("请输入权限资源名称");
      if (!form.resourceCode.trim()) throw new Error("请输入权限资源编码");
      if (!form.urlPattern.trim()) throw new Error("请输入接口路径规则");
      const payload = {
        tenantId: editingRow?.tenantId || tenantId,
        resourceCode: form.resourceCode.trim(),
        resourceName: form.resourceName.trim(),
        httpMethod: form.httpMethod,
        urlPattern: form.urlPattern.trim(),
        authRequired: form.authRequired,
        status: form.status,
        remark: form.remark.trim() || undefined
      };
      if (editingRow) return updateIamApiResource(editingRow.id, payload);
      return createIamApiResource(payload);
    },
    onSuccess: () => {
      toast.success(editingRow ? "接口权限资源已更新" : "接口权限资源已注册");
      setEditorOpen(false);
      setEditingRow(null);
      void qc.invalidateQueries({ queryKey: iamQueryKeys.apiResources() });
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "保存权限资源失败"))
  });

  const toggleStatusMut = useMutation({
    mutationFn: ({ id, status }: { id: number; status: "ENABLED" | "DISABLED" }) =>
      updateIamApiResourceStatus(id, { status }),
    onSuccess: (_data, vars) => {
      toast.success(vars.status === "ENABLED" ? "权限资源已启用" : "权限资源已停用");
      setDeleteTarget(null);
      void qc.invalidateQueries({ queryKey: iamQueryKeys.apiResources() });
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "更新状态失败"))
  });

  const openCreateModal = () => {
    setEditingRow(null);
    setForm(emptyApiForm());
    setEditorOpen(true);
  };

  const openEditModal = (row: IamApiResourceRow) => {
    setEditingRow(row);
    setForm({
      resourceCode: row.resourceCode,
      resourceName: row.resourceName,
      httpMethod: row.httpMethod || "GET",
      urlPattern: row.urlPattern || "",
      authRequired: row.authRequired,
      status: row.status || "ENABLED",
      remark: row.remark || ""
    });
    setEditorOpen(true);
  };

  const columns = useMemo<ColumnDef<IamApiResourceRow, unknown>[]>(
    () => [
      {
        accessorKey: "resourceName",
        header: "资源名称 / 权限编码",
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="min-w-0 max-w-[250px]">
              <div className="truncate font-medium text-fg">{r.resourceName}</div>
              <div className="truncate font-mono text-[11px] text-fg-muted">{r.resourceCode}</div>
            </div>
          );
        }
      },
      {
        accessorKey: "httpMethod",
        header: "方法",
        cell: ({ row }) => (
          <StatusBadge tone={httpMethodTone(row.original.httpMethod)}>
            {row.original.httpMethod}
          </StatusBadge>
        )
      },
      {
        accessorKey: "urlPattern",
        header: "接口路径规则",
        cell: ({ row }) => (
          <span
            className="block max-w-[260px] truncate font-mono text-xs text-fg-secondary"
            title={row.original.urlPattern}
          >
            {row.original.urlPattern}
          </span>
        )
      },
      {
        accessorKey: "authRequired",
        header: "鉴权要求",
        meta: { align: "center" },
        cell: ({ row }) => (
          <StatusBadge tone={row.original.authRequired ? "primary" : "neutral"}>
            {row.original.authRequired ? "需鉴权" : "公开访问"}
          </StatusBadge>
        )
      },
      {
        accessorKey: "status",
        header: "状态",
        meta: { align: "center" },
        cell: ({ row }) => {
          const isEnabled = row.original.status === "ENABLED";
          return (
            <div className="inline-flex items-center gap-2">
              <Switch
                checked={isEnabled}
                disabled={!canWrite || toggleStatusMut.isPending}
                onCheckedChange={(checked) =>
                  toggleStatusMut.mutate({
                    id: row.original.id,
                    status: checked ? "ENABLED" : "DISABLED"
                  })
                }
              />
              <StatusBadge tone={isEnabled ? "success" : "neutral"} dot>
                {isEnabled ? "启用" : "停用"}
              </StatusBadge>
            </div>
          );
        }
      },
      {
        id: "actions",
        header: "操作",
        enableSorting: false,
        enableHiding: false,
        meta: { align: "right" },
        cell: ({ row }) => {
          const r = row.original;
          if (!canWrite) return <span className="text-xs text-fg-muted">只读</span>;
          return (
            <div className="inline-flex items-center justify-end gap-1">
              <Button variant="ghost" size="xs" onClick={() => openEditModal(r)}>
                <Pencil className="h-3.5 w-3.5" />
                编辑
              </Button>
              <Button
                variant="ghost"
                size="xs"
                disabled={r.status === "DISABLED"}
                title="停用移除权限资源"
                className="text-danger hover:bg-danger-soft hover:text-danger"
                onClick={() => setDeleteTarget(r)}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          );
        }
      }
    ],
    [canWrite, toggleStatusMut]
  );

  return (
    <div className="flex flex-col gap-4 min-w-0">
      <ProDataTable
        tableId="iam-api-resources"
        data={filteredRows}
        columns={columns}
        loading={apiQuery.isLoading}
        emptyText="暂无符合条件的权限资源"
        searchPlaceholder="搜索权限名称、资源编码或接口路径..."
        searchValue={search}
        onSearchChange={setSearch}
        toolbarLeft={
          <div className="flex flex-wrap items-center gap-2">
            <Select
              size="sm"
              className="w-28"
              value={methodFilter}
              onValueChange={setMethodFilter}
              options={[{ label: "全部方法", value: "ALL" }, ...HTTP_METHOD_OPTIONS]}
            />
            <Select
              size="sm"
              className="w-28"
              value={statusFilter}
              onValueChange={setStatusFilter}
              options={[
                { label: "全部状态", value: "ALL" },
                { label: "已启用", value: "ENABLED" },
                { label: "已停用", value: "DISABLED" }
              ]}
            />
          </div>
        }
        toolbarRight={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              loading={apiQuery.isFetching}
              onClick={() => void qc.invalidateQueries({ queryKey: iamQueryKeys.apiResources() })}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              刷新
            </Button>
            {canWrite && (
              <Button variant="primary" size="sm" onClick={openCreateModal}>
                <Plus className="h-3.5 w-3.5" />
                新增权限资源
              </Button>
            )}
          </div>
        }
      />

      {/* Create / Edit API Resource Modal */}
      <ModalDialog
        open={editorOpen}
        onOpenChange={setEditorOpen}
        title={editingRow ? `编辑权限资源 · ${editingRow.resourceCode}` : "新增接口权限资源"}
        description="将后端接口先注册、再分配给角色、再审计留痕，确保权限管控不依赖前端隐藏。"
        maxWidth="540px"
        footer={
          <>
            <Button variant="outline" onClick={() => setEditorOpen(false)} disabled={saveMut.isPending}>
              取消
            </Button>
            <Button variant="primary" loading={saveMut.isPending} onClick={() => saveMut.mutate()}>
              {editingRow ? "保存修改" : "注册资源"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3.5">
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-fg-secondary">
                资源名称 <span className="text-danger">*</span>
              </label>
              <Input
                value={form.resourceName}
                onChange={(e) => setForm({ ...form, resourceName: e.target.value })}
                placeholder="例如 查询用户列表"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-fg-secondary">
                权限编码 <span className="text-danger">*</span>
              </label>
              <Input
                value={form.resourceCode}
                onChange={(e) => setForm({ ...form, resourceCode: e.target.value })}
                placeholder="例如 iam:user:query"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-fg-secondary">HTTP 方法</label>
              <Select
                value={form.httpMethod}
                onValueChange={(val) => setForm({ ...form, httpMethod: val })}
                options={[...HTTP_METHOD_OPTIONS]}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-fg-secondary">状态</label>
              <Select
                value={form.status}
                onValueChange={(val) => setForm({ ...form, status: val })}
                options={[
                  { label: "正常启用", value: "ENABLED" },
                  { label: "停用", value: "DISABLED" }
                ]}
              />
            </div>
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <label className="text-xs font-medium text-fg-secondary">
                接口路径规则 (Ant Path) <span className="text-danger">*</span>
              </label>
              <Input
                value={form.urlPattern}
                onChange={(e) => setForm({ ...form, urlPattern: e.target.value })}
                placeholder="例如 /api/iam/users/**"
              />
            </div>
          </div>

          <div className="rounded-xl border border-line bg-surface-subtle p-3">
            <Switch
              checked={form.authRequired}
              onCheckedChange={(checked) => setForm({ ...form, authRequired: checked })}
              label="强制要求登录态及权限点鉴权"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-fg-secondary">备注</label>
            <Textarea
              rows={2}
              value={form.remark}
              onChange={(e) => setForm({ ...form, remark: e.target.value })}
              placeholder="选填，描述接口归属模块或注意事项"
            />
          </div>
        </div>
      </ModalDialog>

      {/* Delete / Deactivate Confirm */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="停用接口权限资源"
        description={
          deleteTarget
            ? `确认停用权限资源「${deleteTarget.resourceName} (${deleteTarget.resourceCode})」？停用后将暂停对该资源的授权引用。`
            : undefined
        }
        confirmLabel="确认停用"
        danger
        loading={toggleStatusMut.isPending}
        onConfirm={() => {
          if (!deleteTarget) return;
          toggleStatusMut.mutate({ id: deleteTarget.id, status: "DISABLED" });
        }}
      />
    </div>
  );
}
