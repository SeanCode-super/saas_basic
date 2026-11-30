<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import {entrySubmissionKey,originChannels,originLabel,type CandidateProject} from "../../../../../shared/real-estate/opportunity-entry";
import {readRecapFields} from "../../../../../shared/real-estate/recap";
import ReMoneyInput from "../ReMoneyInput.vue";
import RealEstateV13Panel from "../RealEstateV13Panel.vue";
import { formatExactMoneyRange } from "@/utils/re-money";
import ReFollowUpHistory from "../ReFollowUpHistory.vue";
import ReVisitRecordingPanel from "../ReVisitRecordingPanel.vue";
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
  listReContributions,
  listReMergeHistories,
  listReOpportunities,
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
  type ReDedupCandidate,
  type ReOpportunityCreateInput,
  type ReOpportunityDetail,
  type ReOpportunitySummary,
  type RePoolCard
} from "@/api/modules/real-estate";
import { useRouter } from "vue-router";
import { useAuthStore } from "@/stores/modules/auth";
import { useReWorkPage } from "../useReWorkPage";
import { useRealEstateStore } from "@/stores/modules/real-estate";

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
const detailTab = ref<"profile" | "members" | "followups" | "dedup" | "situation">("profile");
const createVisible = ref(false);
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

const assignForm = reactive({ toUserId: undefined as number | undefined, transferMode: "ASSIGN", reason: "" });
const dropReason = ref("");
const poolChoices = ref<PoolChoice[]>([]);
const dropPool = ref<number>();
const teamChoices = ref<ReTeamUser[]>([]);
const poolPage = ref(1), poolTotal = ref(0);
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
import { demandHandover, type PoolChoice } from "../../../../../shared/real-estate/crm";

