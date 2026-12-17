<script setup lang="ts">
import { computed, onActivated, onMounted, reactive, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useMenuStore } from "@/stores/modules/menu";
import { useAuthStore } from "@/stores/modules/auth";
import { listReOpportunities, type ReOpportunitySummary } from "@/api/modules/real-estate";
import { crmStageLabel } from "../../../../shared/real-estate/crm";
import { formatDateShort, formatDateTime, formatEnumLabel } from "@/utils/display-format";
import { ElMessage, ElMessageBox } from "element-plus";
import {
  ArrowDown,
  Calendar,
  ChatRound,
  Check,
  Close,
  Delete,
  Document,
  Download,
  Lock,
  MagicStick,
  Money,
  Phone,
  Plus,
  RefreshRight,
  Search,
  Share,
  TrendCharts,
  Unlock,
  UserFilled,
  Wallet
} from "@element-plus/icons-vue";
import WorkspacePanel from "@/components/platform/WorkspacePanel.vue";
import {
  addCrmFollowUpRecord,
  approveCrmContract,
  approveCrmReceivable,
  claimCrmCustomer,
  convertClueToCustomer,
  createCrmBusiness,
  createCrmClue,
  createCrmContract,
  createCrmCustomer,
  createCrmReceivable,
  deleteCrmBusiness,
  deleteCrmClue,
  deleteCrmContract,
  deleteCrmCustomer,
  deleteCrmReceivable,
  getCrmQuickPhrases,
  getCrmStatistics,
  listCrmBusinesses,
  listCrmClues,
  listCrmContracts,
  listCrmCustomers,
  listCrmFollowUpRecords,
  listCrmReceivables,
  estateWorkspaceEnabled,
  returnCustomerToPool,
  toggleCustomerLock,
  updateCrmBusinessStage,
  updateCrmQuickPhrases
} from "@/api/modules/crm";
import type {
  CrmBusinessRow,
  CrmClueRow,
  CrmContractRow,
  CrmCustomerRow,
  CrmFollowUpRecordRow,
  CrmReceivableRow,
  CrmStatistics
} from "@/api/modules/crm";
import ExportDialog from "@/components/platform/ExportDialog.vue";
import { fetchCrmCopilotSuggestion, type KnowledgeCitation } from "@/api/modules/ai";

const route = useRoute();
const router = useRouter(), menus = useMenuStore(), auth = useAuthStore();
const demandPath = "/apps/real_estate/customers/opportunities";
const integrationEnabled = ref(false);
const canSeeDemands = computed(() => integrationEnabled.value && menus.enabledMenus.some(m => m.routePath === demandPath));
const canSeePool = computed(() => integrationEnabled.value && menus.enabledMenus.some(m => m.routePath === "/apps/real_estate/customers/pool"));
const demands = ref<ReOpportunitySummary[]>([]);
const demandIssue = ref("");
async function openDemand(id?: number) {
  const target = currentFollowUpTarget.value;
  const filters={pool:customerPoolFilter.value===1?"people":undefined,search:customerSearch.value||undefined,level:customerLevelFilter.value||undefined,customerPage:crmPage.value>1?String(crmPage.value):undefined};
  await router.replace({query:{...route.query,...filters,customerId:target.bizId,opportunityId:id}});
  void router.push(id ? demandPath+"/"+id : {path:demandPath, query:{...filters,customerId:target.bizId,salutation:target.title,intent:"create"}});
}
const activeTab = ref<"customers" | "clues" | "businesses" | "contracts" | "receivables">("customers");
const loading = ref(false);
const exportDialogVisible = ref(false);
function maskMobile(phone?: string | null): string {
  const raw = String(phone || "").trim();
  if (!raw) return "-";
  return raw.replace(/^(\d{3})\d{4}(\d{4})$/, "$1****$2");
}

function formatOwnerName(owner?: string | null, isPool?: number): string {
  if (isPool === 1 || !owner) return "公海池";
  const key = owner.trim().toLowerCase();
  if (key === "admin") return "系统管理员";
  if (key === "lead_gateway") return "线索网关";
  return owner;
}

const crmExportSourceCode = computed(() => {
  const map: Record<string, string> = {
    customers: "crm_customer",
    clues: "crm_clue",
    businesses: "crm_business",
    contracts: "crm_contract",
    receivables: "crm_receivable"
  };
  return map[activeTab.value] || "crm_customer";
});

function syncTabFromRoute() {
  const p = route.path.toLowerCase();
  if (p.includes("clue")) activeTab.value = "clues";
  else if (p.includes("business")) activeTab.value = "businesses";
  else if (p.includes("contract")) activeTab.value = "contracts";
  else if (p.includes("receivable")) activeTab.value = "receivables";
  else activeTab.value = "customers";
}

watch(() => route.path, () => {
  syncTabFromRoute();
  refreshAll();
});

// 统计指标
const stats = ref<CrmStatistics>({
  totalCustomerCount: 0,
  poolCustomerCount: 0,
  totalClueCount: 0,
  totalBusinessAmount: 0,
  contractWonAmount: 0,
  receivableReceivedAmount: 0,
  receivablePendingAmount: 0
});

// 1. 客户与公海池
const customers = ref<CrmCustomerRow[]>([]);
const customerPoolFilter = ref<number>(0); // 0: 我的客户, 1: 公海池
const customerSearch = ref(typeof route.query.search==="string" ? route.query.search : "");
watch(()=>route.query.pool, p=>{if(p==="people"){customerPoolFilter.value=1;void loadCustomers();}}, {flush:"post"});
const customerLevelFilter = ref(typeof route.query.level==="string" ? route.query.level : "");
const customerDialogVisible = ref(false);
const industryMap: Record<string, string> = {
  REAL_ESTATE: "房地产",
  NEW_ENERGY: "新能源科技",
  INTERNET: "互联网/信息",
  MANUFACTURING: "智能制造",
  SUPPLY_CHAIN: "数智供应链",
  TELECOM: "通信网络",
  FINANCE: "金融服务",
  HEALTHCARE: "医疗健康",
  DEFAULT: "信息技术"
};

function formatIndustry(val?: string) {
  if (!val || val === "DEFAULT") return "信息技术";
  return industryMap[val.toUpperCase()] || formatEnumLabel(val);
}

const customerForm = reactive({
  customerType: "PERSON",
  name: "",
  industry: "",
  level: "B",
  source: "UNKNOWN",
  mobile: "",
  telephone: "",
  email: "",
  address: "",
  remark: ""
});

// 2. 线索
const clues = ref<CrmClueRow[]>([]);
const clueStatusFilter = ref("");
const clueSearch = ref("");
const clueDialogVisible = ref(false);
const clueForm = reactive({
  name: "",
  contactName: "",
  mobile: "",
  telephone: "",
  email: "",
  address: "",
  source: "ONLINE",
  remark: ""
});

// 3. 商机
const businesses = ref<CrmBusinessRow[]>([]);
const businessStageFilter = ref("");
const businessSearch = ref("");
const businessDialogVisible = ref(false);
const businessForm = reactive({
  name: "",
  customerId: 1,
  totalPrice: 100000,
  dealDate: "",
  stage: "INITIAL",
  winRate: 20,
  remark: ""
});

const stageDialogVisible = ref(false);
const currentBusiness = ref<CrmBusinessRow | null>(null);
const stageForm = reactive({
  stage: "PROPOSAL",
  winRate: 60,
  lossReason: ""
});

// 4. 合同
const contracts = ref<CrmContractRow[]>([]);
const contractStatusFilter = ref("");
const contractSearch = ref("");
const contractDialogVisible = ref(false);
const contractForm = reactive({
  name: "",
  customerId: 1,
  businessId: 1,
  totalPrice: 200000,
  startTime: "",
  endTime: "",
  remark: ""
});

// 5. 回款
const receivables = ref<CrmReceivableRow[]>([]);
const receivableStatusFilter = ref("");
const receivableDialogVisible = ref(false);
const receivableForm = reactive({
  contractId: 1,
  price: 50000,
  returnTime: "",
  payType: "BANK_TRANSFER",
  remark: ""
});

