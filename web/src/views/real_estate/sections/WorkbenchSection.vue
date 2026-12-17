<script setup lang="ts">
import { revisitQuestions } from "@/utils/re-share-feedback";
import {localWorkDate,personalPlanTiming,workPlanSlot,workPlanTitle} from "../../../../../shared/real-estate/calendar";
import { computed, onMounted, reactive, ref } from "vue";
import { useRouter } from "vue-router";
import { ElMessage, ElMessageBox } from "element-plus";
import {
  acceptReAssignment,
  addReFollowUp,
  carryOverReWorkPlan,
  completeReVisit,
  completeReWorkPlan,
  createReVisitInvitation,
  getReCockpitOverview,
  getReWorkbenchActionCenter,
  listReShareGrants,
  createReWorkPlan,
  listReLeaveDelegations,
  decideReLeave,
  listReOfflineConflicts,
  listRePendingAssignments,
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
} from "@/api/modules/real-estate";
import { formatExactMoney } from "@/utils/re-money";
import { useAuthStore } from "@/stores/modules/auth";
import { localDay } from "@/utils/re-local-date";
import ReReminderInbox from "../ReReminderInbox.vue";
import ReVisitorRadarCard from "../components/ReVisitorRadarCard.vue";
import ReAdvisorAiWorkbenchCard from "../components/ReAdvisorAiWorkbenchCard.vue";
import { useReWorkPage } from "../useReWorkPage";
import { useRealEstateStore } from "@/stores/modules/real-estate";

const emit = defineEmits<{
  (e: "openCustomer", oppId: number): void;
  (e: "goMatch", oppId: number): void;
}>();

const router = useRouter();
const authStore = useAuthStore();
const store = useRealEstateStore();
const {page,pageLabel,handle,recordId,route}=useReWorkPage();
const showAgenda=computed(()=>!handle.value || ["today","calendar","schedule","tasks"].includes(page.value));
const hasManagementCapability = computed(
  () =>
    authStore.hasPermission("biz_real_estate:manage") ||
    authStore.hasPermission("biz_real_estate:analytics") ||
    authStore.hasPermission("biz_real_estate:governance")
);
const canOpenScreen = computed(() => authStore.hasPermission("biz_real_estate:analytics"));
const cockpitBrief = ref<ReCockpitOverview | null>(null);
function openExecutiveScreen() {
  window.open("/real-estate-screen", "_blank");
}
function openCommandCenter() {
  void router.push("/apps/real_estate/team/roster");
}
const showReminders=computed(()=>!handle.value || ["today","notifications"].includes(page.value));
const showLeave=computed(()=>!handle.value || page.value==="leave");


const todayStr = localWorkDate();
const tomorrowStr = localWorkDate(1);

const canViewTeam = computed(() =>
  authStore.hasPermission("biz_real_estate:manage") || authStore.hasPermission("biz_real_estate:assign")
);

const loading = ref(false);
const saving = ref(false);
const scheduleError = ref("");
const notifError = ref("");

const visitRows = ref<ReVisitRow[]>([]);
const planRows = ref<ReWorkPlanRow[]>([]);
const agendaCustomers=computed(()=>new Map(store.opportunities.map(o=>[o.id,o])));
const pendingAssignments = ref<any[]>([]);
const delegations = ref<any[]>([]);
const requestedAssignment=computed(()=>Number(route?.query?.assignmentId) || undefined);
const displayedAssignments=computed(()=>requestedAssignment.value ? pendingAssignments.value.filter(a=>a.id===requestedAssignment.value) : pendingAssignments.value);
const offlineConflicts = ref<any[]>([]);

const visitDialogVisible = ref(false);
const rescheduleDialogVisible = ref(false);
const completeVisitDialogVisible = ref(false);
const followUpDialogVisible = ref(false);
const planDialogVisible = ref(false);
const leaveDialogVisible = ref(false);

