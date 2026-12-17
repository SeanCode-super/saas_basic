<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { ElMessage, ElMessageBox } from "element-plus";
import { useAuthStore } from "@/stores/modules/auth";
import { useRealEstateStore } from "@/stores/modules/real-estate";
import { getEstatePage } from "@/config/real-estate-navigation";
import { estateTeamMembers, workPageRows, replacementHolds, recordOperation, updateOperation, type TeamMember, type WorkplaceRow } from "@/api/modules/real-estate-operations";
import { updateReMortgageStage, listReOrders, respondReVisitInvitation, acceptReAssignment, rejectReAssignment, type ReOrderRow } from "@/api/modules/real-estate";
import { useRePageAccess, useReWorkPage } from "./useReWorkPage";
import ReGovernanceSettings from "./ReGovernanceSettings.vue";
import ReMoneyInput from "./ReMoneyInput.vue";
import ReFinanceOrderPicker from "./ReFinanceOrderPicker.vue";
import ReTablePager from "./components/ReTablePager.vue";
import { formatDateTime, formatEnumLabel, formatUserDisplay } from "@/utils/display-format";

const props = defineProps<{source?: string; embedded?: boolean; projectId?:number; heading?:string}>();
const {handle, recordId, route} = useReWorkPage();
const key = computed(() => props.source ?? handle.value);
const title = computed(() => {
  const [domain,page] = key.value.split("/");
  return props.heading || getEstatePage(domain,page)?.label || (page === "ownership" ? "待核实的成交门店" : "");
});
const auth = useAuthStore();
const store = useRealEstateStore();
const router = useRouter();
const canVisit = useRePageAccess();
const permitted = (p: string) => auth.hasPermission("biz_real_estate:" + p);
const rows = ref<WorkplaceRow[]>([]);
const staff = ref<TeamMember[]>([]);
const orders = ref<ReOrderRow[]>([]);
const more = ref(false);
const pageNo = ref(1);
const pageSize = ref(20);
const totalCount = ref(0);
const error = ref("");
const loading = ref(false);
const saving = ref(false);
const openInvitation = ref<WorkplaceRow | null>(null);
const invitationReply = reactive({ status: "ACCEPTED", reason: "", next: "" });
function recordReply(row: WorkplaceRow) {
  openInvitation.value = row;
  Object.assign(invitationReply, { status: "ACCEPTED", reason: "", next: "" });
}
async function saveInvitationReply() {
  const row = openInvitation.value;
  if (!row || saving.value) return;
  const declined = invitationReply.status === "DECLINED";
  if (declined && !invitationReply.reason.trim()) {
    ElMessage.warning("请记录客户婉拒的原因，原因未知可写“未说明”");
    return;
  }
  saving.value = true;
  try {
    await respondReVisitInvitation(row.id, { status: invitationReply.status, decisionReason: invitationReply.reason.trim(),
      nextContactAt: declined && invitationReply.next ? invitationReply.next : undefined }, "invite-" + row.id + "-" + invitationReply.status);
    openInvitation.value = null;
    ElMessage.success(declined ? "已记录婉拒" : "已加入带看日程");
    await load();
  } catch (e: any) { ElMessage.error(e?.response?.data?.message || e.message || "客户回复未保存"); }
  finally { saving.value = false; }
}
let revision = 0;
const colLabels: Record<string,string> = {productType:"适用业态",fundsDate:"旧房款预计到账",deadline:"锁房到期",gapDays:"到账晚于到期（天）",
  paymentVoucher:"实际收付款凭证",refunded:"已退金额",netReceived:"净实收",netContribution:"扣除实退、费用及佣金后贡献",budget:"预算金额",spent:"已核准费用",remaining:"可用预算",rate:"总佣率（%）",developerPct:"拓客（%）",visitPct:"带看（%）",closerPct:"成交（%）",organization:"组织",policyKey:"政策",policyValue:"生效内容",commission:"佣金汇总",employee:"员工",department:"门店",opportunities:"在手机会",tomorrowVisits:"明日接待",opportunity:"购房机会",stage:"阶段",due:"日期／到期时间",
  blocker:"当前卡点",updated:"更新时间",previousOwner:"转出人",nextOwner:"接收人",kind:"类型",created:"登记时间",arrived:"到场时间",people:"实到人数",
  orderNo:"成交单",project:"项目",amount:"金额",received:"已收",developerReceived:"开发商已收",currency:"币种",legalEntity:"收款法人",
  refundRoute:"退款方式",authorization:"授权凭据",payer:"实际付款人",paidAmount:"实际发放",
  voucher:"凭证号",channel:"结算方式",receivedAt:"入账时间",counterparty:"往来单位",evidence:"依据",role:"角色",period:"期间",
  paidAt:"发放时间",total:"总数",available:"可售",signed:"已签约",saleableValue:"可售货值",absorption:"去化率（%）",invited:"发出邀约",
  accepted:"接受邀约",attended:"到访",targetUnits:"目标套数",targetAmount:"目标金额",actualAmount:"实际签约金额",saleMode:"销售模式",signedAmount:"签约额",
  housingCash:"自销实收",agencyFee:"代理费已收",target:"业务对象",targetId:"对象编号",retries:"重试次数",completed:"成功数",reason:"原因",
  clientVersion:"草稿版本",serverVersion:"当前版本",permission:"所需岗位权限",signedAt:"签约时间",recipients:"应签人数",acknowledged:"已签收",
  body:"正文",status:"状态",title:"事项",result:"办理结果",nextContact:"下次联系",ledgerType:"佣金来源",
  splitPct:"贡献占比（%）",baseAmount:"计提基数",sourceReceiptId:"原收款凭证编号",sourceLedgerId:"原佣金明细号",payableAmount:"扣除冲回后金额",phaseNo:"付款期次",refundable:"可退余额"
};
const statusLabels: Record<string,string> = {DECLINED:"已婉拒",ONSITE:"到售楼处",ONLINE_TOUR:"线上带看",ANY:"全部业态",RESIDENTIAL:"住宅",PARKING:"车位",SHOP:"商铺",OFFICE:"办公",TIER_BONUS:"阶梯奖金",TIER_REVERSAL:"阶梯冲回",WITHDRAWN:"已撤回",PENDING_ACCEPT:"待签收",KEPT_SERVER:"已保留服务器版本",SETTLED:"已结算",ACTIVE:"生效",INACTIVE:"已停用",PENDING_PUSH:"待对接",ENABLED:"在职",DISABLED:"停用",TODO:"待办",OPEN:"进行中",CONFIRMED:"已确认",PENDING:"待处理",
  REJECTED:"已驳回",ACKNOWLEDGED:"已签收",UNREAD:"待签收",PUBLISHED:"已发布",ACCRUED:"已计提",PAID:"已发放",ADJUSTED:"已调整",
  SIGNED:"已签约",ACCEPTED:"已接受",COMPLETED:"已完成",WAITLIST:"候补",REPLACEMENT:"置换",REFUND:"退款",INVOICE:"发票",
  PARTNER_PAYABLE:"合作方应付",AGENCY_RECEIVABLE:"代理费应收",OFFSET:"非现金抵扣",HOUSING_CASH:"自销房款",AGENCY_SERVICE_FEE:"代理服务费",
  ORIGINAL:"原路退回",ORIGINAL_VOUCHER:"按原回单退回",AUTHORIZED:"按书面授权退回",
  DEVELOPER_ESCROW:"开发商收款备案",BANK_TRANSFER:"银行转账",CASH:"现金",BARTER:"非现金置换",ACCRUAL:"实收计提",ADJUSTMENT:"跨期调账",CLAWBACK:"退款冲回",
  DEVELOPER:"拓客",VISIT_HOST:"带看",CLOSER:"成交",DEPOSIT:"定金",DOWN_PAYMENT:"首付",BALANCE:"尾款",SUPERSEDED:"已被新计划替代"};