// 6. 跟进记录抽屉
const followUpDrawerVisible = ref(false);
const currentFollowUpTarget = ref<{ bizType: string; bizId: number; title: string }>({
  bizType: "CUSTOMER",
  bizId: 0,
  title: ""
});
const followUpRecords = ref<CrmFollowUpRecordRow[]>([]);
const followUpForm = reactive({
  followType: "CALL",
  content: "",
  nextContactTime: ""
});

// 7. 外勤快捷常用语配置
const phrasesDialogVisible = ref(false);
const savingPhrases = ref(false);
const configuredPhrases = ref<string[]>([]);

async function openPhrasesConfigModal() {
  phrasesDialogVisible.value = true;
  try {
    const res = await getCrmQuickPhrases();
    configuredPhrases.value = res.data && res.data.length > 0 ? [...res.data] : [
      "完成现场产品功能演示，信息化负责人对多部门协同流程评价良好",
      "已同步二期项目方案及商务报价单，待采购委员会例会审核",
      "拜访业务部门主管，就日常物资申领与审批流转完成需求调研",
      "系统上线试运行回访，各部门操作顺畅，无异常工单留存"
    ];
  } catch {
    configuredPhrases.value = [
      "完成现场产品功能演示，信息化负责人对多部门协同流程评价良好",
      "已同步二期项目方案及商务报价单，待采购委员会例会审核",
      "拜访业务部门主管，就日常物资申领与审批流转完成需求调研",
      "系统上线试运行回访，各部门操作顺畅，无异常工单留存"
    ];
  }
}

async function handleSavePhrases() {
  const valid = configuredPhrases.value.map(s => s.trim()).filter(Boolean);
  if (valid.length === 0) {
    ElMessage.warning("请至少保留一条常用纪要");
    return;
  }
  savingPhrases.value = true;
  try {
    const res = await updateCrmQuickPhrases(valid);
    configuredPhrases.value = res.data || valid;
    ElMessage.success("外勤常用跟进纪要已保存并下发至移动端");
    phrasesDialogVisible.value = false;
  } catch (err: any) {
    ElMessage.error(err.message || "保存配置失败");
  } finally {
    savingPhrases.value = false;
  }
}

// 加载统计
async function loadStats() {
  try {
    const res = await getCrmStatistics();
    if (res.data) stats.value = res.data;
  } catch (err: any) {
    console.error("Failed to load CRM stats:", err);
  }
}

// 统一分页
const crmPage = ref(Math.max(1,Number(route.query.customerPage)||1));
const crmPageSize = ref(10);

const currentCrmList = computed(() => {
  switch (activeTab.value) {
    case "customers": return customers.value;
    case "clues": return clues.value;
    case "businesses": return businesses.value;
    case "contracts": return contracts.value;
    case "receivables": return receivables.value;
    default: return [];
  }
});

const paginatedCrmList = computed(() => {
  if (activeTab.value === "customers") return customers.value;
  const start = (crmPage.value - 1) * crmPageSize.value;
  return currentCrmList.value.slice(start, start + crmPageSize.value);
});

watch(activeTab, () => {
  crmPage.value = 1;
});

// 加载客户列表
const hasMoreCustomers = ref(false);
let customerListRequest = 0;
function searchCustomers() {
  crmPage.value=1;
  void loadCustomers();
}
function changeCustomerPage(delta:number) {
  crmPage.value=Math.max(1,crmPage.value+delta);
  void loadCustomers();
}
async function loadCustomers() {
  const ticket=++customerListRequest;
  const page=crmPage.value, size=crmPageSize.value;
  loading.value = true;
  const filters={isPool:customerPoolFilter.value,mine:customerPoolFilter.value===0,
    keyword:customerSearch.value,level:customerLevelFilter.value};
  try {
    const result=await listCrmCustomers({...filters,page,size});
    if(ticket!==customerListRequest)return;
    const rows=result.data || [];
    if (!rows.length && page>1) { searchCustomers();return; }
    customers.value=rows;
    hasMoreCustomers.value=false;
    if (rows.length===size) {
      const next=await listCrmCustomers({...filters,page:page*size+1,size:1});
      if(ticket===customerListRequest)hasMoreCustomers.value=Boolean(next.data?.length);
    }
  } catch (err: any) {
    if(ticket===customerListRequest)ElMessage.error(err.message || "加载客户列表失败");
  } finally {
    if(ticket===customerListRequest)loading.value=false;
  }
}

// 加载线索列表
async function loadClues() {
  loading.value = true;
  try {
    const res = await listCrmClues({
      status: clueStatusFilter.value,
      keyword: clueSearch.value
    });
    clues.value = res.data || [];
  } catch (err: any) {
    ElMessage.error(err.message || "加载线索失败");
  } finally {
    loading.value = false;
  }
}

// 加载商机列表
async function loadBusinesses() {
  loading.value = true;
  try {
    const res = await listCrmBusinesses({
      stage: businessStageFilter.value,
      keyword: businessSearch.value
    });
    businesses.value = res.data || [];
  } catch (err: any) {
    ElMessage.error(err.message || "加载商机失败");
  } finally {
    loading.value = false;
  }
}

// 加载合同列表
async function loadContracts() {
  loading.value = true;
  try {
    const res = await listCrmContracts({
      status: contractStatusFilter.value,
      keyword: contractSearch.value
    });
    contracts.value = res.data || [];
  } catch (err: any) {
    ElMessage.error(err.message || "加载合同失败");
  } finally {
    loading.value = false;
  }
}

// 加载回款列表
async function loadReceivables() {
  loading.value = true;
  try {
    const res = await listCrmReceivables({
      status: receivableStatusFilter.value
    });
    receivables.value = res.data || [];
  } catch (err: any) {
    ElMessage.error(err.message || "加载回款失败");
  } finally {
    loading.value = false;
  }
}

function refreshAll() {
  loadStats();
  if (activeTab.value === "customers") loadCustomers();
  else if (activeTab.value === "clues") loadClues();
  else if (activeTab.value === "businesses") loadBusinesses();
  else if (activeTab.value === "contracts") loadContracts();
  else if (activeTab.value === "receivables") loadReceivables();
}

// 客户操作
async function handleCreateCustomer() {
  if (!customerForm.name.trim()) {
    ElMessage.warning("请填写客户名称");
    return;
  }
  try {
    await createCrmCustomer(customerForm);
    ElMessage.success("客户建档成功");
    customerDialogVisible.value = false;
    loadCustomers();
    loadStats();
  } catch (err: any) {
    ElMessage.error(err.message || "创建客户失败");
  }
}

async function handleClaim(row: CrmCustomerRow) {
  try {
    await claimCrmCustomer(row.id);
    ElMessage.success(`抢单成功！客户 [${row.name}] 已转入您的名下`);
    loadCustomers();
    loadStats();
  } catch (err: any) {
    ElMessage.error(err.message || "抢单失败");
  }
}

async function handleReturnToPool(row: CrmCustomerRow) {
  try {
    const answer = await ElMessageBox.prompt(`将交出「${row.name}」的客户维护权，请填写交接原因。`, "将整位客户转入公海", {
      inputValidator: value => Boolean(value?.trim() && value.trim().length <= 256) || "请输入 1 至 256 字的交接原因",
      confirmButtonText: "确认退回",
      cancelButtonText: "取消",
      type: "warning"
    });
    await returnCustomerToPool(row.id, answer.value.trim());
    ElMessage.success("已退回公海池");
    loadCustomers();
    loadStats();
  } catch (err: any) {
    if (canSeeDemands.value && String(err?.response?.data?.code || err?.message).match(/MULTI_OPPORTUNITY_POOL_CONFLICT|ACTIVE_OPPORTUNITY|购房|房产/)) {
      await openFollowUpDrawer("CUSTOMER", row.id, row.name);
    }
    if (err !== "cancel") ElMessage.error(err.message || "操作失败");
  }
}

async function handleToggleLock(row: CrmCustomerRow) {
  try {
    await toggleCustomerLock(row.id);
    ElMessage.success(row.lockStatus === 1 ? "已解除客户锁定" : "已锁定客户（锁定后不可退入公海）");
    loadCustomers();
  } catch (err: any) {
    ElMessage.error(err.message || "切换锁定状态失败");
  }
}

