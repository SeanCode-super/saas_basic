import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { BookOpen, Clock, Copy, Download, RefreshCw, ShieldAlert, Sparkles } from "lucide-react";
import { renderSafeMarkdown } from "@saas-basics/core-sdk";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  SegmentedTabs,
  Select
} from "@saas-basics/ui";
import {
  getReMgmtBriefingDetail,
  getReMgmtLossAttribution,
  getReMgmtRiskRadar,
  listReMgmtBriefingHistory,
  streamReMgmtBriefing,
  type BriefingHistoryItem,
  type LossAttributionResponse,
  type ManagementBriefingResponse,
  type RiskRadarResponse
} from "../../api/real-estate-management-ai";
import type { RagCitationItem } from "../../api/real-estate-advisor-ai";
import { useSpringNumber } from "../hooks/useSpringNumber";
import { ReMicroMotionBadge } from "./ReMicroMotionBadge";
import "./ReManagementAiBriefingPanel.css";

export interface ReManagementAiBriefingPanelProps {
  deptId?: number;
  month?: string;
}

function fmtWan(n?: number | null): string {
  if (n == null || n <= 0) return "¥0";
  if (n >= 10000) return `¥${(n / 10000).toFixed(1).replace(/\.0$/, "")}万`;
  return `¥${Math.round(n)}`;
}

