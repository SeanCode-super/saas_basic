import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import {
  Copy,
  Cpu,
  Loader2,
  Send,
  Settings,
  Sparkles,
  Square,
  Trash2
} from "lucide-react";
import { fetchPublicAiModels } from "@saas-basics/core-sdk/api/ai";
import { renderSafeMarkdown } from "@saas-basics/core-sdk/utils";
import { Button, WorkspaceDrawer, cn } from "@saas-basics/ui";
import { useAuthStore } from "../../stores/auth";

interface ChatMessageItem {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  timestamp: string;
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

const QUICK_PROMPTS = [
  "汇总本月核心经营指标与异常波动分析",
  "梳理当前待我审批的业务单据优先级",
  "按行业维度分析 CRM 客户分布与转化漏斗",
  "基于企业知识库生成一份标准化业务汇报提纲"
];

function createWelcomeMessage(): ChatMessageItem {
  return {
    id: `welcome_${Date.now()}`,
    role: "assistant",
    content:
      "您好，我是 **天枢 AI 经营助手**。\n\n我可以协助您快速检索经营指标、分析客户转化、梳理审批待办，并基于企业知识库生成规范业务文案。请在下方直接提问或点选常用场景。",
    timestamp: new Date().toLocaleTimeString()
  };
}

export interface AiAssistantDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function AiAssistantDrawer({ open, onOpenChange }: AiAssistantDrawerProps) {
  const navigate = useNavigate();
  const authToken = useAuthStore((s) => s.token);
  const currentUser = useAuthStore((s) => s.currentUser);

  const [models, setModels] = useState<ModelOption[]>(FALLBACK_MODELS);
  const [selectedModel, setSelectedModel] = useState("deepseek-chat");
  const [messages, setMessages] = useState<ChatMessageItem[]>(() => [createWelcomeMessage()]);
  const [inputPrompt, setInputPrompt] = useState("");
  const [loading, setLoading] = useState(false);

  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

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

  const loadDynamicModels = useCallback(async () => {
    try {
      const list = await fetchPublicAiModels();
      if (Array.isArray(list) && list.length > 0) {
        setModels(list);
        setSelectedModel((prev) => {
          if (list.some((m) => m.id === prev)) return prev;
          const defaultOne = list.find((m) => m.isDefault);
          return defaultOne ? defaultOne.id : list[0].id;
        });
      }
    } catch {
      // keep fallback list
    }
  }, []);

  useEffect(() => {
    if (open) {
      void loadDynamicModels();
      scrollToBottom();
    }
  }, [open, loadDynamicModels, scrollToBottom]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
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
    setMessages([
      {
        id: `cleared_${Date.now()}`,
        role: "assistant",
        content: "对话历史已清空。请随时提出新的技术或业务问题！",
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

  const handleSend = useCallback(
    async (overridePrompt?: string) => {
      const content = (overridePrompt ?? inputPrompt).trim();
      if (!content || loading) return;

      const userMsg: ChatMessageItem = {
        id: `user_${Date.now()}`,
        role: "user",
        content,
        timestamp: new Date().toLocaleTimeString()
      };
      const assistantMsgId = `ai_${Date.now() + 1}`;
      const assistantPlaceholder: ChatMessageItem = {
        id: assistantMsgId,
        role: "assistant",
        content: "",
        timestamp: new Date().toLocaleTimeString()
      };

      const historyPayload = [...messages, userMsg]
        .filter((m) => m.role !== "system")
        .map((m) => ({ role: m.role, content: m.content }));

      setMessages((prev) => [...prev, userMsg, assistantPlaceholder]);
      setInputPrompt("");
      setLoading(true);
      scrollToBottom();

      const controller = new AbortController();
      abortRef.current = controller;

      const appendAssistant = (chunk: string) => {
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantMsgId ? { ...m, content: m.content + chunk } : m))
        );
        scrollToBottom();
      };

      const setAssistant = (fullText: string) => {
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantMsgId ? { ...m, content: fullText } : m))
        );
        scrollToBottom();
      };

      try {
        const token = authToken || (typeof localStorage !== "undefined" ? localStorage.getItem("sb-access-token") || "" : "");
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        if (token) headers.Authorization = `Bearer ${token}`;
        if (currentUser?.tenantCode) headers["X-Tenant-Code"] = currentUser.tenantCode;

        const response = await fetch("/api/ai/chat/stream", {
          method: "POST",
          headers,
          signal: controller.signal,
          body: JSON.stringify({
            model: selectedModel,
            messages: historyPayload,
            stream: true
          })
        });

        if (!response.ok || !response.body) {
          const fallbackRes = await fetch("/api/ai/chat", {
            method: "POST",
            headers,
            signal: controller.signal,
            body: JSON.stringify({
              model: selectedModel,
              messages: [{ role: "user", content }]
            })
          });
          const data = (await fallbackRes.json()) as { data?: { reply?: string }; message?: string };
          setAssistant(data?.data?.reply || data?.message || "请求失败，请稍后重试。");
          return;
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let done = false;

        while (!done) {
          const { value, done: readerDone } = await reader.read();
          done = readerDone;
          if (value) {
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop() ?? "";
            for (const line of lines) {
              if (!line.startsWith("data:")) continue;
              const rawData = line.slice(5).trim();
              if (!rawData || rawData === "[DONE]") continue;
              try {
                const parsed = JSON.parse(rawData) as { content?: string };
                if (parsed.content) {
                  appendAssistant(parsed.content);
                }
              } catch {
                // ignore partial SSE JSON chunks
              }
            }
          }
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          appendAssistant("\n\n[已手动停止生成]");
        } else {
          appendAssistant(`\n\n[请求异常: ${err instanceof Error ? err.message : "网络中断"}]`);
        }
      } finally {
        abortRef.current = null;
        setLoading(false);
        scrollToBottom();
      }
    },
    [authToken, currentUser?.tenantCode, inputPrompt, loading, messages, scrollToBottom, selectedModel]
  );