const visitForm = reactive({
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

const rescheduleForm = reactive({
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

const roomsReviewed=ref<{unitLabel:string;decision:string;reason:string}[]>([]);
const completeVisitForm = reactive({
  visitId: 0,
  opportunityTitle: "",
  outcome: "COMPLETED" as "COMPLETED" | "NO_SHOW" | "CANCELLED" | "CLIENT_CANCELLED",
  actualAttendeeCount: 2,
  feedbackText: "",
  nextPromise: "",
  cancelOrNoShowReason: ""
});

const followUpForm = reactive({
  opportunityId: undefined as number | undefined,
  channel: "PHONE",
  quoteOrSummary: "",
  nextAction: "",
  nextDueDate: "",
  intentLevel: 3,
  stageAfter: "",
  deferred: false,
  deferReason: "",
  showMore: false
});

const planTimingIssue=ref("");
const planForm = reactive({
  timed:false, startTime:"", endTime:"",
  title: "",
  taskType: "PERSONAL",
  planDate: todayStr,
  opportunityId: undefined as number | undefined
});

const leaveForm = reactive({
  startAt: new Date(Date.now() + 3600 * 1000).toISOString().slice(0, 19),
  endAt: new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 19),
  delegateUserId: undefined as number | undefined,
  reason: ""
});

const rangeWindow = computed(() => {
  const base = new Date((store.workbenchFilter.activeDate || todayStr)+"T12:00:00");
  if (store.workbenchFilter.calendarMode === "DAY") {
    return { start: store.workbenchFilter.activeDate, end: store.workbenchFilter.activeDate };
  }
  const day = base.getDay() || 7;
  const monday = new Date(base.getTime() - (day - 1) * 86400000);
  const sunday = new Date(monday.getTime() + 6 * 86400000);
  return {
    start: localDay(monday),
    end: localDay(sunday)
  };
});

type AgendaItem =
  | { kind: "VISIT"; dateKey: string; sortKey: string; timeLabel: string; visit: ReVisitRow }
  | { kind: "PLAN"; dateKey: string; sortKey: string; timeLabel: string; plan: ReWorkPlanRow };

const unifiedAgenda = computed<AgendaItem[]>(() => {
  const list: AgendaItem[] = [];
  for (const v of visitRows.value) {
    const dt = String(v.scheduledStartAt || "").slice(0, 10) || store.workbenchFilter.activeDate;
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
  for (const p of planRows.value) {
    const dt = p.planDate || store.workbenchFilter.activeDate;
    const slot=workPlanSlot(p,dt);
    list.push({
      kind: "PLAN",
      dateKey: dt,
      sortKey: `${slot.sortAt}-P-${p.id}`,
      timeLabel: slot.label,
      plan: p
    });
  }
  return list.filter(item=>(page.value!=="tasks" || item.kind==="PLAN") && (page.value!=="schedule" || item.kind==="VISIT")
    && (!recordId.value || (item.kind==="PLAN" ? item.plan.id : item.visit.id)===recordId.value)).sort((a, b) => a.sortKey.localeCompare(b.sortKey));
});

function visitStatusLabel(status?: string) {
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

function visitStatusTagType(status?: string) {
  if (status === "COMPLETED") return "success";
  if (status && ["NO_SHOW","CANCELLED","CLIENT_CANCELLED"].includes(status)) return "danger";
  if (status === "RESCHEDULED") return "warning";
  return "primary";
}

const actionCenter = ref<ReWorkbenchActionCenter | null>(null);
const reminderRevision = ref(0);
const visitAutoPlan = reactive({
  enabled: true,
  planDate: localDay(new Date(Date.now() + 2 * 86400_000))
});

function notifyBadgesRefresh() {
  reminderRevision.value += 1;
  window.dispatchEvent(new CustomEvent("re-refresh-reminders"));
}

async function handleCompleteOverduePlan(planId: number) {
  await completeReWorkPlan(planId);
  ElMessage.success("逾期计划已完成");
  await loadAgenda();
  notifyBadgesRefresh();
}

async function handleCarryOverToTomorrow(planId: number) {
  await carryOverReWorkPlan(planId, tomorrowStr, "今日工作台顺延至明日处理");
  ElMessage.success(`已顺延至明日 (${tomorrowStr})`);
  await loadAgenda();
  notifyBadgesRefresh();
}

async function loadAgenda() {
  loading.value = true;
  scheduleError.value = "";
  try {
    const scope = store.workbenchFilter.viewScope === "TEAM" && canViewTeam.value ? "TEAM" : "MY";
    const [visits, plans, assigns, leaves, ac] = await Promise.all([
      listReVisitRange(rangeWindow.value.start, rangeWindow.value.end, scope),
      listReWorkPlans(rangeWindow.value.start, rangeWindow.value.end),
      listRePendingAssignments(),
      listReLeaveDelegations(),
      getReWorkbenchActionCenter().catch(() => null)
    ]);
    visitRows.value = visits;
    planRows.value = plans;
    pendingAssignments.value = assigns;
    delegations.value = leaves;
    actionCenter.value = ac;
    if (ac && ac.newlyGeneratedReminders > 0) {
      reminderRevision.value += 1;
    }
  } catch (err: any) {
    scheduleError.value = err?.response?.data?.message || err?.message || "日程加载失败";
  } finally {
    loading.value = false;
  }
}

async function loadRemindersAndConflicts() {
  notifError.value = "";
  try {
    const conflicts = await listReOfflineConflicts();
    offlineConflicts.value = conflicts.filter((c) => c.resolutionStatus === "CONFLICT_PENDING");
  } catch (err: any) {
    notifError.value = err?.response?.data?.message || err?.message || "离线冲突读取失败";
  }
}

async function showDelegateContact(visitId:number) {
  try { await ElMessageBox.alert(await revealReDelegateContact(visitId),"本场代班联系电话"); }
  catch (e:any) { if (e !== "close" && e !== "cancel") ElMessage.error(e?.response?.data?.message || "联系方式暂不可查"); }
}

function openVisitModal(oppId?: number, projectCode?: string, unitLabel?: string) {
  visitForm.opportunityId = oppId || store.selectedOpportunityId;
  visitForm.projectCode = projectCode || "";
  visitForm.unitLabel = unitLabel || "";
  visitForm.date = store.workbenchFilter.activeDate || todayStr;
  visitForm.time = "10:00";
  visitForm.durationMinutes = 60;
  visitForm.confirmedByCustomer = true;
  visitForm.purpose = "";
  visitDialogVisible.value = true;
}

async function submitVisit() {
  if (!visitForm.opportunityId) {
    ElMessage.warning("请选择约带看的客户");
    return;
  }
  const candidateTime = `${visitForm.date}T${visitForm.time}:00`;
  saving.value = true;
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
      ElMessage.success("带看预约已写入日程");
    } else {
      ElMessage.success("已记录待回复带看邀约");
    }
    visitDialogVisible.value = false;
    store.workbenchFilter.activeDate = visitForm.date;
    await loadAgenda();
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "约带看失败，请检查时段是否冲突");
  } finally {
    saving.value = false;
  }
}

function openRescheduleModal(visit: ReVisitRow) {
  rescheduleForm.visitId = visit.id;
  rescheduleForm.opportunityTitle = visit.opportunityTitle;
  rescheduleForm.projectCode = visit.projectCode || "-";
  rescheduleForm.originalTime = String(visit.scheduledStartAt || "").slice(0, 16).replace("T", " ");
  rescheduleForm.newDate = String(visit.scheduledStartAt || todayStr).slice(0, 10);
  rescheduleForm.newTime = String(visit.scheduledStartAt || "14:00").slice(11, 16) || "14:00";
  rescheduleForm.durationMinutes = 60;
  rescheduleForm.reason = "";
  rescheduleForm.conflictHint = "";
  rescheduleDialogVisible.value = true;
}

async function submitReschedule() {
  if (!rescheduleForm.reason.trim()) {
    ElMessage.warning("请填写改时间原因");
    return;
  }
  const newStartAt = `${rescheduleForm.newDate}T${rescheduleForm.newTime}:00`;
  const endDate = new Date(new Date(newStartAt).getTime() + rescheduleForm.durationMinutes * 60000);
  const pad = (n: number) => String(n).padStart(2, "0");
  const newEndAt = `${endDate.getFullYear()}-${pad(endDate.getMonth() + 1)}-${pad(endDate.getDate())}T${pad(endDate.getHours())}:${pad(endDate.getMinutes())}:00`;
  saving.value = true;
  rescheduleForm.conflictHint = "";
  try {
    await rescheduleReVisit(rescheduleForm.visitId, {
      newStartAt,
      newEndAt,
      reason: rescheduleForm.reason.trim()
    });
    ElMessage.success("带看时间已调整");
    rescheduleDialogVisible.value = false;
    store.workbenchFilter.activeDate = rescheduleForm.newDate;
    await loadAgenda();
  } catch (err: any) {
    rescheduleForm.conflictHint = err?.response?.data?.message || err?.message || "改期冲突或失败";
  } finally {
    saving.value = false;
  }
}

function openCompleteVisitModal(visit: ReVisitRow) {
  roomsReviewed.value=(visit.unitLabels||[]).map(unitLabel=>({unitLabel,decision:"",reason:"UNKNOWN"}));
  completeVisitForm.visitId = visit.id;
  completeVisitForm.opportunityTitle = visit.opportunityTitle;
  completeVisitForm.outcome = "COMPLETED";
  completeVisitForm.actualAttendeeCount = 2;
  completeVisitForm.feedbackText = "";
  completeVisitForm.nextPromise = "";
  completeVisitForm.cancelOrNoShowReason = "";
  completeVisitDialogVisible.value = true;
}

async function submitCompleteVisit() {
  saving.value = true;
  try {
    await completeReVisit(completeVisitForm.visitId, {
      outcome: completeVisitForm.outcome,
      actualAttendeeCount: completeVisitForm.outcome === "COMPLETED" ? completeVisitForm.actualAttendeeCount : 0,
      unitFeedbacks: completeVisitForm.feedbackText.trim() ? [completeVisitForm.feedbackText.trim()] : [],
      nextPromise: completeVisitForm.nextPromise.trim() || undefined,
      roomDecisions:completeVisitForm.outcome==="COMPLETED"?roomsReviewed.value.filter(p=>p.decision):[],
      cancelOrNoShowReason: completeVisitForm.cancelOrNoShowReason.trim() || undefined
    });
    if (completeVisitForm.outcome === "COMPLETED" && visitAutoPlan.enabled) {
      const nextTitle = completeVisitForm.nextPromise.trim() || `带看后回访跟进 · ${completeVisitForm.opportunityTitle}`;
      await createReWorkPlan({
        planDate: visitAutoPlan.planDate || localDay(new Date(Date.now() + 2 * 86400_000)),
        title: nextTitle,
        taskType: "FOLLOW_UP"
      }).catch(() => undefined);
    }
    ElMessage.success(
      completeVisitForm.outcome === "COMPLETED" && visitAutoPlan.enabled
        ? "带看结果已登记，并自动生成下次跟进计划与提醒"
        : "带看结果已登记"
    );
    completeVisitDialogVisible.value = false;
    await loadAgenda();
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "登记带看结果失败");
  } finally {
    saving.value = false;
  }
}

function openFollowUpModal(oppId?: number) {
  followUpForm.opportunityId = oppId || store.selectedOpportunityId;
  followUpForm.channel = "PHONE";
  followUpForm.quoteOrSummary = "";
  followUpForm.nextAction = "";
  followUpForm.nextDueDate = "";
  followUpForm.stageAfter = "";
  followUpForm.deferred = false;
  followUpForm.deferReason = "";
  followUpForm.showMore = false;
  followUpDialogVisible.value = true;
}

async function submitFollowUp() {
  if (!followUpForm.opportunityId || !followUpForm.quoteOrSummary.trim()) {
    ElMessage.warning("请选择客户并填写沟通结果");
    return;
  }
  saving.value = true;
  try {
    await addReFollowUp({
      opportunityId: followUpForm.opportunityId,
      channel: followUpForm.channel,
      quoteOrSummary: followUpForm.quoteOrSummary.trim(),
      nextAction: followUpForm.nextAction.trim() || undefined,
      nextDueAt: followUpForm.nextDueDate ? `${followUpForm.nextDueDate}T10:00:00` : undefined,
      stageAfter: followUpForm.stageAfter || undefined,
      intentLevel: followUpForm.intentLevel,
      effectiveComm: !followUpForm.deferred,
      deferred: followUpForm.deferred,
      deferReason: followUpForm.deferReason.trim() || undefined
    });
    ElMessage.success("跟进记录已保存");
    followUpDialogVisible.value = false;
    await Promise.all([store.ensureOpportunities(true), loadAgenda()]);
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "保存跟进失败");
  } finally {
    saving.value = false;
  }
}