const pageColumns:Record<string,string[]> = {
  "team/roster":["employee","department","opportunities","tomorrowVisits","status"],
  "team/pipeline":["opportunity","employee","stage","blocker","due"],
  "team/coaching":["title","employee","due","status","result"],
  "team/transfers":["opportunity","previousOwner","nextOwner","kind","status","created"],
  "customers/assignments":["opportunity","previousOwner","nextOwner","kind","status","created"],
  "visits/invitations":["opportunity","kind","due","status","reason","nextContact"],
  "visits/records":["opportunity","project","due","arrived","people","status"],
  "matching/waitlist":["opportunity","kind","title","due","fundsDate","deadline","gapDays","evidence","status"],
  "funds/accounts":["orderNo","project","kind","due","amount","received","developerReceived","currency","status"],
  "funds/receipts":["orderNo","kind","legalEntity","voucher","amount","channel","receivedAt","status"],
  "funds/invoices":["voucher","orderNo","kind","refundRoute","counterparty","authorization","amount","currency","due","status","paymentVoucher","paidAt"],
  "funds/partners":["voucher","orderNo","kind","counterparty","amount","currency","due","status","paymentVoucher","paidAt"],
  "funds/expenses":["project","period","legalEntity","budget","spent","remaining","currency"],
  "funds/reconciliation":["legalEntity","period","voucher","received","commission","status"],
  "commissions/schemes":["title","project","productType","rate","developerPct","visitPct","closerPct","status"],
  "commissions/contributions":["opportunity","employee","role","kind","created","evidence"],
  "commissions/payments":["employee","orderNo","role","period","amount","currency","status","paidAt","voucher"],
  "aftersales/mortgages":["orderNo","project","kind","stage","amount","signedAt"],
  "analytics/ownership":["orderNo","legalEntity","amount","currency","signedAt"],
  "analytics/inventory":["project","total","available","signed","saleableValue","absorption"],
  "analytics/conversion":["employee","opportunities","invited","accepted","attended","signed"],
  "analytics/targets":["employee","period","targetUnits","targetAmount","actualAmount"],
  "analytics/revenue":["project","saleMode","signedAmount","housingCash","agencyFee","refunded","netReceived","spent","commission","netContribution"],
  "oa/notices":["title","body","due","recipients","acknowledged","status"],
  "oa/training":["title","body","due","recipients","acknowledged","status"],
  "settings/privacy":["employee","kind","target","targetId","created"],
  "settings/integrations":["legalEntity","voucher","period","status","retries","updated"],
  "settings/imports":["kind","total","completed","reason","status","created"],
  "settings/offline":["kind","targetId","clientVersion","serverVersion","reason","status","created"],
  "settings/access":["role","title","permission","status"],"settings/policies":["kind","organization","policyKey","policyValue","updated"]
};
const columns = computed(() => pageColumns[key.value] || []);
const emptyReasons: Record<string,string> = {
  "funds/accounts": "成交单登记付款计划后，每一期应收都会列在这里。",
  "funds/receipts": "还没有收款记录。出纳可凭实际到款回单登记收款。",
  "funds/invoices": "还没有发票或退款申请。申请退款时需要选择原收款凭证。",
  "funds/partners": "还没有合作结算单。登记应收、应付或非现金抵扣后，可在这里跟进复核和收付款。",
  "funds/expenses": "尚未设置项目预算。设置预算后可跟踪已批准费用和剩余额度。",
  "commissions/schemes": "尚未配置佣金方案。按项目和业态保存方案后在这里查看。",
  "commissions/contributions": "客户归属、带看、成交等业务产生贡献后，会在这里记录经办人和依据。",
  "commissions/payments": "实收按生效的佣金方案计提后，财务可以逐笔登记发放。"
};
const emptyText = computed(() => !props.embedded && recordId.value
  ? "当前范围内查不到这条记录。" : emptyReasons[key.value] || "当前范围内没有记录");
