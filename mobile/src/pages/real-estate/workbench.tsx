import ReMobileAdvisorMemo from "@/components/real-estate/ReMobileAdvisorMemo";
import { request as selectionRequest } from "@/services/request";
import MobileVisitRecapFields from "@/components/real-estate/MobileVisitRecapFields";
import { emptyRecap, recapPayload } from "../../../../shared/real-estate/visit-recap";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Taro, { useDidShow, useLoad } from "@tarojs/taro";
import {
  Button,
  Checkbox,
  CheckboxGroup,
  Input,
  Label,
  Picker,
  Text,
  Textarea,
  View
} from "@tarojs/components";
import { AppIcon } from "@/components/AppIcon";
import { MobileActionSheet, type MobileActionSheetItem } from "@/components/ui/MobileActionSheet";
import ReAccessNotice from "@/components/real-estate/ReAccessNotice";
import ReBuyerDocuments from "@/components/real-estate/ReBuyerDocuments";
import ReMobileStudio from "@/components/real-estate/ReMobileStudio";
import ReMobileDailyActionsCard from "@/components/real-estate/ReMobileDailyActionsCard";
import ReMobileInbox from "@/components/real-estate/ReMobileInbox";
import ReMobileNav from "@/components/real-estate/ReMobileNav";
import ReMobileVisitorRadar from "@/components/real-estate/ReMobileVisitorRadar";
import ReVisitRecording, { type ReVisitRecordingHandle } from "@/components/real-estate/ReVisitRecording";
import {
  apiAcceptReAssignment,
  apiClaimRePoolOpportunity,
  apiCompleteReWorkPlan,
  apiConfirmReAiDraft,
  apiCreateReWorkPlan,
  apiDecideReLeave,
  apiGenerateReAiDraft,
  apiGetRePurchaseSituation,
  apiListMyReVisits,
  apiListRealEstateOpportunities,
  apiListReAlerts,
  apiListReDailyVisits,
  apiListReLeave,
  apiListReOfflineConflicts,
  apiListRePendingAssignments,
  apiListRePoolOpportunities,
  apiListReProjects,
  apiListReTeamUsers,
  apiListReWorkPlans,
  apiRejectReAssignment,
  apiReopenReWorkPlan,
  apiRescheduleReVisit,
  apiResolveReOfflineConflict,
  apiRevealReDelegateContact,
  apiScheduleReVisit,
  apiSubmitReLeave
} from "@/services/real-estate";
import { estateAccessDenied, hasReAction, mobileWorkUrl } from "@/utils/re-navigation";
import {
  isOfflineNetworkError,
  loadReOfflineSnapshot,
  hasOfflineGrant,
  resolveActiveReUserIdentity,
  saveEditingDraft,
  saveReOfflineSnapshot,
  wipeReOfflineSnapshotsOnRevoke,
  type EditingDraft,
  type FieldDraft
} from "@/utils/re-offline-cache";
import { currentMobileWorkspace, hasWorkspaceMembership, personalWorkspace } from "@/services/workspaces";
import { useAuthStore } from "@/stores/auth";
import { submitReDraft, syncReDrafts } from "@/utils/re-offline-sync";
import { useEstatePageAccess } from "@/utils/re-page-access";
import { useEstateReadState } from "@/utils/re-read-state";
import {
  localWorkDate,
  personalPlanTiming,
  workPlanSlot,
  workPlanTitle
} from "../../../../shared/real-estate/calendar";
import { opportunityStageLabel } from "../../../../shared/real-estate/follow-up-history";
import { readRecapFields } from "../../../../shared/real-estate/recap";
import "./workbench.scss";

type WbTab = "today" | "pool" | "ai" | "leave";
type SheetKind = "" | "visit" | "reschedule" | "complete" | "followup" | "plan";

const VISIT_STATUS_MAP: Record<string, string> = {
  SCHEDULED: "已约好",
  COMPLETED: "已完成",
  RESCHEDULED: "已改时间",
  NO_SHOW: "未到",
  CANCELLED: "双方取消",
  CLIENT_CANCELLED: "客户单方取消"
};

const LEAVE_STATUS_MAP: Record<string, string> = {
  PENDING: "待审批",
  APPROVED: "已批准",
  EXPIRED: "已结束",
  REJECTED: "已驳回"
};

function visitStatusLabel(status?: string) {
  return (status && VISIT_STATUS_MAP[status]) || status || "已安排";
}

function formatOpportunityLabel(o?: any): string {
  if (!o) return "";
  const rawTitle = String(o.title || "")
    .replace(/^REOPP-[A-Z0-9-]+\s*[·\-]\s*/i, "")
    .trim();
  const customer = String(o.primaryCustomerName || "").trim();
  if (customer && rawTitle && !rawTitle.includes(customer)) {
    return `${customer} · ${rawTitle}`;
  }
  return rawTitle || customer || String(o.opportunityCode || "");
}

function draftSummary(value?: string) {
  if (!value) return "请由当前经办人核对";
  try {
    const row = JSON.parse(value);
    const fields = [row.title, row.opportunityTitle, row.status && (VISIT_STATUS_MAP[row.status] || row.status),
      row.stage && (opportunityStageLabel(row.stage) || row.stage), row.scheduledStartAt, row.nextActionDueAt,
      row.updatedAt && "更新于 " + row.updatedAt, row.outcome, row.quoteOrSummary,
      row.unitFeedbacks, row.pendingQuestions, row.cancelOrNoShowReason, row.nextAction, row.nextPromise, row.followUpAt];
    return fields.filter(Boolean).join(" · ") || "请核对原记录";
  } catch { return "请核对原记录"; }
}

function readInitialParams(): Record<string, string | undefined> {
  try {
    return (Taro.getCurrentInstance()?.router?.params || {}) as Record<string, string | undefined>;
  } catch {
    return {};
  }
}

