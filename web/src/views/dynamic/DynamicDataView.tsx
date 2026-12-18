import { useMemo, useState } from "react";
import { useLocation, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { Columns3, Download, Pencil, Plus, RefreshCw, Sparkles, Trash2, Upload } from "lucide-react";
import {
  addModelField,
  batchImportDynamicRecords,
  createDynamicRecord,
  deleteDynamicRecord,
  fetchDynamicMeta,
  fetchDynamicPage,
  seedDynamicMock,
  updateDynamicRecord
} from "@saas-basics/core-sdk/api/codegen";
import { ExportDialog } from "@/components/platform/ExportDialog";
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
  const [fieldModalOpen, setFieldModalOpen] = useState(false);
  const [newField, setNewField] = useState({ fieldCode: "", fieldName: "", type: "input" });
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importJsonText, setImportJsonText] = useState("[]");
  const [exportOpen, setExportOpen] = useState(false);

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

  const addFieldMut = useMutation({
    mutationFn: () => {
      if (!metaQ.data?.id) throw new Error("模型尚未加载");
      return addModelField(metaQ.data.id, {
        fieldCode: newField.fieldCode.trim(),
        fieldName: newField.fieldName.trim(),
        type: newField.type
      });
    },
    onSuccess: () => {
      toast.success("新字段已动态追加并同步表结构");
      setFieldModalOpen(false);
      setNewField({ fieldCode: "", fieldName: "", type: "input" });
      void qc.invalidateQueries({ queryKey: ["dynamic", "meta", modelCode] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "追加字段失败"))
  });

  const importMut = useMutation({
    mutationFn: async () => {
      const parsed = JSON.parse(importJsonText);
      if (!Array.isArray(parsed)) throw new Error("请输入合法的 JSON 对象数组");
      return batchImportDynamicRecords(modelCode, parsed as Array<Record<string, unknown>>);
    },
    onSuccess: () => {
      toast.success("批量导入成功");
      setImportModalOpen(false);
      void qc.invalidateQueries({ queryKey: ["dynamic", "page", modelCode] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "批量导入失败"))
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
              <Button variant="outline" size="xs" onClick={() => setFieldModalOpen(true)}>
                <Columns3 className="h-3.5 w-3.5" />
                在线加字段
              </Button>
              <Button variant="outline" size="xs" onClick={() => setImportModalOpen(true)}>
                <Upload className="h-3.5 w-3.5" />
                批量导入
              </Button>
              <Button variant="outline" size="xs" onClick={() => setExportOpen(true)}>
                <Download className="h-3.5 w-3.5" />
                安全导出
              </Button>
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

      <ModalDialog
        open={fieldModalOpen}
        onOpenChange={setFieldModalOpen}
        title="在线动态扩展业务字段"
        footer={
          <>
            <Button variant="outline" onClick={() => setFieldModalOpen(false)}>取消</Button>
            <Button variant="primary" loading={addFieldMut.isPending} onClick={() => addFieldMut.mutate()}>
              确认追加
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <Input
            value={newField.fieldCode}
            onChange={(e) => setNewField({ ...newField, fieldCode: e.target.value })}
            placeholder="字段编码（英文下划线，如 remark_note）"
          />
          <Input
            value={newField.fieldName}
            onChange={(e) => setNewField({ ...newField, fieldName: e.target.value })}
            placeholder="字段中文名称（如 备注说明）"
          />
          <select
            value={newField.type}
            onChange={(e) => setNewField({ ...newField, type: e.target.value })}
            className="h-8 w-full rounded-lg border border-line bg-surface px-2.5 text-xs"
          >
            <option value="input">单行文本</option>
            <option value="textarea">多行文本</option>
            <option value="number">数字金额</option>
            <option value="date">日期</option>
          </select>
        </div>
      </ModalDialog>

      <ModalDialog
        open={importModalOpen}
        onOpenChange={setImportModalOpen}
        title="批量导入动态业务数据 (JSON 数组)"
        footer={
          <>
            <Button variant="outline" onClick={() => setImportModalOpen(false)}>取消</Button>
            <Button variant="primary" loading={importMut.isPending} onClick={() => importMut.mutate()}>
              执行导入
            </Button>
          </>
        }
      >
        <Textarea
          rows={8}
          value={importJsonText}
          onChange={(e) => setImportJsonText(e.target.value)}
          placeholder='[{"field_1": "示例值"}]'
        />
      </ModalDialog>

      <ExportDialog
        open={exportOpen}
        onOpenChange={setExportOpen}
        defaultTitle={metaQ.data?.modelName || modelCode}
        adHocColumns={fields.map((f) => f.fieldCode)}
        adHocColumnLabels={Object.fromEntries(fields.map((f) => [f.fieldCode, f.fieldName]))}
        adHocRows={pageQ.data?.records ?? []}
      />
    </ControlSurface>
  );
}