function openPlanModal() {
  planForm.title = "";
  planForm.taskType = "PERSONAL";
  planForm.planDate = store.workbenchFilter.activeDate || todayStr;
  planForm.opportunityId = undefined;
  planTimingIssue.value="";Object.assign(planForm,{timed:false,startTime:"",endTime:""});
  planDialogVisible.value = true;
}

async function submitPlan() {
  if(saving.value)return;
  if (!planForm.title.trim()) {
    ElMessage.warning("请填写计划事项");
    return;
  }
  const timing=personalPlanTiming(planForm);
  if(!timing.ok){planTimingIssue.value=timing.issue;return;}
  planTimingIssue.value="";
  saving.value = true;
  try {
    await createReWorkPlan({
      ...timing.fields,
      title: planForm.title.trim(),
      taskType: planForm.taskType,
      planDate: planForm.planDate,
      opportunityId: planForm.opportunityId
    });
    planDialogVisible.value = false;
    store.workbenchFilter.activeDate = planForm.planDate;
    await loadAgenda();
    notifyBadgesRefresh();
    ElMessage.success("个人计划已添加");
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "创建失败");
  } finally {
    saving.value = false;
  }
}

async function handleCompletePlan(planId: number) {
  await completeReWorkPlan(planId, "已完成");
  ElMessage.success("已完成，误操作可点撤销");
  await loadAgenda();
  notifyBadgesRefresh();
}

async function handleReopenPlan(planId: number) {
  await reopenReWorkPlan(planId);
  ElMessage.info("已恢复为待办状态");
  await loadAgenda();
  notifyBadgesRefresh();
}

async function handleCarryOverTomorrow(plan: ReWorkPlanRow) {
  await carryOverReWorkPlan(plan.id, tomorrowStr, "顺延至明日办理");
  ElMessage.success("已顺延至明天");
  await loadAgenda();
  notifyBadgesRefresh();
}

const approverChoices = reactive<Record<number, number>>({});
async function reviewLeave(row:any, approved:boolean) {
  const delegate=approverChoices[row.id] || row.delegateUserId;
  try {
    await decideReLeave(row.id,approved,delegate);
    delegations.value=await listReLeaveDelegations();
    ElMessage.success(approved?"代班安排已生效":"已驳回申请");
  } catch (error:any) { ElMessage.error(error?.response?.data?.message || "办理失败"); }
}
async function openLeaveModal() {
  await store.ensureTeamUsers();
  leaveDialogVisible.value = true;
}

async function submitLeave() {
  if (!leaveForm.delegateUserId || !leaveForm.reason.trim()) {
    ElMessage.warning("请选择接手代班同事并填写请假原因");
    return;
  }
  saving.value = true;
  try {
    await submitReLeaveDelegation({
      startAt: leaveForm.startAt,
      endAt: leaveForm.endAt,
      reason: leaveForm.reason.trim(),
      delegateUserId: leaveForm.delegateUserId
    });
    ElMessage.success("申请已交给团队负责人，审批通过后生效");
    leaveDialogVisible.value = false;
    await loadAgenda();
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "提交代班失败");
  } finally {
    saving.value = false;
  }
}