export function ReManagementAiBriefingPanel({ deptId, month }: ReManagementAiBriefingPanelProps) {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<"briefing" | "loss" | "risk">("briefing");

  // 1. 早晚会 1 分钟 AI 经营简报（SSE 流式）
  const [briefingType, setBriefingType] = useState<"MORNING" | "EVENING" | "WEEKLY">("MORNING");
  const [briefingStreaming, setBriefingStreaming] = useState(false);
  const [briefingStage, setBriefingStage] = useState("");
  const [briefingStreamMd, setBriefingStreamMd] = useState("");
  const [briefingCitations, setBriefingCitations] = useState<RagCitationItem[]>([]);
  const [currentBriefing, setCurrentBriefing] = useState<ManagementBriefingResponse | null>(null);
  const [briefingHistory, setBriefingHistory] = useState<BriefingHistoryItem[]>([]);
  const abortRef = useRef<AbortController | null>(null);

  // 2. 丢单与转化卡点 AI 归因
  const [lossLoading, setLossLoading] = useState(false);
  const [lossData, setLossData] = useState<LossAttributionResponse | null>(null);
  const springTotalAnalyzed = useSpringNumber(lossData?.totalAnalyzedOpportunities ?? 0);
  const springStalledCount = useSpringNumber(lossData?.stalledOrLostCount ?? 0);
  const springVisitedNotSub = useSpringNumber(lossData?.visitedNotSubscribedCount ?? 0);
  const springAtRiskGmv = useSpringNumber(lossData?.atRiskGmv ?? 0);

  // 3. 异常风控与作弊预警雷达
  const [riskLoading, setRiskLoading] = useState(false);
  const [riskData, setRiskData] = useState<RiskRadarResponse | null>(null);

  const stopBriefingStream = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setBriefingStreaming(false);
  }, []);

  const loadBriefingHistory = useCallback(async () => {
    try {
      const list = await listReMgmtBriefingHistory({ deptId });
      setBriefingHistory(list || []);
    } catch {
      // ignore
    }
  }, [deptId]);

  const loadLossAttribution = useCallback(async () => {
    setLossLoading(true);
    try {
      const res = await getReMgmtLossAttribution({ deptId, month });
      setLossData(res);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "加载丢单归因失败");
    } finally {
      setLossLoading(false);
    }
  }, [deptId, month]);

  const loadRiskRadar = useCallback(async () => {
    setRiskLoading(true);
    try {
      const res = await getReMgmtRiskRadar({ deptId });
      setRiskData(res);
    } catch {
      // silent on dashboard initial mount
    } finally {
      setRiskLoading(false);
    }
  }, [deptId]);

  useEffect(() => {
    void loadBriefingHistory();
    void loadRiskRadar();
    return () => stopBriefingStream();
  }, [loadBriefingHistory, loadRiskRadar, stopBriefingStream]);

  useEffect(() => {
    if (activeTab === "loss" && !lossData) void loadLossAttribution();
    if (activeTab === "risk" && !riskData) void loadRiskRadar();
  }, [activeTab, lossData, riskData, loadLossAttribution, loadRiskRadar]);

  const runStreamBriefing = async () => {
    stopBriefingStream();
    setBriefingStreaming(true);
    setBriefingStage("正在汇总实时签约、带看、丢单归因与风控雷达数据…");
    setBriefingStreamMd("");
    setBriefingCitations([]);
    setCurrentBriefing(null);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await streamReMgmtBriefing(
        { deptId, month, briefingType },
        {
          onStatus: (p) => {
            if (p?.message) setBriefingStage(p.message);
          },
          onCitations: (p) => {
            setBriefingCitations((p?.citations || []) as RagCitationItem[]);
          },
          onDelta: (chunk) => {
            setBriefingStreamMd((prev) => prev + chunk);
          },
          onResult: (res) => {
            setCurrentBriefing(res);
            if (res?.contentMarkdown) setBriefingStreamMd(res.contentMarkdown);
            if (res?.ragCitations?.length) setBriefingCitations(res.ragCitations);
            void loadBriefingHistory();
          },
          onError: (msg) => {
            toast.error(msg || "AI 简报生成中断");
          },
          onDone: () => {
            setBriefingStage("");
          }
        },
        controller.signal
      );
    } catch (e: unknown) {
      if ((e as { name?: string })?.name !== "AbortError") {
        toast.error(e instanceof Error ? e.message : "生成管理简报失败");
      }
    } finally {
      setBriefingStreaming(false);
      abortRef.current = null;
    }
  };

  const openHistoryBriefing = async (id: number) => {
    try {
      const detail = await getReMgmtBriefingDetail(id);
      setCurrentBriefing(detail);
      setBriefingStreamMd(detail.contentMarkdown);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "加载历史简报失败");
    }
  };

  const copyWecomText = async () => {
    const txt = currentBriefing?.wecomBroadcastText || briefingStreamMd;
    if (!txt) return;
    try {
      await navigator.clipboard.writeText(txt);
      toast.success("企微/钉钉群播报稿已复制");
    } catch {
      toast.info("请手动复制简报内容");
    }
  };

  const downloadMarkdown = () => {
    const md = currentBriefing?.contentMarkdown || briefingStreamMd;
    if (!md) return;
    const title = currentBriefing?.title || "房产AI经营简报";
    const blob = new Blob([`# ${title}\n\n${md}\n`], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${title.replace(/[\\/:*?"<>|]/g, "_")}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="mgmt-ai-panel">
      <div className="ma-header">
        <div className="ma-identity">
          <div className="ma-emblem" aria-hidden="true">
            <Sparkles className="h-4 w-4" />
          </div>
          <div className="ma-title">
            <span>管理侧 AI 经营参谋</span>
            <span className="ma-engine-pill">
              <ReMicroMotionBadge variant="ai-wave" label="知识库联动" />
            </span>
            {riskData && (
              <span
                className={`ma-health ${
                  riskData.healthScore >= 85 ? "ok" : riskData.healthScore >= 65 ? "warn" : "bad"
                }`}
              >
                健康度 {riskData.healthScore}
              </span>
            )}
            {Boolean(riskData?.highCount) && (
              <span className="ma-alert-pill">
                <ReMicroMotionBadge variant="radar-pulse" label={`红灯 ${riskData?.highCount}`} />
              </span>
            )}
          </div>
        </div>

        <SegmentedTabs
          value={activeTab}
          size="sm"
          onChange={(v) => setActiveTab(v as "briefing" | "loss" | "risk")}
          options={[
            { value: "briefing", label: "早晚会简报" },
            { value: "loss", label: "丢单与卡点归因" },
            {
              value: "risk",
              label: `风控雷达${riskData?.alerts?.length ? ` (${riskData.alerts.length})` : ""}`
            }
          ]}
        />
      </div>

      {activeTab === "briefing" && (
        <div className="ma-body">
          <div className="ma-toolbar">
            <div className="ma-toolbar__left">
              <span className="ma-muted">简报模板</span>
              <Select
                className="w-[122px]"
                size="sm"
                value={briefingType}
                onValueChange={(v) => setBriefingType(v as "MORNING" | "EVENING" | "WEEKLY")}
                options={[
                  { value: "MORNING", label: "早会简报" },
                  { value: "EVENING", label: "晚会复盘" },
                  { value: "WEEKLY", label: "经营周报" }
                ]}
              />
            </div>

            <div className="ma-toolbar__right">
              {briefingHistory.length > 0 && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="xs">
                      <Clock className="h-3.5 w-3.5" />
                      历史归档 ({briefingHistory.length})
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {briefingHistory.slice(0, 8).map((h) => (
                      <DropdownMenuItem key={h.id} onClick={() => void openHistoryBriefing(h.id)}>
                        <span>{h.title}</span>
                        <span className="ml-2 text-[11px] text-fg-muted">
                          {h.createdAt ? h.createdAt.replace("T", " ").slice(5, 16) : h.periodLabel}
                        </span>
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}

              {briefingStreaming && (
                <Button variant="danger" size="xs" onClick={stopBriefingStream}>
                  停止
                </Button>
              )}
              <Button variant="primary" size="xs" loading={briefingStreaming} onClick={() => void runStreamBriefing()}>
                <Sparkles className="h-3.5 w-3.5" />
                流式生成简报
              </Button>
              {briefingStreamMd && (
                <>
                  <Button variant="outline" size="xs" onClick={() => void copyWecomText()}>
                    <Copy className="h-3.5 w-3.5" />
                    复制群播报
                  </Button>
                  <Button variant="outline" size="xs" onClick={downloadMarkdown}>
                    <Download className="h-3.5 w-3.5" />
                    导出 MD
                  </Button>
                </>
              )}
            </div>
          </div>

          {briefingStage && (
            <div className="ma-stage-bar">
              <ReMicroMotionBadge variant="ai-wave" />
              <span>{briefingStage}</span>
            </div>
          )}

          {briefingStreamMd && (
            <div className="ma-briefing-box">
              {currentBriefing && (
                <div className="ma-briefing-head">
                  <strong>{currentBriefing.title}</strong>
                  <span className="ma-muted">{currentBriefing.deptName}</span>
                </div>
              )}
              <div
                className="ma-briefing-md"
                dangerouslySetInnerHTML={{ __html: renderSafeMarkdown(briefingStreamMd) }}
              />
              {briefingStreaming && <span className="ma-stream-tail">正在实时撰写…</span>}
            </div>
          )}

          {briefingCitations.length > 0 && (
            <div className="ma-cite-strip">
              <span className="ma-cite-label">
                <BookOpen className="mr-1 h-3.5 w-3.5" />
                知识库依据：
              </span>
              {briefingCitations.map((c) => (
                <span key={c.citationNo} className="ma-cite-tag">
                  [{c.citationNo}] 《{c.docName}》P{c.pageNo}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === "loss" && (
        <div className="ma-body">
          <div className="ma-toolbar">
            <span className="ma-muted">
              {lossData?.scopeLabel || "管辖范围"} · 建档月 {lossData?.periodMonth || month || "本月"}
            </span>
            <Button variant="outline" size="xs" loading={lossLoading} onClick={() => void loadLossAttribution()}>
              <RefreshCw className="h-3.5 w-3.5" />
              重新归因扫描
            </Button>
          </div>

          {lossData && (
            <>
              <div className="ma-kpi-strip">
                <div className="ma-kpi">
                  <span>扫描商机数</span>
                  <strong>{springTotalAnalyzed}</strong>
                </div>
                <div className="ma-kpi">
                  <span>待复核客户</span>
                  <strong className="is-warn">{springStalledCount}</strong>
                </div>
                <div className="ma-kpi">
                  <span>已带看未认购</span>
                  <strong>{springVisitedNotSub}</strong>
                </div>
                <div className="ma-kpi">
                  <span>已知人民币预算上限合计</span>
                  <strong className="is-bad">{fmtWan(springAtRiskGmv)}</strong>
                </div>
              </div>

              <div className="ma-diag-box">
                <div className="ma-section-lbl">AI 营销归因诊断（{lossData.aiSource || "AI"}）</div>
                <p className="ma-diag-txt">{lossData.executiveDiagnosis}</p>
                <p className="ma-diag-txt">按所选月份建档客户的当前进度核对。{lossData.unknownBudgetCount ?? 0} 组预算未知或非人民币，未计金额。含到访未认购，原因可多选，占比按命中次数计算，预算不等于损失。</p>
              </div>

              {lossData.topDrivers.length > 0 && (
                <div className="ma-driver-list">
                  {lossData.topDrivers.map((d, idx) => (
                    <div key={d.category} className="ma-driver-card">
                      <div className="ma-driver-head">
                        <div>
                          <span className="ma-rank-tag">Top {idx + 1}</span>
                          <strong>{d.label}</strong>
                        </div>
                        <div className="ma-driver-nums">
                          <span>
                            {d.count} 组（{d.sharePct}%）
                          </span>
                          <span className="is-bad">已知预算 {fmtWan(d.estimatedLostGmv)}</span>
                        </div>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-hover">
                        <div
                          className="h-full rounded-full bg-brand"
                          style={{ width: `${Math.min(100, d.sharePct)}%` }}
                        />
                      </div>
                      <div className="ma-driver-meta">
                        <strong>根因：</strong>
                        {d.rootCause}
                      </div>
                      <div className="ma-driver-meta">
                        <strong>整改打法：</strong>
                        {d.correctivePlaybook}
                      </div>
                      {d.sampleCustomers?.length ? (
                        <div className="ma-samples">涉及客户样本：{d.sampleCustomers.join("、")}</div>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}

              {lossData.managementActions.length > 0 && (
                <div className="ma-actions-box">
                  <div className="ma-section-lbl">建议本周落地管理动作</div>
                  <ul>
                    {lossData.managementActions.map((act, idx) => (
                      <li key={idx}>{act}</li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {activeTab === "risk" && (
        <div className="ma-body">
          <div className="ma-toolbar">
            <span className="ma-muted inline-flex items-center gap-1.5">
              <ShieldAlert className="h-3.5 w-3.5" />
              {riskData?.summaryHeadline || "正在扫描飞单、撞单、刷跟进与超期占房风险…"}
            </span>
            <Button variant="outline" size="xs" loading={riskLoading} onClick={() => void loadRiskRadar()}>
              <RefreshCw className="h-3.5 w-3.5" />
              重新风控扫描
            </Button>
          </div>

          {riskData &&
            (!riskData.alerts.length ? (
              <div className="ma-empty-hint is-ok">本周期暂无异常风控告警。</div>
            ) : (
              <div className="ma-risk-list">
                {riskData.alerts.map((a) => (
                  <div key={a.alertCode} className={`ma-risk-card ${a.severity.toLowerCase()}`}>
                    <div className="ma-risk-top">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`ma-sev ${a.severity.toLowerCase()}`}>
                          {a.severity === "HIGH" ? "高危" : a.severity === "MEDIUM" ? "中危" : "提示"}
                        </span>
                        <strong className="text-[13px]">{a.title}</strong>
                        <span className="ma-muted">
                          {a.advisorName} · {a.targetLabel}
                        </span>
                      </div>
                      {a.jumpPath && (
                        <Button variant="ghost" size="xs" onClick={() => navigate(a.jumpPath!)}>
                          立即督办
                        </Button>
                      )}
                    </div>
                    <div className="ma-driver-meta">
                      <strong>异常证据：</strong>
                      {a.evidence}
                    </div>
                    <div className="ma-driver-meta">
                      <strong>处置建议：</strong>
                      {a.suggestedAction}
                    </div>
                  </div>
                ))}
              </div>
            ))}
        </div>
      )}
    </section>
  );
}
