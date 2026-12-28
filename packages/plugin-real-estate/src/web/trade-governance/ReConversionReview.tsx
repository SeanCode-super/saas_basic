import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import {
  Button,
  EmptyState,
  InlineAlert,
  Input,
  ModalDialog,
  SegmentedTabs,
  Select,
  StatusBadge,
  SurfaceCard,
  WorkspaceDrawer
} from "@saas-basics/ui";
import {
  dispatchDormantWakeupTasks,
  estateTeamMembers,
  generateReDealCopilot,
  getAiIntentGrading,
  getDormantWakeupCandidates,
  getFeedRoiDashboard,
  getGoldenRescueRadar,
  getReConversionRadar,
  listReProjects,
  nudgeReOpportunityConversion,
  postReview,
  readReview,
  rescueReassignLead,
  type AiIntentGradingResponse,
  type DormantWakeupResponse,
  type FeedRoiDashboardResponse,
  type GoldenRescueResponse,
  type ReAiDealCopilot,
  type ReConversionRadarResponse,
  type ReProjectRow,
  type ReStalledLeadItem,
  type SalesReport,
  type TeamMember,
  type UnitReview
} from "../../api";
import { formatExactMoney } from "../../utils/re-money";
import {
  DataTableShell,
  ReTablePager,
  SENTINEL_ALL,
  SENTINEL_NONE,
  SectionCardHeader,
  TD_CLS,
  TH_CLS,
  errMsg,
  localDay,
  useClientPagination,
  useCurrentAuth
} from "./_shared";

function bucketTone(t: string): "danger" | "warning" | "primary" | "success" {
  if (t === "VISITED_NO_QUOTE") return "danger";
  if (t === "FILED_NOT_VISITED") return "warning";
  if (t === "GOLDEN_24H_UNTOUCHED") return "primary";
  return "success";
}

