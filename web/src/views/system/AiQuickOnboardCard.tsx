import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, KeyRound, Sparkles, Wrench, Zap } from "lucide-react";
import { toast } from "sonner";
import { extractApiErrorMessage, queryKeys } from "@saas-basics/core-sdk";
import {
  fetchAiEngineStatus,
  quickOnboardAiModel,
  type QuickOnboardResult
} from "@saas-basics/core-sdk/api/ai";
import { Button, Input, StatusBadge, SurfaceCard, cn } from "@saas-basics/ui";

const QUICK_VENDORS = [
  { code: "deepseek", name: "DeepSeek", defaultModel: "deepseek-chat", models: ["deepseek-chat", "deepseek-reasoner"], baseUrl: "https://api.deepseek.com", hint: "性价比首选，中文推理极强 (sk-...)" },
  { code: "qwen", name: "通义千问 (百炼)", defaultModel: "qwen-max", models: ["qwen-max", "qwen-plus", "qwen-vl-max"], baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1", hint: "支持对话 + Qwen-VL 识图 + 语音转写" },
  { code: "gemini", name: "Google Gemini", defaultModel: "gemini-2.5-flash", models: ["gemini-2.5-flash", "gemini-2.5-pro"], baseUrl: "https://generativelanguage.googleapis.com", hint: "原生多模态，长上下文与识图表现优异" },
  { code: "openai", name: "OpenAI", defaultModel: "gpt-4o-mini", models: ["gpt-4o-mini", "gpt-4o"], baseUrl: "https://api.openai.com/v1", hint: "GPT-4o 系列（对话 + 视觉识图）" },
  { code: "zhipu", name: "智谱 GLM", defaultModel: "glm-4-plus", models: ["glm-4-plus", "glm-4-flash"], baseUrl: "https://open.bigmodel.cn/api/paas/v4", hint: "国内直连低延迟，支持免费档 glm-4-flash" },
  { code: "moonshot", name: "Moonshot Kimi", defaultModel: "moonshot-v1-32k", models: ["moonshot-v1-32k", "moonshot-v1-128k"], baseUrl: "https://api.moonshot.cn/v1", hint: "擅长长文档审单与政策解读" }
];

export function AiQuickOnboardCard({ canWrite }: { canWrite: boolean }) {
  const qc = useQueryClient();
  const [selectedCode, setSelectedCode] = useState("deepseek");
  const [modelId, setModelId] = useState("deepseek-chat");
  const [apiKey, setApiKey] = useState("");
  const [customBaseUrl, setCustomBaseUrl] = useState("");
  const [lastResult, setLastResult] = useState<QuickOnboardResult | null>(null);

  const statusQuery = useQuery({
    queryKey: ["ai", "engine", "status"],
    queryFn: fetchAiEngineStatus,
    staleTime: 30_000
  });

  const activeVendor = QUICK_VENDORS.find((v) => v.code === selectedCode) || QUICK_VENDORS[0];

  const onboardMut = useMutation({
    mutationFn: () =>
      quickOnboardAiModel({
        providerCode: selectedCode,
        apiKey: apiKey.trim(),
        baseUrl: customBaseUrl.trim() || undefined,
        modelId: modelId.trim() || activeVendor.defaultModel,
        setAsDefault: true
      }),
    onSuccess: (res) => {
      setLastResult(res);
      setApiKey("");
      void qc.invalidateQueries({ queryKey: ["ai", "engine", "status"] });
      void qc.invalidateQueries({ queryKey: queryKeys.ai.all });
      if (res.connected) {
        toast.success(`已接通 ${res.providerCode} (${res.modelId})，延迟 ${res.latencyMs}ms，全站 AI 已切换至真实大模型！`);
      } else {
        toast.warning(`已保存凭据，但连通测试返回：${res.message}`);
      }
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "一键接入大模型失败"))
  });

  const status = statusQuery.data;

  return (
    <SurfaceCard
      padding="md"
      className="border-brand-border/70 bg-gradient-to-br from-brand-soft/35 via-surface to-emerald-500/[0.03]"
    >
      <div className="flex flex-col gap-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand text-white">
              <Zap className="h-4 w-4" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-[13.5px] font-semibold text-fg">AI 引擎通电状态 & 一键接入大模型</h3>
                {status?.hasLiveModel ? (
                  <StatusBadge tone="success" dot>
                    真实大模型已通电 · {status.activeModelName}
                  </StatusBadge>
                ) : (
                  <StatusBadge tone="warning" dot>
                    当前为业务工具 + 语义引擎模式（填入任意 Key 即激活大模型）
                  </StatusBadge>
                )}
              </div>
              <p className="text-[11.5px] text-fg-muted">
                已注册 {status?.registeredToolsCount ?? 0} 个受控业务工具 · {status?.knowledgeBaseCount ?? 0} 个知识库 ·{" "}
                {status?.liveModelsCount ?? 0}/{status?.configuredModelsCount ?? 0} 个模型具备实时凭据
              </p>
            </div>
          </div>

          {status && status.registeredTools.length > 0 && (
            <div className="flex flex-wrap items-center gap-1 text-[11px] text-fg-muted">
              <Wrench className="h-3 w-3 text-brand" />
              <span>工具已通全站 Copilot / Agent / 移动端</span>
            </div>
          )}
        </div>

        {canWrite && (
          <div className="flex flex-col gap-2.5 rounded-xl border border-line-subtle bg-surface/90 p-3">
            <div className="flex flex-wrap gap-1.5">
              {QUICK_VENDORS.map((v) => (
                <button
                  key={v.code}
                  type="button"
                  onClick={() => {
                    setSelectedCode(v.code);
                    setModelId(v.defaultModel);
                    setCustomBaseUrl("");
                  }}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition-colors cursor-pointer",
                    selectedCode === v.code
                      ? "border-brand bg-brand-soft font-semibold text-brand-text"
                      : "border-line bg-surface-subtle text-fg-secondary hover:border-brand-border"
                  )}
                >
                  <Sparkles className="h-3 w-3" />
                  {v.name}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-2 md:grid-cols-[180px_minmax(0,1fr)_220px_auto] items-center">
              <select
                aria-label="默认推理模型"
                value={modelId}
                onChange={(e) => setModelId(e.target.value)}
                className="h-9 rounded-lg border border-line bg-surface px-2.5 text-xs text-fg focus:border-brand focus:outline-none"
              >
                {activeVendor.models.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>

              <Input
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={`粘贴 ${activeVendor.name} API Key（AES-256 Vault 加密保存）`}
                leadingIcon={<KeyRound className="h-3.5 w-3.5 text-fg-muted" />}
              />

              <Input
                value={customBaseUrl}
                onChange={(e) => setCustomBaseUrl(e.target.value)}
                placeholder={`可选代理地址 (默认 ${activeVendor.baseUrl.replace(/^https?:\/\//, "")})`}
              />

              <Button
                variant="primary"
                size="sm"
                loading={onboardMut.isPending}
                disabled={!apiKey.trim()}
                onClick={() => onboardMut.mutate()}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                保存并测试连通
              </Button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-fg-muted">
              <span>{activeVendor.hint}</span>
              {lastResult && (
                <span className={lastResult.connected ? "text-emerald-600 font-medium" : "text-amber-600 font-medium"}>
                  {lastResult.connected
                    ? `✓ 连通成功 (${lastResult.modelId} · ${lastResult.latencyMs}ms)`
                    : `⚠ ${lastResult.message}`}
                </span>
              )}
            </div>
          </div>
        )}
      </div>
    </SurfaceCard>
  );
}
