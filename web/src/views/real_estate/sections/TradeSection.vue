<script setup lang="ts">
import {localWorkDate} from "../../../../../shared/real-estate/calendar";
import { computed, nextTick,onBeforeUnmount,onMounted, reactive, ref, watch } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import {
  adjudicateReFiling,
  approveReQuote,
  compareReQuotes,
  confirmReAgencyHold,
  confirmReSigning,
  createReQuote,
  decideReSwap,
  handleReOrderBreach,
  initiateReSwap,
  listReFilings,
  listReHolds,
  listReOrders,
  listReQuotes,
  modifyReOrder,
  pendingReAmendment,reviewReAmendment,
  requestReUnitHold,
  submitReFiling,
  subscribeReOrder,subscribeReBundle,getReSaleBundle,
  updateReMortgageStage,
  verifyReFiling,
  type ReOrderRow,
  type ReUnitHoldRow
} from "@/api/modules/real-estate";
import { useAuthStore } from "@/stores/modules/auth";
import { useReWorkPage } from "../useReWorkPage";
import ReTablePager from "../components/ReTablePager.vue";
import { useClientPagination } from "../components/useTablePagination";
import { useRealEstateStore } from "@/stores/modules/real-estate";
import { formatExactMoney } from "@/utils/re-money";
import {tradeId,useReTradeNavigation} from "../useReTradeNavigation";
import ReTradeSourceSelect from "../ReTradeSourceSelect.vue";
import ReTradeRoomSelect from "../ReTradeRoomSelect.vue";
import ReTradeQuotePicker from "../ReTradeQuotePicker.vue";
import ReQuoteSheetDialog from "../ReQuoteSheetDialog.vue";
import ReBuyerDocuments from "../ReBuyerDocuments.vue";
import ReMoneyInput from "../ReMoneyInput.vue";

interface BuyerEntry {
  buyerRef?:string;
  name: string;
  idNo: string;
  phone: string;
  sharePct: number;
  role: "PRIMARY" | "CO_BUYER" | "AGENT";
}

const COMPLIANCE_CHECKLIST = [
  "身份证原件核验",
  "户口本与家庭关系证明",
  "婚姻状况证明",
  "购房资格核验",
  "个人征信报告",
  "首付资金来源凭证"
];

const emit = defineEmits<{
  (e: "goFinanceReceipt", orderId: number, projectId?: number): void;
  (e: "goAfterSales", orderId: number, projectId?: number): void;
  (e: "goOpening"): void;
}>();

const authStore = useAuthStore();
const store = useRealEstateStore();

const canTrade = computed(() => authStore.hasPermission("biz_real_estate:trade"));
const canManage = computed(() => authStore.hasPermission("biz_real_estate:team"));
const canSite = computed(() => authStore.hasPermission("biz_real_estate:unit"));

const { handle,page,pageLabel,recordId,route }=useReWorkPage();
type TradeTab="orders"|"filings"|"holds"|"quotes";
const leafTabs:Record<string,TradeTab>={filings:"filings",reception:"filings",disputes:"filings",holds:"holds",orders:"orders",buyers:"orders",changes:"orders",quotes:"quotes"};
const initialTab=leafTabs[page.value] || "orders";
const activeSubTab=ref<TradeTab>(initialTab);
const showTab=(tab:TradeTab)=>!handle.value || initialTab===tab;
const showPage=(...pages:string[])=>!handle.value || pages.includes(page.value);

const {go,allowed,origin,back,savedRecord}=useReTradeNavigation();
const selectedProjectId=ref(tradeId(route?.query?.projectId));
const opportunityId=computed(()=>tradeId(route?.query?.opportunityId));
const sourcesOpen=ref(false),loadError=ref("");
let generation=0,alive=true;
onBeforeUnmount(()=>{alive=false;generation++;});
function sourceRoute(target:string,id?:number,row?:{projectId?:number;opportunityId?:number;unitId?:number},newQuote?:string){
  go(target,id,{projectId:row?.projectId ?? selectedProjectId.value,opportunityId:row?.opportunityId ?? opportunityId.value,unitId:row?.unitId,newQuote});
}
function startQuote(){sourcesOpen.value=false;sourceRoute("contracts/quotes",undefined,undefined,"1");}
const loading = ref(false);

const orders = ref<ReOrderRow[]>([]);
const hasEarlier=ref(false), loadingEarlier=ref(false),earlierError=ref("");
const orderPageSize=30;
const orderInput=ref(String(route?.query?.orderNo || "")), orderFilter=ref(orderInput.value.trim());
function applyOrderFilter(){orderFilter.value=orderInput.value.trim();void loadTradeData();}
const filings = ref<any[]>([]);
const holds = ref<ReUnitHoldRow[]>([]);
const quotes = ref<any[]>([]);

const { page: ordersPage, size: ordersSize, total: ordersTotal, pagedRows: pagedOrders } = useClientPagination(orders, 20);
const { page: holdsPage, size: holdsSize, total: holdsTotal, pagedRows: pagedHolds } = useClientPagination(holds, 20);
const { page: quotesPage, size: quotesSize, total: quotesTotal, pagedRows: pagedQuotes } = useClientPagination(quotes, 20);


function oppLabel(oppId?: number) {
  const o = store.opportunities.find((item) => item.id === oppId);
  return o ? `${o.title} (${o.opportunityCode})` : `#${oppId || "-"}`;
}

function projectLabel(projectId?: number) {
  return store.projects.find((p) => p.id === projectId)?.projectName || `#${projectId || "-"}`;
}

function orderStatusText(status: string) {
  const map: Record<string, string> = {
    SUBSCRIBED: "已认购待签约",
    SIGN_PENDING: "待签约",
    SIGNED: "已签约",
    SWAP_PENDING: "换房审批中",
    SWAPPED: "已换房",
    CANCELLED: "已退房/解除",
    BREACH_HANDLING: "违约处置中"
  };
  return map[status] || status;
}

function parseBuyersDisplay(json?: string): string {
  if (!json) return "未登记";
  try {
    const arr = JSON.parse(json);
    if (Array.isArray(arr)) {
      return arr.map((b: any) => `${b.name || "-"}${b.sharePct ? `(${b.sharePct}%)` : ""}`).join("、");
    }
  } catch {
    // ignore
  }
  return json;
}

function parseBuyerRows(json?: string): BuyerEntry[] {
  if (json) {
    try {
      const arr = JSON.parse(json);
      if (Array.isArray(arr) && arr.length > 0) {
        return arr.map((b: any, idx: number) => ({
          buyerRef:b.buyerRef,
          name: b.name || "",
          idNo: b.idNo || "",
          phone: b.phone || "",
          sharePct: Number(b.sharePct) || (idx === 0 ? 100 : 0),
          role: b.role === "AGENT" ? "AGENT" : b.role === "CO_BUYER" ? "CO_BUYER" : "PRIMARY"
        }));
      }
    } catch {
      // ignore
    }
  }
  return [{ name: "", idNo: "", phone: "", sharePct: 100, role: "PRIMARY" }];
}

async function initData() {
  await Promise.all([store.ensureProjects(), store.ensureOpportunities()]);
  if (!route?.query?.projectId && !recordId.value && !selectedProjectId.value && store.selectedProjectId) {
    selectedProjectId.value = store.selectedProjectId;
  }
  await loadTradeData();

  if(!alive)return;
  if(page.value==="quotes" && route?.query?.newQuote==="1" && canTrade.value){openQuoteModal();return;}
  const intent = store.consumeIntent("CREATE_QUOTE");
  if (intent) {
    activeSubTab.value = "quotes";
    quoteForm.opportunityId = intent.opportunityId;
    if (intent.projectId && selectedProjectId.value!==intent.projectId) {selectedProjectId.value=intent.projectId;await nextTick();}
    quoteForm.unitId = intent.unitId;
    quoteDialogVisible.value = true;
  }
}