async function handleAssignment(assignmentId: number, accept: boolean) {
  try {
    if (accept) await acceptReAssignment(assignmentId);
    else await rejectReAssignment(assignmentId, "当前负荷已满退回");
    ElMessage.success(accept ? "已接收分派客户" : "已退回分派");
    await Promise.all([loadAgenda(), store.ensureOpportunities(true)]);
    notifyBadgesRefresh();
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "处理派单失败");
  }
}

async function handleResolveConflict(conflictId: number, acceptLocal: boolean) {
  await resolveReOfflineConflict(conflictId, acceptLocal);
  ElMessage.success(acceptLocal ? "已标记采纳本地草稿" : "已保留服务端最新数据并放弃本地冲突草稿");
  await loadRemindersAndConflicts();
}

onMounted(async () => {
  if (handle.value) {
    store.workbenchFilter.calendarMode=page.value==="calendar" ? "WEEK":"DAY";
    const date=String(route?.query?.date || "");
    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) store.workbenchFilter.activeDate=date;
  }
  await Promise.all([showAgenda.value ? store.ensureOpportunities() : undefined,showAgenda.value ? store.ensureProjects() : undefined,
    showAgenda.value ? loadAgenda() : undefined,!handle.value ? loadRemindersAndConflicts() : undefined]);
  if (page.value==="leave") {
    await Promise.all([store.ensureTeamUsers(), listReLeaveDelegations().then((rows)=>{delegations.value=rows;})]);
  }
  const intent = store.consumeIntent("SCHEDULE_VISIT");
  const shareId = Number(route?.query?.shareId);
  const opportunityId = intent?.opportunityId || Number(route?.query?.opportunityId);
  if (hasManagementCapability.value) {
    getReCockpitOverview().then((ov) => { cockpitBrief.value = ov; }).catch(() => undefined);
  }
  if (intent || (page.value === "schedule" && shareId > 0 && opportunityId > 0)) {
    openVisitModal(opportunityId,intent?.projectCode,intent?.unitLabel);
    if (shareId > 0) {
      try {
        const shares = await listReShareGrants(opportunityId);
        const grant = shares.find((row) => row.id === shareId && !row.revoked);
        visitForm.purpose = revisitQuestions(grant?.memberFeedbackJson);
        visitForm.confirmedByCustomer = false;
      } catch { ElMessage.warning("家庭选房意见暂时无法读取，可手工填写本次要确认的问题"); }
    }
  }
});
</script>

