import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Bot, ChevronDown, ChevronUp, RefreshCw, Sparkles } from "lucide-react";
import { fetchTodayAiBriefing, type DailyBriefingActionCard } from "@saas-basics/core-sdk/api/ai";
import { Button, StatusBadge, SurfaceCard, cn } from "@saas-basics/ui";

export function dispatchOpenAiCopilot(prompt?: string) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("tianshu:open-ai-copilot", { detail: { prompt } }));
}

function getTodayCollapseKey() {
  const d = new Date();
  return `tianshu-briefing-collapsed-${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function readInitialCollapsed(): boolean {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem(getTodayCollapseKey()) === "1";
  } catch {
    return false;
  }
}

function priorityMeta(priority: string): { label: string; tone: "danger" | "warning" | "primary" } {
  const p = (priority || "").toUpperCase();
  if (p === "URGENT") return { label: "紧急优先", tone: "danger" };
  if (p === "HIGH") return { label: "高优关注", tone: "warning" };
  return { label: "推荐行动", tone: "primary" };
}

function metricToneClass(tone?: string) {
  switch (tone) {
    case "amber":
      return "text-amber-600 dark:text-amber-400";
    case "emerald":
      return "text-emerald-600 dark:text-emerald-400";
    case "violet":
      return "text-indigo-600 dark:text-indigo-400";
    case "blue":
      return "text-brand-text";
    default:
      return "text-fg";
  }
}

export function DailyAiBriefingCard({ className }: { className?: string }) {
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState<boolean>(readInitialCollapsed);

  const briefingQuery = useQuery({
    queryKey: ["ai", "briefing", "today"],
    queryFn: fetchTodayAiBriefing,
    staleTime: 120_000,
    retry: false
  });

  const data = briefingQuery.data;
  if (!data) return null;

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(getTodayCollapseKey(), next ? "1" : "0");
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handleAction = (card: DailyBriefingActionCard) => {
    if (card.routePath) {
      navigate(card.routePath);
    } else if (card.aiPrompt) {
      dispatchOpenAiCopilot(card.aiPrompt);
    }
  };

  if (collapsed) {
    return (
      <SurfaceCard
        padding="sm"
        className={cn(
          "border-brand-border/60 bg-gradient-to-r from-brand-soft/40 via-surface to-indigo-500/[0.04]",
          className
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-brand to-indigo-500 text-white">
              <Sparkles className="h-3.5 w-3.5" />
            </span>
            <span className="text-xs font-semibold text-fg shrink-0">今日 AI 行动简报</span>
            <StatusBadge tone="primary">{data.roleLabel}</StatusBadge>
            <span className="truncate text-xs text-fg-secondary">{data.executiveSummary}</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              variant="soft"
              size="xs"
              onClick={() => dispatchOpenAiCopilot("汇总今日核心经营指标、待办审批与优先推进事项")}
            >
              <Bot className="h-3 w-3" />
              问 AI
            </Button>
            <Button variant="outline" size="xs" onClick={toggleCollapsed}>
              <ChevronDown className="h-3.5 w-3.5" />
              展开
            </Button>
          </div>
        </div>
      </SurfaceCard>
    );
  }

  return (
    <SurfaceCard
      padding="md"
      className={cn(
        "relative overflow-hidden border-brand-border/70 bg-gradient-to-br from-brand-soft/45 via-surface to-indigo-500/[0.04]",
        className
      )}
    >
      <div className="flex flex-col gap-3.5">
        {/* Top header */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand to-indigo-500 text-white shadow-xs">
              <Sparkles className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[14px] font-semibold text-fg">
                  {data.greeting} · 今日 AI 行动简报
                </h2>
                <StatusBadge tone="primary">{data.roleLabel}</StatusBadge>
                <StatusBadge tone={data.engineMode === "LIVE_LLM" ? "success" : "neutral"} dot>
                  {data.engineMode === "LIVE_LLM" ? "大模型实时研判" : "实时业务引擎"}
                </StatusBadge>
              </div>
              <p className="mt-1 text-[12.5px] leading-relaxed text-fg-secondary">
                {data.executiveSummary}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              variant="outline"
              size="xs"
              loading={briefingQuery.isFetching}
              onClick={() => void briefingQuery.refetch()}
            >
              <RefreshCw className="h-3 w-3" />
              刷新
            </Button>
            <Button
              variant="primary"
              size="xs"
              onClick={() => dispatchOpenAiCopilot("汇总今日核心经营指标、待办审批与优先推进事项")}
            >
              <Bot className="h-3.5 w-3.5" />
              呼出 AI 助手
            </Button>
            <Button variant="ghost" size="xs" title="收起为单行摘要条" onClick={toggleCollapsed}>
              <ChevronUp className="h-3.5 w-3.5" />
              收起
            </Button>
          </div>
        </div>

        {/* Metrics strip */}
        {data.metrics.length > 0 && (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {data.metrics.slice(0, 4).map((m) => (
              <div
                key={m.key}
                className="rounded-xl border border-line-subtle bg-surface/85 px-3 py-2 backdrop-blur-xs"
              >
                <div className="text-[11px] text-fg-muted">{m.label}</div>
                <div className={cn("mt-0.5 text-[15px] font-bold tabular-nums", metricToneClass(m.tone))}>
                  {m.value}
                </div>
                {m.subText && (
                  <div className="mt-0.5 truncate text-[11px] text-fg-muted">{m.subText}</div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Prioritized actionable cards */}
        {data.actionCards.length > 0 && (
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
            {data.actionCards.slice(0, 3).map((card) => {
              const pMeta = priorityMeta(card.priority);
              return (
                <div
                  key={card.id}
                  className="flex flex-col justify-between gap-2.5 rounded-xl border border-line-subtle bg-surface/90 p-3 transition-colors hover:border-brand-border"
                >
                  <div>
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[11px] font-medium text-fg-muted">{card.category}</span>
                      <StatusBadge tone={pMeta.tone}>{pMeta.label}</StatusBadge>
                    </div>
                    <div className="mt-1.5 text-[13px] font-semibold text-fg leading-snug">
                      {card.title}
                    </div>
                    <p className="mt-1 text-[11.5px] leading-relaxed text-fg-muted line-clamp-2">
                      {card.reason}
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-line-subtle/60">
                    <button
                      type="button"
                      onClick={() => handleAction(card)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-brand-text hover:underline cursor-pointer"
                    >
                      <span>{card.primaryActionLabel}</span>
                      <ArrowRight className="h-3 w-3" />
                    </button>
                    {card.aiPrompt && (
                      <button
                        type="button"
                        onClick={() => dispatchOpenAiCopilot(card.aiPrompt)}
                        className="inline-flex items-center gap-1 rounded-full bg-brand-soft/80 px-2 py-0.5 text-[11px] font-medium text-brand-text hover:bg-brand-soft cursor-pointer"
                      >
                        <Sparkles className="h-2.5 w-2.5" />
                        AI 拆解
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </SurfaceCard>
  );
}