async function loadTradeData() {
  const ticket=++generation;loading.value=true;loadError.value="";earlierError.value="";loadingEarlier.value=false;hasEarlier.value=false;
  try {
    const pid = selectedProjectId.value;
    const [orderRows, filingRows, holdRows, quoteRows] = await Promise.all([
      showTab("orders") ? listReOrders(pid,recordId.value,{opportunityId:opportunityId.value,orderNo:orderFilter.value||undefined,size:orderPageSize+1}) : [],
      showTab("filings") ? listReFilings(pid,recordId.value) : [],
      showTab("holds") ? listReHolds(pid,recordId.value) : [],
      showTab("quotes") ? listReQuotes(pid,Number(route?.query?.opportunityId)||undefined,recordId.value) : []
    ]);
    if(ticket!==generation || !alive)return;
    orders.value=orderRows.slice(0,orderPageSize);hasEarlier.value=orderRows.length>orderPageSize;
    filings.value = filingRows.filter(r => page.value==="reception" ? r.filingStatus==="PENDING" : page.value==="disputes" ? r.filingStatus==="COLLISION_PENDING" : true);
    holds.value = holdRows;
    quotes.value = quoteRows;
  } catch (err: any) {
    if(ticket===generation){loadError.value=err?.response?.data?.message || err?.message || "未能读取台账";orders.value=[];filings.value=[];holds.value=[];quotes.value=[];}
  } finally {
    if(ticket===generation)loading.value = false;
  }
}

async function loadEarlierOrders(){
  if(!hasEarlier.value || loadingEarlier.value)return;
  const ticket=generation;loadingEarlier.value=true;earlierError.value="";
  try{
    const result=await listReOrders(selectedProjectId.value,recordId.value,{opportunityId:opportunityId.value,
      beforeId:orders.value[orders.value.length-1]?.id,orderNo:orderFilter.value||undefined,size:orderPageSize+1});
    if(ticket!==generation)return;
    orders.value.push(...result.slice(0,orderPageSize));hasEarlier.value=result.length>orderPageSize;
  }catch(e){if(ticket===generation)earlierError.value=e instanceof Error?e.message:"未能读取更早成交单";}
  finally{if(ticket===generation)loadingEarlier.value=false;}
}

watch(selectedProjectId,()=>{quoteForm.unitId=undefined;holdForm.unitId=undefined;void loadTradeData();});

// --- 1. 成交单进度动作（状态机驱动，无裸JSON） ---
const mortgageDialogVisible = ref(false);
const activeOrder = ref<ReOrderRow | null>(null);
const mortgageStageValue = ref("BANK_APPROVED");
const swapDialogVisible = ref(false);
const swapTargetUnitId = ref<number | undefined>(undefined);
const swapOptions=ref<any[]>([]);
const swapQuoteId=ref<number>();
const quotesForTarget=computed(()=>swapOptions.value.filter(q=>q.unitId===swapTargetUnitId.value));
watch(swapTargetUnitId,()=>{swapQuoteId.value=undefined;});
const modifyDialogVisible = ref(false);
const modifyForm = reactive({
  paymentMethod: "MORTGAGE",
  downPaymentRatio: 30,
  reason:"", signedAgreement:"", checkedMaterials: [] as string[],
  buyers: [{ name: "", idNo: "", phone: "", sharePct: 100, role: "PRIMARY" }] as BuyerEntry[]
});

async function handleSignOrder(order: ReOrderRow) {
  await ElMessageBox.confirm(`确认成交单 ${order.orderNo} 已正式网签完成？签约后可立即前往财务核销实收或开立办证工单。`, "确认签约",{confirmButtonText:"确认签约",cancelButtonText:"取消"});
  await confirmReSigning(order.id);
  ElMessage.success("成交单已确认正式签约");
  await loadTradeData();
}

async function openSwapModal(order: ReOrderRow) {
  swapOptions.value=await listReQuotes(order.projectId,order.opportunityId,undefined,{subscribable:true});
  swapQuoteId.value=undefined;
  activeOrder.value = order;
  swapTargetUnitId.value = undefined;
  swapDialogVisible.value = true;
}

async function submitSwap() {
  if (!activeOrder.value || !swapTargetUnitId.value) {
    ElMessage.warning("请选择换房目标房源");
    return;
  }
  await initiateReSwap(activeOrder.value.id, swapTargetUnitId.value,swapQuoteId.value);
  ElMessage.success("已发起换房申请，待主管复核");
  swapDialogVisible.value = false;
  await loadTradeData();
}

async function handleDecideSwap(order: ReOrderRow, approved: boolean) {
  const { value: reason } = await ElMessageBox.prompt("请输入换房审核说明：", approved ? "审核通过换房" : "驳回换房申请", {
    confirmButtonText:approved?"确认通过":"确认退回",cancelButtonText:"取消",inputPlaceholder: "实际核对的合同或房号", inputPattern:/\S/, inputErrorMessage:"请填写审核依据"
  });
  await decideReSwap(order.id, approved, reason);
  ElMessage.success(approved ? "换房审批已通过" : "已驳回换房");
  await loadTradeData();
}

function openModifyOrderModal(order: ReOrderRow) {
  activeOrder.value = order;
  modifyForm.paymentMethod = order.paymentMethod || "MORTGAGE";
  modifyForm.downPaymentRatio = 30;modifyForm.reason="";modifyForm.signedAgreement="";modifyForm.checkedMaterials=[];
  modifyForm.buyers = parseBuyerRows(order.buyerInfoJson);
  modifyDialogVisible.value = true;
}

function addModifyBuyerRow() {
  modifyForm.buyers.push({ name: "", idNo: "", phone: "", sharePct: 0, role: "CO_BUYER" });
}

async function submitModifyOrder() {
  if (!activeOrder.value) return;
  const cleanBuyers = modifyForm.buyers.filter((b) => b.name.trim());
  if (!cleanBuyers.length) {
    ElMessage.warning("至少保留一位有效买受人");
    return;
  }
  if (!modifyForm.reason.trim()) {ElMessage.warning("请输入申请原因");return;}
  if (activeOrder.value.orderStatus==="SIGNED" && !modifyForm.signedAgreement.trim()) {ElMessage.warning("请输入签署的补充协议编号");return;}
  const oldBuyers=parseBuyerRows(activeOrder.value.buyerInfoJson);
  const different=JSON.stringify(oldBuyers)!==JSON.stringify(cleanBuyers);
  await modifyReOrder(activeOrder.value.id, {
    reason:modifyForm.reason.trim(),signedAgreement:modifyForm.signedAgreement.trim() || undefined,
    complianceMaterialsJson:different?JSON.stringify({verified:modifyForm.checkedMaterials}):undefined,
    missingMaterials:different?COMPLIANCE_CHECKLIST.filter(m=>!modifyForm.checkedMaterials.includes(m)):undefined,
    paymentMethod: modifyForm.paymentMethod,
    downPaymentRatio: modifyForm.downPaymentRatio/100,
    buyerInfoJson: different?JSON.stringify(cleanBuyers):undefined
  });
  ElMessage.success("已提交变更，经理复核后更新买受人和付款计划");
  modifyDialogVisible.value = false;
  await loadTradeData();
}

