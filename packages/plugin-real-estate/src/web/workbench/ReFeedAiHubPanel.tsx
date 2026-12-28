import { useCallback, useEffect, useMemo, useState } from "react";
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
  SurfaceCard
} from "@saas-basics/ui";
import {
  dispatchDormantWakeupTasks,
  getAiIntentGrading,
  getDormantWakeupCandidates,
  getFeedRoiDashboard,
  getGoldenRescueRadar,
  getTeamCallPlaybook,
  getVisitConversionRadar,
  rescueReassignLead,
  saveAdChannelBudget,
  type AiIntentGradingResponse,
  type ChannelRoiRow,
  type DormantWakeupResponse,
  type FeedRoiDashboardResponse,
  type GoldenRescueResponse,
  type TeamCallPlaybookResponse,
  type VisitConversionResponse
} from "../../api";
import {
  copyTextWithToast,
  extractErrMsg,
  useWorkbenchAuth
} from "./_workbenchHelpers";
import { useClientPagination } from "./useTablePagination";
import { ReTablePager } from "./ReTablePager";
import {
  ReAiStandardsConfigPanel,
  ReCallDeepAnalysisDrawer
} from "./_ReFeedAiSubComponents";
import "./workbench.css";

type FeedAiTab = "roi" | "rescue" | "grading" | "wakeup" | "playbook" | "standards" | "visit";

function fmtMoney(n?: number): string {
  return "¥" + Number(n || 0).toLocaleString("zh-CN", { maximumFractionDigits: 0 });
}

