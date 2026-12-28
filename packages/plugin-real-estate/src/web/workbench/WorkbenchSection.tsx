import { AdvisorMemoPanel } from "./AdvisorMemoPanel";
import { advisorMemoApi } from "./advisorMemoApi";
import VisitRecapFields from "./VisitRecapFields";
import { emptyRecap, recapPayload } from "../../../../../shared/real-estate/visit-recap";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { ChevronDown, ChevronUp, Plus, RefreshCw } from "lucide-react";
import {
  Button,
  EmptyState,
  InlineAlert,
  Input,
  ModalDialog,
  Select,
  StatusBadge,
  SurfaceCard,
  Switch,
  Textarea
} from "@saas-basics/ui";
import {
  acceptReAssignment,
  addReFollowUp,
  carryOverReWorkPlan,
  completeReVisit,
  completeReWorkPlan,
  createReVisitInvitation,
  createReWorkPlan,
  decideReLeave,
  getReCockpitOverview,
  getReWorkbenchActionCenter,
  listReLeaveDelegations,
  listReOfflineConflicts,
  listRePendingAssignments,
  listReShareGrants,
  listReVisitRange,
  listReWorkPlans,
  rejectReAssignment,
  reopenReWorkPlan,
  rescheduleReVisit,
  resolveReOfflineConflict,
  respondReVisitInvitation,
  revealReDelegateContact,
  submitReLeaveDelegation,
  type ReCockpitOverview,
  type ReVisitRow,
  type ReWorkbenchActionCenter,
  type ReWorkPlanRow
} from "../../api";
import { formatExactMoney } from "../../utils/re-money";
import {
  localWorkDate,
  personalPlanTiming,
  workPlanSlot,
  workPlanTitle
} from "../../../../../shared/real-estate/calendar";
import { revisitQuestions } from "../../../../../shared/real-estate/share-feedback";
import {
  dispatchReBadgesUpdate,
  extractErrMsg,
  localDay,
  useReWorkPage,
  useWorkbenchAuth,
  useWorkbenchDataStore
} from "./_workbenchHelpers";
import { ReReminderInbox } from "./ReReminderInbox";
import { ReVisitorRadarCard } from "./ReVisitorRadarCard";
import { TodaySelection } from "../selection/Conversion";
import { call as selectionCall } from "../selection/DesktopSelection";
import { DesktopStudio } from "../acquisition/DesktopStudio";
import { ReAdvisorAiWorkbenchCard } from "./ReAdvisorAiWorkbenchCard";
import { QuickStartOnboardingCard } from "./QuickStartOnboardingCard";
import "./workbench.css";

export interface WorkbenchSectionProps {
  onOpenCustomer?: (oppId: number) => void;
  onGoMatch?: (oppId: number) => void;
}

type AgendaItem =
  | { kind: "VISIT"; dateKey: string; sortKey: string; timeLabel: string; visit: ReVisitRow }
  | { kind: "PLAN"; dateKey: string; sortKey: string; timeLabel: string; plan: ReWorkPlanRow };

const TIME_SLOTS = Array.from({ length: 27 }, (_, i) => {
  const mins = 8 * 60 + i * 30;
  const h = String(Math.floor(mins / 60)).padStart(2, "0");
  const m = String(mins % 60).padStart(2, "0");
  return `${h}:${m}`;
});

const LEAVE_STATUS_MAP: Record<string, string> = {
  EXPIRED: "已结束",
  APPROVED: "已批准",
  PENDING: "待负责人审批",
  REJECTED: "已驳回"
};

function visitStatusLabel(status?: string): string {
  const map: Record<string, string> = {
    SCHEDULED: "已约好",
    COMPLETED: "已完成",
    RESCHEDULED: "已改时间",
    NO_SHOW: "客户未到",
    CANCELLED: "双方取消",
    CLIENT_CANCELLED: "客户单方取消"
  };
  return (status && map[status]) || status || "-";
}

function visitStatusTone(status?: string): "success" | "danger" | "warning" | "primary" {
  if (status === "COMPLETED") return "success";
  if (status && ["NO_SHOW", "CANCELLED", "CLIENT_CANCELLED"].includes(status)) return "danger";
  if (status === "RESCHEDULED") return "warning";
  return "primary";
}

