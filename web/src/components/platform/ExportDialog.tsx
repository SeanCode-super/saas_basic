import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, BookmarkPlus, Download, Lock, Send } from "lucide-react";
import {
  executeSyncExport,
  fetchExportDatasets,
  fetchExportTemplates,
  saveExportTemplate,
  submitAsyncExport,
  type ExportDatasetInfo,
  type ExportFieldSpec,
  type ExportTemplateRow
} from "@saas-basics/core-sdk/api/export";
import { Button, ModalDialog, Switch, cn } from "@saas-basics/ui";

export type ExportFormat = "XLSX" | "CSV" | "PDF" | "HTML_REPORT";

export interface ExportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sourceCode?: string;
  defaultTitle?: string;
  filters?: Record<string, unknown>;
  adHocColumns?: string[];
  adHocColumnLabels?: Record<string, string>;
  adHocRows?: Array<Record<string, unknown>>;
  insights?: string[];
  onExported?: (detail: { mode: "sync" | "async"; traceCode: string }) => void;
}

export function ExportDialog({
  open,
  onOpenChange,
  sourceCode = "",
  defaultTitle = "",
  filters,
  adHocColumns,
  adHocColumnLabels,
  adHocRows,
  insights,
  onExported
}: ExportDialogProps) {
  const navigate = useNavigate();

  const [loadingMeta, setLoadingMeta] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [datasets, setDatasets] = useState<ExportDatasetInfo[]>([]);
  const [templates, setTemplates] = useState<ExportTemplateRow[]>([]);
  const [selectedSourceCode, setSelectedSourceCode] = useState("");
  const [taskName, setTaskName] = useState("");
  const [exportFormat, setExportFormat] = useState<ExportFormat>("XLSX");
  const [deliveryMode, setDeliveryMode] = useState<"sync" | "async">("sync");
  const [includeWatermark, setIncludeWatermark] = useState(true);
  const [desensitizeEnabled, setDesensitizeEnabled] = useState(true);
  const [requireApproval, setRequireApproval] = useState(false);
  const [orderedFields, setOrderedFields] = useState<ExportFieldSpec[]>([]);
  const [checkedFieldCodes, setCheckedFieldCodes] = useState<string[]>([]);
  const [activeTemplateId, setActiveTemplateId] = useState<number | null>(null);
  const [newTemplateName, setNewTemplateName] = useState("");
  const [savingTemplate, setSavingTemplate] = useState(false);

  const isAdHocMode = useMemo(() => (adHocRows?.length ?? 0) > 0, [adHocRows]);

  const loadTemplatesForSource = useCallback(async (code: string) => {
    if (!code) {
      setTemplates([]);
      return;
    }
    try {
      const list = await fetchExportTemplates(code);
      setTemplates(Array.isArray(list) ? list : []);
    } catch {
      setTemplates([]);
    }
  }, []);

  const applyDataset = useCallback(
    (ds: ExportDatasetInfo | undefined) => {
      if (!ds) return;
      setOrderedFields([...ds.fields]);
      setCheckedFieldCodes(ds.fields.map((f) => f.fieldCode));
      setTaskName(defaultTitle || ds.sourceName);
      setActiveTemplateId(null);
      void loadTemplatesForSource(ds.sourceCode);
    },
    [defaultTitle, loadTemplatesForSource]
  );

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const bootstrap = async () => {
      setLoadingMeta(true);
      try {
        if (isAdHocMode) {
          const rows = adHocRows ?? [];
          const cols = adHocColumns?.length ? adHocColumns : Object.keys(rows[0] || {});
          const labels = adHocColumnLabels ?? {};
          setOrderedFields(
            cols.map((code) => ({
              fieldCode: code,
              fieldLabel: labels[code] || code,
              sensitive: /mobile|phone|email|id_card|bank_card/i.test(code),
              dataType: "VARCHAR"
            }))
          );
          setCheckedFieldCodes([...cols]);
          setTaskName(defaultTitle || "AI智能分析数据导出");
        } else {
          const list = await fetchExportDatasets();
          if (cancelled) return;
          setDatasets(list);
          const chosen =
            (sourceCode && list.find((d) => d.sourceCode === sourceCode)) || list[0];
          if (chosen) {
            setSelectedSourceCode(chosen.sourceCode);
            applyDataset(chosen);
          }
        }
      } catch (err) {
        if (!cancelled) {
          toast.error(err instanceof Error ? err.message : "加载导出配置失败");
        }
      } finally {
        if (!cancelled) setLoadingMeta(false);
      }
    };
    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [adHocColumnLabels, adHocColumns, adHocRows, applyDataset, defaultTitle, isAdHocMode, open, sourceCode]);

  const applyTemplate = (tplId: number | null) => {
    setActiveTemplateId(tplId);
    if (!tplId) return;
    const tpl = templates.find((t) => t.id === tplId);
    if (!tpl) return;
    setExportFormat((tpl.defaultFormat as ExportFormat) || "XLSX");
    setIncludeWatermark(tpl.includeWatermark);
    setDesensitizeEnabled(tpl.desensitizeEnabled);
    const validSet = new Set(tpl.fields);
    const prioritized = tpl.fields
      .map((code) => orderedFields.find((f) => f.fieldCode === code))
      .filter((f): f is ExportFieldSpec => Boolean(f));
    const remaining = orderedFields.filter((f) => !validSet.has(f.fieldCode));
    setOrderedFields([...prioritized, ...remaining]);
    setCheckedFieldCodes(prioritized.map((f) => f.fieldCode));
    toast.success(`已套用模板「${tpl.templateName}」`);
  };

  const moveField = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= orderedFields.length) return;
    const next = [...orderedFields];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    setOrderedFields(next);
  };

  const toggleField = (code: string) => {
    setCheckedFieldCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const handleSaveTemplate = async () => {
    if (!selectedSourceCode || checkedFieldCodes.length === 0) {
      toast.warning("请先选择数据源和导出字段");
      return;
    }
    const tplName = newTemplateName.trim();
    if (!tplName) {
      toast.warning("请输入要保存的模板名称");
      return;
    }
    setSavingTemplate(true);
    try {
      const selectedOrdered = orderedFields
        .filter((f) => checkedFieldCodes.includes(f.fieldCode))
        .map((f) => f.fieldCode);
      const saved = await saveExportTemplate({
        templateName: tplName,
        sourceCode: selectedSourceCode,
        fields: selectedOrdered,
        defaultFormat: exportFormat,
        includeWatermark,
        desensitizeEnabled
      });
      setTemplates((prev) => [saved, ...prev]);
      setActiveTemplateId(saved.id);
      setNewTemplateName("");
      toast.success(`导出模板「${saved.templateName}」已保存`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "模板保存失败");
    } finally {
      setSavingTemplate(false);
    }
  };

  const handleExecuteExport = async () => {
    const selectedOrdered = orderedFields
      .filter((f) => checkedFieldCodes.includes(f.fieldCode))
      .map((f) => f.fieldCode);
    if (selectedOrdered.length === 0) {
      toast.warning("请至少保留 1 个导出字段");
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        taskName: taskName.trim() || "企业数据导出",
        sourceType: isAdHocMode ? ("AD_HOC" as const) : ("DATASET" as const),
        sourceCode: isAdHocMode ? "nl2sql_result" : selectedSourceCode,
        exportFormat,
        selectedFields: selectedOrdered,
        filters: filters ?? {},
        adHocColumns: isAdHocMode ? selectedOrdered : undefined,
        adHocColumnLabels: isAdHocMode ? adHocColumnLabels : undefined,
        adHocRows: isAdHocMode ? adHocRows : undefined,
        insights: insights ?? [],
        includeWatermark,
        desensitizeEnabled,
        async: deliveryMode === "async" || requireApproval,
        requireApproval
      };

      if (deliveryMode === "sync" && !requireApproval) {
        const res = await executeSyncExport(payload);
        toast.success(`导出成功（追溯码 ${res.traceCode}）`);
        onExported?.({ mode: "sync", traceCode: res.traceCode });
        onOpenChange(false);
      } else {
        const task = await submitAsyncExport(payload);
        const isApproval = task.status === "PENDING_APPROVAL";
        toast.success(
          isApproval
            ? `敏感导出任务已提交风控审批（${task.traceCode}），审批放行后自动生成`
            : `异步导出任务已入队（${task.traceCode}），完成后将存入下载中心`
        );
        onExported?.({ mode: "async", traceCode: task.traceCode });
        onOpenChange(false);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "导出任务执行失败");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onOpenChange={onOpenChange}
      maxWidth="760px"
      title="企业级安全数据导出与报告中心"
      description="支持字段自由裁剪排序、敏感字段脱敏、防泄密水印与同步/异步下载中心归档"
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              onOpenChange(false);
              navigate("/file/download-center");
            }}
          >
            前往下载中心
          </Button>
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => onOpenChange(false)}>
              取消
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={submitting}
              disabled={loadingMeta || checkedFieldCodes.length === 0}
              onClick={() => void handleExecuteExport()}
            >
              {deliveryMode === "sync" && !requireApproval ? (
                <>
                  <Download className="h-3.5 w-3.5" />
                  立即导出 ({checkedFieldCodes.length} 列)
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" />
                  提交异步导出任务
                </>
              )}
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4 text-xs">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {!isAdHocMode && (
            <label className="space-y-1">
              <span className="font-medium text-fg-secondary">数据源实体</span>
              <select
                value={selectedSourceCode}
                disabled={Boolean(sourceCode)}
                onChange={(e) => {
                  const code = e.target.value;
                  setSelectedSourceCode(code);
                  applyDataset(datasets.find((d) => d.sourceCode === code));
                }}
                className="h-8 w-full rounded-lg border border-line bg-surface px-2.5 text-xs text-fg focus:border-brand focus:outline-none disabled:opacity-60"
              >
                {datasets.map((ds) => (
                  <option key={ds.sourceCode} value={ds.sourceCode}>
                    {ds.sourceName} ({ds.sourceCode})
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="space-y-1">
            <span className="font-medium text-fg-secondary">导出文件名 / 任务标题</span>
            <input
              value={taskName}
              onChange={(e) => setTaskName(e.target.value)}
              placeholder="输入导出任务名称"
              className="h-8 w-full rounded-lg border border-line bg-surface px-2.5 text-xs text-fg focus:border-brand focus:outline-none"
            />
          </label>
        </div>

        {/* Format & delivery */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <span className="font-medium text-fg-secondary">导出格式</span>
            <div className="grid grid-cols-4 gap-1 rounded-lg border border-line-subtle bg-surface-subtle p-1">
              {(["XLSX", "CSV", "PDF", "HTML_REPORT"] as ExportFormat[]).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => setExportFormat(fmt)}
                  className={cn(
                    "rounded-md py-1 text-[11px] font-medium cursor-pointer transition-colors",
                    exportFormat === fmt ? "bg-surface text-brand-text shadow-2xs" : "text-fg-muted hover:text-fg"
                  )}
                >
                  {fmt === "HTML_REPORT" ? "分析报告" : fmt}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1">
            <span className="font-medium text-fg-secondary">执行方式</span>
            <div className="grid grid-cols-2 gap-1 rounded-lg border border-line-subtle bg-surface-subtle p-1">
              <button
                type="button"
                onClick={() => setDeliveryMode("sync")}
                className={cn(
                  "rounded-md py-1 text-[11px] font-medium cursor-pointer transition-colors",
                  deliveryMode === "sync" ? "bg-surface text-brand-text shadow-2xs" : "text-fg-muted hover:text-fg"
                )}
              >
                同步直下（小批量）
              </button>
              <button
                type="button"
                onClick={() => setDeliveryMode("async")}
                className={cn(
                  "rounded-md py-1 text-[11px] font-medium cursor-pointer transition-colors",
                  deliveryMode === "async" ? "bg-surface text-brand-text shadow-2xs" : "text-fg-muted hover:text-fg"
                )}
              >
                异步入队（大数据量）
              </button>
            </div>
          </div>
        </div>

        {/* Security switches */}
        <div className="flex flex-wrap items-center gap-5 rounded-xl border border-line-subtle bg-surface-subtle/60 px-3.5 py-2.5">
          <label className="inline-flex items-center gap-2">
            <Switch checked={desensitizeEnabled} onCheckedChange={setDesensitizeEnabled} />
            <span className="text-fg">敏感字段自动脱敏</span>
          </label>
          <label className="inline-flex items-center gap-2">
            <Switch checked={includeWatermark} onCheckedChange={setIncludeWatermark} />
            <span className="text-fg">嵌入防泄密水印</span>
          </label>
          <label className="inline-flex items-center gap-2">
            <Switch checked={requireApproval} onCheckedChange={setRequireApproval} />
            <span className="text-fg">走风控审批放行</span>
          </label>
        </div>

        {/* Templates */}
        {!isAdHocMode && (
          <div className="flex flex-wrap items-center gap-2">
            {templates.length > 0 && (
              <select
                value={activeTemplateId ?? ""}
                onChange={(e) => applyTemplate(e.target.value ? Number(e.target.value) : null)}
                className="h-7 rounded-lg border border-line bg-surface px-2 text-xs text-fg"
              >
                <option value="">套用已保存导出模板…</option>
                {templates.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.templateName} ({tpl.fields.length}列)
                  </option>
                ))}
              </select>
            )}
            <div className="ml-auto flex items-center gap-1.5">
              <input
                value={newTemplateName}
                onChange={(e) => setNewTemplateName(e.target.value)}
                placeholder="另存当前列配置为模板..."
                className="h-7 w-44 rounded-lg border border-line bg-surface px-2 text-xs text-fg focus:border-brand focus:outline-none"
              />
              <Button variant="secondary" size="xs" loading={savingTemplate} onClick={() => void handleSaveTemplate()}>
                <BookmarkPlus className="h-3 w-3" />
                存为模板
              </Button>
            </div>
          </div>
        )}

        {/* Ordered field selection */}
        <div className="rounded-xl border border-line-subtle overflow-hidden">
          <div className="flex items-center justify-between border-b border-line-subtle bg-surface-subtle/60 px-3 py-2">
            <span className="font-medium text-fg">
              导出字段裁剪与排序（已选 {checkedFieldCodes.length}/{orderedFields.length}）
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCheckedFieldCodes(orderedFields.map((f) => f.fieldCode))}
                className="text-brand-text hover:underline cursor-pointer"
              >
                全选
              </button>
              <button
                type="button"
                onClick={() => setCheckedFieldCodes([])}
                className="text-fg-muted hover:text-fg cursor-pointer"
              >
                清空
              </button>
            </div>
          </div>
          <div className="max-h-56 divide-y divide-line-subtle overflow-y-auto">
            {loadingMeta && orderedFields.length === 0 ? (
              <div className="sb-delayed-loading py-8 text-center text-fg-muted">加载导出元数据中...</div>
            ) : orderedFields.length === 0 ? (
              <div className="py-8 text-center text-fg-muted">暂无可导出字段</div>
            ) : (
              orderedFields.map((field, idx) => {
                const checked = checkedFieldCodes.includes(field.fieldCode);
                return (
                  <div
                    key={field.fieldCode}
                    className="flex items-center justify-between gap-2 px-3 py-1.5 hover:bg-surface-hover/50"
                  >
                    <label className="flex flex-1 items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleField(field.fieldCode)}
                        className="rounded border-line text-brand focus:ring-brand"
                      />
                      <span className="font-medium text-fg">{field.fieldLabel}</span>
                      <span className="font-mono text-[11px] text-fg-muted">{field.fieldCode}</span>
                      {field.sensitive && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300">
                          <Lock className="h-2.5 w-2.5" />
                          敏感
                        </span>
                      )}
                    </label>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveField(idx, -1)}
                        className="rounded p-1 text-fg-muted hover:bg-surface-hover hover:text-fg disabled:opacity-30 cursor-pointer"
                        title="上移"
                      >
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === orderedFields.length - 1}
                        onClick={() => moveField(idx, 1)}
                        className="rounded p-1 text-fg-muted hover:bg-surface-hover hover:text-fg disabled:opacity-30 cursor-pointer"
                        title="下移"
                      >
                        <ArrowDown className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </ModalDialog>
  );
}