export function ReFeedAiHubPanel() {
  const navigate = useNavigate();
  const { isCompanyAdmin, isTeamManager } = useWorkbenchAuth();

  const [activeTab, setActiveTab] = useState<FeedAiTab>("roi");
  const [loading, setLoading] = useState(false);

  const [roi, setRoi] = useState<FeedRoiDashboardResponse | null>(null);
  const [rescue, setRescue] = useState<GoldenRescueResponse | null>(null);
  const [grading, setGrading] = useState<AiIntentGradingResponse | null>(null);
  const [wakeup, setWakeup] = useState<DormantWakeupResponse | null>(null);
  const [playbook, setPlaybook] = useState<TeamCallPlaybookResponse | null>(null);
  const [visitRadar, setVisitRadar] = useState<VisitConversionResponse | null>(null);

  const [deepDrawerVisible, setDeepDrawerVisible] = useState(false);
  const [deepCallId, setDeepCallId] = useState<number | undefined>(undefined);

  // 1. 信息流预算弹窗
  const [budgetModalVisible, setBudgetModalVisible] = useState(false);
  const [budgetSaving, setBudgetSaving] = useState(false);
  const [budgetForm, setBudgetForm] = useState({
    budgetMonth: new Date().toISOString().slice(0, 7),
    channelCode: "",
    channelName: "",
    platformName: "抖音巨量",
    monthlySpend: 50000,
    reportedLeads: 300,
    remark: ""
  });

  // 2. 抢救改派
  const [reassigningId, setReassigningId] = useState<number | null>(null);

  // 3. 意向评级筛选
  const [gradeFilter, setGradeFilter] = useState<"ALL" | "A+" | "A" | "B" | "C">("ALL");

  // 4. 沉睡老客唤醒
  const [wakeupLoading, setWakeupLoading] = useState(false);
  const [wakeupDispatching, setWakeupDispatching] = useState(false);
  const [selectedWakeupIds, setSelectedWakeupIds] = useState<number[]>([]);
  const [wakeupQuery, setWakeupQuery] = useState({
    triggerType: "DISCOUNT_SPECIAL",
    projectName: "",
    hookDetail: ""
  });

  // Client-side pagination
  const rescueLeads = useMemo(() => rescue?.rescueLeads || [], [rescue]);
  const {
    page: rescuePage,
    setPage: setRescuePage,
    size: rescueSize,
    setSize: setRescueSize,
    total: rescueTotal,
    pagedRows: pagedRescueLeads
  } = useClientPagination(rescueLeads, 10);

  const filteredGrades = useMemo(() => {
    const list = grading?.items || [];
    if (gradeFilter === "ALL") return list;
    return list.filter((i) => i.grade === gradeFilter);
  }, [grading, gradeFilter]);

  const {
    page: gradePage,
    setPage: setGradePage,
    size: gradeSize,
    setSize: setGradeSize,
    total: gradeTotal,
    pagedRows: pagedGrades
  } = useClientPagination(filteredGrades, 10);

  const wakeupLeads = useMemo(() => wakeup?.leads || [], [wakeup]);
  const {
    page: wakeupPage,
    setPage: setWakeupPage,
    size: wakeupSize,
    setSize: setWakeupSize,
    total: wakeupTotal,
    pagedRows: pagedWakeups
  } = useClientPagination(wakeupLeads, 10);

  const visitLeads = useMemo(() => visitRadar?.leads || [], [visitRadar]);
  const {
    page: visitPage,
    setPage: setVisitPage,
    size: visitSize,
    setSize: setVisitSize,
    total: visitTotal,
    pagedRows: pagedVisitLeads
  } = useClientPagination(visitLeads, 10);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [r1, r2, r3, r4, r5, r6] = await Promise.all([
        getFeedRoiDashboard(),
        getGoldenRescueRadar(),
        getAiIntentGrading(),
        getDormantWakeupCandidates({ ...wakeupQuery }),
        getTeamCallPlaybook(),
        getVisitConversionRadar()
      ]);
      setRoi(r1);
      setRescue(r2);
      setGrading(r3);
      setWakeup(r4);
      setSelectedWakeupIds([]);
      setPlaybook(r5);
      setVisitRadar(r6);
    } catch (e: unknown) {
      toast.error(extractErrMsg(e, "加载信息流 AI 引擎数据失败"));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const openDeepCall = (id: number) => {
    setDeepCallId(id);
    setDeepDrawerVisible(true);
  };

  const openBudgetModal = (row?: ChannelRoiRow) => {
    if (row) {
      setBudgetForm({
        budgetMonth: row.budgetMonth,
        channelCode: row.channelCode,
        channelName: row.channelName,
        platformName: row.platformName,
        monthlySpend: Number(row.monthlySpend || 0),
        reportedLeads: row.totalLeads,
        remark: row.remark || ""
      });
    } else {
      setBudgetForm({
        budgetMonth: roi?.budgetMonth || new Date().toISOString().slice(0, 7),
        channelCode: "",
        channelName: "",
        platformName: "抖音巨量",
        monthlySpend: 50000,
        reportedLeads: 300,
        remark: ""
      });
    }
    setBudgetModalVisible(true);
  };

  const submitBudget = async () => {
    if (!budgetForm.channelName.trim()) {
      toast.warning("请填写信息流计划名称");
      return;
    }
    setBudgetSaving(true);
    try {
      setRoi(await saveAdChannelBudget({ ...budgetForm }));
      toast.success("信息流投放计划花费已更新，AI 已重新计算渠道 ROI");
      setBudgetModalVisible(false);
    } catch (e: unknown) {
      toast.error(extractErrMsg(e, "保存失败"));
    } finally {
      setBudgetSaving(false);
    }
  };

  const handleRescueReassign = async (oppId: number, targetUserId?: number) => {
    if (!targetUserId) {
      toast.warning("暂无可改派的目标顾问");
      return;
    }
    setReassigningId(oppId);
    try {
      const res = await rescueReassignLead(oppId, targetUserId);
      toast.success(`已发起转交，等待 ${res.newOwnerName} 签收，原顾问继续负责`);
      setRescue(await getGoldenRescueRadar());
    } catch (e: unknown) {
      toast.error(extractErrMsg(e, "改派失败"));
    } finally {
      setReassigningId(null);
    }
  };

  const runWakeupScan = async () => {
    setWakeupLoading(true);
    try {
      const res = await getDormantWakeupCandidates({ ...wakeupQuery });
      setWakeup(res);
      setSelectedWakeupIds([]);
      toast.success(`AI 已捞出 ${res.matchedCount} 组高匹配沉睡老客`);
    } catch (e: unknown) {
      toast.error(extractErrMsg(e, "扫描失败"));
    } finally {
      setWakeupLoading(false);
    }
  };

  const dispatchWakeup = async (ids?: number[]) => {
    const target = ids && ids.length ? ids : selectedWakeupIds;
    if (!target.length) {
      toast.warning("请先勾选要唤醒的沉睡老客");
      return;
    }
    setWakeupDispatching(true);
    try {
      const res = await dispatchDormantWakeupTasks({
        opportunityIds: target,
        triggerLabel: wakeupQuery.triggerType === "NEW_LAUNCH" ? "核对加推情况"
          : wakeupQuery.triggerType === "POLICY_RATE" ? "核对首付与利率" : "核对项目价格",
        projectName: wakeupQuery.projectName,
        hookDetail: wakeupQuery.hookDetail
      });
      toast.success(res.message);
      setSelectedWakeupIds([]);
    } catch (e: unknown) {
      toast.error(extractErrMsg(e, "下发失败"));
    } finally {
      setWakeupDispatching(false);
    }
  };

  const toggleWakeupRow = (oppId: number, checked: boolean) => {
    setSelectedWakeupIds((prev) =>
      checked ? (prev.includes(oppId) ? prev : [...prev, oppId]) : prev.filter((id) => id !== oppId)
    );
  };

  const allCurrentWakeupsSelected =
    pagedWakeups.some((r) => r.canDispatch) && pagedWakeups.every((r) => !r.canDispatch || selectedWakeupIds.includes(r.opportunityId));

  const toggleAllCurrentWakeups = (checked: boolean) => {
    const ids = pagedWakeups.filter((r) => r.canDispatch).map((r) => r.opportunityId);
    setSelectedWakeupIds((prev) =>
      checked
        ? [...new Set([...prev, ...ids])]
        : prev.filter((id) => !ids.includes(id))
    );
  };

  return (
    <div className="re-feed-hub" aria-busy={loading}>
      <SurfaceCard className="space-y-4">
        <SegmentedTabs<FeedAiTab>
          size="sm"
          value={activeTab}
          onChange={setActiveTab}
          options={[
            { label: "投放分析", value: "roi" },
            { label: "5分钟首呼", value: "rescue", badge: rescue?.totalAtRisk || 0 },
            { label: "意向评级", value: "grading", badge: grading?.aPlusCount || 0 },
            { label: "老客唤醒", value: "wakeup" },
            { label: "抗性话术库", value: "playbook" },
            { label: "规则配置", value: "standards" },
            { label: "带看攻坚", value: "visit", badge: visitRadar?.readyToPushCount || 0 }
          ]}
        />

        {/* 1. 投放分析 ROI */}
        {activeTab === "roi" && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              {roi && (
                <InlineAlert
                  tone="warning"
                  title={roi.aiExecutiveSummary}
                  className="flex-1"
                />
              )}
              {isCompanyAdmin && (
                <Button variant="primary" size="sm" onClick={() => openBudgetModal()}>
                  + 录入/调整花费
                </Button>
              )}
            </div>

            {roi && (
              <div className="re-feed-kpi-grid">
                <div className="re-feed-kpi">
                  <div className="re-feed-kpi-lbl">当月总花费 ({roi.budgetMonth})</div>
                  <div className="re-feed-kpi-val re-tabular">{roi.showCosts ? fmtMoney(roi.totalMonthlySpend) : "—"}</div>
                  <div className="re-feed-kpi-sub">共 {roi.channels.length} 个在投计划</div>
                </div>
                <div className="re-feed-kpi">
                  <div className="re-feed-kpi-lbl">线索总量 / 单条均价</div>
                  <div className="re-feed-kpi-val re-tabular">{roi.totalLeads} 条</div>
                  <div className="re-feed-kpi-sub">综合均价 {roi.showCosts && roi.totalLeads ? fmtMoney(roi.avgCostPerLead) : "—"} / 条</div>
                </div>
                <div className="re-feed-kpi">
                  <div className="re-feed-kpi-lbl">成单量 / 转化率</div>
                  <div className="re-feed-kpi-val danger re-tabular">
                    {roi.totalDeals} 单 ({roi.overallConversionPct}%)
                  </div>
                  <div className="re-feed-kpi-sub">单均获客成本 {roi.showCosts && roi.totalDeals ? fmtMoney(roi.avgCostPerDeal) : "—"}</div>
                </div>
                <div className="re-feed-kpi">
                  <div className="re-feed-kpi-lbl">已到访客户</div>
                  <div className="re-feed-kpi-val ok re-tabular">
                    {roi.channels.reduce((sum, row) => sum + row.visitCount, 0)} 组
                  </div>
                  <div className="re-feed-kpi-sub">仅统计已完成带看的客户</div>
                </div>
              </div>
            )}

            <div className="re-data-table-wrap">
              <table className="re-data-table">
                <thead>
                  <tr>
                    <th>投放计划</th>
                    <th>花费 / 线索</th>
                    <th>接通 / 有效通时</th>
                    <th className="text-center">意向率</th>
                    <th>成单 / 获客成本</th>
                    <th>复核建议</th>
                    {isCompanyAdmin && <th className="text-center">操作</th>}
                  </tr>
                </thead>
                <tbody>
                  {(roi?.channels || []).map((row) => (
                    <tr key={row.id}>
                      <td>
                        <strong>{row.channelName}</strong>
                        <div className="text-xs text-fg-muted">{row.platformName}</div>
                      </td>
                      <td className="re-tabular">
                        <div>
                          <strong>{roi?.showCosts ? fmtMoney(row.monthlySpend) : "—"}</strong>
                        </div>
                        <div className="text-xs text-fg-muted">
                          {row.totalLeads}条 · {roi?.showCosts && row.totalLeads ? fmtMoney(row.costPerLead) : "—"}/条
                        </div>
                      </td>
                      <td className="re-tabular">
                        <div>接通 {row.connectRatePct}%</div>
                        <div className="text-xs text-fg-muted">有效 {row.validCallRatePct}%</div>
                      </td>
                      <td className="text-center re-tabular">
                        <strong
                          style={{
                            color:
                              row.highIntentRatePct >= 20
                                ? "#16a34a"
                                : row.highIntentRatePct < 10
                                  ? "#dc2626"
                                  : "#d97706"
                          }}
                        >
                          {row.highIntentRatePct}%
                        </strong>
                      </td>
                      <td className="re-tabular">
                        <div>
                          <strong>{row.dealCount} 单</strong> (带看{row.visitCount})
                        </div>
                        <div className="text-xs text-fg-muted">成本 {roi?.showCosts && row.dealCount ? fmtMoney(row.costPerDeal) : "—"}</div>
                      </td>
                      <td>
                        <StatusBadge
                          tone={
                            row.aiDecisionType === "success"
                              ? "success"
                              : row.aiDecisionType === "danger"
                                ? "danger"
                                : "warning"
                          }
                          className="mb-1"
                        >
                          {row.aiDecision}
                        </StatusBadge>
                        <div className="text-xs text-fg-secondary">{row.aiReason}</div>
                      </td>
                      {isCompanyAdmin && (
                        <td className="text-center">
                          <Button variant="link" size="xs" onClick={() => openBudgetModal(row)}>
                            调预算
                          </Button>
                        </td>
                      )}
                    </tr>
                  ))}
                  {!roi?.channels?.length && (
                    <tr>
                      <td colSpan={isCompanyAdmin ? 7 : 6} className="py-8 text-center text-fg-muted">
                        {loading ? (
                          <span className="sb-delayed-loading">正在加载信息流 ROI 归因数据…</span>
                        ) : (
                          "暂无在投计划数据"
                        )}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 2. 黄金 5 分钟首呼抢救 */}
        {activeTab === "rescue" && (
          <div className="space-y-3">
            {rescue && (
              <InlineAlert
                tone={rescue.criticalOver5Min > 0 ? "danger" : "success"}
                title={rescue.aiSummary}
              />
            )}

            {rescue?.horseRaceRanking && rescue.horseRaceRanking.length > 0 && (
              <div className="re-feed-horse-strip">
                <div className="mb-1.5 text-xs font-semibold text-fg-secondary">
                  AI 顾问赛马配客榜（按真实有效通时率实时推荐）：
                </div>
                <div className="flex flex-wrap gap-2">
                  {rescue.horseRaceRanking.slice(0, 5).map((h, idx) => (
                    <StatusBadge
                      key={h.advisorUserId}
                      tone={idx === 0 ? "danger" : idx < 3 ? "success" : "neutral"}
                    >
                      #{idx + 1} {h.advisorName} · {h.horseScore}分 (有效通时率 {h.validRatePct}% · 在跟{" "}
                      {h.activeLeads} 客)
                    </StatusBadge>
                  ))}
                </div>
              </div>
            )}

            <div className="re-data-table-wrap">
              <table className="re-data-table">
                <thead>
                  <tr>
                    <th>新进信息流客户</th>
                    <th>超时与首呼状态</th>
                    <th>归属与改派建议</th>
                    <th>AI 未接/挂断破冰微信钩子</th>
                    <th>抢救动作</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedRescueLeads.map((row) => (
                    <tr key={row.opportunityId}>
                      <td>
                        <Button
                          variant="link"
                          size="xs"
                          className="p-0 font-semibold"
                          onClick={() => navigate(`/apps/real_estate/customers/opportunities/${row.opportunityId}`)}
                        >
                          {row.customerName}
                        </Button>
                        <div className="text-xs text-fg-muted">
                          {row.phoneMasked} · {row.sourceChannel}
                        </div>
                      </td>
                      <td>
                        <StatusBadge tone={row.urgencyLevel === "CRITICAL" ? "danger" : "warning"}>
                          已等待 {row.elapsedMinutes} 分钟
                        </StatusBadge>
                        <div className="mt-1 text-xs text-fg-muted">{row.rescueStatus}</div>
                      </td>
                      <td>
                        <div>
                          当前：<strong>{row.ownerUserName}</strong>
                        </div>
                        <div className="text-xs text-blue-600">
                          建议改派：<strong>{row.recommendedAdvisorName}</strong> ({row.recommendedReason})
                        </div>
                      </td>
                      <td>
                        <div className="re-feed-script-preview">{row.aiIcebreakerWechat}</div>
                      </td>
                      <td>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Button
                            size="xs"
                            variant="link"
                            onClick={() => void copyTextWithToast(row.aiIcebreakerWechat, "AI破冰微信钩子")}
                          >
                            复制破冰微信
                          </Button>
                          {isTeamManager &&
                            row.recommendedAdvisorId &&
                            row.recommendedAdvisorId !== row.ownerUserId && (
                              <Button
                                size="xs"
                                variant="dangerOutline"
                                loading={reassigningId === row.opportunityId}
                                onClick={() =>
                                  void handleRescueReassign(row.opportunityId, row.recommendedAdvisorId)
                                }
                              >
                                发起转交
                              </Button>
                            )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {pagedRescueLeads.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-fg-muted">
                        暂无超时待抢救线索
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <ReTablePager
              page={rescuePage}
              size={rescueSize}
              total={rescueTotal}
              onPageChange={setRescuePage}
              onSizeChange={setRescueSize}
            />
          </div>
        )}

        {/* 3. AI 录音/微信自动 A+ 必成客分级 */}
        {activeTab === "grading" && (
          <div className="space-y-3">
            {grading && <InlineAlert tone="info" title={grading.aiSummary} />}

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ["ALL", `全部 (${grading?.totalScanned || 0})`],
                  ["A+", `A+ 高意向 (${grading?.aPlusCount || 0})`],
                  ["A", `A 高潜 (${grading?.aCount || 0})`],
                  ["B", `B 级培育 (${grading?.bCount || 0})`],
                  ["C", `C 观望 (${grading?.cCount || 0})`]
                ] as const
              ).map(([val, label]) => (
                <Button
                  key={val}
                  size="xs"
                  variant={gradeFilter === val ? "primary" : "outline"}
                  onClick={() => {
                    setGradeFilter(val);
                    setGradePage(1);
                  }}
                >
                  {label}
                </Button>
              ))}
            </div>

            <div className="re-data-table-wrap">
              <table className="re-data-table">
                <thead>
                  <tr>
                    <th>AI 意向分级</th>
                    <th>客户 / 顾问</th>
                    <th>AI 捕捉的硬成交信号（来自真实录音与微信）</th>
                    <th>AI 推进动作建议</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedGrades.map((row) => (
                    <tr key={row.opportunityId}>
                      <td>
                        <StatusBadge
                          tone={
                            row.grade === "A+"
                              ? "danger"
                              : row.grade === "A"
                                ? "warning"
                                : row.grade === "B"
                                  ? "primary"
                                  : "neutral"
                          }
                        >
                          {row.gradeLabel} · {row.aiScore}分
                        </StatusBadge>
                        {row.hasRiskAlert && (
                          <div className="mt-1 text-[11px] text-red-600">含合规风控预警</div>
                        )}
                      </td>
                      <td>
                        <Button
                          variant="link"
                          size="xs"
                          className="p-0 font-semibold"
                          onClick={() => navigate(`/apps/real_estate/customers/opportunities/${row.opportunityId}`)}
                        >
                          {row.customerName}
                        </Button>
                        <div className="text-xs text-fg-muted">
                          {row.ownerUserName} · {row.sourceLabel}
                        </div>
                      </td>
                      <td>
                        <div className="mb-1 flex flex-wrap gap-1">
                          {row.buyingSignals.map((sig) => (
                            <StatusBadge key={sig} tone="success">
                              {sig}
                            </StatusBadge>
                          ))}
                        </div>
                        <div className="text-xs text-fg-muted">{row.evidenceSnippet}</div>
                      </td>
                      <td>{row.recommendedAction}</td>
                      <td>
                        <Button
                          size="xs"
                          variant="link"
                          onClick={() => void copyTextWithToast(row.closingScript, "AI 跟进话术")}
                        >
                          复制跟进话术
                        </Button>
                      </td>
                    </tr>
                  ))}
                  {pagedGrades.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-fg-muted">
                        当前筛选下暂无评级客户
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <ReTablePager
              page={gradePage}
              size={gradeSize}
              total={gradeTotal}
              onPageChange={setGradePage}
              onSizeChange={setGradeSize}
            />
          </div>
        )}

        {/* 4. 沉睡老客 AI 二次淘金唤醒 */}
        {activeTab === "wakeup" && (
          <div className="space-y-3">
            <SurfaceCard padding="sm" className="bg-surface-subtle">
              <div className="flex flex-wrap items-center gap-2">
                <div style={{ width: 220 }}>
                  <Select
                    size="sm"
                    value={wakeupQuery.triggerType}
                    onValueChange={(v) => setWakeupQuery((q) => ({ ...q, triggerType: v }))}
                    options={[
                      { value: "DISCOUNT_SPECIAL", label: "核对项目价格" },
                      { value: "NEW_LAUNCH", label: "核对加推情况" },
                      { value: "POLICY_RATE", label: "核对首付与利率" }
                    ]}
                  />
                </div>
                <Input
                  className="h-8 w-44 text-xs"
                  placeholder="待核实项目（选填）"
                  value={wakeupQuery.projectName}
                  onChange={(e) => setWakeupQuery((q) => ({ ...q, projectName: e.target.value }))}
                />
                <Input
                  className="h-8 min-w-[220px] flex-1 text-xs"
                  placeholder="内部备注（不发给客户）"
                  value={wakeupQuery.hookDetail}
                  onChange={(e) => setWakeupQuery((q) => ({ ...q, hookDetail: e.target.value }))}
                />
                <Button variant="primary" size="xs" loading={wakeupLoading} onClick={() => void runWakeupScan()}>
                  刷新回访清单
                </Button>
                <Button
                  variant="soft"
                  size="xs"
                  loading={wakeupDispatching}
                  onClick={() => void dispatchWakeup()}
                >
                  批量下发唤醒任务 ({selectedWakeupIds.length})
                </Button>
              </div>
              {wakeup?.estimatedValueHint && (
                <div className="mt-2 text-xs font-semibold text-emerald-600">
                  {wakeup.estimatedValueHint}
                </div>
              )}
            </SurfaceCard>

            <div className="re-data-table-wrap">
              <table className="re-data-table">
                <thead>
                  <tr>
                    <th style={{ width: 36 }}>
                      <input
                        type="checkbox"
                        checked={allCurrentWakeupsSelected}
                        onChange={(e) => toggleAllCurrentWakeups(e.target.checked)}
                      />
                    </th>
                    <th>历史沉睡老客</th>
                    <th>提醒权限</th>
                    <th>最近互动与建议</th>
                    <th>回访参考</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedWakeups.map((row) => (
                    <tr key={row.opportunityId}>
                      <td>
                        <input
                          type="checkbox"
                          disabled={!row.canDispatch}
                          checked={selectedWakeupIds.includes(row.opportunityId)}
                          onChange={(e) => toggleWakeupRow(row.opportunityId, e.target.checked)}
                        />
                      </td>
                      <td>
                        <Button
                          variant="link"
                          size="xs"
                          className="p-0 font-semibold"
                          onClick={() => navigate(`/apps/real_estate/customers/opportunities/${row.opportunityId}`)}
                        >
                          {row.customerName}
                        </Button>
                        <div className="text-xs text-fg-muted">
                          {row.ownerUserName} · 沉睡 {row.dormantDays} 天
                        </div>
                      </td>
                      <td>
                        <StatusBadge tone="neutral">
                          {row.canDispatch ? "可派发" : "只读"}
                        </StatusBadge>
                      </td>
                      <td>
                        <div className="font-semibold text-fg">{row.memoryAnchor}</div>
                        <div className="text-xs text-fg-muted">{row.wakeupHookReason}</div>
                      </td>
                      <td>
                        <div className="re-feed-script-preview">{row.aiWakeupWechatScript}</div>
                      </td>
                      <td>
                        <div className="flex items-center gap-1.5">
                          <Button
                            size="xs"
                            variant="link"
                            onClick={() => void copyTextWithToast(row.aiWakeupWechatScript, "回访参考")}
                          >
                            复制话术
                          </Button>
                          <Button
                            size="xs"
                            variant="ghost"
                            disabled={!row.canDispatch || wakeupDispatching}
                            onClick={() => void dispatchWakeup([row.opportunityId])}
                          >
                            派发提醒
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {pagedWakeups.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-fg-muted">
                        暂无匹配的沉睡老客
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <ReTablePager
              page={wakeupPage}
              size={wakeupSize}
              total={wakeupTotal}
              onPageChange={setWakeupPage}
              onSizeChange={setWakeupSize}
            />
          </div>
        )}

        {/* 5. 团队纵向录音基因库：抗性话术库 */}
        {activeTab === "playbook" && (
          <div className="space-y-3.5">
            {playbook && <InlineAlert tone="success" title={playbook.aiPlaybookSummary} />}

            <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-12">
              <SurfaceCard className="lg:col-span-5 space-y-2.5">
                <strong className="text-sm text-fg">客户高频隐性抗性 TOP 榜 & AI 标准化解策略</strong>
                <div className="re-data-table-wrap">
                  <table className="re-data-table">
                    <thead>
                      <tr>
                        <th>高频抗性</th>
                        <th>占比</th>
                        <th>AI 标准化解策略</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(playbook?.topObjections || []).map((row) => (
                        <tr key={row.objectionName}>
                          <td>{row.objectionName}</td>
                          <td className="re-tabular">
                            <strong className="text-red-600">{row.sharePct}%</strong>
                          </td>
                          <td>{row.aiCounterStrategy}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </SurfaceCard>

              <SurfaceCard className="lg:col-span-7 space-y-2.5">
                <strong className="text-sm text-fg">高分通话参考话术库</strong>
                {!playbook?.championQuotes?.length ? (
                  <EmptyState title="暂无参考话术" description="同步通话录音后自动提炼" />
                ) : (
                  <div>
                    {playbook.championQuotes.map((q, idx) => (
                      <div key={idx} className="re-feed-quote-row">
                        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <StatusBadge tone="success">{q.scenarioTag}</StatusBadge>
                            <span className="text-xs text-fg-muted">
                              来源顾问：{q.advisorName}（{q.callScore} 分）
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Button
                              size="xs"
                              variant="link"
                              onClick={() => void copyTextWithToast(q.quoteText, "参考话术")}
                            >
                              复制话术
                            </Button>
                            <Button
                              size="xs"
                              variant="ghost"
                              onClick={() => openDeepCall(q.callId)}
                            >
                              查看原录音分析
                            </Button>
                          </div>
                        </div>
                        <div className="text-[13px] leading-relaxed text-fg">“{q.quoteText}”</div>
                      </div>
                    ))}
                  </div>
                )}
              </SurfaceCard>
            </div>

            <SurfaceCard className="space-y-2.5">
              <strong className="text-sm text-fg">销售顾问 SOP 能力诊断与定向辅导矩阵</strong>
              <div className="re-data-table-wrap">
                <table className="re-data-table">
                  <thead>
                    <tr>
                      <th>销售顾问</th>
                      <th>剖析通次</th>
                      <th>平均 SOP 得分</th>
                      <th>顾问开口占比</th>
                      <th>核心优势动作</th>
                      <th>最大失分短板</th>
                      <th>AI 晨会定向辅导建议</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(playbook?.advisorCoachingBoard || []).map((row) => (
                      <tr key={row.advisorUserId}>
                        <td className="font-medium">{row.advisorName}</td>
                        <td className="re-tabular">{row.analyzedCalls}</td>
                        <td className="re-tabular">
                          <strong
                            style={{
                              color:
                                row.avgSopScore >= 80
                                  ? "#16a34a"
                                  : row.avgSopScore >= 60
                                    ? "#d97706"
                                    : "#dc2626"
                            }}
                          >
                            {row.avgSopScore} 分
                          </strong>
                        </td>
                        <td className="re-tabular">{row.avgTalkPct}%</td>
                        <td>{row.topStrength}</td>
                        <td>{row.biggestWeakness}</td>
                        <td>{row.coachingAdvice}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </SurfaceCard>
          </div>
        )}

        {/* 6. 多模型统一 AI 分析标准与底层话术知识库 */}
        {activeTab === "standards" && <ReAiStandardsConfigPanel />}

        {/* 7. AI 邀约带看攻坚 */}
        {activeTab === "visit" && (
          <div className="space-y-3">
            {visitRadar && <InlineAlert tone="success" title={visitRadar.aiSummary} />}

            {visitRadar && (
              <div className="re-feed-kpi-grid">
                <div className="re-feed-kpi">
                  <div className="re-feed-kpi-lbl">怕超预算 / 怕白跑</div>
                  <div className="re-feed-kpi-val danger re-tabular">{visitRadar.blockerBudgetCount} 组</div>
                  <div className="re-feed-kpi-sub">先发2套低总价一房一价表</div>
                </div>
                <div className="re-feed-kpi">
                  <div className="re-feed-kpi-lbl">家人意见未统一</div>
                  <div className="re-feed-kpi-val re-tabular">{visitRadar.blockerFamilyCount} 组</div>
                  <div className="re-feed-kpi-sub">打包实拍视频+周末家庭约看</div>
                </div>
                <div className="re-feed-kpi">
                  <div className="re-feed-kpi-lbl">嫌麻烦 / 没时间出门</div>
                  <div className="re-feed-kpi-val re-tabular">{visitRadar.blockerTimeCount} 组</div>
                  <div className="re-feed-kpi-sub">专车点对点 + 30分钟极速看</div>
                </div>
                <div className="re-feed-kpi">
                  <div className="re-feed-kpi-lbl">怕推销 / 防备心强</div>
                  <div className="re-feed-kpi-val ok re-tabular">{visitRadar.blockerDefenseCount} 组</div>
                  <div className="re-feed-kpi-sub">承诺绝不逼单 · 多盘客观横评</div>
                </div>
              </div>
            )}

            <div className="re-data-table-wrap">
              <table className="re-data-table">
                <thead>
                  <tr>
                    <th>未到访客户</th>
                    <th>约看优先级 / 真实卡点</th>
                    <th>AI 破冰邀约钩子</th>
                    <th>一键约看定制微信话术</th>
                    <th>攻坚动作</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedVisitLeads.map((row) => (
                    <tr key={row.opportunityId}>
                      <td>
                        <Button
                          variant="link"
                          size="xs"
                          className="p-0 font-semibold"
                          onClick={() => navigate(`/apps/real_estate/customers/opportunities/${row.opportunityId}`)}
                        >
                          {row.customerName}
                        </Button>
                        <div className="text-xs text-fg-muted">
                          {row.phoneMasked} · {row.ownerUserName}
                        </div>
                      </td>
                      <td>
                        <StatusBadge tone={row.visitPriorityScore >= 80 ? "danger" : "warning"}>
                          约看分 {row.visitPriorityScore} · {row.blockerLabel}
                        </StatusBadge>
                        <div className="mt-1 text-xs text-fg-muted">{row.blockerEvidence}</div>
                      </td>
                      <td>
                        <div className="text-xs font-medium text-fg">{row.recommendedVisitHook}</div>
                      </td>
                      <td>
                        <div className="re-feed-script-preview">{row.tailoredInviteWechatScript}</div>
                      </td>
                      <td>
                        <Button
                          size="xs"
                          variant="soft"
                          onClick={() =>
                            void copyTextWithToast(row.tailoredInviteWechatScript, "定制约看微信话术")
                          }
                        >
                          复制约看话术
                        </Button>
                      </td>
                    </tr>
                  ))}
                  {pagedVisitLeads.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-fg-muted">
                        暂无未到访待攻坚客户
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <ReTablePager
              page={visitPage}
              size={visitSize}
              total={visitTotal}
              onPageChange={setVisitPage}
              onSizeChange={setVisitSize}
            />
          </div>
        )}
      </SurfaceCard>

      <ReCallDeepAnalysisDrawer
        open={deepDrawerVisible}
        onOpenChange={setDeepDrawerVisible}
        callId={deepCallId}
      />

      {/* 录入/调整信息流计划花费弹窗 */}
      <ModalDialog
        open={budgetModalVisible}
        onOpenChange={setBudgetModalVisible}
        title="录入 / 调整信息流月度投放花费"
        maxWidth="480px"
        footer={
          <>
            <Button variant="outline" onClick={() => setBudgetModalVisible(false)}>
              取消
            </Button>
            <Button variant="primary" loading={budgetSaving} onClick={() => void submitBudget()}>
              保存并重算 ROI
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-fg-secondary">投放月份</label>
            <Input
              placeholder="YYYY-MM"
              value={budgetForm.budgetMonth}
              onChange={(e) => setBudgetForm((f) => ({ ...f, budgetMonth: e.target.value }))}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-fg-secondary">投放平台</label>
            <Select
              value={budgetForm.platformName}
              onValueChange={(v) => setBudgetForm((f) => ({ ...f, platformName: v }))}
              options={[
                { value: "抖音巨量", label: "抖音巨量" },
                { value: "微信朋友圈", label: "微信朋友圈" },
                { value: "百度搜索", label: "百度搜索" },
                { value: "小红书聚光", label: "小红书聚光" },
                { value: "贝壳/安居客端口", label: "贝壳/安居客端口" }
              ]}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-fg-secondary">计划名称 *</label>
            <Input
              placeholder="如：抖音-海淀学区三居信息流"
              value={budgetForm.channelName}
              onChange={(e) => setBudgetForm((f) => ({ ...f, channelName: e.target.value }))}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-fg-secondary">当月花费(元) *</label>
            <Input
              type="number"
              min={0}
              step={10000}
              value={budgetForm.monthlySpend}
              onChange={(e) => setBudgetForm((f) => ({ ...f, monthlySpend: Number(e.target.value) || 0 }))}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-fg-secondary">回传线索条数</label>
            <Input
              type="number"
              min={0}
              step={50}
              value={budgetForm.reportedLeads}
              onChange={(e) => setBudgetForm((f) => ({ ...f, reportedLeads: Number(e.target.value) || 0 }))}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-fg-secondary">备注</label>
            <Input
              value={budgetForm.remark}
              onChange={(e) => setBudgetForm((f) => ({ ...f, remark: e.target.value }))}
            />
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}

export default ReFeedAiHubPanel;