export function WorkbenchSection({ onOpenCustomer, onGoMatch }: WorkbenchSectionProps) {
  const navigate = useNavigate();
  const { currentUser, hasPermission, enabledRealEstatePaths, workspaceKind } = useWorkbenchAuth();
  const pilot = workspaceKind === "PERSONAL" || workspaceKind === "TEAM";
  const canReceiveAssignments = workspaceKind !== "PERSONAL" && enabledRealEstatePaths.has("customers/pool");
  const canSchedule = enabledRealEstatePaths.has("visits/schedule");
  const canFollowUp = hasPermission("biz_real_estate:followup");
  const canReport = workspaceKind === "TEAM" && canFollowUp && enabledRealEstatePaths.has("matching/selection")
    && hasPermission("biz_real_estate:pool") && hasPermission("biz_real_estate:query") && hasPermission("biz_real_estate:ai");
  const openTeamReport = (id: number) => navigate("/apps/real_estate/matching/selection?panel=practice&opportunityId=" + id);
  const projectPage = enabledRealEstatePaths.has("projects/inventory") ? "projects/inventory" : "projects/list";
  const { page, pageLabel, handle, recordId, searchParams } = useReWorkPage();
  const {
    opportunities,
    projects,
    teamUsers,
    selectedOpportunityId,
    workbenchFilter,
    setWorkbenchFilter,
    consumeIntent,
    ensureOpportunities,
    ensureProjects,
    ensureTeamUsers
  } = useWorkbenchDataStore();

  const handleOpenCustomer = useCallback(
    (oppId: number) => {
      if (onOpenCustomer) {
        onOpenCustomer(oppId);
      } else {
        navigate(`/apps/real_estate/customers/opportunities/${oppId}`);
      }
    },
    [navigate, onOpenCustomer]
  );

  const showAgenda = !handle || ["today", "calendar", "schedule", "tasks"].includes(page);
  const showReminders = !handle || ["today", "notifications"].includes(page);
  const showLeave = !pilot && (!handle || page === "leave");

  const hasManagementCapability = !pilot && (
    hasPermission("biz_real_estate:manage") ||
    hasPermission("biz_real_estate:analytics") ||
    hasPermission("biz_real_estate:governance"));
  const canOpenScreen = hasPermission("biz_real_estate:analytics");
  const canViewTeam =
    hasPermission("biz_real_estate:manage") || hasPermission("biz_real_estate:assign");

  const todayStr = useMemo(() => localWorkDate(), []);
  const tomorrowStr = useMemo(() => localWorkDate(1), []);

  const [cockpitBrief, setCockpitBrief] = useState<ReCockpitOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [scheduleError, setScheduleError] = useState("");
  const [notifError, setNotifError] = useState("");

  const [visitRows, setVisitRows] = useState<ReVisitRow[]>([]);
  const [planRows, setPlanRows] = useState<ReWorkPlanRow[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [pendingAssignments, setPendingAssignments] = useState<any[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [delegations, setDelegations] = useState<any[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [offlineConflicts, setOfflineConflicts] = useState<any[]>([]);
  const [actionCenter, setActionCenter] = useState<ReWorkbenchActionCenter | null>(null);
  const [overdueExpanded, setOverdueExpanded] = useState(false);
  const [reminderRevision, setReminderRevision] = useState(0);
  const [approverChoices, setApproverChoices] = useState<Record<number, number | undefined>>({});

  // Delegate phone modal (replaces ElMessageBox.alert)
  const [delegateContactModal, setDelegateContactModal] = useState<string | null>(null);

  // Dialog visibilities
  const [visitDialogVisible, setVisitDialogVisible] = useState(false);
  const [rescheduleDialogVisible, setRescheduleDialogVisible] = useState(false);
  const [completeVisitDialogVisible, setCompleteVisitDialogVisible] = useState(false);
  const [memoOpen, setMemoOpen] = useState(false);
  const [memoCustomer, setMemoCustomer] = useState<number>();
  const canUseMemo = canFollowUp && hasPermission("biz_real_estate:query");
  const memoOptions = opportunities.filter((o) => o.ownerUserId === currentUser?.userId && !o.summaryRestricted);
  const [followUpDialogVisible, setFollowUpDialogVisible] = useState(false);
  const [planDialogVisible, setPlanDialogVisible] = useState(false);
  const [leaveDialogVisible, setLeaveDialogVisible] = useState(false);

  // Forms
  const [visitForm, setVisitForm] = useState({
    opportunityId: undefined as number | undefined,
    projectCode: "",
    unitLabel: "",
    visitKind: "ONSITE",
    channel: "WECHAT",
    date: todayStr,
    time: "10:00",
    durationMinutes: 60,
    confirmedByCustomer: true,
    purpose: ""
  });

  const [rescheduleForm, setRescheduleForm] = useState({
    visitId: 0,
    opportunityTitle: "",
    projectCode: "",
    originalTime: "",
    newDate: todayStr,
    newTime: "14:00",
    durationMinutes: 60,
    reason: "",
    conflictHint: ""
  });

  const [recap, setRecap] = useState(() => emptyRecap([]));
  const [completeVisitForm, setCompleteVisitForm] = useState({
    visitId: 0,
    opportunityTitle: "",
    outcome: "COMPLETED" as "COMPLETED" | "NO_SHOW" | "CANCELLED" | "CLIENT_CANCELLED",
    actualAttendeeCount: 1,
    canPlan: false,
    cancelOrNoShowReason: ""
  });

  const [followUpForm, setFollowUpForm] = useState({
    opportunityId: undefined as number | undefined,
    channel: "PHONE",
    quoteOrSummary: "",
    nextAction: "",
    nextDueDate: "",
    stageAfter: "",
    deferred: false,
    deferReason: "",
    showMore: false
  });

  const [planTimingIssue, setPlanTimingIssue] = useState("");
  const [planForm, setPlanForm] = useState({
    timed: false,
    startTime: "",
    endTime: "",
    title: "",
    taskType: "PERSONAL",
    planDate: todayStr,
    opportunityId: undefined as number | undefined
  });

  const [leaveForm, setLeaveForm] = useState(() => ({
    startAt: new Date(Date.now() + 3600 * 1000).toISOString().slice(0, 19),
    endAt: new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 19),
    delegateUserId: undefined as number | undefined,
    reason: ""
  }));

  const agendaCustomers = useMemo(
    () => new Map(opportunities.map((o) => [o.id, o])),
    [opportunities]
  );

  const projectNameByCode = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of projects) {
      if (p.projectCode && p.projectName) {
        map.set(p.projectCode, p.projectName);
      }
    }
    return map;
  }, [projects]);

  const resolveProjectLabel = useCallback(
    (projectCode?: string | null, projectName?: string | null, fallback = "未定楼盘"): string => {
      const explicitName = (projectName || "").trim();
      if (explicitName) return explicitName;
      if (projectCode) {
        return projectNameByCode.get(projectCode) || projectCode;
      }
      return fallback;
    },
    [projectNameByCode]
  );

  const requestedAssignment = Number(searchParams.get("assignmentId")) || undefined;
  const displayedAssignments = useMemo(
    () =>
      requestedAssignment
        ? pendingAssignments.filter((a) => a.id === requestedAssignment)
        : pendingAssignments,
    [pendingAssignments, requestedAssignment]
  );

  const rangeWindow = useMemo(() => {
    const activeDate = workbenchFilter.activeDate || todayStr;
    const base = new Date(`${activeDate}T12:00:00`);
    if (workbenchFilter.calendarMode === "DAY") {
      return { start: activeDate, end: activeDate };
    }
    const day = base.getDay() || 7;
    const monday = new Date(base.getTime() - (day - 1) * 86400000);
    const sunday = new Date(monday.getTime() + 6 * 86400000);
    return { start: localDay(monday), end: localDay(sunday) };
  }, [todayStr, workbenchFilter.activeDate, workbenchFilter.calendarMode]);

  const unifiedAgenda = useMemo<AgendaItem[]>(() => {
    const list: AgendaItem[] = [];
    for (const v of visitRows) {
      const dt = String(v.scheduledStartAt || "").slice(0, 10) || workbenchFilter.activeDate;
      const start = String(v.scheduledStartAt || "").slice(11, 16) || "00:00";
      const end = String(v.scheduledEndAt || "").slice(11, 16) || "";
      list.push({
        kind: "VISIT",
        dateKey: dt,
        sortKey: `${v.scheduledStartAt || ""}-V-${v.id}`,
        timeLabel: end ? `${start} - ${end}` : start,
        visit: v
      });
    }
    for (const p of planRows) {
      const dt = p.planDate || workbenchFilter.activeDate;
      const slot = workPlanSlot(p, dt);
      list.push({
        kind: "PLAN",
        dateKey: dt,
        sortKey: `${slot.sortAt}-P-${p.id}`,
        timeLabel: slot.label,
        plan: p
      });
    }
    return list
      .filter(
        (item) =>
          (page !== "tasks" || item.kind === "PLAN") &&
          (page !== "schedule" || item.kind === "VISIT") &&
          (!recordId || (item.kind === "PLAN" ? item.plan.id : item.visit.id) === recordId)
      )
      .sort((a, b) => a.sortKey.localeCompare(b.sortKey));
  }, [page, planRows, recordId, visitRows, workbenchFilter.activeDate]);

  const notifyBadgesRefresh = useCallback(async () => {
    setReminderRevision((r) => r + 1);
    await dispatchReBadgesUpdate();
  }, []);

  const loadAgenda = useCallback(
    async (overrideRange?: { start: string; end: string }, overrideScope?: "MY" | "TEAM") => {
      setLoading(true);
      setScheduleError("");
      try {
        const win = overrideRange ?? rangeWindow;
        const rawScope = overrideScope ?? workbenchFilter.viewScope;
        const scope = rawScope === "TEAM" && canViewTeam ? "TEAM" : "MY";
        const [visits, plans, assigns, leaves, ac] = await Promise.all([
          listReVisitRange(win.start, win.end, scope),
          listReWorkPlans(win.start, win.end),
          canReceiveAssignments ? listRePendingAssignments() : [],
          showLeave ? listReLeaveDelegations() : [],
          getReWorkbenchActionCenter(scope === "TEAM").catch(() => {
            setScheduleError("回访和提醒加载失败，请刷新重试");
            return null;
          })
        ]);
        setVisitRows(visits);
        setPlanRows(plans);
        setPendingAssignments(assigns);
        setDelegations(leaves);
        setActionCenter(ac);
        if (ac && ac.newlyGeneratedReminders > 0) {
          setReminderRevision((r) => r + 1);
          void dispatchReBadgesUpdate();
        }
      } catch (err: unknown) {
        setScheduleError(extractErrMsg(err, "日程加载失败"));
      } finally {
        setLoading(false);
      }
    },
    [canReceiveAssignments, canViewTeam, showLeave, rangeWindow, workbenchFilter.viewScope]
  );

  const loadRemindersAndConflicts = useCallback(async () => {
    setNotifError("");
    try {
      const conflicts = await listReOfflineConflicts();
      setOfflineConflicts(conflicts.filter((c) => c.resolutionStatus === "CONFLICT_PENDING"));
    } catch (err: unknown) {
      setNotifError(extractErrMsg(err, "离线冲突读取失败"));
    }
  }, []);

  const openVisitModal = useCallback(
    (oppId?: number, projectCode?: string, unitLabel?: string) => {
      setVisitForm({
        opportunityId: oppId || selectedOpportunityId,
        projectCode: projectCode || "",
        unitLabel: unitLabel || "",
        visitKind: "ONSITE",
        channel: "WECHAT",
        date: workbenchFilter.activeDate || todayStr,
        time: "10:00",
        durationMinutes: 60,
        confirmedByCustomer: true,
        purpose: ""
      });
      setVisitDialogVisible(true);
    },
    [selectedOpportunityId, todayStr, workbenchFilter.activeDate]
  );

  // Initial mount + route query bootstrap
  useEffect(() => {
    let active = true;
    const init = async () => {
      if (handle) {
        const nextMode = page === "calendar" ? "WEEK" : "DAY";
        const dateParam = searchParams.get("date") || "";
        setWorkbenchFilter({
          calendarMode: nextMode,
          ...(/^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? { activeDate: dateParam } : {})
        });
      }
      await Promise.all([
        showAgenda ? ensureOpportunities().catch(() => undefined) : Promise.resolve(),
        showAgenda ? ensureProjects().catch(() => undefined) : Promise.resolve(),
        !handle ? loadRemindersAndConflicts() : Promise.resolve(),
        dispatchReBadgesUpdate()
      ]);
      if (!active) return;

      if (showLeave && page === "leave") {
        await Promise.all([
          ensureTeamUsers().catch(() => undefined),
          listReLeaveDelegations()
            .then((rows) => {
              if (active) setDelegations(rows);
            })
            .catch(() => undefined)
        ]);
      }

      if (hasManagementCapability) {
        getReCockpitOverview()
          .then((ov) => {
            if (active) setCockpitBrief(ov);
          })
          .catch(() => undefined);
      }

      const intent = consumeIntent("SCHEDULE_VISIT");
      const shareId = Number(searchParams.get("shareId"));
      const oppId = intent?.opportunityId || Number(searchParams.get("opportunityId"));
      if (canSchedule && (intent || (page === "schedule" && shareId > 0 && oppId > 0))) {
        openVisitModal(oppId, intent?.projectCode, intent?.unitLabel);
        if (shareId > 0) {
          try {
            const shares = await listReShareGrants(oppId);
            const grant = shares.find((row) => row.id === shareId && !row.revoked);
            if (active) {
              setVisitForm((f) => ({
                ...f,
                purpose: revisitQuestions(grant?.memberFeedbackJson),
                confirmedByCustomer: false
              }));
            }
          } catch {
            toast.warning("家庭选房意见暂时无法读取，可手工填写本次要确认的问题");
          }
        }
      }
    };
    void init();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handle, page]);

  // Reload agenda whenever rangeWindow or viewScope changes
  useEffect(() => {
    if (showAgenda) {
      void loadAgenda();
    }
  }, [showAgenda, loadAgenda]);

  useEffect(() => {
    if (!showAgenda || !canReport) return;
    const changed = () => void loadAgenda();
    window.addEventListener("real-estate:team-report", changed);
    return () => window.removeEventListener("real-estate:team-report", changed);
  }, [showAgenda, canReport, loadAgenda]);

  // Handlers
  const openExecutiveScreen = () => window.open("/real-estate-screen", "_blank");
  const openCommandCenter = () => navigate("/apps/real_estate/team/roster");

  const handleCompleteOverduePlan = async (planId: number) => {
    try {
      await completeReWorkPlan(planId);
      toast.success("逾期计划已完成");
      await loadAgenda();
      await notifyBadgesRefresh();
    } catch (err: unknown) {
      toast.error(extractErrMsg(err, "操作失败"));
    }
  };

  const handleCarryOverToTomorrow = async (planId: number, reason = "今日工作台顺延至明日处理") => {
    try {
      await carryOverReWorkPlan(planId, tomorrowStr, reason);
      toast.success(`已顺延至明日 (${tomorrowStr})`);
      await loadAgenda();
      await notifyBadgesRefresh();
    } catch (err: unknown) {
      toast.error(extractErrMsg(err, "顺延失败"));
    }
  };

  const showDelegateContact = async (visitId: number) => {
    try {
      const phone = await revealReDelegateContact(visitId);
      setDelegateContactModal(phone);
    } catch (e: unknown) {
      toast.error(extractErrMsg(e, "联系方式暂不可查"));
    }
  };

  const submitVisit = async () => {
    if (!visitForm.opportunityId) {
      toast.warning("请选择约带看的客户");
      return;
    }
    const candidateTime = `${visitForm.date}T${visitForm.time}:00`;
    setSaving(true);
    try {
      const inv = await createReVisitInvitation({
        opportunityId: visitForm.opportunityId,
        visitKind: visitForm.visitKind,
        channel: visitForm.channel,
        purpose: visitForm.purpose.trim() || "楼盘带看",
        candidateTime,
        projectCode: visitForm.projectCode || undefined,
        unitLabels: visitForm.unitLabel ? [visitForm.unitLabel] : undefined
      });
      if (visitForm.confirmedByCustomer) {
        await respondReVisitInvitation(
          inv.id,
          {
            status: "ACCEPTED",
            decisionReason: "客户已确认时间",
            durationMinutes: visitForm.durationMinutes,
            unitLabels: visitForm.unitLabel ? [visitForm.unitLabel] : undefined
          },
          `pc-visit-accept-${inv.id}`
        );
        toast.success("带看预约已写入日程");
      } else {
        toast.success("已记录待回复带看邀约");
      }
      setVisitDialogVisible(false);
      setWorkbenchFilter({ activeDate: visitForm.date });
      await loadAgenda();
      await notifyBadgesRefresh();
    } catch (err: unknown) {
      toast.error(extractErrMsg(err, "约带看失败，请检查时段是否冲突"));
    } finally {
      setSaving(false);
    }
  };

  const openRescheduleModal = (visit: ReVisitRow) => {
    setRescheduleForm({
      visitId: visit.id,
      opportunityTitle: visit.opportunityTitle,
      projectCode: visit.projectCode || "-",
      originalTime: String(visit.scheduledStartAt || "").slice(0, 16).replace("T", " "),
      newDate: String(visit.scheduledStartAt || todayStr).slice(0, 10),
      newTime: String(visit.scheduledStartAt || "14:00").slice(11, 16) || "14:00",
      durationMinutes: 60,
      reason: "",
      conflictHint: ""
    });
    setRescheduleDialogVisible(true);
  };

  const submitReschedule = async () => {
    if (!rescheduleForm.reason.trim()) {
      toast.warning("请填写改时间原因");
      return;
    }
    const newStartAt = `${rescheduleForm.newDate}T${rescheduleForm.newTime}:00`;
    const endDate = new Date(new Date(newStartAt).getTime() + rescheduleForm.durationMinutes * 60000);
    const pad = (n: number) => String(n).padStart(2, "0");
    const newEndAt = `${endDate.getFullYear()}-${pad(endDate.getMonth() + 1)}-${pad(endDate.getDate())}T${pad(endDate.getHours())}:${pad(endDate.getMinutes())}:00`;
    setSaving(true);
    setRescheduleForm((f) => ({ ...f, conflictHint: "" }));
    try {
      await rescheduleReVisit(rescheduleForm.visitId, {
        newStartAt,
        newEndAt,
        reason: rescheduleForm.reason.trim()
      });
      toast.success("带看时间已调整");
      setRescheduleDialogVisible(false);
      setWorkbenchFilter({ activeDate: rescheduleForm.newDate });
      await loadAgenda();
      await notifyBadgesRefresh();
    } catch (err: unknown) {
      setRescheduleForm((f) => ({
        ...f,
        conflictHint: extractErrMsg(err, "改期冲突或失败")
      }));
    } finally {
      setSaving(false);
    }
  };

  const openCompleteVisitModal = (visit: ReVisitRow) => {
    setRecap(emptyRecap(visit.unitLabels || []));
    setCompleteVisitForm({
      visitId: visit.id,
      opportunityTitle: visit.opportunityTitle,
      outcome: "COMPLETED",
      actualAttendeeCount: 1,
      canPlan: !!visit.ownerUserId && visit.ownerUserId === currentUser?.userId && hasPermission("biz_real_estate:followup"),
      cancelOrNoShowReason: ""
    });
    setCompleteVisitDialogVisible(true);
  };

  const submitCompleteVisit = async () => {
    setSaving(true);
    try {
      const attended = completeVisitForm.outcome === "COMPLETED";
      const detail = attended ? recapPayload(recap) : undefined;
      if (attended && (!Number.isInteger(completeVisitForm.actualAttendeeCount) || completeVisitForm.actualAttendeeCount < 1)) {
        toast.warning("请填写实际到场人数");
        return;
      }
      await completeReVisit(completeVisitForm.visitId, {
        outcome: completeVisitForm.outcome,
        actualAttendeeCount: attended ? completeVisitForm.actualAttendeeCount : 0,
        ...detail,
        cancelOrNoShowReason: attended ? undefined : completeVisitForm.cancelOrNoShowReason.trim() || undefined
      });
      toast.success(detail?.followUpAt ? "已保存复盘并安排回访" : "带看结果已登记");
      setCompleteVisitDialogVisible(false);
      await loadAgenda();
      await notifyBadgesRefresh();
    } catch (err: unknown) {
      toast.error(extractErrMsg(err, "登记带看结果失败"));
    } finally {
      setSaving(false);
    }
  };

  const openFollowUpModal = (oppId?: number) => {
    setFollowUpForm({
      opportunityId: oppId || selectedOpportunityId,
      channel: "PHONE",
      quoteOrSummary: "",
      nextAction: "",
      nextDueDate: "",
      stageAfter: "",
      deferred: false,
      deferReason: "",
      showMore: false
    });
    setFollowUpDialogVisible(true);
  };

  const submitFollowUp = async () => {
    if (!followUpForm.opportunityId || !followUpForm.quoteOrSummary.trim()) {
      toast.warning("请选择客户并填写沟通结果");
      return;
    }
    if (followUpForm.nextDueDate && !(Date.parse(followUpForm.nextDueDate) > Date.now())) {
      toast.warning("下次联系时间需要晚于现在");
      return;
    }
    setSaving(true);
    try {
      await addReFollowUp({
        opportunityId: followUpForm.opportunityId,
        channel: followUpForm.channel,
        quoteOrSummary: followUpForm.quoteOrSummary.trim(),
        nextAction: followUpForm.nextAction.trim() || (followUpForm.nextDueDate ? "回访客户" : undefined),
        nextDueAt: followUpForm.nextDueDate ? `${followUpForm.nextDueDate}:00` : undefined,
        stageAfter: followUpForm.stageAfter || undefined,
        effectiveComm: !followUpForm.deferred,
        deferred: followUpForm.deferred,
        deferReason: followUpForm.deferReason.trim() || undefined
      });
      toast.success("跟进记录已保存");
      setFollowUpDialogVisible(false);
      await Promise.all([ensureOpportunities(true), loadAgenda()]);
      await notifyBadgesRefresh();
    } catch (err: unknown) {
      toast.error(extractErrMsg(err, "保存跟进失败"));
    } finally {
      setSaving(false);
    }
  };

  const openPlanModal = () => {
    setPlanTimingIssue("");
    setPlanForm({
      timed: false,
      startTime: "",
      endTime: "",
      title: "",
      taskType: "PERSONAL",
      planDate: workbenchFilter.activeDate || todayStr,
      opportunityId: undefined
    });
    setPlanDialogVisible(true);
  };

  const submitPlan = async () => {
    if (saving) return;
    if (!planForm.title.trim()) {
      toast.warning("请填写计划事项");
      return;
    }
    const timing = personalPlanTiming(planForm);
    if (!timing.ok) {
      setPlanTimingIssue(timing.issue);
      return;
    }
    setPlanTimingIssue("");
    setSaving(true);
    try {
      await createReWorkPlan({
        ...timing.fields,
        title: planForm.title.trim(),
        taskType: planForm.taskType,
        planDate: planForm.planDate,
        opportunityId: planForm.opportunityId
      });
      setPlanDialogVisible(false);
      setWorkbenchFilter({ activeDate: planForm.planDate });
      await loadAgenda();
      await notifyBadgesRefresh();
      toast.success("个人计划已添加");
    } catch (err: unknown) {
      toast.error(extractErrMsg(err, "创建失败"));
    } finally {
      setSaving(false);
    }
  };

  const handleCompletePlan = async (planId: number) => {
    try {
      await completeReWorkPlan(planId, "已完成");
      toast.success("已完成，误操作可点撤销");
      await loadAgenda();
      await notifyBadgesRefresh();
    } catch (err: unknown) {
      toast.error(extractErrMsg(err, "操作失败"));
    }
  };

  const handleReopenPlan = async (planId: number) => {
    try {
      await reopenReWorkPlan(planId);
      toast.info("已恢复为待办状态");
      await loadAgenda();
      await notifyBadgesRefresh();
    } catch (err: unknown) {
      toast.error(extractErrMsg(err, "撤销失败"));
    }
  };

  const openLeaveModal = async () => {
    await ensureTeamUsers().catch(() => undefined);
    setLeaveDialogVisible(true);
  };

  const submitLeave = async () => {
    if (!leaveForm.delegateUserId || !leaveForm.reason.trim()) {
      toast.warning("请选择接手代班同事并填写请假原因");
      return;
    }
    setSaving(true);
    try {
      await submitReLeaveDelegation({
        startAt: leaveForm.startAt,
        endAt: leaveForm.endAt,
        reason: leaveForm.reason.trim(),
        delegateUserId: leaveForm.delegateUserId
      });
      toast.success("申请已交给团队负责人，审批通过后生效");
      setLeaveDialogVisible(false);
      await loadAgenda();
      await notifyBadgesRefresh();
    } catch (err: unknown) {
      toast.error(extractErrMsg(err, "提交代班失败"));
    } finally {
      setSaving(false);
    }
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const reviewLeave = async (row: any, approved: boolean) => {
    const delegate = approverChoices[row.id] || row.delegateUserId;
    try {
      await decideReLeave(row.id, approved, delegate);
      setDelegations(await listReLeaveDelegations());
      toast.success(approved ? "代班安排已生效" : "已驳回申请");
      await notifyBadgesRefresh();
    } catch (err: unknown) {
      toast.error(extractErrMsg(err, "办理失败"));
    }
  };

  const handleAssignment = async (assignmentId: number, accept: boolean) => {
    try {
      if (accept) await acceptReAssignment(assignmentId);
      else await rejectReAssignment(assignmentId, "当前负荷已满退回");
      toast.success(accept ? "已接收分派客户" : "已退回分派");
      await Promise.all([loadAgenda(), ensureOpportunities(true)]);
      await notifyBadgesRefresh();
    } catch (err: unknown) {
      toast.error(extractErrMsg(err, "处理派单失败"));
    }
  };

  const handleResolveConflict = async (conflictId: number, acceptLocal: boolean) => {
    try {
      await resolveReOfflineConflict(conflictId, acceptLocal);
      toast.success(acceptLocal ? "已标记采纳本地草稿" : "已保留服务端最新数据并放弃本地冲突草稿");
      await loadRemindersAndConflicts();
    } catch (err: unknown) {
      toast.error(extractErrMsg(err, "处理冲突失败"));
    }
  };

  const pendingApprovalsCount = cockpitBrief
    ? cockpitBrief.pendingActions.pendingQuotes +
      cockpitBrief.pendingActions.pendingLeaves +
      cockpitBrief.pendingActions.pendingCoops
    : 0;

  const isTodayMode = !handle || page === "today";
  const teamView = canViewTeam && workbenchFilter.viewScope === "TEAM";
  const isTwoColumn = showAgenda && (showReminders || showLeave);
  const canReadTeamDetails = hasPermission("biz_real_estate:manage") || hasPermission("biz_real_estate:team");

  const totalUrgentCount = actionCenter
    ? actionCenter.upcomingVisits.length +
      actionCenter.overduePlans.length +
      actionCenter.overdueOpportunities.length
    : 0;

  const urgentItems = useMemo(() => {
    if (!actionCenter) return [];
    const list: Array<
      | { kind: "VISIT"; key: string; data: ReWorkbenchActionCenter["upcomingVisits"][number] }
      | { kind: "PLAN"; key: string; data: ReWorkbenchActionCenter["overduePlans"][number] }
      | { kind: "OPP"; key: string; data: ReWorkbenchActionCenter["overdueOpportunities"][number] }
    > = [];
    for (const up of actionCenter.upcomingVisits) list.push({ kind: "VISIT", key: `up-${up.id}`, data: up });
    for (const op of actionCenter.overduePlans) list.push({ kind: "PLAN", key: `op-${op.id}`, data: op });
    for (const oo of actionCenter.overdueOpportunities) list.push({ kind: "OPP", key: `oo-${oo.id}`, data: oo });
    return list;
  }, [actionCenter]);

  const visibleUrgentItems = overdueExpanded ? urgentItems : urgentItems.slice(0, 4);

  return (
    <div className="re-wb-root">
      {handle && pageLabel && <h2 className="mb-3 text-lg font-bold text-fg">{pageLabel}</h2>}

      {isTodayMode && (
        <QuickStartOnboardingCard
          tenantId={currentUser?.tenantId}
          userId={currentUser?.userId}
          canEditUnit={hasPermission("biz_real_estate:unit")}
          onRefreshWorkbench={() => void loadAgenda()}
        />
      )}

      {/* 能力驱动的管理者经营简报条 */}
      {hasManagementCapability && cockpitBrief && isTodayMode && (
        <SurfaceCard padding="sm" className="mb-3">
          <div className="re-wb-topbar" style={{ marginBottom: 0 }}>
            <div className="re-wb-toolbar text-xs text-fg">
              <StatusBadge tone="primary">{cockpitBrief.activeDeptName}</StatusBadge>
              <span>
                当月签约：<strong>{formatExactMoney(cockpitBrief.kpis.signedGmv)}</strong>（达成{" "}
                {cockpitBrief.kpis.achievementPct}%）
              </span>
              <span>
                带看：<strong>{cockpitBrief.kpis.periodVisits}</strong>
              </span>
              {cockpitBrief.kpis.overdueOpportunities > 0 && (
                <StatusBadge tone="danger">
                  逾期预警 {cockpitBrief.kpis.overdueOpportunities}
                </StatusBadge>
              )}
              {pendingApprovalsCount > 0 && (
                <StatusBadge tone="warning">待审批 {pendingApprovalsCount}</StatusBadge>
              )}
            </div>
            <div className="re-wb-toolbar">
              <Button size="xs" variant="soft" onClick={openCommandCenter}>
                组织指挥台
              </Button>
              {canOpenScreen && (
                <Button size="xs" variant="outline" onClick={openExecutiveScreen}>
                  经营大屏
                </Button>
              )}
            </div>
          </div>
        </SurfaceCard>
      )}

      {/* 顶部统一筛选与快捷操作栏 */}
      <SurfaceCard padding="sm" className="mb-3.5">
        <div className="re-wb-topbar" style={{ marginBottom: 0 }}>
          {showAgenda && (
            <div className="re-wb-toolbar">
              {canViewTeam && (
                <div className="inline-flex rounded-lg border border-line bg-surface-subtle p-0.5">
                  <Button
                    size="xs"
                    variant={workbenchFilter.viewScope === "MY" ? "primary" : "ghost"}
                    onClick={() => setWorkbenchFilter({ viewScope: "MY" })}
                  >
                    我的工作
                  </Button>
                  <Button
                    size="xs"
                    variant={workbenchFilter.viewScope === "TEAM" ? "primary" : "ghost"}
                    onClick={() => setWorkbenchFilter({ viewScope: "TEAM" })}
                  >
                    团队工作
                  </Button>
                </div>
              )}

              <div className="inline-flex rounded-lg border border-line bg-surface-subtle p-0.5">
                <Button
                  size="xs"
                  variant={workbenchFilter.calendarMode === "DAY" ? "primary" : "ghost"}
                  onClick={() => setWorkbenchFilter({ calendarMode: "DAY" })}
                >
                  按日
                </Button>
                <Button
                  size="xs"
                  variant={workbenchFilter.calendarMode === "WEEK" ? "primary" : "ghost"}
                  onClick={() => setWorkbenchFilter({ calendarMode: "WEEK" })}
                >
                  完整周历
                </Button>
              </div>

              <div className="inline-flex gap-1">
                <Button
                  size="xs"
                  variant={workbenchFilter.activeDate === todayStr ? "primary" : "outline"}
                  onClick={() => setWorkbenchFilter({ activeDate: todayStr })}
                >
                  今天
                </Button>
                <Button
                  size="xs"
                  variant={workbenchFilter.activeDate === tomorrowStr ? "primary" : "outline"}
                  onClick={() => setWorkbenchFilter({ activeDate: tomorrowStr })}
                >
                  明天
                </Button>
              </div>

              <Input
                aria-label="查看哪一天的日程"
                type="date"
                className="h-8 w-[142px] text-xs"
                value={workbenchFilter.activeDate}
                onChange={(e) => {
                  if (e.target.value) setWorkbenchFilter({ activeDate: e.target.value });
                }}
              />
            </div>
          )}

          <div className="re-wb-toolbar">
            {isTodayMode && (
              <>
                {enabledRealEstatePaths.has("customers/opportunities") && hasPermission("biz_real_estate:create") && <Button
                  variant="primary"
                  size="sm"
                  onClick={() => navigate("/apps/real_estate/customers/opportunities")}
                >
                  + 极速录客
                </Button>}
                {canUseMemo && <Button variant="outline" size="sm" onClick={() => {
                  setMemoCustomer(memoOptions.find((o) => o.id === selectedOpportunityId)?.id);
                  setMemoOpen(true);
                  void ensureOpportunities(true).catch(() => undefined);
                }}>
                  两分钟复盘
                </Button>}
                {canFollowUp && <Button variant="soft" size="sm" onClick={() => openFollowUpModal()}>
                  记跟进
                </Button>}
                {enabledRealEstatePaths.has(projectPage) && <Button
                  variant="outline"
                  size="sm"
                  onClick={() => navigate("/apps/real_estate/" + projectPage)}
                >
                  {projectPage === "projects/list" ? "查楼盘房源" : "查销控算价"}
                </Button>}
              </>
            )}
            {showAgenda && canSchedule && page !== "tasks" && (
              <Button variant="outline" size="sm" onClick={() => openVisitModal()}>
                约带看
              </Button>
            )}
            {showAgenda && canFollowUp && page !== "schedule" && (
              <Button variant="outline" size="sm" onClick={openPlanModal}>
                加计划
              </Button>
            )}
            {showLeave && (
              <Button variant="outline" size="sm" onClick={() => void openLeaveModal()}>
                请假代班
              </Button>
            )}
          </div>
        </div>
      </SurfaceCard>

      {/* 主两栏工作台：左栏（待处理预警 + 今日日程 + AI重点客户行动流） / 右栏（访客雷达 + 智能提醒 + 请假代班） */}
      <div className={`re-wb-grid ${isTwoColumn ? "" : "is-single"}`}>
        {showAgenda && (
          <div className="re-wb-main-col">
            {/* 1. 待处理预警（收束在主栏内，避免超宽屏整行拉伸与视线割裂） */}
            {isTodayMode && actionCenter && totalUrgentCount > 0 && (
              <SurfaceCard padding="none" className="re-wb-urgent-card overflow-hidden">
                <div className="re-wb-urgent-head">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-danger shrink-0" aria-hidden="true" />
                    <strong className="text-sm text-fg">待立即处理预警</strong>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      {actionCenter.overduePlans.length > 0 && (
                        <StatusBadge tone="danger">
                          逾期计划 {actionCenter.overduePlans.length}
                        </StatusBadge>
                      )}
                      {actionCenter.overdueOpportunities.length > 0 && (
                        <StatusBadge tone="danger">
                          逾期跟进 {actionCenter.overdueOpportunities.length}
                        </StatusBadge>
                      )}
                      {actionCenter.upcomingVisits.length > 0 && (
                        <StatusBadge tone="warning">
                          临近带看 {actionCenter.upcomingVisits.length}
                        </StatusBadge>
                      )}
                    </div>
                  </div>
                  {urgentItems.length > 4 && (
                    <Button
                      size="xs"
                      variant="ghost"
                      onClick={() => setOverdueExpanded((prev) => !prev)}
                    >
                      {overdueExpanded ? (
                        <>
                          收起 <ChevronUp className="h-3.5 w-3.5" />
                        </>
                      ) : (
                        <>
                          展开全部（{urgentItems.length}） <ChevronDown className="h-3.5 w-3.5" />
                        </>
                      )}
                    </Button>
                  )}
                </div>

                <div className="divide-y divide-line-subtle px-4">
                  {visibleUrgentItems.map((entry) => {
                    if (entry.kind === "VISIT") {
                      const up = entry.data;
                      return (
                        <div key={entry.key} className="re-wb-overdue-row">
                          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 text-xs">
                            <StatusBadge tone="warning">临近带看</StatusBadge>
                            <strong className="text-fg">{up.opportunityTitle}</strong>
                            <span className="text-fg-muted">
                              {resolveProjectLabel(
                                up.projectCode,
                                (up as { projectName?: string }).projectName
                              )}{" "}
                              · {up.scheduledStartAt}（{up.minutesUntilStart} 分钟后）
                            </span>
                          </div>
                          <div className="re-wb-toolbar shrink-0">
                            <Button size="xs" variant="link" onClick={() => handleOpenCustomer(up.opportunityId)}>
                              查看客户
                            </Button>
                          </div>
                        </div>
                      );
                    }
                    if (entry.kind === "PLAN") {
                      const op = entry.data;
                      return (
                        <div key={entry.key} className="re-wb-overdue-row">
                          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 text-xs">
                            <StatusBadge tone="danger">逾期 {op.overdueDays} 天</StatusBadge>
                            <strong className="text-fg">{op.title}</strong>
                            <span className="text-fg-muted">原定 {op.planDate}</span>
                          </div>
                          <div className="re-wb-toolbar shrink-0">
                            {op.planType === "PRIVATE_REVIEW" ? (
                              canReport && <Button size="xs" variant="primary" onClick={() => void handleCompleteOverduePlan(op.id)}>已核对安排</Button>
                            ) : op.planType === "TEAM_REPORT" ? (
                              canReport && op.opportunityId && <Button size="xs" variant="primary" onClick={() => openTeamReport(op.opportunityId!)}>回报进展</Button>
                            ) : <>
                              <Button size="xs" variant="link" onClick={() => void handleCompleteOverduePlan(op.id)}>
                                完成
                              </Button>
                              <Button size="xs" variant="link" onClick={() => void handleCarryOverToTomorrow(op.id)}>
                                顺延明日
                              </Button>
                            </>}
                          </div>
                        </div>
                      );
                    }
                    const oo = entry.data;
                    return (
                      <div key={entry.key} className="re-wb-overdue-row">
                        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 text-xs">
                          <StatusBadge tone="danger">逾期跟进</StatusBadge>
                          <strong className="text-fg">{oo.title}</strong>
                          <span className="text-fg-muted">
                            {oo.nextAction}（已超 {oo.overdueHours} 小时）
                          </span>
                        </div>
                        <div className="re-wb-toolbar shrink-0">
                          {onGoMatch && hasPermission("biz_real_estate:query") && <Button size="xs" variant="link" onClick={() => onGoMatch(oo.id)}>选房测算</Button>}
                          {hasPermission("biz_real_estate:visit") && <Button size="xs" variant="link" onClick={() => openVisitModal(oo.id)}>约看</Button>}
                          <Button size="xs" variant="link" onClick={() => openFollowUpModal(oo.id)}>
                            记跟进
                          </Button>
                          <Button size="xs" variant="ghost" onClick={() => handleOpenCustomer(oo.id)}>
                            档案
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </SurfaceCard>
            )}

            {isTodayMode && !teamView && hasPermission("biz_real_estate:query") && hasPermission("biz_real_estate:ai") && (
              <TodaySelection call={selectionCall} open={panel=>navigate("/apps/real_estate/matching/selection"+(panel?"?panel="+(panel===true?"opportunities":panel):""))}/>
            )}
            {isTodayMode && !teamView && hasPermission("biz_real_estate:query") && hasPermission("biz_real_estate:create") && (
              <DesktopStudio canAi={hasPermission("biz_real_estate:ai")} canPublish={hasPermission("biz_real_estate:share") || hasPermission("biz_real_estate:trade")}
                canClaim={hasPermission("biz_real_estate:followup")} openCustomer={handleOpenCustomer} />
            )}

            {isTodayMode && hasPermission("biz_real_estate:query") && (!teamView || canReadTeamDetails) && (
              <ReAdvisorAiWorkbenchCard personal={workspaceKind === "PERSONAL"} key={teamView ? "team" : "mine"} team={teamView}
                refreshKey={actionCenter} onOpenCustomer={handleOpenCustomer}
                onVisit={hasPermission("biz_real_estate:visit") ? openVisitModal : undefined}
                onFollow={hasPermission("biz_real_estate:followup") ? openFollowUpModal : undefined}
                onMatch={hasPermission("biz_real_estate:ai") ? onGoMatch : undefined} />
            )}

            {/* 2. 待接收派单客户提示 */}
            {isTodayMode && canReceiveAssignments && (displayedAssignments.length > 0 || requestedAssignment) && (
              <InlineAlert
                tone="info"
                title={
                  requestedAssignment
                    ? `派单交接 #${requestedAssignment}`
                    : `待接收客户（${displayedAssignments.length}）`
                }
              >
                {requestedAssignment && !loading && displayedAssignments.length === 0 && (
                  <p className="mt-1">此单已不在你的待接收列表。</p>
                )}
                {displayedAssignments.map((a) => (
                  <div key={a.id} className="mt-1.5 flex items-center justify-between gap-2 flex-wrap">
                    <span>
                      机会 #{a.opportunityId} · 原因：{a.reason || "团队派单"}
                    </span>
                    <div className="re-wb-toolbar">
                      <Button size="xs" variant="primary" onClick={() => void handleAssignment(a.id, true)}>
                        接收跟进
                      </Button>
                      <Button size="xs" variant="outline" onClick={() => void handleAssignment(a.id, false)}>
                        退回
                      </Button>
                    </div>
                  </div>
                ))}
              </InlineAlert>
            )}

            {/* 3. 今日 / 本周日程安排 */}
            <SurfaceCard>
              <div className="mb-3 flex items-center justify-between gap-2 border-b border-line-subtle pb-2.5">
                <div className="flex items-center gap-2">
                  <strong className="text-sm text-fg">
                    {workbenchFilter.calendarMode === "WEEK"
                      ? `${rangeWindow.start} 至 ${rangeWindow.end} 周排班`
                      : `${workbenchFilter.activeDate} 日程安排`}
                  </strong>
                  <span className="rounded-full bg-surface-subtle px-2 py-0.5 text-xs font-medium text-fg-muted re-tabular">
                    {unifiedAgenda.length} 项
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {workbenchFilter.calendarMode === "DAY" && (
                    <Button
                      size="xs"
                      variant="ghost"
                      onClick={() => setWorkbenchFilter({ calendarMode: "WEEK" })}
                    >
                      看本周
                    </Button>
                  )}
                  <Button size="xs" variant="outline" loading={loading} onClick={() => void loadAgenda()}>
                    <RefreshCw className="h-3 w-3" />
                    刷新
                  </Button>
                </div>
              </div>

              {scheduleError && (
                <InlineAlert tone="danger" title={scheduleError} className="mb-3">
                  <Button variant="link" size="xs" onClick={() => void loadAgenda()}>
                    重新加载
                  </Button>
                </InlineAlert>
              )}

              {!loading && !scheduleError && unifiedAgenda.length === 0 ? (
                <div className="re-wb-empty-strip">
                  <div className="text-xs text-fg-muted">
                    {workbenchFilter.calendarMode === "WEEK"
                      ? "这一周暂无带看或待办计划"
                      : workbenchFilter.activeDate === todayStr
                        ? "今日暂无排期，可快捷安排带看或待办计划"
                        : workbenchFilter.activeDate === tomorrowStr
                          ? "明日暂无排期"
                          : "当天暂无排期"}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {canSchedule && page !== "tasks" && (
                      <Button size="xs" variant="soft" onClick={() => openVisitModal()}>
                        <Plus className="h-3 w-3" />
                        约带看
                      </Button>
                    )}
                    {canFollowUp && page !== "schedule" && (
                      <Button size="xs" variant="outline" onClick={openPlanModal}>
                        <Plus className="h-3 w-3" />
                        加计划
                      </Button>
                    )}
                  </div>
                </div>
              ) : (
              <div className="re-wb-agenda-list">
                {unifiedAgenda.map((item) => (
                  <div key={item.sortKey} className="re-wb-agenda-row">
                    {item.kind === "VISIT" ? (
                      <>
                        <div className="re-wb-agenda-main">
                          {workbenchFilter.calendarMode === "WEEK" && (
                            <span className="re-wb-date-chip re-tabular">{item.dateKey}</span>
                          )}
                          <span className="re-wb-agenda-time re-tabular">{item.timeLabel}</span>
                          <Button
                            variant="link"
                            size="xs"
                            className="p-0 text-sm font-semibold"
                            onClick={() => handleOpenCustomer(item.visit.opportunityId)}
                          >
                            {item.visit.opportunityTitle}
                          </Button>
                          <StatusBadge tone="neutral">
                            {resolveProjectLabel(
                              item.visit.projectCode,
                              (item.visit as ReVisitRow & { projectName?: string }).projectName
                            )}
                          </StatusBadge>
                          <StatusBadge tone={visitStatusTone(item.visit.status)}>
                            {visitStatusLabel(item.visit.status)}
                          </StatusBadge>
                          {workbenchFilter.viewScope === "TEAM" && (
                            <span className="text-xs text-fg-muted">顾问：{item.visit.ownerUserName}</span>
                          )}
                        </div>
                        <div className="re-wb-agenda-actions">
                          {item.visit.status === "SCHEDULED" && (
                            <>
                              {item.visit.delegateUserId &&
                                item.visit.delegateUserId === currentUser?.userId &&
                                hasPermission("biz_real_estate:phone") && (
                                  <Button
                                    size="xs"
                                    variant="outline"
                                    onClick={() => void showDelegateContact(item.visit.id)}
                                  >
                                    查看本场联系电话
                                  </Button>
                                )}
                              <Button
                                size="xs"
                                variant="outline"
                                onClick={() => openRescheduleModal(item.visit)}
                              >
                                改时间
                              </Button>
                              <Button
                                size="xs"
                                variant="primary"
                                onClick={() => openCompleteVisitModal(item.visit)}
                              >
                                登记带看结果
                              </Button>
                            </>
                          )}
                          {["NO_SHOW", "CANCELLED", "CLIENT_CANCELLED"].includes(item.visit.status) && (
                            <Button
                              size="xs"
                              variant="soft"
                              onClick={() =>
                                openVisitModal(item.visit.opportunityId, item.visit.projectCode)
                              }
                            >
                              再约一次
                            </Button>
                          )}
                          <Button
                            size="xs"
                            variant="link"
                            onClick={() => openFollowUpModal(item.visit.opportunityId)}
                          >
                            记跟进
                          </Button>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="re-wb-agenda-main">
                          {workbenchFilter.calendarMode === "WEEK" && (
                            <span className="re-wb-date-chip re-tabular">{item.dateKey}</span>
                          )}
                          <span className="re-wb-agenda-time re-tabular">{item.timeLabel}</span>
                          <strong className="text-[13.5px] text-fg">
                            {workPlanTitle(
                              item.plan,
                              item.plan.opportunityId
                                ? agendaCustomers.get(item.plan.opportunityId)
                                : undefined
                            )}
                          </strong>
                          <StatusBadge tone={item.plan.status === "DONE" ? "success" : "neutral"}>
                            {item.plan.status === "DONE" ? "已完成" : "待办"}
                          </StatusBadge>
                        </div>
                        <div className="re-wb-agenda-actions">
                          {item.plan.taskType?.startsWith("PROMISE_") && item.plan.opportunityId && (
                            <Button size="xs" variant="soft" onClick={() => handleOpenCustomer(item.plan.opportunityId!)}>查看承诺</Button>
                          )}
                          {item.plan.taskType === "TEAM_REPORT" && canReport && item.plan.opportunityId &&
                            (item.plan.status === "TODO" || item.plan.status === "IN_PROGRESS") && (
                              <Button size="xs" variant="primary" onClick={() => openTeamReport(item.plan.opportunityId!)}>回报进展</Button>
                            )}
                          {item.plan.taskType === "PRIVATE_REVIEW" && canReport && item.plan.status === "TODO" && (
                            <Button size="xs" variant="primary" onClick={() => void handleCompletePlan(item.plan.id)}>已核对安排</Button>
                          )}
                          {item.plan.taskType !== "TEAM_REPORT" && item.plan.taskType !== "PRIVATE_REVIEW" && !item.plan.taskType?.startsWith("PROMISE_") && item.plan.status === "TODO" && (
                            <>
                              <Button
                                size="xs"
                                variant="primary"
                                onClick={() => void handleCompletePlan(item.plan.id)}
                              >
                                完成
                              </Button>
                              <Button
                                size="xs"
                                variant="outline"
                                onClick={() => void handleCarryOverToTomorrow(item.plan.id, "顺延至明日办理")}
                              >
                                顺延明天
                              </Button>
                            </>
                          )}
                          {item.plan.status === "DONE" && item.plan.taskType !== "TEAM_REPORT" && !item.plan.taskType?.startsWith("PROMISE_") && !item.plan.relatedAppointmentId && (
                            <Button
                              size="xs"
                              variant="link"
                              onClick={() => void handleReopenPlan(item.plan.id)}
                            >
                              撤销完成
                            </Button>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}
            </SurfaceCard>

          </div>
        )}

        {(showReminders || showLeave) && (
          <div className="re-wb-side-col">
            {showReminders && page !== "notifications" && <ReVisitorRadarCard limit={4} />}

            {showReminders && (
              <ReReminderInbox
                recordId={page === "notifications" ? recordId : undefined}
                revision={reminderRevision}
                compactRail={isTwoColumn}
              />
            )}

            {!handle && notifError && (
              <InlineAlert tone="danger" title={notifError} className="mb-3">
                <Button variant="link" size="xs" onClick={() => void loadRemindersAndConflicts()}>
                  重新读取
                </Button>
              </InlineAlert>
            )}

            {showLeave && (handle || delegations.length > 0) && (
              <SurfaceCard className="mb-3">
                <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-line-subtle pb-2">
                  <strong className="text-sm text-fg">我的请假与临时代班状态</strong>
                  <Button variant="primary" size="xs" onClick={() => void openLeaveModal()}>
                    + 发起请假代班
                  </Button>
                </div>

                {delegations.length === 0 ? (
                  <EmptyState
                    title="当前没有请假代班申请"
                    action={
                      <Button variant="soft" size="xs" onClick={() => void openLeaveModal()}>
                        立即发起请假代班
                      </Button>
                    }
                  />
                ) : (
                  <div>
                    {delegations.map((d) => (
                      <div key={d.id} className="re-wb-notif-item">
                        <div className="min-w-0 flex-1 text-xs">
                          <div className="font-medium text-fg">
                            接手人 #{d.delegateUserId} · 至{" "}
                            {String(d.endAt || "").slice(0, 16).replace("T", " ")}
                          </div>
                          <p className="mt-1 text-fg-muted">{d.reason}</p>
                        </div>
                        <StatusBadge tone={d.status === "APPROVED" ? "success" : d.status === "REJECTED" ? "danger" : "neutral"}>
                          {LEAVE_STATUS_MAP[d.status] || d.status}
                        </StatusBadge>
                        {d.status === "PENDING" &&
                          d.applicantUserId !== currentUser?.userId &&
                          hasPermission("biz_real_estate:team") && (
                            <div className="re-wb-toolbar w-full pt-1">
                              <div style={{ width: 165 }}>
                                <Select
                                  size="sm"
                                  value={approverChoices[d.id] ? String(approverChoices[d.id]) : "__KEEP__"}
                                  onValueChange={(v) =>
                                    setApproverChoices((prev) => ({
                                      ...prev,
                                      [d.id]: v === "__KEEP__" ? undefined : Number(v)
                                    }))
                                  }
                                  options={[
                                    { value: "__KEEP__", label: "可调整代班同事" },
                                    ...teamUsers.map((u) => ({
                                      value: String(u.id),
                                      label: u.nickname || u.username
                                    }))
                                  ]}
                                />
                              </div>
                              <Button size="xs" variant="primary" onClick={() => void reviewLeave(d, true)}>
                                批准并安排
                              </Button>
                              <Button size="xs" variant="outline" onClick={() => void reviewLeave(d, false)}>
                                驳回
                              </Button>
                            </div>
                          )}
                      </div>
                    ))}
                  </div>
                )}
              </SurfaceCard>
            )}

            {!handle && offlineConflicts.length > 0 && (
              <SurfaceCard>
                <strong className="mb-2.5 block text-sm text-fg">离线草稿同步冲突箱</strong>
                {offlineConflicts.map((c) => (
                  <div key={c.id} className="re-wb-conflict-card">
                    <p className="text-xs font-semibold text-fg">
                      {c.draftType} #{c.targetId} · {c.conflictReason}
                    </p>
                    <p className="mt-1 text-xs text-fg-muted break-all">{c.localPayloadJson}</p>
                    <div className="re-wb-toolbar mt-2">
                      <Button size="xs" variant="primary" onClick={() => void handleResolveConflict(c.id, true)}>
                        采纳本地编辑
                      </Button>
                      <Button size="xs" variant="outline" onClick={() => void handleResolveConflict(c.id, false)}>
                        放弃并保留服务端
                      </Button>
                    </div>
                  </div>
                ))}
              </SurfaceCard>
            )}
          </div>
        )}
      </div>

      {/* 代班联系电话展示弹窗 */}
      <ModalDialog
        open={delegateContactModal !== null}
        onOpenChange={(open) => !open && setDelegateContactModal(null)}
        title="本场代班联系电话"
        maxWidth="380px"
        footer={
          <Button variant="primary" onClick={() => setDelegateContactModal(null)}>
            知道了
          </Button>
        }
      >
        <p className="text-base font-semibold text-fg re-tabular">{delegateContactModal}</p>
      </ModalDialog>

      {/* 1. 约带看 */}
      <ModalDialog
        open={visitDialogVisible}
        onOpenChange={setVisitDialogVisible}
        title="约带看"
        maxWidth="560px"
        footer={
          <>
            <Button variant="outline" onClick={() => setVisitDialogVisible(false)}>
              取消
            </Button>
            <Button variant="primary" loading={saving} onClick={() => void submitVisit()}>
              保存带看
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-fg-secondary">客户 *</label>
            <Select
              value={visitForm.opportunityId ? String(visitForm.opportunityId) : undefined}
              onValueChange={(v) => setVisitForm((f) => ({ ...f, opportunityId: Number(v) }))}
              placeholder="选择客户"
              options={opportunities.map((o) => ({
                value: String(o.id),
                label: `${o.opportunityCode} · ${o.title}`
              }))}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-fg-secondary">在售楼盘</label>
            <div className="space-y-1.5">
              <Select
                value={
                  projects.some((p) => p.projectCode === visitForm.projectCode)
                    ? visitForm.projectCode
                    : "__CUSTOM__"
                }
                onValueChange={(v) =>
                  setVisitForm((f) => ({ ...f, projectCode: v === "__CUSTOM__" ? "" : v }))
                }
                placeholder="选择楼盘"
                options={[
                  { value: "__CUSTOM__", label: "手动输入/其他楼盘" },
                  ...projects.map((p) => ({ value: p.projectCode, label: p.projectName }))
                ]}
              />
              {!projects.some((p) => p.projectCode === visitForm.projectCode) && (
                <Input
                  placeholder="输入楼盘编码或名称（选填）"
                  value={visitForm.projectCode}
                  onChange={(e) => setVisitForm((f) => ({ ...f, projectCode: e.target.value }))}
                />
              )}
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-fg-secondary">复看要点</label>
            <Textarea
              rows={2}
              maxLength={256}
              placeholder="选填，记下这次带看要确认的问题"
              value={visitForm.purpose}
              onChange={(e) => setVisitForm((f) => ({ ...f, purpose: e.target.value }))}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-fg-secondary">约看房号</label>
            <Input
              placeholder="选填，如 6#-1-1201"
              value={visitForm.unitLabel}
              onChange={(e) => setVisitForm((f) => ({ ...f, unitLabel: e.target.value }))}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-fg-secondary">日期与时间 *</label>
            <div className="flex flex-wrap gap-2">
              <Input
                type="date"
                className="flex-1 min-w-[140px]"
                value={visitForm.date}
                onChange={(e) => setVisitForm((f) => ({ ...f, date: e.target.value }))}
              />
              <div style={{ width: 112 }}>
                <Select
                  value={visitForm.time}
                  onValueChange={(v) => setVisitForm((f) => ({ ...f, time: v }))}
                  options={TIME_SLOTS.map((t) => ({ value: t, label: t }))}
                />
              </div>
              <Input
                type="number"
                min={30}
                max={180}
                step={30}
                className="w-24"
                value={visitForm.durationMinutes}
                onChange={(e) =>
                  setVisitForm((f) => ({ ...f, durationMinutes: Number(e.target.value) || 60 }))
                }
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-fg-secondary">方式与确认</label>
            <div className="re-wb-toolbar text-xs">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="visitKind"
                  checked={visitForm.visitKind === "ONSITE"}
                  onChange={() => setVisitForm((f) => ({ ...f, visitKind: "ONSITE" }))}
                />
                现场带看
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="visitKind"
                  checked={visitForm.visitKind === "ONLINE_TOUR"}
                  onChange={() => setVisitForm((f) => ({ ...f, visitKind: "ONLINE_TOUR" }))}
                />
                线上看房
              </label>
              <label className="ml-3 inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={visitForm.confirmedByCustomer}
                  onChange={(e) =>
                    setVisitForm((f) => ({ ...f, confirmedByCustomer: e.target.checked }))
                  }
                />
                客户已约好
              </label>
            </div>
          </div>
        </div>
      </ModalDialog>

      {/* 2. 改时间 */}
      <ModalDialog
        open={rescheduleDialogVisible}
        onOpenChange={setRescheduleDialogVisible}
        title="修改带看时间"
        maxWidth="520px"
        footer={
          <>
            <Button variant="outline" onClick={() => setRescheduleDialogVisible(false)}>
              取消
            </Button>
            <Button variant="primary" loading={saving} onClick={() => void submitReschedule()}>
              确认改期
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <div>
            <span className="text-fg-muted">客户 / 楼盘：</span>
            <strong className="text-fg">
              {rescheduleForm.opportunityTitle} ·{" "}
              {resolveProjectLabel(rescheduleForm.projectCode, undefined, "-")}
            </strong>
          </div>
          <div>
            <span className="text-fg-muted">原定时间：</span>
            <span className="text-fg">{rescheduleForm.originalTime}</span>
          </div>
          <div>
            <label className="mb-1 block font-medium text-fg-secondary">改后时间 *</label>
            <div className="flex gap-2">
              <Input
                type="date"
                className="flex-1"
                value={rescheduleForm.newDate}
                onChange={(e) => setRescheduleForm((f) => ({ ...f, newDate: e.target.value }))}
              />
              <div style={{ width: 120 }}>
                <Select
                  value={rescheduleForm.newTime}
                  onValueChange={(v) => setRescheduleForm((f) => ({ ...f, newTime: v }))}
                  options={TIME_SLOTS.map((t) => ({ value: t, label: t }))}
                />
              </div>
            </div>
          </div>
          <div>
            <label className="mb-1 block font-medium text-fg-secondary">改期原因 *</label>
            <Input
              placeholder="填写新时间原因"
              value={rescheduleForm.reason}
              onChange={(e) => setRescheduleForm((f) => ({ ...f, reason: e.target.value }))}
            />
          </div>
          {rescheduleForm.conflictHint && (
            <InlineAlert tone="danger" title={rescheduleForm.conflictHint} />
          )}
        </div>
      </ModalDialog>

      {/* 3. 登记带看结果 */}
      <ModalDialog
        open={completeVisitDialogVisible}
        onOpenChange={setCompleteVisitDialogVisible}
        title="登记带看结果"
        maxWidth="540px"
        footer={
          <>
            <Button variant="outline" onClick={() => setCompleteVisitDialogVisible(false)}>
              取消
            </Button>
            <Button variant="primary" loading={saving} onClick={() => void submitCompleteVisit()}>
              保存结果
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="text-xs">
            <span className="text-fg-muted">本次带看：</span>
            <strong className="text-fg">{completeVisitForm.opportunityTitle}</strong>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-fg-secondary">到场情况</label>
            <div className="flex flex-wrap gap-3 text-xs">
              {(
                [
                  ["COMPLETED", "实际到场"],
                  ["NO_SHOW", "客户未到"],
                  ["CANCELLED", "双方同意取消"],
                  ["CLIENT_CANCELLED", "客户单方取消"]
                ] as const
              ).map(([val, lbl]) => (
                <label key={val} className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="visitOutcome"
                    checked={completeVisitForm.outcome === val}
                    onChange={() => setCompleteVisitForm((f) => ({ ...f, outcome: val }))}
                  />
                  {lbl}
                </label>
              ))}
            </div>
          </div>

          {completeVisitForm.outcome === "COMPLETED" ? (
            <>
              <label className="flex items-center gap-2 text-xs text-fg-secondary">实际到场人数
                <Input type="number" min={1} className="h-8 w-20" value={completeVisitForm.actualAttendeeCount || ""}
                  onChange={e => setCompleteVisitForm(f => ({ ...f, actualAttendeeCount: Number(e.target.value) }))} />
              </label>
              <VisitRecapFields value={recap} onChange={setRecap} canPlan={completeVisitForm.canPlan} />
            </>
          ) : (
            <label className="block text-xs text-fg-secondary">原因说明
              <Input placeholder="说明原因，后续可重新约看" value={completeVisitForm.cancelOrNoShowReason}
                onChange={e => setCompleteVisitForm(f => ({ ...f, cancelOrNoShowReason: e.target.value }))} />
            </label>
          )}
        </div>
      </ModalDialog>

      {canUseMemo && <ModalDialog open={memoOpen} onOpenChange={setMemoOpen} title="带看后复盘" maxWidth="600px">
        <div className="space-y-3">
          <Select
            value={memoCustomer ? String(memoCustomer) : undefined}
            onValueChange={(v) => setMemoCustomer(Number(v))}
            placeholder="选择本人负责的客户"
            options={memoOptions.map((o) => ({ value: String(o.id), label: o.opportunityCode + " · " + o.title }))}
          />
          {memoOpen && memoCustomer && memoOptions.some((o) => o.id === memoCustomer) ? (
            <AdvisorMemoPanel
              key={[currentUser?.tenantId, currentUser?.userId, memoCustomer].join("-")}
              opportunity={memoCustomer}
              call={advisorMemoApi}
              onSaved={() => {
                void ensureOpportunities(true).catch(() => undefined);
                void loadAgenda();
              }}
            />
          ) : (
            <p className="text-xs text-fg-secondary">
              {memoOptions.length ? "选择客户后，查看复盘草稿或添加跟进。" : "暂无本人负责的客户，请先录客或认领客户。"}
            </p>
          )}
        </div>
      </ModalDialog>}

      {/* 4. 记跟进 */}
      <ModalDialog
        open={followUpDialogVisible}
        onOpenChange={setFollowUpDialogVisible}
        title="记跟进"
        maxWidth="560px"
        footer={
          <>
            <Button variant="outline" onClick={() => setFollowUpDialogVisible(false)}>
              取消
            </Button>
            <Button variant="primary" loading={saving} onClick={() => void submitFollowUp()}>
              保存跟进
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-fg-secondary">客户 *</label>
            <Select
              value={followUpForm.opportunityId ? String(followUpForm.opportunityId) : undefined}
              onValueChange={(v) => setFollowUpForm((f) => ({ ...f, opportunityId: Number(v) }))}
              placeholder="选择客户"
              options={opportunities.map((o) => ({
                value: String(o.id),
                label: `${o.opportunityCode} · ${o.title}`
              }))}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-fg-secondary">联系方法</label>
            <div className="flex gap-4 text-xs">
              {(
                [
                  ["PHONE", "电话"],
                  ["WECHAT", "微信"],
                  ["ONSITE", "当面沟通"]
                ] as const
              ).map(([val, lbl]) => (
                <label key={val} className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="followUpChannel"
                    checked={followUpForm.channel === val}
                    onChange={() => setFollowUpForm((f) => ({ ...f, channel: val }))}
                  />
                  {lbl}
                </label>
              ))}
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-fg-secondary">沟通结果 *</label>
            <Textarea
              rows={3}
              placeholder="记录实际沟通结果"
              value={followUpForm.quoteOrSummary}
              onChange={(e) => setFollowUpForm((f) => ({ ...f, quoteOrSummary: e.target.value }))}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-fg-secondary">下次联系</label>
            <div className="flex gap-2">
              <Input
                className="flex-1"
                placeholder="待办事项（选填）"
                value={followUpForm.nextAction}
                onChange={(e) => setFollowUpForm((f) => ({ ...f, nextAction: e.target.value }))}
              />
              <Input
                type="datetime-local"
                aria-label="下次联系日期和时间"
                className="w-52"
                value={followUpForm.nextDueDate}
                onChange={(e) => setFollowUpForm((f) => ({ ...f, nextDueDate: e.target.value }))}
              />
            </div>
          </div>

          <Button
            variant="link"
            size="xs"
            onClick={() => setFollowUpForm((f) => ({ ...f, showMore: !f.showMore }))}
          >
            {followUpForm.showMore ? "收起更多选项" : "展开阶段 / 暂缓说明"}
          </Button>

          {followUpForm.showMore && (
            <div className="space-y-3 rounded-lg border border-line-subtle bg-surface-subtle p-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-fg-secondary">推进阶段</label>
                <Select
                  value={followUpForm.stageAfter || "__KEEP__"}
                  onValueChange={(v) =>
                    setFollowUpForm((f) => ({ ...f, stageAfter: v === "__KEEP__" ? "" : v }))
                  }
                  options={[
                    { value: "__KEEP__", label: "保持原阶段" },
                    { value: "CONTACTED", label: "已联系" },
                    { value: "VISITING", label: "带看中" },
                    { value: "NEGOTIATING", label: "洽谈中" }
                  ]}
                />
              </div>
              <div className="flex items-center gap-2">
                <Switch
                  checked={followUpForm.deferred}
                  onCheckedChange={(v) => setFollowUpForm((f) => ({ ...f, deferred: v }))}
                  label="暂缓跟进"
                />
                {followUpForm.deferred && (
                  <Input
                    className="flex-1"
                    placeholder="注明暂缓原因"
                    value={followUpForm.deferReason}
                    onChange={(e) => setFollowUpForm((f) => ({ ...f, deferReason: e.target.value }))}
                  />
                )}
              </div>
            </div>
          )}
        </div>
      </ModalDialog>

      {/* 5. 加个人计划 */}
      <ModalDialog
        open={planDialogVisible}
        onOpenChange={setPlanDialogVisible}
        title="加个人计划"
        maxWidth="480px"
        footer={
          <>
            <Button variant="outline" onClick={() => setPlanDialogVisible(false)}>
              取消
            </Button>
            <Button variant="primary" loading={saving} onClick={() => void submitPlan()}>
              添加计划
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-fg-secondary">事项内容 *</label>
            <Input
              placeholder="输入计划或回电事项"
              value={planForm.title}
              onChange={(e) => setPlanForm((f) => ({ ...f, title: e.target.value }))}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-fg-secondary">计划日期</label>
            <Input
              type="date"
              value={planForm.planDate}
              onChange={(e) => setPlanForm((f) => ({ ...f, planDate: e.target.value }))}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-fg-secondary">计划时间</label>
            <div className="flex gap-4 text-xs" role="radiogroup" aria-label="计划时间">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="personal-time"
                  checked={!planForm.timed}
                  onChange={() => {
                    setPlanTimingIssue("");
                    setPlanForm((f) => ({ ...f, timed: false }));
                  }}
                />
                不指定时间
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="personal-time"
                  checked={planForm.timed}
                  onChange={() => {
                    setPlanTimingIssue("");
                    setPlanForm((f) => ({ ...f, timed: true }));
                  }}
                />
                指定时间
              </label>
            </div>
          </div>

          {planForm.timed && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="personal-plan-start" className="mb-1 block text-xs font-medium text-fg-secondary">
                  开始时间 *
                </label>
                <input
                  id="personal-plan-start"
                  type="time"
                  aria-label="开始时间"
                  aria-required="true"
                  className="re-wb-plan-clock w-full"
                  value={planForm.startTime}
                  onChange={(e) => {
                    setPlanTimingIssue("");
                    setPlanForm((f) => ({ ...f, startTime: e.target.value }));
                  }}
                />
              </div>
              <div>
                <label htmlFor="personal-plan-end" className="mb-1 block text-xs font-medium text-fg-secondary">
                  结束时间（选填）
                </label>
                <input
                  id="personal-plan-end"
                  type="time"
                  aria-label="结束时间（选填）"
                  className="re-wb-plan-clock w-full"
                  value={planForm.endTime}
                  onChange={(e) => {
                    setPlanTimingIssue("");
                    setPlanForm((f) => ({ ...f, endTime: e.target.value }));
                  }}
                />
              </div>
            </div>
          )}

          {planTimingIssue && <InlineAlert tone="danger" title={planTimingIssue} />}

          <div>
            <label className="mb-1 block text-xs font-medium text-fg-secondary">关联客户</label>
            <Select
              value={planForm.opportunityId ? String(planForm.opportunityId) : "__NONE__"}
              onValueChange={(v) =>
                setPlanForm((f) => ({
                  ...f,
                  opportunityId: v === "__NONE__" ? undefined : Number(v)
                }))
              }
              options={[
                { value: "__NONE__", label: "不关联（可选）" },
                ...opportunities.map((o) => ({
                  value: String(o.id),
                  label: `${o.opportunityCode} · ${o.title}`
                }))
              ]}
            />
          </div>
        </div>
      </ModalDialog>

      {/* 6. 请假代班 */}
      <ModalDialog
        open={leaveDialogVisible}
        onOpenChange={setLeaveDialogVisible}
        title="请假与临时带看代班"
        maxWidth="540px"
        footer={
          <>
            <Button variant="outline" onClick={() => setLeaveDialogVisible(false)}>
              取消
            </Button>
            <Button variant="primary" loading={saving} onClick={() => void submitLeave()}>
              确认安排代班
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-fg-secondary">接手代班同事 *</label>
            {teamUsers.length > 0 ? (
              <Select
                value={leaveForm.delegateUserId ? String(leaveForm.delegateUserId) : undefined}
                onValueChange={(v) => setLeaveForm((f) => ({ ...f, delegateUserId: Number(v) }))}
                placeholder="选择同事姓名"
                options={teamUsers.map((u) => ({
                  value: String(u.id),
                  label: u.nickname || u.username
                }))}
              />
            ) : (
              <Input
                type="number"
                min={1}
                placeholder="请输入代班同事用户ID"
                value={leaveForm.delegateUserId ?? ""}
                onChange={(e) =>
                  setLeaveForm((f) => ({
                    ...f,
                    delegateUserId: e.target.value ? Number(e.target.value) : undefined
                  }))
                }
              />
            )}
          </div>
          <div className="text-xs text-fg-secondary">
            结束时间：{leaveForm.endAt.replace("T", " ")}（到期后自动收回代班权限）
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-fg-secondary">请假原因 *</label>
            <Input
              placeholder="填写交接说明"
              value={leaveForm.reason}
              onChange={(e) => setLeaveForm((f) => ({ ...f, reason: e.target.value }))}
            />
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}

export default WorkbenchSection;
