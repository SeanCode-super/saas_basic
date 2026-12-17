<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { ArrowDown } from "@element-plus/icons-vue";
import { formatEnumLabel } from "@/utils/display-format";
import {entrySubmissionKey,originChannels,originLabel,type CandidateProject} from "../../../../../shared/real-estate/opportunity-entry";
import {readRecapFields} from "../../../../../shared/real-estate/recap";
import ReMoneyInput from "../ReMoneyInput.vue";
import RealEstateV13Panel from "../RealEstateV13Panel.vue";
import ReFollowUpHistory from "../ReFollowUpHistory.vue";
import ReVisitRecordingPanel from "../ReVisitRecordingPanel.vue";
import ReAiDealCopilotDrawer from "../ReAiDealCopilotDrawer.vue";
import ReAiProposalDialog from "../ReAiProposalDialog.vue";
import ReAiLeadExtractDialog from "../ReAiLeadExtractDialog.vue";
import ReTablePager from "../components/ReTablePager.vue";
import ReProjectFilingDialog from "./ReProjectFilingDialog.vue";
import {
  acceptReAssignment,
  addReFamilyMember,
  addReFollowUp,
  addRePreference,
  anonymizeReMember,
  assignReOpportunity,
  claimRePoolOpportunity,
  confirmReAiRecapDraft,
  createReOpportunity,
  dropReOpportunityToPool,
  listDemandPools,
  countPoolDemands, listReTeamUsers, createDemandPool, type ReTeamUser,
  findReDedupCandidates,
  generateReAiRecapDraft,
  getReOpportunityDetail,
  getReOpportunityTimeline,
  listReContributions,
  listReMergeHistories,
  listReOpportunities,
  listReOpportunitiesPaged,
  listReProjects,
  listRePendingAssignments,
  listRePoolOpportunities,
  listReAutoRecommendations,
  mergeReCustomers,
  rejectReAssignment,
  revealReMemberPhone,
  unmergeReHistory,
  updateReOpportunity,
  updateReVisibility,
  type ReAiRecapDraft,
  type ReAiLeadExtractResult,
  type ReDedupCandidate,
  type ReOpportunityCreateInput,
  type ReOpportunityDetail,
  type ReOpportunitySummary,
  type ReOpportunityTimelineEvent,
  type RePoolCard
} from "@/api/modules/real-estate";
import { useRouter } from "vue-router";
import { useAuthStore } from "@/stores/modules/auth";
import { useReWorkPage } from "../useReWorkPage";
import { useRealEstateStore } from "@/stores/modules/real-estate";
import ReCustomerCommPanel from "../components/ReCustomerCommPanel.vue";
import ReCustomerImportDialog from "../components/ReCustomerImportDialog.vue";
import ReBatchHandoverDialog from "../components/ReBatchHandoverDialog.vue";
import ReCustomerFullJourneyAiCard from "../components/ReCustomerFullJourneyAiCard.vue";

const emit = defineEmits<{
  (e: "goMatch", oppId: number): void;
  (e: "scheduleVisit", oppId: number): void;
  (e: "goTrade", oppId: number): void;
}>();

const store = useRealEstateStore();
const auth=useAuthStore();
const router=useRouter();
const {handle,page,pageLabel,recordId,route}=useReWorkPage();
const detailDefault=computed<"profile"|"members"|"followups"|"dedup"|"situation">(()=>page.value==="families"?"members":page.value==="dedup"?"dedup":page.value==="needs"?"situation":handle.value.startsWith("visits/")?"followups":"profile");
function openFromQueue(id:number) {
  if(!handle.value) return openDetail(id,detailDefault.value);
  if(recordId.value===id) return openDetail(id,detailDefault.value);
  return router.push({path:"/apps/real_estate/"+handle.value+"/"+id,query:route.query});
}
function closeDetail() {
  if(detailVisible.value) return;
  detailSequence++;
  if(recordId.value) void router.replace({path:"/apps/real_estate/"+handle.value,query:route.query});
}
watch(recordId, id => {if(id) void openDetail(id,detailDefault.value); else detailVisible.value=false;});


const loading = ref(false);
const saving = ref(false);
const oppError = ref("");

const rows = ref<ReOpportunitySummary[]>([]);
const poolRows = ref<RePoolCard[]>([]);
const pendingAssignments = ref<any[]>([]);
const mergeHistories = ref<any[]>([]);
const latestRecommendation = ref<any>();

const detailVisible = ref(false);
const filingDialogVisible = ref(false);
const detailTab = ref<"profile" | "timeline" | "workphone" | "members" | "followups" | "dedup" | "situation">("profile");
const timelineLoading = ref(false);
const timelineEvents = ref<ReOpportunityTimelineEvent[]>([]);
const timelineFilter = ref<"ALL" | "VISIT" | "FOLLOWUP" | "DISPATCH" | "ORDER">("ALL");
const recordingCollapse = ref<string[]>([]);

const filteredTimelineEvents = computed(() => {
  if (timelineFilter.value === "ALL") return timelineEvents.value;
  if (timelineFilter.value === "DISPATCH") {
    return timelineEvents.value.filter((e) => ["CREATE", "DISPATCH", "REASSIGN"].includes(e.eventType));
  }
  return timelineEvents.value.filter((e) => e.eventType === timelineFilter.value);
});

async function loadTimeline(oppId: number) {
  timelineLoading.value = true;
  try {
    timelineEvents.value = await getReOpportunityTimeline(oppId);
  } catch {
    timelineEvents.value = [];
  } finally {
    timelineLoading.value = false;
  }
}

function timelineBadgeType(t?: string): "primary" | "success" | "warning" | "danger" | "info" {
  if (t === "success" || t === "warning" || t === "danger" || t === "info") return t;
  return "primary";
}

function requirementLevelLabel(level?: string): string {
  switch (level) {
    case "REQUIRED":
      return "必须满足";
    case "PREFERRED":
      return "优先考虑";
    case "EXCLUDED":
      return "明确排除";
    default:
      return level || "-";
  }
}
const aiCopilotVisible = ref(false);
const aiCopilotOppId = ref<number | null>(null);
const aiCopilotOppTitle = ref("");
const aiProposalVisible = ref(false);
const aiProposalOppId = ref<number | null>(null);
const aiProposalOppTitle = ref("");
function openAiCopilot(id: number, title?: string) {
  aiCopilotOppId.value = id;
  aiCopilotOppTitle.value = title || "";
  aiCopilotVisible.value = true;
}
function openAiProposal(id: number, title?: string) {
  aiProposalOppId.value = id;
  aiProposalOppTitle.value = title || "";
  aiProposalVisible.value = true;
}
const createVisible = ref(false);
const customerImportVisible = ref(false);
const batchHandoverVisible = ref(false);
const familyOptions = ref<ReOpportunitySummary[]>([]);
const existingFamilyId = ref<number>();

const assignDialogVisible = ref(false);
const dropDialogVisible = ref(false);
const followUpDialogVisible = ref(false);

const detail = ref<ReOpportunityDetail | null>(null);
const detailRevision = ref(0);
const detailContributions = ref<any[]>([]);
const revealedPhones = ref<Record<number, string>>({});

// 客户编辑表单（真实调 PUT /opportunities/{id}）
const editForm = reactive({
  title: "",
  purpose: "IMPROVE",
  paymentMethod: "MORTGAGE",
  budgetMin: undefined as number | undefined,
  budgetMax: undefined as number | undefined,
  intentLevel: 3,
  stage: "NEW",
  oldHomeSaleDependent: false,
  oldHomeNotes: "",
  nextAction: ""
});

// 查重与合拆状态
const dedupMobileInput = ref("");
const dedupSearchResults = ref<ReDedupCandidate[]>([]);
const unmergeReason = ref("");

// AI口述复盘
const aiTranscript = ref("");
const aiDraft = ref<ReAiRecapDraft | null>(null);
const aiEditedSummary = ref("");
const recapFields=computed(()=>readRecapFields(aiDraft.value?.extractedJson));
const selectedNeeds=ref<string[]>([]),recapNextAction=ref("");
const recapDueAt = ref("");

// 新建机会表单
const createForm = reactive<ReOpportunityCreateInput>({
  customerSalutation: "",
  customerFullName: "",
  customerMobile: "",
  preferredChannel: undefined,
  contactWindow: undefined,
  title: "",
  sourceType: "UNKNOWN",
  originalSource: "",
  visibilityScope: "PUBLIC",
  purpose: undefined,
  paymentMethod: undefined,
  budgetMin: undefined,
  budgetMax: undefined,
  oldHomeSaleDependent: false,
  oldHomeNotes: "",
  nextAction: "",
  familyMembers: [],
  candidateProjects: [],
  preferences: []
});
const primaryContactConsent = ref(false);
const projectChoices = ref<CandidateProject[]>([]), chosenProjects=ref<CandidateProject[]>([]);
let projectSearch=0;
async function findProjects(keyword:string){
  const ticket=++projectSearch;
  try{const result=await listReProjects(false,{keyword,size:50});if(ticket===projectSearch)projectChoices.value=result;}
  catch{if(ticket===projectSearch)ElMessage.error("无法读取意向楼盘，可稍后补录");}
}
watch(createVisible,opened=>{if(opened)void findProjects("");});
let nextEntryKey=entrySubmissionKey();
const hardNeeds = reactive({ bedrooms: "", product: "", minArea: "", maxArea: "" });
const createMembers=ref([{salutation:"",preference:""}]);

// 详情内补充成员 / 诉求表单
const newMemberForm = reactive({
  salutation: "",
  mobile: "",
  roles: [] as string[],
  preferredChannel: "",
  contactWindow: "",
  dndEnabled: false, contactConsent: false
});
const newPrefForm = reactive({
  proposerLabel: "全家共同",
  isJointRequirement: true,
  category: "LAYOUT",
  requirementLevel: "REQUIRED",
  sourceKind: "DIRECT_QUOTE",
  content: ""
});

// 结构化跟进弹窗表单
const followUpForm = reactive({
  channel: "PHONE",
  effectiveComm: true,
  intentLevel: 4,
  stageAfter: "",
  quoteOrSummary: "",
  interestsAndObjections: "",
  nextAction: "",
  nextDueAt: "",
  deferred: false,
  deferReason: ""
});

// 符合人类操作习惯的渐进展开与一句话速记辅助
const createExtraOpen = ref<string[]>([]);
const followUpExtraOpen = ref<string[]>([]);
const quickFollowUpText = ref("");
const aiLeadExtractVisible = ref(false);

function handleApplyAiLead(ext: ReAiLeadExtractResult) {
  createForm.customerSalutation = ext.customerSalutation || "";
  createForm.customerMobile = ext.customerMobile || "";
  createForm.title = ext.suggestedTitle || "";
  createForm.sourceType = "SELF_DEVELOPED";
  createForm.originalSource = ext.originalSource || "微信私域自拓";
  createForm.purpose = ext.purpose || undefined;
  createForm.paymentMethod = ext.paymentMethod || undefined;
  createForm.budgetMin = ext.budgetMin || undefined;
  createForm.budgetMax = ext.budgetMax || undefined;
  createForm.nextAction = ext.suggestedNextAction || "";
  hardNeeds.bedrooms = ext.bedrooms || "";
  hardNeeds.minArea = ext.minArea ? String(ext.minArea) : "";
  hardNeeds.maxArea = ext.maxArea ? String(ext.maxArea) : "";
  if (ext.familyMembers?.length) {
    createMembers.value = ext.familyMembers.map((m) => ({
      salutation: m.salutation,
      preference: m.preference
    }));
  }
  if (ext.matchedProjects?.length) {
    chosenProjects.value = ext.matchedProjects.map((p) => ({
      id: p.projectId,
      projectCode: p.projectCode,
      projectName: p.projectName
    }));
  }
  primaryContactConsent.value = Boolean(ext.customerMobile);
  createExtraOpen.value = ["budget", "needs"];
  createVisible.value = true;
  ElMessage.success("AI 提取信息已自动填入登记表，核对无误即可保存！");
}

const detailStageStep = computed(() => {
  const st = detail.value?.stage || "NEW";
  if (st === "SIGNED") return 5;
  if (st === "SUBSCRIBED") return 4;
  if (st === "NEGOTIATING" || st === "HOLDING" || st === "QUOTED") return 3;
  if (st === "VISITED" || st === "VISIT_SCHEDULED") return 2;
  if (st === "CONTACTED" || st === "FOLLOWING") return 1;
  return 0;
});

