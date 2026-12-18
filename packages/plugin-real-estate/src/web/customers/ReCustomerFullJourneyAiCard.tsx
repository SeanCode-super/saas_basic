import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Copy, RefreshCw } from "lucide-react";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import { Button, StatusBadge, SurfaceCard, cn } from "@saas-basics/ui";
import {
  analyzeCustomerFullJourney,
  type CustomerFullJourneyAnalysisResponse
} from "../../api";
import { copyTextWithToast } from "./_shared";

export interface ReCustomerFullJourneyAiCardProps {
  opportunityId: number;
}

function statusCardClass(s: string) {
  if (s === "HEALTHY") return "border-emerald-200 bg-emerald-50/70";
  if (s === "RISK") return "border-red-200 bg-red-50/70";
  if (s === "WARNING") return "border-amber-200 bg-amber-50/70";
  return "border-line bg-surface-subtle";
}

function statusDotClass(s: string) {
  if (s === "HEALTHY") return "bg-emerald-500";
  if (s === "RISK") return "bg-red-500";
  if (s === "WARNING") return "bg-amber-500";
  return "bg-slate-400";
}

function formatAiSourceLabel(raw?: string | null): string {
  const s = String(raw || "").trim();
  if (!s) return "平台 AI 研判";
  if (s.includes("STANDARD_RULE_ENGINE")) {
    return s.includes("AUTO_PLATFORM_LLM") ? "标准规则引擎 + 平台 AI" : "标准规则引擎";
  }
  if (s.includes("AUTO_PLATFORM_LLM")) return "平台 AI 模型";
  return s;
}

export function ReCustomerFullJourneyAiCard({ opportunityId }: ReCustomerFullJourneyAiCardProps) {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<CustomerFullJourneyAnalysisResponse | null>(null);

  const load = async (refresh = false) => {
    if (!opportunityId) return;
    setLoading(true);
    try {
      setData(await analyzeCustomerFullJourney(opportunityId, refresh));
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "全链路 AI 研判加载失败"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load(false);
  }, [opportunityId]);

  return (
    <SurfaceCard padding="md" className="mb-3.5 border-blue-200">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle pb-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <strong className="text-sm text-fg">客户全周期跟进诊断 · AI 研判</strong>
          {data && (
            <StatusBadge tone="neutral">
              规范：{data.appliedProfileName} · {formatAiSourceLabel(data.aiSource)}
            </StatusBadge>
          )}
        </div>
        <Button size="xs" variant="soft" loading={loading} onClick={() => void load(true)}>
          <RefreshCw className="h-3 w-3" />
          重新研判
        </Button>
      </div>

      {loading && !data && (
        <div className="py-8 text-center text-xs text-fg-muted">正在生成全周期 AI 战况研判…</div>
      )}

      {data && (
        <div className="flex flex-col gap-3">
          {/* 1. 一句话战况定性 + 胜率 + 健康度 */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-gradient-to-br from-blue-50 to-slate-50 p-3">
            <div className="min-w-[240px] flex-1">
              <div className="mb-1 text-[15px] font-bold text-fg">{data.currentSituationVerdict}</div>
              <div className="text-xs leading-relaxed text-fg-secondary">
                <strong>最大卡点：</strong>
                {data.currentBiggestBottleneck}
              </div>
            </div>
            <div className="flex gap-2.5">
              <div className="flex flex-col items-center rounded-lg border border-line bg-surface px-3.5 py-1.5">
                <span className="text-[11px] text-fg-muted">实时成交胜率</span>
                <strong
                  className={cn(
                    "text-xl font-bold tabular-nums",
                    data.winProbabilityPct >= 70
                      ? "text-emerald-600"
                      : data.winProbabilityPct >= 45
                        ? "text-amber-600"
                        : "text-red-600"
                  )}
                >
                  {data.winProbabilityPct}%
                </strong>
              </div>
              <div className="flex flex-col items-center rounded-lg border border-line bg-surface px-3.5 py-1.5">
                <span className="text-[11px] text-fg-muted">链路健康度</span>
                <strong className="text-xl font-bold tabular-nums text-fg">{data.journeyHealthScore}分</strong>
              </div>
            </div>
          </div>

          {/* 2. 6 大完整链路诊断灯 */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {data.sixStageHealth.map((n) => (
              <div key={n.nodeKey} className={cn("rounded-lg border px-2.5 py-2", statusCardClass(n.status))}>
                <div className="flex items-center gap-1.5 text-xs font-bold text-fg">
                  <span className={cn("h-2 w-2 shrink-0 rounded-full", statusDotClass(n.status))} />
                  <span>{n.nodeLabel}</span>
                </div>
                <div className="my-0.5 text-xs font-semibold text-fg">{n.metricSummary}</div>
                <div className="text-[11.5px] leading-snug text-fg-muted">{n.detail}</div>
              </div>
            ))}
          </div>

          {/* 3. 未来 24 小时 3 步必做动作 + 命中企业话术库的定制话术 */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-lg border border-line bg-surface-subtle px-3 py-2.5">
              <div className="mb-1.5 text-xs font-bold text-fg">未来 24 小时建议跟进动作</div>
              <div className="flex flex-col gap-1">
                {data.next24hActionPlan.map((step, idx) => (
                  <div key={idx} className="text-xs leading-relaxed text-fg-secondary">
                    {step}
                  </div>
                ))}
              </div>
            </div>
            <div className="rounded-lg border border-line bg-surface-subtle px-3 py-2.5">
              <div className="mb-1.5 flex items-center justify-between gap-2 text-xs font-bold text-fg">
                <span>推荐微信跟进话术（匹配话术库：{data.matchedPlaybookScenario}）</span>
                <Button
                  size="xs"
                  variant="soft"
                  onClick={() =>
                    void copyTextWithToast(
                      data.tailoredWechatScript,
                      "已复制基于公司底层话术库生成的定制微信话术"
                    )
                  }
                >
                  <Copy className="h-3 w-3" />
                  一键复制
                </Button>
              </div>
              <div className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-2 text-[13px] leading-relaxed text-emerald-800">
                {data.tailoredWechatScript}
              </div>
            </div>
          </div>
        </div>
      )}
    </SurfaceCard>
  );
}

export default ReCustomerFullJourneyAiCard;