  return (
    <WorkspaceDrawer
      open={open}
      onOpenChange={onOpenChange}
      width="560px"
      title={
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-brand to-indigo-500 text-white shadow-xs">
            <Cpu className="h-4 w-4" />
          </span>
          <span>天枢 AI 经营助手</span>
        </div>
      }
      subtitle="全站实时经营问答 · 流式推理 · 知识库联动"
      className="[&>div:nth-child(2)]:!p-0"
    >
      <div className="flex h-full flex-col">
        {/* Model selector & status bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle bg-surface-subtle/60 px-4 py-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <select
              aria-label="选择大模型"
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              className="h-7 max-w-[230px] rounded-md border border-line bg-surface px-2 text-xs text-fg focus:border-brand focus:outline-none"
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
              title="前往模型与服务商配置网关"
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
          <div className="flex items-center gap-2 text-[11.5px]">
            {currentModelMeta?.hasApiKey ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 font-medium text-emerald-700 dark:text-emerald-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                已接入 {currentModelMeta.vendor}
              </span>
            ) : (
              <button
                type="button"
                onClick={() => goTo("/system/ai-models")}
                className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 font-medium text-amber-700 hover:bg-amber-500/20 dark:text-amber-300 cursor-pointer"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                演示模式（点击配置）
              </button>
            )}
          </div>
        </div>

        {/* Quick navigation & prompt strip */}
        <div className="border-b border-line-subtle bg-surface px-4 py-2.5">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-fg-muted">
              <Sparkles className="h-3 w-3 text-brand" />
              常用提问
            </span>
            <div className="flex items-center gap-3 text-[11.5px]">
              <button
                type="button"
                onClick={() => goTo("/ai/data-copilot")}
                className="text-brand-text hover:underline cursor-pointer"
              >
                AI 数据问答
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
                onClick={() => goTo("/file/download-center")}
                className="text-brand-text hover:underline cursor-pointer"
              >
                下载中心
              </button>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_PROMPTS.map((p) => (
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
          {messages.map((msg) => (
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
              <div className={cn("min-w-0 max-w-[85%] space-y-1", msg.role === "user" && "items-end")}>
                <div
                  className={cn(
                    "flex items-center gap-2 text-[11px] text-fg-muted",
                    msg.role === "user" && "justify-end"
                  )}
                >
                  <span className="font-medium text-fg-secondary">
                    {msg.role === "user" ? currentUser?.nickname || "当前管理员" : selectedModel}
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
                <div
                  className={cn(
                    "rounded-xl px-3.5 py-2.5 text-[13px] leading-relaxed",
                    msg.role === "user"
                      ? "bg-brand text-brand-fg"
                      : "border border-line-subtle bg-surface-subtle text-fg prose prose-sm max-w-none dark:prose-invert"
                  )}
                  dangerouslySetInnerHTML={{
                    __html: renderSafeMarkdown(msg.content || (loading ? "正在思考…" : ""))
                  }}
                />
              </div>
            </div>
          ))}

          {loading && (
            <div className="flex items-center gap-2 text-xs text-fg-muted">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-brand" />
              <span>AI 正在推理并流式生成回复…</span>
            </div>
          )}
        </div>

        {/* Input footer */}
        <div className="border-t border-line-subtle bg-surface p-3.5">
          <div className="rounded-xl border border-line bg-surface-subtle/60 p-2 focus-within:border-brand focus-within:bg-surface">
            <textarea
              value={inputPrompt}
              onChange={(e) => setInputPrompt(e.target.value)}
              rows={3}
              placeholder="请输入技术或业务咨询问题（按 Enter 发送，Shift+Enter 换行）..."
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              className="w-full resize-none bg-transparent text-[13px] text-fg placeholder:text-fg-muted focus:outline-none"
            />
            <div className="mt-1.5 flex items-center justify-between">
              <span className="text-[11px] text-fg-muted">Shift+Enter 换行 · 支持流式中断</span>
              <div className="flex items-center gap-2">
                {loading && (
                  <Button variant="danger" size="xs" onClick={stopGeneration}>
                    <Square className="h-3 w-3" />
                    停止生成
                  </Button>
                )}
                <Button
                  variant="primary"
                  size="xs"
                  loading={loading}
                  disabled={!inputPrompt.trim()}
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