<template>
  <div class="re-wb-root">
    <h2 v-if="handle">{{pageLabel}}</h2>
    <!-- 能力驱动的管理者经营简报条（仅具备团队/经营能力时动态呈现，严格遵循组织树隔离） -->
    <el-card v-if="hasManagementCapability && cockpitBrief && (!handle || page === 'today')" shadow="never" style="margin-bottom: 12px">
      <div class="re-wb-topbar" style="margin-bottom: 0">
        <div class="re-toolbar">
          <el-tag type="primary" effect="dark">{{ cockpitBrief.activeDeptName }}</el-tag>
          <span>当月签约：<strong>{{ formatExactMoney(cockpitBrief.kpis.signedGmv) }}</strong>（达成 {{ cockpitBrief.kpis.achievementPct }}%）</span>
          <span>带看：<strong>{{ cockpitBrief.kpis.periodVisits }}</strong></span>
          <el-tag v-if="cockpitBrief.kpis.overdueOpportunities > 0" type="danger" size="small">
            逾期预警 {{ cockpitBrief.kpis.overdueOpportunities }}
          </el-tag>
          <el-tag v-if="cockpitBrief.pendingActions.pendingQuotes + cockpitBrief.pendingActions.pendingLeaves + cockpitBrief.pendingActions.pendingCoops > 0" type="warning" size="small">
            待审批 {{ cockpitBrief.pendingActions.pendingQuotes + cockpitBrief.pendingActions.pendingLeaves + cockpitBrief.pendingActions.pendingCoops }}
          </el-tag>
        </div>
        <div class="re-toolbar">
          <el-button size="small" type="primary" plain @click="openCommandCenter">组织指挥台</el-button>
          <el-button v-if="canOpenScreen" size="small" type="success" plain @click="openExecutiveScreen">经营大屏</el-button>
        </div>
      </div>
    </el-card>
    <!-- 销售顾问 AI 赚钱行动流 + 秒回外挂 + 战前卡 + 实战对练 -->
    <ReAdvisorAiWorkbenchCard v-if="!handle || page === 'today'" @open-customer="(id) => emit('openCustomer', id)" />
    <div class="re-wb-topbar">
      <div v-if="showAgenda" class="re-toolbar">
        <el-radio-group v-if="canViewTeam" v-model="store.workbenchFilter.viewScope" size="small" @change="loadAgenda">
          <el-radio-button value="MY">我的工作</el-radio-button>
          <el-radio-button value="TEAM">团队工作</el-radio-button>
        </el-radio-group>
        <el-radio-group v-model="store.workbenchFilter.calendarMode" size="small" @change="loadAgenda">
          <el-radio-button value="DAY">按日</el-radio-button>
          <el-radio-button value="WEEK">完整周历</el-radio-button>
        </el-radio-group>
        <el-button-group>
          <el-button
            :type="store.workbenchFilter.activeDate === todayStr ? 'primary' : 'default'"
            @click="store.workbenchFilter.activeDate = todayStr; loadAgenda()"
          >
            今天
          </el-button>
          <el-button
            :type="store.workbenchFilter.activeDate === tomorrowStr ? 'primary' : 'default'"
            @click="store.workbenchFilter.activeDate = tomorrowStr; loadAgenda()"
          >
            明天
          </el-button>
        </el-button-group>
        <el-date-picker aria-label="查看哪一天的日程"
          v-model="store.workbenchFilter.activeDate"
          type="date"
          value-format="YYYY-MM-DD"
          :clearable="false"
          style="width: 140px"
          @change="loadAgenda"
        />
      </div>
      <div class="re-toolbar">
        <el-button v-if="!handle || page === 'today'" type="primary" @click="router.push('/apps/real_estate/customers/opportunities')">
          + 极速录客
        </el-button>
        <el-button v-if="!handle || page === 'today'" type="primary" plain @click="openFollowUpModal()">记跟进</el-button>
        <el-button v-if="!handle || page === 'today'" type="success" plain @click="router.push('/apps/real_estate/projects/inventory')">
          查销控算价
        </el-button>
        <el-button v-if="showAgenda && page !== 'tasks'" plain @click="openVisitModal()">约带看</el-button>
        <el-button v-if="showAgenda && page !== 'schedule'" plain @click="openPlanModal">加计划</el-button>
        <el-button v-if="showLeave" plain @click="openLeaveModal">请假代班</el-button>
      </div>
    </div>

    <!-- 历史逾期计划 & 逾期客户跟进 & 即将开始带看（自动置顶预警，杜绝计划“人间蒸发”） -->
    <el-card
      v-if="
        (!handle || page === 'today') &&
        actionCenter &&
        (actionCenter.overduePlans.length > 0 || actionCenter.overdueOpportunities.length > 0 || actionCenter.upcomingVisits.length > 0)
      "
      shadow="never"
      class="re-overdue-card"
      style="margin-bottom: 12px"
    >
      <template #header>
        <div class="re-card-header">
          <strong style="color: #b91c1c">
            需立即处理预警（逾期计划 {{ actionCenter.overduePlans.length }} · 逾期跟进 {{ actionCenter.overdueOpportunities.length }} · 临近带看 {{ actionCenter.upcomingVisits.length }}）
          </strong>
        </div>
      </template>
      <div v-for="up in actionCenter.upcomingVisits" :key="'up-' + up.id" class="re-overdue-row">
        <div>
          <el-tag type="warning" size="small" effect="dark" style="margin-right: 6px">临近带看</el-tag>
          <strong>{{ up.opportunityTitle }}</strong>
          <span class="re-muted" style="margin-left: 8px">{{ up.projectCode }} · {{ up.scheduledStartAt }}（{{ up.minutesUntilStart }} 分钟后）</span>
        </div>
        <el-button size="small" type="primary" link @click="emit('openCustomer', up.opportunityId)">查看客户</el-button>
      </div>
      <div v-for="op in actionCenter.overduePlans" :key="'op-' + op.id" class="re-overdue-row">
        <div>
          <el-tag type="danger" size="small" style="margin-right: 6px">逾期 {{ op.overdueDays }} 天</el-tag>
          <strong>{{ op.title }}</strong>
          <span class="re-muted" style="margin-left: 8px">原定 {{ op.planDate }}</span>
        </div>
        <div class="re-toolbar">
          <el-button size="small" type="success" link @click="handleCompleteOverduePlan(op.id)">完成</el-button>
          <el-button size="small" type="primary" link @click="handleCarryOverToTomorrow(op.id)">顺延至明日</el-button>
        </div>
      </div>
      <div v-for="oo in actionCenter.overdueOpportunities" :key="'oo-' + oo.id" class="re-overdue-row">
        <div>
          <el-tag type="danger" size="small" effect="dark" style="margin-right: 6px">逾期跟进</el-tag>
          <strong>{{ oo.title }}</strong>
          <span class="re-muted" style="margin-left: 8px">计划：{{ oo.nextAction }}（已超 {{ oo.overdueHours }} 小时）</span>
        </div>
        <div class="re-toolbar">
          <el-button size="small" type="primary" link @click="openFollowUpModal(oo.id)">立即记跟进</el-button>
          <el-button size="small" link @click="emit('openCustomer', oo.id)">打开档案</el-button>
        </div>
      </div>
    </el-card>

    <el-alert v-if="(!handle || page==='today') && (displayedAssignments.length > 0 || requestedAssignment)" type="info" :closable="false" style="margin-bottom: 12px">
      <template #title>
        {{ requestedAssignment ? "派单交接 #"+requestedAssignment : "待接收客户（"+displayedAssignments.length+"）" }}
      </template>
      <p v-if="requestedAssignment && !loading && !displayedAssignments.length">此单已不在你的待接收列表。</p>
      <div v-for="a in displayedAssignments" :key="a.id" class="re-assign-row">
        <span>机会 #{{ a.opportunityId }} · 原因：{{ a.reason || "团队派单" }}</span>
        <div class="re-toolbar">
          <el-button size="small" type="primary" @click="handleAssignment(a.id, true)">接收跟进</el-button>
          <el-button size="small" @click="handleAssignment(a.id, false)">退回</el-button>
        </div>
      </div>
    </el-alert>

    <el-row :gutter="16">
      <el-col v-if="showAgenda" :xs="24" :lg="showReminders ? 15 : 24">
        <el-card shadow="never">
          <template #header>
            <div class="re-card-header">
              <strong>
                {{ store.workbenchFilter.calendarMode === "WEEK" ? `${rangeWindow.start} 至 ${rangeWindow.end} 周排班` : `${store.workbenchFilter.activeDate} 日程安排` }}
                （{{ unifiedAgenda.length }} 项）
              </strong>
              <el-button size="small" :loading="loading" @click="loadAgenda">刷新</el-button>
            </div>
          </template>

          <el-alert v-if="scheduleError" :title="scheduleError" type="error" :closable="false" style="margin-bottom: 12px">
            <el-button link type="primary" @click="loadAgenda">重新加载</el-button>
          </el-alert>

          <div v-if="!loading && !scheduleError && unifiedAgenda.length === 0" class="re-empty-agenda">
            <p class="re-empty-title">{{ store.workbenchFilter.calendarMode==='WEEK'?'这一周':store.workbenchFilter.activeDate===todayStr?'今天':store.workbenchFilter.activeDate===tomorrowStr?'明天':'当天' }}还没有安排</p>
          </div>

          <div v-else class="re-agenda-list">
            <div v-for="item in unifiedAgenda" :key="item.sortKey" class="re-agenda-row">
              <template v-if="item.kind === 'VISIT'">
                <div class="re-agenda-main">
                  <span v-if="store.workbenchFilter.calendarMode === 'WEEK'" class="re-date-chip">{{ item.dateKey }}</span>
                  <span class="re-agenda-time">{{ item.timeLabel }}</span>
                  <el-button link type="primary" @click="emit('openCustomer', item.visit.opportunityId)">
                    <strong>{{ item.visit.opportunityTitle }}</strong>
                  </el-button>
                  <el-tag size="small" type="info">{{ item.visit.projectCode || "未定楼盘" }}</el-tag>
                  <el-tag size="small" :type="visitStatusTagType(item.visit.status)">
                    {{ visitStatusLabel(item.visit.status) }}
                  </el-tag>
                  <span v-if="store.workbenchFilter.viewScope === 'TEAM'" class="re-sub">顾问：{{ item.visit.ownerUserName }}</span>
                </div>
                <div class="re-agenda-actions">
                  <template v-if="item.visit.status === 'SCHEDULED'">
                    <el-button v-if="item.visit.delegateUserId && item.visit.delegateUserId===authStore.currentUser?.userId && authStore.hasPermission('biz_real_estate:phone')" size="small" @click="showDelegateContact(item.visit.id)">查看本场联系电话</el-button>
                    <el-button size="small" @click="openRescheduleModal(item.visit)">改时间</el-button>
                    <el-button size="small" type="primary" @click="openCompleteVisitModal(item.visit)">登记带看结果</el-button>
                  </template>
                  <el-button
                    v-else-if="['NO_SHOW','CANCELLED','CLIENT_CANCELLED'].includes(item.visit.status)"
                    size="small"
                    type="warning"
                    @click="openVisitModal(item.visit.opportunityId, item.visit.projectCode)"
                  >
                    再约一次
                  </el-button>
                  <el-button size="small" link type="primary" @click="openFollowUpModal(item.visit.opportunityId)">
                    记跟进
                  </el-button>
                </div>
              </template>

              <template v-else>
                <div class="re-agenda-main">
                  <span v-if="store.workbenchFilter.calendarMode === 'WEEK'" class="re-date-chip">{{ item.dateKey }}</span>
                  <span class="re-agenda-time">{{ item.timeLabel }}</span>
                  <strong>{{workPlanTitle(item.plan,item.plan.opportunityId ? agendaCustomers.get(item.plan.opportunityId) : undefined)}}</strong>
                  <el-tag size="small" :type="item.plan.status === 'DONE' ? 'success' : 'info'">
                    {{ item.plan.status === "DONE" ? "已完成" : "待办" }}
                  </el-tag>
                </div>
                <div class="re-agenda-actions">
                  <template v-if="item.plan.status === 'TODO'">
                    <el-button size="small" type="primary" @click="handleCompletePlan(item.plan.id)">完成</el-button>
                    <el-button size="small" @click="handleCarryOverTomorrow(item.plan)">顺延明天</el-button>
                  </template>
                  <el-button
                    v-else-if="item.plan.status === 'DONE' && !item.plan.relatedAppointmentId"
                    size="small"
                    link
                    type="warning"
                    @click="handleReopenPlan(item.plan.id)"
                  >
                    撤销完成
                  </el-button>
                </div>
              </template>
            </div>
          </div>
        </el-card>
      </el-col>

      <el-col v-if="showReminders || showLeave" :xs="24" :lg="showAgenda ? 9 : 24">
        <ReVisitorRadarCard v-if="showReminders && page !== 'notifications'" :limit="4" />
        <ReReminderInbox v-if="showReminders" :record-id="page==='notifications' ? recordId : undefined" :revision="reminderRevision" />
        <el-alert v-if="!handle && notifError" :title="notifError" type="error" :closable="false"><el-button link @click="loadRemindersAndConflicts">重新读取</el-button></el-alert>

        <el-card v-if="showLeave && (handle || delegations.length > 0)" shadow="never" style="margin-bottom: 12px">
          <template #header>
            <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px;">
              <strong>我的请假与临时代班状态</strong>
              <el-button type="primary" size="small" @click="openLeaveModal">+ 发起请假代班</el-button>
            </div>
          </template>
          <el-empty v-if="!delegations.length" description="当前没有请假代班申请">
            <el-button type="primary" plain size="small" @click="openLeaveModal">立即发起请假代班</el-button>
          </el-empty>
          <div v-for="d in delegations" :key="d.id" class="re-notif-item">
            <div>
              <span>接手人 #{{ d.delegateUserId }} · 至 {{ String(d.endAt || "").slice(0, 16).replace("T", " ") }}</span>
              <p class="re-sub">{{ d.reason }}</p>
            </div>
            <el-tag size="small">{{ ({EXPIRED:"已结束",APPROVED:"已批准",PENDING:"待负责人审批",REJECTED:"已驳回"} as Record<string,string>)[d.status] || d.status }}</el-tag>
            <div v-if="d.status==='PENDING' && d.applicantUserId!==authStore.currentUser?.userId && authStore.hasPermission('biz_real_estate:team')" class="re-toolbar">
              <el-select v-model="approverChoices[d.id]" clearable placeholder="可调整代班同事" style="width:165px">
                <el-option v-for="u in store.teamUsers" :key="u.id" :value="u.id" :label="u.nickname || u.username" />
              </el-select>
              <el-button size="small" type="primary" @click="reviewLeave(d,true)">批准并安排</el-button>
              <el-button size="small" @click="reviewLeave(d,false)">驳回</el-button>
            </div>
          </div>
        </el-card>

        <el-card v-if="!handle && offlineConflicts.length > 0" shadow="never">
          <template #header><strong>离线草稿同步冲突箱</strong></template>
          <div v-for="c in offlineConflicts" :key="c.id" class="re-conflict-card">
            <p><strong>{{ c.draftType }} #{{ c.targetId }}</strong> · {{ c.conflictReason }}</p>
            <p class="re-sub">{{ c.localPayloadJson }}</p>
            <div class="re-toolbar" style="margin-top: 6px">
              <el-button size="small" type="primary" @click="handleResolveConflict(c.id, true)">采纳本地编辑</el-button>
              <el-button size="small" @click="handleResolveConflict(c.id, false)">放弃并保留服务端</el-button>
            </div>
          </div>
        </el-card>
      </el-col>
    </el-row>

    <!-- 约带看 -->
    <el-dialog v-model="visitDialogVisible" title="约带看" width="560px" align-center>
      <el-form label-width="110px">
        <el-form-item label="客户" required>
          <el-select v-model="visitForm.opportunityId" filterable placeholder="选择客户" style="width: 100%">
            <el-option v-for="o in store.opportunities" :key="o.id" :label="`${o.opportunityCode} · ${o.title}`" :value="o.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="在售楼盘">
          <el-select v-model="visitForm.projectCode" filterable allow-create placeholder="选择楼盘" style="width: 100%">
            <el-option v-for="p in store.projects" :key="p.id" :label="p.projectName" :value="p.projectCode" />
          </el-select>
        </el-form-item>
        <el-form-item label="复看要点">
          <el-input v-model="visitForm.purpose" type="textarea" maxlength="256" placeholder="选填，记下这次带看要确认的问题" />
        </el-form-item>
        <el-form-item label="约看房号">
          <el-input v-model="visitForm.unitLabel" placeholder="选填，如 6#-1-1201" />
        </el-form-item>
        <el-form-item label="日期与时间" required>
          <div style="display: flex; gap: 8px; width: 100%">
            <el-date-picker v-model="visitForm.date" type="date" value-format="YYYY-MM-DD" style="flex: 1" />
            <el-time-select v-model="visitForm.time" start="08:00" step="00:30" end="21:00" style="width: 120px" />
            <el-input-number v-model="visitForm.durationMinutes" :min="30" :max="180" :step="30" style="width: 120px" />
          </div>
        </el-form-item>
        <el-form-item label="方式与确认">
          <div class="re-toolbar">
            <el-radio-group v-model="visitForm.visitKind">
              <el-radio value="ONSITE">现场带看</el-radio>
              <el-radio value="ONLINE_TOUR">线上看房</el-radio>
            </el-radio-group>
            <el-checkbox v-model="visitForm.confirmedByCustomer">客户已约好</el-checkbox>
          </div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="visitDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="submitVisit">保存带看</el-button>
      </template>
    </el-dialog>

    <!-- 改时间 -->
    <el-dialog v-model="rescheduleDialogVisible" title="修改带看时间" width="520px" align-center>
      <el-form label-width="108px">
        <el-form-item label="客户 / 楼盘">
          <span>{{ rescheduleForm.opportunityTitle }} · {{ rescheduleForm.projectCode }}</span>
        </el-form-item>
        <el-form-item label="原定时间">
          <span>{{ rescheduleForm.originalTime }}</span>
        </el-form-item>
        <el-form-item label="改后时间" required>
          <div style="display: flex; gap: 8px; width: 100%">
            <el-date-picker v-model="rescheduleForm.newDate" type="date" value-format="YYYY-MM-DD" style="flex: 1" />
            <el-time-select v-model="rescheduleForm.newTime" start="08:00" step="00:30" end="21:00" style="width: 120px" />
          </div>
        </el-form-item>
        <el-form-item label="改期原因" required>
          <el-input v-model="rescheduleForm.reason" placeholder="填写新时间原因" />
        </el-form-item>
        <el-alert v-if="rescheduleForm.conflictHint" :title="rescheduleForm.conflictHint" type="error" :closable="false" />
      </el-form>
      <template #footer>
        <el-button @click="rescheduleDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="submitReschedule">确认改期</el-button>
      </template>
    </el-dialog>

    <!-- 登记带看结果 -->
    <el-dialog v-model="completeVisitDialogVisible" title="登记带看结果" width="540px" align-center>
      <el-form label-width="108px">
        <el-form-item label="本次带看"><span>{{ completeVisitForm.opportunityTitle }}</span></el-form-item>
        <el-form-item label="到场情况">
          <el-radio-group v-model="completeVisitForm.outcome">
            <el-radio value="COMPLETED">实际到场</el-radio>
            <el-radio value="NO_SHOW">客户未到</el-radio>
            <el-radio value="CANCELLED">双方同意取消</el-radio>
            <el-radio value="CLIENT_CANCELLED">客户单方取消</el-radio>
          </el-radio-group>
        </el-form-item>
        <template v-if="completeVisitForm.outcome==='COMPLETED'"><el-form-item v-for="item in roomsReviewed" :key="item.unitLabel" :label="item.unitLabel">
          <el-select v-model="item.decision" clearable placeholder="本套房反馈" style="width:140px"><el-option label="感兴趣" value="INTERESTED"/><el-option label="考虑中" value="CONSIDERING"/><el-option label="改选其他房号" value="PASS"/></el-select>
          <el-select v-if="item.decision==='PASS'" v-model="item.reason" style="width:125px"><el-option v-for="(name,k) in {PRICE:'价格',LAYOUT:'户型',SURROUNDINGS:'周边环境',OTHER:'其他',UNKNOWN:'原因待核'}" :key="k" :label="name" :value="k"/></el-select></el-form-item></template>
        <el-form-item v-if="completeVisitForm.outcome === 'COMPLETED'" label="成员反馈">
          <el-input v-model="completeVisitForm.feedbackText" type="textarea" :rows="2" placeholder="记下客户或家人反馈" />
        </el-form-item>
        <el-form-item v-else label="原因说明">
          <el-input v-model="completeVisitForm.cancelOrNoShowReason" placeholder="说明原因，后续可点再约一次" />
        </el-form-item>
        <el-form-item label="下一步承诺">
          <el-input v-model="completeVisitForm.nextPromise" placeholder="如：周三前发对比清单与算价" />
        </el-form-item>
        <el-form-item v-if="completeVisitForm.outcome === 'COMPLETED'" label="自动跟进计划">
          <div class="re-toolbar">
            <el-switch v-model="visitAutoPlan.enabled" active-text="自动生成下次跟进计划与提醒" />
            <el-date-picker
              v-if="visitAutoPlan.enabled"
              v-model="visitAutoPlan.planDate"
              type="date"
              size="small"
              value-format="YYYY-MM-DD"
              :clearable="false"
              style="width: 140px"
            />
          </div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="completeVisitDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="submitCompleteVisit">保存结果</el-button>
      </template>
    </el-dialog>

    <!-- 记跟进 -->
    <el-dialog v-model="followUpDialogVisible" title="记跟进" width="560px" align-center>
      <el-form label-width="108px">
        <el-form-item label="客户" required>
          <el-select v-model="followUpForm.opportunityId" filterable placeholder="选择客户" style="width: 100%">
            <el-option v-for="o in store.opportunities" :key="o.id" :label="`${o.opportunityCode} · ${o.title}`" :value="o.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="联系方法">
          <el-radio-group v-model="followUpForm.channel">
            <el-radio value="PHONE">电话</el-radio>
            <el-radio value="WECHAT">微信</el-radio>
            <el-radio value="ONSITE">当面沟通</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="沟通结果" required>
          <el-input v-model="followUpForm.quoteOrSummary" type="textarea" :rows="3" placeholder="记录实际沟通结果" />
        </el-form-item>
        <el-form-item label="下次联系">
          <div style="display: flex; gap: 8px; width: 100%">
            <el-input v-model="followUpForm.nextAction" placeholder="待办事项（选填）" style="flex: 1" />
            <el-date-picker v-model="followUpForm.nextDueDate" type="date" value-format="YYYY-MM-DD" placeholder="下次日期" style="width: 145px" />
          </div>
        </el-form-item>
        <el-form-item>
          <el-button link type="primary" @click="followUpForm.showMore = !followUpForm.showMore">
            {{ followUpForm.showMore ? "收起更多选项" : "展开阶段 / 暂缓说明" }}
          </el-button>
        </el-form-item>
        <template v-if="followUpForm.showMore">
          <el-form-item label="推进阶段">
            <el-select v-model="followUpForm.stageAfter" clearable placeholder="保持原阶段" style="width: 100%">
              <el-option label="已联系" value="CONTACTED" />
              <el-option label="带看中" value="VISITING" />
              <el-option label="洽谈中" value="NEGOTIATING" />
            </el-select>
          </el-form-item>
          <el-form-item label="暂缓跟进">
            <div style="display: flex; gap: 8px; width: 100%; align-items: center">
              <el-switch v-model="followUpForm.deferred" />
              <el-input v-if="followUpForm.deferred" v-model="followUpForm.deferReason" placeholder="注明暂缓原因" style="flex: 1" />
            </div>
          </el-form-item>
        </template>
      </el-form>
      <template #footer>
        <el-button @click="followUpDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="submitFollowUp">保存跟进</el-button>
      </template>
    </el-dialog>

    <!-- 加个人计划 -->
    <el-dialog v-model="planDialogVisible" title="加个人计划" width="480px" align-center>
      <el-form label-width="98px">
        <el-form-item label="事项内容" required>
          <el-input v-model="planForm.title" placeholder="输入计划或回电事项" />
        </el-form-item>
        <el-form-item label="计划日期">
          <el-date-picker v-model="planForm.planDate" type="date" value-format="YYYY-MM-DD" style="width: 100%" />
        </el-form-item>
        <el-form-item label="计划时间">
          <div class="plan-time-modes" role="radiogroup" aria-label="计划时间">
            <label><input v-model="planForm.timed" type="radio" name="personal-time" :value="false" @change="planTimingIssue=''">不指定时间</label>
            <label><input v-model="planForm.timed" type="radio" name="personal-time" :value="true" @change="planTimingIssue=''">指定时间</label>
          </div>
        </el-form-item>
        <el-form-item v-if="planForm.timed" label="开始时间" for="personal-plan-start" required>
          <input id="personal-plan-start" v-model="planForm.startTime" class="plan-clock" type="time" aria-label="开始时间" aria-required="true" @input="planTimingIssue=''">
        </el-form-item>
        <el-form-item v-if="planForm.timed" label="结束时间" for="personal-plan-end">
          <input id="personal-plan-end" v-model="planForm.endTime" class="plan-clock" type="time" aria-label="结束时间（选填）" @input="planTimingIssue=''"><span class="plan-optional">选填</span>
        </el-form-item>
        <p v-if="planTimingIssue" role="alert" class="plan-time-error">{{planTimingIssue}}</p>
        <el-form-item label="关联客户">
          <el-select v-model="planForm.opportunityId" clearable filterable placeholder="可选" style="width: 100%">
            <el-option v-for="o in store.opportunities" :key="o.id" :label="`${o.opportunityCode} · ${o.title}`" :value="o.id" />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="planDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="submitPlan">添加计划</el-button>
      </template>
    </el-dialog>

    <!-- 请假代班 -->
    <el-dialog v-model="leaveDialogVisible" title="请假与临时带看代班" width="540px" align-center>
      <el-form label-width="112px">
        <el-form-item label="接手代班同事" required>
          <el-select v-if="store.teamUsers.length > 0" v-model="leaveForm.delegateUserId" filterable placeholder="选择同事姓名" style="width: 100%">
            <el-option v-for="u in store.teamUsers" :key="u.id" :label="u.nickname || u.username" :value="u.id" />
          </el-select>
          <el-input-number v-else v-model="leaveForm.delegateUserId" :min="1" placeholder="请输入代班同事用户ID" style="width: 100%" />
        </el-form-item>
        <el-form-item label="结束时间">
          <span>{{ leaveForm.endAt.replace("T", " ") }}（到期后自动收回代班权限）</span>
        </el-form-item>
        <el-form-item label="请假原因" required>
          <el-input v-model="leaveForm.reason" placeholder="填写交接说明" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="leaveDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="submitLeave">确认安排代班</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.re-wb-root {
  min-width: 0;
  max-width: 100%;
  overflow-x: hidden;
}