const sourceRow = ref<WorkplaceRow>();
const sourceFields = ["orderNo","opportunity","project","phaseNo","ledgerType","kind","employee","role","period","voucher","sourceReceiptId","sourceLedgerId","baseAmount","splitPct","amount","payableAmount","refundable","currency","channel","payer","created","evidence"];
const financeTitles: Record<string,string> = {INVOICE:"登记发票",REFUND:"申请退款",PARTNER_PAYABLE:"登记合作应付",AGENCY_RECEIVABLE:"登记代理应收",OFFSET:"登记非现金抵扣"};
function canCollect(row: WorkplaceRow) {
  const collected = row.saleMode === "AGENCY" ? row.developerReceived : row.received;
  return !["SUPERSEDED","PAID"].includes(String(row.status)) && Number(row.amount) > Number(collected ?? 0);
}
function canRefund(row: WorkplaceRow) {
  return row.status === "CONFIRMED" && row.kind !== "DEVELOPER_ESCROW"
    && !["OFFSET","BARTER"].includes(String(row.channel)) && Number(row.refundable) > 0;
}
function display(value: unknown) {
  if (value == null || value === "") return "待补充";
  const raw = String(value).trim();
  if (statusLabels[raw]) return statusLabels[raw];
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(raw)) return formatDateTime(raw);
  if (/^[A-Z][A-Z0-9_]{1,}$/.test(raw)) return formatEnumLabel(raw);
  return raw;
}
function cellValue(row:WorkplaceRow,column:string) {
  if(key.value==="funds/accounts" && column==="status") {
    if(row.status==="PAID")return "已收齐";
    if(row.status==="PENDING")return Number(row.received)>0 || Number(row.developerReceived)>0 ? "部分已收":"待收款";
  }
  if(key.value.startsWith("funds/") && !row[column] && ["paidAt","paymentVoucher","refundRoute","authorization"].includes(column)) return "—";
  if(column==="employee") return formatUserDisplay(row[column] as string);
  return display(row[column]);
}
function columnTitle(column:string) {
  return column==="paidAt" && key.value.startsWith("funds/") ? "实际收付款时间" : colLabels[column];
}
async function load() {
  const request = ++revision;
  loading.value = true; error.value = ""; rows.value = [];
  try {
    const detailId = !props.embedded || handle.value === key.value ? recordId.value : undefined;
    const data = await workPageRows(key.value,{pageNo:pageNo.value,size:pageSize.value,recordId:detailId, projectId:props.projectId, owner:Number(route?.query?.owner) || undefined});
    if (request === revision) {
      rows.value=data.rows;
      more.value=data.hasMore;
      totalCount.value = typeof data.total === "number" ? data.total : (data.hasMore ? pageNo.value * pageSize.value + 1 : (pageNo.value - 1) * pageSize.value + data.rows.length);
    }
  } catch(e: any) { if(request===revision) error.value=e?.response?.data?.message || e.message || "未能读取，请重试"; }
  finally { if(request===revision) loading.value=false; }
}
watch(() => [key.value, recordId.value, props.projectId, route?.query?.owner], () => {pageNo.value=1;void load();});
async function nextPage(step:number) {pageNo.value+=step;await load();}
function go(destination:string, query:Record<string,string>={}) { void router.push({path:"/apps/real_estate/"+destination,query}); }
const modal = ref("");
const form = reactive({fundsDate:"",hold:undefined as number|undefined,userId:undefined as number|undefined,opportunityId:undefined as number|undefined,orderId:undefined as number|undefined,
  relatedId:undefined as number|undefined,deptId:undefined as number|undefined,kind:"",reference:"",counterparty:"",refundRoute:"ORIGINAL",refundAccount:"",authorization:"",amount:0,count:0,
  title:"",body:"",date:"",month:"",voucher:"",recipients:[] as number[],projectId:undefined as number|undefined,receiptId:undefined as number|undefined});
