import { useCallback, useEffect, useMemo, useState } from "react";
import type { EChartsOption } from "echarts";
import { toast } from "sonner";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  InlineAlert,
  Input,
  ModalDialog,
  SegmentedTabs,
  Select,
  Skeleton,
  StatusBadge,
  SurfaceCard,
  Switch,
  Textarea,
  WorkspaceDrawer
} from "@saas-basics/ui";
import {
  createReSubtreeDepartment,
  createReTeamCoaching,
  decideReSubtreeApproval,
  delegateReSubtreeScope,
  dropReSubtreeOpportunities,
  generateReBuyerProposal,
  generateReDealCopilot,
  getReSubtreeDossier,
  getReSubtreeFinanceLedger,
  getReSubtreeRiskAudit,
  listReSubtreeActivities,
  listReSubtreeApprovals,
  listReSubtreeOpportunities,
  listReSubtreePeers,
  offboardReSubtreeUser,
  reassignReSubtreeOpportunities,
  saveReSubtreePersonalTarget,
  transferReSubtreeUserDept,
  type ReAiDealCopilot,
  type ReAiProposalResult,
  type ReOrgNodeItem,
  type ReSubtreeActivityRow,
  type ReSubtreeApprovalItem,
  type ReSubtreeFinanceLedger,
  type ReSubtreeOpportunityRow,
  type ReSubtreePeerOption,
  type ReSubtreePerformanceDossier,
  type ReSubtreePeriodType,
  type ReSubtreeRiskAudit
} from "../../api";
import { formatExactMoney } from "../../utils/re-money";
import {
  DataTableShell,
  PromptModal,
  SENTINEL_NONE,
  SectionCardHeader,
  TD_CLS,
  TH_CLS,
  errMsg,
  formatDateTimeLocal,
  formatEntityTableName,
  formatUserDisplay,
  localDay,
  localMonth,
  useCurrentAuth,
  useEChart
} from "./_shared";

type DrawerTab =
  | "dossier"
  | "approvals"
  | "opportunities"
  | "finance"
  | "activities"
  | "risk"
  | "target_coach"
  | "hr_scope"
  | "sub_org";

const PERIOD_OPTIONS: Array<{ label: string; value: ReSubtreePeriodType }> = [
  { label: "今日", value: "DAY" },
  { label: "本周", value: "WEEK" },
  { label: "本月", value: "MONTH" },
  { label: "本季", value: "QUARTER" },
  { label: "本年", value: "YEAR" },
  { label: "自定义", value: "CUSTOM" }
];

export interface ReSubtreeManageDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  targetType: "DEPT" | "USER";
  targetId?: number;
  targetName?: string;
  orgNodes: ReOrgNodeItem[];
  defaultPeriodMonth?: string;
  initialPeriodType?: ReSubtreePeriodType;
  initialCustomRange?: [string, string];
  onChanged?: () => void;
  onOpenAiCopilot?: (opportunityId: number, title: string) => void;
  onOpenAiProposal?: (opportunityId: number, title: string) => void;
}

function formatDelta(val?: number | null) {
  const n = Number(val ?? 0);
  if (n > 0) return `↑ +${n}%`;
  if (n < 0) return `↓ ${n}%`;
  return "持平 0%";
}

function deltaCls(val?: number | null) {
  const n = Number(val ?? 0);
  if (n > 0) return "bg-emerald-100 text-emerald-700";
  if (n < 0) return "bg-rose-100 text-rose-700";
  return "bg-surface-subtle text-fg-muted";
}

function approvalTypeLabel(t: string) {
  if (t === "QUOTE") return "特批折扣";
  if (t === "LEAVE") return "请假代班";
  if (t === "COOP") return "跨店联卖";
  return t;
}

