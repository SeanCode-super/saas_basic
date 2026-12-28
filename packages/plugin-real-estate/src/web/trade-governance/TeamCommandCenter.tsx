import { ReAdvisorAiWorkbenchCard } from "../workbench/ReAdvisorAiWorkbenchCard";
import FunnelPanel from "./FunnelPanel";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { RefreshCw } from "lucide-react";
import {
  Button,
  Input,
  ModalDialog,
  SegmentedTabs,
  Select,
  StatusBadge,
  SurfaceCard
} from "@saas-basics/ui";
import {
  createReTeamCoaching,
  getReCockpitOrgTree,
  getReCockpitOverview,
  getReSubtreeDossier,
  saveReOrgTargets,
  type ReCockpitOverview,
  type ReOrgNodeItem,
  type ReOrgTreeResponse,
  type ReSubtreePerformanceDossier,
  type ReSubtreePeriodType
} from "../../api";
import { formatExactMoney } from "../../utils/re-money";
import { ReManagementAiBriefingPanel } from "../components/ReManagementAiBriefingPanel";
import { ReSubtreeManageDrawer } from "./ReSubtreeManageDrawer";
import {
  DataTableShell,
  ReTablePager,
  SENTINEL_ALL,
  TD_CLS,
  TH_CLS,
  errMsg,
  localDay,
  localMonth,
  localizeDeptType,
  useClientPagination,
  useCurrentAuth
} from "./_shared";

const PERIOD_OPTIONS: Array<{ label: string; value: ReSubtreePeriodType }> = [
  { label: "今日", value: "DAY" },
  { label: "本周", value: "WEEK" },
  { label: "本月", value: "MONTH" },
  { label: "本季", value: "QUARTER" },
  { label: "本年", value: "YEAR" },
  { label: "自定义", value: "CUSTOM" }
];

function formatDeltaBadge(val?: number | null) {
  const n = Number(val ?? 0);
  if (n > 0) return `↑ +${n}%`;
  if (n < 0) return `↓ ${n}%`;
  return "持平 0%";
}

function deltaBadgeCls(val?: number | null) {
  const n = Number(val ?? 0);
  if (n > 0) return "bg-emerald-100 text-emerald-700";
  if (n < 0) return "bg-rose-100 text-rose-700";
  return "bg-surface-subtle text-fg-muted";
}

interface TargetRowDraft {
  deptId: number;
  deptName: string;
  signedAmount: number;
  signedUnits: number;
  visitTarget: number;
}