const activeHolds=ref<Array<{id:number;room:string;deadline:string}>>([]);
watch(()=>[form.opportunityId,form.kind],async()=>{
  form.hold=undefined; activeHolds.value=[];
  const id=form.opportunityId;
  if (id && form.kind==="REPLACEMENT") {
    try {const holds=await replacementHolds(id);if(form.opportunityId===id)activeHolds.value=holds;} catch {ElMessage.warning("锁房记录暂时无法读取");}
  }
});
function rememberOrder(row:ReOrderRow) { if(!orders.value.some(order=>order.id===row.id)) orders.value.push(row); }
const actionTitles:Record<string,string>={settlement:"登记实际收付款",budget:"设置项目费用预算",mortgage:"登记按揭进度",coach:"指派陪访或辅导",target:"设置销售目标",notice:"发布通知",family:"登记购房计划",finance:"登记业务凭证",pay:"登记佣金发放",assignStore:"核实成交门店"};
const selected = ref<WorkplaceRow|null>(null);
const receiptsForOrder=ref<WorkplaceRow[]>([]);
const requestedReceipt = ref<number>();
const receiptIssue = ref("");
const loadingReceipts = ref(false);
const receiptPage = ref(0);
const moreReceipts = ref(false);
let receiptRequest = 0;
async function loadReceiptChoices(reset: boolean) {
  const request = ++receiptRequest;
  const id = form.orderId;
  if (reset) {
    receiptsForOrder.value = []; form.receiptId = undefined; receiptPage.value = 0; moreReceipts.value = false;
  }
  receiptIssue.value = ""; loadingReceipts.value = false;
  if (modal.value !== "finance" || form.kind !== "REFUND" || !id) return;
  loadingReceipts.value = true;
  try {
    const page = receiptPage.value + 1;
    const target = requestedReceipt.value;
    const [data, linked] = await Promise.all([
      workPageRows("funds/receipts", {pageNo:page, owner:id}),
      reset && target ? workPageRows("funds/receipts", {pageNo:1, owner:id, recordId:target}) : undefined
    ]);
    if (request !== receiptRequest) return;
    const found = [...receiptsForOrder.value, ...(linked?.rows || []), ...data.rows].filter(canRefund);
    receiptsForOrder.value = [...new Map(found.map(row=>[row.id,row])).values()];
    receiptPage.value = page; moreReceipts.value = data.hasMore;
    if (target && reset) {
      form.receiptId = receiptsForOrder.value.find(row => row.id === target)?.id;
      if (!form.receiptId) receiptIssue.value = "这张回单没有可退余额，或已超出当前可见范围。";
      requestedReceipt.value = undefined;
    }
  } catch (e:any) {
    if (request === receiptRequest) receiptIssue.value = e?.response?.data?.message || "原收款凭证读取失败，请重试。";
  } finally { if (request === receiptRequest) loadingReceipts.value = false; }
}
watch(() => [modal.value, form.orderId, form.kind], () => { void loadReceiptChoices(true); });
watch(() => [form.receiptId,form.refundRoute], () => {
  if (form.kind==="REFUND" && form.refundRoute === "ORIGINAL") {
    const original = receiptsForOrder.value.find(item=>item.id === form.receiptId);
    form.counterparty=original?.payer ? String(original.payer) : "";
  }
});
watch(()=>form.kind,kind=>{
  if(modal.value==="finance" && ["AGENCY_RECEIVABLE","OFFSET"].includes(kind)
    && orders.value.some(order=>order.id===form.orderId && order.saleMode!=="AGENCY")) form.orderId=undefined;
});
async function open(kind:string,row?:WorkplaceRow, documentKind?:string, fromReceipt=false) {
  selected.value=row||null;
  requestedReceipt.value=undefined;
  Object.assign(form,{userId:row?.ownerId,opportunityId:row?.opportunityId,orderId:undefined,relatedId:row?.id,deptId:undefined,
    kind:documentKind || (key.value==="funds/partners"?"AGENCY_RECEIVABLE":key.value==="matching/waitlist"?"WAITLIST":"INVOICE"),
    reference:"",counterparty:"",refundRoute:"ORIGINAL",refundAccount:"",authorization:"",amount:0,count:0,title:"",body:"",date:"",fundsDate:"",hold:undefined,month:"",voucher:"",recipients:[],receiptId:undefined});
  form.projectId=undefined;
  if(kind==="mortgage") form.kind=String(row?.stage || "SUBMITTED");
  modal.value=kind;
  try {
    if (["coach","target","notice","assignStore"].includes(kind)) staff.value=await estateTeamMembers();
    if (kind==="coach" || kind==="family") await store.ensureOpportunities();
    if (kind==="budget") await store.ensureProjects();
    if (kind==="finance") {
      const id=Number(route?.query.orderId);
      const linked = fromReceipt && Number.isSafeInteger(id) && id>0;
      const [available, target] = await Promise.all([listReOrders(),linked ? listReOrders(undefined,id) : undefined]);
      if (modal.value !== "finance") return;
      orders.value=[...new Map([...(target || []),...available].map(order=>[order.id,order])).values()];
      if (linked && target?.some(order=>order.id===id)) {
        requestedReceipt.value=Number(route.query.receiptId) || undefined;
        form.orderId=id;
      }
    }
  } catch(e:any) {ElMessage.error(e?.response?.data?.message||"读取可选资料失败");}
}
async function submit() {
  if(saving.value) return;
  const f=form;
  if (modal.value==="finance" && (!f.orderId || !f.counterparty.trim() || !f.reference.trim() || !f.body.trim() || !f.date || !(f.amount>0))) {
    ElMessage.warning("请选成交单，填写往来方、凭证号、金额、日期及原始依据");return;
  }
  if (modal.value==="finance" && f.kind==="REFUND") {
    const receipt=receiptsForOrder.value.find(item=>item.id===f.receiptId);
    if (!receipt || f.amount>Number(receipt.refundable)) { ElMessage.warning("请选择原收款凭证，并核对可退余额");return; }
  }
  if (["pay","settlement"].includes(modal.value) && !f.voucher.trim()) {ElMessage.warning("请填写实际收付款凭证号");return;}
  saving.value=true;
  try {
    switch(modal.value) {
      case "settlement": await recordOperation("finance/documents/"+f.relatedId+"/settlement",{voucher:f.voucher});break;
      case "budget": await updateOperation("finance/budgets",{projectId:f.projectId,month:f.month,amount:f.amount});break;
      case "mortgage": if(!f.relatedId) return;await updateReMortgageStage(f.relatedId,f.kind);break;
      case "coach": await recordOperation("team/coaching",{ownerUserId:f.userId,opportunityId:f.opportunityId,title:f.title,dueDate:f.date});break;
      case "target": await updateOperation("team/targets",{ownerUserId:f.userId,month:f.month,signedUnits:f.count,signedAmount:f.amount});break;
      case "notice": await recordOperation("staff-notices",{kind:key.value==="oa/training"?"TRAINING":"NOTICE",title:f.title,body:f.body,dueDate:f.date,recipients:f.recipients});break;
      case "family": await recordOperation("home-plans",{opportunityId:f.opportunityId,kind:f.kind,title:f.title,dueDate:f.date,oldHomeFundsDate:f.fundsDate||undefined,holdRequestId:f.hold,timelineEvidence:f.body});break;
      case "finance": await recordOperation("finance/documents",{orderId:f.orderId,kind:f.kind,reference:f.reference,counterparty:f.counterparty,amount:f.amount,date:f.date,sourceReceiptId:f.receiptId,evidence:f.body,refundRoute:f.kind==="REFUND"?f.refundRoute:undefined,recipientAccountRef:f.refundAccount||undefined,authorizationRef:f.authorization||undefined});break;
      case "pay": await recordOperation("commissions/"+f.relatedId+"/payment",{voucher:f.voucher});break;
      case "assignStore": await updateOperation("orders/"+f.relatedId+"/attribution",{deptId:f.deptId,evidence:f.body});break;
      default:return;
    }
    modal.value="";ElMessage.success("已保存");await load();
  } catch(e:any) {ElMessage.error(e?.response?.data?.message||"保存失败，请核对必填信息");}
  finally {saving.value=false;}
}
async function act(row:WorkplaceRow,action:string) {
  try {
    if(action==="planComplete" || action==="planWithdraw") {
      const {value}=await ElMessageBox.prompt("请记录购房计划的处理结果","结束此计划",{inputValidator:(s:string)=>!!s?.trim() || "请记录处理原因"});
      await recordOperation("home-plans/"+row.id+"/close",{note:value},{result:action==="planComplete"?"COMPLETED":"WITHDRAWN"});
    }
    if(action==="ack") await recordOperation("staff-notices/"+row.id+"/acknowledge");
    if(action==="approve" || action==="reject") {
      await ElMessageBox.confirm("确认处理凭证 "+row.voucher+"（"+display(row.amount)+" "+display(row.currency)+"）？","复核业务凭证");
      await recordOperation("finance/documents/"+row.id+"/review",undefined,{approved:action==="approve"});
    }
    if(action==="accept") await acceptReAssignment(row.id);
    if(action==="decline") {const {value}=await ElMessageBox.prompt("请填写拒绝原因","拒绝派单");await rejectReAssignment(row.id,value);}
    if(action==="discard") {await ElMessageBox.confirm("保留服务器记录并结束这条冲突？","处理离线冲突");await recordOperation("settings/offline/"+row.id+"/keep-server");}
    await load();
  } catch(e:any) {if(e!=="cancel" && e!=="close") ElMessage.error(e?.response?.data?.message||e.message||"本次操作未完成");}
}
async function searchStaff(keyword:string) {
  const result=await estateTeamMembers(keyword);
  const selection=new Set([form.userId,...form.recipients]);
  staff.value=[...staff.value.filter(m=>selection.has(m.id) && !result.some(x=>x.id===m.id)),...result];
}
onMounted(() => {
  void load();
  if (key.value==="funds/invoices" && route?.query.intent==="refund" && permitted("cashier")) void open("finance",undefined,"REFUND",true);
});
defineExpose({ reload: load });
</script>
<template>
  <section class="re-queue">
    <header v-if="!props.embedded || props.heading"><h2 v-if="!props.embedded">{{title}}</h2><h3 v-else style="margin:0;font-size:15px">{{title}}</h3><div class="re-queue-actions">
      <el-button v-if="key==='team/coaching' && permitted('team')" type="primary" @click="open('coach')">指派辅导</el-button>
      <el-button v-if="['team/roster','analytics/targets'].includes(key) && permitted('team')" @click="open('target')">设置目标</el-button>
      <el-button v-if="['oa/notices','oa/training'].includes(key) && permitted('oa_review')" type="primary" @click="open('notice')">{{key==='oa/training'?'安排培训':'发布公告'}}</el-button>
      <el-button v-if="key==='matching/waitlist' && permitted('followup')" type="primary" @click="open('family')">登记计划</el-button>
      <el-button v-if="key==='funds/accounts' && canVisit('contracts/orders')" @click="go('contracts/orders')">查看成交单与付款计划</el-button>
      <el-button v-if="key==='funds/accounts' && canVisit('funds/partners')" @click="go('funds/partners')">查看合作应付</el-button>
      <template v-if="key==='funds/invoices' && permitted('cashier')">
        <el-button type="primary" @click="open('finance',undefined,'INVOICE')">登记发票</el-button>
        <el-button @click="open('finance',undefined,'REFUND')">申请退款</el-button>
      </template>
      <template v-if="key==='funds/partners' && permitted('cashier')">
        <el-button type="primary" @click="open('finance',undefined,'AGENCY_RECEIVABLE')">登记代理应收</el-button>
        <el-button @click="open('finance',undefined,'PARTNER_PAYABLE')">登记合作应付</el-button>
        <el-button @click="open('finance',undefined,'OFFSET')">登记非现金抵扣</el-button>
      </template>
      <el-button v-if="key==='funds/expenses' && permitted('cash_review')" type="primary" @click="open('budget')">设置项目预算</el-button>
      <el-button v-if="!props.embedded && !props.heading" @click="load">刷新</el-button>
    </div></header>
    <ReGovernanceSettings v-if="['settings/privacy','settings/integrations'].includes(key)" :section="key.split('/')[1]"/>
    <el-alert v-if="error" type="error" :title="error" :closable="false"/>
    <el-table v-else v-loading="loading" :data="rows" :empty-text="loading ? '正在读取台账…' : emptyText" row-key="id">
      <el-table-column
        v-for="column in columns"
        :key="column"
        :prop="column"
        :label="columnTitle(column)"
        :sortable="['total','available','signed','saleableValue','absorption','opportunities','invited','accepted','attended','targetUnits','targetAmount','actualAmount','amount'].includes(column)"
        min-width="108"
        show-overflow-tooltip
      >
        <template #default="{row}">
          <el-button
            v-if="key==='analytics/inventory' && column==='project' && (row.projectId || row.id)"
            link
            type="primary"
            @click="go('projects/inventory/' + (row.projectId || row.id))"
          >
            {{ cellValue(row,column) }}
          </el-button>
          <span v-else>{{ cellValue(row,column) }}</span>
        </template>
      </el-table-column>
      <el-table-column v-if="['matching/waitlist','aftersales/mortgages','team/roster','team/pipeline','commissions/contributions','commissions/payments','analytics/ownership','oa/notices','oa/training','funds/accounts','funds/receipts','funds/invoices','funds/partners','visits/invitations','visits/records','customers/assignments','settings/offline'].includes(key)" label="办理" fixed="right" min-width="155">
        <template #default="{row}">
          <template v-if="key==='matching/waitlist' && row.status==='OPEN'"><el-button link type="primary" @click="act(row,'planComplete')">已完成</el-button><el-button link @click="act(row,'planWithdraw')">撤回计划</el-button></template>
          <el-button v-if="key==='aftersales/mortgages'" link type="primary" @click="open('mortgage',row)">更新按揭节点</el-button>
          <template v-if="key==='team/roster'"><el-button link type="primary" @click="go('team/pipeline',{owner:String(row.id)})">名下客户</el-button><el-button link @click="open('coach',row)">安排辅导</el-button></template>
          <el-button v-if="key==='team/pipeline'" link @click="open('coach',{...row,opportunityId:row.id})">安排帮谈</el-button>
          <el-button v-if="key==='funds/accounts' && canCollect(row) && canVisit('funds/receipts') && permitted('cashier')" link type="primary" @click="go('funds/receipts',{orderId:String(row.orderId),scheduleId:String(row.id)})">{{ row.saleMode==='AGENCY' ? '登记开发商已收' : '登记收款' }}</el-button>
          <el-button v-if="key==='funds/receipts' && canRefund(row) && canVisit('funds/invoices') && permitted('cashier')" link @click="go('funds/invoices',{intent:'refund',orderId:String(row.orderId),receiptId:String(row.id)})">凭此回单退款</el-button>
          <el-button v-if="key==='commissions/payments' && Number(row.eligible)===1 && Number(row.payableAmount)>0 && permitted('commission_review')" link type="primary" @click="open('pay',row)">登记发放</el-button>
          <el-button v-if="key==='commissions/payments' && canVisit('commissions/adjustments') && permitted('commission_adjust')" link @click="go('commissions/adjustments',{ledgerId:String(row.id)})">调账</el-button>
          <el-button v-if="['commissions/contributions','commissions/payments','funds/accounts','funds/receipts','funds/invoices','funds/partners'].includes(key)" link @click="sourceRow=row">查看来源</el-button>
          <el-button v-if="key==='analytics/ownership' && permitted('governance')" link @click="open('assignStore',row)">核实归属</el-button>
          <el-button v-if="['oa/notices','oa/training'].includes(key) && row.status==='UNREAD'" link @click="act(row,'ack')">本人签收</el-button>
          <el-button v-if="['funds/invoices','funds/partners'].includes(key) && row.status==='CONFIRMED' && row.kind!=='INVOICE' && permitted('cashier')" link @click="open('settlement',row)">登记实际收付款</el-button>
          <template v-if="['funds/invoices','funds/partners'].includes(key) && row.status==='PENDING' && Number(row.createdBy)!==auth.currentUser?.userId && permitted('cash_review')"><el-button link @click="act(row,'approve')">复核通过</el-button><el-button link @click="act(row,'reject')">驳回</el-button></template>
          <el-button v-if="key==='visits/invitations' && row.status==='PENDING' && row.canRespond && permitted('visit')" link type="primary" @click="recordReply(row)">登记客户回复</el-button>
          <el-button v-if="key==='visits/records'" link @click="go('visits/recordings/'+row.opportunityId,{visitId:String(row.id)})">带看复盘</el-button>
          <template v-if="key==='customers/assignments' && Number(row.toUserId)===auth.currentUser?.userId && row.status==='PENDING_ACCEPT'"><el-button link @click="act(row,'accept')">签收</el-button><el-button link @click="act(row,'decline')">拒绝</el-button></template>
          <el-button v-if="key==='settings/offline' && row.status==='CONFLICT_PENDING'" link @click="act(row,'discard')">保留服务器版本</el-button>
        </template>
      </el-table-column>
    </el-table>
    <ReTablePager
      v-model:page="pageNo"
      v-model:size="pageSize"
      :total="totalCount"
      hide-when-empty
      @change="load"
    />
    <el-dialog :model-value="!!openInvitation" title="登记客户回复" width="min(470px, 95vw)" align-center @close="openInvitation=null">
      <el-form label-position="top">
        <p>{{openInvitation?.opportunity}} · {{display(openInvitation?.due)}}</p>
        <el-form-item label="客户回复"><el-radio-group v-model="invitationReply.status"><el-radio-button value="ACCEPTED">接受邀约</el-radio-button><el-radio-button value="DECLINED">婉拒邀约</el-radio-button></el-radio-group></el-form-item>
        <el-form-item :label="invitationReply.status==='DECLINED'?'婉拒原因':'客户怎么说（选填）'"><el-input v-model="invitationReply.reason" type="textarea" :rows="2" maxlength="450"/></el-form-item>
        <el-form-item v-if="invitationReply.status==='DECLINED'" label="下次联系时间"><el-date-picker v-model="invitationReply.next" type="datetime" format="YYYY-MM-DD HH:mm" value-format="YYYY-MM-DDTHH:mm:ss" placeholder="没有约定可留空"/></el-form-item>
      </el-form>
      <template #footer><el-button @click="openInvitation=null">取消</el-button><el-button type="primary" :loading="saving" @click="saveInvitationReply">保存回复</el-button></template>
    </el-dialog>
    <el-drawer :model-value="!!sourceRow" title="台账来源" size="min(420px, 95vw)" @close="sourceRow=undefined">
      <template v-if="sourceRow">
        <el-descriptions :column="1" border>
          <el-descriptions-item v-for="field in sourceFields.filter(f=>sourceRow?.[f]!=null)" :key="field" :label="colLabels[field]">{{ display(sourceRow[field]) }}</el-descriptions-item>
        </el-descriptions>
        <p class="source-links">
          <el-button v-if="sourceRow.orderId && canVisit('contracts/orders')" @click="go('contracts/orders/'+sourceRow.orderId)">查看成交单</el-button>
          <el-button v-if="sourceRow.sourceReceiptId && canVisit('funds/receipts')" @click="go('funds/receipts/'+sourceRow.sourceReceiptId)">查看原收款凭证</el-button>
          <el-button v-if="sourceRow.sourceLedgerId && canVisit('commissions/payments')" @click="go('commissions/payments/'+sourceRow.sourceLedgerId)">查看原佣金明细</el-button>
          <el-button v-if="sourceRow.opportunityId && canVisit('customers/opportunities')" @click="go('customers/opportunities/'+sourceRow.opportunityId)">查看购房机会</el-button>
        </p>
      </template>
    </el-drawer>
    <el-dialog :model-value="!!modal" :title="modal==='finance'?(financeTitles[form.kind] || actionTitles.finance):actionTitles[modal]" width="min(530px, 95vw)" align-center @close="modal=''">
      <p v-if="modal==='pay' && selected">本笔佣金归属 {{ display(selected.employee) }}，成交单 {{ selected.orderNo }}，本次可发 {{ selected.payableAmount }} {{ selected.currency }}。</p>
      <el-form label-position="top">
        <el-form-item v-if="modal==='budget'" label="适用项目" required><el-select v-model="form.projectId" filterable><el-option v-for="project in store.projects" :key="project.id" :label="project.projectName" :value="project.id"/></el-select></el-form-item>
        <el-form-item v-if="modal==='mortgage'" label="办理节点" required><el-select v-model="form.kind"><el-option v-for="[value,label] in [['SUBMITTED','已递交银行'],['BANK_APPROVED','银行已批贷'],['MORTGAGE_REGISTERED','已办抵押登记'],['BANK_DISBURSED','已放款'],['REJECTED','银行已退回']]" :key="value" :value="value" :label="label"/></el-select></el-form-item>
        <el-form-item v-if="['coach','target'].includes(modal)" label="负责员工" required><el-select v-model="form.userId" filterable remote :remote-method="searchStaff" placeholder="按姓名或门店搜索"><el-option v-for="m in staff" :key="m.id" :value="m.id" :label="m.label+' · '+m.deptName"/></el-select></el-form-item>
        <el-form-item v-if="modal==='notice'" label="签收员工" required><el-select v-model="form.recipients" multiple filterable remote :remote-method="searchStaff" placeholder="按姓名或门店搜索"><el-option v-for="m in staff" :key="m.id" :value="m.id" :label="m.label+' · '+m.deptName"/></el-select></el-form-item>
        <el-form-item v-if="modal==='assignStore'" label="实际成交门店" required><el-select v-model="form.deptId" filterable><el-option v-for="m in [...new Map(staff.map(s=>[s.deptId,s])).values()]" :key="m.deptId" :value="m.deptId" :label="m.deptName"/></el-select></el-form-item>
        <el-form-item v-if="['coach','family'].includes(modal)" label="关联购房计划" :required="modal==='family'"><el-select v-model="form.opportunityId" filterable clearable><el-option v-for="o in store.opportunities" :key="o.id" :value="o.id" :label="o.title"/></el-select></el-form-item>
        <el-form-item v-if="modal==='finance'" label="成交单" required><ReFinanceOrderPicker v-model="form.orderId" :options="orders" :scope="['AGENCY_RECEIVABLE','OFFSET'].includes(form.kind)?'agency':undefined" @select="rememberOrder"/></el-form-item>
        <el-form-item v-if="modal==='finance'||modal==='family'" label="类型"><el-select v-model="form.kind"><el-option v-for="item in (modal==='family'?['WAITLIST','REPLACEMENT']:key==='funds/partners'?['PARTNER_PAYABLE','AGENCY_RECEIVABLE','OFFSET']:['INVOICE','REFUND'])" :key="item" :value="item" :label="display(item)"/></el-select></el-form-item>
        <template v-if="modal==='family' && form.kind==='REPLACEMENT'">
          <el-form-item label="旧房款预计到账" required><el-date-picker v-model="form.fundsDate" type="date" value-format="YYYY-MM-DD"/></el-form-item>
          <el-form-item label="要核对的有效锁房"><el-select v-model="form.hold" clearable placeholder="客户尚未锁房可留空"><el-option v-for="h in activeHolds" :key="h.id" :value="h.id" :label="h.room+' · '+h.deadline+' 到期'"/></el-select></el-form-item>
          <el-form-item label="预计到账日期的依据" required><el-input v-model="form.body" maxlength="450" placeholder="如买方银行回单上的放款安排"/></el-form-item>
        </template>
        <el-form-item v-if="modal==='finance' && form.kind==='REFUND'" label="原收款凭证" required>
          <el-select v-model="form.receiptId" filterable :loading="loadingReceipts" placeholder="选择仍有可退余额的回单" no-data-text="当前页没有可退的回单">
            <el-option v-for="receipt in receiptsForOrder" :key="receipt.id" :value="receipt.id" :label="receipt.voucher+' · 可退 '+receipt.refundable+' '+receipt.currency"/>
          </el-select>
          <el-button v-if="moreReceipts" link :disabled="loadingReceipts" @click="loadReceiptChoices(false)">更多回单</el-button>
          <span v-if="receiptIssue" role="alert">{{ receiptIssue }} <el-button link @click="loadReceiptChoices(true)">重新读取</el-button></span>
        </el-form-item>
        <el-form-item v-if="modal==='finance'" label="往来单位或收款人" required><el-input v-model="form.counterparty"/></el-form-item>
        <template v-if="modal==='finance' && form.kind==='REFUND'">
          <el-form-item label="退款方式"><el-radio-group v-model="form.refundRoute"><el-radio value="ORIGINAL">退给原付款方</el-radio><el-radio value="AUTHORIZED">按书面授权改账户</el-radio></el-radio-group></el-form-item>
          <el-form-item v-if="form.refundRoute==='AUTHORIZED'" label="收款账户代号" required><el-input v-model="form.refundAccount" placeholder="银行或渠道账户标识"/></el-form-item>
          <el-form-item v-if="form.refundRoute==='AUTHORIZED'" label="授权凭据编号" required><el-input v-model="form.authorization" /></el-form-item>
        </template>
        <el-form-item v-if="modal==='finance'" label="业务凭证号" required><el-input v-model="form.reference"/></el-form-item>
        <el-form-item v-if="['pay','settlement'].includes(modal)" label="实际收付款凭证号" required><el-input v-model="form.voucher"/></el-form-item>
        <el-form-item v-if="['notice','coach','family'].includes(modal)" label="事项" required><el-input v-model="form.title" maxlength="150"/></el-form-item>
        <el-form-item v-if="['finance','notice','assignStore'].includes(modal)" :label="modal==='notice'?'正文':'原始依据'" required><el-input v-model="form.body" type="textarea"/></el-form-item>
        <el-form-item v-if="['target','budget'].includes(modal)" label="适用月份" required><el-date-picker v-model="form.month" type="month" value-format="YYYY-MM"/></el-form-item>
        <el-form-item v-if="modal==='target'" label="签约目标套数"><el-input-number v-model="form.count" :min="0" :precision="0"/></el-form-item>
        <el-form-item v-if="['budget','target','finance'].includes(modal)" :label="modal==='budget'?'项目预算':modal==='target'?'签约目标金额':'凭证金额'"><ReMoneyInput v-model="form.amount" :precision="2"/></el-form-item>
        <el-form-item v-if="['finance','notice','coach','family'].includes(modal)" label="约定日期" required><el-date-picker v-model="form.date" type="date" value-format="YYYY-MM-DD"/></el-form-item>
      </el-form>
      <template #footer><el-button @click="modal=''">取消</el-button><el-button type="primary" :loading="saving" @click="submit">确认保存</el-button></template>
    </el-dialog>
  </section>
</template>
<style scoped>
.re-queue header,.re-queue footer,.re-queue-actions { display:flex; align-items:center; flex-wrap:wrap; gap:10px; }
.re-queue header { justify-content:space-between; margin-bottom:16px; }
.re-queue h2 { margin:0; font-size:1.25rem; }
.re-queue footer { margin-top:12px; justify-content:flex-end; }
</style>