// 线索操作
async function handleCreateClue() {
  if (!clueForm.name.trim() || !clueForm.contactName.trim()) {
    ElMessage.warning("请填写线索名称与联系人");
    return;
  }
  try {
    await createCrmClue(clueForm);
    ElMessage.success("线索录入成功");
    clueDialogVisible.value = false;
    loadClues();
    loadStats();
  } catch (err: any) {
    ElMessage.error(err.message || "创建线索失败");
  }
}

async function handleConvertClue(row: CrmClueRow) {
  try {
    await ElMessageBox.confirm(`确认将线索 [${row.name}] 一键转为正式企业客户吗？`, "线索转化", {
      confirmButtonText: "确认转化",
      cancelButtonText: "取消",
      type: "info"
    });
    await convertClueToCustomer(row.id);
    ElMessage.success("转化成功！已自动建档为正式客户并建立跟踪记录");
    loadClues();
    loadStats();
  } catch (err: any) {
    if (err !== "cancel") ElMessage.error(err.message || "转化失败");
  }
}

// 商机操作
async function handleCreateBusiness() {
  if (!businessForm.name.trim()) {
    ElMessage.warning("请填写商机名称");
    return;
  }
  try {
    await createCrmBusiness(businessForm);
    ElMessage.success("商机创建成功");
    businessDialogVisible.value = false;
    loadBusinesses();
    loadStats();
  } catch (err: any) {
    ElMessage.error(err.message || "创建商机失败");
  }
}

function openStageDialog(row: CrmBusinessRow) {
  currentBusiness.value = row;
  stageForm.stage = row.stage;
  stageForm.winRate = row.winRate;
  stageForm.lossReason = row.lossReason || "";
  stageDialogVisible.value = true;
}

async function handleUpdateStage() {
  if (!currentBusiness.value) return;
  try {
    await updateCrmBusinessStage(currentBusiness.value.id, stageForm);
    ElMessage.success("商机阶段流转更新成功");
    stageDialogVisible.value = false;
    loadBusinesses();
    loadStats();
  } catch (err: any) {
    ElMessage.error(err.message || "更新商机阶段失败");
  }
}

// 合同操作
async function handleCreateContract() {
  if (!contractForm.name.trim()) {
    ElMessage.warning("请填写合同名称");
    return;
  }
  try {
    await createCrmContract(contractForm);
    ElMessage.success("合同拟定成功，已发起审批流");
    contractDialogVisible.value = false;
    loadContracts();
    loadStats();
  } catch (err: any) {
    ElMessage.error(err.message || "创建合同失败");
  }
}

async function handleApproveContract(row: CrmContractRow, approve: boolean) {
  try {
    await approveCrmContract(row.id, approve);
    ElMessage.success(approve ? "合同审批通过并已正式生效" : "合同已驳回");
    loadContracts();
    loadStats();
  } catch (err: any) {
    ElMessage.error(err.message || "审批失败");
  }
}

// 回款操作
async function handleCreateReceivable() {
  try {
    await createCrmReceivable(receivableForm);
    ElMessage.success("回款单据已提交，等待财务复核");
    receivableDialogVisible.value = false;
    loadReceivables();
    loadStats();
  } catch (err: any) {
    ElMessage.error(err.message || "提交回款失败");
  }
}

async function handleApproveReceivable(row: CrmReceivableRow) {
  try {
    await approveCrmReceivable(row.id);
    ElMessage.success("财务到账复核完成，已完成该笔回款核销");
    loadReceivables();
    loadStats();
  } catch (err: any) {
    ElMessage.error(err.message || "核销失败");
  }
}

// 统一删除操作
async function handleDeleteCustomer(row: CrmCustomerRow) {
  try {
    await ElMessageBox.confirm(`确定要删除客户档案【${row.name}】吗？删除后数据将移至系统回收站，可随时安全还原。`, "删除客户确认", {
      confirmButtonText: "确定删除",
      cancelButtonText: "取消",
      type: "warning"
    });
    await deleteCrmCustomer(row.id);
    ElMessage.success("客户档案已移入回收站");
    loadCustomers();
    loadStats();
  } catch (err: any) {
    if (err !== "cancel") ElMessage.error(err.message || "删除客户失败");
  }
}

async function handleDeleteClue(row: CrmClueRow) {
  try {
    await ElMessageBox.confirm(`确定要删除销售线索【${row.name}】吗？删除后数据将移至系统回收站。`, "删除线索确认", {
      confirmButtonText: "确定删除",
      cancelButtonText: "取消",
      type: "warning"
    });
    await deleteCrmClue(row.id);
    ElMessage.success("销售线索已移入回收站");
    loadClues();
    loadStats();
  } catch (err: any) {
    if (err !== "cancel") ElMessage.error(err.message || "删除线索失败");
  }
}

async function handleDeleteBusiness(row: CrmBusinessRow) {
  try {
    await ElMessageBox.confirm(`确定要删除商机【${row.name}】吗？删除后数据将移至系统回收站，可随时还原。`, "删除商机确认", {
      confirmButtonText: "确定删除",
      cancelButtonText: "取消",
      type: "warning"
    });
    await deleteCrmBusiness(row.id);
    ElMessage.success("商机已移入回收站");
    loadBusinesses();
    loadStats();
  } catch (err: any) {
    if (err !== "cancel") ElMessage.error(err.message || "删除商机失败");
  }
}

async function handleDeleteContract(row: CrmContractRow) {
  try {
    await ElMessageBox.confirm(`确定要删除商务合同【${row.name}】吗？删除后数据将移至系统回收站。`, "删除合同确认", {
      confirmButtonText: "确定删除",
      cancelButtonText: "取消",
      type: "warning"
    });
    await deleteCrmContract(row.id);
    ElMessage.success("商务合同已移入回收站");
    loadContracts();
    loadStats();
  } catch (err: any) {
    if (err !== "cancel") ElMessage.error(err.message || "删除合同失败");
  }
}

async function handleDeleteReceivable(row: CrmReceivableRow) {
  try {
    await ElMessageBox.confirm(`确定要删除回款单据【${row.receivableNo}】吗？删除后数据将移至系统回收站。`, "删除回款确认", {
      confirmButtonText: "确定删除",
      cancelButtonText: "取消",
      type: "warning"
    });
    await deleteCrmReceivable(row.id);
    ElMessage.success("回款单据已移入回收站");
    loadReceivables();
    loadStats();
  } catch (err: any) {
    if (err !== "cancel") ElMessage.error(err.message || "删除回款失败");
  }
}

// 跟进记录抽屉
const crmCopilotLoading = ref(false);
const crmCopilotAdvice = ref<{
  targetName: string;
  riskLevel: string;
  riskSummary: string;
  suggestedPitch: string;
  policyReferences: KnowledgeCitation[];
  recentContractCount: number;
} | null>(null);

async function loadCrmCopilotAdvice() {
  if (!currentFollowUpTarget.value.bizId) return;
  crmCopilotLoading.value = true;
  try {
    crmCopilotAdvice.value = await fetchCrmCopilotSuggestion(
      currentFollowUpTarget.value.bizType,
      currentFollowUpTarget.value.bizId
    );
  } catch {
    ElMessage.error("生成 AI 话术建议失败");
  } finally {
    crmCopilotLoading.value = false;
  }
}

function applyCopilotPitchToInput() {
  if (crmCopilotAdvice.value?.suggestedPitch) {
    followUpForm.content = crmCopilotAdvice.value.suggestedPitch;
  }
}

async function openFollowUpDrawer(bizType: string, bizId: number, title: string) {
  currentFollowUpTarget.value = { bizType, bizId, title };
  followUpForm.content = "";
  followUpForm.nextContactTime = "";
  crmCopilotAdvice.value = null;
  followUpDrawerVisible.value = true;
  demands.value = [];
  demandIssue.value = "";
  if (bizType === "CUSTOMER" && canSeeDemands.value) {
    void listReOpportunities({customerId:bizId,size:100}).then(rows => {
      if (currentFollowUpTarget.value.bizId === bizId && currentFollowUpTarget.value.bizType === bizType) demands.value = rows;
    }).catch(error => { if(currentFollowUpTarget.value.bizId===bizId) demandIssue.value = error.message || "购房需求读取失败"; });
  }
  await loadFollowUpRecords();
}