export function TeamCommandCenter() {
  const navigate = useNavigate();
  const { hasPermission } = useCurrentAuth();
  const canAnalytics = hasPermission("biz_real_estate:analytics");
  const canTeam = hasPermission("biz_real_estate:team");
  const canGovernance = hasPermission("biz_real_estate:governance");

  const [loading, setLoading] = useState(true);
  const [orgTree, setOrgTree] = useState<ReOrgTreeResponse | null>(null);
  const [selectedDeptId, setSelectedDeptId] = useState<number | undefined>(undefined);
  const [periodMonth, setPeriodMonth] = useState(() => localMonth());
  const [periodType, setPeriodType] = useState<ReSubtreePeriodType>("MONTH");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [overview, setOverview] = useState<ReCockpitOverview | null>(null);
  const [periodDossier, setPeriodDossier] = useState<ReSubtreePerformanceDossier | null>(null);

  // Target decompose modal
  const [targetOpen, setTargetOpen] = useState(false);
  const [targetSaving, setTargetSaving] = useState(false);
  const [parentTargetTotal, setParentTargetTotal] = useState(0);
  const [targetRows, setTargetRows] = useState<TargetRowDraft[]>([]);

  // Coaching modal
  const [coachOpen, setCoachOpen] = useState(false);
  const [coachForm, setCoachForm] = useState<{
    ownerUserId: number; userName: string; title: string; dueDate: string; opportunityId?: number;
  }>({
    ownerUserId: 0,
    userName: "",
    title: "",
    dueDate: localDay(new Date(Date.now() + 86400_000))
  });

  // Subtree manage drawer
  const [manageOpen, setManageOpen] = useState(false);
  const [manageTargetType, setManageTargetType] = useState<"DEPT" | "USER">("DEPT");
  const [manageTargetId, setManageTargetId] = useState<number | undefined>(undefined);
  const [manageTargetName, setManageTargetName] = useState("");

  const overviewRequest = useRef(0);
  const loadTreeAndOverview = useCallback(
    async (deptOverride?: number | null) => {
      const request = ++overviewRequest.current;
      setOverview(null);
      const targetDept = deptOverride === undefined ? selectedDeptId : deptOverride ?? undefined;
      setLoading(true);
      try {
        const dossierParams: {
          deptId?: number;
          periodType: ReSubtreePeriodType;
          startDate?: string;
          endDate?: string;
        } = {
          deptId: targetDept,
          periodType
        };
        if (periodType === "CUSTOM" && customStart && customEnd) {
          dossierParams.startDate = customStart;
          dossierParams.endDate = customEnd;
        }
        const [tree, ov, ds] = await Promise.all([
          getReCockpitOrgTree(),
          getReCockpitOverview(targetDept, periodMonth),
          getReSubtreeDossier(dossierParams)
        ]);
        if (request !== overviewRequest.current) return;
        setOrgTree(tree);
        setOverview(ov);
        setPeriodDossier(ds);
      } catch (e) {
        if (request === overviewRequest.current) toast.error(errMsg(e, "加载组织指挥台失败"));
      } finally {
        if (request === overviewRequest.current) setLoading(false);
      }
    },
    [selectedDeptId, periodMonth, periodType, customStart, customEnd]
  );

  useEffect(() => {
    void loadTreeAndOverview();
  }, [loadTreeAndOverview]);

  // Flattened indented org selector options
  const orgSelectOptions = useMemo(() => {
    const nodes = orgTree?.nodes || [];
    const byParent = new Map<number | null, ReOrgNodeItem[]>();
    const ids = new Set(nodes.map((n) => n.id));
    for (const n of nodes) {
      const p = n.parentId && ids.has(n.parentId) ? n.parentId : null;
      const arr = byParent.get(p) || [];
      arr.push(n);
      byParent.set(p, arr);
    }
    const opts: Array<{ value: string; label: string }> = [];
    if (orgTree?.companyWide) {
      opts.push({ value: SENTINEL_ALL, label: "全部组织（集团视角）" });
    }
    const walk = (parentId: number | null, depth: number) => {
      const list = byParent.get(parentId) || [];
      for (const n of list) {
        const prefix = depth > 0 ? `${"　".repeat(depth)}└ ` : "";
        opts.push({
          value: String(n.id),
          label: `${prefix}[${localizeDeptType(n.deptType)}] ${n.deptName} (${n.memberCount}人)`
        });
        walk(n.id, depth + 1);
      }
    };
    walk(null, 0);
    return opts;
  }, [orgTree]);

  const breadcrumbs = useMemo(() => {
    const nodes = orgTree?.nodes || [];
    const map = new Map<number, ReOrgNodeItem>();
    for (const n of nodes) map.set(n.id, n);
    const trail: ReOrgNodeItem[] = [];
    let cursor = selectedDeptId;
    while (cursor && map.has(cursor)) {
      const cur = map.get(cursor)!;
      trail.unshift(cur);
      cursor = cur.parentId && map.has(cur.parentId) ? cur.parentId : undefined;
    }
    return trail;
  }, [orgTree, selectedDeptId]);

  const childPager = useClientPagination(overview?.childNodes || [], 10);
  const memberPager = useClientPagination(overview?.memberRankings || [], 20);
  const splitSumAmount = targetRows.reduce((acc, r) => acc + Number(r.signedAmount || 0), 0);

  const openDeptManage = (deptId?: number, deptName?: string) => {
    setManageTargetType("DEPT");
    setManageTargetId(deptId);
    setManageTargetName(deptName || overview?.activeDeptName || "管辖范围");
    setManageOpen(true);
  };

  const openUserManage = (userId: number, userName: string) => {
    setManageTargetType("USER");
    setManageTargetId(userId);
    setManageTargetName(userName);
    setManageOpen(true);
  };

  const openTargetDecompose = () => {
    if (!overview) return;
    const children = overview.childNodes || [];
    if (children.length > 0) {
      setParentTargetTotal(Number(overview.kpis.targetSignedAmount || 0));
      setTargetRows(
        children.map((c) => ({
          deptId: c.deptId,
          deptName: c.deptName,
          signedAmount: Number(c.targetSignedAmount || 0),
          signedUnits: Number(c.targetSignedUnits || 0),
          visitTarget: 0
        }))
      );
    } else if (overview.activeDeptId) {
      setParentTargetTotal(Number(overview.kpis.targetSignedAmount || 0));
      setTargetRows([
        {
          deptId: overview.activeDeptId,
          deptName: overview.activeDeptName,
          signedAmount: Number(overview.kpis.targetSignedAmount || 0),
          signedUnits: Number(overview.kpis.targetSignedUnits || 0),
          visitTarget: 0
        }
      ]);
    } else {
      toast.warning("当前组织范围暂无可拆解的部门节点");
      return;
    }
    setTargetOpen(true);
  };

  const splitEvenly = () => {
    if (!targetRows.length || parentTargetTotal <= 0) return;
    const avg = Math.round((parentTargetTotal / targetRows.length) * 100) / 100;
    setTargetRows((prev) => prev.map((r) => ({ ...r, signedAmount: avg })));
  };

  const submitTargets = async () => {
    setTargetSaving(true);
    try {
      await saveReOrgTargets(
        targetRows.map((r) => ({
          deptId: r.deptId,
          parentDeptId: selectedDeptId ?? null,
          periodMonth,
          signedAmount: Number(r.signedAmount || 0),
          signedUnits: Number(r.signedUnits || 0),
          visitTarget: Number(r.visitTarget || 0)
        }))
      );
      toast.success(`${periodMonth} 多级组织目标已下发保存`);
      setTargetOpen(false);
      await loadTreeAndOverview();
    } catch (e) {
      toast.error(errMsg(e, "保存目标失败"));
    } finally {
      setTargetSaving(false);
    }
  };

  const openCoach = (row: { userId: number; userName: string; quadrantTag: string }) => {
    setCoachForm({
      ownerUserId: row.userId,
      userName: row.userName,
      title: row.quadrantTag.includes("陪访")
        ? `安排重点客户陪访与谈单复盘（${row.userName}）`
        : `1对1业绩辅导与客户盘点（${row.userName}）`,
      dueDate: localDay(new Date(Date.now() + 86400_000))
    });
    setCoachOpen(true);
  };

  const submitCoach = async () => {
    if (!coachForm.title.trim()) {
      toast.warning("请填写辅导或陪访事项");
      return;
    }
    try {
      await createReTeamCoaching({
        ownerUserId: coachForm.ownerUserId,
        opportunityId: coachForm.opportunityId,
        title: coachForm.title.trim(),
        dueDate: coachForm.dueDate
      });
      toast.success(`已向 ${coachForm.userName} 下发陪访/辅导任务`);
      setCoachOpen(false);
    } catch (e) {
      toast.error(errMsg(e, "下发陪访失败"));
    }
  };

  const jumpPage = (path: string) => navigate(`/apps/real_estate/${path}`);
  const pending = overview?.pendingActions;
  const hasPending = Boolean(
    pending &&
      (pending.overdueOpportunities > 0 ||
        pending.pendingQuotes > 0 ||
        pending.pendingCoops > 0 ||
        pending.pendingLeaves > 0 ||
        pending.pendingOrphans > 0 ||
        pending.openDisputes > 0)
  );

  const achPct = periodDossier ? periodDossier.kpis.achievementPct : overview?.kpis.achievementPct ?? 0;

  return (
    <section className="space-y-3">
      {/* 顶部指挥台操作条 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-[18px] font-bold text-fg">组织指挥台</h2>
            {orgSelectOptions.length > 0 && (
              <Select
                className="w-[260px]"
                size="sm"
                value={selectedDeptId ? String(selectedDeptId) : SENTINEL_ALL}
                onValueChange={(v) => setSelectedDeptId(v === SENTINEL_ALL ? undefined : Number(v))}
                options={orgSelectOptions}
              />
            )}
          </div>
          {breadcrumbs.length > 0 && (
            <div className="flex flex-wrap items-center gap-1 text-xs">
              {orgTree?.companyWide && (
                <button
                  type="button"
                  className="text-brand hover:underline cursor-pointer"
                  onClick={() => setSelectedDeptId(undefined)}
                >
                  全部组织
                </button>
              )}
              {breadcrumbs.map((b) => (
                <span key={b.id} className="inline-flex items-center gap-1">
                  <span className="text-fg-muted">/</span>
                  <button
                    type="button"
                    className="text-brand hover:underline cursor-pointer"
                    onClick={() => setSelectedDeptId(b.id)}
                  >
                    {b.deptName}
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SegmentedTabs
            size="sm"
            value={periodType}
            onChange={(v) => setPeriodType(v as ReSubtreePeriodType)}
            options={PERIOD_OPTIONS}
          />
          {periodType === "CUSTOM" ? (
            <div className="flex items-center gap-1">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="h-7 rounded-md border border-line bg-surface px-2 text-xs text-fg"
              />
              <span className="text-xs text-fg-muted">~</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="h-7 rounded-md border border-line bg-surface px-2 text-xs text-fg"
              />
            </div>
          ) : (
            <input
              type="month"
              value={periodMonth}
              onChange={(e) => e.target.value && setPeriodMonth(e.target.value)}
              className="h-7 rounded-md border border-line bg-surface px-2 text-xs text-fg"
            />
          )}
          <Button variant="primary" size="xs" onClick={() => openDeptManage(selectedDeptId, overview?.activeDeptName)}>
            穿透管理
          </Button>
          {canTeam && (
            <Button variant="soft" size="xs" onClick={openTargetDecompose}>
              拆解目标
            </Button>
          )}
          {canAnalytics && (
            <Button variant="outline" size="xs" onClick={() => window.open("/real-estate-screen", "_blank")}>
              经营大屏
            </Button>
          )}
          {canGovernance && (
            <Button variant="outline" size="xs" onClick={() => jumpPage("settings/access")}>
              权限治理
            </Button>
          )}
          <Button variant="outline" size="xs" loading={loading} onClick={() => void loadTreeAndOverview()}>
            <RefreshCw className="h-3.5 w-3.5" />
            刷新
          </Button>
        </div>
      </div>

      {hasPermission("biz_real_estate:query") && (canTeam || hasPermission("biz_real_estate:manage")) && (
        <ReAdvisorAiWorkbenchCard key={selectedDeptId || "all"} team deptId={selectedDeptId} refreshKey={overview}
          onOpenCustomer={id => jumpPage("customers/opportunities/" + id)}
          onCoach={canTeam ? item => {
            setCoachForm({ opportunityId: item.opportunityId, ownerUserId: item.ownerUserId, userName: item.ownerUserName || "顾问",
              title: "跟进辅导 · " + item.whyNow, dueDate: localDay(new Date(Date.now() + 86400_000)) });
            setCoachOpen(true);
          } : undefined} />
      )}

      {/* 管理侧 AI 经营参谋 */}
      {canAnalytics && <ReManagementAiBriefingPanel deptId={selectedDeptId} month={periodMonth} />}

      {/* 待办干预条 */}
      {hasPending && pending && (
        <SurfaceCard className="p-3">
          <div className="flex flex-wrap items-center gap-2">
            <strong className="text-xs text-fg">待处理事项：</strong>
            {pending.overdueOpportunities > 0 && (
              <Button variant="dangerOutline" size="xs" onClick={() => jumpPage("team/pipeline")}>
                逾期未跟进 {pending.overdueOpportunities}
              </Button>
            )}
            {pending.pendingQuotes > 0 && (
              <Button variant="outline" size="xs" onClick={() => jumpPage("contracts/quotes")}>
                待批报价折扣 {pending.pendingQuotes}
              </Button>
            )}
            {pending.pendingCoops > 0 && (
              <Button variant="outline" size="xs" onClick={() => jumpPage("team/cooperation")}>
                待确认跨店联卖 {pending.pendingCoops}
              </Button>
            )}
            {pending.pendingLeaves > 0 && (
              <Button variant="outline" size="xs" onClick={() => jumpPage("oa/leave")}>
                待批请假代班 {pending.pendingLeaves}
              </Button>
            )}
            {pending.pendingOrphans > 0 && (
              <Button variant="outline" size="xs" onClick={() => jumpPage("contracts/claims")}>
                无主成交认领 {pending.pendingOrphans}
              </Button>
            )}
            {pending.openDisputes > 0 && (
              <Button variant="dangerOutline" size="xs" onClick={() => jumpPage("commissions/disputes")}>
                佣金异议 {pending.openDisputes}
              </Button>
            )}
          </div>
        </SurfaceCard>
      )}

      {/* 核心 KPI 4 列 */}
      {overview && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <SurfaceCard className="p-3.5">
            <div className="mb-1 flex items-center justify-between gap-2 text-xs text-fg-muted">
              <span>当期签约额</span>
              {periodDossier?.comparison && (
                <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${deltaBadgeCls(periodDossier.comparison.gmvDeltaPct)}`}>
                  {formatDeltaBadge(periodDossier.comparison.gmvDeltaPct)}
                </span>
              )}
            </div>
            <div className="text-[19px] font-bold text-brand tabular-nums">
              {formatExactMoney(periodDossier ? periodDossier.kpis.signedGmv : overview.kpis.signedGmv)}
            </div>
            <div className="mt-1 text-xs text-fg-muted">
              签约 {periodDossier ? periodDossier.kpis.signedOrders : overview.kpis.signedOrders} 套 · 认购{" "}
              {periodDossier ? periodDossier.kpis.subscribedOrders : overview.kpis.subscribedOrders}
            </div>
          </SurfaceCard>

          <SurfaceCard className="p-3.5">
            <div className="mb-1 text-xs text-fg-muted">目标达成率</div>
            <div className={`text-[19px] font-bold tabular-nums ${achPct >= 80 ? "text-emerald-600" : "text-amber-600"}`}>
              {achPct}%
            </div>
            <div className="mt-1 text-xs text-fg-muted">
              目标 {formatExactMoney(periodDossier ? periodDossier.kpis.targetAmount : overview.kpis.targetSignedAmount)}
            </div>
          </SurfaceCard>

          <SurfaceCard className="p-3.5">
            <div className="mb-1 flex items-center justify-between gap-2 text-xs text-fg-muted">
              <span>当期实收回款</span>
              {periodDossier?.comparison && (
                <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${deltaBadgeCls(periodDossier.comparison.cashDeltaPct)}`}>
                  {formatDeltaBadge(periodDossier.comparison.cashDeltaPct)}
                </span>
              )}
            </div>
            <div className="text-[19px] font-bold text-fg tabular-nums">
              {formatExactMoney(
                periodDossier
                  ? periodDossier.kpis.cashReceived
                  : overview.kpis.cashReceived + overview.kpis.agencyFeeReceived
              )}
            </div>
            <div className="mt-1 text-xs text-fg-muted">
              计提佣金 {formatExactMoney(overview.kpis.accruedCommission)}
            </div>
          </SurfaceCard>

          <SurfaceCard className="p-3.5">
            <div className="mb-1 flex items-center justify-between gap-2 text-xs text-fg-muted">
              <span>当期带看量</span>
              {periodDossier?.comparison && (
                <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${deltaBadgeCls(periodDossier.comparison.visitsDeltaPct)}`}>
                  {formatDeltaBadge(periodDossier.comparison.visitsDeltaPct)}
                </span>
              )}
            </div>
            <div className="text-[19px] font-bold text-fg tabular-nums">
              {periodDossier ? periodDossier.kpis.periodVisits : overview.kpis.periodVisits}
            </div>
            <div className="mt-1 text-xs text-fg-muted">
              活跃客户 {periodDossier ? periodDossier.kpis.activeOpportunities : overview.kpis.activeOpportunities} · 逾期{" "}
              {overview.kpis.overdueOpportunities}
            </div>
          </SurfaceCard>
        </div>
      )}

      {/* 下级组织对比 */}
      {Boolean(overview?.childNodes?.length) && (
        <SurfaceCard className="p-4">
          <div className="mb-3 flex items-center justify-between">
            <strong className="text-sm font-semibold text-fg">下级组织对比</strong>
            {canTeam && (
              <Button variant="link" size="xs" onClick={openTargetDecompose}>
                调整下级月度目标
              </Button>
            )}
          </div>
          <DataTableShell>
            <thead>
              <tr>
                <th className={TH_CLS}>下级组织</th>
                <th className={`${TH_CLS} text-center`}>人数</th>
                <th className={`${TH_CLS} text-center`}>活跃/逾期</th>
                <th className={`${TH_CLS} text-center`}>带看</th>
                <th className={TH_CLS}>签约额 / 套数</th>
                <th className={TH_CLS}>月度目标</th>
                <th className={TH_CLS}>达成率</th>
                <th className={`${TH_CLS} text-center`}>操作</th>
              </tr>
            </thead>
            <tbody>
              {childPager.pagedRows.map((row) => (
                <tr key={row.deptId} className="hover:bg-surface-subtle/50">
                  <td className={TD_CLS}>
                    <button
                      type="button"
                      className="inline-flex items-center gap-1.5 font-medium text-brand hover:underline cursor-pointer"
                      onClick={() => setSelectedDeptId(row.deptId)}
                    >
                      <span>{row.deptName}</span>
                      {row.childCount > 0 && <StatusBadge tone="neutral">{row.childCount}级</StatusBadge>}
                    </button>
                  </td>
                  <td className={`${TD_CLS} text-center tabular-nums`}>{row.memberCount}</td>
                  <td className={`${TD_CLS} text-center tabular-nums`}>
                    {row.activeOpportunities} /{" "}
                    {row.overdueOpportunities > 0 ? (
                      <StatusBadge tone="danger">{row.overdueOpportunities}</StatusBadge>
                    ) : (
                      "0"
                    )}
                  </td>
                  <td className={`${TD_CLS} text-center tabular-nums`}>{row.periodVisits}</td>
                  <td className={`${TD_CLS} tabular-nums`}>
                    <strong>{formatExactMoney(row.signedGmv)}</strong>{" "}
                    <span className="text-fg-muted">{row.signedOrders}套</span>
                  </td>
                  <td className={`${TD_CLS} tabular-nums`}>{formatExactMoney(row.targetSignedAmount)}</td>
                  <td className={TD_CLS}>
                    <div className="flex items-center gap-2">
                      <div className="h-2 w-20 overflow-hidden rounded-full bg-surface-hover">
                        <div
                          className="h-full rounded-full bg-brand"
                          style={{ width: `${Math.min(100, Number(row.achievementPct || 0))}%` }}
                        />
                      </div>
                      <span className="text-[11px] tabular-nums">{row.achievementPct}%</span>
                    </div>
                  </td>
                  <td className={`${TD_CLS} text-center`}>
                    <Button variant="link" size="xs" onClick={() => openDeptManage(row.deptId, row.deptName)}>
                      穿透治理
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTableShell>
          <ReTablePager
            total={childPager.total}
            page={childPager.page}
            size={childPager.size}
            onPageChange={childPager.setPage}
            onSizeChange={childPager.setSize}
          />
        </SurfaceCard>
      )}

      {overview && overview.periodMonth === periodMonth && (
        <SurfaceCard className="p-4">
          <FunnelPanel key={periodMonth + "/" + selectedDeptId} stages={overview.funnel}
            month={periodMonth} deptId={selectedDeptId} onOpen={id => jumpPage("customers/opportunities/" + id)} />
        </SurfaceCard>
      )}

      {/* 团队成员效能诊断表 */}
      {overview && (
        <SurfaceCard className="p-4">
          <div className="mb-3 text-sm font-semibold text-fg">
            团队成员效能诊断（{overview.memberRankings.length} 人）
          </div>
          <DataTableShell>
            <thead>
              <tr>
                <th className={TH_CLS}>员工</th>
                <th className={TH_CLS}>所属组织</th>
                <th className={`${TH_CLS} text-center`}>活跃/逾期</th>
                <th className={`${TH_CLS} text-center`}>带看</th>
                <th className={TH_CLS}>签约额 / 套</th>
                <th className={`${TH_CLS} text-center`}>转化率</th>
                <th className={TH_CLS}>诊断象限</th>
                <th className={`${TH_CLS} text-center`}>操作</th>
              </tr>
            </thead>
            <tbody>
              {memberPager.pagedRows.map((row) => (
                <tr key={row.userId} className="hover:bg-surface-subtle/50">
                  <td className={TD_CLS}>
                    <button
                      type="button"
                      className="font-medium text-brand hover:underline cursor-pointer"
                      onClick={() => openUserManage(row.userId, row.userName)}
                    >
                      {row.userName}
                    </button>
                  </td>
                  <td className={TD_CLS}>{row.deptName}</td>
                  <td className={`${TD_CLS} text-center tabular-nums`}>
                    {row.activeOpportunities} /{" "}
                    {row.overdueOpportunities > 0 ? (
                      <StatusBadge tone="danger">{row.overdueOpportunities}</StatusBadge>
                    ) : (
                      "0"
                    )}
                  </td>
                  <td className={`${TD_CLS} text-center tabular-nums`}>{row.periodVisits}</td>
                  <td className={`${TD_CLS} tabular-nums`}>
                    {formatExactMoney(row.signedGmv)} <span className="text-fg-muted">{row.signedOrders}套</span>
                  </td>
                  <td className={`${TD_CLS} text-center tabular-nums`}>{row.conversionPct}%</td>
                  <td className={TD_CLS}>
                    <StatusBadge
                      tone={
                        row.quadrantTag.includes("明星")
                          ? "success"
                          : row.quadrantTag.includes("需陪访")
                            ? "warning"
                            : row.quadrantTag.includes("需派单")
                              ? "danger"
                              : "neutral"
                      }
                    >
                      {row.quadrantTag}
                    </StatusBadge>
                  </td>
                  <td className={`${TD_CLS} text-center`}>
                    <div className="inline-flex items-center gap-2">
                      <Button variant="link" size="xs" onClick={() => openUserManage(row.userId, row.userName)}>
                        穿透
                      </Button>
                      {canTeam && (
                        <Button variant="ghost" size="xs" onClick={() => openCoach(row)}>
                          陪访
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTableShell>
          <ReTablePager
            total={memberPager.total}
            page={memberPager.page}
            size={memberPager.size}
            onPageChange={memberPager.setPage}
            onSizeChange={memberPager.setSize}
          />
        </SurfaceCard>
      )}

      {/* 多级目标批量拆解弹窗 */}
      <ModalDialog
        open={targetOpen}
        onOpenChange={setTargetOpen}
        title={`拆解下发 ${periodMonth} 组织目标`}
        maxWidth="680px"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setTargetOpen(false)}>
              取消
            </Button>
            <Button variant="primary" size="sm" loading={targetSaving} onClick={() => void submitTargets()}>
              确认下发目标
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <span>上级总目标（元）：</span>
              <Input
                type="number"
                className="w-40"
                value={String(parentTargetTotal)}
                onChange={(e) => setParentTargetTotal(Number(e.target.value) || 0)}
              />
              <Button variant="outline" size="xs" onClick={splitEvenly}>
                按子组织均分
              </Button>
            </div>
            <StatusBadge tone={splitSumAmount >= parentTargetTotal ? "success" : "warning"}>
              当前已拆解合计：{formatExactMoney(splitSumAmount)}
            </StatusBadge>
          </div>
          <DataTableShell>
            <thead>
              <tr>
                <th className={TH_CLS}>组织节点</th>
                <th className={TH_CLS}>签约金额目标（元）</th>
                <th className={TH_CLS}>签约套数</th>
                <th className={TH_CLS}>带看目标</th>
              </tr>
            </thead>
            <tbody>
              {targetRows.map((row, idx) => (
                <tr key={row.deptId}>
                  <td className={TD_CLS}>{row.deptName}</td>
                  <td className={TD_CLS}>
                    <Input
                      type="number"
                      value={String(row.signedAmount)}
                      onChange={(e) =>
                        setTargetRows((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, signedAmount: Number(e.target.value) || 0 } : item))
                        )
                      }
                    />
                  </td>
                  <td className={TD_CLS}>
                    <Input
                      type="number"
                      value={String(row.signedUnits)}
                      onChange={(e) =>
                        setTargetRows((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, signedUnits: Number(e.target.value) || 0 } : item))
                        )
                      }
                    />
                  </td>
                  <td className={TD_CLS}>
                    <Input
                      type="number"
                      value={String(row.visitTarget)}
                      onChange={(e) =>
                        setTargetRows((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, visitTarget: Number(e.target.value) || 0 } : item))
                        )
                      }
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTableShell>
        </div>
      </ModalDialog>

      {/* 安排陪访 / 辅导弹窗 */}
      <ModalDialog
        open={coachOpen}
        onOpenChange={setCoachOpen}
        title={`安排陪访 / 辅导 · ${coachForm.userName}`}
        maxWidth="460px"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setCoachOpen(false)}>
              取消
            </Button>
            <Button variant="primary" size="sm" onClick={() => void submitCoach()}>
              下发到员工工作台
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="space-y-1">
            <label className="text-xs font-medium text-fg-secondary">辅导 / 陪访内容 *</label>
            <Input
              value={coachForm.title}
              onChange={(e) => setCoachForm((p) => ({ ...p, title: e.target.value }))}
              placeholder="如：周六下午陪访陈女士复看17栋1203"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-fg-secondary">计划日期 *</label>
            <input
              type="date"
              value={coachForm.dueDate}
              onChange={(e) => setCoachForm((p) => ({ ...p, dueDate: e.target.value }))}
              className="h-9 w-full rounded-lg border border-line bg-surface px-3 text-xs text-fg"
            />
          </div>
        </div>
      </ModalDialog>

      {/* 任意层级穿透管理抽屉 */}
      <ReSubtreeManageDrawer
        open={manageOpen}
        onOpenChange={setManageOpen}
        targetType={manageTargetType}
        targetId={manageTargetId}
        targetName={manageTargetName}
        orgNodes={orgTree?.nodes || []}
        defaultPeriodMonth={periodMonth}
        initialPeriodType={periodType}
        initialCustomRange={[customStart, customEnd]}
        onChanged={() => void loadTreeAndOverview()}
      />
    </section>
  );
}
