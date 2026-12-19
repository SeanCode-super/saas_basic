import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowRight,
  Database,
  Plus,
  Rocket,
  Sparkles,
  Trash2,
  Wand2
} from "lucide-react";
import {
  deleteAiModel,
  designAiApp,
  listAiModels,
  publishAiApp,
  type AiAppDesignResult,
  type DynamicFieldItem
} from "@saas-basics/core-sdk/api/codegen";
import { fetchPublicAiModels } from "@saas-basics/core-sdk/api/ai";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import {
  Button,
  Input,
  StatusBadge,
  SurfaceCard,
  Switch,
  Textarea
} from "@saas-basics/ui";
import { useAuthStore } from "@/stores/auth";

const PRESET_PROMPTS = [
  "帮我设计一个设备巡检管理应用，包含设备编号、设备名称、巡检人、隐患等级、整改状态、巡检时间",
  "设计一个企业固定资产领用台账，包含资产编码、资产名称、分类、领用人、部门、购置金额、状态",
  "设计一个供应商绩效评估台账，包含供应商名称、合作等级、交付准时率、质检评分、评估季度"
];

export function CodegenAiBuilderSection() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const canWrite = useAuthStore((s) => s.hasPermission("codegen:project:write"));

  const [prompt, setPrompt] = useState(searchParams.get("prompt") || "");
  const [selectedModel, setSelectedModel] = useState("deepseek-chat");
  const [design, setDesign] = useState<AiAppDesignResult | null>(null);
  const [seedMock, setSeedMock] = useState(true);

  const aiModelsQ = useQuery({
    queryKey: ["ai", "public-models"],
    queryFn: fetchPublicAiModels
  });

  const publishedQ = useQuery({
    queryKey: ["codegen", "ai-models"],
    queryFn: async () => (await listAiModels()).data ?? []
  });

  const designMut = useMutation({
    mutationFn: async (customPrompt?: string) => {
      const text = (customPrompt ?? prompt).trim();
      if (!text) throw new Error("请输入业务应用需求描述");
      const res = await designAiApp(text, selectedModel);
      return res.data;
    },
    onSuccess: (res) => {
      setDesign(res);
      toast.success(`AI 已完成「${res.modelName}」表结构与字段模型设计`);
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "AI 应用设计失败"))
  });

  const publishMut = useMutation({
    mutationFn: async () => {
      if (!design) throw new Error("请先执行 AI 建模设计");
      const res = await publishAiApp({
        modelCode: design.modelCode,
        modelName: design.modelName,
        tableName: design.tableName,
        category: design.category,
        icon: design.icon,
        description: design.description,
        fields: design.fields,
        seedSampleData: seedMock,
        seedMockData: seedMock,
        sampleData: design.sampleData
      });
      return res.data;
    },
    onSuccess: (model) => {
      toast.success(`动态应用「${model.modelName}」已物理建表并发布上线！`);
      void qc.invalidateQueries({ queryKey: ["codegen", "ai-models"] });
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "发布动态应用失败"))
  });

  const deleteMut = useMutation({
    mutationFn: (id: number) => deleteAiModel(id),
    onSuccess: () => {
      toast.success("已删除动态模型");
      void qc.invalidateQueries({ queryKey: ["codegen", "ai-models"] });
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "删除失败"))
  });

  // Auto-trigger design if navigated from CommandPalette with ?autoDesign=1
  useEffect(() => {
    const p = searchParams.get("prompt");
    const auto = searchParams.get("autoDesign");
    if (p && auto === "1" && !design && !designMut.isPending) {
      setPrompt(p);
      designMut.mutate(p);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const updateField = (idx: number, patch: Partial<DynamicFieldItem>) => {
    setDesign((prev) => {
      if (!prev) return prev;
      const fields = [...prev.fields];
      fields[idx] = { ...fields[idx], ...patch };
      return { ...prev, fields };
    });
  };

  const addEmptyField = () => {
    setDesign((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        fields: [
          ...prev.fields,
          {
            fieldCode: `field_${prev.fields.length + 1}`,
            fieldName: "新字段",
            columnType: "VARCHAR(128)",
            javaType: "String",
            componentType: "input",
            isRequired: false,
            isQuery: false,
            sortNo: prev.fields.length + 1
          }
        ]
      };
    });
  };

  const removeField = (idx: number) => {
    setDesign((prev) => {
      if (!prev) return prev;
      return { ...prev, fields: prev.fields.filter((_, i) => i !== idx) };
    });
  };

  return (
    <div className="space-y-4">
      <SurfaceCard className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-fg">
            <Wand2 className="h-4 w-4 text-brand" />
            AI 智能应用工坊（自然语言建表 · 零代码动态发布）
          </div>
          {canWrite && (
            <div className="flex items-center gap-2">
              <select
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value)}
                className="h-7 rounded-lg border border-line bg-surface px-2 text-xs text-fg"
              >
                {(aiModelsQ.data?.length
                  ? aiModelsQ.data
                  : [{ id: "deepseek-chat", name: "DeepSeek-V3" }]
                ).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
              <Button
                variant="primary"
                size="xs"
                loading={designMut.isPending}
                disabled={!prompt.trim()}
                onClick={() => designMut.mutate(undefined)}
              >
                <Sparkles className="h-3.5 w-3.5" />
                AI 智能建模
              </Button>
            </div>
          )}
        </div>

        <Textarea
          rows={3}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="用自然语言描述你想搭建的业务应用、字段与流转规则..."
        />

        {canWrite && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-fg-muted">快捷模板：</span>
            {PRESET_PROMPTS.map((tpl, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setPrompt(tpl);
                  designMut.mutate(tpl);
                }}
                className="rounded-full border border-line bg-surface-subtle px-2.5 py-0.5 text-[11px] text-fg-secondary hover:border-brand hover:bg-brand-soft hover:text-brand-text cursor-pointer"
              >
                {tpl.slice(0, 26)}…
              </button>
            ))}
          </div>
        )}
      </SurfaceCard>

      {design && (
        <SurfaceCard className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle pb-3">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-brand" />
              <span className="text-sm font-semibold text-fg">模型设计蓝图：{design.modelName}</span>
              <StatusBadge tone="primary">{design.tableName}</StatusBadge>
            </div>
            {canWrite && (
              <div className="flex items-center gap-3">
                <label className="inline-flex items-center gap-1.5 text-xs text-fg-secondary">
                  <Switch checked={seedMock} onCheckedChange={setSeedMock} />
                  发布后填充演示数据
                </label>
                <Button variant="outline" size="xs" onClick={addEmptyField}>
                  <Plus className="h-3.5 w-3.5" />
                  新增字段
                </Button>
                <Button
                  variant="primary"
                  size="xs"
                  loading={publishMut.isPending}
                  onClick={() => publishMut.mutate()}
                >
                  <Rocket className="h-3.5 w-3.5" />
                  一键建表并发布
                </Button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
            <label className="space-y-1">
              <span className="font-medium text-fg-secondary">应用编码 (modelCode)</span>
              <Input
                value={design.modelCode}
                onChange={(e) => setDesign({ ...design, modelCode: e.target.value })}
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-fg-secondary">应用名称</span>
              <Input
                value={design.modelName}
                onChange={(e) => setDesign({ ...design, modelName: e.target.value })}
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-fg-secondary">物理表名</span>
              <Input
                value={design.tableName}
                onChange={(e) => setDesign({ ...design, tableName: e.target.value })}
              />
            </label>
          </div>

          <div className="overflow-auto rounded-xl border border-line-subtle">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="bg-surface-subtle">
                <tr>
                  <th className="border-b border-line-subtle px-3 py-2 font-medium text-fg-secondary">字段编码</th>
                  <th className="border-b border-line-subtle px-3 py-2 font-medium text-fg-secondary">显示名称</th>
                  <th className="border-b border-line-subtle px-3 py-2 font-medium text-fg-secondary">数据库类型</th>
                  <th className="border-b border-line-subtle px-3 py-2 font-medium text-fg-secondary">表单控件</th>
                  <th className="border-b border-line-subtle px-3 py-2 font-medium text-fg-secondary">必填</th>
                  <th className="border-b border-line-subtle px-3 py-2 font-medium text-fg-secondary">检索</th>
                  <th className="border-b border-line-subtle px-3 py-2 text-right font-medium text-fg-secondary">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-subtle">
                {design.fields.map((f, idx) => (
                  <tr key={`${f.fieldCode}-${idx}`}>
                    <td className="px-2.5 py-1.5">
                      <Input
                        value={f.fieldCode}
                        onChange={(e) => updateField(idx, { fieldCode: e.target.value })}
                        className="h-7 font-mono text-xs"
                      />
                    </td>
                    <td className="px-2.5 py-1.5">
                      <Input
                        value={f.fieldName}
                        onChange={(e) => updateField(idx, { fieldName: e.target.value })}
                        className="h-7 text-xs"
                      />
                    </td>
                    <td className="px-2.5 py-1.5">
                      <Input
                        value={f.columnType}
                        onChange={(e) => updateField(idx, { columnType: e.target.value })}
                        className="h-7 font-mono text-xs"
                      />
                    </td>
                    <td className="px-2.5 py-1.5">
                      <select
                        value={f.componentType}
                        onChange={(e) =>
                          updateField(idx, { componentType: e.target.value as DynamicFieldItem["componentType"] })
                        }
                        className="h-7 rounded-md border border-line bg-surface px-1.5 text-xs"
                      >
                        <option value="input">单行文本</option>
                        <option value="textarea">多行文本</option>
                        <option value="number">数字金额</option>
                        <option value="select">下拉选择</option>
                        <option value="date">日期</option>
                        <option value="datetime">日期时间</option>
                      </select>
                    </td>
                    <td className="px-2.5 py-1.5">
                      <input
                        type="checkbox"
                        checked={f.isRequired}
                        onChange={(e) => updateField(idx, { isRequired: e.target.checked })}
                      />
                    </td>
                    <td className="px-2.5 py-1.5">
                      <input
                        type="checkbox"
                        checked={f.isQuery}
                        onChange={(e) => updateField(idx, { isQuery: e.target.checked })}
                      />
                    </td>
                    <td className="px-2.5 py-1.5 text-right">
                      {canWrite && (
                        <Button variant="ghost" size="iconSm" onClick={() => removeField(idx)}>
                          <Trash2 className="h-3.5 w-3.5 text-danger" />
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SurfaceCard>
      )}

      {/* Published dynamic apps */}
      <SurfaceCard className="space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold text-fg">
            已发布的 AI 动态应用 ({publishedQ.data?.length ?? 0})
          </span>
        </div>
        {(publishedQ.data ?? []).length === 0 ? (
          <div className="py-8 text-center text-xs text-fg-muted">
            尚未发布 AI 动态应用，请在上方输入业务描述体验一键生成
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {(publishedQ.data ?? []).map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between gap-2.5 rounded-xl border border-line-subtle bg-surface-subtle/50 p-3.5 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-fg">{item.modelName}</span>
                    <StatusBadge tone="success">{item.status || "ACTIVE"}</StatusBadge>
                  </div>
                  <div className="font-mono text-[11px] text-fg-muted">
                    {item.modelCode} · {item.tableName}
                  </div>
                  <p className="line-clamp-2 text-fg-secondary">{item.description || "动态零代码业务台账"}</p>
                </div>
                <div className="flex items-center justify-between pt-1">
                  <Button
                    variant="soft"
                    size="xs"
                    onClick={() => navigate(`/dynamic/${item.modelCode}`)}
                  >
                    进入应用
                    <ArrowRight className="h-3 w-3" />
                  </Button>
                  {canWrite && (
                    <Button
                      variant="ghost"
                      size="iconSm"
                      onClick={() => deleteMut.mutate(item.id)}
                      title="删除模型"
                    >
                      <Trash2 className="h-3.5 w-3.5 text-danger" />
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </SurfaceCard>
    </div>
  );
}
