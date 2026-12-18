import { useEffect, useState } from "react";
import { toast } from "sonner";
import { RefreshCw, Swords } from "lucide-react";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import { Button, StatusBadge, SurfaceCard, WorkspaceDrawer, cn } from "@saas-basics/ui";
import {
  getCallDeepAnalysis,
  resolveWorkphoneAudioUrl,
  type CallDeepAnalysisResponse
} from "../../api";
import { copyTextWithToast, CustomerAdvisorToolkitDrawer } from "./_shared";

export interface ReCallDeepAnalysisDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  callId?: number;
}

export function ReCallDeepAnalysisDrawer({ open, onOpenChange, callId }: ReCallDeepAnalysisDrawerProps) {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<CallDeepAnalysisResponse | null>(null);
  const [roleplayVisible, setRoleplayVisible] = useState(false);

  const loadAnalysis = async (refresh = false, targetId = callId) => {
    if (!targetId) return;
    setLoading(true);
    try {
      setData(await getCallDeepAnalysis(targetId, refresh));
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "双向录音深度分析加载失败"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && callId) {
      void loadAnalysis(false, callId);
    }
  }, [open, callId]);

  const scoreToneClass = (score: number) =>
    score >= 80 ? "text-emerald-600" : score >= 60 ? "text-amber-600" : "text-red-600";

  return (
    <>
      <WorkspaceDrawer
        open={open}
        onOpenChange={onOpenChange}
        width="780px"
        title="AI 通话录音深度分析（顾问侧 · 客户侧 · 历史演变）"
      >
        <div className="flex min-h-[220px] flex-col gap-3">
          {loading && !data && (
            <div className="py-12 text-center text-xs text-fg-muted">正在分析通话录音…</div>
          )}

          {data && (
            <>
              {/* 顶部录音播放与总分概览 */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-gradient-to-br from-slate-50 to-blue-50/70 p-3.5">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-sm text-fg">
                    <StatusBadge
                      tone={
                        data.sceneType === "NEGOTIATION"
                          ? "danger"
                          : data.sceneType === "VISIT_ONSITE"
                            ? "warning"
                            : "primary"
                      }
                    >
                      {data.sceneLabel || "电话外呼录音"}
                    </StatusBadge>
                    {data.projectName && <StatusBadge tone="neutral">{data.projectName}</StatusBadge>}
                    {data.aiSource && (
                      <StatusBadge tone={data.aiSource.startsWith("LLM:") ? "success" : "neutral"}>
                        {data.aiSource.startsWith("LLM:") ? `模型引擎：${data.aiSource.slice(4)}` : "规则引擎"}
                      </StatusBadge>
                    )}
                    <Button
                      variant="link"
                      size="xs"
                      loading={loading}
                      onClick={() => void loadAnalysis(true)}
                    >
                      <RefreshCw className="h-3 w-3" />
                      重新剖析
                    </Button>
                    <Button variant="soft" size="xs" onClick={() => setRoleplayVisible(true)}>
                      <Swords className="h-3 w-3" />
                      拿这个客户实战对练
                    </Button>
                  </div>
                  <div className="mt-1.5 text-[13.5px] text-fg">
                    <strong>{data.advisorName}</strong> ↔ <strong>{data.customerName}</strong> ({data.customerPhoneMasked})
                  </div>
                  {data.recordingUrl && (
                    <audio
                      src={resolveWorkphoneAudioUrl(data.recordingUrl)}
                      controls
                      className="mt-2 h-[34px] w-full max-w-[320px]"
                    />
                  )}
                </div>

                <div className="flex gap-3">
                  <div className="flex flex-col items-center rounded-lg border border-line bg-surface px-3.5 py-1.5">
                    <span className="text-[11px] text-fg-muted">顾问 SOP 综合得分</span>
                    <strong className={cn("text-xl font-bold tabular-nums", scoreToneClass(data.overallAdvisorScore))}>
                      {data.overallAdvisorScore} 分
                    </strong>
                  </div>
                  <div className="flex flex-col items-center rounded-lg border border-line bg-surface px-3.5 py-1.5">
                    <span className="text-[11px] text-fg-muted">客户实时意向分</span>
                    <strong className={cn("text-xl font-bold tabular-nums", scoreToneClass(data.customerIntentScore))}>
                      {data.customerIntentScore} 分
                    </strong>
                  </div>
                </div>
              </div>

              {/* ① 双向开口占比进度条 */}
              <SurfaceCard padding="md">
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <strong className="text-[13.5px] text-fg">① 双向对话节奏（开口占比 Talk-to-Listen）</strong>
                  <StatusBadge tone="primary">{data.talkBalanceLabel}</StatusBadge>
                </div>
                <div className="flex h-[30px] overflow-hidden rounded-lg text-xs font-semibold text-white">
                  <div
                    className="flex min-w-[70px] items-center justify-center bg-blue-600 tabular-nums"
                    style={{ width: `${data.advisorTalkPct}%` }}
                  >
                    顾问发言 {data.advisorTalkPct}%
                  </div>
                  <div
                    className="flex min-w-[70px] items-center justify-center bg-emerald-600 tabular-nums"
                    style={{ width: `${data.customerTalkPct}%` }}
                  >
                    客户发言 {data.customerTalkPct}%
                  </div>
                </div>
              </SurfaceCard>

              {/* ② 销售顾问侧 5 维 SOP 体检 */}
              <SurfaceCard padding="md">
                <strong className="mb-2.5 block text-[13.5px] text-fg">② 销售顾问侧 · 5 维黄金动作 SOP 体检</strong>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {data.advisorSopChecks.map((s) => (
                    <div
                      key={s.key}
                      className={cn(
                        "rounded-lg border p-2.5",
                        s.passed ? "border-emerald-200 bg-emerald-50/70" : "border-red-200 bg-red-50/70"
                      )}
                    >
                      <div className="mb-1 flex items-center justify-between text-[13px] font-semibold text-fg">
                        <span>
                          {s.passed ? "[达标]" : "[待补]"} {s.title}
                        </span>
                        <strong className="tabular-nums">
                          {s.score}/{s.maxScore}
                        </strong>
                      </div>
                      <div className="text-xs leading-relaxed text-fg-secondary">{s.comment}</div>
                    </div>
                  ))}
                </div>
              </SurfaceCard>

              {/* 失分原话 vs 销冠示范逐句改写 */}
              <SurfaceCard padding="md">
                <strong className="mb-2.5 block text-[13.5px] text-fg">原话问题与参考话术对照</strong>
                <div className="flex flex-col gap-2.5">
                  {data.championRewrites.map((rw, idx) => (
                    <div key={idx} className="rounded-lg border border-line bg-surface p-2.5">
                      <div className="mb-1.5">
                        <StatusBadge tone="danger">{rw.issueTag}</StatusBadge>
                      </div>
                      <div className="mb-1.5 rounded-md bg-red-50 px-2.5 py-1.5 text-xs text-red-700">
                        <strong>原话/缺漏：</strong>
                        {rw.weakQuote}
                      </div>
                      <div className="flex items-center justify-between gap-2 rounded-md bg-emerald-50 px-2.5 py-1.5 text-xs text-emerald-700">
                        <div>
                          <strong>参考改写：</strong>
                          {rw.championRewrite}
                        </div>
                        <Button
                          variant="link"
                          size="xs"
                          className="shrink-0 text-emerald-700"
                          onClick={() => void copyTextWithToast(rw.championRewrite, "参考话术已复制")}
                        >
                          一键复制
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </SurfaceCard>

              {/* 现场带看 / 案场谈单专属：多决策人站队拆解 & 房号真实好恶提取 */}
              {((data.decisionMakerStances && data.decisionMakerStances.length > 0) ||
                (data.onsiteUnitFeedback && data.onsiteUnitFeedback.length > 0)) && (
                <SurfaceCard padding="md" className="border-amber-400 bg-amber-50/70">
                  <strong className="mb-2.5 block text-[13.5px] text-fg">
                    现场多决策人站队拆解（支持派 vs 卡点人）&amp; 房号真实好恶提取
                  </strong>
                  {data.decisionMakerStances && data.decisionMakerStances.length > 0 && (
                    <div className="mb-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {data.decisionMakerStances.map((st, i) => (
                        <div
                          key={i}
                          className={cn(
                            "rounded-lg border p-2.5",
                            st.stance.includes("卡点") ? "border-red-200 bg-red-50" : "border-emerald-200 bg-emerald-50/70"
                          )}
                        >
                          <div className="mb-1 flex items-center justify-between">
                            <span className="text-[13px] font-semibold text-fg">{st.roleName}</span>
                            <StatusBadge
                              tone={
                                st.stance.includes("支持")
                                  ? "success"
                                  : st.stance.includes("卡点")
                                    ? "danger"
                                    : "warning"
                              }
                            >
                              {st.stance}
                            </StatusBadge>
                          </div>
                          <div className="text-xs text-fg-secondary">
                            <strong>核心关注：</strong>
                            {st.keyFocus}
                          </div>
                          <div className="mt-0.5 text-xs text-fg-secondary">
                            <strong>真实表态：</strong>
                            {st.concern}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  {data.onsiteUnitFeedback && data.onsiteUnitFeedback.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {data.onsiteUnitFeedback.map((fb, i) => (
                        <StatusBadge key={i} tone="warning">
                          {fb}
                        </StatusBadge>
                      ))}
                    </div>
                  )}
                </SurfaceCard>
              )}

              {/* ④ 客户侧深度心理画像与隐性抗性 */}
              <SurfaceCard padding="md">
                <strong className="mb-2.5 block text-[13.5px] text-fg">
                  ④ 客户侧 · 情绪温度、隐性抗性与自动提炼画像
                </strong>
                <div className="mb-2 flex flex-wrap items-center gap-2 text-[13px]">
                  <span className="font-semibold text-fg-muted">情绪走势：</span>
                  <strong className="text-blue-800">{data.customerSentimentTrajectory}</strong>
                </div>
                <div className="mb-2 flex flex-wrap items-center gap-2 text-[13px]">
                  <span className="font-semibold text-fg-muted">隐性抗性：</span>
                  <div className="flex flex-wrap gap-1.5">
                    {data.customerHiddenObjections.map((o) => (
                      <StatusBadge key={o} tone="danger">
                        {o}
                      </StatusBadge>
                    ))}
                  </div>
                </div>
                <div className="mb-2 flex flex-wrap items-center gap-2 text-[13px]">
                  <span className="font-semibold text-fg-muted">提炼画像：</span>
                  <div className="flex flex-wrap gap-1.5">
                    {data.extractedProfileTags.map((t) => (
                      <StatusBadge key={t} tone="success">
                        {t}
                      </StatusBadge>
                    ))}
                  </div>
                </div>
                <div className="mt-2 rounded-md border-l-4 border-blue-600 bg-blue-50 px-3 py-2 text-[13px] text-blue-900">
                  <strong>AI 下一步跟进建议：</strong>
                  {data.nextWinningMove}
                </div>
              </SurfaceCard>

              {/* ⑤ 纵向多通演变轨迹 */}
              <SurfaceCard padding="md">
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <strong className="text-[13.5px] text-fg">⑤ 单客户纵向多通电话演变轨迹</strong>
                  <StatusBadge tone="warning">{data.longitudinalTrendLabel}</StatusBadge>
                </div>
                <div className="flex flex-col gap-2">
                  {data.longitudinalPoints.map((pt) => (
                    <div
                      key={pt.callId}
                      className={cn(
                        "grid grid-cols-[64px_120px_1fr] items-center gap-2.5 rounded-md px-2.5 py-1.5 text-xs",
                        pt.callId === data.callId
                          ? "border border-blue-300 bg-blue-50"
                          : "bg-surface-subtle"
                      )}
                    >
                      <div className="font-bold text-fg">第 {pt.sequenceNo} 通</div>
                      <div className="h-2.5 overflow-hidden rounded-full bg-slate-200">
                        <div className="h-full bg-blue-600" style={{ width: `${pt.customerIntentScore}%` }} />
                      </div>
                      <div className="text-fg-secondary">
                        <strong className="text-fg">
                          {pt.customerIntentScore}分 ({pt.sentimentLabel})
                        </strong>{" "}
                        · {pt.durationSec}秒 · {pt.keyShift}
                      </div>
                    </div>
                  ))}
                </div>
              </SurfaceCard>
            </>
          )}
        </div>
      </WorkspaceDrawer>

      <CustomerAdvisorToolkitDrawer
        open={roleplayVisible}
        onOpenChange={setRoleplayVisible}
        initialTab="roleplay"
        callId={data?.callId || callId}
        opportunityId={data?.opportunityId}
        customerName={data?.customerName}
      />
    </>
  );
}

export default ReCallDeepAnalysisDrawer;