.re-wb-root :deep(.el-row) {
  margin-left: 0 !important;
  margin-right: 0 !important;
}

.re-wb-topbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 14px;
}

.re-toolbar {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
}

.re-assign-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: 6px;
  gap: 10px;
}

.re-card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}

.re-empty-agenda {
  text-align: center;
  padding: 36px 16px;
}

.re-empty-title {
  margin: 0 0 6px;
  font-size: 16px;
  font-weight: 600;
  color: #0f172a;
}

.re-empty-desc {
  margin: 0 0 14px;
  font-size: 13px;
  color: #64748b;
}

.re-agenda-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.re-agenda-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  padding: 12px;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  background: #f8fafc;
}

.re-agenda-main {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.re-date-chip {
  font-size: 12px;
  padding: 2px 6px;
  background: #e2e8f0;
  border-radius: 4px;
  color: #334155;
}

.re-agenda-time {
  font-weight: 600;
  color: #0f172a;
  min-width: 96px;
}

.re-agenda-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.re-notif-item {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  padding: 8px 0;
  border-bottom: 1px dashed #e2e8f0;
}

.re-conflict-card {
  padding: 10px;
  border: 1px solid #fecaca;
  background: #fef2f2;
  border-radius: 8px;
  margin-bottom: 8px;
}

.re-sub {
  margin: 4px 0 0;
  font-size: 12px;
  color: #64748b;
}

.re-overdue-card {
  border-color: #fecaca;
  background: #fffafb;
}

.re-overdue-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  padding: 8px 0;
  border-bottom: 1px dashed #fee2e2;
}

.re-overdue-row:last-child {
  border-bottom: none;
  padding-bottom: 0;
}

.plan-time-modes,.plan-time-modes label{display:flex;align-items:center;gap:8px}.plan-time-modes{gap:16px;flex-wrap:wrap}.plan-time-modes label{min-height:36px;cursor:pointer}.plan-time-modes input{accent-color:var(--el-color-primary)}.plan-clock{min-height:38px;border:1px solid var(--el-border-color);border-radius:4px;padding:0 10px;background:var(--el-bg-color);color:var(--el-text-color-primary);font:inherit}.plan-optional{margin-left:8px;color:var(--el-text-color-secondary)}.plan-time-error{color:var(--el-color-danger);margin:0 0 12px}
</style>