const reviewDialog=ref(false);
const reviewOrder=ref<ReOrderRow>();
const reviewRequest=ref<{id:number;reason:string;requestedBy:number;proposalJson:string}>();
const reviewProposal=ref<{buyerInfoJson?:string;paymentMethod?:string;downPaymentRatio?:number;signedAgreement?:string;disposition?:string}>();
const reviewEvidence=ref("");
function money(amount:number|undefined,currency?:string){
  return !currency || currency==="CNY"?formatExactMoney(amount):amount==null?"—":Number(amount).toLocaleString("zh-CN",{maximumFractionDigits:2})+" "+currency;
}
const methodName=(method?:string)=>({ALL_CASH:"一次性全款",FULL:"一次性全款",MORTGAGE:"按揭贷款",INSTALLMENT:"分期付款"}[method || ""] || method || "沿用原方案");
async function showReview(order:ReOrderRow) {
  reviewOrder.value=order;reviewRequest.value=await pendingReAmendment(order.id);
  reviewProposal.value=JSON.parse(reviewRequest.value.proposalJson);reviewEvidence.value="";reviewDialog.value=true;
}
async function decideModification(approved:boolean) {
  if (!reviewOrder.value || !reviewRequest.value || !reviewEvidence.value.trim()) {ElMessage.warning("请填写复核依据");return;}
  await reviewReAmendment(reviewOrder.value.id,reviewRequest.value.id,approved,reviewEvidence.value.trim());
  reviewDialog.value=false;ElMessage.success(approved?"已核准，资料和付款计划已更新":"已退回，原有合同和付款计划继续有效");await loadTradeData();
}

async function handleBreach(order: ReOrderRow, action: string) {
  const { value: reason } = await ElMessageBox.prompt(
    `确认对成交单 ${order.orderNo} 执行「${action === "FORFEIT_DEPOSIT" ? "没收定金退房" : "协议退房解约"}」？请填写原因：`,
    "退房 / 违约处置",{confirmButtonText:"继续申请",cancelButtonText:"取消"}
  );
  if (!reason?.trim()) {ElMessage.warning("请记录定金处置原因");return;}
  let agreement:string|undefined;
  if (order.orderStatus==="SIGNED") agreement=(await ElMessageBox.prompt("填写双方已签的解除协议编号","合同解除依据",{confirmButtonText:"提交申请",cancelButtonText:"取消",inputValidator:v=>Boolean(v?.trim())})).value;
  await handleReOrderBreach(order.id, action, reason,agreement);
  ElMessage.success("已提交处置申请，复核后更新房号和合同");
  await loadTradeData();
}

function openMortgageModal(order: ReOrderRow) {
  activeOrder.value = order;
  mortgageStageValue.value = order.mortgageStage || "BANK_SUBMITTED";
  mortgageDialogVisible.value = true;
}

async function submitMortgageStage() {
  if (!activeOrder.value) return;
  await updateReMortgageStage(activeOrder.value.id, mortgageStageValue.value);
  ElMessage.success("按揭办理节点已推进");
  mortgageDialogVisible.value = false;
  await loadTradeData();
}

// --- 2. 报备与撞单 ---
const filingDialogVisible = ref(false);
const filingForm = reactive({
  opportunityId: undefined as number | undefined,
  projectId: undefined as number | undefined,
  maskedMobile: "", contactMode:"phone" as "phone"|"none",
  expectedVisitAt: ""
});

function openFilingModal() {
  filingForm.opportunityId=opportunityId.value || store.selectedOpportunityId;
  filingForm.projectId=selectedProjectId.value;filingForm.expectedVisitAt="";filingForm.maskedMobile="";filingForm.contactMode="phone";
  filingDialogVisible.value = true;
}

async function submitFiling() {
  if (!filingForm.opportunityId || !filingForm.projectId || !filingForm.expectedVisitAt || (filingForm.contactMode==="phone" && !filingForm.maskedMobile.trim())) {
    ElMessage.warning("请选择客户、项目和预计到场时间，并确认电话情况");
    return;
  }
  await submitReFiling({
    opportunityId: filingForm.opportunityId,
    projectId: filingForm.projectId,
    maskedMobile: filingForm.contactMode==="none"?"无手机号":filingForm.maskedMobile.trim().replace(/^(1\d{2})\d{4}(\d{4})$/, "$1****$2"),
    expectedVisitAt: filingForm.expectedVisitAt
  });
  ElMessage.success("客户报备已提交");
  filingDialogVisible.value = false;
  await loadTradeData();
}

const arrival=ref<{id:number;opportunityId:number}>(),arrivalMode=ref<"code"|"walkin">("code"),arrivalCode=ref("");
const arrivalDialog=ref(false),verifying=ref(false),arrivalEvidence=ref("");
function handleVerifyFiling(row:{id:number;opportunityId:number}){
  arrival.value=row;arrivalMode.value="code";arrivalCode.value="";arrivalEvidence.value="";arrivalDialog.value=true;
}
async function verifyArrival(){
  if(!arrival.value||verifying.value)return;
  if(arrivalMode.value==="code" && !arrivalCode.value.trim()){ElMessage.warning("请填写客户出示的核销码");return;}
  verifying.value=true;
  try{
    await verifyReFiling(arrival.value.id,{verificationCode:arrivalMode.value==="code"?arrivalCode.value.trim():undefined,nonPhoneArrival:arrivalMode.value==="walkin",evidenceRef:arrivalEvidence.value.trim() || undefined});
    arrivalDialog.value=false;ElMessage.success("到场已核销");await loadTradeData();
  }finally{verifying.value=false;}
}

async function handleAdjudicateFiling(filing: any, status: string) {
  const { value: basis } = await ElMessageBox.prompt("请输入判责仲裁依据：", "撞单仲裁裁决", {
    confirmButtonText:"确认裁决",cancelButtonText:"取消",inputPlaceholder:"已核验的报备或到访依据",inputPattern:/\S/,inputErrorMessage:"请填写裁决依据"
  });
  await adjudicateReFiling(filing.id, status, basis || "仲裁裁决");
  ElMessage.success("仲裁结果已保存");
  await loadTradeData();
}

// --- 3. 锁房申请与代理回执 ---
const holdDialogVisible = ref(false);
const holdForm = reactive({ opportunityId: undefined as number | undefined, unitId: undefined as number | undefined });

function openHoldModal() {
  holdForm.opportunityId=opportunityId.value || store.selectedOpportunityId;
  holdForm.unitId=tradeId(route?.query?.unitId);
  holdDialogVisible.value = true;
}

async function submitHold() {
  if (!holdForm.opportunityId || !holdForm.unitId) {
    ElMessage.warning("请选择客户与锁定房号");
    return;
  }
  await requestReUnitHold({ unitId: holdForm.unitId, opportunityId: holdForm.opportunityId });
  ElMessage.success("已提交锁房申请");
  holdDialogVisible.value = false;
  await loadTradeData();
}

async function handleHoldDecision(hold: ReUnitHoldRow, approved: boolean) {
  const { value: evidence } = await ElMessageBox.prompt(
    approved ? "请输入代理侧回执凭证号：" : "请输入驳回原因：",
    approved ? "确认代理锁房回执" : "驳回锁房申请",
    { confirmButtonText:approved?"确认回执":"退回申请",cancelButtonText:"取消",inputPlaceholder: approved?"案场实际回执号":"退回原因",inputPattern:/\S/,inputErrorMessage:"请填写案场依据" }
  );
  await confirmReAgencyHold(hold.id, approved, evidence);
  ElMessage.success(approved ? "锁房回执已确认生效" : "已驳回该锁房申请");
  await loadTradeData();
}

function triggerQuoteFromHold(hold: ReUnitHoldRow) {
  if(handle.value){sourceRoute("contracts/quotes",undefined,hold,"1");return;}
  activeSubTab.value = "quotes";
  quoteForm.opportunityId = hold.opportunityId;
  quoteForm.unitId = hold.unitId;
  quoteDialogVisible.value = true;
}

