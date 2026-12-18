import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Calendar, Coins, FileText, KeyRound, Send } from "lucide-react";
import { toast } from "sonner";
import { extractApiErrorMessage, queryKeys } from "@saas-basics/core-sdk";
import {
  startWorkflowInstance,
  type FormFieldConfig,
  type ProcessDefinitionRow,
  type ProcessInstanceRow
} from "@saas-basics/core-sdk/api/workflow";
import { Button, EmptyState, Input, ModalDialog, Select, StatusBadge, Textarea, cn } from "@saas-basics/ui";
import { getCategoryMeta, parseFormSchema } from "./workflowGraph";

export interface WorkflowApplyModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  definition: ProcessDefinitionRow | null;
  /** Optional catalog of definitions so the modal can pick a template when `definition` is null */
  definitions?: ProcessDefinitionRow[];
  onSuccess?: (created: ProcessInstanceRow) => void;
}

function renderTemplateIcon(iconName?: string) {
  switch (iconName) {
    case "Calendar":
      return <Calendar className="h-4 w-4" />;
    case "Money":
      return <Coins className="h-4 w-4" />;
    case "Key":
      return <KeyRound className="h-4 w-4" />;
    default:
      return <FileText className="h-4 w-4" />;
  }
}

const FALLBACK_FIELDS: FormFieldConfig[] = [
  {
    fieldCode: "reason",
    fieldName: "申请事由与说明",
    fieldType: "TEXTAREA",
    required: true,
    placeholder: "请详细填写申请事项、背景与审批依据"
  }
];