export function ReSubtreeManageDrawer({
  open,
  onOpenChange,
  targetType,
  targetId,
  targetName,
  orgNodes,
  defaultPeriodMonth,
  initialPeriodType,
  initialCustomRange,
  onChanged,
  onOpenAiCopilot,
  onOpenAiProposal
}: ReSubtreeManageDrawerProps) {
  const { hasPermission } = useCurrentAuth();
  const canTeam = hasPermission("biz_real_estate:team");

  const [activeTab, setActiveTab] = useState<DrawerTab>("dossier");
  const [periodType, setPeriodType] = useState<ReSubtreePeriodType>("MONTH");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");

  const [loadingDossier, setLoadingDossier] = useState(false);
  const [loadingApprovals, setLoadingApprovals] = useState(false);
  const [loadingOpps, setLoadingOpps] = useState(false);
  const [loadingFinance, setLoadingFinance] = useState(false);
  const [loadingActivities, setLoadingActivities] = useState(false);
  const [loadingRisk, setLoadingRisk] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);

  const [dossier, setDossier] = useState<ReSubtreePerformanceDossier | null>(null);
  const [approvals, setApprovals] = useState<ReSubtreeApprovalItem[]>([]);
  const [opportunities, setOpportunities] = useState<ReSubtreeOpportunityRow[]>([]);
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [selectedOppIds, setSelectedOppIds] = useState<number[]>([]);
  const [financeLedger, setFinanceLedger] = useState<ReSubtreeFinanceLedger | null>(null);
  const [financeSubTab, setFinanceSubTab] = useState<"overdue" | "receipts" | "commissions">("overdue");
  const [activities, setActivities] = useState<ReSubtreeActivityRow[]>([]);
  const [riskAudit, setRiskAudit] = useState<ReSubtreeRiskAudit | null>(null);
  const [peers, setPeers] = useState<ReSubtreePeerOption[]>([]);

  // 商机批量改派
  const [reassignTargetUserId, setReassignTargetUserId] = useState<number | undefined>(undefined);
  const [reassignReason, setReassignReason] = useState("");

  // 弹窗确认 / 驳回
  const [rejectApprovalRow, setRejectApprovalRow] = useState<ReSubtreeApprovalItem | null>(null);
  const [confirmDropOpen, setConfirmDropOpen] = useState(false);
  const [confirmOffboardOpen, setConfirmOffboardOpen] = useState(false);

  // 内置 AI 副驾驶与专属方案弹窗
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [copilotLoading, setCopilotLoading] = useState(false);
  const [copilotTitle, setCopilotTitle] = useState("");
  const [copilotData, setCopilotData] = useState<ReAiDealCopilot | null>(null);

  const [proposalOpen, setProposalOpen] = useState(false);
  const [proposalLoading, setProposalLoading] = useState(false);
  const [proposalTitle, setProposalTitle] = useState("");
  const [proposalData, setProposalData] = useState<ReAiProposalResult | null>(null);

  // 个人月度目标直调 + 陪访辅导
  const [personalTargetForm, setPersonalTargetForm] = useState({
    periodMonth: defaultPeriodMonth || localMonth(),
    signedAmount: 3000000,
    signedUnits: 2,
    visitTarget: 15
  });

  const [coachForm, setCoachForm] = useState({
    title: "",
    dueDate: localDay(new Date(Date.now() + 86400_000))
  });

  // 调岗 + 离职一键全量交接 + 四维权限下放
  const [transferForm, setTransferForm] = useState({
    targetDeptId: undefined as number | undefined,
    reason: ""
  });

  const [offboardForm, setOffboardForm] = useState({
    successorUserId: undefined as number | undefined,
    disableAccount: true,
    reason: ""
  });

  const [scopeForm, setScopeForm] = useState({
    legalEntitiesText: "",
    maxDiscountPct: 95 as number | undefined,
    enableDiscountLimit: true,
    subtreeAdminFlag: false,
    remark: ""
  });

  // 下级组织新建
  const [newDeptName, setNewDeptName] = useState("");

  const drawerTitle = useMemo(() => {
    const roleLabel = targetType === "USER" ? "员工穿透管理" : "组织穿透管理";
    const name = dossier?.targetName || targetName || (targetType === "DEPT" ? "管辖范围" : "成员");
    return `${roleLabel} · ${name}`;
  }, [targetType, dossier?.targetName, targetName]);

  const directChildDepts = useMemo(() => {
    if (targetType !== "DEPT") return [];
    const pid = targetId ?? null;
    return orgNodes.filter((n) => (pid == null ? !n.parentId : n.parentId === pid));
  }, [targetType, targetId, orgNodes]);

  const effectiveRatePct = useMemo(() => {
    if (!activities.length) return 0;
    const eff = activities.filter((a) => a.effective).length;
    return Math.round((eff * 1000) / activities.length) / 10;
  }, [activities]);

  const eligibleSuccessors = useMemo(
    () => peers.filter((p) => !(targetType === "USER" && p.userId === targetId)),
    [peers, targetType, targetId]
  );

  const buildScopeParams = useCallback(
    (overridePeriod?: ReSubtreePeriodType, overrideStart?: string, overrideEnd?: string) => {
      const pType = overridePeriod ?? periodType;
      const sDate = overrideStart ?? customStart;
      const eDate = overrideEnd ?? customEnd;
      const base: {
        deptId?: number;
        userId?: number;
        periodType: ReSubtreePeriodType;
        startDate?: string;
        endDate?: string;
      } = {
        periodType: pType
      };
      if (targetType === "USER" && targetId) {
        base.userId = targetId;
      } else if (targetType === "DEPT" && targetId) {
        base.deptId = targetId;
      }
      if (pType === "CUSTOM" && sDate && eDate) {
        base.startDate = sDate;
        base.endDate = eDate;
      }
      return base;
    },
    [periodType, customStart, customEnd, targetType, targetId]
  );

  const loadDossier = useCallback(
    async (overridePeriod?: ReSubtreePeriodType, overrideStart?: string, overrideEnd?: string) => {
      setLoadingDossier(true);
      try {
        const res = await getReSubtreeDossier(buildScopeParams(overridePeriod, overrideStart, overrideEnd));
        setDossier(res);
        if (res && targetType === "USER") {
          setPersonalTargetForm((f) => ({ ...f, signedAmount: Number(res.kpis.targetAmount || 0) }));
        }
      } catch (e) {
        toast.error(errMsg(e, "加载业绩透视失败"));
      } finally {
        setLoadingDossier(false);
      }
    },
    [buildScopeParams, targetType]
  );

  const loadApprovals = useCallback(async () => {
    setLoadingApprovals(true);
    try {
      const params: { deptId?: number; userId?: number } = {};
      if (targetType === "USER" && targetId) params.userId = targetId;
      else if (targetType === "DEPT" && targetId) params.deptId = targetId;
      const list = await listReSubtreeApprovals(params);
      setApprovals(list || []);
    } catch (e) {
      toast.error(errMsg(e, "加载待审批列表失败"));
    } finally {
      setLoadingApprovals(false);
    }
  }, [targetType, targetId]);

  const loadOpportunities = useCallback(
    async (overrideOverdue?: boolean) => {
      setLoadingOpps(true);
      try {
        const params: { deptId?: number; userId?: number; overdueOnly?: boolean } = {
          overdueOnly: overrideOverdue ?? overdueOnly
        };
        if (targetType === "USER" && targetId) params.userId = targetId;
        else if (targetType === "DEPT" && targetId) params.deptId = targetId;
        const list = await listReSubtreeOpportunities(params);
        setOpportunities(list || []);
        setSelectedOppIds([]);
      } catch (e) {
        toast.error(errMsg(e, "加载下级商机失败"));
      } finally {
        setLoadingOpps(false);
      }
    },
    [targetType, targetId, overdueOnly]
  );

  const loadFinanceLedger = useCallback(
    async (overridePeriod?: ReSubtreePeriodType, overrideStart?: string, overrideEnd?: string) => {
      setLoadingFinance(true);
      try {
        const res = await getReSubtreeFinanceLedger(buildScopeParams(overridePeriod, overrideStart, overrideEnd));
        setFinanceLedger(res);
      } catch (e) {
        toast.error(errMsg(e, "加载回款与佣金账本失败"));
      } finally {
        setLoadingFinance(false);
      }
    },
    [buildScopeParams]
  );

  const loadActivities = useCallback(
    async (overridePeriod?: ReSubtreePeriodType, overrideStart?: string, overrideEnd?: string) => {
      setLoadingActivities(true);
      try {
        const res = await listReSubtreeActivities(buildScopeParams(overridePeriod, overrideStart, overrideEnd));
        setActivities(res || []);
      } catch (e) {
        toast.error(errMsg(e, "加载跟进与带看记录失败"));
      } finally {
        setLoadingActivities(false);
      }
    },
    [buildScopeParams]
  );

  const loadRiskAudit = useCallback(
    async (overridePeriod?: ReSubtreePeriodType, overrideStart?: string, overrideEnd?: string) => {
      setLoadingRisk(true);
      try {
        const res = await getReSubtreeRiskAudit(buildScopeParams(overridePeriod, overrideStart, overrideEnd));
        setRiskAudit(res);
      } catch (e) {
        toast.error(errMsg(e, "加载防飞单风控审计失败"));
      } finally {
        setLoadingRisk(false);
      }
    },
    [buildScopeParams]
  );

  const loadPeers = useCallback(async () => {
    try {
      const list = await listReSubtreePeers();
      setPeers(list || []);
    } catch {
      setPeers([]);
    }
  }, []);

  // 打开抽屉时初始化
  useEffect(() => {
    if (!open) return;
    setActiveTab("dossier");
    const nextPeriod = initialPeriodType || "MONTH";
    const nextStart = initialCustomRange?.[0] || "";
    const nextEnd = initialCustomRange?.[1] || "";
    setPeriodType(nextPeriod);
    setCustomStart(nextStart);
    setCustomEnd(nextEnd);
    if (defaultPeriodMonth) {
      setPersonalTargetForm((f) => ({ ...f, periodMonth: defaultPeriodMonth }));
    }
    setCoachForm((f) => ({
      ...f,
      title: targetType === "USER" && targetName ? `重点客户陪访与成交复盘（${targetName}）` : ""
    }));
    void Promise.all([loadDossier(nextPeriod, nextStart, nextEnd), loadApprovals(), loadPeers()]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, targetType, targetId]);

  // 切换 Tab 懒加载
  useEffect(() => {
    if (!open) return;
    if (activeTab === "approvals") void loadApprovals();
    else if (activeTab === "opportunities") void loadOpportunities();
    else if (activeTab === "finance") void loadFinanceLedger();
    else if (activeTab === "activities") void loadActivities();
    else if (activeTab === "risk") void loadRiskAudit();
  }, [activeTab, open, loadApprovals, loadOpportunities, loadFinanceLedger, loadActivities, loadRiskAudit]);

  const trendOption = useMemo<EChartsOption | null>(() => {
    if (!dossier) return null;
    const rows = dossier.trend || [];
    const labels = rows.map((r) => r.bucket);
    const gmvWan = rows.map((r) => Math.round((Number(r.signedGmv || 0) / 10000) * 100) / 100);
    const visits = rows.map((r) => Number(r.visitCount || 0));
    const followUps = rows.map((r) => Number(r.followUpCount || 0));
    return {
      tooltip: { trigger: "axis" },
      legend: {
        data: ["签约额(万)", "带看量", "跟进数"],
        bottom: 4,
        itemGap: 20,
        textStyle: { color: "#475569", fontSize: 12 }
      },
      grid: { left: 16, right: 16, top: 44, bottom: 48, containLabel: true },
      xAxis: {
        type: "category",
        data: labels,
        axisLabel: { color: "#64748b", fontSize: 11, margin: 10 }
      },
      yAxis: [
        {
          type: "value",
          name: "万元",
          nameGap: 14,
          nameTextStyle: { color: "#64748b", fontSize: 12, padding: [0, 0, 0, 8] },
          axisLabel: { color: "#64748b", fontSize: 11 },
          splitLine: { lineStyle: { color: "rgba(148,163,184,0.18)" } }
        },
        {
          type: "value",
          name: "次数",
          minInterval: 1,
          nameGap: 14,
          nameTextStyle: { color: "#64748b", fontSize: 12, padding: [0, 8, 0, 0] },
          axisLabel: { color: "#64748b", fontSize: 11 },
          splitLine: { show: false }
        }
      ],
      series: [
        {
          name: "签约额(万)",
          type: "bar",
          barMaxWidth: 26,
          itemStyle: { color: "#2563eb", borderRadius: [4, 4, 0, 0] },
          data: gmvWan
        },
        {
          name: "带看量",
          type: "line",
          yAxisIndex: 1,
          smooth: true,
          itemStyle: { color: "#16a34a" },
          data: visits
        },
        {
          name: "跟进数",
          type: "line",
          yAxisIndex: 1,
          smooth: true,
          itemStyle: { color: "#f59e0b" },
          data: followUps
        }
      ]
    };
  }, [dossier]);

  const trendChartRef = useEChart(activeTab === "dossier" && open ? trendOption : null);

  const reloadActivePeriodTabs = (nextPeriod: ReSubtreePeriodType, sDate: string, eDate: string) => {
    void loadDossier(nextPeriod, sDate, eDate);
    if (activeTab === "activities") void loadActivities(nextPeriod, sDate, eDate);
    if (activeTab === "finance") void loadFinanceLedger(nextPeriod, sDate, eDate);
    if (activeTab === "risk") void loadRiskAudit(nextPeriod, sDate, eDate);
  };

  const handlePeriodChange = (next: ReSubtreePeriodType) => {
    setPeriodType(next);
    if (next !== "CUSTOM") {
      reloadActivePeriodTabs(next, customStart, customEnd);
    }
  };

  const exportDossierCsv = () => {
    if (!dossier) return;
    const d = dossier;
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines: string[] = [
      [
        "对象名称",
        "归属组织",
        "统计周期",
        "开始日期",
        "结束日期",
        "签约GMV(元)",
        "签约套数",
        "实收回款(元)",
        "带看量",
        "跟进次数",
        "目标达成率(%)"
      ]
        .map(esc)
        .join(","),
      [
        d.targetName,
        d.deptName,
        d.periodLabel,
        d.startDate,
        d.endDate,
        d.kpis.signedGmv,
        d.kpis.signedOrders,
        d.kpis.cashReceived,
        d.kpis.periodVisits,
        d.kpis.followUpCount,
        d.kpis.achievementPct
      ]
        .map(esc)
        .join(","),
      "",
      ["单号", "项目", "房号", "置业顾问", "签约金额(元)", "签约时间"].map(esc).join(","),
      ...(d.recentDeals || []).map((row) =>
        [row.orderNo, row.projectName, row.unitLabel, row.ownerName, row.amount, row.signedAt].map(esc).join(",")
      )
    ];
    const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `业绩穿透报表_${d.targetName}_${d.startDate}_${d.endDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("已导出 Excel 可直接打开的 CSV 业绩报表");
  };

  const executeDecideApproval = async (row: ReSubtreeApprovalItem, approved: boolean, comment?: string) => {
    setActionBusy(true);
    try {
      const res = await decideReSubtreeApproval({
        itemType: row.itemType,
        itemId: row.itemId,
        approved,
        comment: comment || undefined
      });
      toast.success(res.message || (approved ? "已审批通过" : "已驳回"));
      await loadApprovals();
      onChanged?.();
    } catch (e) {
      toast.error(errMsg(e, "审批操作失败"));
    } finally {
      setActionBusy(false);
    }
  };

  const handleBatchReassign = async () => {
    if (!selectedOppIds.length) {
      toast.warning("请先勾选需要改派的商机");
      return;
    }
    if (!reassignTargetUserId) {
      toast.warning("请选择接收商机的同事");
      return;
    }
    setActionBusy(true);
    try {
      const res = await reassignReSubtreeOpportunities({
        opportunityIds: selectedOppIds,
        targetUserId: reassignTargetUserId,
        reason: reassignReason.trim() || "上级穿透调度改派"
      });
      toast.success(res.message || "批量改派成功");
      setReassignReason("");
      await Promise.all([loadOpportunities(), loadDossier()]);
      onChanged?.();
    } catch (e) {
      toast.error(errMsg(e, "商机改派失败"));
    } finally {
      setActionBusy(false);
    }
  };

  const handleBatchDropPool = async () => {
    setActionBusy(true);
    try {
      const res = await dropReSubtreeOpportunities({
        opportunityIds: selectedOppIds,
        reason: "上级穿透核查退回公海"
      });
      toast.success(res.message || "已批量退回公海");
      setConfirmDropOpen(false);
      await Promise.all([loadOpportunities(), loadDossier()]);
      onChanged?.();
    } catch (e) {
      toast.error(errMsg(e, "退回公海失败"));
    } finally {
      setActionBusy(false);
    }
  };

  const handleOpenCopilot = async (row: ReSubtreeOpportunityRow) => {
    if (onOpenAiCopilot) {
      onOpenAiCopilot(row.id, row.title);
      return;
    }
    setCopilotTitle(row.title);
    setCopilotData(null);
    setCopilotOpen(true);
    setCopilotLoading(true);
    try {
      const res = await generateReDealCopilot(row.id);
      setCopilotData(res);
    } catch (e) {
      toast.error(errMsg(e, "AI 签单副驾驶分析失败"));
    } finally {
      setCopilotLoading(false);
    }
  };

  const handleOpenProposal = async (row: ReSubtreeOpportunityRow) => {
    if (onOpenAiProposal) {
      onOpenAiProposal(row.id, row.title);
      return;
    }
    setProposalTitle(row.title);
    setProposalData(null);
    setProposalOpen(true);
    setProposalLoading(true);
    try {
      const res = await generateReBuyerProposal(row.id);
      setProposalData(res);
    } catch (e) {
      toast.error(errMsg(e, "生成 AI 购房方案失败"));
    } finally {
      setProposalLoading(false);
    }
  };

  const handleSavePersonalTarget = async () => {
    if (targetType !== "USER" || !targetId) return;
    setActionBusy(true);
    try {
      const res = await saveReSubtreePersonalTarget({
        ownerUserId: targetId,
        periodMonth: personalTargetForm.periodMonth,
        signedAmount: Number(personalTargetForm.signedAmount || 0),
        signedUnits: Number(personalTargetForm.signedUnits || 0),
        visitTarget: Number(personalTargetForm.visitTarget || 0)
      });
      toast.success(res.message || "已保存个人月度目标");
      await loadDossier();
      onChanged?.();
    } catch (e) {
      toast.error(errMsg(e, "保存个人目标失败"));
    } finally {
      setActionBusy(false);
    }
  };

  const handleSubmitCoach = async () => {
    if (targetType !== "USER" || !targetId) return;
    if (!coachForm.title.trim()) {
      toast.warning("请填写陪访或辅导内容");
      return;
    }
    setActionBusy(true);
    try {
      await createReTeamCoaching({
        ownerUserId: targetId,
        title: coachForm.title.trim(),
        dueDate: coachForm.dueDate
      });
      toast.success("陪访辅导任务已直达该员工工作台");
      setCoachForm((f) => ({ ...f, title: "" }));
      onChanged?.();
    } catch (e) {
      toast.error(errMsg(e, "下发辅导失败"));
    } finally {
      setActionBusy(false);
    }
  };

  const handleTransferDept = async () => {
    if (targetType !== "USER" || !targetId) return;
    if (!transferForm.targetDeptId) {
      toast.warning("请选择目标部门");
      return;
    }
    setActionBusy(true);
    try {
      const res = await transferReSubtreeUserDept({
        userId: targetId,
        targetDeptId: transferForm.targetDeptId,
        reason: transferForm.reason.trim() || undefined
      });
      toast.success(res.message || "调岗成功");
      setTransferForm((f) => ({ ...f, reason: "" }));
      await loadDossier();
      onChanged?.();
    } catch (e) {
      toast.error(errMsg(e, "调岗失败"));
    } finally {
      setActionBusy(false);
    }
  };

  const handleOffboardHandover = async () => {
    if (targetType !== "USER" || !targetId || !offboardForm.successorUserId) return;
    setActionBusy(true);
    try {
      const res = await offboardReSubtreeUser({
        userId: targetId,
        successorUserId: offboardForm.successorUserId,
        disableAccount: offboardForm.disableAccount,
        reason: offboardForm.reason.trim() || "离职全量防飞单交接"
      });
      toast.success(res.message || "全量交接已完成");
      setConfirmOffboardOpen(false);
      setOffboardForm((f) => ({ ...f, reason: "" }));
      await Promise.all([loadDossier(), loadOpportunities()]);
      onChanged?.();
    } catch (e) {
      toast.error(errMsg(e, "全量交接失败"));
    } finally {
      setActionBusy(false);
    }
  };

  const handleDelegateScope = async () => {
    if (!targetId) {
      toast.warning("请先选择具体的下级部门或员工后再配置四维授权");
      return;
    }
    setActionBusy(true);
    try {
      const legalEntities = scopeForm.legalEntitiesText
        .split(/[,，\n]/)
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await delegateReSubtreeScope({
        subjectType: targetType,
        subjectId: targetId,
        legalEntities,
        maxDiscountPct: scopeForm.enableDiscountLimit ? scopeForm.maxDiscountPct ?? null : null,
        subtreeAdminFlag: scopeForm.subtreeAdminFlag,
        remark: scopeForm.remark.trim() || undefined
      });
      toast.success(res.message || "四维授权规则已保存");
      onChanged?.();
    } catch (e) {
      toast.error(errMsg(e, "权限下放失败"));
    } finally {
      setActionBusy(false);
    }
  };

  const handleCreateSubDept = async () => {
    if (targetType !== "DEPT" || !targetId) {
      toast.warning("请先在左侧组织树选择一个具体的上级部门节点");
      return;
    }
    if (!newDeptName.valueOf() || !newDeptName.trim()) {
      toast.warning("请输入新建下级组织名称");
      return;
    }
    setActionBusy(true);
    try {
      const res = await createReSubtreeDepartment({
        parentDeptId: targetId,
        deptName: newDeptName.trim()
      });
      toast.success(res.message || "已创建下级组织");
      setNewDeptName("");
      onChanged?.();
    } catch (e) {
      toast.error(errMsg(e, "新建下级组织失败"));
    } finally {
      setActionBusy(false);
    }
  };

  const tabOptions = useMemo(() => {
    const items: Array<{ value: DrawerTab; label: string; badge?: number }> = [
      { value: "dossier", label: "业绩透视" },
      { value: "approvals", label: "待批事项", badge: approvals.length > 0 ? approvals.length : undefined },
      { value: "opportunities", label: "商机管理" },
      { value: "finance", label: "回款佣金" },
      { value: "activities", label: "跟进带看" },
      { value: "risk", label: "风控审计" }
    ];
    if (canTeam) {
      items.push({ value: "target_coach", label: "目标辅导" });
      items.push({ value: "hr_scope", label: "人事权限" });
      if (targetType === "DEPT") {
        items.push({ value: "sub_org", label: "下级组织" });
      }
    }
    return items;
  }, [approvals.length, canTeam, targetType]);

  const allSelected = opportunities.length > 0 && selectedOppIds.length === opportunities.length;
  const toggleSelectAllOpps = (checked: boolean) => {
    setSelectedOppIds(checked ? opportunities.map((o) => o.id) : []);
  };
  const toggleOpp = (id: number, checked: boolean) => {
    setSelectedOppIds((prev) => (checked ? Array.from(new Set([...prev, id])) : prev.filter((x) => x !== id)));
  };

  const successorName =
    peers.find((p) => p.userId === offboardForm.successorUserId)?.userName || "接任人";

  return (
    <>
      <WorkspaceDrawer
        open={open}
        onOpenChange={onOpenChange}
        title={drawerTitle}
        subtitle={
          dossier
            ? `${dossier.deptName ? `归属：${dossier.deptName} · ` : ""}周期：${dossier.startDate} ~ ${dossier.endDate}`
            : undefined
        }
        width="940px"
      >
        {/* 顶部多时段控制器 + 一键导出 */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line-subtle bg-surface-subtle/60 px-3 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone={targetType === "USER" ? "success" : "primary"}>
              {targetType === "USER" ? "员工穿透" : "组织穿透"}
            </StatusBadge>
            {dossier?.deptName && <span className="text-xs text-fg-muted">归属：{dossier.deptName}</span>}
            {dossier && (
              <span className="text-xs tabular-nums text-fg-muted">
                周期：{dossier.startDate} ~ {dossier.endDate}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SegmentedTabs
              size="sm"
              value={periodType}
              onChange={handlePeriodChange}
              options={PERIOD_OPTIONS}
            />
            {periodType === "CUSTOM" && (
              <div className="flex items-center gap-1.5">
                <Input
                  type="date"
                  value={customStart}
                  onChange={(e) => {
                    const nextStart = e.target.value;
                    setCustomStart(nextStart);
                    if (nextStart && customEnd) reloadActivePeriodTabs("CUSTOM", nextStart, customEnd);
                  }}
                  className="h-7 w-[125px] text-xs"
                />
                <span className="text-xs text-fg-muted">~</span>
                <Input
                  type="date"
                  value={customEnd}
                  onChange={(e) => {
                    const nextEnd = e.target.value;
                    setCustomEnd(nextEnd);
                    if (customStart && nextEnd) reloadActivePeriodTabs("CUSTOM", customStart, nextEnd);
                  }}
                  className="h-7 w-[125px] text-xs"
                />
              </div>
            )}
            <Button size="xs" variant="outline" disabled={!dossier} onClick={exportDossierCsv}>
              导出 CSV 报表
            </Button>
          </div>
        </div>

        {/* 9 维标签切换 */}
        <div className="mb-4 overflow-x-auto pb-1">
          <SegmentedTabs size="sm" value={activeTab} onChange={setActiveTab} options={tabOptions} />
        </div>

        {/* Tab 1: 业绩透视 */}
        {activeTab === "dossier" && (
          <div className="space-y-3">
            {loadingDossier && !dossier ? (
              <Skeleton className="h-40 w-full rounded-xl" />
            ) : dossier ? (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-lg border border-line-subtle bg-surface p-3">
                  <div className="mb-1 flex items-center justify-between text-xs text-fg-muted">
                    <span>时段签约总额</span>
                    {dossier.comparison && (
                      <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${deltaCls(dossier.comparison.gmvDeltaPct)}`}>
                        {formatDelta(dossier.comparison.gmvDeltaPct)}
                      </span>
                    )}
                  </div>
                  <div className="text-base font-bold tabular-nums text-primary">
                    {formatExactMoney(dossier.kpis.signedGmv)}
                  </div>
                  <div className="mt-0.5 text-[11px] text-fg-muted">
                    签约 {dossier.kpis.signedOrders} 套 · 认购 {dossier.kpis.subscribedOrders} 套
                    {dossier.comparison && `（上期 ${dossier.comparison.prevSignedOrders} 套）`}
                  </div>
                </div>

                <div className="rounded-lg border border-line-subtle bg-surface p-3">
                  <div className="mb-1 text-xs text-fg-muted">目标达成率</div>
                  <div
                    className={`text-base font-bold tabular-nums ${
                      dossier.kpis.achievementPct >= 80 ? "text-emerald-600" : "text-amber-600"
                    }`}
                  >
                    {dossier.kpis.achievementPct}%
                  </div>
                  <div className="mt-0.5 text-[11px] text-fg-muted">
                    基准目标 {formatExactMoney(dossier.kpis.targetAmount)}
                  </div>
                </div>

                <div className="rounded-lg border border-line-subtle bg-surface p-3">
                  <div className="mb-1 flex items-center justify-between text-xs text-fg-muted">
                    <span>时段实收回款</span>
                    {dossier.comparison && (
                      <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${deltaCls(dossier.comparison.cashDeltaPct)}`}>
                        {formatDelta(dossier.comparison.cashDeltaPct)}
                      </span>
                    )}
                  </div>
                  <div className="text-base font-bold tabular-nums text-fg">
                    {formatExactMoney(dossier.kpis.cashReceived)}
                  </div>
                  {dossier.comparison && (
                    <div className="mt-0.5 text-[11px] text-fg-muted">
                      上期 {formatExactMoney(dossier.comparison.prevCashReceived)}
                    </div>
                  )}
                </div>

                <div className="rounded-lg border border-line-subtle bg-surface p-3">
                  <div className="mb-1 flex items-center justify-between text-xs text-fg-muted">
                    <span>带看量 / 转化</span>
                    {dossier.comparison && (
                      <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${deltaCls(dossier.comparison.visitsDeltaPct)}`}>
                        {formatDelta(dossier.comparison.visitsDeltaPct)}
                      </span>
                    )}
                  </div>
                  <div className="text-base font-bold tabular-nums text-fg">{dossier.kpis.periodVisits}</div>
                  <div className="mt-0.5 text-[11px] text-fg-muted">
                    带看转签约 {dossier.kpis.conversionPct}%
                  </div>
                </div>

                <div className="rounded-lg border border-line-subtle bg-surface p-3">
                  <div className="mb-1 text-xs text-fg-muted">时段新增商机</div>
                  <div className="text-base font-bold tabular-nums text-fg">{dossier.kpis.newOpportunities}</div>
                  <div className="mt-0.5 text-[11px] text-fg-muted">
                    当前在手活跃 {dossier.kpis.activeOpportunities}
                  </div>
                </div>

                <div className="rounded-lg border border-line-subtle bg-surface p-3">
                  <div className="mb-1 flex items-center justify-between text-xs text-fg-muted">
                    <span>跟进勤奋度</span>
                    {dossier.comparison && (
                      <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${deltaCls(dossier.comparison.followUpsDeltaPct)}`}>
                        {formatDelta(dossier.comparison.followUpsDeltaPct)}
                      </span>
                    )}
                  </div>
                  <div className="text-base font-bold tabular-nums text-fg">{dossier.kpis.followUpCount}</div>
                  <div className="mt-0.5 text-[11px] text-fg-muted">
                    有效沟通 {dossier.kpis.effectiveFollowUps} 次
                  </div>
                </div>

                <div className="rounded-lg border border-line-subtle bg-surface p-3">
                  <div className="mb-1 text-xs text-fg-muted">逾期预警客户</div>
                  <div className="text-base font-bold tabular-nums text-rose-600">
                    {dossier.kpis.overdueOpportunities}
                  </div>
                  <div className="mt-0.5 text-[11px] text-fg-muted">切至「商机管理」可批量改派</div>
                </div>

                <div className="rounded-lg border border-line-subtle bg-surface p-3">
                  <div className="mb-1 text-xs text-fg-muted">环比参照周期</div>
                  <div className="text-[13px] font-bold text-fg">
                    {dossier.comparison?.prevPeriodLabel || dossier.periodLabel}
                  </div>
                  {dossier.comparison && (
                    <div className="mt-0.5 text-[11px] text-fg-muted">
                      上期签约 {formatExactMoney(dossier.comparison.prevSignedGmv)}
                    </div>
                  )}
                </div>
              </div>
            ) : null}

            <SurfaceCard className="p-3.5">
              <SectionCardHeader
                title={`业绩与带看/跟进趋势（按${periodType === "YEAR" || periodType === "QUARTER" ? "月" : "日"}聚合）`}
                extra={
                  <Button size="xs" variant="link" loading={loadingDossier} onClick={() => void loadDossier()}>
                    刷新数据
                  </Button>
                }
              />
              <div ref={trendChartRef} className="h-[270px] w-full" />
            </SurfaceCard>

            <SurfaceCard className="p-3.5">
              <SectionCardHeader title={`时段真实成交明细（${dossier?.recentDeals?.length || 0} 笔）`} />
              {!dossier?.recentDeals?.length ? (
                <EmptyState title="当前周期暂无签约成交明细" />
              ) : (
                <DataTableShell className="max-h-[240px] overflow-y-auto">
                  <thead>
                    <tr>
                      <th className={TH_CLS}>单号</th>
                      <th className={TH_CLS}>项目</th>
                      <th className={TH_CLS}>房号</th>
                      <th className={TH_CLS}>置业顾问</th>
                      <th className={TH_CLS}>签约金额</th>
                      <th className={TH_CLS}>签约时间</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dossier.recentDeals.map((row, idx) => (
                      <tr key={`${row.orderNo}-${idx}`} className="hover:bg-surface-subtle/50">
                        <td className={`${TD_CLS} font-mono text-[11px]`}>{row.orderNo}</td>
                        <td className={TD_CLS}>{row.projectName}</td>
                        <td className={TD_CLS}>{row.unitLabel}</td>
                        <td className={TD_CLS}>{row.ownerName}</td>
                        <td className={`${TD_CLS} font-semibold tabular-nums`}>{formatExactMoney(row.amount)}</td>
                        <td className={`${TD_CLS} whitespace-nowrap tabular-nums text-fg-muted`}>{row.signedAt}</td>
                      </tr>
                    ))}
                  </tbody>
                </DataTableShell>
              )}
            </SurfaceCard>
          </div>
        )}

        {/* Tab 2: 待批事项 */}
        {activeTab === "approvals" && (
          <div className="space-y-3">
            <div className="flex justify-end">
              <Button size="xs" variant="outline" loading={loadingApprovals} onClick={() => void loadApprovals()}>
                刷新待批
              </Button>
            </div>
            {!loadingApprovals && approvals.length === 0 ? (
              <EmptyState title="当前范围内暂无待审批事项" />
            ) : (
              <DataTableShell className="max-h-[480px] overflow-y-auto">
                <thead>
                  <tr>
                    <th className={TH_CLS}>类型</th>
                    <th className={TH_CLS}>审批事项</th>
                    <th className={TH_CLS}>申请人</th>
                    <th className={TH_CLS}>详情摘要</th>
                    <th className={TH_CLS}>提交时间</th>
                    {canTeam && <th className={TH_CLS}>一键直批</th>}
                  </tr>
                </thead>
                <tbody>
                  {approvals.map((row) => (
                    <tr key={`${row.itemType}-${row.itemId}`} className="hover:bg-surface-subtle/50">
                      <td className={TD_CLS}>
                        <StatusBadge
                          tone={
                            row.itemType === "QUOTE" ? "danger" : row.itemType === "LEAVE" ? "warning" : "primary"
                          }
                        >
                          {approvalTypeLabel(row.itemType)}
                        </StatusBadge>
                      </td>
                      <td className={`${TD_CLS} font-medium`}>{row.title}</td>
                      <td className={TD_CLS}>{row.applicantName}</td>
                      <td className={`${TD_CLS} text-fg-secondary`}>{row.summary}</td>
                      <td className={`${TD_CLS} whitespace-nowrap tabular-nums text-fg-muted`}>
                        {formatDateTimeLocal(row.createdAt, false)}
                      </td>
                      {canTeam && (
                        <td className={TD_CLS}>
                          <div className="flex items-center gap-2">
                            <Button
                              size="xs"
                              variant="link"
                              className="text-emerald-600"
                              disabled={actionBusy}
                              onClick={() => void executeDecideApproval(row, true)}
                            >
                              同意
                            </Button>
                            <Button
                              size="xs"
                              variant="link"
                              className="text-rose-600"
                              disabled={actionBusy}
                              onClick={() => setRejectApprovalRow(row)}
                            >
                              驳回
                            </Button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </DataTableShell>
            )}
          </div>
        )}

        {/* Tab 3: 商机管理 */}
        {activeTab === "opportunities" && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-2 text-xs text-fg-secondary">
                  <Switch
                    checked={overdueOnly}
                    onCheckedChange={(v) => {
                      setOverdueOnly(v);
                      void loadOpportunities(v);
                    }}
                  />
                  <span>仅看逾期未跟进</span>
                </label>
                <StatusBadge tone="neutral">共 {opportunities.length} 条在手商机</StatusBadge>
              </div>
              {canTeam && (
                <div className="flex flex-wrap items-center gap-2">
                  <Select
                    size="sm"
                    className="w-[175px]"
                    value={reassignTargetUserId ? String(reassignTargetUserId) : SENTINEL_NONE}
                    onValueChange={(v) => setReassignTargetUserId(v === SENTINEL_NONE ? undefined : Number(v))}
                    options={[
                      { value: SENTINEL_NONE, label: "改派给子树同事" },
                      ...peers.map((p) => ({ value: String(p.userId), label: `${p.userName}（${p.deptName}）` }))
                    ]}
                  />
                  <Input
                    value={reassignReason}
                    onChange={(e) => setReassignReason(e.target.value)}
                    placeholder="改派原因（选填）"
                    className="h-8 w-[140px] text-xs"
                  />
                  <Button
                    size="xs"
                    variant="primary"
                    disabled={!selectedOppIds.length}
                    loading={actionBusy}
                    onClick={() => void handleBatchReassign()}
                  >
                    批量改派 ({selectedOppIds.length})
                  </Button>
                  <Button
                    size="xs"
                    variant="dangerOutline"
                    disabled={!selectedOppIds.length}
                    loading={actionBusy}
                    onClick={() => setConfirmDropOpen(true)}
                  >
                    退回公海
                  </Button>
                </div>
              )}
            </div>

            {!loadingOpps && opportunities.length === 0 ? (
              <EmptyState title="当前筛选条件下暂无在手商机" />
            ) : (
              <DataTableShell className="max-h-[460px] overflow-y-auto">
                <thead>
                  <tr>
                    {canTeam && (
                      <th className={`${TH_CLS} w-10`}>
                        <input
                          type="checkbox"
                          checked={allSelected}
                          onChange={(e) => toggleSelectAllOpps(e.target.checked)}
                        />
                      </th>
                    )}
                    <th className={TH_CLS}>商机 / 客户</th>
                    <th className={TH_CLS}>归属顾问</th>
                    <th className={TH_CLS}>阶段</th>
                    <th className={TH_CLS}>状态</th>
                    <th className={TH_CLS}>下次跟进截止</th>
                    <th className={TH_CLS}>AI 跟进建议</th>
                  </tr>
                </thead>
                <tbody>
                  {opportunities.map((row) => {
                    const checked = selectedOppIds.includes(row.id);
                    return (
                      <tr key={row.id} className="hover:bg-surface-subtle/50">
                        {canTeam && (
                          <td className={TD_CLS}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => toggleOpp(row.id, e.target.checked)}
                            />
                          </td>
                        )}
                        <td className={`${TD_CLS} font-medium`}>{row.title}</td>
                        <td className={TD_CLS}>{row.ownerUserName}</td>
                        <td className={TD_CLS}>{row.stage}</td>
                        <td className={TD_CLS}>
                          <StatusBadge tone={row.overdue ? "danger" : "success"}>
                            {row.overdue ? "已逾期" : "正常"}
                          </StatusBadge>
                        </td>
                        <td className={`${TD_CLS} whitespace-nowrap tabular-nums text-fg-muted`}>
                          {formatDateTimeLocal(row.nextActionDueAt, false)}
                        </td>
                        <td className={TD_CLS}>
                          <div className="flex items-center gap-2">
                            <Button size="xs" variant="link" onClick={() => void handleOpenCopilot(row)}>
                              AI 副驾驶
                            </Button>
                            <Button
                              size="xs"
                              variant="link"
                              className="text-emerald-600"
                              onClick={() => void handleOpenProposal(row)}
                            >
                              AI 方案
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </DataTableShell>
            )}
          </div>
        )}

        {/* Tab 4: 回款佣金 */}
        {activeTab === "finance" && (
          <div className="space-y-3">
            {loadingFinance && !financeLedger ? (
              <Skeleton className="h-32 w-full rounded-xl" />
            ) : financeLedger ? (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                <div className="rounded-lg border border-line-subtle bg-surface p-3">
                  <div className="mb-1 text-xs text-fg-muted">时段实收回款</div>
                  <div className="text-base font-bold tabular-nums text-primary">
                    {formatExactMoney(financeLedger.confirmedCash)}
                  </div>
                </div>
                <div className="rounded-lg border border-line-subtle bg-surface p-3">
                  <div className="mb-1 text-xs text-fg-muted">当前逾期未回款</div>
                  <div className="text-base font-bold tabular-nums text-rose-600">
                    {formatExactMoney(financeLedger.overdueReceivable)}
                  </div>
                  <div className="mt-0.5 text-[11px] text-fg-muted">
                    共 {financeLedger.overdueScheduleCount} 笔逾期分期
                  </div>
                </div>
                <div className="rounded-lg border border-line-subtle bg-surface p-3">
                  <div className="mb-1 text-xs text-fg-muted">时段计提佣金</div>
                  <div className="text-base font-bold tabular-nums text-fg">
                    {formatExactMoney(financeLedger.accruedCommission)}
                  </div>
                </div>
                <div className="rounded-lg border border-line-subtle bg-surface p-3">
                  <div className="mb-1 text-xs text-fg-muted">已发放佣金</div>
                  <div className="text-base font-bold tabular-nums text-emerald-600">
                    {formatExactMoney(financeLedger.paidCommission)}
                  </div>
                </div>
                <div className="rounded-lg border border-line-subtle bg-surface p-3">
                  <div className="mb-1 text-xs text-fg-muted">冲回扣减佣金</div>
                  <div className="text-base font-bold tabular-nums text-amber-600">
                    {formatExactMoney(financeLedger.clawbackCommission)}
                  </div>
                </div>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <SegmentedTabs
                size="sm"
                value={financeSubTab}
                onChange={setFinanceSubTab}
                options={[
                  { value: "overdue", label: `逾期未回款 (${financeLedger?.overdueSchedules?.length || 0})` },
                  { value: "receipts", label: `时段实收回款 (${financeLedger?.receipts?.length || 0})` },
                  { value: "commissions", label: `佣金计提与冲回 (${financeLedger?.commissions?.length || 0})` }
                ]}
              />
              <Button size="xs" variant="outline" loading={loadingFinance} onClick={() => void loadFinanceLedger()}>
                刷新账本
              </Button>
            </div>

            {financeSubTab === "overdue" && (
              <DataTableShell className="max-h-[380px] overflow-y-auto">
                <thead>
                  <tr>
                    <th className={TH_CLS}>成交单号</th>
                    <th className={TH_CLS}>项目</th>
                    <th className={TH_CLS}>责任顾问</th>
                    <th className={TH_CLS}>款项期次</th>
                    <th className={TH_CLS}>未收逾期额</th>
                    <th className={TH_CLS}>应收日期</th>
                    <th className={TH_CLS}>逾期天数</th>
                  </tr>
                </thead>
                <tbody>
                  {(financeLedger?.overdueSchedules || []).map((row, idx) => (
                    <tr key={`${row.orderNo}-${idx}`} className="hover:bg-surface-subtle/50">
                      <td className={`${TD_CLS} font-mono text-[11px]`}>{row.orderNo}</td>
                      <td className={TD_CLS}>{row.projectName}</td>
                      <td className={TD_CLS}>{row.ownerName}</td>
                      <td className={TD_CLS}>{row.phaseKind}</td>
                      <td className={`${TD_CLS} font-semibold tabular-nums text-rose-600`}>
                        {formatExactMoney(row.unpaidAmount)}
                      </td>
                      <td className={`${TD_CLS} tabular-nums`}>{row.dueDate}</td>
                      <td className={TD_CLS}>
                        <StatusBadge tone="danger">逾期 {row.overdueDays} 天</StatusBadge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </DataTableShell>
            )}

            {financeSubTab === "receipts" && (
              <DataTableShell className="max-h-[380px] overflow-y-auto">
                <thead>
                  <tr>
                    <th className={TH_CLS}>成交单号</th>
                    <th className={TH_CLS}>项目</th>
                    <th className={TH_CLS}>置业顾问</th>
                    <th className={TH_CLS}>收款性质</th>
                    <th className={TH_CLS}>实收金额</th>
                    <th className={TH_CLS}>凭证号</th>
                    <th className={TH_CLS}>到账时间</th>
                  </tr>
                </thead>
                <tbody>
                  {(financeLedger?.receipts || []).map((row, idx) => (
                    <tr key={`${row.orderNo}-${idx}`} className="hover:bg-surface-subtle/50">
                      <td className={`${TD_CLS} font-mono text-[11px]`}>{row.orderNo}</td>
                      <td className={TD_CLS}>{row.projectName}</td>
                      <td className={TD_CLS}>{row.ownerName}</td>
                      <td className={TD_CLS}>{row.receiptKind}</td>
                      <td className={`${TD_CLS} font-semibold tabular-nums`}>{formatExactMoney(row.amount)}</td>
                      <td className={TD_CLS}>{row.voucherNo || "-"}</td>
                      <td className={`${TD_CLS} tabular-nums text-fg-muted`}>{row.receivedAt}</td>
                    </tr>
                  ))}
                </tbody>
              </DataTableShell>
            )}

            {financeSubTab === "commissions" && (
              <DataTableShell className="max-h-[380px] overflow-y-auto">
                <thead>
                  <tr>
                    <th className={TH_CLS}>成交单号</th>
                    <th className={TH_CLS}>项目</th>
                    <th className={TH_CLS}>分佣人</th>
                    <th className={TH_CLS}>贡献角色</th>
                    <th className={TH_CLS}>佣金金额</th>
                    <th className={TH_CLS}>结算月</th>
                    <th className={TH_CLS}>状态</th>
                  </tr>
                </thead>
                <tbody>
                  {(financeLedger?.commissions || []).map((row, idx) => (
                    <tr key={`${row.orderNo}-${idx}`} className="hover:bg-surface-subtle/50">
                      <td className={`${TD_CLS} font-mono text-[11px]`}>{row.orderNo}</td>
                      <td className={TD_CLS}>{row.projectName}</td>
                      <td className={TD_CLS}>{row.beneficiaryName}</td>
                      <td className={TD_CLS}>{row.contributionRole}</td>
                      <td
                        className={`${TD_CLS} font-semibold tabular-nums ${
                          row.commissionAmount < 0 ? "text-rose-600" : "text-emerald-600"
                        }`}
                      >
                        {formatExactMoney(row.commissionAmount)}
                      </td>
                      <td className={`${TD_CLS} tabular-nums`}>{row.settlementMonth}</td>
                      <td className={TD_CLS}>{row.settlementStatus}</td>
                    </tr>
                  ))}
                </tbody>
              </DataTableShell>
            )}
          </div>
        )}

        {/* Tab 5: 跟进带看 */}
        {activeTab === "activities" && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <StatusBadge tone="primary">时段共 {activities.length} 条动作记录</StatusBadge>
                <StatusBadge tone="success">有效沟通占比 {effectiveRatePct}%</StatusBadge>
              </div>
              <Button size="xs" variant="outline" loading={loadingActivities} onClick={() => void loadActivities()}>
                刷新流水
              </Button>
            </div>
            {!loadingActivities && activities.length === 0 ? (
              <EmptyState title="当前周期暂无跟进与带看流水" />
            ) : (
              <DataTableShell className="max-h-[480px] overflow-y-auto">
                <thead>
                  <tr>
                    <th className={TH_CLS}>类型</th>
                    <th className={TH_CLS}>时间</th>
                    <th className={TH_CLS}>执行人</th>
                    <th className={TH_CLS}>关联商机</th>
                    <th className={TH_CLS}>沟通/带看摘要</th>
                    <th className={TH_CLS}>有效性</th>
                  </tr>
                </thead>
                <tbody>
                  {activities.map((row, idx) => (
                    <tr key={idx} className="hover:bg-surface-subtle/50">
                      <td className={TD_CLS}>
                        <StatusBadge tone={row.kind === "VISIT" ? "success" : "primary"}>
                          {row.kind === "VISIT" ? "带看" : "跟进"}
                        </StatusBadge>
                      </td>
                      <td className={`${TD_CLS} whitespace-nowrap tabular-nums text-fg-muted`}>
                        {formatDateTimeLocal(row.occurredAt, false)}
                      </td>
                      <td className={TD_CLS}>{row.operatorName}</td>
                      <td className={TD_CLS}>{row.opportunityTitle}</td>
                      <td className={`${TD_CLS} text-fg-secondary`}>{row.summary}</td>
                      <td className={TD_CLS}>
                        <StatusBadge tone={row.effective ? "success" : "neutral"}>
                          {row.effective ? "有效" : "一般"}
                        </StatusBadge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </DataTableShell>
            )}
          </div>
        )}

        {/* Tab 6: 风控审计 */}
        {activeTab === "risk" && (
          <div className="space-y-3">
            {loadingRisk && !riskAudit ? (
              <Skeleton className="h-32 w-full rounded-xl" />
            ) : riskAudit ? (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-lg border border-line-subtle bg-surface p-3">
                  <div className="mb-1 text-xs text-fg-muted">时段审计记录总数</div>
                  <div className="text-base font-bold tabular-nums text-fg">{riskAudit.totalEvents}</div>
                </div>
                <div className="rounded-lg border border-line-subtle bg-surface p-3">
                  <div className="mb-1 text-xs text-fg-muted">明文查号 / 导出</div>
                  <div
                    className={`text-base font-bold tabular-nums ${
                      riskAudit.phoneRevealCount > 10 ? "text-rose-600" : "text-amber-600"
                    }`}
                  >
                    {riskAudit.phoneRevealCount}
                  </div>
                  <div className="mt-0.5 text-[11px] text-fg-muted">高频查号重点防飞单</div>
                </div>
                <div className="rounded-lg border border-line-subtle bg-surface p-3">
                  <div className="mb-1 text-xs text-fg-muted">退公海 / 改派 / 交接</div>
                  <div className="text-base font-bold tabular-nums text-primary">{riskAudit.poolDropCount}</div>
                </div>
                <div className="rounded-lg border border-line-subtle bg-surface p-3">
                  <div className="mb-1 text-xs text-fg-muted">调价 / 折扣异动</div>
                  <div className="text-base font-bold tabular-nums text-amber-600">{riskAudit.priceChangeCount}</div>
                </div>
              </div>
            ) : null}

            <div className="flex justify-end">
              <Button size="xs" variant="outline" loading={loadingRisk} onClick={() => void loadRiskAudit()}>
                刷新审计
              </Button>
            </div>

            <DataTableShell className="max-h-[410px] overflow-y-auto">
              <thead>
                <tr>
                  <th className={TH_CLS}>风险级</th>
                  <th className={TH_CLS}>时间</th>
                  <th className={TH_CLS}>操作人</th>
                  <th className={TH_CLS}>动作类型</th>
                  <th className={TH_CLS}>对象类型</th>
                  <th className={TH_CLS}>审计留痕摘要</th>
                </tr>
              </thead>
              <tbody>
                {(riskAudit?.events || []).map((row, idx) => (
                  <tr key={idx} className="hover:bg-surface-subtle/50">
                    <td className={TD_CLS}>
                      <StatusBadge
                        tone={
                          row.riskLevel === "HIGH" ? "danger" : row.riskLevel === "MEDIUM" ? "warning" : "neutral"
                        }
                      >
                        {row.riskLevel === "HIGH" ? "高危" : row.riskLevel === "MEDIUM" ? "中危" : "常规"}
                      </StatusBadge>
                    </td>
                    <td className={`${TD_CLS} whitespace-nowrap tabular-nums text-fg-muted`}>
                      {formatDateTimeLocal(row.createdAt, false)}
                    </td>
                    <td className={TD_CLS}>{formatUserDisplay(row.actorUserName)}</td>
                    <td className={TD_CLS}>{row.actionLabel}</td>
                    <td className={TD_CLS}>{formatEntityTableName(row.targetType)}</td>
                    <td className={`${TD_CLS} text-fg-secondary`}>{row.detailSummary}</td>
                  </tr>
                ))}
              </tbody>
            </DataTableShell>
          </div>
        )}

        {/* Tab 7: 目标辅导 */}
        {activeTab === "target_coach" && canTeam && (
          <div>
            {targetType === "USER" ? (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <SurfaceCard className="p-4">
                  <SectionCardHeader title="个人月度业绩目标直调" />
                  <div className="space-y-3">
                    <div className="space-y-1">
                      <label className="block text-xs font-medium text-fg-secondary">考核月份</label>
                      <Input
                        type="month"
                        value={personalTargetForm.periodMonth}
                        onChange={(e) => setPersonalTargetForm((f) => ({ ...f, periodMonth: e.target.value }))}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-xs font-medium text-fg-secondary">签约金额目标（元）</label>
                      <Input
                        type="number"
                        min={0}
                        step={500000}
                        value={personalTargetForm.signedAmount}
                        onChange={(e) =>
                          setPersonalTargetForm((f) => ({ ...f, signedAmount: Number(e.target.value) || 0 }))
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-xs font-medium text-fg-secondary">签约套数目标</label>
                      <Input
                        type="number"
                        min={0}
                        value={personalTargetForm.signedUnits}
                        onChange={(e) =>
                          setPersonalTargetForm((f) => ({ ...f, signedUnits: Number(e.target.value) || 0 }))
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-xs font-medium text-fg-secondary">月度带看目标</label>
                      <Input
                        type="number"
                        min={0}
                        value={personalTargetForm.visitTarget}
                        onChange={(e) =>
                          setPersonalTargetForm((f) => ({ ...f, visitTarget: Number(e.target.value) || 0 }))
                        }
                      />
                    </div>
                    <Button
                      variant="primary"
                      size="sm"
                      loading={actionBusy}
                      onClick={() => void handleSavePersonalTarget()}
                    >
                      保存个人月度目标
                    </Button>
                  </div>
                </SurfaceCard>

                <SurfaceCard className="p-4">
                  <SectionCardHeader title="一键下发陪访 / 谈单辅导任务" />
                  <div className="space-y-3">
                    <div className="space-y-1">
                      <label className="block text-xs font-medium text-fg-secondary">辅导 / 陪访具体事项</label>
                      <Textarea
                        rows={3}
                        value={coachForm.title}
                        onChange={(e) => setCoachForm((f) => ({ ...f, title: e.target.value }))}
                        placeholder="如：本周六下午 2 点陪同复看 17 栋 1203，重点攻坚总价与车位方案"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-xs font-medium text-fg-secondary">计划完成日期</label>
                      <Input
                        type="date"
                        value={coachForm.dueDate}
                        onChange={(e) => setCoachForm((f) => ({ ...f, dueDate: e.target.value }))}
                      />
                    </div>
                    <Button
                      variant="primary"
                      size="sm"
                      loading={actionBusy}
                      onClick={() => void handleSubmitCoach()}
                    >
                      直发至员工工作台
                    </Button>
                  </div>
                </SurfaceCard>
              </div>
            ) : (
              <InlineAlert
                tone="info"
                title="组织级视角：请使用指挥台「拆解下发月度目标」，或点击成员「穿透管理」调整个人指标"
              />
            )}
          </div>
        )}

        {/* Tab 8: 人事权限 */}
        {activeTab === "hr_scope" && canTeam && (
          <div className={`grid grid-cols-1 gap-4 ${targetType === "USER" ? "md:grid-cols-12" : ""}`}>
            {targetType === "USER" && (
              <div className="space-y-4 md:col-span-5">
                <SurfaceCard className="p-4">
                  <SectionCardHeader title="子树内一键调岗（部门调整）" />
                  <div className="space-y-3">
                    <div className="space-y-1">
                      <label className="block text-xs font-medium text-fg-secondary">当前所属组织</label>
                      <Input value={dossier?.deptName || "未分配"} disabled />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-xs font-medium text-fg-secondary">
                        调入目标组织（仅限管辖子树）*
                      </label>
                      <Select
                        size="sm"
                        value={transferForm.targetDeptId ? String(transferForm.targetDeptId) : SENTINEL_NONE}
                        onValueChange={(v) =>
                          setTransferForm((f) => ({ ...f, targetDeptId: v === SENTINEL_NONE ? undefined : Number(v) }))
                        }
                        options={[
                          { value: SENTINEL_NONE, label: "选择目标门店/小组" },
                          ...orgNodes.map((n) => ({
                            value: String(n.id),
                            label: `${n.deptName}（${n.memberCount}人）`
                          }))
                        ]}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-xs font-medium text-fg-secondary">调岗备注</label>
                      <Input
                        value={transferForm.reason}
                        onChange={(e) => setTransferForm((f) => ({ ...f, reason: e.target.value }))}
                        placeholder="如：支援新开盘项目案场"
                      />
                    </div>
                    <Button variant="primary" size="sm" loading={actionBusy} onClick={() => void handleTransferDept()}>
                      确认调岗
                    </Button>
                  </div>
                </SurfaceCard>

                <SurfaceCard className="border-rose-200 p-4">
                  <SectionCardHeader
                    title={<span className="text-rose-600">离职 / 停用一键全量交接（防飞单防丢客）</span>}
                  />
                  <div className="space-y-3">
                    <div className="space-y-1">
                      <label className="block text-xs font-medium text-fg-secondary">
                        选择接任同事（整包移交商机 + 待带看 + 工作计划）*
                      </label>
                      <Select
                        size="sm"
                        value={offboardForm.successorUserId ? String(offboardForm.successorUserId) : SENTINEL_NONE}
                        onValueChange={(v) =>
                          setOffboardForm((f) => ({
                            ...f,
                            successorUserId: v === SENTINEL_NONE ? undefined : Number(v)
                          }))
                        }
                        options={[
                          { value: SENTINEL_NONE, label: "选择管辖子树内的接任人" },
                          ...eligibleSuccessors.map((p) => ({
                            value: String(p.userId),
                            label: `${p.userName}（${p.deptName}）`
                          }))
                        ]}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-fg-secondary">同步停用原员工账号（立即禁止登录）</span>
                      <Switch
                        checked={offboardForm.disableAccount}
                        onCheckedChange={(v) => setOffboardForm((f) => ({ ...f, disableAccount: v }))}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-xs font-medium text-fg-secondary">交接原因</label>
                      <Input
                        value={offboardForm.reason}
                        onChange={(e) => setOffboardForm((f) => ({ ...f, reason: e.target.value }))}
                        placeholder="如：员工离职 / 长期休假防客户流失"
                      />
                    </div>
                    <Button
                      variant="danger"
                      size="sm"
                      loading={actionBusy}
                      onClick={() => {
                        if (!offboardForm.successorUserId) {
                          toast.warning("请先选择接任全部客户的同事");
                          return;
                        }
                        setConfirmOffboardOpen(true);
                      }}
                    >
                      执行一键全量交接
                    </Button>
                  </div>
                </SurfaceCard>
              </div>
            )}

            <div className={targetType === "USER" ? "md:col-span-7" : ""}>
              <SurfaceCard className="p-4">
                <SectionCardHeader
                  title={`四维管理权限下放（${targetType === "USER" ? "授予该员工" : "授予该部门"}）`}
                />
                <div className="space-y-3">
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-fg-secondary">
                      授权签约法人主体（多个用逗号分隔，留空不限）
                    </label>
                    <Input
                      value={scopeForm.legalEntitiesText}
                      onChange={(e) => setScopeForm((f) => ({ ...f, legalEntitiesText: e.target.value }))}
                      placeholder="如：华东置业有限公司, 城南开发公司"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-fg-secondary">
                      折扣审批底线（%，如 95 代表最低可批 95 折）
                    </label>
                    <div className="flex items-center gap-3">
                      <label className="flex items-center gap-2 text-xs text-fg-secondary">
                        <Switch
                          checked={scopeForm.enableDiscountLimit}
                          onCheckedChange={(v) => setScopeForm((f) => ({ ...f, enableDiscountLimit: v }))}
                        />
                        <span>启用底线</span>
                      </label>
                      {scopeForm.enableDiscountLimit && (
                        <Input
                          type="number"
                          min={50}
                          max={100}
                          step={0.5}
                          value={scopeForm.maxDiscountPct ?? 95}
                          onChange={(e) =>
                            setScopeForm((f) => ({ ...f, maxDiscountPct: Number(e.target.value) || 95 }))
                          }
                          className="w-28"
                        />
                      )}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-line-subtle bg-surface-subtle/50 px-3 py-2">
                    <span className="text-xs text-fg-secondary">
                      授予子树子管理员身份（允许其继续穿透管理下级组织与成员）
                    </span>
                    <Switch
                      checked={scopeForm.subtreeAdminFlag}
                      onCheckedChange={(v) => setScopeForm((f) => ({ ...f, subtreeAdminFlag: v }))}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-fg-secondary">授权说明</label>
                    <Input
                      value={scopeForm.remark}
                      onChange={(e) => setScopeForm((f) => ({ ...f, remark: e.target.value }))}
                      placeholder="如：授权为城西片区负责人，负责 3 家门店"
                    />
                  </div>
                  <Button variant="primary" size="sm" loading={actionBusy} onClick={() => void handleDelegateScope()}>
                    保存四维授权规则
                  </Button>
                </div>
              </SurfaceCard>
            </div>
          </div>
        )}

        {/* Tab 9: 下级组织 */}
        {activeTab === "sub_org" && canTeam && targetType === "DEPT" && (
          <div className="space-y-4">
            <SurfaceCard className="p-4">
              <SectionCardHeader
                title={`在「${dossier?.targetName || targetName || "当前节点"}」下新建子组织 / 门店 / 销售小组`}
              />
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  value={newDeptName}
                  onChange={(e) => setNewDeptName(e.target.value)}
                  placeholder="输入新子组织名称，如：玉带湾案场三组 / 城南旗舰店"
                  className="w-[340px]"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void handleCreateSubDept();
                  }}
                />
                <Button variant="primary" size="sm" loading={actionBusy} onClick={() => void handleCreateSubDept()}>
                  立即创建
                </Button>
              </div>
              <p className="mt-2 text-xs text-fg-muted">
                支持无限层级建树（集团 / 区域 / 城市 / 门店 / 案场小组），创建后立即生效并自动归属当前管辖子树。
              </p>
            </SurfaceCard>

            <SurfaceCard className="p-4">
              <SectionCardHeader title={`当前直属下级组织（${directChildDepts.length} 个）`} />
              {directChildDepts.length === 0 ? (
                <EmptyState title="暂无直属下级组织" />
              ) : (
                <DataTableShell>
                  <thead>
                    <tr>
                      <th className={TH_CLS}>组织名称</th>
                      <th className={TH_CLS}>组织编码</th>
                      <th className={TH_CLS}>在编人数</th>
                    </tr>
                  </thead>
                  <tbody>
                    {directChildDepts.map((d) => (
                      <tr key={d.id} className="hover:bg-surface-subtle/50">
                        <td className={`${TD_CLS} font-medium`}>{d.deptName}</td>
                        <td className={`${TD_CLS} font-mono text-[11px]`}>
                          {(d as { deptCode?: string }).deptCode || d.deptType || `#${d.id}`}
                        </td>
                        <td className={`${TD_CLS} tabular-nums`}>{d.memberCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </DataTableShell>
              )}
            </SurfaceCard>
          </div>
        )}
      </WorkspaceDrawer>

      {/* 驳回审批弹窗 */}
      <PromptModal
        open={Boolean(rejectApprovalRow)}
        onOpenChange={(v) => {
          if (!v) setRejectApprovalRow(null);
        }}
        title="驳回审批"
        description="请输入驳回原因（将记录在不可篡改审计链中）："
        placeholder="如：折扣超底线 / 请先安排代班人"
        confirmLabel="确认驳回"
        danger
        required={false}
        loading={actionBusy}
        onConfirm={async (val) => {
          if (!rejectApprovalRow) return;
          await executeDecideApproval(rejectApprovalRow, false, val);
          setRejectApprovalRow(null);
        }}
      />

      {/* 批量退回公海确认 */}
      <ConfirmDialog
        open={confirmDropOpen}
        onOpenChange={setConfirmDropOpen}
        title="批量退回公海"
        description={`确认将选中的 ${selectedOppIds.length} 条商机强制退回公海池重新分配吗？`}
        confirmLabel="确认退回"
        danger
        loading={actionBusy}
        onConfirm={() => void handleBatchDropPool()}
      />

      {/* 离职全量交接确认 */}
      <ConfirmDialog
        open={confirmOffboardOpen}
        onOpenChange={setConfirmOffboardOpen}
        title="离职/停用一键全量交接确认"
        description={`即将把「${dossier?.targetName || targetName || "该成员"}」名下全部活跃商机、未完成带看与工作计划整体移交给「${successorName}」${
          offboardForm.disableAccount ? "，并立即冻结停用原员工账号" : ""
        }。该操作会写入不可篡改审计链，确认继续吗？`}
        confirmLabel="确认执行全量交接"
        danger
        loading={actionBusy}
        onConfirm={() => void handleOffboardHandover()}
      />

      {/* 内置 AI 签单副驾驶弹窗 */}
      <ModalDialog
        open={copilotOpen}
        onOpenChange={setCopilotOpen}
        title={`AI 签单副驾驶 · ${copilotTitle}`}
        maxWidth="680px"
      >
        {copilotLoading ? (
          <Skeleton className="h-44 w-full rounded-lg" />
        ) : copilotData ? (
          <div className="space-y-3 text-xs">
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-line-subtle bg-surface-subtle/60 p-3">
              <div>
                赢单概率：<strong className="text-base text-primary">{copilotData.winProbability}%</strong>
              </div>
              <StatusBadge tone={copilotData.temperature === "HOT" ? "danger" : "warning"}>
                {copilotData.temperature}
              </StatusBadge>
              <span className="text-fg-muted">下一步：{copilotData.nextBestAction}</span>
            </div>
            {copilotData.buyerResistances?.length > 0 && (
              <div className="space-y-1">
                <div className="font-semibold text-fg">核心抗性识别</div>
                {copilotData.buyerResistances.map((r, idx) => (
                  <div key={idx} className="rounded border border-line-subtle px-2.5 py-1.5">
                    <StatusBadge tone={r.severity === "HIGH" ? "danger" : "warning"}>{r.category}</StatusBadge>{" "}
                    <span className="text-fg-secondary">{r.signal}</span>
                  </div>
                ))}
              </div>
            )}
            {copilotData.objectionPlaybooks?.length > 0 && (
              <div className="space-y-1.5">
                <div className="font-semibold text-fg">针对性攻单话术</div>
                {copilotData.objectionPlaybooks.map((p, idx) => (
                  <div key={idx} className="rounded-lg border border-primary/20 bg-primary/5 p-2.5">
                    <div className="font-medium text-fg">异议：{p.objection}</div>
                    <div className="mt-1 text-fg-secondary">{p.responseScript}</div>
                  </div>
                ))}
              </div>
            )}
            {copilotData.wechatFollowUpCopy && (
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-fg">微信跟进文案</span>
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => {
                      void navigator.clipboard?.writeText(copilotData.wechatFollowUpCopy);
                      toast.success("已复制微信跟进文案");
                    }}
                  >
                    复制
                  </Button>
                </div>
                <pre className="whitespace-pre-wrap rounded-lg border border-line-subtle bg-surface-subtle p-2.5 text-xs text-fg">
                  {copilotData.wechatFollowUpCopy}
                </pre>
              </div>
            )}
          </div>
        ) : (
          <EmptyState title="暂无分析结果" />
        )}
      </ModalDialog>

      {/* 内置 AI 购房方案弹窗 */}
      <ModalDialog
        open={proposalOpen}
        onOpenChange={setProposalOpen}
        title={`AI 专属购房方案 · ${proposalTitle}`}
        maxWidth="720px"
      >
        {proposalLoading ? (
          <Skeleton className="h-44 w-full rounded-lg" />
        ) : proposalData ? (
          <div className="space-y-3 text-xs">
            <div className="rounded-lg border border-primary/20 bg-primary/5 p-3">
              <div className="text-sm font-semibold text-fg">{proposalData.headline}</div>
              <p className="mt-1 leading-relaxed text-fg-secondary">{proposalData.executivePitch}</p>
            </div>
            {proposalData.units?.length > 0 && (
              <DataTableShell>
                <thead>
                  <tr>
                    <th className={TH_CLS}>楼盘/房号</th>
                    <th className={TH_CLS}>户型面积</th>
                    <th className={TH_CLS}>总价/首付/月供</th>
                    <th className={TH_CLS}>核心优势</th>
                  </tr>
                </thead>
                <tbody>
                  {proposalData.units.map((u) => (
                    <tr key={u.unitId}>
                      <td className={TD_CLS}>
                        <div className="font-medium">{u.projectName}</div>
                        <div className="text-fg-muted">{u.unitLabel}</div>
                      </td>
                      <td className={TD_CLS}>
                        {u.layoutText} · {u.areaSqm}
                      </td>
                      <td className={`${TD_CLS} tabular-nums`}>
                        <div>总价：{u.totalPrice}</div>
                        <div className="text-fg-muted">
                          首付 {u.downPaymentAmount} / 月供 {u.monthlyPayment}
                        </div>
                      </td>
                      <td className={TD_CLS}>{u.pros}</td>
                    </tr>
                  ))}
                </tbody>
              </DataTableShell>
            )}
            {proposalData.wechatShareText && (
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-fg">微信发客方案文案</span>
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => {
                      void navigator.clipboard?.writeText(proposalData.wechatShareText);
                      toast.success("已复制方案文案");
                    }}
                  >
                    复制
                  </Button>
                </div>
                <pre className="whitespace-pre-wrap rounded-lg border border-line-subtle bg-surface-subtle p-2.5 text-xs text-fg">
                  {proposalData.wechatShareText}
                </pre>
              </div>
            )}
          </div>
        ) : (
          <EmptyState title="暂无方案内容" />
        )}
      </ModalDialog>
    </>
  );
}