// --- 4. 报价审批、双报价对比与结构化认购（无裸 JSON） ---
const quoteDialogVisible = ref(false),savingQuote=ref(false);
const quoteSheetVisible = ref(false);
const currentTradeProject = computed(() => store.projects.find((p) => p.id === selectedProjectId.value) || null);
const quoteForm = reactive({
  opportunityId: undefined as number | undefined,
  unitId: undefined as number | undefined,
  discountAmount: 0,
  storeSubsidyCost: 0,
  parkingAllowance: 0,
  costBearer: "DEVELOPER"
});
const selectedQuoteRows = ref<any[]>([]);
const compareResult = ref<any | null>(null);
const subscribeDialogVisible = ref(false);
const activeQuoteForOrder = ref<any | null>(null);
const parkingQuotes=ref<any[]>([]);
const parkingQuoteId=ref<number>();
const bundleKey=ref("");
const subscribing=ref(false);
async function linkedOrders(order:ReOrderRow) {
  const bundle=await getReSaleBundle(order.id);
  await ElMessageBox.alert(bundle ? `组合单 ${bundle.id}，住宅成交单 ${bundle.mainOrderId}，车位成交单 ${bundle.parkingOrderId}。` : "此单独立认购。","认购关系",{confirmButtonText:"关闭"});
}

const subscribeForm = reactive({
  paymentMethod: "MORTGAGE",
  signDeadline: localWorkDate(7),
  buyers: [{ name: "", idNo: "", phone: "", sharePct: 100, role: "PRIMARY" }] as BuyerEntry[],
  collectedMaterials: ["身份证原件核验", "购房资格核验"] as string[]
});

function openQuoteModal() {
  quoteForm.opportunityId=opportunityId.value || store.selectedOpportunityId;
  quoteForm.unitId=tradeId(route?.query?.unitId);
  quoteForm.discountAmount=0;quoteForm.parkingAllowance=0;quoteForm.storeSubsidyCost=0;
  quoteDialogVisible.value = true;
}

async function submitQuote() {
  if (!quoteForm.opportunityId || !quoteForm.unitId) {
    ElMessage.warning("请选择客户与房号");
    return;
  }
  if(savingQuote.value)return;
  savingQuote.value=true;
  try{
    const saved=await createReQuote({
    opportunityId: quoteForm.opportunityId,
    unitId: quoteForm.unitId,
    discountAmount: quoteForm.discountAmount,
    benefitsJson: quoteForm.parkingAllowance > 0 ? JSON.stringify({ publicParkingAllowance: quoteForm.parkingAllowance }) : undefined,
    storeSubsidyCost: quoteForm.storeSubsidyCost,
    costBearer: quoteForm.costBearer
  });
  ElMessage.success("报价单已生成");
  quoteDialogVisible.value = false;
  if(handle.value==="contracts/quotes"){await savedRecord(saved.id,saved.projectId,saved.opportunityId);return;}
  await loadTradeData();
  }finally{savingQuote.value=false;}
}

async function handleApproveQuote(quote: any, approved: boolean) {
  await approveReQuote(quote.id, approved);
  ElMessage.success(approved ? "报价审批已通过，可直接转认购单" : "已驳回报价单");
  await loadTradeData();
}

async function runCompareQuotes() {
  if (selectedQuoteRows.value.length !== 2) {
    ElMessage.warning("请恰好勾选两份报价单进行比价");
    return;
  }
  compareResult.value = await compareReQuotes(selectedQuoteRows.value[0].id, selectedQuoteRows.value[1].id);
}

async function openSubscribeFromQuote(quote: any) {
  parkingQuoteId.value=undefined;parkingQuotes.value=[];bundleKey.value=crypto.randomUUID();
  if(quote.productType==="RESIDENTIAL") {
    const rows=await listReQuotes(quote.projectId,quote.opportunityId,undefined,{subscribable:true});
    parkingQuotes.value=rows.filter(q=>q.productType==="PARKING");
  }
  activeQuoteForOrder.value = quote;
  subscribeForm.paymentMethod = "MORTGAGE";
  subscribeForm.signDeadline = localWorkDate(7);
  subscribeForm.buyers = [
    {
      name: "",
      idNo: "",
      phone: "",
      sharePct: 100,
      role: "PRIMARY"
    }
  ];
  subscribeForm.collectedMaterials = [];
  subscribeDialogVisible.value = true;
}

function addSubscribeBuyerRow() {
  subscribeForm.buyers.push({ name: "", idNo: "", phone: "", sharePct: 0, role: "CO_BUYER" });
}

async function confirmSubscribeOrder() {
  if (!activeQuoteForOrder.value) return;
  const cleanBuyers = subscribeForm.buyers.filter((b) => b.name.trim());
  if (!cleanBuyers.length) {
    ElMessage.warning("请至少填写一位买受人姓名");
    return;
  }
  const missing = COMPLIANCE_CHECKLIST.filter((m) => !subscribeForm.collectedMaterials.includes(m));
  if(subscribing.value) return;
  const main={
    opportunityId: activeQuoteForOrder.value.opportunityId,
    unitId: activeQuoteForOrder.value.unitId,
    quoteId: activeQuoteForOrder.value.id,
    paymentMethod: subscribeForm.paymentMethod,
    buyerInfoJson: JSON.stringify(cleanBuyers),
    complianceMaterialsJson: JSON.stringify(subscribeForm.collectedMaterials),
    missingMaterials: missing,
    signDeadline: subscribeForm.signDeadline
  };
  const space=parkingQuotes.value.find(q=>q.id===parkingQuoteId.value);
  subscribing.value=true;
  let newOrder:number;
  try {
    if(space) {
      const bundle=await subscribeReBundle(bundleKey.value,main,{...main,quoteId:space.id,unitId:space.unitId,paymentMethod:"ALL_CASH"});
      newOrder=bundle.mainOrderId;
      ElMessage.success(`已生成住宅成交单 ${bundle.mainOrderId} 和车位成交单 ${bundle.parkingOrderId}`);
    } else {newOrder=(await subscribeReOrder(main)).id;ElMessage.success("认购单和付款计划已生成");}
  } finally {subscribing.value=false;}
  subscribeDialogVisible.value = false;
  if(handle.value && allowed("contracts/orders")){sourceRoute("contracts/orders",newOrder,{projectId:activeQuoteForOrder.value.projectId,opportunityId:main.opportunityId});return;}
  activeSubTab.value = "orders";
  await loadTradeData();
}

onMounted(initData);
</script>

