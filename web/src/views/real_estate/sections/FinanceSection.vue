<script setup lang="ts">
import ReBuyerDocuments from "../ReBuyerDocuments.vue";
import { computed, onMounted, reactive, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { ElMessage, ElMessageBox } from "element-plus";
import {
  adjustReCommissionCrossPeriod,
  approveReDirectExpense,
  clawbackReCommissions,
  createReCommissionDispute,
  getReFinanceOverview,
  listReCommissionDisputes,
  listReCommissionLedgers,exportReCommissionLedgers,
  listReDirectExpenses,
  listReOrders,
  listRePersonalDeficits,
  recordReReceipt,
  resolveReCommissionDispute,
  saveReCommissionScheme,listReTierRules,createReTierRule,type ReTierRule,
  submitReDirectExpense,
  triggerReTierRollbackDeficit,
  type ReCommissionLedgerRow,
  type ReFinanceOverview,
  type ReOrderRow
} from "@/api/modules/real-estate";
import { useAuthStore } from "@/stores/modules/auth";
import { useRealEstateStore } from "@/stores/modules/real-estate";
import { formatExactMoney } from "@/utils/re-money";
import { useRePageAccess, useReWorkPage } from "../useReWorkPage";
import ReBusinessQueue from "../ReBusinessQueue.vue";
import ReTablePager from "../components/ReTablePager.vue";
import { useClientPagination } from "../components/useTablePagination";
import ReMoneyInput from "../ReMoneyInput.vue";
import ReFinanceOrderPicker from "../ReFinanceOrderPicker.vue";

const authStore = useAuthStore();
const store = useRealEstateStore();
const router = useRouter();
const canVisit = useRePageAccess();
const receiptQueue = ref<InstanceType<typeof ReBusinessQueue>>();
const schemeQueue = ref<InstanceType<typeof ReBusinessQueue>>();
const budgetQueue = ref<InstanceType<typeof ReBusinessQueue>>();

const {page,handle,pageLabel,recordId,route} = useReWorkPage();
const permit=(p:string)=>authStore.hasPermission("biz_real_estate:"+p);
const tabs = {receipts:"receipt",expenses:"expenses",disputes:"disputes",adjustments:"adjust",schemes:"scheme"} as const;
type Tab = typeof tabs[keyof typeof tabs];
const homeTab = tabs[page.value as keyof typeof tabs];
const financeTab=ref<Tab>(homeTab || "receipt");
const isCashier = computed(()=>permit("cashier"));
const isPersonal = computed(()=>page.value==="mine" || (page.value==="disputes" && !permit("commission_review")));
const canManage = computed(()=>permit("cashier") || permit("commission_review") || permit("commission_rules") || permit("commission_adjust") || permit("cash_review"));
const viewMode = ref<"MY_COMMISSIONS"|"FINANCE_SETTLEMENT">(isPersonal.value || (!handle.value && !canManage.value) ? "MY_COMMISSIONS":"FINANCE_SETTLEMENT");
const showTab=(tab:Tab,...caps:string[])=>(!handle.value || homeTab===tab) && caps.some(permit);
const selectedProjectId = ref<number | undefined>(undefined);
const loading = ref(false);
const overview = ref<ReFinanceOverview | null>(null);
const overviewCurrency=ref("CNY");
const ledgerLabels:Record<string,string>={ACCRUAL:"实收计提",CLAWBACK:"退款冲回",ADJUSTMENT:"核准调账",PENALTY_SPLIT:"违约金分成",TIER_BONUS:"阶梯奖金",TIER_REVERSAL:"阶梯奖金冲回",CLOSER:"成交",VISIT_HOST:"带看",DEVELOPER:"拓客",ACCRUED:"待发放",PAID:"已发放",REVERSED:"已冲回",ADJUSTED:"已调账"};
const ledgerLabel=(v:string)=>ledgerLabels[v] || v;
const disputeReasons:Record<string,string>={SPLIT_PCT_MISMATCH:"分佣比例与带看贡献不符",COOP_SHARE_MISSING:"跨店协作漏计份额",CLAWBACK_AMOUNT_ERROR:"退房扣减金额有误"};
const disputeStates:Record<string,string>={OPEN:"待复核",UPHELD_ADJUSTED:"异议成立",REJECTED:"已驳回"};
const ledgers = ref<ReCommissionLedgerRow[]>([]);
const disputes = ref<any[]>([]);
const deficits = ref<any[]>([]);
const expenses = ref<any[]>([]);
const { page: disputePage, size: disputeSize, total: disputeTotal, pagedRows: pagedDisputes } = useClientPagination(disputes, 20);
const { page: deficitPage, size: deficitSize, total: deficitTotal, pagedRows: pagedDeficits } = useClientPagination(deficits, 20);
const { page: expensePage, size: expenseSize, total: expenseTotal, pagedRows: pagedExpenses } = useClientPagination(expenses, 20);
const orders = ref<ReOrderRow[]>([]);
const adjustments=ref<ReCommissionLedgerRow[]>([]);
const { page: ledgerPage, size: ledgerSize, total: ledgerTotal, pagedRows: pagedLedgers } = useClientPagination(ledgers, 20);
const { page: adjustPage, size: adjustSize, total: adjustTotal, pagedRows: pagedAdjustments } = useClientPagination(adjustments, 20);
const ledgerPageSize=200;
const ledgerCursors=ref<Array<number|undefined>>([undefined]);
const hasNextLedgerPage=ref(false);
const exportRows=computed(()=>page.value==="adjustments"?adjustments.value:ledgers.value);
function resetLedgerPage(){ledgerCursors.value=[undefined];}
watch([selectedProjectId,viewMode],resetLedgerPage,{flush:"sync"});
async function changeLedgerPage(next:boolean){
  if(loading.value)return;
  if(next){
    const last=exportRows.value.at(-1);
    if(!last || !hasNextLedgerPage.value)return;
    ledgerCursors.value.push(last.id);
  } else if(ledgerCursors.value.length>1) ledgerCursors.value.pop();
  await loadFinanceData();
}

function ledgerMoney(amount:number,currency="CNY") {
  return Number(amount).toLocaleString("zh-CN",{minimumFractionDigits:2,maximumFractionDigits:2})+" "+currency;
}
const myCommissionTotals = computed(() => {
  const sums = new Map<string,number>();
  for (const row of ledgers.value) {
    const currency = row.currency || "CNY";
    sums.set(currency,(sums.get(currency) || 0)+Math.round(Number(row.commissionAmount)*100));
  }
  return [...sums].map(([currency,cents])=>ledgerMoney(cents/100,currency));
});

const pendingDisputeCount = computed(() => disputes.value.filter((d) => d.disputeStatus === "OPEN").length);

async function initData() {
  if (permit("query") && viewMode.value!=="MY_COMMISSIONS") await store.ensureProjects();
  const intent = (!handle.value || page.value==="receipts") && isCashier.value ? store.consumeIntent("RECORD_RECEIPT") : undefined;
  if (intent?.projectId) selectedProjectId.value=intent.projectId;
  await loadFinanceData();
  const orderId = intent?.orderId || Number(route?.query?.orderId);
  if ((!handle.value || page.value==="receipts") && isCashier.value && orderId>0) {
    financeTab.value="receipt"; viewMode.value="FINANCE_SETTLEMENT";
    await openReceipt(orderId, Number(route?.query?.scheduleId) || undefined);
  }
  const linkedLedger=Number(route?.query?.ledgerId);
  if (page.value==="adjustments" && Number.isSafeInteger(linkedLedger) && linkedLedger>0) {
    if(!ledgers.value.some(item=>item.id===linkedLedger)) {
      const target=await listReCommissionLedgers(undefined,linkedLedger);
      ledgers.value.push(...target.filter(item=>item.id===linkedLedger));
    }
    if(ledgers.value.some(item=>item.id===linkedLedger)) crossPeriodForm.originalLedgerId=linkedLedger;
    else dataIssue.value="当前岗位查不到这条原佣金明细。";
  }
}

let dataRequest=0;
const dataIssue=ref("");
async function loadFinanceData() {
  const request=++dataRequest;
  dataIssue.value="";
  loading.value = true;
  try {
    const pid = selectedProjectId.value;
    const mine = isPersonal.value || viewMode.value==="MY_COMMISSIONS";
    const viewer=mine?authStore.currentUser?.userId:undefined;
    const history={projectId:pid,beforeId:ledgerCursors.value.at(-1),size:ledgerPageSize+1};
    const [ov, ledgerRows, disputeRows, deficitRows, expenseRows, orderRows,adjustmentRows] = await Promise.all([
      !handle.value && isCashier.value ? getReFinanceOverview(pid,overviewCurrency.value) : null,
      (permit("commission_self") || permit("commission_review") || permit("commission_adjust")) && (!handle.value || ["mine","adjustments"].includes(page.value) || (mine && page.value==="disputes")) ? listReCommissionLedgers(undefined,page.value==="mine"?recordId.value:undefined,
        mine?{...history,beneficiaryUserId:viewer}:{projectId:pid}) : [],
      (permit("commission_self") || permit("commission_review") || permit("commission_adjust")) && (!handle.value || ["mine","disputes"].includes(page.value)) ? listReCommissionDisputes() : [],
      (permit("commission_self") || permit("commission_review") || permit("commission_adjust")) && (!handle.value || ["mine","disputes"].includes(page.value)) ? listRePersonalDeficits(viewer) : [],
      showTab("expenses","oa","cash_review") ? listReDirectExpenses(pid) : [],
      (showTab("receipt","cashier") || showTab("adjust","commission_adjust")) && permit("query") ? listReOrders(pid) : [],
      !mine && showTab("adjust","commission_adjust") ? listReCommissionLedgers(undefined,undefined,{...history,adjustmentsOnly:true}):[]
    ]);
    if (request !== dataRequest) return;
    overview.value = ov;
    hasNextLedgerPage.value=(mine?ledgerRows:adjustmentRows).length>ledgerPageSize;
    adjustments.value=adjustmentRows.slice(0,ledgerPageSize);
    ledgers.value=mine?ledgerRows.filter(r=>r.beneficiaryUserId===viewer).slice(0,ledgerPageSize):ledgerRows;
    disputes.value = disputeRows.filter(r => (!mine || r.appellantUserId===authStore.currentUser?.userId || r.beneficiaryUserId===authStore.currentUser?.userId) && (!recordId.value || page.value!=="disputes" || r.id===recordId.value));
    deficits.value = deficitRows.filter(r=>!mine || r.beneficiaryUserId===authStore.currentUser?.userId);
    expenses.value = expenseRows;
    orders.value = orderRows;
  } catch (err: any) {
    if(request===dataRequest) dataIssue.value=err?.response?.data?.message || err?.message || "加载财务与佣金数据失败";
  } finally {
    if(request===dataRequest) loading.value = false;
  }
}

async function exportLedgersCsv() {
  const file=await exportReCommissionLedgers(exportRows.value.map(row=>row.id));
  const anchor=document.createElement("a");anchor.href=URL.createObjectURL(file);
  anchor.download=`佣金台账-${new Date().toISOString().slice(0,10)}.csv`;anchor.click();
  setTimeout(()=>URL.revokeObjectURL(anchor.href),1000);
}
async function refreshFinance() {
  await Promise.all([loadFinanceData(),receiptQueue.value?.reload(),schemeQueue.value?.reload(),budgetQueue.value?.reload()]);
}

// --- 顾问侧：从具体明细发起异议 ---
const disputeDialogVisible = ref(false);
const disputeSaving = ref(false);
const targetLedger = ref<ReCommissionLedgerRow | null>(null);
const disputeForm = reactive({ reasonCode: "SPLIT_PCT_MISMATCH", detailText: "" });

function openDisputeFromLedger(row: ReCommissionLedgerRow) {
  targetLedger.value = row;
  disputeForm.reasonCode = "SPLIT_PCT_MISMATCH";
  disputeForm.detailText = "";
  disputeDialogVisible.value = true;
}

async function submitDispute() {
  if(disputeSaving.value) return;
  if (!targetLedger.value || !disputeForm.detailText.trim()) {
    ElMessage.warning("请填写异议说明与核对依据");
    return;
  }
  disputeSaving.value=true;
  try {
    await createReCommissionDispute({ledgerId:targetLedger.value.id,reasonCode:disputeForm.reasonCode,detailText:disputeForm.detailText.trim()});
    ElMessage.success("异议已提交，可在复核记录中查看进度");
    disputeDialogVisible.value = false;
    await loadFinanceData();
  } catch(e:any) {ElMessage.error(e?.response?.data?.message || "异议未能提交，请重试");}
  finally {disputeSaving.value=false;}
}

// --- 财务侧：复核异议（展示人员、原单、账期、差额与依据） ---
const resolveDisputeDialogVisible = ref(false);
const activeDispute = ref<any | null>(null);
const resolveForm = reactive({ upheld: true, financeReply: "", adjustmentDelta: 0 });

const activeDisputeLedger = ref<ReCommissionLedgerRow>();
const disputeSourceIssue = ref("");
const readingDisputeSource = ref(false);
let disputeRead = 0;

async function loadDisputeSource() {
  const id = activeDispute.value?.ledgerId;
  if (!id) return;
  const request = ++disputeRead;
  activeDisputeLedger.value = undefined;
  disputeSourceIssue.value = "";
  readingDisputeSource.value = true;
  try {
    const source = await listReCommissionLedgers(undefined, id);
    if (request !== disputeRead) return;
    activeDisputeLedger.value = source.find(item => item.id === id);
    if (!activeDisputeLedger.value) disputeSourceIssue.value = "当前岗位查不到这条原佣金明细。";
  } catch (error:any) {
    if (request === disputeRead) disputeSourceIssue.value = error?.response?.data?.message || "原佣金明细读取失败，请重试。";
  } finally {
    if (request === disputeRead) readingDisputeSource.value = false;
  }
}

function openResolveDisputeModal(row: any) {
  activeDispute.value = row;
  resolveForm.upheld = true;
  resolveForm.financeReply = "";
  resolveForm.adjustmentDelta = 0;
  resolveDisputeDialogVisible.value = true;
  void loadDisputeSource();
}

async function submitResolveDispute() {
  if(disputeSaving.value || !activeDisputeLedger.value) return;
  if (!activeDispute.value || !resolveForm.financeReply.trim()) {
    ElMessage.warning("请填写财务明确复核结论");
    return;
  }
  disputeSaving.value=true;
  try {
    await resolveReCommissionDispute(activeDispute.value.id, {upheld:resolveForm.upheld,
      financeReply:resolveForm.financeReply.trim(),adjustmentDelta:resolveForm.upheld ? resolveForm.adjustmentDelta : 0});
    ElMessage.success("佣金异议复核完成");
    resolveDisputeDialogVisible.value = false;
    await loadFinanceData();
  } catch(e:any) {ElMessage.error(e?.response?.data?.message || "复核未能保存，请重试");}
  finally {disputeSaving.value=false;}
}

// --- 财务侧：实收登记 & 自动分佣 ---
const receiptForm = reactive({
  orderId: undefined as number | undefined,
  receiptKind: "HOUSING_CASH",
  settlementChannel: "BANK_TRANSFER",
  amount: 0,
  voucherNo: "",payerName:"",payerAccountRef:"",scheduleId:undefined as number|undefined
});
const receiptOpen=ref(false);
const receiptSaving=ref(false);
const receiptIssue=ref("");
const selectedOrder=computed(()=>orders.value.find(o=>o.id===receiptForm.orderId));
function rememberOrder(row:ReOrderRow) {if(!orders.value.some(order=>order.id===row.id))orders.value.push(row);}
const receiptOrders=computed(()=>orders.value.filter(o=>o.orderStatus!=="CANCELLED"));
const paymentPhases=computed(()=>selectedOrder.value?.paymentSchedules?.filter(p=>!["PAID","SUPERSEDED"].includes(String(p.status))) || []);
const selectedPhase=computed(()=>paymentPhases.value.find(p=>p.id===receiptForm.scheduleId));
const remainingDue=computed(()=>{
  const phase=selectedPhase.value;
  if(!phase || receiptForm.receiptKind==="AGENCY_SERVICE_FEE") return undefined;
  const collected=selectedOrder.value?.saleMode==="AGENCY"?phase.externalReportedAmount:phase.paidAmount;
  return Math.max(0,(Math.round(Number(phase.dueAmount || 0)*100)-Math.round(Number(collected || 0)*100))/100);
});
watch(()=>receiptForm.orderId,()=> {
  receiptForm.scheduleId=undefined;
  receiptForm.receiptKind=selectedOrder.value?.saleMode==="AGENCY"?"DEVELOPER_ESCROW":"HOUSING_CASH";
},{flush:"sync"});
async function openReceipt(orderId?:number,scheduleId?:number) {
  receiptIssue.value="";
  Object.assign(receiptForm,{orderId:undefined,scheduleId:undefined,receiptKind:"HOUSING_CASH",settlementChannel:"BANK_TRANSFER",
    amount:0,voucherNo:"",payerName:"",payerAccountRef:""});
  receiptOpen.value=true;
  if (!orderId) return;
  try {
    if (!orders.value.some(o=>o.id===orderId)) {
      const linked=await listReOrders(selectedProjectId.value,orderId);
      if(!receiptOpen.value) return;
      orders.value.push(...linked.filter(o=>o.id===orderId && !orders.value.some(old=>old.id===o.id)));
    }
    if(!receiptOrders.value.some(o=>o.id===orderId)) { receiptIssue.value="这张成交单已失效或超出当前范围。";return; }
    receiptForm.orderId=orderId;
    if(scheduleId && paymentPhases.value.some(p=>p.id===scheduleId)) receiptForm.scheduleId=scheduleId;
    else if(scheduleId) receiptIssue.value="原期次已结清或变更，请核对当前付款计划。";
  } catch(e:any) {receiptIssue.value=e?.response?.data?.message || "未能读取这张成交单，请重试。";}
}

async function submitReceipt() {
  if (receiptSaving.value) return;
  if (!receiptForm.orderId || !receiptForm.voucherNo.trim() || !(receiptForm.amount>0)) {
    receiptIssue.value="请选成交单，填写大于零的实际到账金额和凭证号。";
    return;
  }
  if(remainingDue.value!==undefined && receiptForm.amount>remainingDue.value) {
    receiptIssue.value="金额超过本期未收余额，请核对回单和所选期次。";return;
  }
  receiptSaving.value=true;receiptIssue.value="";
  try { await recordReReceipt(
    {
      orderId: receiptForm.orderId,
      receiptKind: receiptForm.receiptKind,
      settlementChannel: receiptForm.settlementChannel,
      amount: receiptForm.amount,
      voucherNo: receiptForm.voucherNo.trim(),payerName:receiptForm.payerName.trim()||undefined,
      payerAccountRef:receiptForm.payerAccountRef.trim()||undefined,scheduleId:receiptForm.receiptKind==="AGENCY_SERVICE_FEE"?undefined:receiptForm.scheduleId
    },
    `rcpt-${receiptForm.orderId}-${receiptForm.voucherNo.trim()}`
  );
    receiptOpen.value=false;
    ElMessage.success(receiptForm.receiptKind==="DEVELOPER_ESCROW"?"已登记开发商收款备案":"收款已登记");
    await Promise.all([loadFinanceData(),receiptQueue.value?.reload()]);
  } catch(e:any) { receiptIssue.value=e?.response?.data?.message || e?.message || "登记失败，请核对后重试。"; }
  finally {receiptSaving.value=false;}
}

// --- 退房冲回 & 跨期调整 & 阶梯退佣 ---
const clawbackForm = reactive({
  orderId: undefined as number | undefined,
  reason: "客户退房冲回已提佣金",
  settlementMonth: new Date().toISOString().slice(0, 7),
  forfeitedPenaltyAmount: 0
});

async function submitClawback() {
  if (!clawbackForm.orderId) {
    ElMessage.warning("请选择需要冲回的成交单");
    return;
  }
  await ElMessageBox.confirm("冲回将按贡献链生成负向冲回台账，确认执行？", "确认退房冲回");
  await clawbackReCommissions({ ...clawbackForm, orderId: clawbackForm.orderId });
  ElMessage.success("退房佣金冲回已完成");
  resetLedgerPage();
  await loadFinanceData();
}

const crossPeriodForm = reactive({
  originalLedgerId: undefined as number|undefined,
  deltaAmount: 0,
  settlementMonth: new Date().toISOString().slice(0, 7),
  reason: "跨期调整"
});

async function submitCrossPeriodAdjust() {
  if (!crossPeriodForm.originalLedgerId || !crossPeriodForm.deltaAmount) {
    ElMessage.warning("请选择原佣金明细，并填写非零调整差额");
    return;
  }
  await adjustReCommissionCrossPeriod({ ...crossPeriodForm,originalLedgerId:crossPeriodForm.originalLedgerId });
  ElMessage.success("跨期调整记录已生成");
  resetLedgerPage();
  await loadFinanceData();
}

const tierRollbackForm = reactive({
  projectId: undefined as number | undefined,
  cancelledOrderId: undefined as number | undefined,
  beneficiaryUserId: undefined as number | undefined,
  settlementMonth: new Date().toISOString().slice(0, 7)
});
const rollbackOrders = computed(()=>orders.value.filter(o=>o.projectId===tierRollbackForm.projectId && o.orderStatus==="CANCELLED"));
const rollbackBeneficiaries = computed(()=>[...new Set(ledgers.value.filter(l=>l.projectId===tierRollbackForm.projectId && l.ledgerType==="TIER_BONUS").map(l=>l.beneficiaryUserId))]);
watch(()=>tierRollbackForm.projectId,()=>{tierRollbackForm.cancelledOrderId=undefined;tierRollbackForm.beneficiaryUserId=undefined;});

async function submitTierRollback() {
  if (!tierRollbackForm.projectId || !tierRollbackForm.cancelledOrderId || !tierRollbackForm.beneficiaryUserId) {
    ElMessage.warning("请填写项目、取消订单及受益人");
    return;
  }
  await triggerReTierRollbackDeficit({
    projectId: tierRollbackForm.projectId,
    cancelledOrderId: tierRollbackForm.cancelledOrderId,
    beneficiaryUserId: tierRollbackForm.beneficiaryUserId,
    settlementMonth: tierRollbackForm.settlementMonth
  });
  ElMessage.success("已回算阶梯差额并记入个人欠款账簿");
  await loadFinanceData();
}

// --- 直接费用与佣金方案 ---
const expenseForm = reactive({
  projectId: undefined as number | undefined,
  expenseCategory: "AD_PROMOTION",
  amount: 0,
  description: ""
});

async function submitExpense() {
  if (!expenseForm.description.trim() || !(expenseForm.amount>0)) {
    ElMessage.warning("请填写费用事由和大于零的实际金额");
    return;
  }
  await submitReDirectExpense({
    projectId: expenseForm.projectId || selectedProjectId.value,
    expenseCategory: expenseForm.expenseCategory,
    amount: expenseForm.amount,
    description: expenseForm.description.trim()
  });
  ElMessage.success("门店直接费用已提交审批");
  expenseForm.description = "";
  await loadFinanceData();
}

async function handleApproveExpense(expense: any, approved: boolean) {
  await approveReDirectExpense(expense.id, approved);
  ElMessage.success(approved ? "直接费用已审批计入损益" : "已驳回该直接费用");
  await Promise.all([loadFinanceData(),budgetQueue.value?.reload()]);
}

const schemeForm = reactive({
  projectId: undefined as number | undefined,
  schemeName: "",
  productType:"ANY",
  commissionRatePct: 1.8,
  developerSplitPct: 25,
  visitSplitPct: 25,
  closerSplitPct: 50,
  penaltySplitPct: 10
});

const tierRules=ref<ReTierRule[]>([]);
const tierForm=reactive({effectiveMonth:new Date().toLocaleDateString("sv-SE").slice(0,7),qualifyingUnits:3,bonusPct:20,awardMode:"RETROACTIVE_MONTH" as ReTierRule["awardMode"]});
const tierProject=computed(()=>schemeForm.projectId || selectedProjectId.value);
async function loadTiers() {
  const id=tierProject.value;
  tierRules.value=[];
  if(showTab("scheme","commission_rules") && id) {
    const data=await listReTierRules(id);
    if (id===tierProject.value) tierRules.value=data;
  }
}
watch(tierProject,loadTiers);
async function publishTier() {
  if(!tierProject.value) {ElMessage.warning("请选择适用项目");return;}
  await createReTierRule({...tierForm,projectId:tierProject.value});await loadTiers();ElMessage.success("阶梯规则已发布");
}
async function submitScheme() {
  const pid = schemeForm.projectId || selectedProjectId.value;
  if (!pid) {
    ElMessage.warning("请选择适用项目");
    return;
  }
  await saveReCommissionScheme({ ...schemeForm, projectId: pid });
  ElMessage.success("佣金方案已生效");
  await schemeQueue.value?.reload();
}

onMounted(initData);
</script>

<template>
  <section class="re-finance-page">
    <div class="re-top-bar">
      <div class="re-title-group">
        <h2>{{ pageLabel || (viewMode === "MY_COMMISSIONS" ? "我的佣金" : "财务结算台") }}</h2>
        <el-radio-group v-if="canManage && !handle" v-model="viewMode" @change="loadFinanceData" size="small">
          <el-radio-button value="MY_COMMISSIONS">我的佣金</el-radio-button>
          <el-radio-button value="FINANCE_SETTLEMENT">财务结算台</el-radio-button>
        </el-radio-group>
      </div>
      <div class="re-toolbar">
        <el-select v-if="!handle || ['receipts','expenses','adjustments','schemes'].includes(page)" @change="loadFinanceData" v-model="selectedProjectId" clearable placeholder="全部项目口径" style="width: 190px">
          <el-option v-for="p in store.projects" :key="p.id" :label="p.projectName" :value="p.id" />
        </el-select>
        <!-- 财务与佣金页签不再挂载无关的合同买受人材料按钮 -->
        <el-select v-if="overview" v-model="overviewCurrency" aria-label="经营账币种" @change="loadFinanceData" style="width:125px"><el-option label="人民币 CNY" value="CNY"/><el-option label="港币 HKD" value="HKD"/><el-option label="美元 USD" value="USD"/></el-select>
        <el-button v-if="page==='receipts' && recordId" @click="router.push('/apps/real_estate/funds/receipts')">查看全部收款</el-button>
        <el-button v-else-if="viewMode==='FINANCE_SETTLEMENT' && showTab('receipt','cashier') && financeTab==='receipt'" type="primary" @click="openReceipt()">登记收款</el-button>
        <el-button v-if="exportRows.length" @click="exportLedgersCsv">导出当前明细</el-button>
        <el-button :loading="loading" @click="refreshFinance">刷新</el-button>
      </div>
    </div>

    <el-alert v-if="dataIssue" :title="dataIssue" type="error" :closable="false"/>

    <!-- 视角 1：我的佣金（顾问默认，仅在存在数据时展示净额摘要，不堆砌空/零卡片） -->
    <template v-if="viewMode === 'MY_COMMISSIONS'">
      <el-card shadow="never" style="margin-bottom: 14px">
        <template #header>
          <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;">
            <strong>我的佣金明细</strong>
            <div v-if="myCommissionTotals.length || pendingDisputeCount > 0 || deficits.some(d => Number(d.remainingDeficitAmount) > 0)" style="display: flex; gap: 12px; font-size: 13px; color: #475569;">
              <span v-if="myCommissionTotals.length">本页净额：<strong>{{ myCommissionTotals.join(" / ") }}</strong></span>
              <span v-if="deficits.some(d => Number(d.remainingDeficitAmount) > 0)">待处理退佣/欠款：<strong>{{ deficits.filter(d => Number(d.remainingDeficitAmount) > 0).length }} 笔</strong></span>
              <span v-if="pendingDisputeCount > 0">处理中异议：<strong>{{ pendingDisputeCount }} 条</strong></span>
            </div>
          </div>
        </template>
        <el-table v-loading="loading" :data="pagedLedgers" empty-text="实收按方案计提后，这里会列出你的贡献角色、金额和账期。" size="small" border>
          <el-table-column prop="id" label="编号" width="68" align="center" />
          <el-table-column label="成交单" width="96"><template #default="{row}">
            <el-button v-if="canVisit('contracts/orders')" link type="primary" @click="router.push('/apps/real_estate/contracts/orders/'+row.orderId)">#{{row.orderId}}</el-button>
            <span v-else>#{{row.orderId}}</span>
          </template></el-table-column>
          <el-table-column label="贡献角色" width="92"><template #default="{row}">{{ledgerLabel(row.contributionRole)}}</template></el-table-column>
          <el-table-column label="类型" width="92"><template #default="{row}">{{ledgerLabel(row.ledgerType)}}</template></el-table-column>
          <el-table-column label="佣金金额" width="116">
            <template #default="{ row }">{{ ledgerMoney(row.commissionAmount,row.currency) }}</template>
          </el-table-column>
          <el-table-column prop="settlementMonth" label="账期" width="84" />
          <el-table-column label="状态" width="84"><template #default="{row}">{{ledgerLabel(row.settlementStatus)}}</template></el-table-column>
          <el-table-column prop="note" label="说明" min-width="120" show-overflow-tooltip />
          <el-table-column label="操作" width="86" align="center">
            <template #default="{ row }">
              <el-button v-if="permit('commission_self')" size="small" link @click="openDisputeFromLedger(row)">异议</el-button>
            </template>
          </el-table-column>
        </el-table>
        <ReTablePager v-model:page="ledgerPage" v-model:size="ledgerSize" :total="ledgerTotal" />
        <div v-if="ledgerCursors.length>1 || hasNextLedgerPage" class="ledger-pager">
          <el-button :disabled="loading || ledgerCursors.length===1" @click="changeLedgerPage(false)">上一批历史</el-button>
          <span>第 {{ ledgerCursors.length }} 批</span>
          <el-button :disabled="loading || !hasNextLedgerPage" @click="changeLedgerPage(true)">加载更早批次</el-button>
        </div>
      </el-card>


      <el-card shadow="never">
        <template #header><strong>我提交的异议复核记录</strong></template>
        <el-table :data="pagedDisputes" size="small" empty-text="还没有佣金异议。顾问可以在自己的佣金明细上提出异议。" border>
          <el-table-column prop="ledgerId" label="明细编号" width="90" />
          <el-table-column label="异议原因" min-width="170"><template #default="{row}">{{disputeReasons[row.reasonCode] || row.reasonCode}}</template></el-table-column>
          <el-table-column prop="detailText" label="异议说明" min-width="200" />
          <el-table-column label="处理状态" width="110"><template #default="{row}">{{disputeStates[row.disputeStatus] || row.disputeStatus}}</template></el-table-column>
          <el-table-column prop="financeReply" label="财务复核意见" min-width="200" />
        </el-table>
        <ReTablePager v-model:page="disputePage" v-model:size="disputeSize" :total="disputeTotal" />
      </el-card>
    </template>

    <!-- 视角 2：财务结算台（财务与主管） -->
    <template v-else>
      <el-row v-if="overview" :gutter="10" style="margin-bottom: 14px">
        <el-col :xs="12" :md="6">
          <el-card shadow="never">
            <div class="re-muted">签约额 / 认购额</div>
            <div class="re-kpi-sm">{{ formatExactMoney(overview.signedGmv) }}</div>
            <div class="re-muted">认购：{{ formatExactMoney(overview.subscribedGmv) }}</div>
          </el-card>
        </el-col>
        <el-col :xs="12" :md="6">
          <el-card shadow="never">
            <div class="re-muted">已核实收（房款 / 服务费）</div>
            <div class="re-kpi-sm">{{ formatExactMoney(overview.companyHousingCashReceived) }}</div>
            <div class="re-muted">渠道费：{{ formatExactMoney(overview.agencyServiceFeeReceived) }}</div>
          </el-card>
        </el-col>
        <el-col :xs="12" :md="6">
          <el-card shadow="never">
            <div class="re-muted">累计计提 / 退房冲回</div>
            <div class="re-kpi-sm">{{ formatExactMoney(overview.accruedCommission) }}</div>
            <div class="re-muted">冲回：{{ formatExactMoney(overview.clawbackCommission) }}</div>
          </el-card>
        </el-col>
        <el-col :xs="12" :md="6">
          <el-card shadow="never">
            <div class="re-muted">核准直接费 / 经营净贡献</div>
            <div class="re-kpi-sm">{{ formatExactMoney(overview.netOperatingContribution) }}</div>
            <div class="re-muted">费用：{{ formatExactMoney(overview.approvedDirectExpense) }}</div>
          </el-card>
        </el-col>
      </el-row>

      <el-tabs :class="{'re-single-tab':handle}" v-model="financeTab">
        <el-tab-pane v-if="showTab('receipt','cashier')" label="实收登记与自动分佣" name="receipt">
          <ReBusinessQueue ref="receiptQueue" :project-id="selectedProjectId" source="funds/receipts" heading="已登记回单" embedded/>
        </el-tab-pane>

        <el-tab-pane v-if="showTab('disputes','commission_review')" :label="`待复核佣金异议 (${pendingDisputeCount})`" name="disputes">
          <el-table :data="pagedDisputes" size="small" empty-text="还没有佣金异议。顾问可以在自己的佣金明细上提出异议。" border>
            <el-table-column prop="id" label="异议编号" width="90" />
            <el-table-column prop="ledgerId" label="原明细编号" width="105" />
            <el-table-column label="异议原因" min-width="170"><template #default="{row}">{{disputeReasons[row.reasonCode] || row.reasonCode}}</template></el-table-column>
            <el-table-column prop="detailText" label="异议诉求" min-width="220" />
            <el-table-column label="状态" width="100"><template #default="{row}">{{disputeStates[row.disputeStatus] || row.disputeStatus}}</template></el-table-column>
            <el-table-column prop="financeReply" label="财务复核结论" min-width="180" />
            <el-table-column label="操作" width="120" fixed="right">
              <template #default="{ row }">
                <el-button v-if="row.disputeStatus === 'OPEN' && row.appellantUserId!==authStore.currentUser?.userId && permit('commission_review')" size="small" link type="primary" @click="openResolveDisputeModal(row)">
                  复核裁决
                </el-button>
                <span v-else-if="row.disputeStatus==='OPEN' && row.appellantUserId===authStore.currentUser?.userId">待其他同事复核</span>
              </template>
            </el-table-column>
          </el-table>
          <ReTablePager v-model:page="disputePage" v-model:size="disputeSize" :total="disputeTotal" />
        </el-tab-pane>

        <el-tab-pane v-if="showTab('adjust','commission_adjust')" label="退房冲回与跨期调账" name="adjust">
          <el-row :gutter="12" class="re-equal-cards">
            <el-col :xs="24" :lg="8">
              <el-card shadow="never" class="re-adjust-card">
                <template #header><strong>退房佣金全链冲回</strong></template>
                <el-form label-width="90px" size="small" class="re-adjust-form">
                  <el-form-item label="成交单">
                    <ReFinanceOrderPicker v-model="clawbackForm.orderId" :options="orders" :project-id="selectedProjectId" @select="rememberOrder"/>
                  </el-form-item>
                  <el-form-item label="冲回账期"><el-date-picker v-model="clawbackForm.settlementMonth" type="month" value-format="YYYY-MM" style="width: 100%" /></el-form-item>
                  <el-form-item label="没收定金"><ReMoneyInput v-model="clawbackForm.forfeitedPenaltyAmount" /></el-form-item>
                  <el-form-item label="原因"><el-input v-model="clawbackForm.reason" /></el-form-item>
                  <el-form-item class="re-adjust-submit"><el-button type="danger" @click="submitClawback">执行冲回</el-button></el-form-item>
                </el-form>
              </el-card>
            </el-col>
            <el-col :xs="24" :lg="8">
              <el-card shadow="never" class="re-adjust-card">
                <template #header><strong>跨期调佣冲正</strong></template>
                <el-form label-width="90px" size="small" class="re-adjust-form">
                  <el-form-item label="原佣金明细"><el-select v-model="crossPeriodForm.originalLedgerId" filterable placeholder="按明细号、账期或金额查找" no-data-text="当前范围内还没有已计提的佣金" style="width: 100%">
                  <el-option v-for="l in ledgers" :key="l.id" :value="l.id" :label="'#'+l.id+' · '+l.settlementMonth+' · '+ledgerLabel(l.contributionRole)+' · '+ledgerMoney(l.commissionAmount,l.currency)"/>
                </el-select></el-form-item>
                  <el-form-item label="调整差额(元)"><el-input-number v-model="crossPeriodForm.deltaAmount" :precision="2" :controls="false" placeholder="调增填正数，调减填负数" style="width: 100%" /></el-form-item>
                  <el-form-item label="入账月份"><el-date-picker v-model="crossPeriodForm.settlementMonth" type="month" value-format="YYYY-MM" style="width: 100%" /></el-form-item>
                  <el-form-item label="调账原因"><el-input v-model="crossPeriodForm.reason" /></el-form-item>
                  <el-form-item class="re-adjust-submit"><el-button type="warning" @click="submitCrossPeriodAdjust">生成跨期调整单</el-button></el-form-item>
                </el-form>
              </el-card>
            </el-col>
            <el-col :xs="24" :lg="8">
              <el-card shadow="never" class="re-adjust-card">
                <template #header><strong>阶梯跳档退回转欠款</strong></template>
                <el-form label-width="90px" size="small" class="re-adjust-form">
                  <el-form-item label="项目">
                    <el-select v-model="tierRollbackForm.projectId" style="width: 100%">
                      <el-option v-for="p in store.projects" :key="p.id" :label="p.projectName" :value="p.id" />
                    </el-select>
                  </el-form-item>
                  <el-form-item label="退房单">
                    <ReFinanceOrderPicker v-model="tierRollbackForm.cancelledOrderId" :options="rollbackOrders" :project-id="tierRollbackForm.projectId" scope="cancelled" :disabled="!tierRollbackForm.projectId" @select="rememberOrder"/>
                  </el-form-item>
                  <el-form-item label="受益人">
                    <el-select v-model="tierRollbackForm.beneficiaryUserId" no-data-text="所选项目还没有阶梯奖金受益人" filterable style="width: 100%">
                      <el-option v-for="id in rollbackBeneficiaries" :key="id" :label="store.teamUsers.find(u=>u.id===id)?.nickname || '员工 '+id" :value="id" />
                    </el-select>
                  </el-form-item>
                  <el-form-item class="re-adjust-submit"><el-button type="warning" @click="submitTierRollback">回算阶梯差额欠款</el-button></el-form-item>
                </el-form>
              </el-card>
            </el-col>
          </el-row>
          <h3>冲回与调账记录</h3>
          <el-table :data="pagedAdjustments" size="small" empty-text="退房冲回或跨期调整入账后，原单、金额和依据会列在这里。">
            <el-table-column prop="orderId" label="成交单编号"/>
            <el-table-column label="类型"><template #default="{row}">{{ ledgerLabel(row.ledgerType) }}</template></el-table-column>
            <el-table-column label="调整金额"><template #default="{row}">{{ ledgerMoney(row.commissionAmount,row.currency) }}</template></el-table-column>
            <el-table-column prop="settlementMonth" label="入账月份"/>
            <el-table-column prop="note" min-width="220" label="依据"/>
            <el-table-column v-if="canVisit('commissions/payments')" label="来源" width="100"><template #default="{row}">
              <el-button link type="primary" @click="router.push('/apps/real_estate/commissions/payments/'+row.id)">查看明细</el-button>
            </template></el-table-column>
          </el-table>
          <ReTablePager v-model:page="adjustPage" v-model:size="adjustSize" :total="adjustTotal" />
        <div v-if="ledgerCursors.length>1 || hasNextLedgerPage" class="ledger-pager">
          <el-button :disabled="loading || ledgerCursors.length===1" @click="changeLedgerPage(false)">上一批历史</el-button>
          <span>第 {{ ledgerCursors.length }} 批</span>
          <el-button :disabled="loading || !hasNextLedgerPage" @click="changeLedgerPage(true)">加载更早批次</el-button>
        </div>
        </el-tab-pane>

        <el-tab-pane v-if="showTab('expenses','oa','cash_review')" label="门店直接费用" name="expenses">
          <el-form v-if="permit('oa')" inline size="small" style="margin-bottom: 12px">
            <el-form-item label="费用类别">
              <el-select v-model="expenseForm.expenseCategory" style="width: 150px">
                <el-option label="投放获客广告费" value="AD_PROMOTION" />
                <el-option label="老带新礼品/礼品费" value="CUSTOMER_GIFT" />
                <el-option label="垫资/过桥费" value="CHANNEL_FEE" />
              </el-select>
            </el-form-item>
            <el-form-item label="金额(元)"><ReMoneyInput v-model="expenseForm.amount" /></el-form-item>
            <el-form-item label="事由说明"><el-input v-model="expenseForm.description" style="width: 240px" /></el-form-item>
            <el-form-item><el-button type="primary" @click="submitExpense">申报直接费用</el-button></el-form-item>
          </el-form>
          <ReBusinessQueue ref="budgetQueue" :project-id="selectedProjectId" v-if="permit('cash_review')" source="funds/expenses" heading="项目预算执行情况" embedded/>
          <el-table :data="pagedExpenses" size="small" empty-text="暂无费用单。门店申报后，财务可以在这里核准入账。" border>
            <el-table-column prop="expenseCategory" label="类别" width="140" />
            <el-table-column label="金额(元)" width="140">
              <template #default="{ row }">{{ formatExactMoney(row.amount) }}</template>
            </el-table-column>
            <el-table-column prop="description" label="事由说明" min-width="220" />
            <el-table-column prop="approvalStatus" label="审核状态" width="110" />
            <el-table-column label="审核" width="150">
              <template #default="{ row }">
                <template v-if="permit('cash_review') && row.approvalStatus === 'PENDING' && row.applicantUserId!==authStore.currentUser?.userId">
                  <el-button size="small" link type="success" @click="handleApproveExpense(row, true)">核准入账</el-button>
                  <el-button size="small" link type="danger" @click="handleApproveExpense(row, false)">驳回</el-button>
                </template>
                <span v-else-if="row.approvalStatus==='PENDING' && row.applicantUserId===authStore.currentUser?.userId">待其他同事复核</span>
              </template>
            </el-table-column>
          </el-table>
          <ReTablePager v-model:page="expensePage" v-model:size="expenseSize" :total="expenseTotal" />
        </el-tab-pane>

        <el-tab-pane v-if="showTab('scheme','commission_rules')" label="佣金规则配置" name="scheme">
          <el-form label-width="120px" style="max-width: 520px">
            <el-form-item label="项目">
              <el-select v-model="schemeForm.projectId" style="width: 100%">
                <el-option v-for="p in store.projects" :key="p.id" :label="p.projectName" :value="p.id" />
              </el-select>
            </el-form-item>
            <el-form-item label="适用业态"><el-select v-model="schemeForm.productType"><el-option label="全部业态" value="ANY"/><el-option label="住宅" value="RESIDENTIAL"/><el-option label="车位" value="PARKING"/><el-option label="商铺" value="SHOP"/><el-option label="办公" value="OFFICE"/></el-select></el-form-item>
            <el-form-item label="方案名称"><el-input v-model="schemeForm.schemeName" /></el-form-item>
            <el-form-item label="总佣金率(%)"><el-input-number v-model="schemeForm.commissionRatePct" :step="0.1" :precision="2" /></el-form-item>
            <el-form-item label="拓客/带看/成交%">
              <div class="re-split-inputs">
                <el-input-number v-model="schemeForm.developerSplitPct" :min="0" :max="100" :controls="false" placeholder="拓客%" />
                <el-input-number v-model="schemeForm.visitSplitPct" :min="0" :max="100" :controls="false" placeholder="带看%" />
                <el-input-number v-model="schemeForm.closerSplitPct" :min="0" :max="100" :controls="false" placeholder="成交%" />
              </div>
            </el-form-item>
            <el-form-item><el-button type="primary" @click="submitScheme">保存佣金方案</el-button></el-form-item>
          </el-form>
          <ReBusinessQueue ref="schemeQueue" :project-id="selectedProjectId" source="commissions/schemes" heading="已登记方案" embedded/>
          <h3>月度签约阶梯奖金</h3>
          <el-form label-width="120px" style="max-width:520px">
            <el-form-item label="生效月份"><el-date-picker v-model="tierForm.effectiveMonth" type="month" value-format="YYYY-MM"/></el-form-item>
            <el-form-item label="签约门槛（套）"><el-input-number v-model="tierForm.qualifyingUnits" :min="2" :precision="0"/></el-form-item>
            <el-form-item label="实得佣金加奖（%）"><el-input-number v-model="tierForm.bonusPct" :min="0.01" :max="100" :precision="2"/></el-form-item>
            <el-form-item label="适用订单"><el-select v-model="tierForm.awardMode"><el-option label="追溯当月全部住宅及公寓签约" value="RETROACTIVE_MONTH"/><el-option label="仅门槛及以后的住宅及公寓签约" value="NEW_ONLY"/></el-select></el-form-item>
            <el-form-item><el-button @click="publishTier">发布阶梯规则</el-button></el-form-item>
          </el-form>
          <el-table :data="tierRules" empty-text="该项目还未配置阶梯奖金"><el-table-column prop="effectiveMonth" label="生效月"/><el-table-column prop="qualifyingUnits" label="签约套数"/><el-table-column prop="bonusPct" label="加奖比例（%）"/><el-table-column label="适用订单"><template #default="{row}">{{row.awardMode==="NEW_ONLY"?"仅门槛及以后的订单":"追溯当月全部订单"}}</template></el-table-column></el-table>
        </el-tab-pane>
      </el-tabs>
    </template>

    <el-card v-if="page==='disputes' || (viewMode==='MY_COMMISSIONS' && deficits.length)" shadow="never">
      <template #header><strong>退佣待抵扣明细</strong></template>
      <el-table :data="pagedDeficits" size="small" empty-text="当前范围内暂无退佣待抵扣记录">
        <el-table-column v-if="viewMode!=='MY_COMMISSIONS'" prop="beneficiaryUserId" label="受益人编号"/>
        <el-table-column prop="orderId" label="原成交单编号"/><el-table-column prop="settlementMonth" label="账期"/>
        <el-table-column prop="triggerReason" label="产生原因"/><el-table-column prop="deficitAmount" label="退佣金额"/>
        <el-table-column prop="remainingDeficitAmount" label="待抵扣金额"/>
      </el-table>
      <ReTablePager v-model:page="deficitPage" v-model:size="deficitSize" :total="deficitTotal" hide-when-empty />
    </el-card>

    <el-dialog v-model="receiptOpen" title="登记收款" width="min(590px, 95vw)" align-center
      :close-on-click-modal="false" :close-on-press-escape="!receiptSaving" :show-close="!receiptSaving">
      <el-alert v-if="receiptIssue || dataIssue" :title="receiptIssue || dataIssue" type="warning" :closable="false"/>
      <div v-if="!orders.length && !loading && !dataIssue" class="re-form-empty">
        <p>当前范围内还没有可收款的成交单。完成认购后，出纳就可以凭回单登记。</p>
        <el-button v-if="canVisit('contracts/orders')" @click="router.push('/apps/real_estate/contracts/orders')">前往认购与签约</el-button>
      </div>
            <el-form v-else label-position="top" class="re-receipt-form">
              <el-form-item label="成交单">
                <ReFinanceOrderPicker v-model="receiptForm.orderId" :options="orders" :project-id="selectedProjectId" scope="active" @select="rememberOrder"/>
              </el-form-item>
              <el-form-item label="收款性质">
                <el-select v-model="receiptForm.receiptKind" style="width: 170px">
                  <el-option v-if="selectedOrder?.saleMode==='AGENCY'" label="客户已向开发商付款（备案）" value="DEVELOPER_ESCROW" />
                  <el-option v-if="selectedOrder?.saleMode!=='AGENCY'" label="自销房款或定金" value="HOUSING_CASH" />
                  <el-option label="开发商/渠道服务费" value="AGENCY_SERVICE_FEE" />
                </el-select>
              </el-form-item>
              <el-form-item label="实际付款人"><el-input v-model="receiptForm.payerName" placeholder="个人姓名或付款单位" maxlength="120"/></el-form-item>
              <el-form-item label="付款账户标识"><el-input v-model="receiptForm.payerAccountRef" placeholder="银行或渠道账户代号" maxlength="128"/></el-form-item>
              <el-form-item v-if="receiptForm.receiptKind!=='AGENCY_SERVICE_FEE' && paymentPhases.length" label="对应期次"><el-select v-model="receiptForm.scheduleId" clearable style="width:215px"><el-option v-for="p in paymentPhases" :key="p.id" :value="p.id!" :label="'第 '+p.phaseNo+' 期，'+ledgerMoney(p.dueAmount ?? 0,selectedOrder?.currency)"/></el-select></el-form-item>
              <el-form-item label="收款方式"><el-select v-model="receiptForm.settlementChannel" style="width:130px"><el-option label="银行转账" value="BANK_TRANSFER"/><el-option label="现金" value="CASH"/><el-option label="非现金抵扣" value="OFFSET"/></el-select></el-form-item>
              <el-form-item label="实际到账金额">
                <el-input-number v-model="receiptForm.amount" :min="0" :precision="2" :controls="false" aria-label="实际到账金额"/><span>{{ selectedOrder?.currency }}</span>
                <small v-if="remainingDue!==undefined">本期未收 {{ ledgerMoney(remainingDue,selectedOrder?.currency) }}</small>
              </el-form-item>
              <el-form-item label="凭证号"><el-input v-model="receiptForm.voucherNo" style="width: 140px" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="receiptSaving" @click="receiptOpen=false">关闭</el-button>
        <el-button v-if="orders.length" type="primary" :loading="receiptSaving" @click="submitReceipt">确认登记收款</el-button>
      </template>
    </el-dialog>

    <!-- 顾问提出佣金异议弹窗 -->
    <el-dialog v-model="disputeDialogVisible" title="提出佣金明细异议" width="min(480px, 95vw)" align-center :close-on-click-modal="!disputeSaving" :close-on-press-escape="!disputeSaving" :show-close="!disputeSaving">
      <el-form label-width="95px">
        <el-form-item label="目标明细">
          <span v-if="targetLedger">#{{ targetLedger.id }}（成交单 #{{ targetLedger.orderId }} · 实计 {{ ledgerMoney(targetLedger.commissionAmount,targetLedger.currency) }}）</span>
        </el-form-item>
        <el-form-item label="异议类别">
          <el-select v-model="disputeForm.reasonCode" style="width: 100%">
            <el-option v-for="(label,code) in disputeReasons" :key="code" :label="label" :value="code"/>
          </el-select>
        </el-form-item>
        <el-form-item label="异议依据" required>
          <el-input v-model="disputeForm.detailText" type="textarea" :rows="3" placeholder="请写明带看时间/签约凭证或应调整份额" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="disputeSaving" @click="disputeDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="disputeSaving" @click="submitDispute">确认提交异议</el-button>
      </template>
    </el-dialog>

    <!-- 财务固定要素复核弹窗（人员、原单、账期、差额、依据） -->
    <el-dialog v-model="resolveDisputeDialogVisible" title="财务复核佣金异议" width="min(520px, 95vw)" align-center :close-on-click-modal="!disputeSaving" :close-on-press-escape="!disputeSaving" :show-close="!disputeSaving">
      <p v-if="readingDisputeSource" role="status">正在读取原佣金明细…</p>
      <el-alert v-else-if="disputeSourceIssue" type="error" :closable="false"><template #title>{{disputeSourceIssue}} <el-button link @click="loadDisputeSource">重试</el-button></template></el-alert>
      <el-descriptions v-else-if="activeDispute && activeDisputeLedger" :column="2" border size="small" style="margin-bottom: 12px">
        <el-descriptions-item label="异议提交人">{{ store.teamUsers.find(u=>u.id===activeDispute.appellantUserId)?.nickname || '员工 #'+activeDispute.appellantUserId }}</el-descriptions-item>
        <el-descriptions-item label="关联成交单">#{{ activeDisputeLedger.orderId }}</el-descriptions-item>
        <el-descriptions-item label="原结算账期">{{ activeDisputeLedger.settlementMonth }}</el-descriptions-item>
        <el-descriptions-item label="原明细金额">{{ ledgerMoney(activeDisputeLedger.commissionAmount,activeDisputeLedger.currency) }}</el-descriptions-item>
        <el-descriptions-item label="申请依据" :span="2">{{ activeDispute.detailText }}</el-descriptions-item>
      </el-descriptions>
      <el-form label-width="105px">
        <el-form-item label="裁决结果">
          <el-radio-group v-model="resolveForm.upheld">
            <el-radio :value="true">异议成立并调差</el-radio>
            <el-radio :value="false">驳回异议维持原账</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item v-if="resolveForm.upheld && permit('commission_adjust')" :label="'调整差额'+(activeDisputeLedger?.currency?'（'+activeDisputeLedger.currency+'）':'')">
          <el-input-number v-model="resolveForm.adjustmentDelta" :controls="false" :precision="2" placeholder="调增填正数，调减填负数"/>
        </el-form-item>
        <el-form-item label="财务复核依据" required>
          <el-input v-model="resolveForm.financeReply" type="textarea" :rows="2" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="disputeSaving" @click="resolveDisputeDialogVisible = false">取消</el-button>
        <el-button type="primary" :disabled="!activeDisputeLedger" :loading="disputeSaving" @click="submitResolveDispute">确认裁决归档</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<style scoped>
.re-receipt-form { display:grid; grid-template-columns:repeat(auto-fit,minmax(205px,1fr)); gap:0 18px; }
.ledger-pager { display:flex; justify-content:flex-end; align-items:center; gap:12px; margin-top:12px; }
.re-form-empty { line-height:1.6; }

.re-top-bar,
.re-title-group,
.re-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}

.re-top-bar {
  justify-content: space-between;
  margin-bottom: 14px;
}

.re-top-bar h2 {
  margin: 0;
}

.re-kpi {
  font-size: 22px;
  font-weight: 600;
  color: #0f172a;
  margin-top: 4px;
}

.re-kpi-sm {
  font-size: 18px;
  font-weight: 600;
  color: #0f172a;
  margin: 4px 0;
}

.re-muted {
  color: #64748b;
  font-size: 13px;
}

.re-equal-cards {
  align-items: stretch;
  margin-bottom: 16px;
}

.re-equal-cards > .el-col {
  display: flex;
}

.re-adjust-card {
  width: 100%;
  display: flex;
  flex-direction: column;
}

.re-adjust-card :deep(.el-card__body) {
  flex: 1;
  display: flex;
  flex-direction: column;
}

.re-adjust-form {
  flex: 1;
  display: flex;
  flex-direction: column;
}

.re-adjust-submit {
  margin-top: auto;
  margin-bottom: 0;
}

.re-split-inputs {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  width: 100%;
}

.re-split-inputs :deep(.el-input-number) {
  width: 100%;
}
</style>
