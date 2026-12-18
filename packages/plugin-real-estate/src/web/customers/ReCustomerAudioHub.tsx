import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import { Button, EmptyState, SegmentedTabs, StatusBadge, cn } from "@saas-basics/ui";
import {
  getCustomerAudioSynthesis,
  resolveWorkphoneAudioUrl,
  type CustomerAudioSynthesisResponse
} from "../../api";
import {
  copyTextWithToast,
  CustomerAdvisorToolkitDrawer,
  formatDurationZh,
  type AdvisorAiTab
} from "./_shared";
import { ReCallDeepAnalysisDrawer } from "./ReCallDeepAnalysisDrawer";

export interface ReCustomerAudioHubProps {
  opportunityId: number;
}

function fmtTime(val?: string): string {
  if (!val) return "-";
  return String(val).replace("T", " ").slice(0, 16);
}

export function ReCustomerAudioHub({ opportunityId }: ReCustomerAudioHubProps) {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<CustomerAudioSynthesisResponse | null>(null);
  const [innerTab, setInnerTab] = useState<"summary" | "review" | "audios">("summary");
  const [stageFilter, setStageFilter] = useState<"ALL" | "CALL" | "VISIT_ONSITE" | "NEGOTIATION">("ALL");

  const [deepVisible, setDeepVisible] = useState(false);
  const [deepCallId, setDeepCallId] = useState<number | undefined>(undefined);

  const [toolkitVisible, setToolkitVisible] = useState(false);
  const [toolkitTab, setToolkitTab] = useState<AdvisorAiTab>("battle");
  const [toolkitCallId, setToolkitCallId] = useState<number | undefined>(undefined);

  const openSingleDeep = (callId: number) => {
    setDeepCallId(callId);
    setDeepVisible(true);
  };

  const openToolkit = (tab: AdvisorAiTab, callId?: number) => {
    setToolkitTab(tab);
    setToolkitCallId(callId);
    setToolkitVisible(true);
  };

  const load = async (refresh = false) => {
    if (!opportunityId) return;
    setLoading(true);
    try {
      setData(await getCustomerAudioSynthesis(opportunityId, refresh));
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "加载客户多阶段录音合并研判失败"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load(false);
  }, [opportunityId]);

  const filteredAudios = useMemo(() => {
    const list = data?.individualAudios || [];
    if (stageFilter === "ALL") return list;
    return list.filter((a) => (a.sceneType || "CALL") === stageFilter);
  }, [data, stageFilter]);

  return (
    <div className="flex min-h-[220px] flex-col gap-4 text-fg">
      {loading && !data && (
        <div className="py-12 text-center text-xs text-fg-muted">
          正在综合该客户全部阶段录音进行研判…
        </div>
      )}

      {data && (
        <>
          {/* 顶部精简指标条 */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line bg-surface-subtle px-4 py-3.5">
            <div>
              <div className="flex flex-wrap items-baseline gap-2.5">
                <span className="text-base font-semibold text-fg">{data.customerName}</span>
                <span className="text-[13px] text-fg-secondary">
                  电话 {data.callCount} · 带看 {data.visitOnsiteCount} · 谈单 {data.negotiationCount} · 微信{" "}
                  {data.wechatMsgCount || 0} 条（录音 {formatDurationZh(data.totalDurationSec)}）
                </span>
              </div>
              <div className="mt-1 text-xs text-fg-muted">
                引擎：{data.aiSource.startsWith("LLM:") ? data.aiSource.slice(4) : "规则引擎"}
                {data.analyzedAt && <span> · 更新于 {fmtTime(data.analyzedAt)}</span>}
              </div>
            </div>
            <div className="flex items-center gap-4">
              <div className="flex items-baseline gap-1.5">
                <span className="text-xs text-fg-muted">综合成交胜率</span>
                <span
                  className={cn(
                    "text-[22px] font-bold tracking-tight tabular-nums",
                    data.dealWinProbabilityPct >= 75
                      ? "text-emerald-600"
                      : data.dealWinProbabilityPct >= 50
                        ? "text-amber-600"
                        : "text-red-600"
                  )}
                >
                  {data.dealWinProbabilityPct}%
                </span>
              </div>
              <Button size="xs" variant="outline" loading={loading} onClick={() => void load(true)}>
                重新研判
              </Button>
            </div>
          </div>

          {/* 3 个清爽分段视图 + 顾问 AI 实战工具栏 */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <SegmentedTabs
              size="sm"
              value={innerTab}
              onChange={setInnerTab}
              options={[
                { label: "核心结论与行动", value: "summary" },
                { label: "交叉验真与复盘", value: "review" },
                { label: `逐条录音剖析 (${data.totalAudios})`, value: "audios" }
              ]}
            />
            <div className="flex flex-wrap items-center gap-1.5">
              <Button size="xs" variant="outline" onClick={() => openToolkit("battle")}>
                跟进速览
              </Button>
              <Button size="xs" variant="soft" onClick={() => openToolkit("reply")}>
                话术助手
              </Button>
              <Button size="xs" variant="outline" onClick={() => openToolkit("crm")}>
                零打字回写CRM
              </Button>
              <Button size="xs" variant="outline" onClick={() => openToolkit("proposal")}>
                算价方案卡
              </Button>
              <Button
                size="xs"
                variant="outline"
                onClick={() => openToolkit("roleplay", data.individualAudios?.[0]?.callId)}
              >
                真实客户对练
              </Button>
            </div>
          </div>

          {/* 视图 1：核心结论与行动 */}
          {innerTab === "summary" && (
            <div className="flex flex-col gap-3.5">
              <div className="rounded-xl border border-line bg-surface px-4 py-3.5">
                <div className="mb-2 text-[13px] font-semibold text-fg-secondary">全渠道心态与意向演变</div>
                <p className="m-0 text-[13.5px] leading-relaxed text-fg">{data.evolutionStory}</p>
              </div>

              {data.wechatInteractionSummary && (
                <div className="rounded-xl border border-line bg-surface px-4 py-3.5">
                  <div className="mb-2 text-[13px] font-semibold text-fg-secondary">
                    微信互动诊断（{data.wechatMsgCount || 0} 条留痕）
                  </div>
                  <p className="m-0 text-[13.5px] leading-relaxed text-fg">{data.wechatInteractionSummary}</p>
                </div>
              )}

              {data.unifiedDecisionMap && data.unifiedDecisionMap.length > 0 && (
                <div className="rounded-xl border border-line bg-surface px-4 py-3.5">
                  <div className="mb-2.5 text-[13px] font-semibold text-fg-secondary">家庭决策人站队</div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {data.unifiedDecisionMap.map((st, i) => (
                      <div key={i} className="rounded-lg border border-line bg-surface-subtle p-3">
                        <div className="mb-2 flex items-center justify-between">
                          <span className="text-sm font-semibold text-fg">{st.roleName}</span>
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
                        <div className="mt-1 text-xs leading-relaxed text-fg-secondary">
                          <span className="mr-1.5 inline-block rounded bg-line-subtle px-1.5 text-[11px] font-semibold text-fg-muted">
                            关注
                          </span>
                          {st.keyFocus}
                        </div>
                        <div className="mt-1 text-xs leading-relaxed text-fg-secondary">
                          <span className="mr-1.5 inline-block rounded bg-line-subtle px-1.5 text-[11px] font-semibold text-fg-muted">
                            顾虑
                          </span>
                          {st.concern}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="rounded-xl border border-line bg-surface px-4 py-3.5">
                <div className="mb-2 text-[13px] font-semibold text-fg-secondary">48~72 小时破局动作</div>
                <ol className="m-0 list-decimal space-y-1.5 pl-4 text-[13px] leading-relaxed text-fg">
                  {data.closingBattlePlan.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
              </div>

              <div className="rounded-xl border border-line bg-surface px-4 py-3.5">
                <div className="mb-2.5 flex items-center justify-between">
                  <span className="text-[13px] font-semibold text-fg-secondary">定制破局微信话术</span>
                  <Button
                    size="xs"
                    variant="soft"
                    onClick={() => void copyTextWithToast(data.mergedWechatScript, "定制微信话术已复制")}
                  >
                    复制话术
                  </Button>
                </div>
                <div className="rounded-md border-l-4 border-blue-600 bg-surface-subtle px-3.5 py-3 text-[13.5px] leading-relaxed text-fg">
                  {data.mergedWechatScript}
                </div>
              </div>
            </div>
          )}

          {/* 视图 2：跨阶段交叉验真 & 顾问反复短板 */}
          {innerTab === "review" && (
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
              <div className="rounded-xl border border-line bg-surface px-4 py-3.5">
                <div className="mb-2.5 text-[13px] font-semibold text-fg-secondary">
                  跨阶段交叉验真（客户真实想法）
                </div>
                <ul className="m-0 list-disc space-y-2 pl-4 text-[13px] leading-relaxed text-fg-secondary">
                  {data.contradictionsAndTruths.map((t, i) => (
                    <li key={i}>{t}</li>
                  ))}
                </ul>
              </div>
              <div className="rounded-xl border border-line bg-surface px-4 py-3.5">
                <div className="mb-2.5 text-[13px] font-semibold text-fg-secondary">
                  顾问贯穿多段录音的反复短板
                </div>
                <ul className="m-0 list-disc space-y-2 pl-4 text-[13px] leading-relaxed text-fg-secondary marker:text-red-600">
                  {data.consistentAdvisorGaps.map((g, i) => (
                    <li key={i}>{g}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {/* 视图 3：按阶段逐条录音剖析 */}
          {innerTab === "audios" && (
            <div className="flex flex-col gap-3">
              <div>
                <SegmentedTabs
                  size="sm"
                  value={stageFilter}
                  onChange={setStageFilter}
                  options={[
                    { value: "ALL", label: `全部 (${data.totalAudios})` },
                    { value: "CALL", label: `电话 (${data.callCount})` },
                    { value: "VISIT_ONSITE", label: `现场带看 (${data.visitOnsiteCount})` },
                    { value: "NEGOTIATION", label: `坐下谈单 (${data.negotiationCount})` }
                  ]}
                />
              </div>

              {!filteredAudios.length ? (
                <EmptyState title="该阶段暂无录音记录" />
              ) : (
                <div className="flex flex-col gap-2.5">
                  {filteredAudios.map((item) => (
                    <div
                      key={item.callId}
                      className="flex flex-col gap-2 rounded-xl border border-line bg-surface px-3.5 py-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-fg-muted">#{item.sequenceNo}</span>
                          <StatusBadge
                            tone={
                              item.sceneType === "NEGOTIATION"
                                ? "danger"
                                : item.sceneType === "VISIT_ONSITE"
                                  ? "warning"
                                  : "primary"
                            }
                          >
                            {item.sceneLabel}
                          </StatusBadge>
                          {item.projectName && (
                            <span className="text-xs font-medium text-fg">{item.projectName}</span>
                          )}
                          <span className="text-xs text-fg-muted">
                            {item.advisorName} · {formatDurationZh(item.durationSec)} · {fmtTime(item.startedAt)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded bg-surface-subtle px-2 py-0.5 text-xs text-fg-secondary tabular-nums">
                            SOP <strong>{item.advisorScore}</strong>
                          </span>
                          <span className="rounded bg-surface-subtle px-2 py-0.5 text-xs text-fg-secondary tabular-nums">
                            意向 <strong>{item.customerIntentScore}</strong>
                          </span>
                          <span className="rounded bg-surface-subtle px-2 py-0.5 text-xs text-fg-secondary tabular-nums">
                            开口 {item.advisorTalkPct}/{item.customerTalkPct}%
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-col gap-1 text-xs leading-relaxed text-fg-secondary">
                        <div>
                          <span className="mr-1.5 inline-block rounded bg-line-subtle px-1.5 text-[11px] font-semibold text-fg-muted">
                            抗性
                          </span>
                          {item.topObjection}
                        </div>
                        <div>
                          <span className="mr-1.5 inline-block rounded bg-line-subtle px-1.5 text-[11px] font-semibold text-fg-muted">
                            建议
                          </span>
                          {item.keyTakeaway}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line-subtle pt-2">
                        <audio
                          src={resolveWorkphoneAudioUrl(item.recordingUrl)}
                          controls
                          preload="none"
                          className="h-[30px] w-[280px] max-w-full"
                        />
                        <Button size="xs" variant="link" onClick={() => openSingleDeep(item.callId)}>
                          查看逐句剖析
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}

      <ReCallDeepAnalysisDrawer open={deepVisible} onOpenChange={setDeepVisible} callId={deepCallId} />
      <CustomerAdvisorToolkitDrawer
        open={toolkitVisible}
        onOpenChange={setToolkitVisible}
        initialTab={toolkitTab}
        opportunityId={opportunityId}
        callId={toolkitCallId}
        customerName={data?.customerName}
      />
    </div>
  );
}

export default ReCustomerAudioHub;