<template>
  <section class="re-trade-page">
    <div class="re-top-bar">
      <h2>{{pageLabel || "交易进度"}}</h2>
      <div class="re-toolbar">
        <ReTradeSourceSelect kind="project" v-model="selectedProjectId" clearable placeholder="全部在售项目" style="width: 210px"/>
        <el-button v-if="!handle" @click="emit('goOpening')">开盘认筹与无主认领</el-button>
        <el-button @click="loadTradeData">刷新台账</el-button>
      </div>
    </div>

    <div v-if="origin" class="re-toolbar"><el-button link type="primary" @click="back">返回来源台账</el-button></div>
    <el-alert v-if="loadError" type="error" :closable="false"><span role="alert">{{loadError}}</span> <el-button link @click="loadTradeData">重新读取</el-button></el-alert>
    <el-tabs v-else :class="{'re-single-tab':handle}" v-model="activeSubTab" v-loading="loading">
      <!-- Tab 1: 成交单全流程 -->
      <el-tab-pane v-if="showTab('orders')" :label="`成交单进度 (${orders.length})`" name="orders">
        <div class="re-toolbar contract-actions">
          <template v-if="!recordId"><el-input v-model="orderInput" clearable placeholder="按成交单号或开头查询" aria-label="搜索成交单号" style="width:230px" @keyup.enter="applyOrderFilter" @clear="applyOrderFilter"/><el-button @click="applyOrderFilter">查找成交单</el-button></template>
          <el-button v-if="showPage('orders') && canTrade" type="primary" @click="sourcesOpen=true">从报价发起认购</el-button>
        </div>
        <el-table :data="pagedOrders" :default-expand-all="page==='buyers' && !!recordId" size="small" border row-key="id">
          <template #empty><span>{{recordId?'未找到当前可查看的成交单':'当前范围还没有成交单'}}</span>
            <el-button v-if="!showPage('orders') && allowed('contracts/orders')" link type="primary" @click="sourceRoute('contracts/orders')">去认购与签约</el-button>
          </template>
          <el-table-column type="expand">
            <template #default="{ row }">
              <div style="padding: 8px 14px">
                <div style="margin-bottom: 6px">
                  <strong>买受人：</strong>{{ parseBuyersDisplay(row.buyerInfoJson) }}
                  <span v-if="row.signDeadline" style="margin-left: 16px"><strong>最迟签约日：</strong>{{ row.signDeadline }}</span>
                </div>
                <ReBuyerDocuments :order-id="row.id"/><br>
                <strong>分期收款计划：</strong>
                <el-table v-if="row.paymentSchedules?.length" :data="row.paymentSchedules" size="small" border style="margin-top: 6px">
                  <el-table-column prop="phaseNo" label="期次" width="70" />
                  <el-table-column prop="phaseKind" label="款项类别" width="140" />
                  <el-table-column prop="dueDate" label="应付日期" width="120" />
                  <el-table-column label="应付金额" width="140">
                    <template #default="scope">{{ money(scope.row.dueAmount,scope.row.currency || row.currency) }}</template>
                  </el-table-column>
                  <el-table-column label="已实收" width="140">
                    <template #default="scope">{{ money(scope.row.paidAmount,scope.row.currency || row.currency) }}</template>
                  </el-table-column>
                  <el-table-column prop="status" label="状态" width="110" />
                </el-table>
                <span v-else class="re-muted">暂无自动拆分的分期计划</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column prop="orderNo" label="成交单号" min-width="116" show-overflow-tooltip />
          <el-table-column label="客户 / 项目" min-width="160" show-overflow-tooltip>
            <template #default="{ row }">
              <div>{{ oppLabel(row.opportunityId) }}</div>
              <div class="re-muted">{{ projectLabel(row.projectId) }} · {{ row.unitLabel || '房号 #'+row.unitId }}</div>
            </template>
          </el-table-column>
          <el-table-column label="成交总价" width="112">
            <template #default="{ row }">{{ money(row.agreedTotalPrice,row.currency) }}</template>
          </el-table-column>
          <el-table-column label="付款方式" width="88"><template #default="{row}">{{methodName(row.paymentMethod)}}</template></el-table-column>
          <el-table-column label="当前环节" width="112">
            <template #default="{ row }">
              <el-tag size="small" :type="row.orderStatus === 'SIGNED' ? 'success' : row.orderStatus === 'CANCELLED' ? 'danger' : 'warning'">
                {{ orderStatusText(row.orderStatus) }}
              </el-tag>
              <div v-if="row.mortgageStage" class="re-muted" style="font-size: 11px">按揭：{{ row.mortgageStage }}</div>
            </template>
          </el-table-column>
          <el-table-column label="办理" min-width="210">
            <template #default="{ row }">
              <el-button v-if="row.quoteId && allowed('contracts/quotes')" link @click="sourceRoute('contracts/quotes',row.quoteId,row)">来源报价</el-button>
              <el-button v-if="handle && ['buyers','changes'].includes(page) && allowed('contracts/orders')" link @click="sourceRoute('contracts/orders',row.id,row)">来源成交单</el-button>
              <el-button v-if="handle && page==='orders' && allowed('contracts/buyers')" link type="primary" @click="sourceRoute('contracts/buyers',row.id,row)">买受人及付款计划</el-button>
              <el-button v-if="handle && page==='orders' && allowed('contracts/changes')" link @click="sourceRoute('contracts/changes',row.id,row)">办理合同变更</el-button>
              <el-button v-if="handle && page==='buyers' && !recordId" link type="primary" @click="sourceRoute('contracts/buyers',row.id,row)">查看材料和付款计划</el-button>
              <el-button v-if="showPage('orders')" size="small" link @click="linkedOrders(row)">认购关系</el-button>
              <el-button
                v-if="showPage('orders') && canTrade && (row.orderStatus === 'SUBSCRIBED' || row.orderStatus === 'SIGN_PENDING')"
                size="small"
                link
                type="success"
                @click="handleSignOrder(row)"
              >
                确认签约
              </el-button>
              <el-button
                v-if="showPage('orders') && authStore.hasPermission('biz_real_estate:cashier') && row.orderStatus !== 'CANCELLED'"
                size="small"
                link
                type="primary"
                @click="emit('goFinanceReceipt', row.id, row.projectId)"
              >
                去登记实收
              </el-button>
              <el-button
                v-if="showPage('orders') && authStore.hasPermission('biz_real_estate:service') && row.orderStatus === 'SIGNED'"
                size="small"
                link
                type="warning"
                @click="emit('goAfterSales', row.id, row.projectId)"
              >
                开办证工单
              </el-button>
              <el-button
                v-if="showPage('changes') && canTrade && row.orderStatus === 'SUBSCRIBED'"
                size="small"
                link
                type="primary"
                @click="openSwapModal(row)"
              >
                换房
              </el-button>
              <el-button
                v-if="showPage('changes') && canManage && row.orderStatus === 'SWAP_PENDING'"
                size="small"
                link
                type="success"
                @click="handleDecideSwap(row, true)"
              >
                审过换房
              </el-button>
              <el-button
                v-if="showPage('changes') && canManage && row.orderStatus === 'SWAP_PENDING'"
                size="small"
                link
                type="danger"
                @click="handleDecideSwap(row, false)"
              >
                驳回换房
              </el-button>
              <el-button
                v-if="showPage('buyers','changes') && canTrade && !row.pendingAmendmentId && ['SUBSCRIBED','SIGNED'].includes(row.orderStatus)"
                size="small"
                link
                @click="openModifyOrderModal(row)"
              >
                申请更名或改付款
              </el-button>
              <template v-if="showPage('buyers','changes') && row.pendingAmendmentId">
                <el-button v-if="canManage" link type="primary" @click="showReview(row)">复核变更</el-button>
                <el-tag v-else type="warning">变更待复核</el-tag>
              </template>
              <el-button
                v-if="showPage('orders') && canTrade && row.orderStatus === 'SIGNED'"
                size="small"
                link
                @click="openMortgageModal(row)"
              >
                按揭节点
              </el-button>
              <el-button
                v-if="showPage('changes') && canTrade && !row.pendingAmendmentId && ['SUBSCRIBED','SIGNED'].includes(row.orderStatus)"
                size="small"
                link
                type="danger"
                @click="handleBreach(row, 'MUTUAL_CANCEL')"
              >
                申请退房
              </el-button>
              <el-button v-if="showPage('changes') && canTrade && !row.pendingAmendmentId && row.orderStatus==='SUBSCRIBED'" link @click="handleBreach(row,'FORFEIT_DEPOSIT')">违约定金处置</el-button>
            </template>
          </el-table-column>
        </el-table>
        <ReTablePager v-model:page="ordersPage" v-model:size="ordersSize" :total="ordersTotal" />
        <div v-if="hasEarlier" class="re-toolbar" style="margin-top:6px;"><el-button :loading="loadingEarlier" @click="loadEarlierOrders">加载更早成交单</el-button><span v-if="earlierError" role="alert">{{earlierError}}</span></div>
      </el-tab-pane>

      <!-- Tab 2: 报备与防撞单 -->
      <el-tab-pane v-if="showTab('filings')" :label="`报备与撞单 (${filings.length})`" name="filings">
        <div class="re-toolbar" style="margin-bottom: 10px">
          <el-button v-if="showPage('filings') && canTrade" type="primary" @click="openFilingModal">发起报备</el-button>
        </div>
        <el-table :data="filings" size="small" border>
          <template #empty><span>{{page==='reception'?'没有待核销报备':page==='disputes'?'没有待裁决的撞单':'当前范围没有报备'}}</span><el-button v-if="page!=='filings' && allowed('onsite/filings')" link type="primary" @click="sourceRoute('onsite/filings')">查看项目报备</el-button></template>
          <el-table-column prop="id" label="单号" width="75" />
          <el-table-column label="客户机会" min-width="170">
            <template #default="{ row }">{{ oppLabel(row.opportunityId) }}</template>
          </el-table-column>
          <el-table-column prop="maskedMobile" label="脱敏电话" width="120" />
          <el-table-column prop="verificationCode" label="核销码" width="110" />
          <el-table-column label="状态" width="125"><template #default="{row}">{{({PENDING:'待到场',VERIFIED:'已核销',ARRIVED:'已到场',COLLISION_PENDING:'待裁决',PROTECTED:'保护中',REJECTED:'已退回'} as Record<string,string>)[row.filingStatus] || row.filingStatus}}</template></el-table-column>
          <el-table-column label="保护规则" min-width="145"><template #default="{row}">{{ row.protectionDays ? row.protectionDays+' 天' : '沿用原报备' }}<span v-if="row.appliedPolicyId"> · 政策 #{{ row.appliedPolicyId }}</span></template></el-table-column>
          <el-table-column prop="protectUntil" label="保护截止" min-width="150" />
          <el-table-column prop="adjudicationBasis" label="裁决说明" min-width="180" />
          <el-table-column label="操作" width="230" fixed="right">
            <template #default="{ row }">
              <el-button v-if="page==='filings' && row.filingStatus==='PENDING' && allowed('onsite/reception')" size="small" link @click="sourceRoute('onsite/reception',row.id,row)">查看待核销报备</el-button>
              <el-button v-if="page==='filings' && row.filingStatus==='COLLISION_PENDING' && allowed('onsite/disputes')" size="small" link @click="sourceRoute('onsite/disputes',row.id,row)">进入撞单裁决</el-button>
              <el-button v-if="['reception','disputes'].includes(page) && allowed('onsite/filings')" size="small" link @click="sourceRoute('onsite/filings',row.id,row)">来源报备</el-button>
              <el-button v-if="authStore.hasPermission('biz_real_estate:visit') && row.filingStatus==='PENDING'" size="small" link type="primary" @click="handleVerifyFiling(row)">到场核销</el-button>
              <el-button v-if="authStore.hasPermission('biz_real_estate:team') && row.filingStatus==='COLLISION_PENDING'" size="small" link type="success" @click="handleAdjudicateFiling(row, 'PROTECTED')">判归保护</el-button>
              <el-button v-if="authStore.hasPermission('biz_real_estate:team') && row.filingStatus==='COLLISION_PENDING'" size="small" link type="danger" @click="handleAdjudicateFiling(row, 'REJECTED')">判无效</el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <!-- Tab 3: 锁房与代理回执 -->
      <el-tab-pane v-if="showTab('holds')" :label="`锁房与代理回执 (${holds.length})`" name="holds">
        <div class="re-toolbar" style="margin-bottom: 10px">
          <el-button v-if="canTrade" type="primary" @click="openHoldModal">发起锁房申请</el-button>
        </div>
        <el-table :data="pagedHolds" size="small" border>
          <el-table-column prop="id" label="锁房单" width="80" />
          <el-table-column prop="unitId" label="房源 ID" width="90" />
          <el-table-column label="客户机会" min-width="180">
            <template #default="{ row }">{{ oppLabel(row.opportunityId) }}</template>
          </el-table-column>
          <el-table-column label="模式" width="120"><template #default="{row}">{{row.requestMode==='AGENCY_APPLY'?'代理回执':'自营锁房'}}</template></el-table-column>
          <el-table-column label="回执状态" width="140"><template #default="{row}">{{({PENDING_CONFIRMATION:'待案场确认',CONFIRMED:'已确认',REJECTED:'已驳回',EXPIRED:'已到期',RELEASED:'已释放'} as Record<string,string>)[row.requestStatus] || row.requestStatus}}</template></el-table-column>
          <el-table-column label="操作" width="220" fixed="right">
            <template #default="{ row }">
              <template v-if="canSite && row.requestStatus === 'PENDING_CONFIRMATION'">
                <el-button size="small" link type="success" @click="handleHoldDecision(row, true)">确认回执</el-button>
                <el-button size="small" link type="danger" @click="handleHoldDecision(row, false)">驳回</el-button>
              </template>
              <el-button
                v-if="canTrade && row.requestStatus === 'CONFIRMED'"
                size="small"
                link
                type="primary"
                @click="triggerQuoteFromHold(row)"
              >
                据此房发起报价
              </el-button>
            </template>
          </el-table-column>
        </el-table>
        <ReTablePager v-model:page="holdsPage" v-model:size="holdsSize" :total="holdsTotal" />
      </el-tab-pane>

      <!-- Tab 4: 报价审批、双报价对比与转认购 -->
      <el-tab-pane v-if="showTab('quotes')" :label="`报价与双方案比价 (${quotes.length})`" name="quotes">
        <div class="re-toolbar" style="margin-bottom: 10px">
          <el-button v-if="canTrade" type="primary" @click="openQuoteModal">生成报价单</el-button>
          <el-button type="success" plain @click="quoteSheetVisible = true">置业计划书</el-button>
          <el-button :disabled="selectedQuoteRows.length !== 2" @click="runCompareQuotes">
            对比所选报价（{{ selectedQuoteRows.length }}/2）
          </el-button>
        </div>
        <el-alert v-if="compareResult" type="info" :closable="true" style="margin-bottom: 10px" @close="compareResult = null">
          对比结论（#{{ compareResult.quoteIdA }} vs #{{ compareResult.quoteIdB }}）：
          实付差额 {{ formatExactMoney(compareResult.payableDiff) }} · 名义优惠 {{ formatExactMoney(compareResult.benefitValueA) }} / {{ formatExactMoney(compareResult.benefitValueB) }}，相差 {{ formatExactMoney(compareResult.benefitDifference) }} · {{ compareResult.recommendation }}
        </el-alert>
        <el-table :data="pagedQuotes" size="small" border @selection-change="(rows: any[]) => (selectedQuoteRows = rows)">
          <el-table-column type="selection" width="42" />
          <el-table-column prop="id" label="单号" width="66" align="center" />
          <el-table-column label="客户" min-width="140" show-overflow-tooltip>
            <template #default="{ row }">{{ oppLabel(row.opportunityId) }}</template>
          </el-table-column>
          <el-table-column label="表价" width="110">
            <template #default="{ row }">{{ money(row.listTotalPrice,row.currency) }}</template>
          </el-table-column>
          <el-table-column label="优惠减免" width="102">
            <template #default="{ row }">{{ money(row.discountAmount,row.currency) }}</template>
          </el-table-column>
          <el-table-column label="实付总价" width="114">
            <template #default="{ row }">{{ money(row.payableTotalPrice,row.currency) }}</template>
          </el-table-column>
          <el-table-column label="审批状态" width="94" align="center"><template #default="{row}">{{({APPROVED:"已批准",REJECTED:"已退回",PENDING_APPROVAL:"待审批"} as Record<string,string>)[row.approvalStatus] || row.approvalStatus}}</template></el-table-column>
          <el-table-column label="操作" width="166" align="center">
            <template #default="{ row }">
              <template v-if="canManage && row.approvalStatus === 'PENDING_APPROVAL'">
                <el-button size="small" link type="success" @click="handleApproveQuote(row, true)">通过</el-button>
                <el-button size="small" link type="danger" @click="handleApproveQuote(row, false)">驳回</el-button>
              </template>
              <el-button
                v-if="canTrade && row.subscribable"
                size="small"
                link
                type="primary"
                @click="openSubscribeFromQuote(row)"
              >
                转认购
              </el-button>
            </template>
          </el-table-column>
        </el-table>
        <ReTablePager v-model:page="quotesPage" v-model:size="quotesSize" :total="quotesTotal" />
      </el-tab-pane>
    </el-tabs>

    <ReTradeQuotePicker v-model="sourcesOpen" :project-id="selectedProjectId" :opportunity-id="opportunityId" :project-name="projectLabel" :opportunity-name="oppLabel" :can-quote="allowed('contracts/quotes')" @select="openSubscribeFromQuote" @create="startQuote" />
    <!-- 换房 / 按揭 / 报备 / 锁房 / 报价弹窗 -->
    <el-dialog v-model="swapDialogVisible" title="发起换房申请" width="460px" align-center>
      <el-form label-width="100px">
        <el-form-item label="目标可售房">
          <ReTradeRoomSelect v-model="swapTargetUnitId" :project-id="activeOrder?.projectId"/>
        </el-form-item>
        <el-form-item label="目标报价"><el-select v-model="swapQuoteId" clearable placeholder="按现行房价换入" style="width:100%"><el-option v-for="q in quotesForTarget" :key="q.id" :value="q.id" :label="`报价 ${q.id} · ${formatExactMoney(q.payableTotalPrice)}`"/></el-select></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="swapDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="submitSwap">确认提交换房</el-button>
      </template>
    </el-dialog>

    <!-- 结构化更名/改付款弹窗（无裸JSON） -->
    <el-dialog v-model="reviewDialog" title="复核合同变更" width="580px" align-center>
      <el-descriptions :column="1" v-if="reviewOrder && reviewProposal">
        <el-descriptions-item label="客户原署名">{{parseBuyersDisplay(reviewOrder.buyerInfoJson)}}</el-descriptions-item>
        <el-descriptions-item label="申请署名">{{reviewProposal.buyerInfoJson?parseBuyersDisplay(reviewProposal.buyerInfoJson):"沿用原署名"}}</el-descriptions-item>
        <el-descriptions-item label="付款方式">{{methodName(reviewOrder.paymentMethod)}} 改为 {{methodName(reviewProposal.paymentMethod)}}</el-descriptions-item>
        <el-descriptions-item v-if="reviewProposal.downPaymentRatio" label="申请首付比例">{{reviewProposal.downPaymentRatio*100}}%</el-descriptions-item>
        <el-descriptions-item v-if="reviewProposal.disposition" label="处置申请">{{reviewProposal.disposition==='FORFEIT_DEPOSIT'?'没收定金并退订':reviewProposal.disposition==='EXTEND'?'延长签约期限':'解除认购或合同'}}</el-descriptions-item>
        <el-descriptions-item label="申请原因">{{reviewRequest?.reason}}</el-descriptions-item>
        <el-descriptions-item v-if="reviewProposal.signedAgreement" label="补充协议">{{reviewProposal.signedAgreement}}</el-descriptions-item>
      </el-descriptions>
      <el-input v-model="reviewEvidence" type="textarea" maxlength="300" placeholder="填写核验依据或退回原因"/>
      <template #footer><el-button @click="decideModification(false)">退回申请</el-button><el-button type="primary" @click="decideModification(true)">核准变更</el-button></template>
    </el-dialog>
    <el-dialog v-model="modifyDialogVisible" title="变更付款方式与共同买受人" width="740px" align-center>
      <el-form label-width="100px" size="small">
        <el-row :gutter="12">
          <el-col :span="12">
            <el-form-item label="付款方式">
              <el-select v-model="modifyForm.paymentMethod" style="width: 100%">
                <el-option label="按揭贷款" value="MORTGAGE" />
                <el-option label="一次性全款" value="ALL_CASH" />
                <el-option label="分期付款" value="INSTALLMENT" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="首付比例(%)">
              <el-input-number v-model="modifyForm.downPaymentRatio" :min="15" :max="100" />
            </el-form-item>
          </el-col>
        </el-row>
        <el-form-item label="申请原因"><el-input v-model="modifyForm.reason" maxlength="300" /></el-form-item>
        <el-form-item v-if="activeOrder?.orderStatus==='SIGNED'" label="补充协议"><el-input v-model="modifyForm.signedAgreement" placeholder="双方签署的补充协议编号" maxlength="200" /></el-form-item>
        <el-form-item label="新买方已核验"><el-checkbox-group v-model="modifyForm.checkedMaterials"><el-checkbox v-for="m in COMPLIANCE_CHECKLIST" :key="m" :value="m">{{ m }}</el-checkbox></el-checkbox-group></el-form-item>
        <div class="re-toolbar" style="justify-content: space-between; margin: 8px 0">
          <strong>签约买受人清单</strong>
          <el-button size="small" @click="addModifyBuyerRow">+ 添加共同买受人</el-button>
        </div>
        <el-table :data="modifyForm.buyers" size="small" border>
          <el-table-column label="姓名" width="120">
            <template #default="{ row }"><el-input v-model="row.name" size="small" /></template>
          </el-table-column>
          <el-table-column label="主体身份" width="130"><template #default="{row}"><el-select v-model="row.role"><el-option label="主买受人" value="PRIMARY"/><el-option label="共有人" value="CO_BUYER"/><el-option label="委托代理人" value="AGENT"/></el-select></template></el-table-column>
          <el-table-column label="证件号" min-width="160">
            <template #default="{ row }"><el-input v-model="row.idNo" size="small" /></template>
          </el-table-column>
          <el-table-column label="联系电话" width="130">
            <template #default="{ row }"><el-input v-model="row.phone" size="small" /></template>
          </el-table-column>
          <el-table-column label="份额(%)" width="100">
            <template #default="{ row }"><el-input-number v-model="row.sharePct" size="small" :min="0" :max="100" style="width: 82px" /></template>
          </el-table-column>
          <el-table-column label="删" width="55">
            <template #default="{ $index }">
              <el-button v-if="modifyForm.buyers.length > 1" size="small" link type="danger" @click="modifyForm.buyers.splice($index, 1)">删</el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-form>
      <template #footer>
        <el-button @click="modifyDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="submitModifyOrder">提交变更申请</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="mortgageDialogVisible" title="推进按揭节点" width="420px" align-center>
      <el-select v-model="mortgageStageValue" style="width: 100%">
        <el-option label="资料已送银行" value="SUBMITTED" />
        <el-option label="银行已批贷" value="BANK_APPROVED" />
        <el-option label="已完成抵押登记" value="MORTGAGE_REGISTERED" />
        <el-option label="银行已放款" value="BANK_DISBURSED" /><el-option label="银行拒贷" value="REJECTED" />
      </el-select>
      <template #footer>
        <el-button @click="mortgageDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="submitMortgageStage">保存按揭状态</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="filingDialogVisible" title="发起新客户报备" width="480px" align-center>
      <el-form label-width="95px">
        <el-form-item label="客户家庭">
          <ReTradeSourceSelect kind="opportunity" v-model="filingForm.opportunityId" style="width: 100%"/>
        </el-form-item>
        <el-form-item label="报备项目">
          <ReTradeSourceSelect kind="project" v-model="filingForm.projectId" style="width: 100%"/>
        </el-form-item>
        <el-form-item label="电话情况"><el-radio-group v-model="filingForm.contactMode"><el-radio value="phone">有联系电话</el-radio><el-radio value="none">无手机号</el-radio></el-radio-group></el-form-item>
        <el-form-item v-if="filingForm.contactMode==='phone'" label="脱敏电话" required><el-input v-model="filingForm.maskedMobile" placeholder="如 138****1234" maxlength="32"/></el-form-item>
        <el-form-item label="预计到场" required>
          <el-date-picker v-model="filingForm.expectedVisitAt" type="datetime" format="YYYY-MM-DD HH:mm" value-format="YYYY-MM-DDTHH:mm:ss" style="width: 100%" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="filingDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="submitFiling">确认报备</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="arrivalDialog" title="办理到场核销" width="420px" align-center>
      <el-form label-position="top" @submit.prevent="verifyArrival">
        <p>{{oppLabel(arrival?.opportunityId)}} · 报备 #{{arrival?.id}}</p>
        <el-form-item label="核销方式"><el-radio-group v-model="arrivalMode"><el-radio value="code">客户出示核销码</el-radio><el-radio value="walkin">无手机号，现场核对</el-radio></el-radio-group></el-form-item>
        <el-form-item v-if="arrivalMode==='code'" label="到场核销码"><el-input v-model="arrivalCode" placeholder="输入客户出示的核销码"/></el-form-item>
        <p v-else>请与现场来访人核对称谓和报备信息后确认到场。</p>
        <el-form-item label="现场登记编号（选填）"><el-input v-model="arrivalEvidence" maxlength="256"/></el-form-item>
      </el-form>
      <template #footer><el-button @click="arrivalDialog=false">取消</el-button><el-button type="primary" :loading="verifying" @click="verifyArrival">确认到场</el-button></template>
    </el-dialog>
    <el-dialog v-model="holdDialogVisible" title="申请锁定可售房源" width="460px" align-center>
      <el-form label-width="95px">
        <el-form-item label="楼盘"><ReTradeSourceSelect kind="project" v-model="selectedProjectId" placeholder="选择房号所在项目"/></el-form-item>
        <el-form-item label="客户">
          <ReTradeSourceSelect kind="opportunity" v-model="holdForm.opportunityId" style="width: 100%"/>
        </el-form-item>
        <el-form-item label="房源">
          <ReTradeRoomSelect v-model="holdForm.unitId" :project-id="selectedProjectId"/>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="holdDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="submitHold">提交锁房</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="quoteDialogVisible" title="创建成交报价单" width="480px" align-center>
      <el-form label-width="100px">
        <el-form-item label="楼盘"><ReTradeSourceSelect kind="project" v-model="selectedProjectId" placeholder="选择房号所在项目" style="width:100%"/></el-form-item>
        <el-form-item label="客户">
          <ReTradeSourceSelect kind="opportunity" v-model="quoteForm.opportunityId" style="width: 100%"/>
        </el-form-item>
        <el-form-item label="房源">
          <ReTradeRoomSelect v-model="quoteForm.unitId" :project-id="selectedProjectId" linked-hold/>
        </el-form-item>
        <el-form-item label="优惠减免(元)"><ReMoneyInput v-model="quoteForm.discountAmount" /></el-form-item>
        <el-form-item label="给客户的车位补贴（元）"><ReMoneyInput v-model="quoteForm.parkingAllowance" /></el-form-item>
        <el-form-item label="内部成本承担方"><el-radio-group v-model="quoteForm.costBearer"><el-radio value="STORE">门店</el-radio><el-radio value="DEVELOPER">开发商</el-radio></el-radio-group></el-form-item>
        <el-form-item label="门店承担成本（元）"><ReMoneyInput v-model="quoteForm.storeSubsidyCost" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="quoteDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="savingQuote" @click="submitQuote">提交报价单</el-button>
      </template>
    </el-dialog>

    <!-- 结构化认购签约弹窗（买受人表格 + 合规材料勾选，无裸JSON） -->
    <el-dialog v-model="subscribeDialogVisible" title="报价单转正式认购签约" width="760px" align-center>
      <el-form label-width="105px" size="small">
        <el-form-item v-if="activeQuoteForOrder?.productType==='RESIDENTIAL'" label="同时认购车位">
          <el-select v-model="parkingQuoteId" clearable placeholder="仅认购住宅" style="width:100%" no-data-text="该家庭暂无有效车位报价">
            <el-option v-for="q in parkingQuotes" :key="q.id" :value="q.id" :label="`${q.unitLabel} · ${formatExactMoney(q.payableTotalPrice)}`"/>
          </el-select>
        </el-form-item>
        <p v-if="parkingQuoteId">车位使用所选报价全款认购，单独生成合同、收款计划和佣金。</p>
        <el-row :gutter="12">
          <el-col :span="12">
            <el-form-item label="付款方式">
              <el-select v-model="subscribeForm.paymentMethod" style="width: 100%">
                <el-option label="按揭贷款" value="MORTGAGE" />
                <el-option label="一次性全款" value="ALL_CASH" />
                <el-option label="分期付款" value="INSTALLMENT" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="最迟网签日">
              <el-date-picker v-model="subscribeForm.signDeadline" type="date" value-format="YYYY-MM-DD" style="width: 100%" />
            </el-form-item>
          </el-col>
        </el-row>

        <div class="re-toolbar" style="justify-content: space-between; margin: 8px 0">
          <strong>签约买受人明细</strong>
          <el-button size="small" @click="addSubscribeBuyerRow">+ 添加共同买受人</el-button>
        </div>
        <el-table :data="subscribeForm.buyers" size="small" border style="margin-bottom: 12px">
          <el-table-column label="买受人姓名" width="120">
            <template #default="{ row }"><el-input v-model="row.name" size="small" placeholder="姓名" /></template>
          </el-table-column>
          <el-table-column label="主体身份" width="130"><template #default="{row}"><el-select v-model="row.role"><el-option label="主买受人" value="PRIMARY"/><el-option label="共有人" value="CO_BUYER"/><el-option label="委托代理人" value="AGENT"/></el-select></template></el-table-column>
          <el-table-column label="身份证/证件号" min-width="160">
            <template #default="{ row }"><el-input v-model="row.idNo" size="small" placeholder="证件号" /></template>
          </el-table-column>
          <el-table-column label="联系电话" width="130">
            <template #default="{ row }"><el-input v-model="row.phone" size="small" placeholder="手机号" /></template>
          </el-table-column>
          <el-table-column label="份额(%)" width="95">
            <template #default="{ row }"><el-input-number v-model="row.sharePct" size="small" :min="0" :max="100" style="width: 78px" /></template>
          </el-table-column>
          <el-table-column label="删" width="55">
            <template #default="{ $index }">
              <el-button v-if="subscribeForm.buyers.length > 1" size="small" link type="danger" @click="subscribeForm.buyers.splice($index, 1)">删</el-button>
            </template>
          </el-table-column>
        </el-table>

        <el-form-item label="已收签约材料">
          <el-checkbox-group v-model="subscribeForm.collectedMaterials">
            <el-checkbox v-for="doc in COMPLIANCE_CHECKLIST" :key="doc" :value="doc">{{ doc }}</el-checkbox>
          </el-checkbox-group>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="subscribeDialogVisible = false">取消</el-button>
        <el-button type="primary"  :loading="subscribing" @click="confirmSubscribeOrder">生成认购单与分期计划</el-button>
      </template>
    </el-dialog>
    <ReQuoteSheetDialog v-model="quoteSheetVisible" :project="currentTradeProject" />
  </section>
</template>

<style scoped>
.contract-actions { margin-bottom:12px; }

.re-top-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 14px;
}

.re-top-bar h2 {
  margin: 0;
}

.re-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.re-muted {
  color: #64748b;
  font-size: 13px;
}
</style>
