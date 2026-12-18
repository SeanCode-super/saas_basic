import { useMemo, useState } from "react";
import { useLocation, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { Pencil, Plus, RefreshCw, Sparkles, Trash2 } from "lucide-react";
import {
  createDynamicRecord,
  deleteDynamicRecord,
  fetchDynamicMeta,
  fetchDynamicPage,
  seedDynamicMock,
  updateDynamicRecord
} from "@saas-basics/core-sdk/api/codegen";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import {
  Button,
  ControlSurface,
  EmptyState,
  Input,
  ModalDialog,
  ProDataTable,
  StatusBadge,
  SurfaceCard,
  Textarea
} from "@saas-basics/ui";

export default function DynamicDataView() {
  const qc = useQueryClient();
  const params = useParams<{ modelCode?: string }>();
  const location = useLocation();
  const modelCode = useMemo(() => {
    if (params.modelCode) return params.modelCode;
    const parts = location.pathname.split("/dynamic/");
    return parts.length > 1 ? parts[1].split("/")[0] : "";
  }, [params.modelCode, location.pathname]);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [formData, setFormData] = useState<Record<string, string>>({});

  const metaQ = useQuery({
    queryKey: ["dynamic", "meta", modelCode],
    queryFn: async () => (await fetchDynamicMeta(modelCode)).data,
    enabled: Boolean(modelCode)
  });

  const pageQ = useQuery({
    queryKey: ["dynamic", "page", modelCode],
    queryFn: async () => (await fetchDynamicPage(modelCode, { pageNum: 1, pageSize: 50 })).data,
    enabled: Boolean(modelCode)
  });

  const fields = useMemo(() => metaQ.data?.fields ?? [], [metaQ.data]);

  const saveMut = useMutation({
    mutationFn: () =>
      editingId
        ? updateDynamicRecord(modelCode, { ...formData, id: editingId })
        : createDynamicRecord(modelCode, formData),
    onSuccess: () => {
      toast.success(editingId ? "动态记录已更新" : "动态记录已新增");
      setModalOpen(false);
      void qc.invalidateQueries({ queryKey: ["dynamic", "page", modelCode] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "保存动态记录失败"))
  });

  const deleteMut = useMutation({
    mutationFn: (id: number) => deleteDynamicRecord(modelCode, id),
    onSuccess: () => {
      toast.success("记录已删除");
      void qc.invalidateQueries({ queryKey: ["dynamic", "page", modelCode] });
    }
  });

  const seedMut = useMutation({
    mutationFn: () => seedDynamicMock(modelCode),
    onSuccess: () => {
      toast.success("已自动填充 5 条仿真业务数据");
      void qc.invalidateQueries({ queryKey: ["dynamic", "page", modelCode] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "填充仿真数据失败"))
  });

  const columns = useMemo<ColumnDef<Record<string, unknown>, unknown>[]>(() => {
    const dynamicCols: ColumnDef<Record<string, unknown>, unknown>[] = fields.slice(0, 7).map((f) => ({
      id: f.fieldCode,
      header: f.fieldName || f.fieldCode,
      cell: ({ row }) => {
        const val = row.original[f.fieldCode];
        return <span className="block max-w-[180px] truncate text-xs text-fg">{val == null ? "-" : String(val)}</span>;
      }
    }));

    dynamicCols.push({
      id: "ops",
      header: "操作",
      size: 104,
      meta: { align: "right" },
      cell: ({ row }) => {
        const id = Number(row.original.id);
        return (
          <div className="inline-flex gap-1">
            <Button
              variant="ghost"
              size="iconSm"
              onClick={() => {
                setEditingId(id);
                const init: Record<string, string> = {};
                fields.forEach((f) => {
                  const v = row.original[f.fieldCode];
                  init[f.fieldCode] = v == null ? "" : String(v);
                });
                setFormData(init);
                setModalOpen(true);
              }}
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button variant="ghost" size="iconSm" onClick={() => deleteMut.mutate(id)}>
              <Trash2 className="h-3.5 w-3.5 text-danger" />
            </Button>
          </div>
        );
      }
    });
    return dynamicCols;
  }, [fields, deleteMut]);

  if (!modelCode) {
    return (
      <ControlSurface title="无代码动态业务表">
        <SurfaceCard>
          <EmptyState title="未指定动态模型编码" description="请通过 AI 应用搭建器发布动态业务模型后访问 /dynamic/{modelCode}" />
        </SurfaceCard>
      </ControlSurface>
    );
  }

  return (
    <ControlSurface
      title={metaQ.data?.modelName || `动态模型 · ${modelCode}`}
      badge={<StatusBadge tone="primary">{modelCode}</StatusBadge>}
    >
      <SurfaceCard>
        <ProDataTable
          tableId={`dynamic-${modelCode}`}
          data={pageQ.data?.records ?? []}
          columns={columns}
          loading={metaQ.isLoading || pageQ.isLoading}
          toolbarRight={
            <>
              <Button variant="outline" size="xs" loading={seedMut.isPending} onClick={() => seedMut.mutate()}>
                <Sparkles className="h-3.5 w-3.5" />
                生成演示数据
              </Button>
              <Button variant="outline" size="xs" onClick={() => void pageQ.refetch()}>
                <RefreshCw className="h-3.5 w-3.5" />
                刷新
              </Button>
              <Button
                variant="primary"
                size="xs"
                onClick={() => {
                  setEditingId(null);
                  setFormData({});
                  setModalOpen(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                新增记录
              </Button>
            </>
          }
        />
      </SurfaceCard>

      <ModalDialog
        open={modalOpen}
        onOpenChange={setModalOpen}
        title={editingId ? "编辑动态记录" : `新增 ${metaQ.data?.modelName || "记录"}`}
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)}>取消</Button>
            <Button variant="primary" loading={saveMut.isPending} onClick={() => saveMut.mutate()}>保存</Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          {fields.map((f) => (
            <div key={f.fieldCode} className="flex flex-col gap-1">
              <label className="text-xs font-medium text-fg-secondary">{f.fieldName}</label>
              {f.componentType === "textarea" ? (
                <Textarea
                  rows={2}
                  value={formData[f.fieldCode] ?? ""}
                  onChange={(e) => setFormData({ ...formData, [f.fieldCode]: e.target.value })}
                />
              ) : (
                <Input
                  type={f.componentType === "number" ? "number" : f.componentType === "date" ? "date" : "text"}
                  value={formData[f.fieldCode] ?? ""}
                  onChange={(e) => setFormData({ ...formData, [f.fieldCode]: e.target.value })}
                />
              )}
            </div>
          ))}
        </div>
      </ModalDialog>
    </ControlSurface>
  );
}
