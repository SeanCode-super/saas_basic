import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import type { EChartsOption } from "echarts";
import { toast } from "sonner";
import {
  ArrowUpRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Cpu,
  ImagePlus,
  Loader2,
  Mic,
  MicOff,
  Send,
  Settings,
  Sparkles,
  Square,
  Trash2,
  Wrench,
  X,
  XCircle,
  Zap
} from "lucide-react";
import {
  fetchAiEngineStatus,
  fetchNl2SqlSuggestedPrompts,
  fetchPublicAiModels,
  type AiEngineStatus,
  type CopilotActionItem,
  type CopilotChartPayload,
  type CopilotToolTrace,
  type KnowledgeCitation
} from "@saas-basics/core-sdk/api/ai";
import { sessionSignal } from "@/app/workspaceSession";
import { renderSafeMarkdown } from "@saas-basics/core-sdk/utils";
import { Button, WorkspaceDrawer, cn } from "@saas-basics/ui";
import { useEChart } from "@/app/useEChart";
import { useAuthStore } from "../../stores/auth";

interface VoiceInput {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: () => void;
  onend: () => void;
  onerror: () => void;
  onresult: (event: { results: SpeechRecognitionResultList }) => void;
  start(): void;
  stop(): void;
}
type VoiceWindow = Window & {
  SpeechRecognition?: new () => VoiceInput;
  webkitSpeechRecognition?: new () => VoiceInput;
};

interface ChatMessageItem {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  timestamp: string;
  imagePreview?: string;
  engineMode?: string;
  toolTraces?: CopilotToolTrace[];
  citations?: KnowledgeCitation[];
  chart?: CopilotChartPayload;
  actions?: CopilotActionItem[];
}

interface ModelOption {
  id: string;
  name: string;
  vendor: string;
  contextWindow?: string;
  status?: string;
  isDefault?: boolean;
  hasApiKey?: boolean;
}

const FALLBACK_MODELS: ModelOption[] = [
  { id: "deepseek-chat", name: "DeepSeek-V3 (通用旗舰)", vendor: "DeepSeek", hasApiKey: false },
  { id: "deepseek-reasoner", name: "DeepSeek-R1 (深度思考)", vendor: "DeepSeek", hasApiKey: false },
  { id: "gpt-4o-mini", name: "OpenAI GPT-4o Mini (极速)", vendor: "OpenAI", hasApiKey: false },
  { id: "qwen-max", name: "通义千问 Qwen-Max", vendor: "Alibaba", hasApiKey: false }
];

const FALLBACK_PROMPTS = [
  "汇总今日核心经营指标与异常波动分析",
  "梳理当前待我审批的业务单据优先级",
  "按业务模块统计操作审计频次分布",
  "基于企业知识库生成一份标准化业务汇报提纲"
];

function createWelcomeMessage(): ChatMessageItem {
  return {
    id: `welcome_${Date.now()}`,
    role: "assistant",
    content:
      "您好，我是 **天枢 AI 经营助手 (AI-Native 2.0)**。\n\n我已直连平台实时业务工具、ChatBI 数据分析与企业 RAG 知识库，支持**语音输入**、**粘贴/上传截图识图**、**直出可视化图表**与**一键业务联动**。请在下方提问或点选常用场景。",
    timestamp: new Date().toLocaleTimeString()
  };
}