function BuiltinFeedAiHub() {
  const [subTab, setSubTab] = useState<"roi" | "rescue" | "grading" | "wakeup">("roi");
  const [loading, setLoading] = useState(false);
  const [roi, setRoi] = useState<FeedRoiDashboardResponse | null>(null);
  const [rescue, setRescue] = useState<GoldenRescueResponse | null>(null);
  const [grading, setGrading] = useState<AiIntentGradingResponse | null>(null);
  const [wakeup, setWakeup] = useState<DormantWakeupResponse | null>(null);
  const [wakeupProject, setWakeupProject] = useState("");
  const [wakeupHook, setWakeupHook] = useState("");
  const [selectedWakeupIds, setSelectedWakeupIds] = useState<number[]>([]);

  const loadTab = useCallback(async (tab: typeof subTab) => {
    setLoading(true);
    try {
      if (tab === "roi") setRoi(await getFeedRoiDashboard());
      else if (tab === "rescue") setRescue(await getGoldenRescueRadar());
      else if (tab === "grading") setGrading(await getAiIntentGrading());
      else {
        const res = await getDormantWakeupCandidates({
          triggerType: "PRICE_DROP",
          projectName: wakeupProject.trim() || undefined,
          hookDetail: wakeupHook.trim() || undefined
        });
        setWakeup(res);
        setSelectedWakeupIds([]);
      }
    } catch (e) {
      toast.error(errMsg(e, "加载信息流 AI 引擎数据失败"));
    } finally {
      setLoading(false);
    }
  }, [wakeupProject, wakeupHook]);

  // Project and notes apply only to the pending internal reminder.
  useEffect(() => {
    void loadTab(subTab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subTab]);

  const handleRescueReassign = async (oppId: number, targetUserId?: number) => {
    if (!targetUserId) {
      toast.warning("暂无推荐接手顾问");
      return;
    }
    try {
      const res = await rescueReassignLead(oppId, targetUserId);
      toast.success(`已发起转交，等待 ${res.newOwnerName} 签收，原顾问继续负责`);
      await loadTab("rescue");
    } catch (e) {
      toast.error(errMsg(e, "抢救改派失败"));
    }
  };

  const handleDispatchWakeup = async () => {
    if (!selectedWakeupIds.length) {
      toast.warning("请先勾选要唤醒的沉睡客户");
      return;
    }
    try {
      const res = await dispatchDormantWakeupTasks({
        opportunityIds: selectedWakeupIds,
        projectName: wakeupProject || undefined,
        hookDetail: wakeupHook || undefined
      });
      toast.success(res.message || `已派发 ${res.dispatchedCount} 条老客唤醒任务`);
      setSelectedWakeupIds([]);
    } catch (e) {
      toast.error(errMsg(e, "派发唤醒任务失败"));
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedTabs
          size="sm"
          value={subTab}
          onChange={setSubTab}
          options={[
            { value: "roi", label: "投放 ROI 归因" },
            { value: "rescue", label: "黄金5分钟抢救", badge: rescue?.totalAtRisk },
            { value: "grading", label: "A+/A 意向分级", badge: grading?.aPlusCount },
            { value: "wakeup", label: "沉睡老客唤醒", badge: wakeup?.matchedCount }
          ]}
        />
        <Button variant="outline" size="xs" loading={loading} onClick={() => void loadTab(subTab)}>
          刷新引擎
        </Button>
      </div>

      {subTab === "roi" && roi && (
        <SurfaceCard>
          <SectionCardHeader
            title={`信息流渠道 ROI 归因 (${roi.budgetMonth})`}
            extra={<StatusBadge tone="primary">综合转化 {roi.overallConversionPct}%</StatusBadge>}
          />
          <InlineAlert
            tone="info"
            title={roi.aiExecutiveSummary}
            className="mb-3"
          />
          <div className="mb-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4 text-xs">
            <div className="rounded-lg border border-line-subtle bg-surface-subtle p-2.5">
              <div className="text-fg-muted">月总投放</div>
              <div className="mt-1 font-bold text-fg">{roi.showCosts ? formatExactMoney(roi.totalMonthlySpend) : "—"}</div>
            </div>
            <div className="rounded-lg border border-line-subtle bg-surface-subtle p-2.5">
              <div className="text-fg-muted">线索总量 / 单条成本</div>
              <div className="mt-1 font-bold text-fg">
                {roi.totalLeads} 条 · {roi.showCosts && roi.totalLeads ? formatExactMoney(roi.avgCostPerLead) : "—"}
              </div>
            </div>
            <div className="rounded-lg border border-line-subtle bg-surface-subtle p-2.5">
              <div className="text-fg-muted">成交数 / 单成成本</div>
              <div className="mt-1 font-bold text-success">
                {roi.totalDeals} 单 · {roi.showCosts && roi.totalDeals ? formatExactMoney(roi.avgCostPerDeal) : "—"}
              </div>
            </div>
            <div className="rounded-lg border border-line-subtle bg-surface-subtle p-2.5">
              <div className="text-fg-muted">可见计划</div>
              <div className="mt-1 font-bold text-brand-text">{roi.channels.length} 个</div>
            </div>
          </div>
          <DataTableShell>
            <thead>
              <tr>
                <th className={TH_CLS}>渠道</th>
                <th className={TH_CLS}>月花费</th>
                <th className={TH_CLS}>线索 / 有效通率</th>
                <th className={TH_CLS}>到访 / 成交</th>
                <th className={TH_CLS}>复核建议</th>
              </tr>
            </thead>
            <tbody>
              {roi.channels.map((ch) => (
                <tr key={ch.id} className="hover:bg-surface-hover/50">
                  <td className={TD_CLS}>
                    <div className="font-semibold text-fg">{ch.channelName}</div>
                    <div className="text-[11px] text-fg-muted">{ch.platformName}</div>
                  </td>
                  <td className={TD_CLS}>{roi.showCosts ? formatExactMoney(ch.monthlySpend) : "—"}</td>
                  <td className={TD_CLS}>
                    {ch.totalLeads} 条 · {ch.validCallRatePct}%
                  </td>
                  <td className={TD_CLS}>
                    {ch.visitCount} 访 / {ch.dealCount} 单
                  </td>
                  <td className={TD_CLS}>
                    <StatusBadge
                      tone={
                        ch.aiDecisionType === "danger"
                          ? "danger"
                          : ch.aiDecisionType === "warning"
                            ? "warning"
                            : "success"
                      }
                    >
                      {ch.aiDecision}
                    </StatusBadge>
                    <div className="mt-0.5 text-[11px] text-fg-muted">{ch.aiReason}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTableShell>
        </SurfaceCard>
      )}

      {subTab === "rescue" && rescue && (
        <SurfaceCard>
          <SectionCardHeader
            title={`黄金 5 分钟超时抢救雷达（风险线索 ${rescue.totalAtRisk} 组）`}
            extra={<StatusBadge tone="danger">超5分钟 {rescue.criticalOver5Min} 组</StatusBadge>}
          />
          <InlineAlert tone="warning" title={rescue.aiSummary} className="mb-3" />
          <DataTableShell>
            <thead>
              <tr>
                <th className={TH_CLS}>客户 / 来源</th>
                <th className={TH_CLS}>原顾问 / 超时</th>
                <th className={TH_CLS}>推荐赛马接手</th>
                <th className={TH_CLS}>破冰话术</th>
                <th className={TH_CLS}>操作</th>
              </tr>
            </thead>
            <tbody>
              {!rescue.rescueLeads.length ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-xs text-fg-muted">
                    当前无超时未跟进风险线索
                  </td>
                </tr>
              ) : (
                rescue.rescueLeads.map((l) => (
                  <tr key={l.opportunityId} className="hover:bg-surface-hover/50">
                    <td className={TD_CLS}>
                      <div className="font-semibold text-fg">{l.customerName}</div>
                      <div className="text-[11px] text-fg-muted">
                        {l.sourceChannel} · {l.phoneMasked}
                      </div>
                    </td>
                    <td className={TD_CLS}>
                      <div>{l.ownerUserName}</div>
                      <StatusBadge tone={l.urgencyLevel === "CRITICAL" ? "danger" : "warning"}>
                        已滞留 {l.elapsedMinutes} 分钟
                      </StatusBadge>
                    </td>
                    <td className={TD_CLS}>
                      <div className="font-medium text-fg">{l.recommendedAdvisorName}</div>
                      <div className="text-[11px] text-fg-muted">{l.recommendedReason}</div>
                    </td>
                    <td className={TD_CLS}>{l.aiIcebreakerWechat}</td>
                    <td className={TD_CLS}>
                      <Button
                        size="xs"
                        variant="primary"
                        disabled={!l.recommendedAdvisorId || l.recommendedAdvisorId === l.ownerUserId}
                        onClick={() => void handleRescueReassign(l.opportunityId, l.recommendedAdvisorId)}
                      >
                        发起转交
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </DataTableShell>
        </SurfaceCard>
      )}

      {subTab === "grading" && grading && (
        <SurfaceCard>
          <SectionCardHeader
            title={`通话 + 微信综合 AI 意向分级（已扫描 ${grading.totalScanned} 组）`}
            extra={
              <div className="flex gap-1.5">
                <StatusBadge tone="danger">A+ {grading.aPlusCount}</StatusBadge>
                <StatusBadge tone="warning">A {grading.aCount}</StatusBadge>
                <StatusBadge tone="primary">B {grading.bCount}</StatusBadge>
              </div>
            }
          />
          <InlineAlert tone="info" title={grading.aiSummary} className="mb-3" />
          <DataTableShell>
            <thead>
              <tr>
                <th className={TH_CLS}>等级 / 分数</th>
                <th className={TH_CLS}>客户 / 顾问</th>
                <th className={TH_CLS}>购买信号与证据</th>
                <th className={TH_CLS}>逼定话术</th>
              </tr>
            </thead>
            <tbody>
              {grading.items.slice(0, 20).map((it) => (
                <tr key={it.opportunityId} className="hover:bg-surface-hover/50">
                  <td className={TD_CLS}>
                    <StatusBadge tone={it.grade === "A+" ? "danger" : it.grade === "A" ? "warning" : "primary"}>
                      {it.grade} · {it.aiScore}分
                    </StatusBadge>
                  </td>
                  <td className={TD_CLS}>
                    <div className="font-semibold text-fg">{it.customerName}</div>
                    <div className="text-[11px] text-fg-muted">
                      {it.ownerUserName} · {it.callCount}通 / {it.wechatMsgCount}微
                    </div>
                  </td>
                  <td className={TD_CLS}>
                    <div>{it.buyingSignals.join(" · ") || "-"}</div>
                    <div className="text-[11px] text-fg-muted">{it.evidenceSnippet}</div>
                  </td>
                  <td className={TD_CLS}>
                    <div>{it.closingScript}</div>
                    <Button
                      variant="link"
                      size="xs"
                      onClick={() => {
                        void navigator.clipboard?.writeText(it.closingScript);
                        toast.success("已复制逼定话术");
                      }}
                    >
                      复制话术
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTableShell>
        </SurfaceCard>
      )}

      {subTab === "wakeup" && (
        <SurfaceCard>
          <SectionCardHeader title="老客回访复核" />
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Input
              className="h-8 w-[180px] text-xs"
              value={wakeupProject}
              onChange={(e) => setWakeupProject(e.target.value)}
              placeholder="触发楼盘（可选）"
            />
            <Input
              className="h-8 min-w-[220px] flex-1 text-xs"
              value={wakeupHook}
              onChange={(e) => setWakeupHook(e.target.value)}
              placeholder="内部备注（不发给客户）"
            />
            <Button variant="outline" size="sm" loading={loading} onClick={() => void loadTab("wakeup")}>
              筛查可唤醒老客
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={!selectedWakeupIds.length}
              onClick={() => void handleDispatchWakeup()}
            >
              派发唤醒任务 ({selectedWakeupIds.length})
            </Button>
          </div>
          {wakeup && <p className="mb-2 text-xs text-fg-muted">{wakeup.estimatedValueHint}</p>}
          {wakeup && (
            <DataTableShell>
              <thead>
                <tr>
                  <th className={TH_CLS}>选</th>
                  <th className={TH_CLS}>客户 / 沉睡天数</th>
                  <th className={TH_CLS}>最近互动与建议</th>
                  <th className={TH_CLS}>回访参考</th>
                </tr>
              </thead>
              <tbody>
                {wakeup.leads.map((lead) => (
                  <tr key={lead.opportunityId} className="hover:bg-surface-hover/50">
                    <td className={TD_CLS}>
                      <input
                        type="checkbox"
                        disabled={!lead.canDispatch}
                        checked={selectedWakeupIds.includes(lead.opportunityId)}
                        onChange={() =>
                          setSelectedWakeupIds((prev) =>
                            prev.includes(lead.opportunityId)
                              ? prev.filter((id) => id !== lead.opportunityId)
                              : [...prev, lead.opportunityId]
                          )
                        }
                      />
                    </td>
                    <td className={TD_CLS}>
                      <div className="font-semibold text-fg">{lead.customerName}</div>
                      <div className="text-[11px] text-fg-muted">
                        {lead.ownerUserName} · 沉睡 {lead.dormantDays} 天
                      </div>
                    </td>
                    <td className={TD_CLS}>
                      <div>{lead.memoryAnchor}</div>
                      <div className="text-[11px] text-fg-muted">{lead.wakeupHookReason}</div>
                    </td>
                    <td className={TD_CLS}>{lead.aiWakeupWechatScript}</td>
                  </tr>
                ))}
              </tbody>
            </DataTableShell>
          )}
        </SurfaceCard>
      )}
    </div>
  );
}

export interface ReConversionReviewProps {
  renderFeedAiPanel?: () => ReactNode;
  onOpenDealCopilot?: (opportunityId: number, opportunityTitle: string) => void;
}

export function ReConversionReview({
  renderFeedAiPanel,
  onOpenDealCopilot
}: ReConversionReviewProps = {}) {
  const navigate = useNavigate();
  const { hasPermission } = useCurrentAuth();

  const [activeView, setActiveView] = useState<"feed_ai" | "radar" | "units">("feed_ai");
  const [sourceFilter, setSourceFilter] = useState<"ALL" | "COMPANY" | "SELF">("ALL");
  const [bucketFilter, setBucketFilter] = useState<string>("ALL");

  const [radarLoading, setRadarLoading] = useState(false);
  const [radar, setRadar] = useState<ReConversionRadarResponse | null>(null);
  const [nudgingId, setNudgingId] = useState<number | null>(null);

  // Built-in AI Deal Copilot drawer
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [copilotTitle, setCopilotTitle] = useState("");
  const [copilotLoading, setCopilotLoading] = useState(false);
  const [copilotData, setCopilotData] = useState<ReAiDealCopilot | null>(null);

  // 带看房号改选复盘
  const today = useMemo(() => new Date(), []);
  const firstOfMonth = useMemo(() => localDay(new Date(today.getFullYear(), today.getMonth(), 1)), [today]);
  const todayStr = useMemo(() => localDay(today), [today]);

  const [fromDate, setFromDate] = useState(firstOfMonth);
  const [throughDate, setThroughDate] = useState(todayStr);
  const [project, setProject] = useState<number | undefined>(undefined);
  const [projects, setProjects] = useState<ReProjectRow[]>([]);
  const [report, setReport] = useState<SalesReport | undefined>(undefined);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);

  const [task, setTask] = useState<UnitReview | undefined>(undefined);
  const [assignOpen, setAssignOpen] = useState(false);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [person, setPerson] = useState<number | undefined>(undefined);
  const [title, setTitle] = useState("");
  const [due, setDue] = useState(todayStr);

  const filteredStalledLeads = useMemo(() => {
    const list = radar?.stalledLeads || [];
    if (bucketFilter === "ALL") return list;
    return list.filter((item) => item.bottleneckType === bucketFilter);
  }, [radar, bucketFilter]);

  const stalledPager = useClientPagination(filteredStalledLeads, 10);
  const unitPager = useClientPagination(report?.units || [], 20);

  const radarSeq = useRef(0);
  const loadRadar = useCallback(async (src?: "ALL" | "COMPANY" | "SELF") => {
    setRadarLoading(true);
    const seq = ++radarSeq.current;
    setRadar(null);
    try {
      const data = await getReConversionRadar(src ?? sourceFilter);
      if (seq === radarSeq.current) setRadar(data);
    } catch (e) {
      toast.error(errMsg(e, "转化漏斗诊断读取失败"));
    } finally {
      if (seq === radarSeq.current) setRadarLoading(false);
    }
  }, [sourceFilter]);

  const loadUnitReview = useCallback(async () => {
    setBusy(true);
    setProblem("");
    try {
      const res = await readReview<SalesReport>("analytics/visit-conversion", {
        from: fromDate,
        through: throughDate,
        projectId: project
      });
      setReport(res);
    } catch (e) {
      setReport(undefined);
      setProblem(errMsg(e, "读取带看复盘失败"));
    } finally {
      setBusy(false);
    }
  }, [fromDate, throughDate, project]);

  useEffect(() => {
    void loadRadar();
    void listReProjects(false, { size: 50 }).then(setProjects).catch(() => undefined);
    void loadUnitReview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const copyScript = (script: string) => {
    void navigator.clipboard?.writeText(script);
    toast.success("参考话术已复制，请核实后发送");
  };

  const handleNudge = async (row: ReStalledLeadItem) => {
    if (nudgingId) return;
    setNudgingId(row.opportunityId);
    try {
      const res = await nudgeReOpportunityConversion(row.opportunityId, {
        actionTitle: row.suggestedAction
      });
      toast.success(`已给「${res.assignedTo}」创建内部督办，原约定不变`);
      window.dispatchEvent(new CustomEvent("re-refresh-reminders"));
      await loadRadar();
    } catch (e) {
      toast.error(errMsg(e, "创建内部督办失败"));
    } finally {
      setNudgingId(null);
    }
  };

  const openCopilot = async (row: ReStalledLeadItem) => {
    if (onOpenDealCopilot) {
      onOpenDealCopilot(row.opportunityId, row.title);
      return;
    }
    setCopilotTitle(row.title);
    setCopilotData(null);
    setCopilotOpen(true);
    setCopilotLoading(true);
    try {
      setCopilotData(await generateReDealCopilot(row.opportunityId));
    } catch (e) {
      toast.error(errMsg(e, "AI 谈单副驾驶加载失败"));
    } finally {
      setCopilotLoading(false);
    }
  };

  const openAssign = async (row: UnitReview) => {
    setTask(row);
    setPerson(undefined);
    setTitle("核实改选原因并补充楼盘资料");
    setDue(todayStr);
    try {
      setMembers(await estateTeamMembers());
    } catch {
      setMembers([]);
    }
    setAssignOpen(true);
  };

  const saveTask = async () => {
    if (!task || !person || !title.trim()) return;
    try {
      await postReview(`analytics/units/${task.id}/review-task`, {
        userId: person,
        title: title.trim(),
        due
      });
      setAssignOpen(false);
      toast.success("已加入负责人的工作计划");
    } catch (e) {
      toast.error(errMsg(e, "指派失败"));
    }
  };

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-fg">客户转化与投放分析</h2>
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedTabs
            size="sm"
            value={activeView}
            onChange={setActiveView}
            options={[
              { value: "feed_ai", label: "信息流投放与转化" },
              { value: "radar", label: "转化漏斗与督办" },
              { value: "units", label: "带看房号复盘" }
            ]}
          />
          {activeView === "radar" && (
            <>
              <Select
                size="sm"
                className="w-[150px]"
                value={sourceFilter}
                onValueChange={(v) => {
                  const next = v as "ALL" | "COMPANY" | "SELF";
                  setSourceFilter(next);
                  setBucketFilter("ALL");
                  void loadRadar(next);
                }}
                options={[
                  { value: "ALL", label: "全部渠道客资" },
                  { value: "COMPANY", label: "仅公司派单资源" },
                  { value: "SELF", label: "其他来源（含自拓）" }
                ]}
              />
              <Button variant="soft" size="sm" loading={radarLoading} onClick={() => void loadRadar()}>
                刷新诊断
              </Button>
            </>
          )}
        </div>
      </div>

      {activeView === "feed_ai" ? (
        renderFeedAiPanel ? renderFeedAiPanel() : <BuiltinFeedAiHub />
      ) : activeView === "radar" ? (
        <div className="flex flex-col gap-3.5">
          {radar && (
            <>
              <div className="flex flex-col gap-1.5 rounded-xl border border-brand-border bg-brand-soft/60 px-4 py-3.5">
                <span className="inline-flex self-start rounded-full bg-brand px-2.5 py-0.5 text-[11px] font-semibold text-brand-fg">
                  客户进展
                </span>
                <strong className="text-sm text-fg">{radar.aiHeadline}</strong>
                <p className="text-xs leading-relaxed text-fg-secondary">{radar.aiSummary}</p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {radar.prescriptions.map((p, idx) => (
                    <span
                      key={idx}
                      className="rounded-lg border border-brand-border bg-surface px-2.5 py-1 text-xs text-brand-text"
                    >
                      {p}
                    </span>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-12">
                <SurfaceCard className="lg:col-span-7">
                  <SectionCardHeader title="已分配客户进展" />
                  <div className="flex flex-col gap-3">
                    {radar.funnel.map((st) => (
                      <div key={st.stageKey} className="grid grid-cols-[140px_1fr_130px] items-center gap-3 text-xs">
                        <div>
                          <div className="font-semibold text-fg">{st.stageLabel}</div>
                          <div className="text-[11px] text-fg-muted">{st.hint}</div>
                        </div>
                        <div className="h-4 overflow-hidden rounded-full bg-surface-subtle">
                          <div
                            className="h-full rounded-full transition-all bg-brand"
                            style={{ width: `${st.rateFromTop}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-end gap-1.5">
                          <span className="font-bold tabular-nums text-fg">{st.count} 组</span>
                          {st.stageKey !== "TOTAL" && radar.funnel[0]?.count > 0 && (
                            <StatusBadge tone="primary">
                              占比 {st.rateFromTop}%
                            </StatusBadge>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </SurfaceCard>

                <SurfaceCard className="lg:col-span-5">
                  <SectionCardHeader title="各来源客户进展" />
                  <div className="flex flex-col gap-2.5">
                    {radar.channelComparison.map((ch) => (
                      <div key={ch.channelKey} className="rounded-xl border border-line-subtle bg-surface-subtle p-3 text-xs">
                        <div className="mb-2 flex items-center justify-between">
                          <strong className="text-fg">{ch.channelLabel}</strong>
                          <StatusBadge tone={ch.channelKey === "COMPANY" ? "primary" : "success"}>
                            共 {ch.totalLeads} 组
                          </StatusBadge>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div className="flex justify-between rounded bg-surface px-2 py-1">
                            <span className="text-fg-muted">已报备</span>
                            <b>{ch.filedLeads}</b>
                          </div>
                          <div className="flex justify-between rounded bg-surface px-2 py-1">
                            <span className="text-fg-muted">已到访</span>
                            <b>
                              {ch.totalLeads ? ch.visitedLeads + " (" + ch.visitRate + "%)" : "暂无样本"}
                            </b>
                          </div>
                          <div className="flex justify-between rounded bg-surface px-2 py-1">
                            <span className="text-fg-muted">报价获批</span>
                            <b>{ch.intentOrQuotedLeads}</b>
                          </div>
                          <div className="flex justify-between rounded bg-surface px-2 py-1">
                            <span className="text-fg-muted">认购签约</span>
                            <b className="text-success">
                              {ch.totalLeads ? ch.signedOrders + " (" + ch.signRate + "%)" : "暂无样本"}
                            </b>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </SurfaceCard>
              </div>

              <SurfaceCard>
                <SectionCardHeader
                  title={`待核实客户（${filteredStalledLeads.length} 组）`}
                  extra={
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { key: "ALL", label: `全部 (${radar.stalledLeads.length})` },
                        { key: "GOLDEN_24H_UNTOUCHED", label: `待首联 (${radar.bucketCounts.GOLDEN_24H_UNTOUCHED || 0})` },
                        { key: "FILED_NOT_VISITED", label: `已报备未到访 (${radar.bucketCounts.FILED_NOT_VISITED || 0})` },
                        { key: "VISITED_NO_QUOTE", label: `带看未获批报价 (${radar.bucketCounts.VISITED_NO_QUOTE || 0})` },
                        { key: "HIGH_INTENT_DORMANT", label: `高意向待复核 (${radar.bucketCounts.HIGH_INTENT_DORMANT || 0})` }
                      ].map((b) => (
                        <Button
                          key={b.key}
                          size="xs"
                          variant={bucketFilter === b.key ? "primary" : "outline"}
                          onClick={() => setBucketFilter(b.key)}
                        >
                          {b.label}
                        </Button>
                      ))}
                    </div>
                  }
                />

                {!filteredStalledLeads.length ? (
                  <EmptyState title="当前分类暂无待核实客户" />
                ) : (
                  <>
                    <DataTableShell>
                      <thead>
                        <tr>
                          <th className={TH_CLS}>客户与来源归属</th>
                          <th className={TH_CLS}>核实依据</th>
                          <th className={TH_CLS}>参考问句</th>
                          <th className={TH_CLS}>跟进操作</th>
                        </tr>
                      </thead>
                      <tbody>
                        {stalledPager.pagedRows.map((row) => (
                          <tr key={row.opportunityId} className="hover:bg-surface-hover/50">
                            <td className={TD_CLS}>
                              <div className="font-semibold text-fg">{row.title}</div>
                              <div className="mt-1 flex flex-wrap items-center gap-1">
                                <StatusBadge tone={row.originBadge === "公司资源" ? "primary" : "success"}>
                                  {row.originBadge}
                                </StatusBadge>
                                {row.acquisitionTag && <StatusBadge tone="warning">{row.acquisitionTag}</StatusBadge>}
                                <span className="text-[11px] text-fg-muted">负责：{row.ownerUserName}</span>
                              </div>
                            </td>
                            <td className={TD_CLS}>
                              <div className="mb-1 flex items-center gap-1.5">
                                <StatusBadge tone={bucketTone(row.bottleneckType)}>{row.bottleneckLabel}</StatusBadge>
                                <strong className="text-brand-text">{row.suggestedAction}</strong>
                              </div>
                              <div className="text-[11px] leading-relaxed text-fg-secondary">{row.diagnosis}</div>
                              {row.previousAgreement && <p className="mt-1 break-words text-xs text-brand-text">原回访安排　{row.previousAgreement}</p>}
                            </td>
                            <td className={TD_CLS}>
                              <div className="rounded-md border-l-2 border-brand bg-surface-subtle px-2.5 py-1.5 leading-relaxed text-fg-secondary">
                                {row.wechatBoostScript}
                              </div>
                            </td>
                            <td className={TD_CLS}>
                              <div className="flex flex-wrap gap-1.5">
                                <Button size="xs" variant="soft" onClick={() => copyScript(row.wechatBoostScript)}>
                                  复制话术
                                </Button>
                                <Button
                                  size="xs"
                                  variant="primary"
                                  disabled={!row.canNudge || row.nudgePending || !!nudgingId} loading={nudgingId === row.opportunityId}
                                  onClick={() => void handleNudge(row)}
                                >
                                  {row.nudgePending ? "已督办" : "内部督办"}
                                </Button>
                                <Button size="xs" variant="link" onClick={() => void openCopilot(row)}>
                                  AI副驾驶
                                </Button>
                                <Button
                                  size="xs"
                                  variant="ghost"
                                  onClick={() => navigate(`/apps/real_estate/customers/opportunities/${row.opportunityId}`)}
                                >
                                  档案
                                </Button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </DataTableShell>
                    <ReTablePager
                      page={stalledPager.page}
                      size={stalledPager.size}
                      total={stalledPager.total}
                      onPageChange={stalledPager.setPage}
                      onSizeChange={stalledPager.setSize}
                    />
                  </>
                )}
              </SurfaceCard>
            </>
          )}
        </div>
      ) : (
        <SurfaceCard>
          <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
            <Input type="date" className="h-8 w-[145px] text-xs" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
            <span className="text-fg-muted">至</span>
            <Input type="date" className="h-8 w-[145px] text-xs" value={throughDate} onChange={(e) => setThroughDate(e.target.value)} />
            <Select
              size="sm"
              className="w-[200px]"
              value={project ? String(project) : SENTINEL_ALL}
              onValueChange={(v) => setProject(v === SENTINEL_ALL ? undefined : Number(v))}
              options={[
                { value: SENTINEL_ALL, label: "所有项目" },
                ...projects.map((p) => ({ value: String(p.id), label: p.projectName }))
              ]}
            />
            <Button variant="primary" size="sm" loading={busy} onClick={() => void loadUnitReview()}>
              查看统计
            </Button>
          </div>

          {problem && <InlineAlert tone="danger" title={problem} className="mb-3" />}

          {report && (
            <>
              <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg border border-line-subtle bg-surface-subtle p-3">
                  <div className="text-xs text-fg-muted">邀约赴约率</div>
                  <div className="my-1 text-2xl font-bold text-fg">
                    {report.attendancePercent == null ? "无样本" : `${report.attendancePercent}%`}
                  </div>
                  <div className="text-[11px] text-fg-muted">
                    实到 {report.fulfilled} 组 / 到期已接受 {report.due} 组
                  </div>
                </div>
                <div className="rounded-lg border border-line-subtle bg-surface-subtle p-3">
                  <div className="text-xs text-fg-muted">提前双方取消</div>
                  <div className="my-1 text-2xl font-bold text-fg">{report.cancelled} 组</div>
                </div>
                <div className="rounded-lg border border-line-subtle bg-surface-subtle p-3">
                  <div className="text-xs text-fg-muted">自然到访</div>
                  <div className="my-1 text-2xl font-bold text-fg">{report.walkIns} 组</div>
                </div>
                <div className="rounded-lg border border-line-subtle bg-surface-subtle p-3">
                  <div className="text-xs text-fg-muted">净签约</div>
                  <div className="my-1 text-2xl font-bold text-success">{report.netSigned} 套</div>
                  <div className="text-[11px] text-fg-muted">
                    签约 {report.signed} 套 · 撤约 {report.rescinded} 套
                  </div>
                </div>
              </div>

              <h3 className="mb-2 text-sm font-semibold text-fg">看过后改选的房号</h3>
              <DataTableShell>
                <thead>
                  <tr>
                    <th className={TH_CLS}>项目</th>
                    <th className={TH_CLS}>房号</th>
                    <th className={TH_CLS}>实际带看组数</th>
                    <th className={TH_CLS}>改选组数</th>
                    <th className={TH_CLS}>原因待核</th>
                    <th className={TH_CLS}>已知原因</th>
                    {hasPermission("biz_real_estate:team") && <th className={TH_CLS}>跟进</th>}
                  </tr>
                </thead>
                <tbody>
                  {!unitPager.pagedRows.length ? (
                    <tr>
                      <td colSpan={hasPermission("biz_real_estate:team") ? 7 : 6} className="py-8 text-center text-xs text-fg-muted">
                        所选期间暂无已登记房号的实际带看
                      </td>
                    </tr>
                  ) : (
                    unitPager.pagedRows.map((row) => (
                      <tr key={row.id} className="hover:bg-surface-hover/50">
                        <td className={TD_CLS}>{row.project}</td>
                        <td className={TD_CLS}>{row.unitLabel}</td>
                        <td className={`${TD_CLS} tabular-nums`}>{row.samples}</td>
                        <td className={`${TD_CLS} tabular-nums`}>{row.changed}</td>
                        <td className={`${TD_CLS} tabular-nums`}>{row.unknownReasons}</td>
                        <td className={TD_CLS}>
                          价格 {row.priceReasons} · 户型 {row.layoutReasons} · 环境 {row.surroundingsReasons}
                        </td>
                        {hasPermission("biz_real_estate:team") && (
                          <td className={TD_CLS}>
                            <Button variant="link" size="xs" onClick={() => void openAssign(row)}>
                              派资料核查
                            </Button>
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </DataTableShell>
              <ReTablePager
                page={unitPager.page}
                size={unitPager.size}
                total={unitPager.total}
                onPageChange={unitPager.setPage}
                onSizeChange={unitPager.setSize}
              />
            </>
          )}
        </SurfaceCard>
      )}

      {/* 内置 AI 谈单副驾驶抽屉 */}
      <WorkspaceDrawer
        open={copilotOpen}
        onOpenChange={setCopilotOpen}
        title="AI 谈单副驾驶"
        subtitle={copilotTitle}
        width="560px"
      >
        {copilotLoading ? (
          <p className="text-xs text-fg-muted">正在生成实时赢单诊断与抗性破局话术...</p>
        ) : copilotData ? (
          <div className="flex flex-col gap-3 text-xs">
            <div className="flex items-center justify-between rounded-lg border border-brand-border bg-brand-soft/60 p-3">
              <div>
                <div className="text-fg-secondary">跟进规则评分</div>
                <strong className="text-xl text-brand-text">{copilotData.winProbability} 分</strong>
              </div>
              <StatusBadge tone="primary">{copilotData.temperature}</StatusBadge>
            </div>
            <div>
              <h4 className="mb-1 font-semibold text-fg">下一步最佳动作</h4>
              <p className="text-fg-secondary">{copilotData.nextBestAction}</p>
            </div>
            <div>
              <h4 className="mb-1 font-semibold text-fg">异议破局话术</h4>
              <div className="flex flex-col gap-2">
                {copilotData.objectionPlaybooks.map((pb, idx) => (
                  <div key={idx} className="rounded-lg border border-line-subtle bg-surface-subtle p-2.5">
                    <div className="font-semibold text-fg">异议：{pb.objection}</div>
                    <div className="mt-1 text-fg-secondary">{pb.responseScript}</div>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <h4 className="mb-1 font-semibold text-fg">微信跟进文案</h4>
              <div className="rounded-lg border border-line-subtle bg-surface-subtle p-2.5 text-fg-secondary">
                {copilotData.wechatFollowUpCopy}
              </div>
              <Button variant="link" size="xs" className="mt-1" onClick={() => copyScript(copilotData.wechatFollowUpCopy)}>
                复制微信话术
              </Button>
            </div>
          </div>
        ) : (
          <EmptyState title="暂无副驾驶分析数据" />
        )}
      </WorkspaceDrawer>

      {/* 指派资料核查弹窗 */}
      <ModalDialog
        open={assignOpen}
        onOpenChange={setAssignOpen}
        title="指派资料核查"
        maxWidth="460px"
        footer={
          <Button
            variant="primary"
            size="sm"
            disabled={!person || !due || !title.trim()}
            onClick={() => void saveTask()}
          >
            加入负责人工作计划
          </Button>
        }
      >
        <div className="flex flex-col gap-3 text-xs">
          <div className="font-medium text-fg">
            核查房号：{task?.project} {task?.unitLabel}
          </div>
          <div className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">负责人</span>
            <Select
              size="sm"
              value={person ? String(person) : SENTINEL_NONE}
              onValueChange={(v) => setPerson(v === SENTINEL_NONE ? undefined : Number(v))}
              options={[
                { value: SENTINEL_NONE, label: "请选择负责人" },
                ...members.map((m) => ({ value: String(m.id), label: m.label }))
              ]}
            />
          </div>
          <label className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">核查事项</span>
            <Input value={title} maxLength={160} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">完成日期</span>
            <Input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
          </label>
        </div>
      </ModalDialog>
    </section>
  );
}