function formatLocalIsoDateTime(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`;
}

function setQuickFollowUpDue(kind: "tomorrow" | "3days" | "saturday" | "nextMonday") {
  const now = new Date();
  const target = new Date(now);
  if (kind === "tomorrow") {
    target.setDate(now.getDate() + 1);
    target.setHours(10, 0, 0, 0);
  } else if (kind === "3days") {
    target.setDate(now.getDate() + 3);
    target.setHours(10, 0, 0, 0);
  } else if (kind === "saturday") {
    const diff = (6 - now.getDay() + 7) % 7 || 7;
    target.setDate(now.getDate() + diff);
    target.setHours(14, 0, 0, 0);
  } else {
    const diff = (1 - now.getDay() + 7) % 7 || 7;
    target.setDate(now.getDate() + diff);
    target.setHours(10, 0, 0, 0);
  }
  followUpForm.nextDueAt = formatLocalIsoDateTime(target);
}

function applyQuickFollowUp() {
  const raw = quickFollowUpText.value.trim();
  if (!raw) return;
  followUpForm.quoteOrSummary = raw;
  if (/微信|发了|语音|朋友圈/.test(raw)) followUpForm.channel = "WECHAT";
  else if (/案场|到访|面谈|现场|看房|复看/.test(raw)) followUpForm.channel = "IN_PERSON";
  else followUpForm.channel = "PHONE";

  followUpForm.effectiveComm = !/未接|挂断|关机|空号|拒接|没接/.test(raw);
  const objectionMatch = raw.match(/(嫌|顾虑|担心|纠结|预算|首付|总价|楼层|朝向|学区|价格)[^，。,.！!]{0,18}/);
  if (objectionMatch) {
    followUpForm.interestsAndObjections = objectionMatch[0];
  }
  if (/明天/.test(raw)) setQuickFollowUpDue("tomorrow");
  else if (/周六|周末/.test(raw)) setQuickFollowUpDue("saturday");
  else if (/下周/.test(raw)) setQuickFollowUpDue("nextMonday");
  else if (!followUpForm.nextDueAt) setQuickFollowUpDue("3days");

  if (!followUpForm.nextAction) {
    if (/复看|带看|看房/.test(raw)) followUpForm.nextAction = "安排客户复看并准备对比报价单";
    else if (/报价|价格|总价|首付|贷款/.test(raw)) followUpForm.nextAction = "发送置业报价单与月供测算方案";
    else followUpForm.nextAction = "按约定时间回访跟进客户决策进度";
  }
  ElMessage.success("已智能拆解并自动填充表单，核对后点击保存即可");
}

const assignForm = reactive({ toUserId: undefined as number | undefined, transferMode: "ASSIGN", reason: "" });
const dropReason = ref("");
const poolChoices = ref<PoolChoice[]>([]);
const dropPool = ref<number>();
const teamChoices = ref<ReTeamUser[]>([]);
const poolPage = ref(1), poolSize = ref(20), poolTotal = ref(0);
const oppPage = ref(1), oppSize = ref(20), oppTotal = ref(0);
const oppCounts = reactive({ all: 0, company: 0, self: 0, overdue: 0 });
const newPoolName = ref("");
async function addStorePool() {
  if(!newPoolName.value.trim())return;
  try {
    await createDemandPool(newPoolName.value.trim());
    newPoolName.value="";
    ElMessage.success("已建立门店公海");
    await loadOpportunities();
  } catch(error:any){ElMessage.error(error.message || "建池失败");}
}
const dropNotes = ref("");
const delegate = ref<number>();
const dropError = ref("");
const dropTargetOpp = ref<{ id: number; title?: string; opportunityCode?: string } | null>(null);
const DROP_REASON_PRESETS = ["客户暂缓购置", "预算/区域不符", "多次未接通", "主动释放公海"];
import { demandHandover, type PoolChoice } from "../../../../../shared/real-estate/crm";

async function openDrop(target?: { id: number; title?: string; opportunityCode?: string }) {
  dropTargetOpp.value = target || (detail.value ? { id: detail.value.id, title: detail.value.title, opportunityCode: detail.value.opportunityCode } : null);
  if (!dropTargetOpp.value) return;
  dropReason.value = dropNotes.value = dropError.value = "";
  delegate.value = dropPool.value = undefined;
  poolChoices.value = [];
  teamChoices.value = [];
  dropDialogVisible.value = true;
  void listReTeamUsers().then(rows=>{teamChoices.value=rows;}).catch(()=>{});
  try {
    poolChoices.value = await listDemandPools();
    if (poolChoices.value.length >= 1) dropPool.value = poolChoices.value[0].id;
    if (!poolChoices.value.length) dropError.value = "当前岗位没有可投送的公海，请联系门店管理员";
  } catch (error: any) { dropError.value = error.message || "无法读取目标公海"; }
}

const STAGE_OPTIONS = [
  { label: "新建待联系", value: "NEW" },
  { label: "已建联沟通", value: "CONTACTED" },
  { label: "带看中", value: "VISITING" },
  { label: "锁房/认购意向", value: "INTENT" },
  { label: "已认购", value: "SUBSCRIBED" },
  { label: "已签约", value: "SIGNED" },
  { label: "暂缓", value: "PAUSED" }
];

const followUpStageOptions = [
  { label: "新建待联系", value: "NEW" }, { label: "已联系", value: "CONTACTED" },
  { label: "带看中", value: "VISITING" }, { label: "洽谈中", value: "NEGOTIATING" },
  { label: "暂缓", value: "DEFERRED" }, { label: "已结束", value: "LOST" }
];

function stageLabel(stage?: string) {
  return STAGE_OPTIONS.find((s) => s.value === stage)?.label || followUpStageOptions.find(s => s.value === stage)?.label || stage || "-";
}

function selectOpportunity(row: ReOpportunitySummary) {
  store.selectedOpportunityId = row.id;
  if(handle.value) void openFromQueue(row.id);
}

const currentPoolCount = computed(() => poolTotal.value);

async function loadOpportunities() {
  loading.value = true;
  oppError.value = "";
  try {
    const [pagedRes, poolRes, pendingRes] = await Promise.all([
      listReOpportunitiesPaged({
        keyword: store.oppFilter.keyword.trim() || undefined,
        stage: store.oppFilter.stage || undefined,
        resourceType: resourceTab.value,
        page: oppPage.value,
        size: oppSize.value
      }),
      (!handle.value || page.value==="pool") && auth.hasPermission("biz_real_estate:pool")
        ? listRePoolOpportunities(undefined, poolPage.value, poolSize.value)
        : [],
      (!handle.value || page.value==="pool") && auth.hasPermission("biz_real_estate:pool")
        ? listRePendingAssignments()
        : []
    ]);
    rows.value = pagedRes.items || [];
    oppTotal.value = pagedRes.total ?? rows.value.length;
    oppCounts.all = pagedRes.allCount ?? rows.value.length;
    oppCounts.company = pagedRes.companyCount ?? 0;
    oppCounts.self = pagedRes.selfCount ?? 0;
    oppCounts.overdue = pagedRes.overdueCount ?? 0;
    poolRows.value = poolRes;
    if((!handle.value || page.value==="pool") && auth.hasPermission("biz_real_estate:pool"))poolTotal.value=await countPoolDemands();
    pendingAssignments.value = route?.query?.assignmentId ? pendingRes.filter(p=>p.id===Number(route.query.assignmentId)) : pendingRes;
    store.opportunities = rows.value;
  } catch (err: any) {
    oppError.value = err?.response?.data?.message || err?.message || "加载客户列表失败";
  } finally {
    loading.value = false;
  }
}

function syncEditForm(d: ReOpportunityDetail) {
  editForm.title = d.title || "";
  editForm.purpose = d.purpose || "SELF_USE";
  editForm.paymentMethod = d.paymentMethod || "MORTGAGE";
  editForm.budgetMin = d.budgetMin;
  editForm.budgetMax = d.budgetMax;
  editForm.intentLevel = d.intentLevel || 3;
  editForm.stage = d.stage || "NEW";
  editForm.oldHomeSaleDependent = Boolean(d.oldHomeSaleDependent);
  editForm.oldHomeNotes = d.oldHomeNotes || "";
  editForm.nextAction = d.nextAction || "";
}

let detailSequence = 0;
async function openDetail(id: number, defaultTab: "profile" | "timeline" | "workphone" | "members" | "followups" | "dedup" | "situation" = "profile") {
  const sequence = ++detailSequence;
  if (detail.value?.id !== id) {
    detail.value = null;
    followUpDialogVisible.value = false;
    aiDraft.value = null;
    aiTranscript.value = "";
    aiEditedSummary.value = "";
    timelineEvents.value = [];
  }
  detailVisible.value = true;
  detailTab.value = defaultTab;
  timelineFilter.value = "ALL";
  void loadTimeline(id);
  store.selectedOpportunityId = id;
  revealedPhones.value = {};
  latestRecommendation.value = undefined;
  try {
    const [d, contrib, merges] = await Promise.all([
      getReOpportunityDetail(id),
      listReContributions(id).catch(() => []),
      listReMergeHistories().catch(() => []),
      auth.hasPermission("biz_real_estate:assign") ? store.ensureTeamUsers() : []
    ]);
    if (sequence !== detailSequence) return;
    detail.value = d;
    syncEditForm(d);
    detailRevision.value++;
    detailContributions.value = contrib;
    if (!d.summaryRestricted) {
      const [latest] = await listReAutoRecommendations(id);
      if (sequence !== detailSequence) return;
      latestRecommendation.value = latest;
    }
    mergeHistories.value = merges;
  } catch (err: any) {
    if(sequence===detailSequence) ElMessage.error(err?.response?.data?.message || err?.message || "读取客户详情失败");
  }
}

async function saveDetailEdits() {
  if (!detail.value || !editForm.title.trim()) {
    ElMessage.warning("客户计划标题不能为空");
    return;
  }
  saving.value = true;
  const generation = detailSequence;
  try {
    const updated = await updateReOpportunity(detail.value.id, {
      title: editForm.title.trim(),
      purpose: editForm.purpose,
      paymentMethod: editForm.paymentMethod,
      budgetMin: editForm.budgetMin,
      budgetMax: editForm.budgetMax,
      intentLevel: editForm.intentLevel,
      stage: editForm.stage,
      oldHomeSaleDependent: editForm.oldHomeSaleDependent,
      oldHomeNotes: editForm.oldHomeNotes.trim() || undefined,
      nextAction: editForm.nextAction.trim() || undefined,
      expectedVersion: detail.value.version
    });
    if (generation !== detailSequence) return;
    detail.value = updated;
    syncEditForm(updated);
    ElMessage.success("客户需求与档案已更新保存");
    await loadOpportunities();
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "保存失败");
  } finally {
    saving.value = false;
  }
}

async function submitCreate() {
  if (!createForm.customerSalutation.trim()) {
    ElMessage.warning("请填写客户称呼");
    return;
  }
  saving.value = true;
  try {
    const familyRows=createMembers.value.filter(m=>m.salutation.trim());
    if(createMembers.value.some(m=>m.preference.trim() && !m.salutation.trim())){ElMessage.warning("请填写提出该需求的家庭成员称呼");return;}
    const extraMembers=familyRows.map(m=>({salutation:m.salutation.trim(),isPrimaryContact:false}));
    const extraPrefs=familyRows.flatMap((m,index)=>m.preference.trim()?[{proposerMemberIndex:index+1,proposerLabel:m.salutation.trim(),category:"CUSTOM",requirementLevel:"PREFERRED",content:m.preference.trim()}]:[]);
    const payload:ReOpportunityCreateInput={
        ...createForm,
        existingCustomerId: Number(route.query.customerId) || undefined,
        existingFamilyId: existingFamilyId.value,
        customerSalutation: createForm.customerSalutation.trim(),
        customerMobile: createForm.customerMobile?.trim() || undefined,
        title: createForm.title.trim() || createForm.customerSalutation.trim() + "购房计划",
        familyMembers: [
          {
            salutation: createForm.customerSalutation.trim(),
            fullName: createForm.customerFullName?.trim() || undefined,
            mobile: createForm.customerMobile?.trim() || undefined,
            preferredChannel: createForm.preferredChannel,
            contactWindow: createForm.contactWindow,
            isPrimaryContact: true, contactConsentMethod: primaryContactConsent.value ? "ORAL_CONFIRMED" : undefined
          },
          ...extraMembers
        ],
        candidateProjects: chosenProjects.value.map(({projectCode,projectName})=>({projectCode,projectName})),
        preferences: [...extraPrefs, ...Object.entries({ BEDROOMS: hardNeeds.bedrooms, PRODUCT_TYPE: hardNeeds.product, AREA_MIN: hardNeeds.minArea, AREA_MAX: hardNeeds.maxArea })
          .filter(([, text]) => String(text).trim()).map(([category, text]) => ({ category, content: String(text).trim(), sourceKind: "CONFIRMED",
            requirementLevel: "REQUIRED", proposerLabel: "家庭", isJointRequirement: true, confirmedJoint: true }))]
      };
    const created=await createReOpportunity(payload,nextEntryKey(payload));
    nextEntryKey=entrySubmissionKey();
    ElMessage.success("客户建档成功");
    createVisible.value = false;
    createForm.customerSalutation = "";
    createForm.customerMobile = "";
    primaryContactConsent.value = false;
    createForm.title = "";
    createForm.budgetMin = undefined;
    createForm.budgetMax = undefined;
    Object.assign(hardNeeds, { bedrooms: "", product: "", minArea: "", maxArea: "" });
    chosenProjects.value=[];createMembers.value=[{salutation:"",preference:""}];
    createForm.sourceType="UNKNOWN";createForm.originalSource="";
    if (payload.existingCustomerId) {
      await router.replace({path:"/crm/customer",query:{pool:route.query.pool,search:route.query.search,level:route.query.level,customerPage:route.query.customerPage,customerId:payload.existingCustomerId,opportunityId:created.id}});
      return;
    }
    await loadOpportunities();
    await openDetail(created.id, "profile");
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "建档失败");
  } finally {
    saving.value = false;
  }
}

async function handleToggleVisibility(nextScope: "PUBLIC" | "SUMMARY_ONLY") {
  if (!detail.value) return;
  const generation = detailSequence;
  const updated = await updateReVisibility(detail.value.id, nextScope, detail.value.version);
  if (generation !== detailSequence) return;
  detail.value = updated;
  ElMessage.success(`已切换为${nextScope === "SUMMARY_ONLY" ? "仅摘要可见" : "公开详情"}`);
  await loadOpportunities();
}

async function handleRevealPhone(memberId: number) {
  try {
    const res = await revealReMemberPhone(memberId);
    revealedPhones.value = { ...revealedPhones.value, [memberId]: res.mobile };
  } catch(error: any) {
    const reason=error?.response?.data;
    if (reason?.code!=="PLAIN_PHONE_RATE_LIMIT_EXCEEDED" && !String(reason?.message || error?.message).includes("身份验证器核验")) throw error;
    const input=await ElMessageBox.prompt("请输入身份验证器当前显示的六位验证码","核验本次查号",{inputType:"password",inputPattern:/^\d{6}$/,inputErrorMessage:"请输入六位数字"}).catch(()=>null);
    if (input) revealedPhones.value = {...revealedPhones.value,[memberId]:(await revealReMemberPhone(memberId,input.value)).mobile};
  }
}

async function handleAnonymizeMember(memberId: number) {
  const { value: reason } = await ElMessageBox.prompt("请输入隐私脱敏依据：", "撤回同意并脱敏", {
    inputValue: "客户要求取消联系并做匿名化处理"
  });
  await anonymizeReMember(memberId, reason || "客户要求脱敏");
  ElMessage.success("该成员联系方式已匿名化脱敏");
  if (detail.value) await openDetail(detail.value.id, "members");
}

async function submitNewMember() {
  if (!detail.value || !newMemberForm.salutation.trim()) {
    ElMessage.warning("请填写成员称谓");
    return;
  }
  const generation = detailSequence;
  const updated = await addReFamilyMember(detail.value.id, {
    salutation: newMemberForm.salutation.trim(),
    mobile: newMemberForm.mobile.trim() || undefined,
    roles: newMemberForm.roles,
    preferredChannel: newMemberForm.preferredChannel || undefined,
    contactWindow: newMemberForm.contactWindow.trim() || undefined,
    contactConsentMethod: newMemberForm.contactConsent ? "ORAL_CONFIRMED" : undefined,
    dndEnabled: newMemberForm.dndEnabled
  });
  if (generation !== detailSequence) return;
  detail.value = updated;
  newMemberForm.salutation = "";
  newMemberForm.mobile = "";
  newMemberForm.roles=[];newMemberForm.preferredChannel="";newMemberForm.contactWindow="";
  newMemberForm.dndEnabled = false;
  newMemberForm.contactConsent = false;
  ElMessage.success("家庭成员已补充");
}

async function submitNewPreference() {
  if (!detail.value || !newPrefForm.content.trim()) {
    ElMessage.warning("请填写诉求描述");
    return;
  }
  const generation = detailSequence;
  const updated = await addRePreference(detail.value.id, {
    proposerLabel: newPrefForm.proposerLabel,
    isJointRequirement: newPrefForm.isJointRequirement,
    category: newPrefForm.category,
    requirementLevel: newPrefForm.requirementLevel,
    sourceKind: newPrefForm.sourceKind,
    content: newPrefForm.content.trim()
  });
  if (generation !== detailSequence) return;
  detail.value = updated;
  newPrefForm.content = "";
  ElMessage.success("购房诉求已登记");
}

function openFollowUpModal() {
  followUpForm.channel = "PHONE";
  followUpForm.effectiveComm = true;
  followUpForm.intentLevel = detail.value?.intentLevel || 4;
  followUpForm.stageAfter = "";
  followUpForm.quoteOrSummary = "";
  followUpForm.interestsAndObjections = "";
  followUpForm.nextAction = "";
  followUpForm.nextDueAt = "";
  followUpForm.deferred = false;
  followUpForm.deferReason = "";
  followUpDialogVisible.value = true;
}

async function submitFollowUp() {
  if (!detail.value || !followUpForm.quoteOrSummary.trim()) {
    ElMessage.warning("请填写本次沟通总结");
    return;
  }
  const opportunityId=detail.value.id;
  const generation=detailSequence;
  await addReFollowUp({
    opportunityId,
    channel: followUpForm.channel,
    quoteOrSummary: followUpForm.quoteOrSummary.trim(),
    interestsAndObjections: followUpForm.interestsAndObjections.trim() || undefined,
    stageAfter: followUpForm.stageAfter || undefined,
    intentLevel: followUpForm.intentLevel,
    effectiveComm: followUpForm.effectiveComm,
    nextAction: followUpForm.deferred ? undefined : followUpForm.nextAction.trim() || undefined,
    nextDueAt: followUpForm.deferred ? undefined : followUpForm.nextDueAt || undefined,
    deferred: followUpForm.deferred,
    deferReason: followUpForm.deferred ? followUpForm.deferReason.trim() || "暂缓等待客户决定" : undefined
  });
  if(generation!==detailSequence || detail.value?.id!==opportunityId) return;
  ElMessage.success("跟进记录已保存");
  followUpDialogVisible.value = false;
  await openDetail(detail.value.id, "followups");
  await loadOpportunities();
}

async function submitAssign() {
  if (!detail.value || !assignForm.toUserId) {
    ElMessage.warning("请选择接收同事");
    return;
  }
  await assignReOpportunity(detail.value.id, {
    toUserId: assignForm.toUserId,
    transferMode: assignForm.transferMode,
    reason: assignForm.reason
  });
  ElMessage.success("分派/交接请求已发出");
  assignDialogVisible.value = false;
  await loadOpportunities();
}

async function submitDropToPool() {
  const targetId = dropTargetOpp.value?.id ?? detail.value?.id;
  if (!targetId) return;
  if (saving.value) return;
  saving.value = true;
  try {
    await dropReOpportunityToPool(targetId, demandHandover(dropPool.value, dropReason.value, dropNotes.value, delegate.value));
  } catch (error: any) {
    dropError.value = error.response?.data?.message || error.message;
    return;
  } finally { saving.value = false; }
  ElMessage.success("客户已投入公海，团队成员可在提醒中心直接抢入");
  dropDialogVisible.value = false;
  dropTargetOpp.value = null;
  detailVisible.value = false;
  window.dispatchEvent(new CustomEvent("re-refresh-reminders"));
  await loadOpportunities();
}

async function claimFromPool(oppId: number) {
  try { await claimRePoolOpportunity(oppId); }
  catch (error: any) { await loadOpportunities(); ElMessage.error(error?.response?.data?.message || error.message || "抢入失败，请刷新"); return; }
  ElMessage.success("抢入成功！客户已划入您的「我的客户」");
  window.dispatchEvent(new CustomEvent("re-refresh-reminders"));
  store.oppFilter.subView = "list";
  await loadOpportunities();
  await openDetail(oppId, "profile");
}

async function handleAssignment(id: number, accept: boolean) {
  if (accept) {
    await acceptReAssignment(id);
    ElMessage.success("已接收分派客户");
  } else {
    await rejectReAssignment(id, "档期已满");
    ElMessage.info("已退回派单");
  }
  await loadOpportunities();
}

async function runDedupSearch() {
  if (!dedupMobileInput.value.trim()) {
    ElMessage.warning("请输入完整手机号或后四位进行检索");
    return;
  }
  dedupSearchResults.value = await findReDedupCandidates(dedupMobileInput.value.trim());
}

async function quickMergeIntoCurrent(candidateCustomerId?: number, relationChoice = "SAME_PERSON") {
  if (!detail.value?.primaryCustomerId || !candidateCustomerId) {
    ElMessage.warning("所选双方档案均需具备主客户 ID 才可执行身份合并");
    return;
  }
  if (detail.value.primaryCustomerId === candidateCustomerId) {
    ElMessage.info("同一主客户档案无需重复合并");
    return;
  }
  const { value: reason } = await ElMessageBox.prompt("请确认合并说明：", "合并重复客户档案", {
    inputValue: "同一购房家庭实勘撞车查重合并"
  });
  await mergeReCustomers({
    sourceCustomerId: candidateCustomerId,
    targetCustomerId: detail.value.primaryCustomerId,
    relationChoice,
    reason: reason || "查重合并"
  });
  ElMessage.success("合并完成");
  await openDetail(detail.value.id, "dedup");
}

async function handleUnmerge(mergeId: number) {
  await unmergeReHistory(mergeId, unmergeReason.value.trim() || "核查系独立购房需求，予以拆档");
  ElMessage.success("已安全拆回独立档案");
  if (detail.value) await openDetail(detail.value.id, "dedup");
}

async function runAiRecap() {
  if (!detail.value || !aiTranscript.value.trim()) {
    ElMessage.warning("请先录入现场或通话复盘口述文本");
    return;
  }
  const generation = detailSequence;
  const draft = await generateReAiRecapDraft({
    opportunityId: detail.value.id,
    transcript: aiTranscript.value.trim(),
    inputMode: "TEXT"
  });
  if (generation !== detailSequence) return;
  aiDraft.value = draft;
  aiEditedSummary.value = aiDraft.value.rawTranscript;
  selectedNeeds.value = [];
  recapNextAction.value = recapFields.value.nextAction;
  recapDueAt.value = "";
}

async function confirmAiRecap() {
  if (!aiDraft.value || !detail.value) return;
  const generation = detailSequence;
  await confirmReAiRecapDraft(
    aiDraft.value.id,
    { editedQuoteOrSummary: aiEditedSummary.value.trim(), editedPreferences: selectedNeeds.value,
      editedNextAction: recapNextAction.value.trim(), confirmedNextDueAt: recapDueAt.value || undefined },
    `ai-confirm-${aiDraft.value.id}`
  );
  if (generation !== detailSequence) return;
  ElMessage.success("AI 摘要已核对并入档为跟进记录");
  aiDraft.value = null;
  await openDetail(detail.value.id, "followups");
}

// ---------- 我的客户列表：资源归属分类与格式化 ----------
type ResourceTab = "ALL" | "COMPANY" | "SELF" | "OVERDUE";
const resourceTab = ref<ResourceTab>("ALL");

function isCompanyResource(row: ReOpportunitySummary): boolean {
  const st = (row.sourceType || "").toUpperCase();
  const ch = (row.originChannel || "").toUpperCase();
  const orig = row.originalSource || "";
  return (
    st === "COMPANY_ASSIGNED" ||
    st.startsWith("COMPANY") ||
    st === "MARKETING_LEAD" ||
    ch === "COMPANY_ASSIGNED" ||
    orig.includes("公司") ||
    orig.includes("派单")
  );
}

function isRowOverdue(row: ReOpportunitySummary): boolean {
  if (!row.nextActionDueAt) return false;
  if (["DEAL", "LOST"].includes(row.stage)) return false;
  const due = new Date(row.nextActionDueAt.replace(" ", "T")).getTime();
  return !Number.isNaN(due) && due < Date.now();
}

const allResourceCount = computed(() => oppCounts.all);
const companyResourceCount = computed(() => oppCounts.company);
const selfResourceCount = computed(() => oppCounts.self);
const overdueResourceCount = computed(() => oppCounts.overdue);

const filteredRows = computed(() => rows.value);

function switchResourceTab(tab: ResourceTab) {
  if (resourceTab.value === tab) return;
  resourceTab.value = tab;
  oppPage.value = 1;
  void loadOpportunities();
}

function searchFromFirstPage() {
  oppPage.value = 1;
  void loadOpportunities();
}

function formatCompactBudget(min?: number, max?: number): string {
  const fmt = (v: number) => {
    if (v >= 10000) {
      const wan = v / 10000;
      return `${Number.isInteger(wan) ? wan : wan.toFixed(1)}万`;
    }
    return `¥${v.toLocaleString("zh-CN")}`;
  };
  if (min != null && max != null) return `${fmt(min)} ~ ${fmt(max)}`;
  if (min != null) return `${fmt(min)}起`;
  if (max != null) return `${fmt(max)}以内`;
  return "待确认";
}

function formatShortTime(ts?: string): string {
  if (!ts) return "-";
  const cleaned = ts.replace("T", " ").trim();
  return cleaned.length >= 16 ? cleaned.slice(5, 16) : cleaned;
}

function displayOwnerName(name?: string): string {
  if (!name) return "-";
  return name.toLowerCase() === "admin" ? "平台管理员" : name;
}

function resourceChannelSubtext(row: ReOpportunitySummary): string {
  if (row.originalSource && row.originalSource !== "UNKNOWN" && row.originalSource !== row.originChannel) {
    return formatEnumLabel(row.originalSource);
  }
  return formatEnumLabel(originLabel(row.originChannel));
}

function acquisitionBadge(row: { sourceType?: string }): { label: string; type: "warning" | "info" } | null {
  const st = (row.sourceType || "").toUpperCase();
  if (st === "POOL_CLAIMED") return { label: "公海抢入", type: "warning" };
  if (st === "COLLEAGUE_TRANSFER") return { label: "同事转交", type: "info" };
  return null;
}

function isPoolCardCompany(row: RePoolCard): boolean {
  const ch = (row.originChannel || "").toUpperCase();
  const orig = row.originalSource || "";
  return ch.startsWith("COMPANY") || orig.includes("公司") || orig.includes("派单");
}

function stageTagType(stage?: string): "primary" | "success" | "warning" | "info" | "danger" {
  switch (stage) {
    case "DEAL":
    case "SUBSCRIBED":
      return "success";
    case "NEGOTIATING":
    case "QUOTED":
      return "warning";
    case "LOST":
      return "info";
    default:
      return "primary";
  }
}

onMounted(async () => {
  if(handle.value) store.oppFilter.subView=page.value==="pool" ? "pool":"list";
  await loadOpportunities();
  const referral = store.consumeIntent("CREATE_REFERRAL");
  if (Number(route.query.customerId) && route.query.intent === "create" && auth.hasPermission("biz_real_estate:create")) {
    const linked = await listReOpportunities({customerId:Number(route.query.customerId),size:200});
    familyOptions.value=Array.from(new Map(linked.filter(row=>row.familyId).map(row=>[row.familyId,row])).values());
    existingFamilyId.value=familyOptions.value.length===1 ? familyOptions.value[0].familyId : undefined;
    createForm.customerSalutation = String(route.query.salutation || "");
    createVisible.value = true;
  }
  if (referral) {
    createForm.sourceType = "REFERRAL";
    createForm.originalSource = "老带新转介绍";
    createForm.customerSalutation = referral.salutation || "";
    createForm.customerMobile = referral.mobile || "";
    createForm.title = referral.salutation ? `${referral.salutation}转介绍购房` : "";
    createVisible.value = true;
    return;
  }
  if (recordId.value) await openDetail(recordId.value,detailDefault.value);
  else if (!handle.value && store.selectedOpportunityId && rows.value.some((r) => r.id === store.selectedOpportunityId)) {
    await openDetail(store.selectedOpportunityId, "profile");
  }
});
</script>

<template>
  <section class="re-opp-page">
    <div class="re-top-bar">
      <div class="re-title-group">
        <h2>{{ page === "opportunities" ? "我的客户" : (pageLabel || "我的客户") }}</h2>
        <el-radio-group v-if="!handle" v-model="store.oppFilter.subView" size="small">
          <el-radio-button value="list">我的客户（{{ allResourceCount }}）</el-radio-button>
          <el-radio-button value="pool">待接客户与公海（{{ currentPoolCount }}）</el-radio-button>
        </el-radio-group>
      </div>
      <div class="re-toolbar">
        <el-input
          v-model="store.oppFilter.keyword"
          placeholder="搜索客户/需求/手机号"
          clearable
          style="width: 190px"
          @keyup.enter="searchFromFirstPage"
          @clear="searchFromFirstPage"
        />
        <el-select v-model="store.oppFilter.stage" clearable placeholder="全部阶段" style="width: 118px" @change="searchFromFirstPage">
          <el-option v-for="s in STAGE_OPTIONS" :key="s.value" :label="s.label" :value="s.value" />
        </el-select>
        <el-button @click="searchFromFirstPage">查询</el-button>
        <el-button v-if="(!handle || ['opportunities','families'].includes(page)) && auth.hasPermission('biz_real_estate:create')" type="primary" @click="createVisible = true">登记客户</el-button>
        <el-dropdown
          v-if="(!handle || ['opportunities','families'].includes(page)) && (auth.hasPermission('biz_real_estate:create') || auth.hasPermission('biz_real_estate:manage'))"
          trigger="click"
          @command="(cmd: string) => {
            if (cmd === 'aiExtract') aiLeadExtractVisible = true;
            else if (cmd === 'import') customerImportVisible = true;
            else if (cmd === 'handover') batchHandoverVisible = true;
          }"
        >
          <el-button plain>
            更多
            <el-icon class="el-icon--right"><ArrowDown /></el-icon>
          </el-button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item v-if="auth.hasPermission('biz_real_estate:create')" command="aiExtract">AI 聊天识客</el-dropdown-item>
              <el-dropdown-item v-if="auth.hasPermission('biz_real_estate:create')" command="import">批量导入客户</el-dropdown-item>
              <el-dropdown-item v-if="auth.hasPermission('biz_real_estate:manage')" divided command="handover">离职一键交接</el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
      </div>
    </div>

    <el-alert v-if="oppError" :title="oppError" type="error" :closable="false" style="margin-bottom: 12px" />

    <!-- 跟进记录专项视图：当从「跟进记录」入口进入时直接呈现选中客户的跟进流，不再重复展示整张我的客户台账 -->
    <el-card v-if="handle === 'visits/followups'" shadow="never" style="margin-bottom: 12px">
      <template #header>
        <div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap">
          <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap">
            <strong>客户跟进记录流</strong>
            <el-select
              :model-value="store.selectedOpportunityId || rows[0]?.id"
              filterable
              placeholder="选择客户查看跟进"
              style="width: 260px"
              @update:model-value="(val: number) => { store.selectedOpportunityId = val; }"
            >
              <el-option v-for="o in rows" :key="o.id" :label="`${o.primaryCustomerName || o.title} · ${o.title}`" :value="o.id" />
            </el-select>
          </div>
          <div style="display: flex; align-items: center; gap: 8px">
            <el-button
              v-if="store.selectedOpportunityId || rows[0]?.id"
              size="small"
              type="primary"
              @click="openDetail((store.selectedOpportunityId || rows[0]?.id)!, 'followups')"
            >
              记跟进 / AI 复盘
            </el-button>
            <el-button
              v-if="store.selectedOpportunityId || rows[0]?.id"
              size="small"
              @click="openDetail((store.selectedOpportunityId || rows[0]?.id)!, 'timeline')"
            >
              查看全流程时间轴
            </el-button>
          </div>
        </div>
      </template>
      <ReFollowUpHistory
        v-if="store.selectedOpportunityId || rows[0]?.id"
        :key="store.selectedOpportunityId || rows[0]?.id"
        :opportunity-id="(store.selectedOpportunityId || rows[0]?.id)!"
        :revision="detailRevision"
      />
      <el-empty v-else description="暂无客户档案，请先新建客户后记录跟进" :image-size="60" />
    </el-card>

    <!-- 我的客户主列表 -->
    <el-card v-if="store.oppFilter.subView === 'list'" shadow="never" class="re-customer-list-card">
      <div class="re-resource-filter-bar">
        <div class="re-resource-pills">
          <button type="button" class="re-pill" :class="{ active: resourceTab === 'ALL' }" @click="switchResourceTab('ALL')">
            全部客户 <span class="re-pill-num">{{ allResourceCount }}</span>
          </button>
          <button type="button" class="re-pill is-company" :class="{ active: resourceTab === 'COMPANY' }" @click="switchResourceTab('COMPANY')">
            公司资源 <span class="re-pill-num">{{ companyResourceCount }}</span>
          </button>
          <button type="button" class="re-pill is-self" :class="{ active: resourceTab === 'SELF' }" @click="switchResourceTab('SELF')">
            自拓资源 <span class="re-pill-num">{{ selfResourceCount }}</span>
          </button>
          <button type="button" class="re-pill is-overdue" :class="{ active: resourceTab === 'OVERDUE' }" @click="switchResourceTab('OVERDUE')">
            逾期未跟进 <span class="re-pill-num">{{ overdueResourceCount }}</span>
          </button>
        </div>
      </div>

      <el-table v-loading="loading" :data="filteredRows" class="re-customer-table" @row-click="selectOpportunity">
        <el-table-column label="客户与购房需求" min-width="235">
          <template #default="{ row }">
            <div class="re-customer-identity">
              <span class="re-customer-avatar">{{ (row.primaryCustomerName || row.title || "客").slice(0, 1) }}</span>
              <span class="re-customer-name">{{ row.primaryCustomerName || "待补客户称呼" }}</span>
              <span v-if="row.primaryCustomerPhoneMasked" class="re-customer-phone re-tabular">{{ row.primaryCustomerPhoneMasked }}</span>
              <el-tag v-if="row.summaryRestricted" size="small" type="warning" effect="plain">仅摘要</el-tag>
            </div>
            <div class="re-cell-title">
              <span class="re-title-text">{{ row.title }}</span>
            </div>
            <div class="re-cell-sub">
              <span>负责人：{{ displayOwnerName(row.ownerUserName) }}</span>
              <span class="re-dot">·</span>
              <span>{{ isCompanyResource(row) ? "下发" : "建档" }} {{ formatShortTime(row.createdAt) }}</span>
            </div>
          </template>
        </el-table-column>

        <el-table-column label="资源归属" width="112">
          <template #default="{ row }">
            <div class="re-cell-stack">
              <div style="display: flex; align-items: center; gap: 4px; flex-wrap: wrap;">
                <el-tag :type="isCompanyResource(row) ? 'primary' : 'success'" size="small" effect="light">
                  {{ isCompanyResource(row) ? "公司资源" : "自拓资源" }}
                </el-tag>
                <el-tag v-if="acquisitionBadge(row)" :type="acquisitionBadge(row)!.type" size="small" effect="plain">
                  {{ acquisitionBadge(row)!.label }}
                </el-tag>
              </div>
              <span class="re-cell-sub-single">{{ resourceChannelSubtext(row) }}</span>
            </div>
          </template>
        </el-table-column>

        <el-table-column label="预算区间" width="124" show-overflow-tooltip>
          <template #default="{ row }">
            <span class="re-budget-text re-tabular">{{ formatCompactBudget(row.budgetMin, row.budgetMax) }}</span>
          </template>
        </el-table-column>

        <el-table-column label="进度与意向" width="102">
          <template #default="{ row }">
            <div class="re-cell-stack">
              <el-tag size="small" :type="stageTagType(row.stage)" effect="plain">{{ stageLabel(row.stage) }}</el-tag>
              <span class="re-stars">{{ "★".repeat(Math.max(1, Math.min(5, row.intentLevel || 3))) }}<span class="re-stars-empty">{{ "☆".repeat(5 - Math.max(1, Math.min(5, row.intentLevel || 3))) }}</span></span>
            </div>
          </template>
        </el-table-column>

        <el-table-column label="下一步跟进" min-width="156">
          <template #default="{ row }">
            <div class="re-next-action-text" :class="{ 'is-empty': !row.nextAction }">
              {{ row.nextAction || "待安排下一步跟进" }}
            </div>
            <div v-if="row.nextActionDueAt" class="re-cell-sub">
              <el-tag v-if="isRowOverdue(row)" size="small" type="danger" effect="dark" style="margin-right: 4px">已逾期</el-tag>
              <span>截止 {{ formatShortTime(row.nextActionDueAt) }}</span>
            </div>
          </template>
        </el-table-column>

        <el-table-column label="操作" width="176">
          <template #default="{ row }">
            <div class="re-row-actions" @click.stop>
              <el-button size="small" link type="primary" @click="openFromQueue(row.id)">详情</el-button>
              <el-button size="small" link type="primary" @click="openDetail(row.id, 'followups')">跟进</el-button>
              <el-button size="small" link type="success" @click="emit('scheduleVisit', row.id)">带看</el-button>
              <el-dropdown
                trigger="click"
                @command="(cmd: string) => {
                  if (cmd === 'timeline') openDetail(row.id, 'timeline');
                  else if (cmd === 'match') emit('goMatch', row.id);
                  else if (cmd === 'drop') openDrop(row);
                }"
              >
                <el-button size="small" link type="info">更多</el-button>
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item command="timeline">全流程时间轴</el-dropdown-item>
                    <el-dropdown-item command="match">智能选房</el-dropdown-item>
                    <el-dropdown-item
                      v-if="!row.summaryRestricted && auth.hasPermission('biz_real_estate:pool')"
                      divided
                      command="drop"
                    >
                      <span style="color: #dc2626">投入公海</span>
                    </el-dropdown-item>
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
            </div>
          </template>
        </el-table-column>
      </el-table>
      <ReTablePager
        v-model:page="oppPage"
        v-model:size="oppSize"
        :total="oppTotal"
        @change="loadOpportunities"
      />
    </el-card>

    <!-- 待接派单 & 公海领取（全宽排布，彻底避免公海表格被左右分栏挤窄） -->
    <div v-else style="display: flex; flex-direction: column; gap: 12px;">
      <el-card v-if="pendingAssignments.length > 0" shadow="never">
        <template #header><strong>待接收派单与交接（{{ pendingAssignments.length }}）</strong></template>
        <div v-for="pa in pendingAssignments" :key="pa.id" class="re-row-box">
          <div>
            <strong>客户机会 #{{ pa.opportunityId }}</strong> · {{ formatEnumLabel(pa.transferMode) }}
            <div class="re-muted">{{ pa.reason || "公司派单转交" }}</div>
          </div>
          <div class="re-toolbar">
            <el-button size="small" type="primary" @click="handleAssignment(pa.id, true)">接收客户</el-button>
            <el-button size="small" @click="handleAssignment(pa.id, false)">婉拒退回</el-button>
          </div>
        </div>
      </el-card>

      <el-card shadow="never">
        <template #header>
          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;">
            <div>
              <strong>公海待抢客户（{{ poolTotal }} 位）</strong>
            </div>
            <el-button v-if="auth.isSuperAdmin" link @click="router.push({path:'/crm/customer',query:{pool:'people'}})">公共客户池</el-button>
          </div>
        </template>
        <div v-if="auth.hasPermission('biz_real_estate:manage') || auth.hasPermission('biz_real_estate:governance')" class="re-toolbar" style="margin-bottom:10px;"><el-input v-model="newPoolName" placeholder="新公海名称" style="max-width:220px;"/><el-button :disabled="!newPoolName.trim()" @click="addStorePool">建立门店公海</el-button></div>
        <el-table :data="poolRows" size="small" border>
          <el-table-column label="客户与购房需求" min-width="190">
            <template #default="{ row }">
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                <span style="font-weight:600;" :title="row.opportunityCode">{{ row.title || "待跟进购房需求" }}</span>
                <el-tag v-if="row.aiScore" :type="row.aiScore >= 80 ? 'danger' : 'warning'" size="small" effect="plain">
                  {{ row.aiTag || "潜力评估" }} {{ row.aiScore }}分
                </el-tag>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="来源" width="96">
            <template #default="{ row }">
              <el-tag :type="isPoolCardCompany(row) ? 'primary' : 'success'" size="small" effect="light">
                {{ isPoolCardCompany(row) ? "公司资源" : "自拓资源" }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="阶段 / 预算" width="136">
            <template #default="{ row }">
              <div>{{ stageLabel(row.stage) }}</div>
              <div class="re-muted" style="font-size:12px;">{{ row.budgetBand || "预算面议" }}</div>
            </template>
          </el-table-column>
          <el-table-column label="落海原因与破冰建议" min-width="220">
            <template #default="{ row }">
              <div>{{ row.dropReason || "主动释放至公海" }}</div>
              <div v-if="row.aiHook" style="font-size:12px;color:#2563eb;margin-top:2px;">{{ row.aiHook.startsWith("建议") ? row.aiHook : `建议：${row.aiHook}` }}</div>
              <div class="re-muted" style="font-size:12px;">原负责：{{ displayOwnerName(row.prevOwnerUserName) }} · {{ formatShortTime(row.droppedAt) }}</div>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="112">
            <template #default="{ row }">
              <el-tooltip
                v-if="row.claimableByMe === false"
                :content="row.reclaimBlockReason || '您刚释放该客户，冷却期内暂不可回领，其他同事可直接抢入'"
                placement="top"
              >
                <el-tag size="small" type="info" effect="plain">
                  冷却至 {{ formatShortTime(row.reclaimBlockedUntil) }}
                </el-tag>
              </el-tooltip>
              <el-button v-else size="small" type="primary" @click="claimFromPool(row.opportunityId)">立即抢入</el-button>
            </template>
          </el-table-column>
        </el-table>
        <ReTablePager
          v-model:page="poolPage"
          v-model:size="poolSize"
          :total="poolTotal"
          @change="loadOpportunities"
        />
      </el-card>
    </div>

    <!-- 客户闭环工作台抽屉 -->
    <ReAiDealCopilotDrawer
      v-model="aiCopilotVisible"
      :opportunity-id="aiCopilotOppId"
      :opportunity-title="aiCopilotOppTitle"
    />
    <ReAiProposalDialog
      v-model="aiProposalVisible"
      :opportunity-id="aiProposalOppId"
      :opportunity-title="aiProposalOppTitle"
    />
    <ReAiLeadExtractDialog
      v-model="aiLeadExtractVisible"
      @apply="handleApplyAiLead"
    />
    <ReProjectFilingDialog
      v-model="filingDialogVisible"
      :opportunity-id="detail?.id"
      :customer-name="detail?.familyMembers?.[0]?.salutation || detail?.title"
      :customer-phone-masked="detail?.familyMembers?.[0]?.mobileMasked || ''"
      :advisor-name="detail?.ownerUserName"
      @updated="detail && loadTimeline(detail.id)"
    />
    <el-drawer v-model="detailVisible" @closed="closeDetail" :title="`客户档案工作台 · ${detail?.title || ''}`" size="820px">
      <template v-if="detail">
        <el-alert v-if="detail.summaryRestricted" title="该档案启用了「仅摘要可见」，部分敏感明细已脱敏。" type="warning" :closable="false" style="margin-bottom: 12px" />

        <!-- 客户推进全周期进度条（一眼看清所处阶段） -->
        <div class="re-stage-bar">
          <el-steps :active="detailStageStep" finish-status="success" simple>
            <el-step title="新建客" />
            <el-step title="跟进中" />
            <el-step title="已带看" />
            <el-step title="锁房报价" />
            <el-step title="认购签约" />
          </el-steps>
        </div>

        <!-- 清晰分层的单行主操作区：高频推进 + AI 赋能 + 更多管理收折 -->
        <div class="re-drawer-actions">
          <div class="re-toolbar">
            <el-button
              v-if="!detail.summaryRestricted && auth.hasPermission('biz_real_estate:followup')"
              type="primary"
              size="small"
              @click="openFollowUpModal"
            >
              记跟进
            </el-button>
            <el-button
              v-if="!detail.summaryRestricted && auth.hasPermission('biz_real_estate:followup')"
              type="primary"
              size="small"
              plain
              @click="filingDialogVisible = true"
            >
              一键报备
            </el-button>
            <el-button type="success" size="small" plain @click="emit('scheduleVisit', detail.id)">约带看</el-button>
            <el-button type="primary" size="small" plain @click="emit('goMatch', detail.id)">帮选房</el-button>
            <el-button type="warning" size="small" plain @click="emit('goTrade', detail.id)">报价/认购</el-button>
            <el-button type="primary" link size="small" @click="openAiCopilot(detail.id, detail.title)">AI 副驾驶</el-button>
          </div>
          <el-dropdown trigger="click">
            <el-button size="small" plain>更多操作 ▾</el-button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item @click="openAiProposal(detail.id, detail.title)">生成 AI 购房方案</el-dropdown-item>
                <el-dropdown-item @click="detailTab = 'workphone'">微信与通话留痕</el-dropdown-item>
                <el-dropdown-item @click="detailTab = 'timeline'">全流程时间轴</el-dropdown-item>
                <el-dropdown-item divided @click="assignDialogVisible = true">派单 / 转交同事</el-dropdown-item>
                <el-dropdown-item
                  v-if="detail.primaryCustomerId && !detail.summaryRestricted"
                  @click="router.push({ path: '/crm/customer', query: { customerId: detail.primaryCustomerId } })"
                >
                  查看 CRM 客户档案
                </el-dropdown-item>
                <el-dropdown-item
                  v-if="!detail.summaryRestricted"
                  @click="handleToggleVisibility(detail.visibilityScope === 'SUMMARY_ONLY' ? 'PUBLIC' : 'SUMMARY_ONLY')"
                >
                  {{ detail.visibilityScope === "SUMMARY_ONLY" ? "改为公开详情" : "设为仅摘要可见" }}
                </el-dropdown-item>
                <el-dropdown-item
                  v-if="!detail.summaryRestricted && auth.hasPermission('biz_real_estate:pool')"
                  divided
                  @click="openDrop()"
                >
                  <span style="color: #dc2626">投入公海</span>
                </el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </div>

        <el-tabs v-model="detailTab" class="re-detail-tabs">
          <!-- Tab 1: 档案编辑与全周期维护 -->
          <el-tab-pane label="档案" name="profile">
            <div v-if="latestRecommendation && !detail.summaryRestricted" class="re-match-banner">
              <div class="re-match-banner-left">
                <div class="re-match-banner-title">智能匹配房源概览</div>
                <div v-if="latestRecommendation.status !== 'ACTIVE'" class="re-match-banner-sub">
                  {{ latestRecommendation.invalidReason || "房态或客户需求已更新，可重新匹配推荐房源。" }}
                </div>
                <div v-else-if="!latestRecommendation.topRecommendations.length" class="re-match-banner-sub">
                  暂未命中匹配房源，可前往选房工作台调整条件或手动推荐。
                </div>
                <div v-else class="re-match-banner-list">
                  <div v-for="item in latestRecommendation.topRecommendations.slice(0, 2)" :key="item.unit.id" class="re-match-banner-item">
                    <strong>{{ item.projectName }} · {{ item.unit.unitLabel }}</strong>
                    <span>{{ item.unit.layoutText }} · {{ formatCompactBudget(item.unit.totalPrice, undefined).replace("起", "") }}</span>
                  </div>
                </div>
              </div>
              <el-button size="small" type="primary" plain @click="emit('goMatch', detail.id)">打开选房工作台</el-button>
            </div>

            <el-card shadow="never" class="re-profile-form-card">
              <el-form label-position="top" size="default">
                <el-form-item label="购房需求标题" required>
                  <el-input v-model="editForm.title" placeholder="如：海淀区学区改善三居" />
                </el-form-item>
                <el-row :gutter="14">
                  <el-col :span="12">
                    <el-form-item label="当前所处阶段">
                      <el-select v-model="editForm.stage" style="width: 100%">
                        <el-option v-for="s in STAGE_OPTIONS" :key="s.value" :label="s.label" :value="s.value" />
                      </el-select>
                    </el-form-item>
                  </el-col>
                  <el-col :span="12">
                    <el-form-item label="客户意向度">
                      <div class="re-rate-box"><el-rate v-model="editForm.intentLevel" :max="5" /></div>
                    </el-form-item>
                  </el-col>
                </el-row>
                <el-row :gutter="14">
                  <el-col :span="12">
                    <el-form-item label="购房目的">
                      <el-select v-model="editForm.purpose" style="width: 100%">
                        <el-option label="首次自住刚需" value="SELF_USE" />
                        <el-option label="学区/改善置换" value="IMPROVE" />
                        <el-option label="资产配置/投资" value="INVEST" />
                      </el-select>
                    </el-form-item>
                  </el-col>
                  <el-col :span="12">
                    <el-form-item label="付款意向">
                      <el-select v-model="editForm.paymentMethod" style="width: 100%">
                        <el-option label="商业/组合按揭" value="MORTGAGE" />
                        <el-option label="全款购置" value="FULL" />
                        <el-option label="首付分期" value="INSTALLMENT" />
                      </el-select>
                    </el-form-item>
                  </el-col>
                </el-row>
                <el-row :gutter="14">
                  <el-col :span="12">
                    <el-form-item label="最低预算（元）">
                      <ReMoneyInput v-model="editForm.budgetMin" placeholder="最低预算" />
                    </el-form-item>
                  </el-col>
                  <el-col :span="12">
                    <el-form-item label="最高预算（元）">
                      <ReMoneyInput v-model="editForm.budgetMax" placeholder="最高预算" />
                    </el-form-item>
                  </el-col>
                </el-row>
                <el-form-item label="卖旧买新依赖">
                  <div class="re-toolbar" style="width: 100%">
                    <el-switch v-model="editForm.oldHomeSaleDependent" active-text="需先卖旧房筹款" />
                    <el-input v-if="editForm.oldHomeSaleDependent" v-model="editForm.oldHomeNotes" placeholder="旧房小区/挂牌价及进展备注" style="flex: 1" />
                  </div>
                </el-form-item>
                <el-form-item label="下一步跟进计划">
                  <el-input v-model="editForm.nextAction" placeholder="如：周六安排全家二看 12# 样板间" />
                </el-form-item>
                <div class="re-form-footer-bar">
                  <el-button type="primary" :loading="saving" @click="saveDetailEdits">保存客户需求修改</el-button>
                </div>
              </el-form>
            </el-card>

            <el-card v-if="detailContributions.length" shadow="never" class="re-contrib-card">
              <template #header><strong>业绩贡献分拆链</strong></template>
              <el-table :data="detailContributions" size="small" border>
                <el-table-column prop="roleType" label="贡献角色" width="130" />
                <el-table-column prop="userName" label="人员" width="120" />
                <el-table-column prop="weightPct" label="参考权重%" width="100" />
                <el-table-column prop="note" label="依据" min-width="180" />
              </el-table>
            </el-card>
          </el-tab-pane>

          <!-- Tab 2: 全流程链路（建档/下发/改派/跟进/带看含客户未到/认购签约 + AI全链路当前战况研判） -->
          <el-tab-pane :label="`全流程 (${timelineEvents.length})`" name="timeline">
            <ReCustomerFullJourneyAiCard v-if="detailVisible && detailTab === 'timeline' && !detail.summaryRestricted" :opportunity-id="detail.id" />
            <div class="re-timeline-bar">
              <div class="re-resource-pills">
                <button type="button" class="re-pill" :class="{ active: timelineFilter === 'ALL' }" @click="timelineFilter = 'ALL'">
                  全部 <span class="re-pill-num">{{ timelineEvents.length }}</span>
                </button>
                <button type="button" class="re-pill" :class="{ active: timelineFilter === 'VISIT' }" @click="timelineFilter = 'VISIT'">
                  带看与到访 <span class="re-pill-num">{{ timelineEvents.filter((e) => e.eventType === "VISIT").length }}</span>
                </button>
                <button type="button" class="re-pill" :class="{ active: timelineFilter === 'FOLLOWUP' }" @click="timelineFilter = 'FOLLOWUP'">
                  跟进记录 <span class="re-pill-num">{{ timelineEvents.filter((e) => e.eventType === "FOLLOWUP").length }}</span>
                </button>
                <button type="button" class="re-pill" :class="{ active: timelineFilter === 'DISPATCH' }" @click="timelineFilter = 'DISPATCH'">
                  建档与下发 <span class="re-pill-num">{{ timelineEvents.filter((e) => ["CREATE", "DISPATCH", "REASSIGN"].includes(e.eventType)).length }}</span>
                </button>
                <button type="button" class="re-pill" :class="{ active: timelineFilter === 'ORDER' }" @click="timelineFilter = 'ORDER'">
                  认购签约 <span class="re-pill-num">{{ timelineEvents.filter((e) => e.eventType === "ORDER").length }}</span>
                </button>
              </div>
              <el-button size="small" :loading="timelineLoading" @click="loadTimeline(detail.id)">刷新链路</el-button>
            </div>

            <div v-loading="timelineLoading" class="re-timeline-wrap">
              <el-empty v-if="!filteredTimelineEvents.length" description="该分类下暂无流转记录" :image-size="64" />
              <el-timeline v-else>
                <el-timeline-item
                  v-for="ev in filteredTimelineEvents"
                  :key="ev.eventId"
                  :type="timelineBadgeType(ev.badgeType)"
                  :timestamp="ev.occurredAt ? String(ev.occurredAt).replace('T', ' ').slice(0, 16) : '-'"
                  placement="top"
                >
                  <div class="re-tl-card" :class="{ 'is-danger': ev.status === 'NO_SHOW' }">
                    <div class="re-tl-head">
                      <div class="re-tl-head-left">
                        <el-tag size="small" :type="timelineBadgeType(ev.badgeType)" :effect="ev.status === 'NO_SHOW' ? 'dark' : 'light'">
                          {{ ev.statusLabel }}
                        </el-tag>
                        <strong class="re-tl-title">{{ ev.title }}</strong>
                      </div>
                      <span class="re-tl-operator">经办：{{ ev.operatorName || "-" }}</span>
                    </div>
                    <div class="re-tl-summary">{{ ev.summary }}</div>
                    <div v-if="ev.status === 'NO_SHOW'" class="re-tl-actions">
                      <el-button size="small" type="warning" plain @click="emit('scheduleVisit', detail.id)">再约一次带看</el-button>
                      <el-button size="small" type="primary" link @click="openFollowUpModal">补录未到原因跟进</el-button>
                    </div>
                  </div>
                </el-timeline-item>
              </el-timeline>
            </div>
          </el-tab-pane>

          <!-- Tab 2: 家庭成员与共同诉求 -->
          <el-tab-pane label="家庭诉求" name="members">
            <el-table :data="detail.familyMembers || []" size="small" border style="margin-bottom: 12px">
              <el-table-column prop="salutation" label="成员称谓" width="110" />
              <el-table-column label="角色" width="150">
                <template #default="{ row }">{{ (row.roles || []).join(" / ") || "-" }}</template>
              </el-table-column>
              <el-table-column label="联系方式与时段" min-width="190">
                <template #default="{ row }">
                  <div>{{ revealedPhones[row.id] || row.mobileMasked || "无电话成员" }}</div>
                  <div class="re-muted" style="font-size: 12px">{{ row.preferredChannel || "方式待确认" }} · {{ row.contactWindow || "时段待确认" }}</div>
                </template>
              </el-table-column>
              <el-table-column label="勿扰" width="75">
                <template #default="{ row }">
                  <el-tag size="small" :type="row.dndEnabled ? 'danger' : 'success'">{{ row.dndEnabled ? "勿扰" : "可联系" }}</el-tag>
                </template>
              </el-table-column>
              <el-table-column label="操作" width="150">
                <template #default="{ row }">
                  <el-button v-if="row.hasMobile && !revealedPhones[row.id]" size="small" link type="primary" @click="handleRevealPhone(row.id)">查看明文</el-button>
                  <el-button v-if="auth.hasPermission('biz_real_estate:governance') && row.salutation!=='已匿名成员'" size="small" link type="danger" @click="handleAnonymizeMember(row.id)">脱敏</el-button>
                </template>
              </el-table-column>
            </el-table>

            <el-card shadow="never" style="margin-bottom: 12px">
              <template #header><strong>添加家庭决策/同住成员</strong></template>
              <el-form inline size="small">
                <el-form-item label="称谓"><el-input v-model="newMemberForm.salutation" placeholder="如：父母/配偶" style="width: 110px" /></el-form-item>
                <el-form-item label="手机"><el-input v-model="newMemberForm.mobile" placeholder="无须电话可留空" style="width: 130px" /></el-form-item>
                <el-form-item label="角色">
                  <el-select v-model="newMemberForm.roles" multiple placeholder="选角色" style="width: 180px">
                    <el-option label="主出资人" value="PAYER" />
                    <el-option label="决策人" value="DECIDER" />
                    <el-option label="同住长辈" value="RESIDENT" />
                    <el-option label="共同买受人" value="CO_BUYER" />
                  </el-select>
                </el-form-item>
                <el-form-item label="联系偏好"><el-select v-model="newMemberForm.preferredChannel" clearable placeholder="方式待确认" style="width:130px"><el-option label="电话" value="电话"/><el-option label="微信" value="微信"/><el-option label="短信" value="短信"/></el-select></el-form-item>
                <el-form-item label="方便联系时段"><el-input v-model="newMemberForm.contactWindow" placeholder="由成员本人说明"/></el-form-item>
                <el-form-item><el-checkbox v-model="newMemberForm.contactConsent">该成员本人已口头同意联系与选房</el-checkbox></el-form-item>
                <el-form-item><el-checkbox v-model="newMemberForm.dndEnabled">设为勿扰</el-checkbox></el-form-item>
                <el-form-item><el-button type="primary" @click="submitNewMember">添加成员</el-button></el-form-item>
              </el-form>
            </el-card>

            <el-table :data="detail.preferences || []" size="small" border style="margin-bottom: 10px">
              <el-table-column prop="proposerLabel" label="提出人" width="110" />
              <el-table-column prop="category" label="分类" width="90" />
              <el-table-column label="刚性度" width="95">
                <template #default="{ row }">{{ requirementLevelLabel(row.requirementLevel) }}</template>
              </el-table-column>
              <el-table-column prop="content" label="诉求内容" min-width="220" />
            </el-table>
            <div class="re-toolbar">
              <el-select v-model="newPrefForm.proposerLabel" size="small" style="width: 110px">
                <el-option label="全家共同" value="全家共同" />
                <el-option v-for="m in detail.familyMembers || []" :key="m.id" :label="m.salutation" :value="m.salutation" />
              </el-select>
              <el-select v-model="newPrefForm.requirementLevel" size="small" style="width: 110px">
                <el-option label="必须满足" value="REQUIRED" />
                <el-option label="优先考虑" value="PREFERRED" />
                <el-option label="明确排除" value="EXCLUDED" />
              </el-select>
              <el-input v-model="newPrefForm.content" size="small" placeholder="录入新诉求（如：排除一楼和临街房）" style="flex: 1" />
              <el-button size="small" type="primary" @click="submitNewPreference">记录诉求</el-button>
            </div>
          </el-tab-pane>

          <!-- Tab 3: 跟进历史 + AI 复盘 + 现场录音（清爽纵向分层卡片） -->
          <el-tab-pane label="跟进复盘" name="followups">
            <el-card shadow="never" class="re-section-card">
              <template #header>
                <div class="re-section-card-head">
                  <strong>跟进记录</strong>
                  <el-button v-if="!detail.summaryRestricted && auth.hasPermission('biz_real_estate:followup')" size="small" type="primary" @click="openFollowUpModal">记一次跟进</el-button>
                </div>
              </template>
              <p v-if="detail.summaryRestricted" class="re-muted">当前只可查看客户摘要</p>
              <ReFollowUpHistory v-else-if="detailVisible && detailTab==='followups'" :key="detail.id" :opportunity-id="detail.id" :revision="detailRevision"/>
            </el-card>

            <el-card v-if="!detail.summaryRestricted" shadow="never" class="re-section-card">
              <template #header>
                <div class="re-section-card-head">
                  <strong>AI 口述复盘转入档</strong>
                  <span class="re-muted" style="font-size: 12px">粘贴或口述带看复盘，一键提取核心需求与下一步计划</span>
                </div>
              </template>
              <el-input v-model="aiTranscript" type="textarea" :rows="3" placeholder="输入带看后语音转写或通话口述内容..." style="margin-bottom: 10px" />
              <el-button size="small" type="primary" @click="runAiRecap">生成 AI 复盘草稿</el-button>
              <div v-if="aiDraft" class="re-ai-draft-box">
                <p class="re-muted" style="margin: 0 0 8px">{{ ['rule-fallback', 'manual-review'].includes(aiDraft.modelId || '') ? "口述摘录，待人工核对" : "AI 模型整理，待人工核对" }}</p>
                <el-form label-position="top" size="small">
                  <el-form-item label="写入本次跟进的内容">
                    <el-input v-model="aiEditedSummary" type="textarea" :rows="2" />
                  </el-form-item>
                  <el-form-item v-if="recapFields.preferences.length" label="勾选已核实的客户需求">
                    <el-checkbox-group v-model="selectedNeeds">
                      <el-checkbox v-for="q in recapFields.preferences" :key="q" :value="q">{{ q }}</el-checkbox>
                    </el-checkbox-group>
                  </el-form-item>
                  <el-row :gutter="12">
                    <el-col :span="12">
                      <el-form-item label="已约定的下一步">
                        <el-input v-model="recapNextAction" placeholder="没有约定可留空" />
                      </el-form-item>
                    </el-col>
                    <el-col :span="12">
                      <el-form-item label="下次联系时间">
                        <el-date-picker v-model="recapDueAt" type="datetime" placeholder="时间未定可留空" format="YYYY-MM-DD HH:mm" value-format="YYYY-MM-DDTHH:mm:ss" style="width: 100%" />
                      </el-form-item>
                    </el-col>
                  </el-row>
                  <el-button size="small" type="success" @click="confirmAiRecap">核对写入正式跟进</el-button>
                </el-form>
              </div>
            </el-card>

            <el-collapse v-if="!detail.summaryRestricted" v-model="recordingCollapse" class="re-recording-collapse">
              <el-collapse-item name="recordings" title="现场录音与带看手记（点击展开）">
                <ReVisitRecordingPanel v-if="detailVisible && detailTab === 'followups' && recordingCollapse.includes('recordings')"
                  :key="detail.id" :opportunity-id="detail.id" @confirmed="openDetail(detail.id, 'followups')" />
              </el-collapse-item>
            </el-collapse>
          </el-tab-pane>

          <!-- Tab 4: 档案查重、合并与拆档 -->
          <el-tab-pane label="查重合并" name="dedup">
            <div class="re-toolbar" style="margin-bottom: 10px">
              <el-input v-model="dedupMobileInput" placeholder="输入手机号核验撞单/重号档案" style="width: 240px" />
              <el-button type="primary" @click="runDedupSearch">查询重号档案</el-button>
            </div>
            <el-table v-if="dedupSearchResults.length" :data="dedupSearchResults" size="small" border style="margin-bottom: 12px">
              <el-table-column prop="salutation" label="称呼" width="120" />
              <el-table-column prop="mobileMasked" label="脱敏电话" width="130" />
              <el-table-column prop="ownerHint" label="原负责人" width="120" />
              <el-table-column label="一键关联">
                <template #default="{ row }">
                  <el-button
                    v-if="row.accessible && row.customerId"
                    size="small"
                    link
                    type="primary"
                    @click="quickMergeIntoCurrent(row.customerId, 'SAME_PERSON')"
                  >
                    合并为同一客户
                  </el-button>
                  <el-button
                    v-if="row.accessible && row.customerId"
                    size="small"
                    link
                    type="success"
                    @click="quickMergeIntoCurrent(row.customerId, 'SAME_FAMILY')"
                  >
                    关联同家庭
                  </el-button>
                </template>
              </el-table-column>
            </el-table>

            <el-table :data="mergeHistories" size="small" border>
              <el-table-column prop="id" label="记录ID" width="75" />
              <el-table-column prop="relationChoice" label="关系" width="120" />
              <el-table-column prop="status" label="状态" width="100" />
              <el-table-column prop="reason" label="依据" min-width="180" />
              <el-table-column label="操作" width="110">
                <template #default="{ row }">
                  <el-button v-if="row.status === 'MERGED'" size="small" link type="warning" @click="handleUnmerge(row.id)">拆回独立</el-button>
                </template>
              </el-table-column>
            </el-table>
          </el-tab-pane>

          <!-- Tab 5: 一页购房情况汇总 -->
          <el-tab-pane label="购房汇总" name="situation">
            <RealEstateV13Panel
              mode="situation"
              :default-opportunity-id="detail.id"
              :opportunities="rows"
              :units="[]"
              :orders="[]"
              :ledgers="[]"
            />
          </el-tab-pane>

          <!-- Tab 6: EC双推 / 定制工作手机 微信会话还原与通话录音质检 -->
          <el-tab-pane label="微信录音" name="workphone">
            <ReCustomerCommPanel
              v-if="detailVisible && detailTab === 'workphone'"
              :opportunity-id="detail.id"
              :customer-name="detail.title"
              @synced="loadTimeline(detail.id)"
            />
          </el-tab-pane>
        </el-tabs>
      </template>
    </el-drawer>

    <!-- 新建客户弹窗：4 项核心首屏 + 选填折叠，5 秒极速建档 -->
    <el-dialog v-model="createVisible" title="极速登记新客户（填核心 4 项即可，细节随时可补）" width="min(580px, 94vw)" align-center>
      <el-form label-width="96px" size="default">
        <el-form-item v-if="familyOptions.length > 1" label="购房家庭" required>
          <el-select v-model="existingFamilyId" placeholder="根据已有需求选择家庭" style="width: 100%">
            <el-option v-for="f in familyOptions" :key="f.familyId" :value="f.familyId!" :label="f.title + ' · 家庭 ' + f.familyId" />
          </el-select>
        </el-form-item>
        <el-row :gutter="12">
          <el-col :span="12">
            <el-form-item label="客户称呼" required>
              <el-input v-model="createForm.customerSalutation" placeholder="如：陈女士" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="联系电话">
              <el-input v-model="createForm.customerMobile" placeholder="输入自动加密查重" />
            </el-form-item>
          </el-col>
        </el-row>
        <el-row :gutter="12">
          <el-col :span="12">
            <el-form-item label="获客渠道">
              <el-select v-model="createForm.sourceType" style="width: 100%">
                <el-option v-for="c in originChannels" :key="c.value" :label="c.label" :value="c.value" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="联系授权">
              <el-checkbox v-model="primaryContactConsent">客户已同意联系选房</el-checkbox>
            </el-form-item>
          </el-col>
        </el-row>
        <el-form-item label="预算区间">
          <div class="re-toolbar" style="width: 100%">
            <ReMoneyInput v-model="createForm.budgetMin" placeholder="最低(元)" />
            <span>~</span>
            <ReMoneyInput v-model="createForm.budgetMax" placeholder="最高(元)" />
          </div>
        </el-form-item>

        <el-collapse v-model="createExtraOpen" class="re-form-collapse">
          <el-collapse-item name="more">
            <template #title>
              <span class="re-collapse-hint">购房需求与家庭成员（选填）</span>
            </template>
            <el-form-item label="计划标题"><el-input v-model="createForm.title" placeholder="选填，默认按客户称呼命名" /></el-form-item>
            <el-form-item label="来源说明"><el-input v-model="createForm.originalSource" placeholder="选填，如春季展会名单" /></el-form-item>
            <el-row :gutter="12">
              <el-col :span="12">
                <el-form-item label="意向户型">
                  <el-select v-model="hardNeeds.bedrooms" clearable placeholder="室数不限" style="width: 100%">
                    <el-option v-for="n in 9" :key="n" :value="n + '室'" :label="n + '室'" />
                  </el-select>
                </el-form-item>
              </el-col>
              <el-col :span="12">
                <el-form-item label="产品类型">
                  <el-select v-model="hardNeeds.product" clearable placeholder="类型不限" style="width: 100%">
                    <el-option v-for="t in ['住宅', '公寓', '别墅', '商铺', '写字楼', '车位', '储藏室']" :key="t" :value="t" />
                  </el-select>
                </el-form-item>
              </el-col>
            </el-row>
            <el-form-item label="面积(㎡)">
              <div class="re-toolbar">
                <el-input v-model="hardNeeds.minArea" type="number" min="1" placeholder="至少" style="width: 120px" />
                <span>~</span>
                <el-input v-model="hardNeeds.maxArea" type="number" min="1" placeholder="至多" style="width: 120px" />
              </div>
            </el-form-item>
            <el-form-item label="意向楼盘">
              <el-select v-model="chosenProjects" multiple filterable remote value-key="projectCode" :remote-method="findProjects" placeholder="输入案名或编码搜索" style="width: 100%">
                <el-option v-for="p in projectChoices" :key="p.projectCode" :label="p.projectName + ' · ' + p.projectCode" :value="p" />
              </el-select>
            </el-form-item>
            <div v-for="(member, index) in createMembers" :key="index">
              <el-form-item label="家庭成员"><el-input v-model="member.salutation" placeholder="如：配偶 / 母亲" /></el-form-item>
              <el-form-item label="成员诉求">
                <el-input v-model="member.preference" placeholder="如：不希望西晒" />
                <el-button v-if="createMembers.length > 1" link type="danger" @click="createMembers.splice(index, 1)">移除</el-button>
              </el-form-item>
            </div>
            <el-form-item>
              <el-button size="small" plain @click="createMembers.push({ salutation: '', preference: '' })">+ 再添一位家庭成员</el-button>
            </el-form-item>
          </el-collapse-item>
        </el-collapse>
      </el-form>
      <template #footer>
        <el-button @click="createVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="submitCreate">确认建档</el-button>
      </template>
    </el-dialog>

    <!-- 记跟进弹窗：一句话速记智能填表 + 快捷时间芯片 + 低频项折叠 -->
    <el-dialog v-model="followUpDialogVisible" title="记一次跟进（支持一句话速记）" width="min(580px, 94vw)" align-center>
      <div class="re-quick-note-box">
        <div class="re-quick-note-label">一句话速记</div>
        <div class="re-quick-note-row">
          <el-input
            v-model="quickFollowUpText"
            size="small"
            placeholder="例：刚微信聊完，客户觉得1704总价略高，约周六带家人复看"
            @keyup.enter="applyQuickFollowUp"
          />
          <el-button size="small" type="primary" plain @click="applyQuickFollowUp">智能填表</el-button>
        </div>
      </div>

      <el-form label-width="92px" size="small">
        <el-row :gutter="12">
          <el-col :span="12">
            <el-form-item label="联系渠道">
              <el-radio-group v-model="followUpForm.channel" size="small">
                <el-radio-button value="PHONE">电话</el-radio-button>
                <el-radio-button value="WECHAT">微信</el-radio-button>
                <el-radio-button value="IN_PERSON">面谈</el-radio-button>
              </el-radio-group>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="沟通结果">
              <el-switch v-model="followUpForm.effectiveComm" active-text="有效触达" inactive-text="未接/无效" />
            </el-form-item>
          </el-col>
        </el-row>
        <el-form-item label="跟进摘要" required>
          <el-input v-model="followUpForm.quoteOrSummary" type="textarea" :rows="3" placeholder="记录客户核心反馈或下一步意向" />
        </el-form-item>
        <template v-if="!followUpForm.deferred">
          <el-form-item label="下次计划">
            <el-input v-model="followUpForm.nextAction" placeholder="如：周六发对比报价单并约复看" />
          </el-form-item>
          <el-form-item label="提醒时间">
            <div class="re-toolbar" style="width: 100%; margin-bottom: 6px">
              <el-button size="small" plain @click="setQuickFollowUpDue('tomorrow')">明天上午</el-button>
              <el-button size="small" plain @click="setQuickFollowUpDue('3days')">3天后</el-button>
              <el-button size="small" plain @click="setQuickFollowUpDue('saturday')">本周六</el-button>
              <el-button size="small" plain @click="setQuickFollowUpDue('nextMonday')">下周一</el-button>
            </div>
            <el-date-picker
              v-model="followUpForm.nextDueAt"
              type="datetime"
              format="YYYY-MM-DD HH:mm"
              value-format="YYYY-MM-DDTHH:mm:ss"
              placeholder="或自定义提醒时间"
              style="width: 100%"
            />
          </el-form-item>
        </template>

        <el-collapse v-model="followUpExtraOpen" class="re-form-collapse">
          <el-collapse-item name="more">
            <template #title>
              <span class="re-collapse-hint">阶段、星级与异议（选填）</span>
            </template>
            <el-row :gutter="12">
              <el-col :span="12">
                <el-form-item label="推进阶段">
                  <el-select v-model="followUpForm.stageAfter" clearable :disabled="['SUBSCRIBED', 'SIGNED'].includes(detail?.stage || '')" :placeholder="'维持 ' + stageLabel(detail?.stage)" style="width: 100%">
                    <el-option v-for="s in followUpStageOptions" :key="s.value" :label="s.label" :value="s.value" />
                  </el-select>
                </el-form-item>
              </el-col>
              <el-col :span="12">
                <el-form-item label="意向星级">
                  <el-rate v-model="followUpForm.intentLevel" :max="5" />
                </el-form-item>
              </el-col>
            </el-row>
            <el-form-item label="异议/关注">
              <el-input v-model="followUpForm.interestsAndObjections" placeholder="如：认可户型但顾虑首付时间" />
            </el-form-item>
            <el-form-item label="暂缓联系">
              <el-switch v-model="followUpForm.deferred" active-text="暂缓跟进" />
            </el-form-item>
            <el-form-item v-if="followUpForm.deferred" label="暂缓原因">
              <el-input v-model="followUpForm.deferReason" />
            </el-form-item>
          </el-collapse-item>
        </el-collapse>
      </el-form>
      <template #footer>
        <el-button @click="followUpDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="submitFollowUp">保存跟进</el-button>
      </template>
    </el-dialog>

    <!-- 派单/转交 & 退海 -->
    <el-dialog v-model="assignDialogVisible" title="派单或指定交接同事" width="460px" align-center>
      <el-form label-width="95px">
        <el-form-item label="接收人">
          <el-select v-model="assignForm.toUserId" filterable style="width: 100%">
            <el-option v-for="u in store.teamUsers" :key="u.id" :label="u.nickname || u.username" :value="u.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="模式">
          <el-radio-group v-model="assignForm.transferMode">
            <el-radio value="ASSIGN">公司派单</el-radio>
            <el-radio value="TRANSFER">离职/协作交接</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="说明"><el-input v-model="assignForm.reason" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="assignDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="submitAssign">发送请求</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="dropDialogVisible" title="将客户投入公海" width="460px" align-center>
      <p style="margin-top:0;font-weight:600;">{{ dropTargetOpp?.title || detail?.title }} · {{ dropTargetOpp?.opportunityCode || detail?.opportunityCode }}</p>
      <el-form label-position="top">
        <el-form-item label="目标公海" required><el-select v-model="dropPool" style="width:100%;"><el-option v-for="p in poolChoices" :key="p.id" :value="p.id" :label="p.poolName"/></el-select></el-form-item>
        <el-form-item label="投入公海原因" required>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px;">
            <el-tag
              v-for="preset in DROP_REASON_PRESETS"
              :key="preset"
              size="small"
              :effect="dropReason === preset ? 'dark' : 'plain'"
              style="cursor:pointer;"
              @click="dropReason = preset"
            >{{ preset }}</el-tag>
          </div>
          <el-input v-model="dropReason" type="textarea" placeholder="请选择或输入释放原因（如：客户预算暂不匹配、长期未接通）"/>
        </el-form-item>
        <el-form-item label="交接待办（选填，每行一项）"><el-input v-model="dropNotes" type="textarea"/></el-form-item>
        <el-form-item label="预约接办人（有未履约带看时需选）"><el-select v-model="delegate" clearable filterable placeholder="无未履约预约可留空" style="width:100%;"><el-option v-for="u in teamChoices" :key="u.id" :value="u.id" :label="u.nickname || u.username"/></el-select></el-form-item>
        <el-alert v-if="dropError" :title="dropError" type="warning" :closable="false"/>
      </el-form>
      <template #footer>
        <el-button @click="dropDialogVisible = false">取消</el-button>
        <el-button type="danger" :loading="saving" :disabled="!dropPool || !dropReason.trim()" @click="submitDropToPool">确认投入公海</el-button>
      </template>
    </el-dialog>

    <ReCustomerImportDialog v-model="customerImportVisible" @imported="loadOpportunities()" />
    <ReBatchHandoverDialog v-model="batchHandoverVisible" :team-users="teamChoices" @done="loadOpportunities()" />
  </section>
</template>

<style scoped>
.re-top-bar,
.re-title-group,
.re-toolbar,
.re-drawer-actions,
.re-row-box {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.re-top-bar,
.re-row-box {
  justify-content: space-between;
}

.re-top-bar {
  margin-bottom: 14px;
}

.re-top-bar h2 {
  margin: 0;
}

.re-drawer-actions {
  justify-content: space-between;
  margin-bottom: 12px;
  padding-bottom: 10px;
  border-bottom: 1px solid #e2e8f0;
}

.re-stage-bar {
  margin-bottom: 12px;
}

.re-stage-bar :deep(.el-step__title) {
  font-size: 13px;
  white-space: nowrap;
}

.re-customer-identity {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-bottom: 4px;
}

.re-customer-avatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: #eff6ff;
  color: #2563eb;
  font-size: 12px;
  font-weight: 700;
  flex-shrink: 0;
}

.re-customer-name {
  font-size: 14px;
  font-weight: 700;
  color: #0f172a;
}

.re-customer-phone {
  font-size: 12px;
  color: #475569;
  font-variant-numeric: tabular-nums;
}

.re-match-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 14px;
  margin-bottom: 14px;
  border-radius: 10px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
}

.re-match-banner-left {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.re-match-banner-title {
  font-size: 13px;
  font-weight: 600;
  color: #0f172a;
}

.re-match-banner-sub {
  font-size: 12px;
  color: #64748b;
}

.re-match-banner-list {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.re-match-banner-item {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: #334155;
}

.re-profile-form-card,
.re-contrib-card,
.re-section-card {
  margin-bottom: 14px;
  border-radius: 10px;
}

.re-profile-form-card :deep(.el-card__body),
.re-section-card :deep(.el-card__body) {
  padding: 14px 16px;
}

.re-rate-box {
  display: flex;
  align-items: center;
  height: 32px;
}

.re-form-footer-bar {
  padding-top: 6px;
}

.re-timeline-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 14px;
}

.re-timeline-wrap {
  padding-top: 4px;
}

.re-tl-card {
  padding: 12px 14px;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
  background: #fff;
}

.re-tl-card.is-danger {
  border-color: #fecaca;
  background: #fef2f2;
}

.re-tl-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 6px;
}

.re-tl-head-left {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.re-tl-title {
  font-size: 14px;
  color: #0f172a;
}

.re-tl-operator {
  font-size: 12px;
  color: #64748b;
  white-space: nowrap;
}

.re-tl-summary {
  font-size: 13px;
  color: #334155;
  line-height: 1.5;
}

.re-tl-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px dashed #fca5a5;
}

.re-section-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.re-ai-draft-box {
  margin-top: 12px;
  padding: 12px;
  border-radius: 8px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
}

.re-recording-collapse {
  border-radius: 10px;
  overflow: hidden;
}

.re-form-collapse {
  margin-top: 8px;
  border-radius: 8px;
  overflow: hidden;
}

.re-collapse-hint {
  font-size: 13px;
  font-weight: 500;
  color: #475569;
}

.re-quick-note-box {
  padding: 10px 12px;
  margin-bottom: 14px;
  background: #f0f9ff;
  border: 1px solid #bae6fd;
  border-radius: 8px;
}

.re-quick-note-label {
  font-size: 12px;
  color: #0369a1;
  font-weight: 600;
  margin-bottom: 6px;
}

.re-quick-note-row {
  display: flex;
  gap: 8px;
}

.re-row-box {
  padding: 10px;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  margin-bottom: 8px;
}

.re-muted {
  color: #64748b;
  font-size: 13px;
}

.re-customer-list-card :deep(.el-card__body) {
  padding: 14px 16px 16px;
}

.re-resource-filter-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 12px;
}

.re-resource-pills {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.re-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 13px;
  border-radius: 999px;
  border: 1px solid var(--sb-border-subtle, #e2e8f0);
  background: var(--sb-tier1-bg, #f8fafc);
  color: var(--sb-text-secondary, #334155);
  font-size: 12.5px;
  font-weight: 550;
  cursor: pointer;
  transition: all 0.15s cubic-bezier(0.22, 1, 0.36, 1);
}

.re-pill:hover {
  border-color: var(--sb-border-strong, #cbd5e1);
  background: var(--sb-surface-contrast, #f1f5f9);
}

.re-pill.active {
  background: var(--sb-primary-weak, rgba(22, 119, 255, 0.10));
  border-color: var(--sb-primary-border, rgba(22, 119, 255, 0.30));
  color: var(--sb-primary-color, #1677ff);
  font-weight: 650;
}

.re-pill.is-company.active {
  background: var(--sb-primary-weak, rgba(22, 119, 255, 0.10));
  border-color: var(--sb-primary-border, rgba(22, 119, 255, 0.30));
  color: var(--sb-primary-color, #1677ff);
}

.re-pill.is-self.active {
  background: rgba(5, 150, 105, 0.10);
  border-color: rgba(5, 150, 105, 0.30);
  color: #047857;
}

.re-pill.is-overdue.active {
  background: rgba(220, 38, 38, 0.10);
  border-color: rgba(220, 38, 38, 0.30);
  color: #b91c1c;
}

.re-pill-num {
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
  opacity: 0.85;
}

.re-filter-hint {
  font-size: 12px;
  color: #94a3b8;
}

.re-customer-identity {
  display: flex;
  align-items: center;
  gap: 4px 6px;
  flex-wrap: wrap;
  margin-bottom: 3px;
  min-width: 0;
}

.re-customer-name {
  font-size: 13.5px;
  font-weight: 650;
  color: var(--sb-text-primary, #0f172a);
  white-space: nowrap;
  flex-shrink: 0;
}

.re-customer-phone {
  font-size: 12px;
  color: var(--sb-text-muted, #64748b);
  white-space: nowrap;
  flex-shrink: 0;
}

.re-customer-table :deep(.el-table__row) {
  cursor: pointer;
}

.re-cell-title {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 3px;
}

.re-title-text {
  font-size: 14px;
  font-weight: 600;
  color: #0f172a;
}

.re-cell-sub {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
  font-size: 12px;
  color: #64748b;
}

.re-dot {
  color: #cbd5e1;
}

.re-cell-stack {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
}

.re-cell-sub-single {
  font-size: 12px;
  color: #64748b;
  max-width: 145px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.re-budget-text {
  font-size: 14px;
  font-weight: 600;
  color: #0f172a;
  white-space: nowrap;
}

.re-stars {
  font-size: 12px;
  color: #f59e0b;
  letter-spacing: 1px;
}

.re-stars-empty {
  color: #cbd5e1;
}

.re-next-action-text {
  font-size: 13px;
  color: #1e293b;
  margin-bottom: 3px;
}

.re-next-action-text.is-empty {
  color: #94a3b8;
}

.re-row-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  white-space: nowrap;
}

.re-budget-inputs {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
}

.re-budget-inputs :deep(.el-input-number) {
  flex: 1;
}

.re-budget-sep {
  color: #94a3b8;
}
</style>