function CopilotInlineChart({ chart }: { chart: CopilotChartPayload }) {
  const option = useMemo<EChartsOption | null>(() => {
    if (!chart.rows || chart.rows.length === 0 || !chart.chartXAxis || !chart.chartSeriesField) {
      return null;
    }
    const categories = chart.rows.slice(0, 12).map((r) => String(r[chart.chartXAxis!] ?? "-"));
    const values = chart.rows.slice(0, 12).map((r) => Number(r[chart.chartSeriesField!] ?? 0));
    const seriesLabel = chart.columnLabels?.[chart.chartSeriesField] || chart.chartSeriesField;

    if (chart.recommendedChartType === "PIE") {
      return {
        tooltip: { trigger: "item" },
        series: [
          {
            name: seriesLabel,
            type: "pie",
            radius: ["38%", "68%"],
            label: { fontSize: 11 },
            data: categories.map((name, i) => ({ name, value: values[i] }))
          }
        ]
      };
    }

    return {
      tooltip: { trigger: "axis" },
      grid: { top: 18, left: 46, right: 14, bottom: 38 },
      xAxis: {
        type: "category",
        data: categories,
        axisLabel: { fontSize: 10, rotate: categories.length > 5 ? 20 : 0 }
      },
      yAxis: { type: "value", axisLabel: { fontSize: 10 } },
      series: [
        {
          name: seriesLabel,
          type: chart.recommendedChartType === "LINE" ? "line" : "bar",
          smooth: true,
          barMaxWidth: 22,
          itemStyle: { color: "#1677ff", borderRadius: [4, 4, 0, 0] },
          data: values
        }
      ]
    };
  }, [chart]);

  const ref = useEChart(option);
  if (!option) return null;

  return (
    <div className="mt-2 rounded-xl border border-line bg-surface p-2.5">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-fg">
          <BarChart3 className="h-3.5 w-3.5 text-brand" />
          {chart.chartTitle || "实时可视化分析"}
        </span>
        <span className="text-[10.5px] text-fg-muted">共 {chart.rowCount} 条</span>
      </div>
      <div ref={ref} className="h-[190px] w-full" />
    </div>
  );
}

export interface AiAssistantDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialPrompt?: string | null;
  onInitialPromptConsumed?: () => void;
}