async function loadFollowUpRecords() {
  try {
    const res = await listCrmFollowUpRecords({
      bizType: currentFollowUpTarget.value.bizType,
      bizId: currentFollowUpTarget.value.bizId
    });
    followUpRecords.value = res.data || [];
  } catch {
    ElMessage.error("加载跟进记录失败");
  }
}

async function handleAddFollowUp() {
  if (!followUpForm.content.trim()) {
    ElMessage.warning("请填写本次沟通跟进内容");
    return;
  }
  try {
    await addCrmFollowUpRecord({
      bizType: currentFollowUpTarget.value.bizType,
      bizId: currentFollowUpTarget.value.bizId,
      followType: followUpForm.followType,
      content: followUpForm.content,
      nextContactTime: followUpForm.nextContactTime || undefined
    });
    ElMessage.success("跟进记录写入成功");
    followUpForm.content = "";
    await loadFollowUpRecords();
    refreshAll();
  } catch (err: any) {
    ElMessage.error(err.message || "添加跟进失败");
  }
}

watch(() => route.query.customerId, async id => {
  if (!Number(id)) return;
  try {
    const row = (await listCrmCustomers({id:Number(id)})).data?.[0];
    if (row && Number(route.query.customerId)===row.id) await openFollowUpDrawer("CUSTOMER",row.id,row.name);
    else ElMessage.warning("当前岗位无法查看该客户主档");
  } catch(error: any) { ElMessage.error(error.message || "无法读取客户档案"); }
}, {immediate:true});
onMounted(() => {
  void estateWorkspaceEnabled().then(enabled => {
    integrationEnabled.value=enabled;
    if(enabled && followUpDrawerVisible.value && currentFollowUpTarget.value.bizType==="CUSTOMER"){
      const target=currentFollowUpTarget.value;
      void openFollowUpDrawer(target.bizType,target.bizId,target.title);
    }
  }).catch(error => {demandIssue.value=error.message || "房产工作区读取失败";});
  if(route.query.pool==="people")customerPoolFilter.value=1;
  syncTabFromRoute();
  refreshAll();
});
onActivated(() => {
  syncTabFromRoute();
  refreshAll();
});
</script>