export function WorkflowApplyModal({
  open,
  onOpenChange,
  definition,
  definitions = [],
  onSuccess
}: WorkflowApplyModalProps) {
  const qc = useQueryClient();

  const publishedDefinitions = useMemo(
    () => definitions.filter((d) => d.status === "PUBLISHED"),
    [definitions]
  );

  const [selectedDefId, setSelectedDefId] = useState<string>("");
  const [title, setTitle] = useState("");
  const [values, setValues] = useState<Record<string, string>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Sync active definition ID when modal opens
  useEffect(() => {
    if (!open) return;
    if (definition) {
      setSelectedDefId(String(definition.id));
    } else if (publishedDefinitions.length > 0) {
      setSelectedDefId(String(publishedDefinitions[0].id));
    } else {
      setSelectedDefId("");
    }
  }, [open, definition, publishedDefinitions]);

  const activeDefinition = useMemo<ProcessDefinitionRow | null>(() => {
    if (definition) return definition;
    if (!selectedDefId) return null;
    return publishedDefinitions.find((d) => String(d.id) === selectedDefId) ?? null;
  }, [definition, publishedDefinitions, selectedDefId]);

  const formFields = useMemo<FormFieldConfig[]>(() => {
    if (!activeDefinition) return [];
    const parsed = parseFormSchema(activeDefinition.formSchemaJson);
    return parsed.length > 0 ? parsed : FALLBACK_FIELDS;
  }, [activeDefinition]);

  // Reset form values whenever activeDefinition changes while open
  useEffect(() => {
    if (!open || !activeDefinition) return;
    setTitle(`申请: ${activeDefinition.processName}`);
    setFieldErrors({});
    const initial: Record<string, string> = {};
    for (const field of formFields) {
      if (field.defaultValue !== undefined && field.defaultValue !== null) {
        initial[field.fieldCode] = String(field.defaultValue);
      } else {
        initial[field.fieldCode] = "";
      }
    }
    setValues(initial);
  }, [open, activeDefinition, formFields]);

  const startMutation = useMutation({
    mutationFn: startWorkflowInstance,
    onSuccess: (created) => {
      toast.success(`审批单「${created.instanceNo}」已成功发起并进入流转`);
      void qc.invalidateQueries({ queryKey: queryKeys.workflow.all });
      onOpenChange(false);
      onSuccess?.(created);
    },
    onError: (err) => {
      toast.error(extractApiErrorMessage(err, "发起审批申请失败"));
    }
  });

  const handleSubmit = () => {
    if (!activeDefinition) {
      toast.warning("请先选择可用的流程模板");
      return;
    }

    const errors: Record<string, string> = {};
    if (!title.trim()) {
      errors.__title = "请填写审批单标题";
    }

    const payloadValues: Record<string, unknown> = {};
    for (const field of formFields) {
      const raw = (values[field.fieldCode] ?? "").trim();
      if (field.required && raw === "") {
        errors[field.fieldCode] = `请填写${field.fieldName}`;
        continue;
      }

      if (field.fieldType === "NUMBER") {
        if (raw !== "") {
          const num = Number(raw);
          if (Number.isNaN(num)) {
            errors[field.fieldCode] = `${field.fieldName}须为有效数字`;
          } else {
            payloadValues[field.fieldCode] = num;
          }
        } else {
          payloadValues[field.fieldCode] = 0;
        }
      } else {
        payloadValues[field.fieldCode] = raw;
      }
    }

    setFieldErrors(errors);
    const firstErr = Object.values(errors)[0];
    if (firstErr) {
      toast.warning(firstErr);
      return;
    }

    startMutation.mutate({
      definitionId: activeDefinition.id,
      title: title.trim(),
      formDataJson: JSON.stringify(payloadValues)
    });
  };

  const categoryMeta = getCategoryMeta(activeDefinition?.category);

  return (
    <ModalDialog
      open={open}
      onOpenChange={onOpenChange}
      maxWidth="660px"
      title={activeDefinition ? `发起审批 · ${activeDefinition.processName}` : "发起新审批流程"}
      description="根据流程模板自动生成动态申请单，提交后实时触发 Flowable 引擎路由"
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={startMutation.isPending}>
            取消
          </Button>
          <Button
            variant="primary"
            disabled={!activeDefinition}
            loading={startMutation.isPending}
            onClick={handleSubmit}
          >
            <Send className="h-3.5 w-3.5" />
            提交审批申请
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {/* Template Selector when opened without a locked definition */}
        {!definition && (
          <div>
            <label className="mb-1 block text-xs font-medium text-fg-secondary">
              选择审批流程模板 <span className="text-danger">*</span>
            </label>
            {publishedDefinitions.length > 0 ? (
              <Select
                value={selectedDefId}
                onValueChange={setSelectedDefId}
                placeholder="请选择已发布的流程模板"
                options={publishedDefinitions.map((d) => ({
                  value: String(d.id),
                  label: `${d.processName} (${d.processCode})`
                }))}
              />
            ) : (
              <EmptyState
                title="暂无已发布的流程模板"
                description="请先在「流程模板管理」中创建并发布至少一个审批流程模板。"
                className="py-6"
              />
            )}
          </div>
        )}

        {activeDefinition && (
          <>
            {/* Template Info Banner */}
            <div className="flex items-start gap-3 rounded-xl border border-line bg-surface-subtle/80 p-3.5">
              <div
                style={{ backgroundColor: activeDefinition.color || "#1677ff" }}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white shadow-xs"
              >
                {renderTemplateIcon(activeDefinition.icon)}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[13.5px] font-semibold text-fg">
                    {activeDefinition.processName}
                  </span>
                  <StatusBadge tone={categoryMeta.tone}>{categoryMeta.label}</StatusBadge>
                  <StatusBadge tone="neutral">v{activeDefinition.version}.0</StatusBadge>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-fg-muted">
                  {activeDefinition.description || "请按企业规范如实填写以下审批单数据，提交后自动流转至对应审批环节。"}
                </p>
              </div>
            </div>

            {/* Process Title */}
            <div>
              <label className="mb-1 block text-xs font-medium text-fg-secondary">
                审批单标题 <span className="text-danger">*</span>
              </label>
              <Input
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (fieldErrors.__title) {
                    setFieldErrors((prev) => {
                      const next = { ...prev };
                      delete next.__title;
                      return next;
                    });
                  }
                }}
                placeholder="请输入直观明了的单据标题"
                className={cn(fieldErrors.__title && "border-danger focus:border-danger")}
              />
              {fieldErrors.__title && (
                <div className="mt-1 text-[11.5px] text-danger">{fieldErrors.__title}</div>
              )}
            </div>

            {/* Dynamic Form Fields Grid */}
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              {formFields.map((field) => {
                const value = values[field.fieldCode] ?? "";
                const errorText = fieldErrors[field.fieldCode];
                const handleChange = (nextVal: string) => {
                  setValues((prev) => ({ ...prev, [field.fieldCode]: nextVal }));
                  if (errorText) {
                    setFieldErrors((prev) => {
                      const next = { ...prev };
                      delete next[field.fieldCode];
                      return next;
                    });
                  }
                };

                return (
                  <div
                    key={field.fieldCode}
                    className={cn(field.fieldType === "TEXTAREA" && "sm:col-span-2")}
                  >
                    <label className="mb-1 block text-xs font-medium text-fg-secondary">
                      {field.fieldName}
                      {field.required && <span className="ml-0.5 text-danger">*</span>}
                    </label>

                    {field.fieldType === "TEXTAREA" ? (
                      <Textarea
                        rows={3}
                        value={value}
                        onChange={(e) => handleChange(e.target.value)}
                        placeholder={field.placeholder || `请详细填写${field.fieldName}`}
                        className={cn(errorText && "border-danger focus:border-danger")}
                      />
                    ) : field.fieldType === "NUMBER" ? (
                      <Input
                        type="number"
                        step="any"
                        value={value}
                        onChange={(e) => handleChange(e.target.value)}
                        placeholder={field.placeholder || `请输入${field.fieldName}`}
                        className={cn(errorText && "border-danger focus:border-danger")}
                      />
                    ) : field.fieldType === "DATE" ? (
                      <Input
                        type="date"
                        value={value}
                        onChange={(e) => handleChange(e.target.value)}
                        className={cn(errorText && "border-danger focus:border-danger")}
                      />
                    ) : field.fieldType === "SELECT" ? (
                      (() => {
                        const selectOptions = Array.from(
                          new Set((field.options ?? []).map((opt) => opt.trim()).filter(Boolean))
                        );
                        return (
                          <Select
                            value={value || undefined}
                            onValueChange={handleChange}
                            placeholder={field.placeholder || `请选择${field.fieldName}`}
                            options={
                              selectOptions.length > 0
                                ? selectOptions.map((opt) => ({ value: opt, label: opt }))
                                : [{ value: "默认选项", label: "默认选项" }]
                            }
                            className={cn(errorText && "border-danger")}
                          />
                        );
                      })()
                    ) : (
                      <Input
                        value={value}
                        onChange={(e) => handleChange(e.target.value)}
                        placeholder={field.placeholder || `请输入${field.fieldName}`}
                        className={cn(errorText && "border-danger focus:border-danger")}
                      />
                    )}

                    {errorText && <div className="mt-1 text-[11.5px] text-danger">{errorText}</div>}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </ModalDialog>
  );
}