function SelectionToday() {
  const [count,setCount]=useState<number>();
  const [revision,refreshCount]=useState(0);
  useEffect(()=>{
    if(process.env.TARO_ENV !== "h5")return;
    const changed=()=>refreshCount(n=>n+1);
    window.addEventListener("real-estate:selection-plan-changed",changed);
    return ()=>window.removeEventListener("real-estate:selection-plan-changed",changed);
  },[]);
  useEffect(()=>{
    let live=true;
    (async()=>{
      let cursor=0,total=0;
      do {
        const page:{rows:{planned:boolean}[];after:number}=await selectionRequest({url:"/api/real-estate/selection/opportunities?after="+cursor,method:"GET",silent:true});
        if(!live)return;
        total+=page.rows.filter(x=>!x.planned).length;
        if(page.after<=cursor)break;
        cursor=page.after;
      }while(live);
      setCount(total);
    })().catch(()=>{});
    return ()=>{live=false};
  },[revision]);
  return <>
  {["practice","demand"].map((panel,i)=><Button key={panel} className="re-btn" style={{margin:0,flex:"none"}} onClick={()=>void Taro.navigateTo({url:mobileWorkUrl("matching","selection")+"&panel="+panel})}>{i?"需求拓盘":"经营复盘"}</Button>)}
  <Button className="re-btn re-btn-primary" style={{margin:0,flex:"none"}} onClick={()=>void Taro.navigateTo({url:mobileWorkUrl("matching","selection")+"&panel=opportunities"})}>
    今日机会{count==null?"":" ("+count+")"}</Button></>;
}
export default function RealEstateWorkbenchPage() {
  const todayStr = useMemo(() => localWorkDate(), []);
  const tomorrowStr = useMemo(() => localWorkDate(1), []);
  const initP = useMemo(() => readInitialParams(), []);

  const [activeDate, setActiveDate] = useState(todayStr);
  const [agendaFilter, setAgendaFilter] = useState<"" | "visits" | "plans">(
    initP?.agenda === "visits" || initP?.agenda === "plans" ? initP.agenda : ""
  );
  const [requestedAssignment, setRequestedAssignment] = useState<number | undefined>(
    Number(initP?.assignmentId) > 0 ? Number(initP?.assignmentId) : undefined
  );
  const [tab, setTab] = useState<WbTab>(
    ["today", "pool", "ai", "leave"].includes(String(initP?.tab || ""))
      ? (String(initP?.tab) as WbTab)
      : "today"
  );
  const [activeSheet, setActiveSheet] = useState<SheetKind>("");

  const [plans, setPlans] = useState<any[]>([]);
  const [visits, setVisits] = useState<any[]>([]);
  const [poolCards, setPoolCards] = useState<any[]>([]);
  const [alerts, setAlerts] = useState<any[]>([]);
  const [inboxRevision, setInboxRevision] = useState(0);
  const [opportunities, setOpportunities] = useState<any[]>([]);
  const [projects, setProjects] = useState<any[]>([]);
  const [teamUsers, setTeamUsers] = useState<any[]>([]);
  const [leaveRequests, setLeaveRequests] = useState<any[]>([]);
  const [leaveRange, setLeaveRange] = useState({
    from: todayStr,
    to: todayStr,
    start: "09:00",
    end: "18:00"
  });
  const [assignmentsReady, setAssignmentsReady] = useState(false);
  const [pendingAssignments, setPendingAssignments] = useState<any[]>([]);
  const [offlineConflicts, setOfflineConflicts] = useState<any[]>([]);

  const [offlineNotice, setOfflineNotice] = useState("");
  const [storageIssue, setStorageIssue] = useState("");
  const [draftStatus, setDraftStatus] = useState("");
  const restored = useRef(false);
  const savingDraft = useRef(false);
  const editVersion = useRef<number>();
  const [resolving, setResolving] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [agendaBusy, setAgendaBusy] = useState(true);

  const [recordingVisitId, setRecordingVisitId] = useState<number | undefined>(
    Number(initP?.visitId) > 0 ? Number(initP?.visitId) : undefined
  );
  const [selectedOppId, setSelectedOppId] = useState<number | undefined>(
    Number(initP?.opportunityId) > 0 ? Number(initP?.opportunityId) : undefined
  );
  const [selectedProjectCode, setSelectedProjectCode] = useState("");
  const [aiTranscript, setAiTranscript] = useState("");
  const [editedSummary, setEditedSummary] = useState("");
  const [draft, setDraft] = useState<any>(null);
  const [reviewedNeeds, setReviewedNeeds] = useState<string[]>([]);
  const [recapNextAction, setRecapNextAction] = useState("");
  const [recapDay, setRecapDay] = useState("");
  const [recapTime, setRecapTime] = useState("");
  const [situation, setSituation] = useState<any>(null);

  const [delegateUserId, setDelegateUserId] = useState<number | undefined>(undefined);
  const [leaveReason, setLeaveReason] = useState("");

  const [selectionRoom, setSelectionRoom] = useState<{opp:number; code:string; label:string}>();
  const [visitForm, setVisitForm] = useState({ date: todayStr, time: "10:00", projectCode: "" });
  const [rescheduleForm, setRescheduleForm] = useState({
    visitId: 0,
    opportunityTitle: "",
    originalTime: "",
    newDate: todayStr,
    newTime: "14:00",
    reason: ""
  });
  const [recap, setRecap] = useState(() => emptyRecap([]));
  const [savingRecap, setSavingRecap] = useState(false);
  const [completeForm, setCompleteForm] = useState<{
    visitId: number;
    opportunityTitle: string;
    outcome: "COMPLETED" | "NO_SHOW" | "CANCELLED" | "CLIENT_CANCELLED";
    feedbackText: string;
    attendees: string;
    canPlan: boolean;
  }>({
    visitId: 0,
    opportunityTitle: "",
    outcome: "COMPLETED",
    feedbackText: "",
    attendees: "1",
    canPlan: false
  });
  const [followUpForm, setFollowUpForm] = useState({ quoteOrSummary: "", nextAction: "" });
  const [planForm, setPlanForm] = useState({
    title: "",
    planDate: todayStr,
    timed: false,
    startTime: "",
    endTime: ""
  });
  const [planSaving, setPlanSaving] = useState(false);
  const [planTimingIssue, setPlanTimingIssue] = useState("");

  const agendaState = useEstateReadState();
  const recordingPanelRef = useRef<ReVisitRecordingHandle | null>(null);
  const agendaRequestRef = useRef(0);
  const activeDateRef = useRef(activeDate);
  const agendaFilterRef = useRef(agendaFilter);
  const requestedAssignmentRef = useRef(requestedAssignment);
  const completeVisitIdRef = useRef<number | undefined>(
    Number(initP?.completeVisit) > 0 ? Number(initP?.completeVisit) : undefined
  );
  const selectedOppIdRef = useRef(selectedOppId);
  const estateAccessRef = useRef<string>("checking");

  activeDateRef.current = activeDate;
  agendaFilterRef.current = agendaFilter;
  requestedAssignmentRef.current = requestedAssignment;
  selectedOppIdRef.current = selectedOppId;

  const agendaTitle = agendaFilter === "visits" ? "我的带看" : agendaFilter === "plans" ? "我的计划" : "我的工作";
  const agendaCustomers = useMemo(() => new Map(opportunities.map((o) => [o.id, o])), [opportunities]);
  const displayedAssignments = useMemo(
    () => (requestedAssignment ? pendingAssignments.filter((a) => a.id === requestedAssignment) : pendingAssignments),
    [pendingAssignments, requestedAssignment]
  );
  const recapFields = useMemo(() => readRecapFields(draft?.extractedJson), [draft]);
  const opportunityLabels = useMemo(
    () => opportunities.map((o) => formatOpportunityLabel(o)),
    [opportunities]
  );
  const projectLabels = useMemo(() => projects.map((p) => p.projectName), [projects]);
  const teamUserLabels = useMemo(() => teamUsers.map((u) => u.nickname || u.username), [teamUsers]);
  const selectedOpportunityLabel = useMemo(() => {
    const o = opportunities.find((x) => x.id === selectedOppId);
    return formatOpportunityLabel(o);
  }, [opportunities, selectedOppId]);
  const selectedProjectLabel = useMemo(() => {
    const p = projects.find((x) => x.projectCode === selectedProjectCode);
    return p ? p.projectName : selectedProjectCode;
  }, [projects, selectedProjectCode]);
  const selectedDelegateLabel = useMemo(() => {
    const u = teamUsers.find((x) => x.id === delegateUserId);
    return u ? u.nickname || u.username : "";
  }, [teamUsers, delegateUserId]);

  const agendaItems = useMemo(() => {
    const items: Array<{
      key: string;
      kind: "VISIT" | "PLAN";
      sortKey: string;
      timeLabel: string;
      visit?: any;
      plan?: any;
    }> = [];
    for (const v of agendaFilter === "plans" ? [] : visits) {
      const t = String(v.scheduledStartAt || "").slice(11, 16) || "00:00";
      items.push({
        key: `V-${v.id}`,
        kind: "VISIT",
        sortKey: `${v.scheduledStartAt || ""}-V-${v.id}`,
        timeLabel: t,
        visit: v
      });
    }
    for (const p of agendaFilter === "visits" ? [] : plans) {
      const slot = workPlanSlot(p, p.planDate || activeDate);
      items.push({
        key: `P-${p.id}`,
        kind: "PLAN",
        sortKey: `${slot.sortAt}-P-${p.id}`,
        timeLabel: slot.label,
        plan: p
      });
    }
    return items.sort((a, b) => a.sortKey.localeCompare(b.sortKey));
  }, [activeDate, agendaFilter, plans, visits]);

  const openCompleteVisit = useCallback((v: any) => {
    editVersion.current = v.version;
    setRecap(emptyRecap(v.unitLabels || []));
    setCompleteForm({
      visitId: v.id,
      opportunityTitle: v.opportunityTitle,
      outcome: "COMPLETED",
      feedbackText: "",
      attendees: "1",
      canPlan: !!v.ownerUserId && v.ownerUserId === resolveActiveReUserIdentity()?.userId && hasReAction("followup")
    });
    setActiveSheet("complete");
  }, []);

  const restoreForm = useCallback((saved: EditingDraft | undefined, customers: any[], appointments: any[]) => {
    if (restored.current || !saved || !hasReAction("followup")) return;
    const row = (saved.type === "FOLLOW_UP" ? customers : appointments).find((item) => String(item.id) === String(saved.targetId));
    if (!row) {
      setDraftStatus("有未提交的草稿，请回到 " + saved.date + " 核对原客户或带看。");
      return;
    }
    restored.current = true;
    const fields = JSON.parse(saved.form);
    editVersion.current = saved.clientVersion;
    if (saved.type === "FOLLOW_UP") {
      selectedOppIdRef.current = row.id;
      setSelectedOppId(row.id);
      setFollowUpForm(fields);
      setActiveSheet("followup");
    } else if (hasReAction("visit")) {
      setCompleteForm({ ...fields.completeForm, visitId: row.id, opportunityTitle: row.opportunityTitle,
        canPlan: String(row.ownerUserId) === String(resolveActiveReUserIdentity()?.userId) });
      setRecap(fields.recap);
      setActiveSheet("complete");
    }
    setDraftStatus("已恢复本机未提交的草稿，请核对后保存。");
  }, []);

  useEffect(() => {
    if ((activeSheet !== "followup" && activeSheet !== "complete") || !agendaState.ready || savingDraft.current) return;
    const who = resolveActiveReUserIdentity();
    if (!who || !hasOfflineGrant()) return;
    const follow = activeSheet === "followup";
    const targetId = follow ? selectedOppId : completeForm.visitId;
    if (!targetId) return;
    const row = (follow ? opportunities : visits).find((r) => String(r.id) === String(targetId));
    if (!row) return;
    if (editVersion.current === undefined) editVersion.current = row.version;
    if (follow && !followUpForm.quoteOrSummary && !followUpForm.nextAction) return;
    const editing: EditingDraft = {
      type: follow ? "FOLLOW_UP" : "VISIT_FEEDBACK", targetId, clientVersion: editVersion.current ?? row.version,
      date: activeDateRef.current, form: JSON.stringify(follow ? followUpForm : { completeForm, recap })
    };
    restored.current = true;
    void saveEditingDraft(who.tenantId, who.userId, editing).catch(() => setStorageIssue("本机草稿保存失败，请保留当前页面并联网提交。"));
  }, [activeSheet, selectedOppId, completeForm, recap, followUpForm, agendaState.ready, opportunities, visits]);

  const loadAll = useCallback(
    async (override?: { date?: string; filter?: "" | "visits" | "plans" }) => {
      const curDate = override?.date ?? activeDateRef.current;
      const curFilter = override && "filter" in override ? override.filter! : agendaFilterRef.current;
      const revision = ++agendaRequestRef.current;
      const view = agendaState.begin(curDate, curFilter);
      setAgendaBusy(true);
      setOfflineNotice("");
      setLoadError("");
      const identity = resolveActiveReUserIdentity();
      try {
        let uploaded = 0;
        try {
          uploaded = await syncReDrafts();
          setStorageIssue(hasOfflineGrant() ? "" : "当前仅支持联网提交。");
        } catch (error: any) {
          if (isOfflineNetworkError(error) || estateAccessDenied(error) || !view.current()) throw error;
          setStorageIssue("草稿未同步，已保留在本机。" + (error?.message || "请重新加载。"));
        }
        if (revision !== agendaRequestRef.current || !view.current()) return;
        const [p, v, pool, a, opps, projs, users, assigns, refreshedConflicts, leaves] = await Promise.all([
          apiListReWorkPlans(curDate),
          curFilter === "visits" ? apiListMyReVisits(curDate) : apiListReDailyVisits(curDate),
          hasReAction("pool") ? apiListRePoolOpportunities() : [],
          apiListReAlerts(),
          apiListRealEstateOpportunities(),
          apiListReProjects(),
          !personalWorkspace() && (hasReAction("visit") || hasReAction("oa")) ? apiListReTeamUsers() : [],
          !personalWorkspace() ? apiListRePendingAssignments() : [],
          hasWorkspaceMembership(useAuthStore.getState().home) && hasReAction("followup") ? apiListReOfflineConflicts() : [],
          hasReAction("oa") ? apiListReLeave() : []
        ]);
        if (revision !== agendaRequestRef.current || !view.current()) return;
        if (uploaded) {
          const pending = refreshedConflicts.some(c => c.resolutionStatus === "CONFLICT_PENDING");
          void Taro.showToast({ title: pending ? "离线草稿有冲突，请核对" : "离线草稿已同步", icon: "none" });
        }
        view.confirm();
        const nextPlans = p || [];
        const nextVisits = v || [];
        const nextOpps = opps || [];
        setLeaveRequests(leaves || []);
        setPlans(nextPlans);
        setVisits(nextVisits);
        if (completeVisitIdRef.current) {
          const targetId = completeVisitIdRef.current;
          completeVisitIdRef.current = undefined;
          const visit = nextVisits.find((row: any) => row.id === targetId);
          if (visit && visit.status === "SCHEDULED") openCompleteVisit(visit);
          else void Taro.showToast({ title: "预约状态已变更，请核对日程", icon: "none" });
        }
        setPoolCards(pool || []);
        setAlerts(a || []);
        setOpportunities(nextOpps);
        setProjects(projs || []);
        setTeamUsers(users || []);
        setPendingAssignments(assigns || []);
        setAssignmentsReady(true);
        if (requestedAssignmentRef.current) {
          void Taro.pageScrollTo({ selector: "#inbound-assignment", duration: 0 }).catch(() => undefined);
        }
        setOfflineConflicts(refreshedConflicts.filter((c: any) => c.resolutionStatus === "CONFLICT_PENDING"));
        if (!selectedOppIdRef.current && nextOpps.length > 0) {
          selectedOppIdRef.current = nextOpps[0].id;
          setSelectedOppId(nextOpps[0].id);
        }
        if (identity && hasOfflineGrant()) {
          const existing = await loadReOfflineSnapshot(identity.tenantId, identity.userId);
          if (revision !== agendaRequestRef.current || !view.current()) return;
          if (existing?.editing && !override && existing.editing.date !== curDate && !restored.current) {
            activeDateRef.current = existing.editing.date;
            setActiveDate(existing.editing.date);
            void loadAll({ date: existing.editing.date });
            return;
          }
          restoreForm(existing?.editing, nextOpps, nextVisits);
          await saveReOfflineSnapshot({
            opportunities: nextOpps.map((o: any) => ({ id: o.id, title: o.title, version: o.version })),
            tenantId: identity.tenantId,
            userId: identity.userId,
            savedAt: new Date().toISOString(),
            plans: nextPlans.map(({ id, planDate, title, taskType, status, opportunityId, startAt, endAt }) =>
              ({ id, planDate, title, taskType, status, opportunityId, startAt, endAt })),
            visits: nextVisits.map(({ id, opportunityId, opportunityTitle, scheduledStartAt, projectCode,
              visitMode, status, version, unitLabels, ownerUserId, hostUserId, delegateUserId }) =>
              ({ id, opportunityId, opportunityTitle, scheduledStartAt, projectCode, visitMode, status,
                version, unitLabels, ownerUserId, hostUserId, delegateUserId }))
          }).catch(() => setStorageIssue("本机没有保存本次日程，联网查看不受影响。"));
        }
      } catch (err: any) {
        if (revision !== agendaRequestRef.current || !view.current()) return;
        if (estateAccessDenied(err)) {
          agendaState.setReady(false);
          wipeReOfflineSnapshotsOnRevoke();
          setPlans([]);
          setVisits([]);
          setLoadError("登录已过期或权限已变更，已清理离线缓存，请重新登录");
          return;
        }
        if (identity && isOfflineNetworkError(err)) {
          const snap = await loadReOfflineSnapshot(identity.tenantId, identity.userId);
          if (revision !== agendaRequestRef.current || !view.current()) return;
          if (snap) {
            if (snap.editing && !override && snap.editing.date !== curDate && !restored.current) {
              activeDateRef.current = snap.editing.date;
              setActiveDate(snap.editing.date);
              void loadAll({ date: snap.editing.date });
              return;
            }
            restoreForm(snap.editing, snap.opportunities || [], snap.visits);
            setPoolCards([]);
            setPendingAssignments([]);
            setLeaveRequests([]);
            setTeamUsers([]);
            setOfflineConflicts([]);
            setAlerts([]);
            setTab("today");
            setPlans((snap.plans || []).filter((plan) => plan.planDate === curDate));
            setVisits(
              (snap.visits || []).filter(
                (visit) =>
                  String(visit.scheduledStartAt).startsWith(curDate) &&
                  (curFilter !== "visits" ||
                    [visit.ownerUserId, visit.hostUserId, visit.delegateUserId].includes(identity.userId))
              )
            );
            const snapOpps = snap.opportunities || [];
            setOpportunities(snapOpps);
            if (!selectedOppIdRef.current && snapOpps.length) {
              selectedOppIdRef.current = snapOpps[0].id;
              setSelectedOppId(snapOpps[0].id);
            }
            view.confirm();
            setOfflineNotice(
              `网络异常，当前为加密只读离线快照（${snap.savedAt.slice(0, 16).replace("T", " ")}）`
            );
            return;
          }
        }
        setLoadError(err?.message || "日程读取失败，点击可重试");
      } finally {
        if (revision === agendaRequestRef.current) setAgendaBusy(false);
      }
    },
    [agendaState, openCompleteVisit, restoreForm]
  );

  useLoad((params) => {
    const value = String(params?.tab || "");
    if (["today", "pool", "ai", "leave"].includes(value)) setTab(value as WbTab);
    if (params?.agenda === "visits" || params?.agenda === "plans") {
      agendaFilterRef.current = params.agenda;
      setAgendaFilter(params.agenda);
    }
    if (Number(params?.assignmentId) > 0) {
      const aid = Number(params?.assignmentId);
      requestedAssignmentRef.current = aid;
      setRequestedAssignment(aid);
    }
    if (Number(params?.completeVisit) > 0) completeVisitIdRef.current = Number(params?.completeVisit);
    if (Number(params?.opportunityId) > 0) {
      const oid = Number(params?.opportunityId);
      selectedOppIdRef.current = oid;
      setSelectedOppId(oid);
      if (params?.intent === "visit" && hasReAction("visit")) {
        openVisitWithOpp(oid);
        if (params.projectCode) {
          setSelectedProjectCode(params.projectCode);
          if (params.unitLabel) setSelectionRoom({opp:oid, code:params.projectCode, label:params.unitLabel});
          setVisitForm((f) => ({ ...f, projectCode: params.projectCode || "" }));
        }
      }
    }
    if (Number(params?.visitId) > 0) setRecordingVisitId(Number(params?.visitId));
  });

  useDidShow(() => {
    setInboxRevision((v) => v + 1);
  });

  const { state: estateAccess, check: retryAccess } = useEstatePageAccess(
    "workbench",
    () => {
      void loadAll();
    },
    true
  );
  estateAccessRef.current = estateAccess;

  useEffect(() => {
    const reload = () => {
      if (estateAccessRef.current === "allowed") void retryAccess();
    };
    Taro.eventCenter.on("re-workspace-reconnected", reload);
    return () => { Taro.eventCenter.off("re-workspace-reconnected", reload); };
  }, [retryAccess]);

  const openTeamManage = () => void Taro.navigateTo({ url: "/pages/real-estate/team" });
  const openQuickCreate = () => void Taro.navigateTo({ url: "/pages/real-estate/opportunities?intent=create" });
  const openProjectsCalc = () => void Taro.navigateTo({ url: "/pages/real-estate/projects" });
  const openWorkphoneHub = () =>
    void Taro.navigateTo({ url: "/pages/real-estate/queue?domain=visits&page=recordings" });
  const openFeedAiHub = () =>
    void Taro.navigateTo({ url: "/pages/real-estate/queue?domain=analytics&page=conversion" });

  const onSelectOppPicker = (e: any) => {
    setRecordingVisitId(undefined);
    const idx = Number(e?.detail?.value);
    if (opportunities[idx]) {
      if (activeSheet === "followup") editVersion.current = opportunities[idx].version;
      selectedOppIdRef.current = opportunities[idx].id;
      setSelectedOppId(opportunities[idx].id);
    }
  };

  const onSelectProjectPicker = (e: any) => {
    const idx = Number(e?.detail?.value);
    if (projects[idx]) {
      setSelectedProjectCode(projects[idx].projectCode);
      setVisitForm((f) => ({ ...f, projectCode: projects[idx].projectCode }));
    }
  };

  const onSelectDelegatePicker = (e: any) => {
    const idx = Number(e?.detail?.value);
    if (teamUsers[idx]) setDelegateUserId(teamUsers[idx].id);
  };

  const switchDate = (date: string) => {
    activeDateRef.current = date;
    setActiveDate(date);
    void loadAll({ date });
  };

  const openSheet = (name: "visit" | "followup" | "plan") => {
    if (name === "plan") {
      setPlanTimingIssue("");
      setPlanForm((f) =>
        f.title.trim() ? f : { ...f, planDate: activeDate, timed: false, startTime: "", endTime: "" }
      );
    }
    if (name === "followup") {
      editVersion.current = opportunities.find((o) => o.id === selectedOppId)?.version;
      setFollowUpForm({ quoteOrSummary: "", nextAction: "" });
    }
    if (name === "visit") setVisitForm((f) => ({ ...f, date: activeDate }));
    setActiveSheet(name);
  };

  const showDelegateContact = async (visitId: number) => {
    try {
      const { mobile } = await apiRevealReDelegateContact(visitId);
      await Taro.showModal({ title: "本场代班联系电话", content: mobile, showCancel: false });
    } catch (error: any) {
      void Taro.showToast({ title: error?.message || "联系方式暂不可查", icon: "none" });
    }
  };

  const openRecording = (visit: any) => {
    selectedOppIdRef.current = visit.opportunityId;
    setSelectedOppId(visit.opportunityId);
    setRecordingVisitId(visit.id);
    setDraft(null);
    setSituation(null);
    setAiTranscript("");
    setEditedSummary("");
    setTab("ai");
  };

  const openVisitWithOpp = (oppId: number) => {
    selectedOppIdRef.current = oppId;
    setSelectedOppId(oppId);
    setVisitForm((f) => ({ ...f, date: activeDate }));
    setActiveSheet("visit");
  };

  const openFollowUpWithOpp = (oppId: number) => {
    editVersion.current = opportunities.find((o) => o.id === oppId)?.version;
    selectedOppIdRef.current = oppId;
    setSelectedOppId(oppId);
    setFollowUpForm({ quoteOrSummary: "", nextAction: "" });
    setActiveSheet("followup");
  };

  const openReschedule = (v: any) => {
    setRescheduleForm({
      visitId: v.id,
      opportunityTitle: v.opportunityTitle,
      originalTime: String(v.scheduledStartAt || "").slice(0, 16).replace("T", " "),
      newDate: String(v.scheduledStartAt || activeDate).slice(0, 10),
      newTime: String(v.scheduledStartAt || "14:00").slice(11, 16) || "14:00",
      reason: ""
    });
    setActiveSheet("reschedule");
  };

  const submitVisit = async () => {
    if (!selectedOppId) {
      void Taro.showToast({ title: "请选择客户", icon: "none" });
      return;
    }
    try {
      await apiScheduleReVisit({
        opportunityId: selectedOppId,
        projectCode: visitForm.projectCode || undefined,
        unitLabels: selectionRoom?.opp===selectedOppId && selectionRoom.code===visitForm.projectCode ? [selectionRoom.label] : undefined,
        visitKind: "ONSITE",
        channel: "WECHAT",
        candidateTime: `${visitForm.date}T${visitForm.time}:00`,
        durationMinutes: 60,
        confirmedByCustomer: true
      });
      setActiveSheet("");
      activeDateRef.current = visitForm.date;
      setActiveDate(visitForm.date);
      setSelectionRoom(undefined);
      void Taro.showToast({ title: "带看已约好", icon: "success" });
      await loadAll({ date: visitForm.date });
    } catch (err: any) {
      void Taro.showToast({ title: err?.message || "时段冲突或保存失败", icon: "none" });
    }
  };

  const submitReschedule = async () => {
    if (!rescheduleForm.reason.trim()) {
      void Taro.showToast({ title: "请填写改时间原因", icon: "none" });
      return;
    }
    try {
      await apiRescheduleReVisit(
        rescheduleForm.visitId,
        `${rescheduleForm.newDate}T${rescheduleForm.newTime}:00`,
        rescheduleForm.reason.trim()
      );
      setActiveSheet("");
      activeDateRef.current = rescheduleForm.newDate;
      setActiveDate(rescheduleForm.newDate);
      void Taro.showToast({ title: "改时间已保存", icon: "success" });
      await loadAll({ date: rescheduleForm.newDate });
    } catch (err: any) {
      void Taro.showToast({ title: err?.message || "改期冲突或失败", icon: "none" });
    }
  };

  const submitFieldDraft = async (
    kind: FieldDraft["draftType"],
    targetId: number,
    version: number,
    formPayload: object
  ) => {
    if (savingDraft.current) throw new Error("正在保存，请稍候");
    if (!Number.isInteger(version)) throw new Error("无法核对原记录版本，请刷新后重试");
    savingDraft.current = true;
    try {
      const message = await submitReDraft({
        draftType: kind,
        targetId,
        clientVersion: editVersion.current ?? version,
        localPayloadJson: JSON.stringify(formPayload)
      });
      setDraftStatus("");
      return message;
    } finally { savingDraft.current = false; }
  };

  const submitCompleteVisit = async () => {
    if (savingRecap) return;
    setSavingRecap(true);
    try {
      const row = visits.find(v => v.id === completeForm.visitId);
      if (!row) throw new Error("请刷新日程后重新选择带看");
      const attended = completeForm.outcome === "COMPLETED";
      const count = Number(completeForm.attendees);
      if (attended && (!Number.isInteger(count) || count < 1)) throw new Error("请填写实际到场人数");
      const msg = await submitFieldDraft("VISIT_FEEDBACK", completeForm.visitId, row.version, {
        outcome: completeForm.outcome,
        actualAttendeeCount: attended ? count : 0,
        ...(attended ? recapPayload(recap) : { cancelOrNoShowReason: completeForm.feedbackText.trim() })
      });
      setActiveSheet("");
      void Taro.showToast({ title: msg, icon: "none" });
      await loadAll();
    } catch (error: any) {
      void Taro.showToast({ title: error?.message || "登记失败", icon: "none" });
    } finally {
      setSavingRecap(false);
    }
  };

  const submitFollowUp = async () => {
    if (!selectedOppId || !followUpForm.quoteOrSummary.trim()) {
      void Taro.showToast({ title: "请选择客户并填写沟通结果", icon: "none" });
      return;
    }
    try {
      const row = opportunities.find((o) => o.id === selectedOppId);
      const msg = await submitFieldDraft("FOLLOW_UP", selectedOppId, row?.version, {
        opportunityId: selectedOppId,
        channel: "PHONE",
        quoteOrSummary: followUpForm.quoteOrSummary.trim(),
        nextAction: followUpForm.nextAction.trim() || undefined
      });
      setActiveSheet("");
      void Taro.showToast({ title: msg, icon: "none" });
      await loadAll();
    } catch (error: any) {
      void Taro.showToast({ title: error?.message || "保存失败", icon: "none" });
    }
  };

  const submitPlan = async () => {
    if (planSaving) return;
    if (!planForm.title.trim()) {
      void Taro.showToast({ title: "请输入计划内容", icon: "none" });
      return;
    }
    const timing = personalPlanTiming(planForm);
    if (!timing.ok) {
      setPlanTimingIssue(timing.issue);
      return;
    }
    setPlanTimingIssue("");
    setPlanSaving(true);
    try {
      await apiCreateReWorkPlan({
        ...timing.fields,
        title: planForm.title.trim(),
        planDate: planForm.planDate,
        taskType: "PERSONAL"
      });
      setActiveSheet("");
      const nextDate = planForm.planDate;
      setPlanForm((f) => ({ ...f, title: "" }));
      activeDateRef.current = nextDate;
      setActiveDate(nextDate);
      void Taro.showToast({ title: "个人计划已添加", icon: "success" });
      await loadAll({ date: nextDate });
    } catch (err: any) {
      void Taro.showToast({ title: err?.message || "保存失败", icon: "none" });
    } finally {
      setPlanSaving(false);
    }
  };

  const completePlan = async (planId: number) => {
    await apiCompleteReWorkPlan(planId, "移动端完成");
    void Taro.showToast({ title: "计划已完成", icon: "success" });
    await loadAll();
  };

  const reopenPlan = async (planId: number) => {
    await apiReopenReWorkPlan(planId);
    void Taro.showToast({ title: "已撤销完成", icon: "success" });
    await loadAll();
  };

  const acceptAssign = async (id: number) => {
    await apiAcceptReAssignment(id);
    void Taro.showToast({ title: "已接收客户", icon: "success" });
    await loadAll();
  };

  const rejectAssign = async (id: number) => {
    await apiRejectReAssignment(id);
    void Taro.showToast({ title: "已退回派单", icon: "none" });
    await loadAll();
  };

  const resolveConflict = async (conflictId: number, acceptLocal: boolean) => {
    if (resolving) return;
    setResolving(true);
    try {
      const confirm = await Taro.showModal({ title: "处理草稿冲突", content: acceptLocal
        ? "将本地内容写入当前记录，确认已核对双方版本？" : "沿用服务端记录，放弃本地修改？" });
      if (!confirm.confirm) return;
      await apiResolveReOfflineConflict(conflictId, acceptLocal);
      void Taro.showToast({ title: "离线冲突已处理", icon: "success" });
      await loadAll();
    } catch (err: any) {
      setStorageIssue(err?.message || "处理失败，请重新读取冲突记录");
    } finally { setResolving(false); }
  };

  const reviewLeave = async (row: any, approve: boolean) => {
    try {
      let delegate = row.delegateUserId;
      if (approve) {
        const options = teamUsers.filter((u) => u.id !== row.applicantUserId);
        if (!options.length) {
          void Taro.showToast({ title: "暂无可指派同事", icon: "none" });
          return;
        }
        const choice = await Taro.showActionSheet({
          itemList: options.map((u) => u.nickname || u.username)
        });
        delegate = options[choice.tapIndex].id;
      }
      await apiDecideReLeave(row.id, approve, delegate);
      const updated = await apiListReLeave();
      setLeaveRequests(updated || []);
    } catch (error: any) {
      if (!/cancel/i.test(error?.errMsg || "")) {
        void Taro.showToast({ title: error?.message || "办理失败", icon: "none" });
      }
    }
  };

  const requestLeaveDelegate = async () => {
    if (!delegateUserId || !leaveReason.trim()) {
      void Taro.showToast({ title: "请选择代班同事并填写请假原因", icon: "none" });
      return;
    }
    try {
      await apiSubmitReLeave(
        delegateUserId,
        leaveReason.trim(),
        `${leaveRange.from}T${leaveRange.start}:00`,
        `${leaveRange.to}T${leaveRange.end}:00`
      );
      setLeaveReason("");
      void Taro.showToast({ title: "申请已提交，等待审批", icon: "success" });
      await loadAll();
    } catch (err: any) {
      void Taro.showToast({ title: err?.message || "代班提交失败", icon: "none" });
    }
  };

  const claim = async (opportunityId: number) => {
    try {
      await apiClaimRePoolOpportunity(opportunityId);
      void Taro.showToast({ title: "已领取客户", icon: "success" });
      await loadAll();
    } catch (err: any) {
      void Taro.showToast({ title: err?.message || "领取失败", icon: "none" });
    }
  };

  const generateDraft = async () => {
    if (!selectedOppId || !aiTranscript.trim()) {
      void Taro.showToast({ title: "请选择客户并输入口述内容", icon: "none" });
      return;
    }
    const created = await apiGenerateReAiDraft(selectedOppId, aiTranscript.trim());
    setDraft(created);
    setEditedSummary(created.rawTranscript || "");
    setReviewedNeeds([]);
    setRecapNextAction(readRecapFields(created?.extractedJson).nextAction);
    setRecapDay("");
    setRecapTime("");
  };

  const confirmDraft = async () => {
    if (!draft) return;
    if (recapDay && !recapTime) {
      void Taro.showToast({ title: "请选择联系时间", icon: "none" });
      return;
    }
    const dueAt = recapDay ? `${recapDay}T${recapTime}:00` : undefined;
    const confirmed = await apiConfirmReAiDraft(
      draft.id,
      editedSummary.trim(),
      `app-ai-${draft.id}`,
      reviewedNeeds,
      recapNextAction.trim(),
      dueAt
    );
    setDraft(confirmed);
    void Taro.showToast({ title: "已核对入档", icon: "success" });
  };

  const loadSituation = useCallback(async () => {
    const oid = selectedOppIdRef.current;
    if (!oid) {
      void Taro.showToast({ title: "请先选择客户", icon: "none" });
      return;
    }
    const res = await apiGetRePurchaseSituation(oid);
    setSituation(res);
  }, []);

  const [moreActionsOpen, setMoreActionsOpen] = useState(false);

  const moreQuickItems: MobileActionSheetItem[] = [
    ...(hasReAction("query")
      ? [{ key: "workphone", label: "通话与微信工作台", onClick: openWorkphoneHub }]
      : []),
    ...(hasReAction("analytics")
      ? [{ key: "feedai", label: "AI 转化分析中心", onClick: openFeedAiHub }]
      : []),
    ...(hasReAction("followup")
      ? [{ key: "plan", label: "新增今日工作计划", onClick: () => openSheet("plan") }]
      : []),
    ...(hasReAction("manage") || hasReAction("analytics")
      ? [{ key: "team", label: "团队经营指挥台", onClick: openTeamManage }]
      : [])
  ];

  const formatHeroDate = (iso: string) => {
    const parts = String(iso || "").split("-");
    if (parts.length !== 3) return iso;
    const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    const weekdays = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
    const wd = Number.isNaN(d.getTime()) ? "" : ` ${weekdays[d.getDay()]}`;
    return `${Number(parts[1])}月${Number(parts[2])}日${wd}`;
  };

  if (estateAccess !== "allowed") {
    return <ReAccessNotice state={estateAccess} onRetry={() => void retryAccess()} />;
  }

  return (
    <View className="estate-page re-wb-page">
      <ReMobileNav active="workbench" title="销售日程" />

      <View className="ds-hero-card">
        <View className="ds-hero-top">
          <View style={{ minWidth: 0, flex: 1 }}>
            <View style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <Text className="ds-hero-date-main">{formatHeroDate(activeDate)}</Text>
              {agendaFilter ? (
                <Text
                  style={{ fontSize: "12.5px", color: "#3370ff", fontWeight: 500 }}
                  onClick={() => {
                    agendaFilterRef.current = "";
                    setAgendaFilter("");
                    void loadAll({ filter: "" });
                  }}
                >
                  全部 ›
                </Text>
              ) : null}
            </View>
            <Text className="ds-hero-date-sub">
              {agendaFilter ? agendaTitle : activeDate === todayStr ? "今日工作总览" : activeDate}
            </Text>
          </View>
          <View className="ds-seg">
            <Button
              className={`ds-seg-btn ${activeDate === todayStr ? "is-active" : ""}`}
              onClick={() => switchDate(todayStr)}
            >
              今天
            </Button>
            <Button
              className={`ds-seg-btn ${activeDate === tomorrowStr ? "is-active" : ""}`}
              onClick={() => switchDate(tomorrowStr)}
            >
              明天
            </Button>
            <Picker mode="date" value={activeDate} onChange={(e) => switchDate(e.detail.value)}>
              <View
                className={`ds-seg-btn ${activeDate !== todayStr && activeDate !== tomorrowStr ? "is-active" : ""}`}
              >
                选日期
              </View>
            </Picker>
          </View>
        </View>

        <View className="ds-hero-kpis">
          <View className="ds-hero-kpi" onClick={() => setTab("today")}>
            <Text className="ds-hero-kpi-val is-brand">
              {!agendaState.ready || loadError ? "--" : agendaItems.length}
            </Text>
            <Text className="ds-hero-kpi-label">当日日程</Text>
          </View>
          {hasReAction("pool") && <View className="ds-hero-kpi" onClick={() => setTab("pool")}>
            <Text className="ds-hero-kpi-val">{poolCards.length}</Text>
            <Text className="ds-hero-kpi-label">公海待接</Text>
          </View>}
          {!personalWorkspace() && <View className="ds-hero-kpi" onClick={() => setTab("today")}>
            <Text className={`ds-hero-kpi-val${displayedAssignments.length > 0 ? " is-success" : ""}`}>
              {displayedAssignments.length}
            </Text>
            <Text className="ds-hero-kpi-label">待接派单</Text>
          </View>}
        </View>
      </View>

      <View className="ds-quick-grid">
        {!offlineNotice && hasReAction("visit") && (
          <View className="ds-quick-item" onClick={() => openSheet("visit")}>
            <View className="ds-quick-icon tone-blue">
              <AppIcon name="calendar" size={20} color="#3370ff" />
            </View>
            <Text className="ds-quick-label">约带看</Text>
          </View>
        )}
        {!offlineNotice && hasReAction("create") && (
          <View className="ds-quick-item" onClick={openQuickCreate}>
            <View className="ds-quick-icon tone-indigo">
              <AppIcon name="user-plus" size={20} color="#5b5ce6" />
            </View>
            <Text className="ds-quick-label">录客户</Text>
          </View>
        )}
        {hasReAction("followup") && (
          <View className="ds-quick-item" onClick={() => openSheet("followup")}>
            <View className="ds-quick-icon tone-emerald">
              <AppIcon name="edit" size={19} color="#00a85d" />
            </View>
            <Text className="ds-quick-label">记跟进</Text>
          </View>
        )}
        {hasReAction("query") && (
          <View className="ds-quick-item" onClick={openProjectsCalc}>
            <View className="ds-quick-icon tone-amber">
              <AppIcon name="building" size={19} color="#e67700" />
            </View>
            <Text className="ds-quick-label">查销控</Text>
          </View>
        )}
        {!offlineNotice && moreQuickItems.length > 0 && (
          <View className="ds-quick-item" onClick={() => setMoreActionsOpen(true)}>
            <View className="ds-quick-icon tone-slate">
              <AppIcon name="more" size={20} color="#646a73" />
            </View>
            <Text className="ds-quick-label">更多</Text>
          </View>
        )}
      </View>

      <MobileActionSheet
        visible={moreActionsOpen}
        title="更多快捷操作"
        items={moreQuickItems}
        onClose={() => setMoreActionsOpen(false)}
      />

      <View className="ds-underline-tabs">
        <Button className={`ds-underline-tab ${tab === "today" ? "is-active" : ""}`} onClick={() => setTab("today")}>
          今日日程
        </Button>
        {!offlineNotice && hasReAction("pool") && (
          <Button className={`ds-underline-tab ${tab === "pool" ? "is-active" : ""}`} onClick={() => setTab("pool")}>
            待接需求
          </Button>
        )}
        {!offlineNotice && ((hasReAction("query") && hasReAction("followup")) || hasReAction("visit")) && (
          <Button className={`ds-underline-tab ${tab === "ai" ? "is-active" : ""}`} onClick={() => setTab("ai")}>
            带看复盘
          </Button>
        )}
        {!offlineNotice && hasReAction("oa") && (
          <Button className={`ds-underline-tab ${tab === "leave" ? "is-active" : ""}`} onClick={() => setTab("leave")}>
            请假代班
          </Button>
        )}
      </View>

      {storageIssue && <View className="re-banner re-banner-warn">
        <Text className="re-meta">{storageIssue}</Text>
        <Button className="re-mini-btn" onClick={() => void loadAll()}>重试</Button>
      </View>}
      {draftStatus && <View className="re-banner re-banner-warn"><Text>{draftStatus}</Text></View>}
      {offlineNotice ? (
        <View className="re-banner re-banner-warn">
          <Text className="re-meta">{offlineNotice}</Text>
          <Button className="re-mini-btn" onClick={() => void loadAll()}>
            重新加载
          </Button>
        </View>
      ) : null}
      {loadError ? (
        <View className="re-banner re-banner-err">
          <Text className="re-meta">{loadError}</Text>
          <Button className="re-mini-btn" onClick={() => void loadAll()}>
            重新加载
          </Button>
        </View>
      ) : null}

      {!offlineNotice && process.env.TARO_ENV === "h5" && tab === "today" && hasReAction("query") && hasReAction("ai") && (
        <View className="re-card">
          <View className="re-row" style={{ display: "grid", gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:"8px" }}>
            <SelectionToday/>
            <Button className="re-btn re-btn-secondary" style={{ margin: 0, flex: "none" }}
              onClick={() => void Taro.navigateTo({ url: mobileWorkUrl("matching","selection") })}>按需求选楼盘</Button>
          </View>
        </View>
      )}
      {!offlineNotice && process.env.TARO_ENV === "h5" && tab === "today" && hasReAction("query") && hasReAction("create") && <ReMobileStudio />}
      {!offlineNotice && tab === "today" && hasReAction("query") && <ReMobileDailyActionsCard refreshKey={visits} onVisit={hasReAction("visit") ? openVisitWithOpp : undefined} />}
      {!offlineNotice && tab === "today" && hasReAction("query") && <ReMobileVisitorRadar />}
      {agendaBusy && !agendaState.ready && <View className="estate-load-hint re-card re-empty">正在读取日程…</View>}

      {tab === "today" && agendaState.ready && !loadError && (
        <View>
          {agendaItems.length === 0 && (
            <View className="re-card re-empty-box" style={{ textAlign: "center", padding: "28px 16px" }}>
              <Text className="re-card-title" style={{ fontSize: "15px", color: "#334155" }}>
                {activeDate === todayStr ? "今天" : activeDate}暂无日程安排
              </Text>
              <Text className="re-meta" style={{ display: "block", marginTop: "6px" }}>
                可点击上方「+ 约带看」或「加计划」快速安排工作
              </Text>
            </View>
          )}

          {agendaItems.map((item) => (
            <View key={item.key} className="re-card">
              {item.kind === "VISIT" ? (
                <>
                  <View className="re-card-top">
                    <Text className="re-time-badge">{item.timeLabel}</Text>
                    <Text className="re-status-badge">{visitStatusLabel(item.visit.status)}</Text>
                  </View>
                  <Text className="re-card-title">{item.visit.opportunityTitle}</Text>
                  <Text className="re-meta">
                    {item.visit.projectCode || "待定楼盘"} ·{" "}
                    {item.visit.visitMode === "ONLINE" ? "线上看房" : "现场带看"}
                  </Text>
                  <View className="re-row-actions">
                    {hasReAction("visit") && item.visit.status === "SCHEDULED" ? (
                      <>
                        {!offlineNotice && <Button className="re-btn re-btn-secondary" onClick={() => openReschedule(item.visit)}>
                          改时间
                        </Button>}
                        {hasReAction("followup") && <Button className="re-btn re-btn-primary" onClick={() => openCompleteVisit(item.visit)}>
                          登记带看结果
                        </Button>}
                      </>
                    ) : !offlineNotice && hasReAction("visit") && ["NO_SHOW", "CANCELLED", "CLIENT_CANCELLED"].includes(item.visit.status) ? (
                      <Button
                        className="re-btn re-btn-warn"
                        onClick={() => openVisitWithOpp(item.visit.opportunityId)}
                      >
                        再约一次
                      </Button>
                    ) : null}
                    {hasReAction("followup") && <Button
                      className="re-btn re-btn-secondary"
                      onClick={() => openFollowUpWithOpp(item.visit.opportunityId)}
                    >
                      记跟进
                    </Button>}
                    {!offlineNotice && hasReAction("phone") &&
                      item.visit.delegateUserId &&
                      item.visit.delegateUserId === resolveActiveReUserIdentity()?.userId &&
                      item.visit.status === "SCHEDULED" && (
                        <Button
                          className="re-btn re-btn-secondary"
                          onClick={() => void showDelegateContact(item.visit.id)}
                        >
                          查看本场联系电话
                        </Button>
                      )}
                    {!offlineNotice && hasReAction("visit") &&
                      ["SCHEDULED", "COMPLETED", "IN_PROGRESS"].includes(item.visit.status) && (
                        <Button className="re-btn re-btn-secondary" onClick={() => openRecording(item.visit)}>
                          本场录音与复盘
                        </Button>
                      )}
                  </View>
                </>
              ) : (
                <>
                  <View className="re-card-top">
                    <Text className="re-time-badge">{item.timeLabel}</Text>
                    <Text className="re-status-badge">{item.plan.status === "DONE" ? "已完成" : "待办"}</Text>
                  </View>
                  <Text className="re-card-title">
                    {workPlanTitle(item.plan, agendaCustomers.get(item.plan.opportunityId))}
                  </Text>
                  <Text className="re-meta">计划日期：{item.plan.planDate}</Text>
                  {item.plan.taskType === "TEAM_REPORT" ? (
                    (item.plan.status === "TODO" || item.plan.status === "IN_PROGRESS") && !!item.plan.opportunityId &&
                    currentMobileWorkspace()?.kind === "TEAM" && hasReAction("followup") && hasReAction("pool") &&
                    hasReAction("query") && hasReAction("ai") && !offlineNotice && (
                      <Button className="re-btn re-btn-primary" onClick={() => void Taro.navigateTo({
                        url: mobileWorkUrl("matching","selection",item.plan.opportunityId) + "&panel=practice"
                      })}>回报进展</Button>
                    )
                  ) : item.plan.taskType?.startsWith("PROMISE_") ? (
                    <Button className="re-btn re-btn-primary" onClick={() => void Taro.navigateTo({
                      url:mobileWorkUrl("customers","opportunities",item.plan.opportunityId)
                    })}>查看承诺</Button>
                  ) : item.plan.status === "TODO" ? (
                    <View className="re-row-actions">
                      <Button className="re-btn re-btn-primary" onClick={() => void completePlan(item.plan.id)}>
                        {item.plan.taskType === "PRIVATE_REVIEW" ? "已核对安排" : "完成计划"}
                      </Button>
                    </View>
                  ) : item.plan.status === "DONE" && !item.plan.relatedAppointmentId ? (
                    <View className="re-row-actions">
                      <Button className="re-btn re-btn-secondary" onClick={() => void reopenPlan(item.plan.id)}>
                        撤销完成
                      </Button>
                    </View>
                  ) : null}
                </>
              )}
            </View>
          ))}

          {(displayedAssignments.length > 0 || requestedAssignment) && (
            <View id="inbound-assignment" className="re-card" style={{ borderLeft: "3px solid #f59e0b" }}>
              <Text className="re-card-title">
                {requestedAssignment
                  ? `派单交接 #${requestedAssignment}`
                  : `待接收客户（${displayedAssignments.length}）`}
              </Text>
              {requestedAssignment && assignmentsReady && !displayedAssignments.length && (
                <Text>此单已不在你的待接收列表。</Text>
              )}
              {displayedAssignments.map((pa) => (
                <View key={pa.id} className="re-notif-row">
                  <Text className="re-meta">
                    机会 #{pa.opportunityId} · {pa.reason || "公司派单"}
                  </Text>
                  <View className="re-row-actions">
                    <Button className="re-btn re-btn-primary" onClick={() => void acceptAssign(pa.id)}>
                      接收客户
                    </Button>
                    <Button className="re-btn re-btn-secondary" onClick={() => void rejectAssign(pa.id)}>
                      婉拒退回
                    </Button>
                  </View>
                </View>
              ))}
            </View>
          )}

          {offlineConflicts.length > 0 && (
            <View className="re-card" style={{ borderLeft: "3px solid #dc2626" }}>
              <Text className="re-card-title">离线草稿版本冲突（{offlineConflicts.length}）</Text>
              {offlineConflicts.map((cf) => (
                <View key={cf.id} className="re-notif-row">
                  <Text className="re-meta">{cf.conflictReason || "本地离线内容与服务端存在版本差"}</Text>
                  <Text className="re-meta">本机 v{cf.clientVersion ?? "未知"} · {draftSummary(cf.localPayloadJson)}</Text>
                  <Text className="re-meta">服务端 v{cf.serverVersion ?? "未知"} · {draftSummary(cf.serverPayloadJson)}</Text>
                  <View className="re-row-actions">
                    <Button disabled={resolving} className="re-btn re-btn-primary" onClick={() => void resolveConflict(cf.id, true)}>
                      保留本地内容
                    </Button>
                    <Button disabled={resolving} className="re-btn re-btn-secondary" onClick={() => void resolveConflict(cf.id, false)}>
                      采纳服务端
                    </Button>
                  </View>
                </View>
              ))}
            </View>
          )}

          {(hasReAction("cashier") || hasReAction("cash_review") || hasReAction("service")) && <ReBuyerDocuments />}
          {!offlineNotice && <ReMobileInbox revision={inboxRevision} />}

          {poolCards.length > 0 && hasReAction("pool") && (
            <View className="re-card" style={{ borderLeft: "3px solid #f59e0b", background: "#fffbeb" }}>
              <View
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginBottom: "4px"
                }}
              >
                <Text className="re-card-title" style={{ color: "#92400e" }}>
                  公海新客可抢（{poolCards.length} 位）
                </Text>
                <Button
                  className="re-btn re-btn-secondary"
                  style={{ flex: "none", padding: "2px 10px", fontSize: "12px", minHeight: "28px" }}
                  onClick={() => setTab("pool")}
                >
                  查看全部
                </Button>
              </View>
              {poolCards.slice(0, 3).map((c) => (
                <View key={`rem-${c.opportunityId}`} className="re-notif-row" style={{ marginTop: "4px" }}>
                  <View>
                    <Text className="re-card-title" style={{ fontSize: "14px" }}>
                      {c.title || c.opportunityCode}
                      {c.aiScore ? (
                        <Text style={{ color: "#dc2626", fontSize: "12px", marginLeft: "4px" }}>
                          🔥{c.aiTag || "AI高潜"} {c.aiScore}分
                        </Text>
                      ) : null}
                    </Text>
                    <Text className="re-meta" style={{ display: "block" }}>
                      [
                      {String(c.originChannel || "").toUpperCase().startsWith("COMPANY") ||
                      String(c.originalSource || "").includes("公司")
                        ? "公司资源"
                        : "自拓资源"}
                      ]
                      {c.budgetBand ? ` · ${c.budgetBand}` : ""} · {c.dropReason || "主动释放公海"}
                    </Text>
                    {c.aiHook ? (
                      <Text className="re-meta" style={{ display: "block", color: "#1d4ed8" }}>
                        💡 {c.aiHook}
                      </Text>
                    ) : null}
                  </View>
                  <Button
                    className="re-btn re-btn-primary"
                    style={{ marginTop: "4px" }}
                    onClick={() => void claim(c.opportunityId)}
                  >
                    立即抢入
                  </Button>
                </View>
              ))}
            </View>
          )}

          {alerts.length > 0 && (
            <View className="re-card" style={{ borderLeft: "3px solid #dc2626" }}>
              <Text className="re-card-title">逾期待处理提醒（{alerts.length}）</Text>
              {alerts.map((a, idx) => (
                <Text key={idx} className="re-meta">
                  [{a.severity}] {a.title}
                </Text>
              ))}
            </View>
          )}
        </View>
      )}

      {tab === "pool" && agendaState.ready && !loadError && (
        <View>
          {poolCards.length === 0 && <View className="re-empty">公海暂无待抢购房需求</View>}
          {poolCards.map((c) => (
            <View key={c.opportunityId} className="re-card">
              <View
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "6px",
                  flexWrap: "wrap"
                }}
              >
                <Text className="re-card-title">{c.title || c.opportunityCode}</Text>
                <View style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                  {c.aiScore ? (
                    <Text
                      style={{
                        fontSize: "11px",
                        padding: "2px 6px",
                        borderRadius: "999px",
                        background: "#fef2f2",
                        color: "#dc2626",
                        fontWeight: 700
                      }}
                    >
                      🔥 {c.aiTag || "AI潜力"} {c.aiScore}分
                    </Text>
                  ) : null}
                  <Text className="re-meta" style={{ color: "#2563eb", fontWeight: 600, margin: 0 }}>
                    {String(c.originChannel || "").toUpperCase().startsWith("COMPANY") ||
                    String(c.originalSource || "").includes("公司")
                      ? "公司资源"
                      : "自拓资源"}
                  </Text>
                </View>
              </View>
              <Text className="re-meta">
                阶段：{opportunityStageLabel(c.stage)} · 预算：{c.budgetBand || "面议"}
              </Text>
              <Text className="re-meta">
                原负责：{c.prevOwnerUserName || "-"} · 原因：{c.dropReason || "主动释放至公海"}
              </Text>
              {c.aiHook ? (
                <Text className="re-meta" style={{ color: "#1d4ed8" }}>
                  💡 {c.aiHook}
                </Text>
              ) : null}
              <Button className="re-btn re-btn-primary" onClick={() => void claim(c.opportunityId)}>
                立即抢入
              </Button>
            </View>
          ))}
        </View>
      )}

      {tab === "ai" && agendaState.ready && !loadError && (
        <View>
          <View className="re-card">
            <Picker
              mode="selector"
              range={opportunityLabels}
              value={Math.max(0, opportunities.findIndex((o) => o.id === selectedOppId))}
              onChange={onSelectOppPicker}
            >
              <View className="re-picker-box re-picker-kv">
                <Text className="re-picker-kv-label">当前客户</Text>
                <View className="re-picker-kv-right">
                  <Text className={`re-picker-kv-val${selectedOpportunityLabel ? "" : " is-placeholder"}`}>
                    {selectedOpportunityLabel || "请选择客户"}
                  </Text>
                  <Text className="re-sheet-chevron">›</Text>
                </View>
              </View>
            </Picker>
            {process.env.TARO_ENV === "h5" && !!selectedOppId && hasReAction("query") && hasReAction("followup") && !offlineNotice && (
              <ReMobileAdvisorMemo
                key={selectedOppId}
                opportunity={selectedOppId}
                onSaved={() => { void loadAll(); void loadSituation(); }}
              />
            )}
            {process.env.TARO_ENV !== "h5" && hasReAction("ai") && hasReAction("followup") && (
              <Textarea
                value={aiTranscript}
                className="re-textarea"
                placeholder="语音转写或输入客户原话（如：母亲希望低楼层靠电梯）"
                onInput={(e) => setAiTranscript(e.detail.value)}
              />
            )}
            {selectedOppId && hasReAction("visit") && (
              <ReVisitRecording
                ref={recordingPanelRef}
                key={`${selectedOppId}-${recordingVisitId || 0}`}
                opportunityId={selectedOppId}
                visitId={recordingVisitId}
                onConfirmed={() => void loadSituation()}
              />
            )}
            <View className="re-row-actions">
              {process.env.TARO_ENV !== "h5" && hasReAction("ai") && hasReAction("followup") && (
                <Button className="re-btn re-btn-primary" onClick={() => void generateDraft()}>
                  生成复盘草稿
                </Button>
              )}
              <Button className="re-btn re-btn-secondary" onClick={() => void loadSituation()}>
                查看购房情况
              </Button>
            </View>

            {process.env.TARO_ENV !== "h5" && draft && (
              <View className="re-draft-box">
                <Text className="re-card-title">
                  {["rule-fallback", "manual-review"].includes(draft.modelId) ? "口述摘录" : "模型整理"} ·{" "}
                  {draft.status === "CONFIRMED" ? "已入档" : "待核对"}
                </Text>
                <Text className="re-meta">本次跟进内容</Text>
                <Textarea
                  value={editedSummary}
                  className="re-textarea"
                  onInput={(e) => setEditedSummary(e.detail.value)}
                />
                {draft.status !== "CONFIRMED" && (
                  <>
                    {recapFields.preferences.length > 0 && <Text>勾选已核实的客户需求</Text>}
                    <CheckboxGroup onChange={(e) => setReviewedNeeds(e.detail.value)}>
                      {recapFields.preferences.map((q) => (
                        <Label key={q} style={{ display: "block", padding: "6px 0" }}>
                          <Checkbox value={q} checked={reviewedNeeds.includes(q)} />
                          {q}
                        </Label>
                      ))}
                    </CheckboxGroup>
                    <Input
                      value={recapNextAction}
                      className="re-input"
                      placeholder="已约定的下一步（选填）"
                      onInput={(e) => setRecapNextAction(e.detail.value)}
                    />
                    <Picker mode="date" value={recapDay} onChange={(e) => setRecapDay(e.detail.value)}>
                      <View className="re-picker-box re-picker-kv">
                        <Text className="re-picker-kv-label">下次联系日期</Text>
                        <View className="re-picker-kv-right">
                          <Text className={`re-picker-kv-val${recapDay ? "" : " is-placeholder"}`}>
                            {recapDay || "选填"}
                          </Text>
                          <Text className="re-sheet-chevron">›</Text>
                        </View>
                      </View>
                    </Picker>
                    {recapDay && (
                      <>
                        <Picker mode="time" value={recapTime} onChange={(e) => setRecapTime(e.detail.value)}>
                          <View className="re-picker-box re-picker-kv">
                            <Text className="re-picker-kv-label">联系时间</Text>
                            <View className="re-picker-kv-right">
                              <Text className={`re-picker-kv-val${recapTime ? "" : " is-placeholder"}`}>
                                {recapTime || "请选择"}
                              </Text>
                              <Text className="re-sheet-chevron">›</Text>
                            </View>
                          </View>
                        </Picker>
                        <Button
                          className="re-btn re-btn-secondary"
                          onClick={() => {
                            setRecapDay("");
                            setRecapTime("");
                          }}
                        >
                          暂不约时间
                        </Button>
                      </>
                    )}
                    <Button className="re-btn re-btn-primary" onClick={() => void confirmDraft()}>
                      核对写入跟进
                    </Button>
                  </>
                )}
              </View>
            )}

            {situation && (
              <View className="re-draft-box">
                <Text className="re-card-title">{situation.title}</Text>
                {situation.summaryRestricted ? (
                  <Text className="re-meta">仅摘要权限：已隐藏成员与原话细节</Text>
                ) : (
                  <>
                    {(situation.recordingEvidence || []).map((e: any) => (
                      <View key={`${e.recordingId}-${e.startSec}-${e.endSec}`}>
                        <Text>
                          {e.speaker} · {e.unitLabel || "本次带看"} · {e.value || e.quote}
                        </Text>
                        <Button
                          className="re-btn re-btn-secondary"
                          onClick={() => void recordingPanelRef.current?.listen(e.recordingId, e.startSec)}
                        >
                          回听 {e.startSec}–{e.endSec} 秒
                        </Button>
                      </View>
                    ))}
                    <Text className="re-meta">共同诉求：{(situation.jointGoals || []).join("；") || "无"}</Text>
                    {(situation.statementConflicts || []).length > 0 && (
                      <Text className="re-meta" style={{ color: "#dc2626" }}>
                        说法冲突：
                        {situation.statementConflicts
                          .map((c: any) => `${c.priorStatement} -> ${c.latestStatement}`)
                          .join("；")}
                      </Text>
                    )}
                  </>
                )}
              </View>
            )}
          </View>
        </View>
      )}

      {tab === "leave" && agendaState.ready && !loadError && (
        <View>
          <View className="re-card">
            <Text className="re-card-title">临时请假与带看代班</Text>
            {teamUsers.length > 0 ? (
              <Picker
                mode="selector"
                range={teamUserLabels}
                value={Math.max(0, teamUsers.findIndex((u) => u.id === delegateUserId))}
                onChange={onSelectDelegatePicker}
              >
                <View className="re-picker-box re-picker-kv">
                  <Text className="re-picker-kv-label">接手同事</Text>
                  <View className="re-picker-kv-right">
                    <Text className={`re-picker-kv-val${selectedDelegateLabel ? "" : " is-placeholder"}`}>
                      {selectedDelegateLabel || "请选择代班同事"}
                    </Text>
                    <Text className="re-sheet-chevron">›</Text>
                  </View>
                </View>
              </Picker>
            ) : (
              <View className="re-row-actions">
                <Text className="re-meta">暂未读取到可接手同事列表</Text>
                <Button className="re-btn re-btn-secondary" onClick={() => void loadAll()}>
                  重新读取同事
                </Button>
              </View>
            )}
            <View className="re-leave-pair">
              <Picker
                mode="date"
                value={leaveRange.from}
                onChange={(e) => setLeaveRange((r) => ({ ...r, from: e.detail.value }))}
              >
                <View className="re-picker-box re-picker-kv">
                  <Text className="re-picker-kv-label">开始</Text>
                  <View className="re-picker-kv-right">
                    <Text className="re-picker-kv-val">{leaveRange.from}</Text>
                    <Text className="re-sheet-chevron">›</Text>
                  </View>
                </View>
              </Picker>
              <Picker
                mode="time"
                value={leaveRange.start}
                onChange={(e) => setLeaveRange((r) => ({ ...r, start: e.detail.value }))}
              >
                <View className="re-picker-box re-picker-kv">
                  <Text className="re-picker-kv-val">{leaveRange.start}</Text>
                  <Text className="re-sheet-chevron">›</Text>
                </View>
              </Picker>
            </View>
            <View className="re-leave-pair">
              <Picker
                mode="date"
                value={leaveRange.to}
                onChange={(e) => setLeaveRange((r) => ({ ...r, to: e.detail.value }))}
              >
                <View className="re-picker-box re-picker-kv">
                  <Text className="re-picker-kv-label">结束</Text>
                  <View className="re-picker-kv-right">
                    <Text className="re-picker-kv-val">{leaveRange.to}</Text>
                    <Text className="re-sheet-chevron">›</Text>
                  </View>
                </View>
              </Picker>
              <Picker
                mode="time"
                value={leaveRange.end}
                onChange={(e) => setLeaveRange((r) => ({ ...r, end: e.detail.value }))}
              >
                <View className="re-picker-box re-picker-kv">
                  <Text className="re-picker-kv-val">{leaveRange.end}</Text>
                  <Text className="re-sheet-chevron">›</Text>
                </View>
              </Picker>
            </View>
            <Input
              value={leaveReason}
              className="re-input"
              placeholder="请假交接说明（必填）"
              onInput={(e) => setLeaveReason(e.detail.value)}
            />
            <Button className="re-btn re-btn-primary" onClick={() => void requestLeaveDelegate()}>
              提交请假申请
            </Button>

            {leaveRequests.map((row) => (
              <View key={row.id} className="re-card">
                <Text>
                  {row.reason} · {LEAVE_STATUS_MAP[row.status] || row.status}
                </Text>
                {hasReAction("team") &&
                  row.status === "PENDING" &&
                  row.applicantUserId !== resolveActiveReUserIdentity()?.userId && (
                    <View className="re-row-actions">
                      <Button className="re-btn re-btn-primary" onClick={() => void reviewLeave(row, true)}>
                        指定代班并批准
                      </Button>
                      <Button className="re-btn re-btn-secondary" onClick={() => void reviewLeave(row, false)}>
                        驳回
                      </Button>
                    </View>
                  )}
              </View>
            ))}
          </View>
        </View>
      )}

      {activeSheet
        ? (() => {
            const sheetNode = (
              <View className="re-sheet-mask" onClick={() => setActiveSheet("")}>
                <View className="re-sheet re-sheet-body" onClick={(e) => e.stopPropagation()}>
                  <View className="re-sheet-grabber" />

                  {activeSheet === "visit" && (
                    <>
                      <View className="re-sheet-head">
                        <Text className="re-sheet-title">约带看</Text>
                        <Button className="re-sheet-close" onClick={() => setActiveSheet("")}>
                          ×
                        </Button>
                      </View>
                      <View className="re-sheet-group">
                        <Picker
                          mode="selector"
                          range={opportunityLabels}
                          value={Math.max(0, opportunities.findIndex((o) => o.id === selectedOppId))}
                          onChange={onSelectOppPicker}
                        >
                          <View className="re-sheet-row">
                            <Text className="re-sheet-label">
                              意向客户<Text className="re-sheet-req">*</Text>
                            </Text>
                            <View className="re-sheet-val">
                              <Text
                                className={`re-sheet-val-text${selectedOpportunityLabel ? "" : " is-placeholder"}`}
                              >
                                {selectedOpportunityLabel || "请选择客户"}
                              </Text>
                              <Text className="re-sheet-chevron">›</Text>
                            </View>
                          </View>
                        </Picker>
                        <Picker
                          mode="selector"
                          range={projectLabels}
                          value={Math.max(0, projects.findIndex((p) => p.projectCode === selectedProjectCode))}
                          onChange={onSelectProjectPicker}
                        >
                          <View className="re-sheet-row">
                            <Text className="re-sheet-label">在售楼盘</Text>
                            <View className="re-sheet-val">
                              <Text className={`re-sheet-val-text${selectedProjectLabel ? "" : " is-placeholder"}`}>
                                {selectedProjectLabel || "选填 · 选择楼盘"}
                              </Text>
                              <Text className="re-sheet-chevron">›</Text>
                            </View>
                          </View>
                        </Picker>
                        {selectionRoom && selectionRoom.opp===selectedOppId && selectionRoom.code===visitForm.projectCode && (
                          <View className="re-sheet-row">
                            <Text className="re-sheet-label">选盘房号</Text>
                            <Text>{selectionRoom.label}</Text>
                            <Text onClick={() => setSelectionRoom(undefined)}>移除</Text>
                          </View>
                        )}
                      </View>
                      <View className="re-sheet-group">
                        <Picker
                          mode="date"
                          value={visitForm.date}
                          onChange={(e) => setVisitForm((f) => ({ ...f, date: e.detail.value }))}
                        >
                          <View className="re-sheet-row">
                            <Text className="re-sheet-label">带看日期</Text>
                            <View className="re-sheet-val">
                              <Text className={`re-sheet-val-text${visitForm.date ? "" : " is-placeholder"}`}>
                                {visitForm.date || "请选择"}
                              </Text>
                              <Text className="re-sheet-chevron">›</Text>
                            </View>
                          </View>
                        </Picker>
                        <Picker
                          mode="time"
                          value={visitForm.time || "10:00"}
                          onChange={(e) => setVisitForm((f) => ({ ...f, time: e.detail.value }))}
                        >
                          <View className="re-sheet-row">
                            <Text className="re-sheet-label">带看时间</Text>
                            <View className="re-sheet-val">
                              <Text className="re-sheet-val-text">{visitForm.time || "10:00"}</Text>
                              <Text className="re-sheet-chevron">›</Text>
                            </View>
                          </View>
                        </Picker>
                      </View>
                      <View className="re-sheet-footer">
                        <Button className="re-sheet-btn-cancel" onClick={() => setActiveSheet("")}>
                          取消
                        </Button>
                        <Button className="re-sheet-btn-primary" onClick={() => void submitVisit()}>
                          保存带看
                        </Button>
                      </View>
                    </>
                  )}

                  {activeSheet === "reschedule" && (
                    <>
                      <View className="re-sheet-head">
                        <Text className="re-sheet-title">修改带看时间</Text>
                        <Button className="re-sheet-close" onClick={() => setActiveSheet("")}>
                          ×
                        </Button>
                      </View>
                      <Text className="re-sheet-sub">
                        {rescheduleForm.opportunityTitle} · 原定 {rescheduleForm.originalTime}
                      </Text>
                      <View className="re-sheet-group">
                        <Picker
                          mode="date"
                          value={rescheduleForm.newDate}
                          onChange={(e) => setRescheduleForm((f) => ({ ...f, newDate: e.detail.value }))}
                        >
                          <View className="re-sheet-row">
                            <Text className="re-sheet-label">新带看日期</Text>
                            <View className="re-sheet-val">
                              <Text className={`re-sheet-val-text${rescheduleForm.newDate ? "" : " is-placeholder"}`}>
                                {rescheduleForm.newDate || "请选择"}
                              </Text>
                              <Text className="re-sheet-chevron">›</Text>
                            </View>
                          </View>
                        </Picker>
                        <Picker
                          mode="time"
                          value={rescheduleForm.newTime || "14:00"}
                          onChange={(e) => setRescheduleForm((f) => ({ ...f, newTime: e.detail.value }))}
                        >
                          <View className="re-sheet-row">
                            <Text className="re-sheet-label">新带看时间</Text>
                            <View className="re-sheet-val">
                              <Text className="re-sheet-val-text">{rescheduleForm.newTime || "14:00"}</Text>
                              <Text className="re-sheet-chevron">›</Text>
                            </View>
                          </View>
                        </Picker>
                        <View className="re-sheet-row">
                          <Text className="re-sheet-label">
                            改期原因<Text className="re-sheet-req">*</Text>
                          </Text>
                          <Input
                            value={rescheduleForm.reason}
                            className="re-sheet-input"
                            placeholder="请填写改期原因"
                            onInput={(e) => setRescheduleForm((f) => ({ ...f, reason: e.detail.value }))}
                          />
                        </View>
                      </View>
                      <View className="re-sheet-footer">
                        <Button className="re-sheet-btn-cancel" onClick={() => setActiveSheet("")}>
                          取消
                        </Button>
                        <Button className="re-sheet-btn-primary" onClick={() => void submitReschedule()}>
                          确认改时间
                        </Button>
                      </View>
                    </>
                  )}

                  {activeSheet === "complete" && (
                    <>
                      <View className="re-sheet-head">
                        <Text className="re-sheet-title">登记带看结果</Text>
                        <Button className="re-sheet-close" onClick={() => setActiveSheet("")}>
                          ×
                        </Button>
                      </View>
                      <Text className="re-sheet-sub">{completeForm.opportunityTitle}</Text>
                      <View className="re-sheet-group-pad">
                        <Text className="re-sheet-field-label">到场情况</Text>
                        <View className="re-sheet-chips-grid">
                          {(
                            [
                              ["COMPLETED", "实际到场"],
                              ["NO_SHOW", "未到"],
                              ["CANCELLED", "双方同意取消"],
                              ["CLIENT_CANCELLED", "客户单方取消"]
                            ] as const
                          ).map(([val, lbl]) => (
                            <Button
                              key={val}
                              className={`re-sheet-chip ${completeForm.outcome === val ? "is-active" : ""}`}
                              onClick={() => setCompleteForm((f) => ({ ...f, outcome: val }))}
                            >
                              {lbl}
                            </Button>
                          ))}
                        </View>
                      </View>
                      {completeForm.outcome === "COMPLETED" ? <>
                        <View className="re-sheet-row">
                          <Text className="re-sheet-label">到场人数</Text>
                          <Input className="re-sheet-input" type="number" value={completeForm.attendees}
                            onInput={e => setCompleteForm(f => ({ ...f, attendees: e.detail.value }))} />
                        </View>
                        <MobileVisitRecapFields value={recap} onChange={setRecap} canPlan={completeForm.canPlan} />
                      </> : (
                        <View className="re-sheet-row">
                          <Text className="re-sheet-label">原因说明</Text>
                          <Input value={completeForm.feedbackText} className="re-sheet-input" placeholder="未到或取消原因"
                            onInput={e => setCompleteForm(f => ({ ...f, feedbackText: e.detail.value }))} />
                        </View>
                      )}
                      <View className="re-sheet-footer">
                        <Button className="re-sheet-btn-cancel" onClick={() => setActiveSheet("")}>
                          取消
                        </Button>
                        <Button className="re-sheet-btn-primary" disabled={savingRecap} onClick={() => void submitCompleteVisit()}>
                          保存结果
                        </Button>
                      </View>
                    </>
                  )}

                  {activeSheet === "followup" && (
                    <>
                      <View className="re-sheet-head">
                        <Text className="re-sheet-title">记跟进</Text>
                        <Button className="re-sheet-close" onClick={() => setActiveSheet("")}>
                          ×
                        </Button>
                      </View>
                      <View className="re-sheet-group">
                        <Picker
                          mode="selector"
                          range={opportunityLabels}
                          value={Math.max(0, opportunities.findIndex((o) => o.id === selectedOppId))}
                          onChange={onSelectOppPicker}
                        >
                          <View className="re-sheet-row">
                            <Text className="re-sheet-label">
                              意向客户<Text className="re-sheet-req">*</Text>
                            </Text>
                            <View className="re-sheet-val">
                              <Text
                                className={`re-sheet-val-text${selectedOpportunityLabel ? "" : " is-placeholder"}`}
                              >
                                {selectedOpportunityLabel || "请选择客户"}
                              </Text>
                              <Text className="re-sheet-chevron">›</Text>
                            </View>
                          </View>
                        </Picker>
                      </View>
                      <View className="re-sheet-group-pad">
                        <Text className="re-sheet-field-label">
                          沟通结果<Text className="re-sheet-req">*</Text>
                        </Text>
                        <Textarea
                          value={followUpForm.quoteOrSummary}
                          className="re-sheet-textarea"
                          placeholder="记录本次沟通实际结果"
                          onInput={(e) => setFollowUpForm((f) => ({ ...f, quoteOrSummary: e.detail.value }))}
                        />
                      </View>
                      <View className="re-sheet-group">
                        <View className="re-sheet-row">
                          <Text className="re-sheet-label">下次联系</Text>
                          <Input
                            value={followUpForm.nextAction}
                            className="re-sheet-input"
                            placeholder="选填，如发户型对比"
                            onInput={(e) => setFollowUpForm((f) => ({ ...f, nextAction: e.detail.value }))}
                          />
                        </View>
                      </View>
                      <View className="re-sheet-footer">
                        <Button className="re-sheet-btn-cancel" onClick={() => setActiveSheet("")}>
                          取消
                        </Button>
                        <Button className="re-sheet-btn-primary" onClick={() => void submitFollowUp()}>
                          保存跟进
                        </Button>
                      </View>
                    </>
                  )}

                  {activeSheet === "plan" && (
                    <>
                      <View className="re-sheet-head">
                        <Text className="re-sheet-title">加个人计划</Text>
                        <Button className="re-sheet-close" onClick={() => setActiveSheet("")}>
                          ×
                        </Button>
                      </View>
                      <View className="re-sheet-group">
                        <View className="re-sheet-row">
                          <Text className="re-sheet-label">
                            计划内容<Text className="re-sheet-req">*</Text>
                          </Text>
                          <Input
                            value={planForm.title}
                            className="re-sheet-input"
                            placeholder="如：下午回访陈女士"
                            onInput={(e) => setPlanForm((f) => ({ ...f, title: e.detail.value }))}
                          />
                        </View>
                        <Picker
                          mode="date"
                          value={planForm.planDate}
                          onChange={(e) => setPlanForm((f) => ({ ...f, planDate: e.detail.value }))}
                        >
                          <View className="re-sheet-row">
                            <Text className="re-sheet-label">计划日期</Text>
                            <View className="re-sheet-val">
                              <Text className="re-sheet-val-text">{planForm.planDate}</Text>
                              <Text className="re-sheet-chevron">›</Text>
                            </View>
                          </View>
                        </Picker>
                      </View>
                      <View className="re-sheet-group-pad">
                        <Text className="re-sheet-field-label">时间安排</Text>
                        <View className="re-sheet-seg">
                          <Button
                            className={`re-sheet-seg-btn ${!planForm.timed ? "is-active" : ""}`}
                            onClick={() => {
                              setPlanForm((f) => ({ ...f, timed: false }));
                              setPlanTimingIssue("");
                            }}
                          >
                            不指定时间
                          </Button>
                          <Button
                            className={`re-sheet-seg-btn ${planForm.timed ? "is-active" : ""}`}
                            onClick={() => {
                              setPlanForm((f) => ({ ...f, timed: true }));
                              setPlanTimingIssue("");
                            }}
                          >
                            指定时间
                          </Button>
                        </View>
                      </View>
                      {planForm.timed && (
                        <View className="re-sheet-group">
                          <Picker
                            mode="time"
                            value={planForm.startTime || "09:00"}
                            onChange={(e) => {
                              setPlanForm((f) => ({ ...f, startTime: e.detail.value }));
                              setPlanTimingIssue("");
                            }}
                          >
                            <View className="re-sheet-row plan-start">
                              <Text className="re-sheet-label">
                                开始时间<Text className="re-sheet-req">*</Text>
                              </Text>
                              <View className="re-sheet-val">
                                <Text className={`re-sheet-val-text${planForm.startTime ? "" : " is-placeholder"}`}>
                                  {planForm.startTime || "请选择"}
                                </Text>
                                <Text className="re-sheet-chevron">›</Text>
                              </View>
                            </View>
                          </Picker>
                          <View className="re-sheet-row plan-end">
                            <Text className="re-sheet-label">结束时间</Text>
                            <View className="re-sheet-val">
                              <Picker
                                mode="time"
                                value={planForm.endTime || planForm.startTime || "09:00"}
                                onChange={(e) => {
                                  setPlanForm((f) => ({ ...f, endTime: e.detail.value }));
                                  setPlanTimingIssue("");
                                }}
                              >
                                <View className="re-sheet-val">
                                  <Text className={`re-sheet-val-text${planForm.endTime ? "" : " is-placeholder"}`}>
                                    {planForm.endTime || "选填"}
                                  </Text>
                                  <Text className="re-sheet-chevron">›</Text>
                                </View>
                              </Picker>
                              {planForm.endTime ? (
                                <Button
                                  className="re-sheet-clear-btn"
                                  onClick={() => {
                                    setPlanForm((f) => ({ ...f, endTime: "" }));
                                    setPlanTimingIssue("");
                                  }}
                                >
                                  清除
                                </Button>
                              ) : null}
                            </View>
                          </View>
                        </View>
                      )}
                      {planTimingIssue ? <Text className="re-sheet-error">{planTimingIssue}</Text> : null}
                      <View className="re-sheet-footer">
                        <Button className="re-sheet-btn-cancel" onClick={() => setActiveSheet("")}>
                          取消
                        </Button>
                        <Button
                          className="re-sheet-btn-primary"
                          disabled={planSaving ? true : undefined}
                          loading={planSaving}
                          onClick={() => void submitPlan()}
                        >
                          添加计划
                        </Button>
                      </View>
                    </>
                  )}
                </View>
              </View>
            );
            if (process.env.TARO_ENV !== "weapp" && typeof document !== "undefined" && document.body) {
              return createPortal(sheetNode, document.body);
            }
            return sheetNode;
          })()
        : null}
    </View>
  );
}