<template>
  <div class="crm-container">
    <!-- 顶部 KPI 指标总览栏 (Sleek 40px Bar) -->
    <div class="crm-telemetry-bar">
      <div class="telemetry-left">
        <div class="metric-item">
          <el-icon class="icon-blue"><UserFilled /></el-icon>
          <span class="label">客户/公海</span>
          <span class="value">{{ stats.totalCustomerCount }} / {{ stats.poolCustomerCount }}</span>
        </div>
        <div class="divider"></div>
        <div class="metric-item">
          <el-icon class="icon-amber"><Phone /></el-icon>
          <span class="label">活跃线索</span>
          <span class="value">{{ stats.totalClueCount }} 条</span>
        </div>
        <div class="divider"></div>
        <div class="metric-item">
          <el-icon class="icon-emerald"><Money /></el-icon>
          <span class="label">商机管线</span>
          <span class="value">¥{{ (stats.totalBusinessAmount || 0).toLocaleString() }}</span>
        </div>
        <div class="divider"></div>
        <div class="metric-item">
          <el-icon class="icon-indigo"><Document /></el-icon>
          <span class="label">已签合同</span>
          <span class="value">¥{{ (stats.contractWonAmount || 0).toLocaleString() }}</span>
        </div>
        <div class="divider"></div>
        <div class="metric-item">
          <el-icon class="icon-purple"><Wallet /></el-icon>
          <span class="label">已回款额</span>
          <span class="value">¥{{ (stats.receivableReceivedAmount || 0).toLocaleString() }}</span>
        </div>
      </div>
      <div class="telemetry-right">
        <el-button type="primary" plain size="small" :icon="Download" @click="exportDialogVisible = true">
          安全导出 / AI 报告
        </el-button>
      </div>
    </div>

    <!-- 核心业务多标签控制台 -->
    <el-card shadow="never" class="main-card">
      <el-tabs v-model="activeTab" @tab-change="refreshAll">
        <!-- 标签 1：客户档案与公海池 -->
        <el-tab-pane label="客户档案与公海池" name="customers">
          <div class="tab-toolbar">
            <div class="left-actions">
              <el-radio-group v-model="customerPoolFilter" @change="searchCustomers" size="small">
                <el-radio-button :value="0">我的客户</el-radio-button>
                <el-radio-button :value="1">待领 ({{ stats.poolCustomerCount }})</el-radio-button>
              </el-radio-group>
              <el-button v-if="canSeePool" size="small" @click="router.push('/apps/real_estate/customers/pool')">待接需求</el-button>
              <el-select v-model="customerLevelFilter" placeholder="等级" clearable size="small" style="width: 96px" @change="searchCustomers">
                <el-option label="A 级核心" value="A" />
                <el-option label="B 级重要" value="B" />
                <el-option label="C 级普通" value="C" />
                <el-option label="D 级意向" value="D" />
              </el-select>
              <el-input v-model="customerSearch" placeholder="搜索客户名/编码/手机" clearable size="small" style="width: 185px" @keyup.enter="searchCustomers" />
              <el-button type="primary" size="small" :icon="Search" @click="searchCustomers">查询</el-button>
            </div>
            <div class="right-actions">
              <el-button size="small" :icon="ChatRound" @click="openPhrasesConfigModal">快捷话术</el-button>
              <el-button v-if="auth.hasPermission('crm:customer:create')" type="primary" size="small" :icon="Plus" @click="customerDialogVisible = true">新建客户</el-button>
            </div>
          </div>

          <el-table :data="paginatedCrmList" v-loading="loading" stripe border style="width: 100%">
            <el-table-column prop="customerCode" label="编号" min-width="148" sortable show-overflow-tooltip />
            <el-table-column prop="name" label="客户名称" min-width="168" show-overflow-tooltip>
              <template #default="{ row }">
                <span class="customer-name-link" @click="openFollowUpDrawer('CUSTOMER', row.id, row.name)">{{ row.name }}</span>
                <el-tag size="small" type="danger" v-if="row.lockStatus === 1" style="margin-left: 6px">锁定</el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="level" label="级别" width="84" align="center" sortable>
              <template #default="{ row }">
                <el-tag size="small" :type="row.level === 'A' ? 'danger' : row.level === 'B' ? 'warning' : 'info'" effect="plain">
                  {{ row.level }}级
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="industry" label="行业" min-width="96" show-overflow-tooltip>
              <template #default="{ row }">
                <span>{{ formatIndustry(row.industry) }}</span>
              </template>
            </el-table-column>
            <el-table-column prop="mobile" label="联系电话" width="124" show-overflow-tooltip>
              <template #default="{ row }">
                <span class="re-tabular">{{ maskMobile(row.mobile) }}</span>
              </template>
            </el-table-column>
            <el-table-column prop="dealStatus" label="状态" width="96" align="center" sortable>
              <template #default="{ row }">
                <el-tag size="small" :type="row.dealStatus === 1 ? 'success' : 'info'">
                  {{ row.dealStatus === 1 ? "已成交" : "未成交" }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="ownerUserName" label="归属" min-width="96" show-overflow-tooltip>
              <template #default="{ row }">
                <span :class="row.isPool === 1 ? 'pool-owner' : 'active-owner'">{{ formatOwnerName(row.ownerUserName, row.isPool) }}</span>
              </template>
            </el-table-column>
            <el-table-column prop="lastContactTime" label="最近跟进" min-width="150" sortable show-overflow-tooltip>
              <template #default="{ row }">
                <span class="re-tabular">{{ formatDateTime(row.lastContactTime, false) }}</span>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="108" align="center" fixed="right">
              <template #default="{ row }">
                <template v-if="row.isPool === 1 && auth.hasPermission('crm:customer:claim')">
                  <el-button link type="success" size="small" @click="handleClaim(row)">认领</el-button>
                  <el-button link type="danger" size="small" @click="handleDeleteCustomer(row)">删除</el-button>
                </template>
                <template v-else>
                  <el-button link type="primary" size="small" @click="openFollowUpDrawer('CUSTOMER', row.id, row.name)">跟进</el-button>
                  <el-dropdown trigger="click" size="small">
                    <el-button link type="info" size="small">
                      更多<el-icon style="margin-left: 2px"><ArrowDown /></el-icon>
                    </el-button>
                    <template #dropdown>
                      <el-dropdown-menu>
                        <el-dropdown-item @click="handleToggleLock(row)">
                          {{ row.lockStatus === 1 ? '解除锁定' : '锁定客户' }}
                        </el-dropdown-item>
                        <el-dropdown-item v-if="auth.hasPermission('crm:customer:return')" @click="handleReturnToPool(row)">
                          转入公海
                        </el-dropdown-item>
                        <el-dropdown-item divided style="color: #dc2626" @click="handleDeleteCustomer(row)">
                          删除档案
                        </el-dropdown-item>
                      </el-dropdown-menu>
                    </template>
                  </el-dropdown>
                </template>
              </template>
            </el-table-column>
          </el-table>
        </el-tab-pane>

        <!-- 标签 2：销售线索跟进 -->
        <el-tab-pane label="销售线索跟进" name="clues">
          <div class="tab-toolbar">
            <div class="left-actions">
              <el-select v-model="clueStatusFilter" placeholder="线索状态" clearable style="width: 140px" @change="loadClues">
                <el-option label="未跟进" value="UNFOLLOWED" />
                <el-option label="跟进中" value="FOLLOWING" />
                <el-option label="已转化为客户" value="CONVERTED" />
                <el-option label="已关闭" value="CLOSED" />
              </el-select>
              <el-input v-model="clueSearch" placeholder="搜索线索名称/联系人/手机" clearable style="width: 240px; margin-left: 12px" @keyup.enter="loadClues" />
              <el-button type="primary" size="small" :icon="Search" @click="loadClues" style="margin-left: 8px">查询</el-button>
            </div>
            <div class="right-actions">
              <el-button type="primary" :icon="Plus" @click="clueDialogVisible = true">录入线索</el-button>
            </div>
          </div>

          <el-table :data="paginatedCrmList" v-loading="loading" stripe border style="width: 100%">
            <el-table-column prop="name" label="线索名称" min-width="160" show-overflow-tooltip />
            <el-table-column prop="contactName" label="联系人" min-width="96" show-overflow-tooltip />
            <el-table-column prop="mobile" label="手机号" width="124" show-overflow-tooltip>
              <template #default="{ row }">
                <span class="re-tabular">{{ maskMobile(row.mobile) }}</span>
              </template>
            </el-table-column>
            <el-table-column prop="source" label="渠道" min-width="96" show-overflow-tooltip>
              <template #default="{ row }">
                <span>{{ formatEnumLabel(row.source, { ONLINE: "线上渠道" }) }}</span>
              </template>
            </el-table-column>
            <el-table-column prop="status" label="状态" width="94" align="center" sortable>
              <template #default="{ row }">
                <el-tag size="small" :type="row.status === 'CONVERTED' ? 'success' : row.status === 'FOLLOWING' ? 'warning' : 'info'">
                  {{ row.status === 'CONVERTED' ? '已转化' : row.status === 'FOLLOWING' ? '跟进中' : row.status === 'UNFOLLOWED' ? '未跟进' : '已关闭' }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="ownerUserName" label="负责人" min-width="96" show-overflow-tooltip>
              <template #default="{ row }">{{ formatOwnerName(row.ownerUserName, 0) }}</template>
            </el-table-column>
            <el-table-column prop="nextContactTime" label="下次跟进" min-width="150" sortable show-overflow-tooltip>
              <template #default="{ row }">
                <span class="re-tabular">{{ formatDateTime(row.nextContactTime, false) }}</span>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="148" align="center" fixed="right">
              <template #default="{ row }">
                <el-button link type="primary" size="small" @click="openFollowUpDrawer('CLUE', row.id, row.name)">跟进</el-button>
                <el-button v-if="row.status !== 'CONVERTED'" link type="success" size="small" @click="handleConvertClue(row)">转客户</el-button>
                <el-button link type="danger" size="small" @click="handleDeleteClue(row)">删除</el-button>
              </template>
            </el-table-column>
          </el-table>
        </el-tab-pane>

        <!-- 标签 3：商机阶段漏斗 -->
        <el-tab-pane label="商机阶段漏斗" name="businesses">
          <div class="tab-toolbar">
            <div class="left-actions">
              <el-select v-model="businessStageFilter" placeholder="阶段筛选" clearable style="width: 140px" @change="loadBusinesses">
                <el-option label="初步接洽 (10%)" value="INITIAL" />
                <el-option label="方案报价 (60%)" value="PROPOSAL" />
                <el-option label="商务谈判 (80%)" value="NEGOTIATION" />
                <el-option label="赢单成交 (100%)" value="WON" />
                <el-option label="输单归档 (0%)" value="LOST" />
              </el-select>
              <el-input v-model="businessSearch" placeholder="搜索商机/客户" clearable style="width: 220px; margin-left: 12px" @keyup.enter="loadBusinesses" />
              <el-button type="primary" size="small" :icon="Search" @click="loadBusinesses" style="margin-left: 8px">查询</el-button>
            </div>
            <div class="right-actions">
              <el-button type="primary" size="small" :icon="Plus" @click="businessDialogVisible = true">新建商机</el-button>
            </div>
          </div>

          <el-table :data="paginatedCrmList" v-loading="loading" stripe border style="width: 100%">
            <el-table-column prop="businessCode" label="编号" min-width="136" sortable show-overflow-tooltip />
            <el-table-column prop="name" label="商机名称" min-width="156" show-overflow-tooltip />
            <el-table-column prop="customerName" label="关联客户" min-width="128" show-overflow-tooltip />
            <el-table-column prop="totalPrice" label="预计金额" min-width="128" align="right" sortable>
              <template #default="{ row }">
                <span class="money-text" style="white-space: nowrap">¥{{ Number(row.totalPrice).toLocaleString() }}</span>
              </template>
            </el-table-column>
            <el-table-column prop="stage" label="阶段" width="96" align="center">
              <template #default="{ row }">
                <el-tag size="small" :type="row.stage === 'WON' ? 'success' : row.stage === 'LOST' ? 'danger' : 'primary'" effect="plain">
                  {{ crmStageLabel(row.stage) }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="winRate" label="赢率" width="116" sortable>
              <template #default="{ row }">
                <el-progress :percentage="row.winRate || 0" :status="row.stage === 'WON' ? 'success' : row.stage === 'LOST' ? 'exception' : ''" />
              </template>
            </el-table-column>
            <el-table-column prop="dealDate" label="结单日" width="112" sortable show-overflow-tooltip>
              <template #default="{ row }">
                <span class="re-tabular">{{ formatDateShort(row.dealDate) }}</span>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="136" align="center" fixed="right">
              <template #default="{ row }">
                <el-button v-if="row.opportunityId && canSeeDemands && auth.hasPermission('biz_real_estate:trade')" link type="primary" size="small" @click="router.push({path:'/apps/real_estate/contracts/quotes',query:{opportunityId:row.opportunityId}})">办理</el-button>
                <el-button v-else-if="!row.opportunityId" link type="primary" size="small" @click="openStageDialog(row)">推进</el-button>
                <el-button link type="info" size="small" @click="openFollowUpDrawer('BUSINESS', row.id, row.name)">跟进</el-button>
                <el-button link type="danger" size="small" @click="handleDeleteBusiness(row)">删除</el-button>
              </template>
            </el-table-column>
          </el-table>
        </el-tab-pane>

        <!-- 标签 4：商务合同审批 -->
        <el-tab-pane label="商务合同管控" name="contracts">
          <div class="tab-toolbar">
            <div class="left-actions">
              <el-select v-model="contractStatusFilter" placeholder="合同状态" clearable style="width: 140px" @change="loadContracts">
                <el-option label="审批中" value="APPROVING" />
                <el-option label="已生效" value="APPROVED" />
                <el-option label="已驳回" value="REJECTED" />
                <el-option label="草稿" value="DRAFT" />
              </el-select>
              <el-input v-model="contractSearch" placeholder="搜索合同编号/名称/客户" clearable style="width: 240px; margin-left: 12px" @keyup.enter="loadContracts" />
              <el-button type="primary" size="small" :icon="Search" @click="loadContracts" style="margin-left: 8px">查询</el-button>
            </div>
            <div class="right-actions">
              <el-button type="primary" size="small" :icon="Plus" @click="contractDialogVisible = true">拟定新合同</el-button>
            </div>
          </div>

          <el-table :data="paginatedCrmList" v-loading="loading" stripe border style="width: 100%">
            <el-table-column prop="contractNo" label="合同编号" min-width="142" sortable show-overflow-tooltip />
            <el-table-column prop="name" label="合同名称" min-width="160" show-overflow-tooltip />
            <el-table-column prop="customerName" label="签约客户" min-width="132" show-overflow-tooltip />
            <el-table-column prop="totalPrice" label="合同金额" min-width="124" align="right" sortable>
              <template #default="{ row }">
                <span class="money-text">¥{{ Number(row.totalPrice).toLocaleString() }}</span>
              </template>
            </el-table-column>
            <el-table-column prop="startTime" label="合同周期" min-width="172" show-overflow-tooltip>
              <template #default="{ row }">
                <span class="re-tabular">{{ formatDateShort(row.startTime) }} ~ {{ formatDateShort(row.endTime) }}</span>
              </template>
            </el-table-column>
            <el-table-column prop="status" label="状态" width="94" align="center" sortable>
              <template #default="{ row }">
                <el-tag size="small" :type="row.status === 'APPROVED' ? 'success' : row.status === 'APPROVING' ? 'warning' : 'danger'">
                  {{ row.status === 'APPROVED' ? '已生效' : row.status === 'APPROVING' ? '审批中' : row.status === 'REJECTED' ? '已驳回' : '草稿' }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="148" align="center" fixed="right">
              <template #default="{ row }">
                <template v-if="row.status === 'APPROVING'">
                  <el-button link type="success" size="small" @click="handleApproveContract(row, true)">通过</el-button>
                  <el-button link type="danger" size="small" @click="handleApproveContract(row, false)">驳回</el-button>
                </template>
                <el-button link type="primary" size="small" @click="openFollowUpDrawer('CONTRACT', row.id, row.name)">跟进</el-button>
                <el-button link type="danger" size="small" @click="handleDeleteContract(row)">删除</el-button>
              </template>
            </el-table-column>
          </el-table>
        </el-tab-pane>

        <!-- 标签 5：财务回款结算 -->
        <el-tab-pane label="财务回款结算" name="receivables">
          <div class="tab-toolbar">
            <div class="left-actions">
              <el-select v-model="receivableStatusFilter" placeholder="核销状态" clearable style="width: 140px" @change="loadReceivables">
                <el-option label="已核销到账" value="APPROVED" />
                <el-option label="待财务复核" value="PENDING" />
              </el-select>
              <el-button type="primary" :icon="RefreshRight" @click="loadReceivables" style="margin-left: 12px">刷新</el-button>
            </div>
            <div class="right-actions">
              <el-button type="primary" :icon="Plus" @click="receivableDialogVisible = true">录入回款</el-button>
            </div>
          </div>

          <el-table :data="paginatedCrmList" v-loading="loading" stripe border style="width: 100%">
            <el-table-column prop="receivableNo" label="回款单号" min-width="142" sortable show-overflow-tooltip />
            <el-table-column prop="contractName" label="对应合同" min-width="156" show-overflow-tooltip />
            <el-table-column prop="customerName" label="付款方" min-width="132" show-overflow-tooltip />
            <el-table-column prop="price" label="回款金额" min-width="124" align="right" sortable>
              <template #default="{ row }">
                <span class="money-text green">¥{{ Number(row.price).toLocaleString() }}</span>
              </template>
            </el-table-column>
            <el-table-column prop="payType" label="结算方式" min-width="104" align="center">
              <template #default="{ row }">
                <el-tag size="small" effect="plain">{{ formatEnumLabel(row.payType) }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="returnTime" label="到账日期" width="114" sortable show-overflow-tooltip>
              <template #default="{ row }">
                <span class="re-tabular">{{ formatDateShort(row.returnTime) }}</span>
              </template>
            </el-table-column>
            <el-table-column prop="status" label="状态" width="94" align="center" sortable>
              <template #default="{ row }">
                <el-tag size="small" :type="row.status === 'APPROVED' ? 'success' : 'warning'">
                  {{ row.status === 'APPROVED' ? '已核销' : '待审核' }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="132" align="center" fixed="right">
              <template #default="{ row }">
                <el-button v-if="row.status === 'PENDING'" link type="success" size="small" @click="handleApproveReceivable(row)">确认到账</el-button>
                <span v-else style="color: #909399; font-size: 12px; margin-right: 6px">已归档</span>
                <el-button link type="danger" size="small" @click="handleDeleteReceivable(row)">删除</el-button>
              </template>
            </el-table-column>
          </el-table>
        </el-tab-pane>
      </el-tabs>

      <div class="crm-pagination-bar">
        <template v-if="activeTab==='customers'">
          <span class="crm-page-total">本页 {{ customers.length }} 条</span>
          <el-select v-model="crmPageSize" size="small" aria-label="每页客户数量" style="width: 102px" @change="searchCustomers">
            <el-option v-for="n in [10,20,50,100]" :key="n" :value="n" :label="n+' 条/页'"/>
          </el-select>
          <el-button size="small" :disabled="loading || crmPage===1" @click="changeCustomerPage(-1)">上一页</el-button>
          <el-tag size="small" type="primary" effect="plain">第 {{ crmPage }} 页</el-tag>
          <el-button size="small" :disabled="loading || !hasMoreCustomers" @click="changeCustomerPage(1)">下一页</el-button>
        </template>
        <el-pagination v-else
          v-model:current-page="crmPage"
          v-model:page-size="crmPageSize"
          :page-sizes="[10, 20, 50, 100]"
          layout="total, sizes, prev, pager, next, jumper"
          :total="currentCrmList.length"
          background
        />
      </div>
    </el-card>

    <!-- 弹窗 1：新建客户 -->
    <WorkspacePanel v-model="customerDialogVisible" title="新建客户档案" width="600px">
      <el-form :model="customerForm" label-width="100px">
        <el-form-item label="客户类型"><el-radio-group v-model="customerForm.customerType"><el-radio-button value="PERSON">个人</el-radio-button><el-radio-button value="ENTERPRISE">企业</el-radio-button></el-radio-group></el-form-item>
        <el-form-item :label="customerForm.customerType==='PERSON'?'客户称谓':'企业全称'" required>
          <el-input v-model="customerForm.name" :placeholder="customerForm.customerType==='PERSON'?'如：张女士':'企业法定全称'" />
        </el-form-item>
        <el-form-item v-if="customerForm.customerType==='ENTERPRISE'" label="所属行业">
          <el-select v-model="customerForm.industry" style="width: 100%">
            <el-option label="互联网高科技" value="互联网高科技" />
            <el-option label="智能高端制造" value="智能高端制造" />
            <el-option label="央国企数字化" value="央国企数字化" />
            <el-option label="新能源与电力" value="新能源与电力" />
            <el-option label="现代智慧物流" value="现代智慧物流" />
          </el-select>
        </el-form-item>
        <el-form-item label="客户等级">
          <el-radio-group v-model="customerForm.level">
            <el-radio value="A">A级 (重点客户)</el-radio>
            <el-radio value="B">B级 (重要客户)</el-radio>
            <el-radio value="C">C级 (普通意向)</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="手机号码">
          <el-input v-model="customerForm.mobile" placeholder="手机号码（选填）" />
        </el-form-item>
        <el-form-item label="固定电话"><el-input v-model="customerForm.telephone" placeholder="固定电话（选填）"/></el-form-item>
        <el-form-item label="联系地址">
          <el-input v-model="customerForm.address" :placeholder="customerForm.customerType==='PERSON'?'联系地址（选填）':'公司经营或发票寄送地址'" />
        </el-form-item>
        <el-form-item label="客户备注">
          <el-input v-model="customerForm.remark" type="textarea" :rows="2" placeholder="客户背景与核心诉求描述" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="customerDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="handleCreateCustomer">确认建档</el-button>
      </template>
    </WorkspacePanel>

    <!-- 弹窗 2：新建线索 -->
    <WorkspacePanel v-model="clueDialogVisible" title="录入销售线索" width="580px">
      <el-form :model="clueForm" label-width="100px">
        <el-form-item label="意向项目名" required>
          <el-input v-model="clueForm.name" placeholder="例如：某某智慧物流平台采购" />
        </el-form-item>
        <el-form-item label="联系人姓名" required>
          <el-input v-model="clueForm.contactName" placeholder="对接人姓名" />
        </el-form-item>
        <el-form-item label="联系手机" required>
          <el-input v-model="clueForm.mobile" placeholder="手机号" />
        </el-form-item>
        <el-form-item label="渠道来源">
          <el-select v-model="clueForm.source" style="width: 100%">
            <el-option label="官网在线咨询" value="ONLINE" />
            <el-option label="合作伙伴转介绍" value="REFERRAL" />
            <el-option label="行业展会峰会" value="EXHIBITION" />
            <el-option label="电话主动陌拜" value="COLD_CALL" />
          </el-select>
        </el-form-item>
        <el-form-item label="沟通备忘">
          <el-input v-model="clueForm.remark" type="textarea" :rows="2" placeholder="初次沟通意向与痛点记录" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="clueDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="handleCreateClue">录入线索</el-button>
      </template>
    </WorkspacePanel>

    <!-- 弹窗 3：新建商机 -->
    <WorkspacePanel v-model="businessDialogVisible" title="新建销售商机" width="580px">
      <el-form :model="businessForm" label-width="100px">
        <el-form-item label="商机名称" required>
          <el-input v-model="businessForm.name" placeholder="例如：华润二期智能数字看板" />
        </el-form-item>
        <el-form-item label="关联客户" required>
          <el-select v-model="businessForm.customerId" style="width: 100%">
            <el-option v-for="c in customers" :key="c.id" :label="c.name" :value="c.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="预计金额">
          <el-input-number v-model="businessForm.totalPrice" :min="1000" :step="10000" style="width: 100%" />
        </el-form-item>
        <el-form-item label="当前阶段">
          <el-select v-model="businessForm.stage" style="width: 100%">
            <el-option label="初步接洽 (10%)" value="INITIAL" />
            <el-option label="方案报价 (60%)" value="PROPOSAL" />
            <el-option label="商务谈判 (80%)" value="NEGOTIATION" />
            <el-option label="赢单成交 (100%)" value="WON" />
          </el-select>
        </el-form-item>
        <el-form-item label="预计结单日">
          <el-date-picker v-model="businessForm.dealDate" type="date" value-format="YYYY-MM-DD" style="width: 100%" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="businessDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="handleCreateBusiness">保存商机</el-button>
      </template>
    </WorkspacePanel>

    <!-- 弹窗 4：商机阶段推进 -->
    <WorkspacePanel v-model="stageDialogVisible" title="推进商机销售阶段" width="540px">
      <el-form :model="stageForm" label-width="90px">
        <el-form-item label="推进至阶段">
          <el-select v-model="stageForm.stage" style="width: 100%">
            <el-option label="初步接洽 (10%)" value="INITIAL" />
            <el-option label="方案报价 (60%)" value="PROPOSAL" />
            <el-option label="商务谈判 (80%)" value="NEGOTIATION" />
            <el-option label="赢单成交 (100%)" value="WON" />
            <el-option label="输单归档 (0%)" value="LOST" />
          </el-select>
        </el-form-item>
        <el-form-item label="预测赢率 %">
          <el-slider v-model="stageForm.winRate" :step="5" :max="100" show-input />
        </el-form-item>
        <el-form-item v-if="stageForm.stage === 'LOST'" label="输单原因">
          <el-input v-model="stageForm.lossReason" placeholder="例如价格过高、竞品抢单等" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="stageDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="handleUpdateStage">更新推进</el-button>
      </template>
    </WorkspacePanel>

    <!-- 弹窗 5：拟定合同 -->
    <WorkspacePanel v-model="contractDialogVisible" title="拟定商务合同" width="600px">
      <el-form :model="contractForm" label-width="100px">
        <el-form-item label="合同名称" required>
          <el-input v-model="contractForm.name" placeholder="请输入合同标准命名" />
        </el-form-item>
        <el-form-item label="签约客户" required>
          <el-select v-model="contractForm.customerId" style="width: 100%">
            <el-option v-for="c in customers" :key="c.id" :label="c.name" :value="c.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="关联商机">
          <el-select v-model="contractForm.businessId" style="width: 100%">
            <el-option v-for="b in businesses" :key="b.id" :label="b.name" :value="b.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="合同总金额">
          <el-input-number v-model="contractForm.totalPrice" :min="1000" :step="10000" style="width: 100%" />
        </el-form-item>
        <el-form-item label="开始日期">
          <el-date-picker v-model="contractForm.startTime" type="date" value-format="YYYY-MM-DD" style="width: 100%" />
        </el-form-item>
        <el-form-item label="结束日期">
          <el-date-picker v-model="contractForm.endTime" type="date" value-format="YYYY-MM-DD" style="width: 100%" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="contractDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="handleCreateContract">发起审批并拟定</el-button>
      </template>
    </WorkspacePanel>

    <!-- 弹窗 6：录入回款 -->
    <WorkspacePanel v-model="receivableDialogVisible" title="录入财务回款" width="540px">
      <el-form :model="receivableForm" label-width="90px">
        <el-form-item label="关联合同" required>
          <el-select v-model="receivableForm.contractId" style="width: 100%">
            <el-option v-for="ct in contracts" :key="ct.id" :label="ct.name" :value="ct.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="回款金额">
          <el-input-number v-model="receivableForm.price" :min="100" :step="1000" style="width: 100%" />
        </el-form-item>
        <el-form-item label="结算通道">
          <el-select v-model="receivableForm.payType" style="width: 100%">
            <el-option label="公账银行转账" value="BANK_TRANSFER" />
            <el-option label="企业微信支付" value="WECHAT" />
            <el-option label="支付宝结算" value="ALIPAY" />
          </el-select>
        </el-form-item>
        <el-form-item label="到账日期">
          <el-date-picker v-model="receivableForm.returnTime" type="date" value-format="YYYY-MM-DD" style="width: 100%" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="receivableDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="handleCreateReceivable">确认提交</el-button>
      </template>
    </WorkspacePanel>

    <!-- 抽屉：全生命周期跟进记录与时间轴 -->
    <el-drawer v-model="followUpDrawerVisible" :title="'跟进轨迹时间轴 - ' + currentFollowUpTarget.title" size="460px">
      <div class="follow-up-drawer-content">
        <section v-if="currentFollowUpTarget.bizType==='CUSTOMER' && canSeeDemands">
          <h3>购房需求</h3>
          <p v-if="demandIssue">{{ demandIssue }}</p>
          <p v-for="d in demands" :key="d.id"><el-button :link="Number(route.query.opportunityId)!==d.id" type="primary" @click="openDemand(d.id)">{{ d.title }}</el-button> · {{ d.ownerUserName }}</p>
          <el-button v-if="auth.hasPermission('biz_real_estate:create')" @click="openDemand()">新增购房需求</el-button>
        </section>
        <!-- 新增跟进输入框 -->
        <el-card shadow="never" class="add-follow-up-box">
          <div class="follow-up-type-select">
            <el-radio-group v-model="followUpForm.followType" size="small">
              <el-radio-button value="CALL">电话</el-radio-button>
              <el-radio-button value="VISIT">上门拜访</el-radio-button>
              <el-radio-button value="WECHAT">微信</el-radio-button>
              <el-radio-button value="EMAIL">邮件</el-radio-button>
            </el-radio-group>
          </div>
          <el-input
            v-model="followUpForm.content"
            type="textarea"
            :rows="3"
            placeholder="记录本次沟通纪要、客户痛点、方案报价反馈等..."
            style="margin-top: 10px"
          />
          <div class="follow-up-footer">
            <el-date-picker
              v-model="followUpForm.nextContactTime"
              type="datetime"
              value-format="YYYY-MM-DD HH:mm:ss"
              placeholder="预约下次联系时间"
              size="small"
              style="width: 200px"
            />
            <el-button type="primary" size="small" @click="handleAddFollowUp">提交记录</el-button>
          </div>
        </el-card>

        <!-- AI 内嵌跟进参谋（话术建议 & 风险摘要） -->
        <el-card shadow="never" style="margin: 12px 0; border-radius: 10px; background: #f8fafc;">
          <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px;">
            <span style="font-size: 13px; font-weight: 600; color: #1e3a8a;">AI 跟进话术与合规风险参谋</span>
            <el-button size="small" type="primary" plain :icon="MagicStick" :loading="crmCopilotLoading" @click="loadCrmCopilotAdvice">
              生成 AI 建议
            </el-button>
          </div>
          <template v-if="crmCopilotAdvice">
            <div style="margin-bottom: 6px; font-size: 12px; color: #334155;">
              <el-tag size="small" :type="crmCopilotAdvice.riskLevel === 'LOW' ? 'success' : 'warning'" style="margin-right: 6px;">
                {{ formatEnumLabel(crmCopilotAdvice.riskLevel) }}
              </el-tag>
              {{ crmCopilotAdvice.riskSummary }}
            </div>
            <div style="padding: 8px 10px; background: #fff; border: 1px solid #e2e8f0; border-radius: 8px; font-size: 12px; line-height: 1.5; white-space: pre-wrap;">
              {{ crmCopilotAdvice.suggestedPitch }}
            </div>
            <div style="display: flex; justify-content: flex-end; margin-top: 6px;">
              <el-button link type="primary" size="small" @click="applyCopilotPitchToInput">一键填入跟进框</el-button>
            </div>
          </template>
          <div v-else style="font-size: 12px; color: #64748b;">
            点击生成基于客户历史合同与企业知识库红线的推荐话术与履约风险提示。
          </div>
        </el-card>

        <!-- 历史时间轴 -->
        <div class="timeline-wrapper">
          <el-timeline v-if="followUpRecords.length > 0">
            <el-timeline-item
              v-for="item in followUpRecords"
              :key="(item.eventSource || 'FOLLOW_UP') + item.id"
              :timestamp="formatDateTime(item.createdAt, false)"
              placement="top"
              type="primary"
            >
              <el-card shadow="hover" class="timeline-card">
                <div class="timeline-header">
                  <el-tag size="small" effect="plain">{{ formatEnumLabel(item.followType) }}</el-tag>
                  <span class="timeline-operator">跟进人: {{ item.contactUserName }}</span>
                </div>
                <div v-if="item.businessName">{{ item.businessName }}</div>
                <div class="timeline-content">{{ item.content }}</div>
                <div v-if="item.nextContactTime" class="timeline-next-time">
                  下次联系: {{ formatDateTime(item.nextContactTime, false) }}
                </div>
              </el-card>
            </el-timeline-item>
          </el-timeline>
          <el-empty v-else description="暂无历史跟进记录" />
        </div>
      </div>
    </el-drawer>

    <!-- 弹窗 7：外勤快捷常用语配置 -->
    <WorkspacePanel v-model="phrasesDialogVisible" title="移动外勤常用纪要配置" width="650px">
      <div style="margin-bottom: 14px; font-size: 13px; color: #64748b; line-height: 1.6;">
        此处配置的快捷常用语将实时同步下发至移动端「客户跟进留痕」页面，外勤员工轻触即可快速填充拜访沟通纪要。
      </div>
      <div v-for="(p, idx) in configuredPhrases" :key="idx" style="display: flex; gap: 8px; margin-bottom: 10px; align-items: center;">
        <el-input v-model="configuredPhrases[idx]" placeholder="输入常用拜访纪要或商务沟通模板..." />
        <el-button type="danger" link :icon="Delete" @click="configuredPhrases.splice(idx, 1)" />
      </div>
      <el-button type="primary" link :icon="Plus" @click="configuredPhrases.push('')">添加常用短语</el-button>
      <template #footer>
        <el-button @click="phrasesDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="savingPhrases" @click="handleSavePhrases">保存并下发移动端</el-button>
      </template>
    </WorkspacePanel>

    <ExportDialog
      v-model:visible="exportDialogVisible"
      :source-code="crmExportSourceCode"
    />
  </div>
</template>

<style scoped>
.crm-container {
  padding: 8px 4px 20px;
  background: transparent;
  min-height: calc(100vh - 84px);
  box-sizing: border-box;
}

/* iOS 27 晶透遥测指令条 */
.crm-telemetry-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 9px 16px;
  background: var(--sb-glass-bg, rgba(255, 255, 255, 0.90));
  backdrop-filter: var(--sb-glass-blur);
  -webkit-backdrop-filter: var(--sb-glass-blur);
  border: 1px solid rgba(226, 232, 240, 0.92);
  border-radius: 14px;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.98),
    0 4px 14px -6px rgba(15, 23, 42, 0.05);
  margin-bottom: 12px;

  .telemetry-left {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: nowrap;
    overflow-x: auto;
    min-width: 0;
  }

  .telemetry-right {
    flex-shrink: 0;
  }

  .metric-item {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    white-space: nowrap;
    flex-shrink: 0;

    .icon-blue { color: #0284c7; }
    .icon-amber { color: #d97706; }
    .icon-emerald { color: #16a34a; }
    .icon-indigo { color: #4f46e5; }
    .icon-purple { color: #9333ea; }

    .label {
      font-size: 12px;
      color: #64748b;
    }

    .value {
      font-size: 12.5px;
      font-weight: 650;
      color: #0f172a;
      font-variant-numeric: tabular-nums;
    }
  }

  .divider {
    width: 1px;
    height: 12px;
    background: #e2e8f0;
    flex-shrink: 0;
  }
}

.main-card {
  border-radius: 22px;
  background: var(--sb-glass-bg, rgba(255, 255, 255, 0.90)) !important;
  backdrop-filter: var(--sb-glass-blur) !important;
  -webkit-backdrop-filter: var(--sb-glass-blur) !important;
  border: 1px solid rgba(226, 232, 240, 0.92) !important;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.98),
    0 10px 28px -8px rgba(15, 23, 42, 0.06) !important;
}

.tab-toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
  flex-wrap: wrap;
  gap: 8px;
}

.left-actions,
.right-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.customer-name-link {
  color: #0284c7;
  font-weight: 600;
  cursor: pointer;
}

.customer-name-link:hover {
  text-decoration: underline;
}

.pool-owner {
  color: #e11d48;
  font-weight: 500;
}

.active-owner {
  color: #475569;
}

.money-text {
  font-weight: 700;
  color: #0284c7;
  font-variant-numeric: tabular-nums;
}

.money-text.green {
  color: #16a34a;
}

.add-follow-up-box {
  margin-bottom: 20px;
  background: #f8fafc;
}

.follow-up-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: 10px;
}

.timeline-wrapper {
  margin-top: 10px;
  max-height: calc(100vh - 330px);
  overflow-y: auto;
  padding-right: 6px;
}

.timeline-card {
  margin-bottom: 8px;
}

.timeline-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
}

.timeline-operator {
  font-size: 12px;
  color: #475569;
}

.timeline-content {
  font-size: 13px;
  color: #334155;
  line-height: 1.5;
}

.timeline-next-time {
  margin-top: 8px;
  font-size: 12px;
  color: #0284c7;
  font-weight: 500;
}

.crm-pagination-bar {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  padding: 14px 8px 4px;
  margin-top: 12px;
  border-top: 1px solid rgba(226, 232, 240, 0.6);
}

.crm-page-num {
  font-size: 12.5px;
  color: var(--sb-text-secondary, #475569);
  font-variant-numeric: tabular-nums;
  padding: 0 4px;
}
</style>