async function openDrop() {
  dropReason.value = dropNotes.value = dropError.value = "";
  delegate.value = dropPool.value = undefined;
  poolChoices.value = [];
  teamChoices.value = [];
  dropDialogVisible.value = true;
  void listReTeamUsers().then(rows=>{teamChoices.value=rows;}).catch(()=>{});
  try {
    poolChoices.value = await listDemandPools();
    if (poolChoices.value.length === 1) dropPool.value = poolChoices.value[0].id;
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
    const [oppRes, poolRes, pendingRes] = await Promise.all([
      listReOpportunities({
        keyword: store.oppFilter.keyword.trim() || undefined,
        stage: store.oppFilter.stage || undefined,
        page: 1,
        size: 100
      }),
      (!handle.value || page.value==="pool") && auth.hasPermission("biz_real_estate:pool") ? listRePoolOpportunities(undefined,poolPage.value) : [],
      (!handle.value || page.value==="pool") && auth.hasPermission("biz_real_estate:pool") ? listRePendingAssignments() : []
    ]);
    rows.value = oppRes;
    poolRows.value = poolRes;
    if((!handle.value || page.value==="pool") && auth.hasPermission("biz_real_estate:pool"))poolTotal.value=await countPoolDemands();
    pendingAssignments.value = route?.query?.assignmentId ? pendingRes.filter(p=>p.id===Number(route.query.assignmentId)) : pendingRes;
    store.opportunities = oppRes;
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
async function openDetail(id: number, defaultTab: "profile" | "members" | "followups" | "dedup" | "situation" = "profile") {
  const sequence = ++detailSequence;
  if (detail.value?.id !== id) {
    detail.value = null;
    followUpDialogVisible.value = false;
    aiDraft.value = null;
    aiTranscript.value = "";
    aiEditedSummary.value = "";
  }
  detailVisible.value = true;
  detailTab.value = defaultTab;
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
  if (!detail.value) return;
  if (saving.value) return;
  saving.value = true;
  try {
    await dropReOpportunityToPool(detail.value.id, demandHandover(dropPool.value, dropReason.value, dropNotes.value, delegate.value));
  } catch (error: any) {
    dropError.value = error.response?.data?.message || error.message;
    return;
  } finally { saving.value = false; }
  ElMessage.success("这条购房需求已转入公海");
  dropDialogVisible.value = false;
  detailVisible.value = false;
  await loadOpportunities();
}

async function claimFromPool(oppId: number) {
  try { await claimRePoolOpportunity(oppId); }
  catch (error: any) { await loadOpportunities(); ElMessage.error(error.message || "认领失败，请刷新"); return; }
  ElMessage.success("认领成功，已加入我的客户");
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
        <h2>{{pageLabel || "客户与公海"}}</h2>
        <el-radio-group v-if="!handle" v-model="store.oppFilter.subView" size="small">
          <el-radio-button value="list">我的客户（{{ rows.length }}）</el-radio-button>
          <el-radio-button value="pool">待接客户与公海（{{ currentPoolCount }}）</el-radio-button>
        </el-radio-group>
      </div>
      <div class="re-toolbar">
        <el-input
          v-model="store.oppFilter.keyword"
          placeholder="搜索客户称呼/标题/手机号"
          clearable
          style="width: 220px"
          @keyup.enter="loadOpportunities"
        />
        <el-select v-model="store.oppFilter.stage" clearable placeholder="全部阶段" style="width: 135px" @change="loadOpportunities">
          <el-option v-for="s in STAGE_OPTIONS" :key="s.value" :label="s.label" :value="s.value" />
        </el-select>
        <el-button @click="loadOpportunities">查询</el-button>
        <el-button v-if="(!handle || ['opportunities','families'].includes(page)) && auth.hasPermission('biz_real_estate:create')" type="primary" @click="createVisible = true">登记客户</el-button>
      </div>
    </div>

    <el-alert v-if="oppError" :title="oppError" type="error" :closable="false" style="margin-bottom: 12px" />

    <!-- 我的客户主列表 -->
    <el-card v-if="store.oppFilter.subView === 'list'" shadow="never">
      <el-table v-loading="loading" :data="rows" size="small" border @row-click="selectOpportunity">
        <el-table-column prop="opportunityCode" label="编号" width="160" />
        <el-table-column label="购房计划" min-width="200">
          <template #default="{ row }">
            <div style="display: flex; align-items: center; gap: 6px">
              <strong>{{ row.title }}</strong>
              <el-tag v-if="row.summaryRestricted" size="small" type="warning">仅摘要</el-tag>
            </div>
            <div class="re-muted">{{originLabel(row.originChannel)}}{{row.originalSource && row.originalSource!==row.originChannel && row.originalSource!=='UNKNOWN'?' · '+row.originalSource:''}} · 负责人：{{ row.ownerUserName || "-" }}</div>
          </template>
        </el-table-column>
        <el-table-column label="预算区间（元）" min-width="180">
          <template #default="{ row }">{{ formatExactMoneyRange(row.budgetMin, row.budgetMax) }}</template>
        </el-table-column>
        <el-table-column label="阶段与意向" width="140">
          <template #default="{ row }">
            <el-tag size="small" effect="plain">{{ stageLabel(row.stage) }}</el-tag>
            <div class="re-muted" style="font-size: 12px">{{ "★".repeat(Math.max(1, Math.min(5, row.intentLevel || 3))) }}</div>
          </template>
        </el-table-column>
        <el-table-column prop="nextAction" label="下一步计划" min-width="170" />
        <el-table-column label="工作流快捷操作" min-width="290" fixed="right">
          <template #default="{ row }">
            <el-button size="small" link type="primary" @click.stop="openFromQueue(row.id)">{{handle ? pageLabel : "档案工作台"}}</el-button>
            <el-button size="small" link type="primary" @click.stop="openDetail(row.id, 'followups')">记跟进/录音</el-button>
            <el-button size="small" link type="success" @click.stop="emit('scheduleVisit', row.id)">约带看</el-button>
            <el-button size="small" link type="warning" @click.stop="emit('goMatch', row.id)">选房</el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-card>

    <!-- 待接派单 & 公海领取 -->
    <el-row v-else :gutter="14">
      <el-col :xs="24" :lg="10">
        <el-card shadow="never">
          <template #header><strong>待接收派单与交接（{{ pendingAssignments.length }}）</strong></template>
          <el-empty v-if="!pendingAssignments.length" description="暂无待确认接收的派单" />
          <div v-for="pa in pendingAssignments" :key="pa.id" class="re-row-box">
            <div>
              <strong>机会 #{{ pa.opportunityId }}</strong> · {{ pa.transferMode }}
              <div class="re-muted">{{ pa.reason || "公司派单转交" }}</div>
            </div>
            <div class="re-toolbar">
              <el-button size="small" type="primary" @click="handleAssignment(pa.id, true)">接收客户</el-button>
              <el-button size="small" @click="handleAssignment(pa.id, false)">婉拒退回</el-button>
            </div>
          </div>
        </el-card>
      </el-col>
      <el-col :xs="24" :lg="14">
        <el-card shadow="never">
          <template #header><strong>待接购房需求（{{ poolTotal }} 条）</strong> <el-button link @click="router.push({path:'/crm/customer',query:{pool:'people'}})">待领客户</el-button></template>
          <div v-if="auth.hasPermission('biz_real_estate:manage') || auth.hasPermission('biz_real_estate:team')" class="re-toolbar"><el-input v-model="newPoolName" placeholder="新公海名称"/><el-button :disabled="!newPoolName.trim()" @click="addStorePool">建立门店公海</el-button></div>
          <el-table :data="poolRows" size="small" border>
            <el-table-column prop="opportunityCode" label="编号" width="150" />
            <el-table-column prop="stage" label="阶段" width="100" />
            <el-table-column prop="budgetBand" label="预算档" width="130" />
            <el-table-column prop="dropReason" label="落海说明" min-width="150" />
            <el-table-column label="操作" width="110">
              <template #default="{ row }">
                <el-button size="small" type="primary" link @click="claimFromPool(row.opportunityId)">认领跟进</el-button>
              </template>
            </el-table-column>
          </el-table>
          <el-pagination v-if="poolTotal>50" v-model:current-page="poolPage" :page-size="50" :total="poolTotal" layout="prev,pager,next" @current-change="loadOpportunities"/>
        </el-card>
      </el-col>
    </el-row>

    <!-- 客户闭环工作台抽屉 -->
    <el-drawer v-model="detailVisible" @closed="closeDetail" :title="`客户档案工作台 · ${detail?.title || ''}`" size="820px">
      <template v-if="detail">
        <el-alert v-if="detail.summaryRestricted" title="该档案启用了「仅摘要可见」，部分敏感明细已脱敏。" type="warning" :closable="false" style="margin-bottom: 12px" />

        <div class="re-drawer-actions">
          <el-button type="success" size="small" @click="emit('scheduleVisit', detail.id)">去约带看</el-button>
          <el-button type="primary" size="small" @click="emit('goMatch', detail.id)">帮他选房</el-button>
          <el-button type="warning" size="small" @click="emit('goTrade', detail.id)">发起报备/报价交易</el-button>
          <el-button size="small" @click="assignDialogVisible = true">派单/转交</el-button>
          <el-button v-if="detail.primaryCustomerId && !detail.summaryRestricted" size="small" @click="router.push({path:'/crm/customer',query:{customerId:detail.primaryCustomerId}})">查看 CRM 客户</el-button>
          <el-button v-if="!detail.summaryRestricted && auth.hasPermission('biz_real_estate:pool')" size="small" type="danger" plain @click="openDrop">交出这条购房需求</el-button>
          <el-button
            v-if="!detail.summaryRestricted"
            size="small"
            plain
            @click="handleToggleVisibility(detail.visibilityScope === 'SUMMARY_ONLY' ? 'PUBLIC' : 'SUMMARY_ONLY')"
          >
            {{ detail.visibilityScope === "SUMMARY_ONLY" ? "改为公开详情" : "设为仅摘要" }}
          </el-button>
        </div>

        <el-tabs v-model="detailTab">
          <!-- Tab 1: 档案编辑与全周期维护 -->
          <el-tab-pane label="档案与需求编辑" name="profile">
            <section v-if="latestRecommendation && !detail.summaryRestricted" class="re-customer-match">
              <strong>符合当前需求的房源</strong>
              <p v-if="latestRecommendation.status !== 'ACTIVE'">{{ latestRecommendation.invalidReason || '房态或客户需求已更新。' }}</p>
              <template v-else>
                <p v-for="item in latestRecommendation.topRecommendations" :key="item.unit.id">
                  {{ item.projectName }} · {{ item.unit.unitLabel }} · {{ item.unit.layoutText }} · {{ item.unit.totalPrice }} 元
                  <small>{{ item.matchReason }} · 房态核验 {{ String(item.unit.lastVerifiedAt || '').replace('T',' ') }}</small>
                </p>
                <p v-if="!latestRecommendation.topRecommendations.length">当前没有匹配房源。</p>
              </template>
              <p v-for="q in latestRecommendation.followUpQuestions" :key="q">{{ q }}</p>
              <el-button link type="primary" @click="emit('goMatch', detail.id)">打开选房工作台</el-button>
            </section>
            <el-form label-width="110px" size="small" style="max-width: 680px">
              <el-form-item label="购房计划标题" required>
                <el-input v-model="editForm.title" />
              </el-form-item>
              <el-row :gutter="12">
                <el-col :span="12">
                  <el-form-item label="所处阶段">
                    <el-select v-model="editForm.stage" style="width: 100%">
                      <el-option v-for="s in STAGE_OPTIONS" :key="s.value" :label="s.label" :value="s.value" />
                    </el-select>
                  </el-form-item>
                </el-col>
                <el-col :span="12">
                  <el-form-item label="客户意向度">
                    <el-rate v-model="editForm.intentLevel" :max="5" />
                  </el-form-item>
                </el-col>
              </el-row>
              <el-row :gutter="12">
                <el-col :span="12">
                  <el-form-item label="购房目的">
                    <el-select v-model="editForm.purpose" style="width: 100%">
                      <el-option label="首次自住刚需 SELF_USE" value="SELF_USE" />
                      <el-option label="学区/改善置换 IMPROVE" value="IMPROVE" />
                      <el-option label="资产配置/投资 INVEST" value="INVEST" />
                    </el-select>
                  </el-form-item>
                </el-col>
                <el-col :span="12">
                  <el-form-item label="付款意向">
                    <el-select v-model="editForm.paymentMethod" style="width: 100%">
                      <el-option label="商业/组合按揭 MORTGAGE" value="MORTGAGE" />
                      <el-option label="全款购置 FULL" value="FULL" />
                      <el-option label="首付分期 INSTALLMENT" value="INSTALLMENT" />
                    </el-select>
                  </el-form-item>
                </el-col>
              </el-row>
              <el-form-item label="预算区间(元)">
                <div class="re-toolbar">
                  <ReMoneyInput v-model="editForm.budgetMin" placeholder="最低预算" />
                  <span>~</span>
                  <ReMoneyInput v-model="editForm.budgetMax" placeholder="最高预算" />
                </div>
              </el-form-item>
              <el-form-item label="卖旧买新依赖">
                <div class="re-toolbar" style="width: 100%">
                  <el-switch v-model="editForm.oldHomeSaleDependent" active-text="需先卖旧房筹款" />
                  <el-input v-if="editForm.oldHomeSaleDependent" v-model="editForm.oldHomeNotes" placeholder="旧房小区/挂牌价及进展备注" style="flex: 1" />
                </div>
              </el-form-item>
              <el-form-item label="下一步计划">
                <el-input v-model="editForm.nextAction" placeholder="如：周六安排全家二看 12# 样板间" />
              </el-form-item>
              <el-form-item>
                <el-button type="primary" :loading="saving" @click="saveDetailEdits">保存客户需求修改</el-button>
              </el-form-item>
            </el-form>

            <el-divider content-position="left">业绩贡献分拆链</el-divider>
            <el-table :data="detailContributions" size="small" border>
              <el-table-column prop="roleType" label="贡献角色" width="130" />
              <el-table-column prop="userName" label="人员" width="120" />
              <el-table-column prop="weightPct" label="参考权重%" width="100" />
              <el-table-column prop="note" label="依据" min-width="180" />
            </el-table>
          </el-tab-pane>

          <!-- Tab 2: 家庭成员与共同诉求 -->
          <el-tab-pane label="家庭成员与诉求" name="members">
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
              <el-table-column prop="requirementLevel" label="刚性度" width="95" />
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

          <!-- Tab 3: 跟进历史 + 现场录音 + AI 复盘 -->
          <el-tab-pane label="跟进与现场录音" name="followups">
            <div class="re-toolbar" style="margin-bottom: 10px; justify-content: space-between">
              <strong>跟进记录</strong>
              <el-button v-if="!detail.summaryRestricted && auth.hasPermission('biz_real_estate:followup')" size="small" type="primary" @click="openFollowUpModal">记一次跟进</el-button>
            </div>
            <p v-if="detail.summaryRestricted">当前只可查看客户摘要</p>
            <ReFollowUpHistory v-else-if="detailVisible && detailTab==='followups'" :key="detail.id" :opportunity-id="detail.id" :revision="detailRevision"/>

            <el-row v-if="!detail.summaryRestricted" :gutter="12">
              <el-col :xs="24" :lg="16">
                <ReVisitRecordingPanel v-if="detailVisible && detailTab === 'followups' && !detail.summaryRestricted"
                  :key="detail.id" :opportunity-id="detail.id" @confirmed="openDetail(detail.id, 'followups')" />
              </el-col>
              <el-col :xs="24" :lg="8">
                <el-card shadow="never">
                  <template #header><strong>AI 口述复盘转入档</strong></template>
                  <el-input v-model="aiTranscript" type="textarea" :rows="3" placeholder="输入带看后语音转写原话..." style="margin-bottom: 8px" />
                  <el-button size="small" type="primary" @click="runAiRecap">生成 AI 复盘草稿</el-button>
                  <div v-if="aiDraft" style="margin-top: 8px">
                    <p>{{['rule-fallback','manual-review'].includes(aiDraft.modelId || '')?'口述摘录，待人工核对':'模型整理，待人工核对'}}</p><label>写入本次跟进的内容</label>
                    <el-input v-model="aiEditedSummary" type="textarea" :rows="2" style="margin-bottom: 6px" />
                    <div v-if="recapFields.preferences.length"><label>勾选已核实的客户需求</label><el-checkbox-group v-model="selectedNeeds"><el-checkbox v-for="q in recapFields.preferences" :key="q" :value="q">{{q}}</el-checkbox></el-checkbox-group></div>
                    <label>已约定的下一步</label><el-input v-model="recapNextAction" placeholder="没有约定可留空"/>
                    <label>下次联系时间</label><el-date-picker v-model="recapDueAt" type="datetime" placeholder="时间未定可留空" format="YYYY-MM-DD HH:mm" value-format="YYYY-MM-DDTHH:mm:ss" />
                    <el-button size="small" type="success" @click="confirmAiRecap">核对写入正式跟进</el-button>
                  </div>
                </el-card>
              </el-col>
            </el-row>
          </el-tab-pane>

          <!-- Tab 4: 档案查重、合并与拆档 -->
          <el-tab-pane label="查重合并与拆档" name="dedup">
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
          <el-tab-pane label="购房情况汇总" name="situation">
            <RealEstateV13Panel
              mode="situation"
              :default-opportunity-id="detail.id"
              :opportunities="rows"
              :units="[]"
              :orders="[]"
              :ledgers="[]"
            />
          </el-tab-pane>
        </el-tabs>
      </template>
    </el-drawer>

    <!-- 新建客户弹窗 -->
    <el-dialog v-model="createVisible" title="登记新购房客户（先填称呼与来源，细节可后补）" width="580px" align-center>
      <el-form label-width="115px">
        <el-form-item v-if="familyOptions.length>1" label="购房家庭" required>
          <el-select v-model="existingFamilyId" placeholder="根据已有需求选择家庭"><el-option v-for="f in familyOptions" :key="f.familyId" :value="f.familyId!" :label="f.title+' · 家庭 '+f.familyId"/></el-select>
        </el-form-item>
        <el-form-item label="主客户称呼" required><el-input v-model="createForm.customerSalutation" placeholder="如：陈女士" /></el-form-item>
        <el-form-item label="联系电话"><el-input v-model="createForm.customerMobile" placeholder="输入后系统自动加密并查重" /></el-form-item>
        <el-form-item label="联系授权"><el-checkbox v-model="primaryContactConsent">主客户本人已口头同意联系与选房</el-checkbox></el-form-item>
        <el-form-item label="购房计划标题"><el-input v-model="createForm.title" placeholder="选填，默认按客户称呼命名" /></el-form-item>
        <el-form-item label="最初获客渠道"><el-select v-model="createForm.sourceType"><el-option v-for="c in originChannels" :key="c.value" :label="c.label" :value="c.value"/></el-select></el-form-item>
        <el-form-item label="来源说明"><el-input v-model="createForm.originalSource" placeholder="选填，如公司分派的春季展会名单"/></el-form-item>
        <el-form-item label="预算区间(元)">
          <div class="re-toolbar">
            <ReMoneyInput v-model="createForm.budgetMin" placeholder="最低(元)" />
            <span>~</span>
            <ReMoneyInput v-model="createForm.budgetMax" placeholder="最高(元)" />
          </div>
        </el-form-item>
        <el-form-item label="客户确定的户型"><el-select v-model="hardNeeds.bedrooms" clearable placeholder="室数不限"><el-option v-for="n in 9" :key="n" :value="n+'室'" :label="n+'室'" /></el-select></el-form-item>
        <el-form-item label="产品类型"><el-select v-model="hardNeeds.product" clearable placeholder="类型不限"><el-option v-for="t in ['住宅','公寓','别墅','商铺','写字楼','车位','储藏室']" :key="t" :value="t" /></el-select></el-form-item>
        <el-form-item label="建筑面积（㎡）"><div class="re-toolbar"><el-input v-model="hardNeeds.minArea" type="number" min="1" placeholder="至少" /><el-input v-model="hardNeeds.maxArea" type="number" min="1" placeholder="至多" /></div></el-form-item>
        <el-form-item label="意向楼盘"><el-select v-model="chosenProjects" multiple filterable remote value-key="projectCode" :remote-method="findProjects" placeholder="输入案名或项目编码搜索"><el-option v-for="p in projectChoices" :key="p.projectCode" :label="p.projectName+' · '+p.projectCode" :value="p"/></el-select></el-form-item>
        <div v-for="(member,index) in createMembers" :key="index"><el-form-item label="家庭成员"><el-input v-model="member.salutation" placeholder="无电话可只填称谓，如：母亲"/></el-form-item><el-form-item label="成员专属诉求"><el-input v-model="member.preference" placeholder="如不希望西晒"/><el-button v-if="createMembers.length>1" link @click="createMembers.splice(index,1)">移除此成员</el-button></el-form-item></div>
        <el-form-item><el-button @click="createMembers.push({salutation:'',preference:''})">再添一位家庭成员</el-button></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="createVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="submitCreate">确认建档</el-button>
      </template>
    </el-dialog>

    <!-- 结构化记跟进弹窗 -->
    <el-dialog v-model="followUpDialogVisible" title="登记联系跟进与下一步承诺" width="560px" align-center>
      <el-form label-width="105px" size="small">
        <el-row :gutter="12">
          <el-col :span="12">
            <el-form-item label="联系渠道">
              <el-select v-model="followUpForm.channel" style="width: 100%">
                <el-option label="电话" value="PHONE" />
                <el-option label="微信" value="WECHAT" />
                <el-option label="案场面谈" value="IN_PERSON" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="沟通有效性">
              <el-switch v-model="followUpForm.effectiveComm" active-text="有效触达" inactive-text="未接/无效" />
            </el-form-item>
          </el-col>
        </el-row>
        <el-row :gutter="12">
          <el-col :span="12">
            <el-form-item label="推进阶段">
              <el-select v-model="followUpForm.stageAfter" clearable :disabled="['SUBSCRIBED','SIGNED'].includes(detail?.stage || '')" :placeholder="'维持当前阶段（' + stageLabel(detail?.stage) + '）'" style="width: 100%">
                <el-option v-for="s in followUpStageOptions" :key="s.value" :label="s.label" :value="s.value" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="更新意向度">
              <el-rate v-model="followUpForm.intentLevel" :max="5" />
            </el-form-item>
          </el-col>
        </el-row>
        <el-form-item label="沟通结果" required><el-input v-model="followUpForm.quoteOrSummary" type="textarea" :rows="3" placeholder="记录客户核心反馈或拒绝原因" /></el-form-item>
        <el-form-item label="关注点与异议"><el-input v-model="followUpForm.interestsAndObjections" placeholder="如：认可户型但顾虑首付时间" /></el-form-item>
        <el-form-item label="是否暂缓">
          <el-switch v-model="followUpForm.deferred" active-text="暂缓联系" />
        </el-form-item>
        <el-form-item v-if="followUpForm.deferred" label="暂缓原因"><el-input v-model="followUpForm.deferReason" /></el-form-item>
        <template v-else>
          <el-form-item label="下次跟进内容"><el-input v-model="followUpForm.nextAction" placeholder="如：下周三发送两套贷款方案" /></el-form-item>
          <el-form-item label="约定联系时间">
            <el-date-picker v-model="followUpForm.nextDueAt" type="datetime" format="YYYY-MM-DD HH:mm" value-format="YYYY-MM-DDTHH:mm:ss" style="width: 100%" />
          </el-form-item>
        </template>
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

    <el-dialog v-model="dropDialogVisible" title="交出这条购房需求" width="440px" align-center>
      <p>{{ detail?.title }} · {{ detail?.opportunityCode }}</p>
      <el-form label-position="top">
        <el-form-item label="目标公海" required><el-select v-model="dropPool"><el-option v-for="p in poolChoices" :key="p.id" :value="p.id" :label="p.poolName"/></el-select></el-form-item>
        <el-form-item label="交接原因" required><el-input v-model="dropReason" type="textarea"/></el-form-item>
        <el-form-item label="待办事项（每行一项）"><el-input v-model="dropNotes" type="textarea"/></el-form-item>
        <el-form-item label="预约接办人"><el-select v-model="delegate" clearable filterable placeholder="有未履约预约时请选择"><el-option v-for="u in teamChoices" :key="u.id" :value="u.id" :label="u.nickname || u.username"/></el-select></el-form-item>
        <el-alert v-if="dropError" :title="dropError" type="warning" :closable="false"/>
      </el-form>
      <template #footer>
        <el-button @click="dropDialogVisible = false">取消</el-button>
        <el-button type="danger" :loading="saving" :disabled="!dropPool || !dropReason.trim()" @click="submitDropToPool">确认交接</el-button>
      </template>
    </el-dialog>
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
  margin-bottom: 12px;
  padding-bottom: 10px;
  border-bottom: 1px solid #e2e8f0;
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
</style>