export function AiAssistantDrawer({
  open,
  onOpenChange,
  initialPrompt,
  onInitialPromptConsumed
}: AiAssistantDrawerProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const authToken = useAuthStore((s) => s.token);
  const currentUser = useAuthStore((s) => s.currentUser);

  const [models, setModels] = useState<ModelOption[]>(FALLBACK_MODELS);
  const [selectedModel, setSelectedModel] = useState("deepseek-chat");
  const [engineStatus, setEngineStatus] = useState<AiEngineStatus | null>(null);
  const [suggestedPrompts, setSuggestedPrompts] = useState<string[]>(FALLBACK_PROMPTS);
  const [messages, setMessages] = useState<ChatMessageItem[]>(() => [createWelcomeMessage()]);
  const [inputPrompt, setInputPrompt] = useState("");
  const [loading, setLoading] = useState(false);

  const [enableTools, setEnableTools] = useState(true);
  const [enableRag, setEnableRag] = useState(true);
  const [expandedToolsMsgIds, setExpandedToolsMsgIds] = useState<Record<string, boolean>>({});
  const [activeCitationKey, setActiveCitationKey] = useState<string | null>(null);
  const [executingActionKey, setExecutingActionKey] = useState<string | null>(null);

  // Voice & Vision composer state
  const [recording, setRecording] = useState(false);
  const [attachedImage, setAttachedImage] = useState<{ base64: string; mimeType: string; name: string } | null>(null);

  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<VoiceInput | null>(null);

  const pageTitle = typeof document !== "undefined" ? document.title.replace(/\s*\|\s*天枢.*$/, "") : "";

  const currentModelMeta = useMemo(
    () => models.find((m) => m.id === selectedModel) || models[0],
    [models, selectedModel]
  );

  const scrollToBottom = useCallback(() => {
    window.requestAnimationFrame(() => {
      const el = chatScrollRef.current;
      if (el) el.scrollTop = el.scrollHeight;
    });
  }, []);

  const loadDynamicData = useCallback(async () => {
    const [modelList, status, prompts] = await Promise.all([
      fetchPublicAiModels().catch(() => []),
      fetchAiEngineStatus().catch(() => null),
      fetchNl2SqlSuggestedPrompts().catch(() => [])
    ]);
    if (Array.isArray(modelList) && modelList.length > 0) {
      setModels(modelList);
      setSelectedModel((prev) => {
        if (modelList.some((m) => m.id === prev)) return prev;
        const defaultOne = modelList.find((m) => m.isDefault);
        return defaultOne ? defaultOne.id : modelList[0].id;
      });
    }
    if (status) setEngineStatus(status);
    if (Array.isArray(prompts) && prompts.length > 0) {
      setSuggestedPrompts(prompts.slice(0, 6));
    }
  }, []);

  useEffect(() => {
    if (open) {
      void loadDynamicData();
      scrollToBottom();
    }
  }, [open, loadDynamicData, scrollToBottom]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      try {
        recognitionRef.current?.stop?.();
      } catch {
        // ignore
      }
    };
  }, []);

  const goTo = useCallback(
    (path: string) => {
      onOpenChange(false);
      navigate(path);
    },
    [navigate, onOpenChange]
  );

  const clearChat = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setLoading(false);
    setAttachedImage(null);
    setActiveCitationKey(null);
    setMessages([
      {
        id: `cleared_${Date.now()}`,
        role: "assistant",
        content: "对话历史已清空。请随时输入业务问题、使用语音说话或粘贴业务截图！",
        timestamp: new Date().toLocaleTimeString()
      }
    ]);
  }, []);

  const copyContent = useCallback((text: string) => {
    if (navigator.clipboard) {
      void navigator.clipboard.writeText(text);
    }
    toast.success("已复制到剪贴板");
  }, []);

  const stopGeneration = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
  }, []);

  const handleToggleVoice = useCallback(() => {
    if (recording) {
      try {
        recognitionRef.current?.stop?.();
      } catch {
        // ignore
      }
      setRecording(false);
      return;
    }
    const SpeechRec = (window as VoiceWindow).SpeechRecognition || (window as VoiceWindow).webkitSpeechRecognition;
    if (!SpeechRec) {
      toast.info("当前浏览器不支持实时语音识别，推荐使用 Chrome / Edge 或直接文字输入");
      return;
    }
    try {
      const rec = new SpeechRec();
      rec.lang = "zh-CN";
      rec.continuous = false;
      rec.interimResults = true;
      rec.onstart = () => setRecording(true);
      rec.onresult = (event) => {
        let transcript = "";
        for (let i = 0; i < event.results.length; i += 1) {
          transcript += event.results[i][0]?.transcript || "";
        }
        if (transcript.trim()) {
          setInputPrompt(transcript.trim());
        }
      };
      rec.onerror = () => {
        setRecording(false);
        toast.warning("语音识别未捕获到有效声音，请重试");
      };
      rec.onend = () => setRecording(false);
      recognitionRef.current = rec;
      rec.start();
    } catch {
      setRecording(false);
      toast.warning("麦克风启动失败，请检查浏览器麦克风权限");
    }
  }, [recording]);

  const readImageFile = useCallback((file: File) => {
    if (!file.type.startsWith("image/")) {
      toast.warning("请选择 PNG / JPG / WebP 格式图片");
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      toast.warning("图片大小请控制在 6MB 以内");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      setAttachedImage({ base64: dataUrl, mimeType: file.type, name: file.name || "粘贴图片.png" });
      toast.success("已附带业务截图，发送即可触发 AI 视觉解析");
    };
    reader.readAsDataURL(file);
  }, []);

  const handleActionClick = useCallback(
    async (action: CopilotActionItem, actionKey: string) => {
      if (action.type === "NAVIGATE" && action.routePath) {
        goTo(action.routePath);
        return;
      }
      if (action.type === "EXECUTE_RE_AGENT_PLAN" && action.payload?.planId) {
        setExecutingActionKey(actionKey);
        try {
          const { planId, resolvedOpportunityId, opportunityId } = action.payload;
          const rawActions: { actionId: string; toolType: string; selected?: boolean; params?: Record<string, unknown> }[] =
            Array.isArray(action.payload.actions) ? action.payload.actions : [];
          const actions = rawActions.map((a) => ({
            actionId: a.actionId,
            toolType: a.toolType,
            selected: a.selected === true,
            params: a.params ?? {}
          }));
          const selected = actions.filter((a) => a.selected);
          if (!selected.length) throw new Error("没有勾选可执行的动作，请重新核对计划");
          const { executeAdvisorAgent } = await import("@saas-basics/plugin-real-estate/api");
          const result = await executeAdvisorAgent({ planId, opportunityId: resolvedOpportunityId ?? opportunityId, actions });
          if (
            String(result?.planId) !== String(planId) ||
            result.failedCount !== 0 ||
            result.succeededCount !== selected.length ||
            !selected.every((a) => result.receipts?.some((r) =>
              r.actionId === a.actionId && r.toolType === a.toolType && r.status === "SUCCESS"
            ))
          ) {
            throw new Error("未收到完整的执行回执，请到顾问工作台核对执行记录");
          }
          toast.success(result.summary || `已完成 ${result.succeededCount} 项动作`);
        } catch (e) {
          toast.error((e instanceof Error && e.message) || "执行动作失败，请前往业务工作台核对");
        } finally {
          setExecutingActionKey(null);
        }
      }
    },
    [goTo]
  );

  const handleSend = useCallback(
    async (overridePrompt?: string) => {
      const rawText = (overridePrompt ?? inputPrompt).trim();
      const imageSnap = overridePrompt ? null : attachedImage;
      const content = rawText || (imageSnap ? "请识别这张业务图片中的核心信息并给出下一步处理建议" : "");
      if (!content || loading) return;

      const userMsg: ChatMessageItem = {
        id: `user_${Date.now()}`,
        role: "user",
        content,
        imagePreview: imageSnap?.base64,
        timestamp: new Date().toLocaleTimeString()
      };
      const assistantMsgId = `ai_${Date.now() + 1}`;
      const assistantPlaceholder: ChatMessageItem = {
        id: assistantMsgId,
        role: "assistant",
        content: "",
        timestamp: new Date().toLocaleTimeString(),
        toolTraces: [],
        citations: [],
        actions: []
      };

      const historyPayload = [...messages, userMsg]
        .filter((m) => m.role !== "system")
        .slice(-10)
        .map((m) => ({ role: m.role, content: m.content }));

      setMessages((prev) => [...prev, userMsg, assistantPlaceholder]);
      setInputPrompt("");
      if (!overridePrompt) setAttachedImage(null);
      setLoading(true);
      scrollToBottom();

      const controller = new AbortController();
      const session = sessionSignal();
      const cancel = () => controller.abort();
      session.addEventListener("abort", cancel, { once: true });
      abortRef.current = controller;

      const patchAssistant = (updater: (m: ChatMessageItem) => ChatMessageItem) => {
        setMessages((prev) => prev.map((m) => (m.id === assistantMsgId ? updater(m) : m)));
        scrollToBottom();
      };

      try {
        session.throwIfAborted();
        const token = authToken;
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        if (token) headers.Authorization = `Bearer ${token}`;

        const response = await fetch("/api/ai/chat/stream", {
          method: "POST",
          headers,
          signal: controller.signal,
          body: JSON.stringify({
            model: selectedModel,
            messages: historyPayload,
            stream: true,
            enableTools,
            enableRag,
            pageRoute: location.pathname,
            pageTitle,
            attachmentImageBase64: imageSnap?.base64,
            attachmentMimeType: imageSnap?.mimeType
          })
        });

        if (!response.ok || !response.body) {
          const fallbackRes = await fetch("/api/ai/copilot/ask", {
            method: "POST",
            headers,
            signal: controller.signal,
            body: JSON.stringify({
              model: selectedModel,
              messages: historyPayload,
              enableTools,
              enableRag,
              pageRoute: location.pathname,
              pageTitle
            })
          });
          const data = (await fallbackRes.json()) as { data?: Partial<ChatMessageItem> & { answer?: string }; message?: string };
          patchAssistant((m) => ({
            ...m,
            content: data?.data?.answer || data?.message || "请求失败，请稍后重试。",
            engineMode: data?.data?.engineMode,
            toolTraces: data?.data?.toolTraces || [],
            citations: data?.data?.citations || [],
            chart: data?.data?.chart,
            actions: data?.data?.actions || []
          }));
          return;
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let currentEvent = "delta";
        let done = false;

        while (!done) {
          const { value, done: readerDone } = await reader.read();
          done = readerDone;
          if (value) {
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop() ?? "";
            for (const rawLine of lines) {
              const line = rawLine.trimEnd();
              if (!line) {
                currentEvent = "delta";
                continue;
              }
              if (line.startsWith("event:")) {
                currentEvent = line.slice(6).trim();
                continue;
              }
              if (!line.startsWith("data:")) continue;
              const rawData = line.slice(5).trim();
              if (!rawData || rawData === "[DONE]") continue;
              try {
                const parsed = JSON.parse(rawData);
                if (currentEvent === "tool_call") {
                  patchAssistant((m) => ({
                    ...m,
                    toolTraces: [
                      ...(m.toolTraces || []),
                      {
                        toolCode: parsed.toolCode,
                        toolName: parsed.toolName,
                        success: true,
                        summary: "执行中…",
                        status: "RUNNING"
                      }
                    ]
                  }));
                } else if (currentEvent === "tool_result") {
                  patchAssistant((m) => {
                    const existing = [...(m.toolTraces || [])];
                    const idx = existing.findIndex(
                      (t) => t.toolCode === parsed.toolCode && t.status === "RUNNING"
                    );
                    const nextItem: CopilotToolTrace = {
                      toolCode: parsed.toolCode,
                      toolName: parsed.toolName,
                      success: Boolean(parsed.success),
                      summary: parsed.summary || "",
                      latencyMs: parsed.latencyMs,
                      status: "DONE"
                    };
                    if (idx >= 0) existing[idx] = nextItem;
                    else existing.push(nextItem);
                    return { ...m, toolTraces: existing };
                  });
                } else if (currentEvent === "citations" && Array.isArray(parsed)) {
                  patchAssistant((m) => ({ ...m, citations: parsed }));
                } else if (currentEvent === "chart") {
                  patchAssistant((m) => ({ ...m, chart: parsed }));
                } else if (currentEvent === "actions" && Array.isArray(parsed)) {
                  patchAssistant((m) => ({ ...m, actions: parsed }));
                } else if (currentEvent === "meta") {
                  patchAssistant((m) => ({ ...m, engineMode: parsed.engineMode }));
                } else if (currentEvent === "error") {
                  patchAssistant((m) => ({
                    ...m,
                    content: m.content + `\n\n[AI 提示: ${parsed.message || "处理异常"}]`
                  }));
                } else if (parsed.content) {
                  patchAssistant((m) => ({ ...m, content: m.content + parsed.content }));
                }
              } catch {
                // ignore partial SSE JSON
              }
            }
          }
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          patchAssistant((m) => ({ ...m, content: m.content + "\n\n[已手动停止生成]" }));
        } else {
          patchAssistant((m) => ({
            ...m,
            content: m.content + `\n\n[请求异常: ${err instanceof Error ? err.message : "网络中断"}]`
          }));
        }
      } finally {
        session.removeEventListener("abort", cancel);
        abortRef.current = null;
        setLoading(false);
        scrollToBottom();
      }
    },
    [
      attachedImage,
      authToken,
      enableRag,
      enableTools,
      inputPrompt,
      loading,
      location.pathname,
      messages,
      pageTitle,
      scrollToBottom,
      selectedModel
    ]
  );

  useEffect(() => {
    if (open && initialPrompt && !loading) {
      const promptToRun = initialPrompt;
      onInitialPromptConsumed?.();
      void handleSend(promptToRun);
    }
  }, [open, initialPrompt, loading, handleSend, onInitialPromptConsumed]);

  const hasLiveLlm = Boolean(engineStatus?.hasLiveModel || currentModelMeta?.hasApiKey);

  return (
    <WorkspaceDrawer
      open={open}
      onOpenChange={onOpenChange}
      width="620px"
      title={
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-brand to-indigo-500 text-white shadow-xs">
            <Cpu className="h-4 w-4" />
          </span>
          <span>天枢 AI 经营助手</span>
          <span className="rounded-md bg-brand-soft px-1.5 py-0.5 text-[10.5px] font-semibold text-brand-text">
            2.0
          </span>
        </div>
      }
      subtitle="业务 Tool-Calling · 实时 ECharts · RAG 溯源 · 语音与识图"
      className="[&>div:nth-child(2)]:!p-0"
    >
      <div className="flex h-full flex-col">
        {/* Top bar: Model selector + Engine health + Context */}
        <div className="flex flex-col gap-2 border-b border-line-subtle bg-surface-subtle/60 px-4 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <select
                aria-label="选择大模型"
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value)}
                className="h-7 max-w-[215px] rounded-md border border-line bg-surface px-2 text-xs text-fg focus:border-brand focus:outline-none"
              >
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => goTo("/system/ai-models")}
                title="模型网关与一键接入"
                className="flex h-7 w-7 items-center justify-center rounded-md border border-transparent text-fg-muted hover:border-line hover:bg-surface hover:text-fg cursor-pointer"
              >
                <Settings className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={clearChat}
                title="清空对话"
                className="flex h-7 w-7 items-center justify-center rounded-md border border-transparent text-fg-muted hover:border-line hover:bg-surface hover:text-danger cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-1.5 text-[11.5px]">
              {hasLiveLlm ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-0.5 font-medium text-emerald-700 dark:text-emerald-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  大模型已通电 · {engineStatus?.activeVendor || currentModelMeta?.vendor}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => goTo("/system/ai-models")}
                  className="inline-flex items-center gap-1 rounded-full bg-amber-500/12 px-2.5 py-0.5 font-medium text-amber-700 hover:bg-amber-500/20 dark:text-amber-300 cursor-pointer"
                >
                  <Zap className="h-3 w-3" />
                  业务工具引擎（一键接入大模型）
                </button>
              )}
            </div>
          </div>

          {/* Context & capability toggles */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-fg-muted">
            <span className="truncate">
              当前感知：<strong className="font-medium text-fg-secondary">{pageTitle || location.pathname}</strong>
              {engineStatus ? ` · ${engineStatus.registeredToolsCount} 个业务工具就绪` : ""}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setEnableTools((v) => !v)}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 transition-colors cursor-pointer",
                  enableTools
                    ? "border-brand-border bg-brand-soft text-brand-text font-medium"
                    : "border-line bg-surface text-fg-muted"
                )}
              >
                <Wrench className="h-2.5 w-2.5" />
                业务工具 {enableTools ? "开" : "关"}
              </button>
              <button
                type="button"
                onClick={() => setEnableRag((v) => !v)}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 transition-colors cursor-pointer",
                  enableRag
                    ? "border-brand-border bg-brand-soft text-brand-text font-medium"
                    : "border-line bg-surface text-fg-muted"
                )}
              >
                <BookOpen className="h-2.5 w-2.5" />
                知识库溯源 {enableRag ? "开" : "关"}
              </button>
            </div>
          </div>
        </div>

        {/* Dynamic quick prompts */}
        <div className="border-b border-line-subtle bg-surface px-4 py-2.5">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-fg-muted">
              <Sparkles className="h-3 w-3 text-brand" />
              智能场景直达
            </span>
            <div className="flex items-center gap-3 text-[11.5px]">
              <button
                type="button"
                onClick={() => goTo("/ai/data-copilot")}
                className="text-brand-text hover:underline cursor-pointer"
              >
                ChatBI 问数
              </button>
              <button
                type="button"
                onClick={() => goTo("/ai/knowledge")}
                className="text-brand-text hover:underline cursor-pointer"
              >
                企业知识库
              </button>
              <button
                type="button"
                onClick={() => goTo("/ai/agents")}
                className="text-brand-text hover:underline cursor-pointer"
              >
                智能体工坊
              </button>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {suggestedPrompts.slice(0, 4).map((p) => (
              <button
                key={p}
                type="button"
                disabled={loading}
                onClick={() => void handleSend(p)}
                className="rounded-full border border-line bg-surface-subtle px-2.5 py-1 text-[11.5px] text-fg-secondary transition-colors hover:border-brand-border hover:bg-brand-soft hover:text-brand-text cursor-pointer disabled:opacity-50"
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        {/* Chat message list */}
        <div ref={chatScrollRef} className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
          {messages.map((msg) => {
            const traces = msg.toolTraces || [];
            const citations = msg.citations || [];
            const actions = msg.actions || [];
            const toolsExpanded = expandedToolsMsgIds[msg.id] ?? traces.some((t) => t.status === "RUNNING");

            return (
              <div
                key={msg.id}
                className={cn("flex gap-2.5", msg.role === "user" && "flex-row-reverse")}
              >
                <div
                  className={cn(
                    "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold",
                    msg.role === "user"
                      ? "bg-brand text-brand-fg"
                      : "bg-indigo-500/15 text-indigo-600 dark:text-indigo-300"
                  )}
                >
                  {msg.role === "user" ? "ME" : "AI"}
                </div>

                <div className={cn("min-w-0 max-w-[88%] space-y-1.5", msg.role === "user" && "items-end")}>
                  <div
                    className={cn(
                      "flex items-center gap-2 text-[11px] text-fg-muted",
                      msg.role === "user" && "justify-end"
                    )}
                  >
                    <span className="font-medium text-fg-secondary">
                      {msg.role === "user"
                        ? currentUser?.nickname || "当前用户"
                        : msg.engineMode === "LIVE_LLM"
                          ? `${selectedModel} · 实时工具`
                          : "天枢 AI 2.0"}
                    </span>
                    <span className="tabular-nums">{msg.timestamp}</span>
                    {msg.role === "assistant" && msg.content && (
                      <button
                        type="button"
                        onClick={() => copyContent(msg.content)}
                        className="rounded p-0.5 text-fg-muted hover:bg-surface-hover hover:text-fg cursor-pointer"
                        title="复制回复"
                      >
                        <Copy className="h-3 w-3" />
                      </button>
                    )}
                  </div>

                  {/* Tool execution trace panel */}
                  {msg.role === "assistant" && traces.length > 0 && (
                    <div className="rounded-xl border border-line-subtle bg-surface px-2.5 py-2 text-[11.5px]">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedToolsMsgIds((prev) => ({ ...prev, [msg.id]: !toolsExpanded }))
                        }
                        className="flex w-full items-center justify-between gap-2 text-left font-medium text-fg-secondary cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <Wrench className="h-3 w-3 text-brand" />
                          已调度 {traces.length} 个实时业务工具
                        </span>
                        {toolsExpanded ? (
                          <ChevronDown className="h-3.5 w-3.5 text-fg-muted" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5 text-fg-muted" />
                        )}
                      </button>
                      {toolsExpanded && (
                        <div className="mt-2 space-y-1.5 border-t border-line-subtle pt-2">
                          {traces.map((t, idx) => (
                            <div key={`${t.toolCode}_${idx}`} className="flex items-start gap-1.5 text-[11px]">
                              {t.status === "RUNNING" ? (
                                <Loader2 className="mt-0.5 h-3 w-3 shrink-0 animate-spin text-brand" />
                              ) : t.success ? (
                                <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-emerald-500" />
                              ) : (
                                <XCircle className="mt-0.5 h-3 w-3 shrink-0 text-amber-500" />
                              )}
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-medium text-fg">{t.toolName}</span>
                                  {t.latencyMs !== undefined && (
                                    <span className="tabular-nums text-[10px] text-fg-muted">{t.latencyMs}ms</span>
                                  )}
                                </div>
                                {t.summary && <div className="text-fg-muted">{t.summary}</div>}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* User attached screenshot preview */}
                  {msg.imagePreview && (
                    <img
                      src={msg.imagePreview}
                      alt="业务截图"
                      className="max-h-40 rounded-lg border border-line object-contain"
                    />
                  )}

                  {/* Message bubble */}
                  <div
                    className={cn(
                      "rounded-xl px-3.5 py-2.5 text-[13px] leading-relaxed",
                      msg.role === "user"
                        ? "bg-brand text-brand-fg"
                        : "border border-line-subtle bg-surface-subtle text-fg prose prose-sm max-w-none dark:prose-invert"
                    )}
                    dangerouslySetInnerHTML={{
                      __html: renderSafeMarkdown(msg.content || (loading ? "正在调用业务工具并综合推理…" : ""))
                    }}
                  />

                  {/* Inline ECharts widget */}
                  {msg.role === "assistant" && msg.chart && <CopilotInlineChart chart={msg.chart} />}

                  {/* Clickable RAG Citations */}
                  {msg.role === "assistant" && citations.length > 0 && (
                    <div className="space-y-1.5 pt-0.5">
                      <div className="flex flex-wrap gap-1.5">
                        {citations.map((c) => {
                          const cKey = `${msg.id}_cite_${c.citationNo}`;
                          const active = activeCitationKey === cKey;
                          return (
                            <button
                              key={cKey}
                              type="button"
                              onClick={() => setActiveCitationKey(active ? null : cKey)}
                              className={cn(
                                "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] transition-colors cursor-pointer",
                                active
                                  ? "border-brand bg-brand-soft text-brand-text font-medium"
                                  : "border-line bg-surface text-fg-secondary hover:border-brand-border"
                              )}
                            >
                              <BookOpen className="h-2.5 w-2.5 text-brand" />
                              <span>
                                [{c.citationNo}] {c.docName}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                      {citations.map((c) => {
                        const cKey = `${msg.id}_cite_${c.citationNo}`;
                        if (activeCitationKey !== cKey) return null;
                        return (
                          <div
                            key={`${cKey}_box`}
                            className="rounded-lg border border-brand-border bg-brand-soft/40 p-2.5 text-[11.5px] leading-relaxed text-fg-secondary"
                          >
                            <div className="mb-1 flex items-center justify-between font-semibold text-fg">
                              <span>
                                原文溯源 [{c.citationNo}] · 《{c.docName}》
                              </span>
                              <button
                                type="button"
                                onClick={() => setActiveCitationKey(null)}
                                className="text-fg-muted hover:text-fg cursor-pointer"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </div>
                            <p className="whitespace-pre-wrap">{c.excerpt}</p>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Executable Action Buttons */}
                  {msg.role === "assistant" && actions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {actions.map((act, idx) => {
                        const aKey = `${msg.id}_act_${idx}`;
                        return (
                          <Button
                            key={aKey}
                            variant={act.type === "EXECUTE_RE_AGENT_PLAN" ? "primary" : "outline"}
                            size="xs"
                            loading={executingActionKey === aKey}
                            onClick={() => void handleActionClick(act, aKey)}
                          >
                            <span>{act.label}</span>
                            <ArrowUpRight className="h-3 w-3" />
                          </Button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {loading && (
            <div className="flex items-center gap-2 text-xs text-fg-muted">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-brand" />
              <span>AI 正在实时调度业务工具并流式生成…</span>
            </div>
          )}
        </div>

        {/* Multimodal input footer */}
        <div className="border-t border-line-subtle bg-surface p-3.5">
          {attachedImage && (
            <div className="mb-2 flex items-center justify-between gap-2 rounded-lg border border-brand-border bg-brand-soft/40 px-2.5 py-1.5">
              <div className="flex items-center gap-2 min-w-0">
                <img
                  src={attachedImage.base64}
                  alt={attachedImage.name}
                  className="h-9 w-9 rounded object-cover border border-line"
                />
                <div className="min-w-0">
                  <div className="truncate text-xs font-medium text-fg">{attachedImage.name}</div>
                  <div className="text-[10.5px] text-fg-muted">发送后将自动触发视觉识图结构化提取</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAttachedImage(null)}
                className="rounded p-1 text-fg-muted hover:bg-surface hover:text-danger cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <div className="rounded-xl border border-line bg-surface-subtle/60 p-2 focus-within:border-brand focus-within:bg-surface">
            <textarea
              value={inputPrompt}
              onChange={(e) => setInputPrompt(e.target.value)}
              rows={3}
              placeholder="输入业务问题、点麦克风说话，或直接 Ctrl+V 粘贴微信聊天截图/名片/票据（Enter 发送）..."
              onPaste={(e) => {
                const items = e.clipboardData?.items;
                if (!items) return;
                for (let i = 0; i < items.length; i += 1) {
                  if (items[i].type.startsWith("image/")) {
                    const file = items[i].getAsFile();
                    if (file) {
                      e.preventDefault();
                      readImageFile(file);
                      break;
                    }
                  }
                }
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              className="w-full resize-none bg-transparent text-[13px] text-fg placeholder:text-fg-muted focus:outline-none"
            />
            <div className="mt-1.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) readImageFile(file);
                    e.target.value = "";
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  title="上传业务图片/截图进行 AI 识别"
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-transparent px-2 text-xs text-fg-muted hover:border-line hover:bg-surface hover:text-fg cursor-pointer"
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                  <span>识图</span>
                </button>
                <button
                  type="button"
                  onClick={handleToggleVoice}
                  title="实时语音输入"
                  className={cn(
                    "inline-flex h-7 items-center gap-1 rounded-md border px-2 text-xs transition-colors cursor-pointer",
                    recording
                      ? "border-danger bg-danger-soft text-danger font-medium animate-pulse"
                      : "border-transparent text-fg-muted hover:border-line hover:bg-surface hover:text-fg"
                  )}
                >
                  {recording ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                  <span>{recording ? "聆听中…" : "语音"}</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                {loading && (
                  <Button variant="danger" size="xs" onClick={stopGeneration}>
                    <Square className="h-3 w-3" />
                    停止
                  </Button>
                )}
                <Button
                  variant="primary"
                  size="xs"
                  loading={loading}
                  disabled={!inputPrompt.trim() && !attachedImage}
                  onClick={() => void handleSend()}
                >
                  <Send className="h-3 w-3" />
                  发送提问
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </WorkspaceDrawer>
  );
}
