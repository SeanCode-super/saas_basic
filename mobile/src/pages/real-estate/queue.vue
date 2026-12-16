<script setup lang="ts">
import { estateReadState } from "../../utils/re-read-state";
import { estateAccessDenied } from "../../utils/re-navigation";
import { useEstatePageAccess } from "../../utils/re-page-access";
import ReAccessNotice from "../../components/real-estate/ReAccessNotice.vue";
import {computed, onBeforeUnmount, onMounted, ref} from "vue";
import {onLoad,onShow} from "@dcloudio/uni-app";
import ReMobileFollowUpHistory from "../../components/real-estate/ReMobileFollowUpHistory.vue";
import ReMobileOrderChange from "../../components/real-estate/ReMobileOrderChange.vue";
import ReTradeChoice from "../../components/real-estate/ReTradeChoice.vue";
import ReMobileWorkForm from "../../components/real-estate/ReMobileWorkForm.vue";
import ReMobileReview from "../../components/real-estate/ReMobileReview.vue";
import ReMobileInbox from "../../components/real-estate/ReMobileInbox.vue";
import ReMobileAccounting from "../../components/real-estate/ReMobileAccounting.vue";
import ReMobileSmartMatch from "../../components/real-estate/ReMobileSmartMatch.vue";
import ReMobileCockpit from "../../components/real-estate/ReMobileCockpit.vue";
import ReMobileFilingCenter from "../../components/real-estate/ReMobileFilingCenter.vue";
import ReMobileConversionRadar from "../../components/real-estate/ReMobileConversionRadar.vue";
import ReMobileWorkphoneCenter from "../../components/real-estate/ReMobileWorkphoneCenter.vue";
import ReMobileNav from "../../components/real-estate/ReMobileNav.vue";
import ReInvitationReply from "../../components/real-estate/ReInvitationReply.vue";
import {currentReUser,hasReAction,loadReDirectory,mobileWorkUrl,reDomains} from "../../utils/re-navigation";
import {formatField,loadQueue,reGet,rePost,rowFields,rowTitle,rowStatus,type WorkRow} from "../../utils/re-queues";

const domain=ref(""), leaf=ref(""), record=ref<number>(), rows=ref<WorkRow[]>([]), error=ref(""), busy=ref(false);
const pageNo=ref(1),more=ref(false), opportunities=ref<WorkRow[]>([]), quotes=ref<WorkRow[]>([]);
const opp=ref<number>(), left=ref<number>(),right=ref<number>();
const ownExpenses=ref<WorkRow[]>([]);
const permitted=ref(false), directoryPaths=ref<string[]>([]);
const special=computed(()=>["onsite/filings","visits/recordings","settings/integrations","work/notifications","analytics/conversion","settings/policies","funds/reconciliation","matching/needs","matching/compare","matching/waitlist","analytics/rankings","analytics/group","analytics/targets","analytics/inventory","analytics/revenue"].includes(key.value));
const key=computed(()=>domain.value+"/"+leaf.value);
const label=computed(()=>reDomains.find(d=>d.key===domain.value)?.pages.find(p=>p.key===leaf.value)?.label || "工作记录");
const needsOpportunity=computed(()=>["visits/followups","matching/needs"].includes(key.value));
const compare=computed(()=>key.value==="matching/compare");
const historyRevision=ref(0);
const followUpPage=computed(()=>key.value==="visits/followups");
const historyOptions=computed(()=>opportunities.value.map(customer=>({id:customer.id,label:customer.title,note:customer.opportunityCode})));
const customerSearchBusy=ref(false),customerSearchIssue=ref("");
let customerSearchVersion=0;
async function searchHistoryCustomers(keyword="") {
  const version=++customerSearchVersion;
  customerSearchBusy.value=true;
  customerSearchIssue.value="";
  try {
    const list=await reGet("opportunities",{keyword:keyword.trim() || undefined,page:1,size:100});
    if(version===customerSearchVersion) opportunities.value=list;
  } catch {
    if(version===customerSearchVersion) customerSearchIssue.value="客户列表读取失败，请重新查找";
  } finally {
    if(version===customerSearchVersion) customerSearchBusy.value=false;
  }
}
const selectedTitle=computed(()=>opportunities.value.find(r=>r.id===opp.value)?.title || "选择客户");
const quoteOptions=computed(()=>quotes.value.map(r=>({...r,label:(r.quoteNo || "报价 #"+r.id)+" · ¥"+Number(r.payableTotalPrice ?? r.baseTotalPrice ?? 0).toLocaleString()})));
const quoteName=(id?:number)=>quoteOptions.value.find(x=>x.id===id)?.label || "选择报价";
const queueState=estateReadState(), rowState=estateReadState(), rowsReady=rowState.ready;
let generation=0;
onLoad(params=>{domain.value=String(params?.domain || "");leaf.value=String(params?.page || "");record.value=Number(params?.recordId)||undefined;if(followUpPage.value)opp.value=Number(params?.opportunityId)||record.value;});
function syncFromHash(){
  if(typeof window==="undefined")return;
  const hash=window.location.hash || "";
  if(!hash.includes("/pages/real-estate/queue"))return;
  const qIdx=hash.indexOf("?");
  if(qIdx<0)return;
  const sp=new URLSearchParams(hash.slice(qIdx+1));
  const nextD=sp.get("domain") || "", nextP=sp.get("page") || "", nextR=Number(sp.get("recordId"))||undefined;
  if(nextD && nextP && (nextD!==domain.value || nextP!==leaf.value || nextR!==record.value)){
    domain.value=nextD;leaf.value=nextP;record.value=nextR;
    if(followUpPage.value)opp.value=Number(sp.get("opportunityId"))||record.value;
    void initialize();
  }
}
onMounted(()=>{if(typeof window!=="undefined")window.addEventListener("hashchange",syncFromHash);});
onBeforeUnmount(()=>{if(typeof window!=="undefined")window.removeEventListener("hashchange",syncFromHash);});
const {state: estateAccess, check: retryAccess} = useEstatePageAccess("queue", initialize);
async function initialize(){
  if(!domain.value)return;
  const view=queueState.begin(key.value,record.value);
  if(view.changed){++generation;permitted.value=false;rows.value=[];ownExpenses.value=[];opportunities.value=[];quotes.value=[];rowsReady.value=false;}
  error.value="";busy.value=true;
  try {
    const directory=await loadReDirectory();
    if(!view.current())return;
    if(!directory.some(d=>d.key===domain.value && d.pages.some(p=>p.key===leaf.value))){permitted.value=false;throw new Error("当前岗位没有该页面的访问权限");}
    directoryPaths.value=directory.flatMap(d=>d.pages.map(p=>d.key+"/"+p.key));
    permitted.value=true;
    uni.setNavigationBarTitle({title:label.value});
    if(special.value)return;
    if(followUpPage.value)await searchHistoryCustomers();
    else if(needsOpportunity.value)opportunities.value=await reGet("opportunities",{page:1,size:100});
    if(compare.value)quotes.value=await reGet("quotes");
    if(!followUpPage.value) await readPage(1);
  }catch(e:any){if(view.current()){if(estateAccessDenied(e))permitted.value=false;error.value=e.message || "页面读取失败";}}finally{if(view.current())busy.value=false;}
}
async function readPage(n:number){
  const version=++generation;busy.value=true;error.value="";
  const view=rowState.begin(key.value,record.value,opp.value,left.value,right.value);
  if(view.changed){rows.value=[];ownExpenses.value=[];more.value=false;}
  try{
    const data=await loadQueue(key.value,n,record.value,opp.value,left.value && right.value && left.value!==right.value?[left.value,right.value]:[]);
    if(version!==generation || !view.current())return;
    view.confirm();
    rows.value=n===1?data.rows:[...rows.value,...data.rows];more.value=data.hasMore;pageNo.value=n;
    if(key.value==="oa/expenses" && !record.value && n===1){
      const list=await reGet<WorkRow[]>("expenses");if(version===generation)ownExpenses.value=list.filter(r=>Number(r.applicantUserId)===Number(currentReUser()?.userId));
    }
  }catch(e:any){if(version===generation && view.current()){if(estateAccessDenied(e)){rows.value=[];ownExpenses.value=[];rowsReady.value=false;}error.value=e.message || "读取失败，请重试";}}finally{if(version===generation)busy.value=false;}
}
function selectOpportunity(e:any){opp.value=opportunities.value[Number(e.detail.value)]?.id;if(!followUpPage.value)void readPage(1);}
function saved(){if(followUpPage.value)historyRevision.value++;else void readPage(1);}
function selectQuote(e:any,first:boolean){const id=quoteOptions.value[Number(e.detail.value)]?.id;if(first)left.value=id;else right.value=id;void readPage(1);}
type RowAction={label:string;path:string;data?:object;params?:Record<string,unknown>;voucher?:boolean};
function actions(r:WorkRow){
  const result:RowAction[]=[];const s=rowStatus(r);const id=r.id;
  if(["oa/training","oa/notices"].includes(key.value) && s==="UNREAD")result.push({label:"确认签收",path:"staff-notices/"+id+"/acknowledge"});
  if(key.value==="team/cooperation" && (hasReAction("cooperate") || hasReAction("team")) && r.allowedActions?.includes("ACCEPT"))result.push({label:"同意合作",path:"coops/"+id+"/decide",data:{action:"ACCEPT"}});
  if((domain.value==="oa" && ["approvals","expenses","purchasing"].includes(leaf.value) && !r.workflowInstanceId && hasReAction("oa_review") || ["funds/invoices","funds/partners"].includes(key.value) && hasReAction("cash_review")) && s==="PENDING" && (!r.createdBy || Number(r.createdBy)!==Number(currentReUser()?.userId))) {
    const path=(domain.value==="oa"?"oa-items/":"finance/documents/")+id+"/review";
    result.push({label:"批准",path,params:{approved:true}},{label:"驳回",path,params:{approved:false}});
  }
  if(["funds/invoices","funds/partners"].includes(key.value) && hasReAction("cashier") && s==="CONFIRMED" && ["REFUND","PARTNER_PAYABLE","AGENCY_RECEIVABLE","OFFSET"].includes(r.kind)) result.push({label:"登记实际收付或抵扣",path:"finance/documents/"+id+"/settlement",voucher:true});
  if(key.value==="commissions/payments" && hasReAction("commission_review") && Number(r.payableAmount??r.amount)>0 && (r.eligible==null || Number(r.eligible)===1) && ["ACCRUED","ADJUSTED"].includes(s)) result.push({label:"登记发放",path:"commissions/"+id+"/payment",voucher:true});
  return result;
}
function act(action:RowAction,row:WorkRow){
  if(busy.value)return;
  uni.showModal({title:action.label,content:action.voucher?"":rowTitle(row,label.value),editable:!!action.voucher,placeholderText:action.voucher?"银行流水或抵扣凭证号":"",success:async result=>{
    if(!result.confirm)return;
    if(action.voucher && !result.content?.trim()){uni.showToast({title:"请填写凭证号",icon:"none"});return;}
    busy.value=true;
    try{await rePost(action.path,action.voucher?{voucher:result.content?.trim()}:action.data,action.params);await readPage(1);uni.showToast({title:"已更新",icon:"success"});}
    catch(e:any){error.value=e.message || "操作失败";}finally{busy.value=false;}
  }});
}
const dependencies:Record<string,[string,string,string,string]>={"funds/accounts":["contracts","orders","查看认购与签约","付款计划从认购单生成。"],"funds/receipts":["funds","accounts","查看应收期次","可根据成交单登记第一笔收款。"],"funds/invoices":["funds","receipts","查看收款凭证","退款须关联原收款凭证。"],"funds/partners":["funds","accounts","查看应收应付","代理费应收、合作方应付和抵扣按成交单登记。"],"commissions/contributions":["customers","opportunities","查看购房机会","获客、转交、带看和成交生成贡献记录。"],"commissions/payments":["commissions","schemes","查看分佣方案","收到符合方案条件的实收款后生成计提明细。"],"commissions/adjustments":["commissions","payments","查看已计提佣金","跨期调账须引用原佣金明细。"],"contracts/changes":["contracts","orders","查看认购与签约","可在有效认购或合同上申请变更。"]};
const prerequisite=computed(()=>dependencies[key.value]);
function canOpen(d:string,p:string){return directoryPaths.value.includes(d+"/"+p);}
function move(d:string,p:string,id?:number){if(canOpen(d,p))uni.navigateTo({url:mobileWorkUrl(d,p,id)});}
function clearRecord(){uni.redirectTo({url:mobileWorkUrl(domain.value,leaf.value)});}
const sourceRow=computed(()=>record.value?rows.value.find(r=>r.id===record.value):undefined);

</script>
<template><ReAccessNotice v-if="estateAccess !== 'allowed'" :state="estateAccess" @retry="retryAccess"/>
  <view v-else class="estate-page work-page"><ReMobileNav active="queue" :title="label"/>
  <ReMobileFilingCenter v-if="permitted && key==='onsite/filings'"/><ReMobileWorkphoneCenter v-else-if="permitted && ['visits/recordings','settings/integrations'].includes(key)" :initial-mode="key==='settings/integrations'?'integrations':'recordings'"/><ReMobileConversionRadar v-else-if="permitted && key==='analytics/conversion'"/><ReMobileInbox v-else-if="permitted && key==='work/notifications'" :record-id="record" :directory-paths="directoryPaths"/><ReMobileAccounting v-else-if="permitted && key==='funds/reconciliation'"/><ReMobileSmartMatch v-else-if="permitted && ['matching/needs','matching/compare','matching/waitlist'].includes(key)" :mode="(leaf as any)"/><ReMobileCockpit v-else-if="permitted && ['analytics/rankings','analytics/group','analytics/targets','analytics/inventory','analytics/revenue'].includes(key)" :mode="key==='analytics/rankings'?'rankings':key==='analytics/inventory'?'inventory':key==='analytics/revenue'?'finance':'overview'"/><ReMobileReview v-else-if="permitted && special" :kind="key"/><template v-if="permitted && !special">
  <ReMobileWorkForm :page-key="key" :selected="sourceRow" :directory-paths="directoryPaths" @saved="saved"/>
  <button v-if="record" @click="clearRecord">查看完整台账</button>
  <ReTradeChoice v-if="followUpPage" v-model="opp" label="客户" :options="historyOptions" remote :loading="customerSearchBusy" @search="searchHistoryCustomers"/>
  <picker v-else-if="needsOpportunity" :range="opportunities" range-key="title" @change="selectOpportunity"><view class="choice">{{selectedTitle}}　›</view></picker>
  <text v-if="followUpPage && customerSearchIssue" class="message" role="alert">{{customerSearchIssue}}</text>
  <view v-if="compare" class="quotes"><picker :range="quoteOptions" range-key="label" @change="selectQuote($event,true)"><view class="choice">方案一　{{quoteName(left)}}</view></picker><picker :range="quoteOptions" range-key="label" @change="selectQuote($event,false)"><view class="choice">方案二　{{quoteName(right)}}</view></picker></view>
  <view v-if="error" class="message"><text>{{error}}</text><button @click="initialize">重新读取</button></view>
  <ReMobileFollowUpHistory v-else-if="followUpPage && opp" :key="opp" :opportunity-id="opp" :revision="historyRevision"/>
  <text v-else-if="busy && !rowsReady" class="estate-load-hint message">正在读取…</text>
  <view v-else-if="!rows.length" class="message"><text>{{ needsOpportunity && !opp ? "选择客户后查看记录" : compare && (!left || !right || left===right) ? "请选择两份不同的报价" : record ? "未找到这条记录，或当前账号无权查看" : key==='oa/expenses' ? "当前没有可查看的报销审批单" : prerequisite ? prerequisite[3] : "当前可查看范围内没有记录" }}</text><button v-if="!record && prerequisite && canOpen(prerequisite[0],prerequisite[1])" @click="move(prerequisite[0],prerequisite[1])">{{prerequisite[2]}}</button></view>
  <view v-if="key==='oa/expenses' && ownExpenses.length" class="work-row"><text class="row-title">本人登记的项目直接费用</text>
    <view v-for="d in ownExpenses" :key="d.id" class="expense-row"><view class="row-title"><text>{{d.expenseCategory}} · {{d.amount}} {{d.currency}}</text><text class="state">{{formatField(d.approvalStatus)}}</text></view><text>{{d.description}} · {{d.expenseDate}}</text></view></view>
  <view v-for="(row,i) in rows" :key="row.id ?? i" class="work-row"><view class="row-title"><text>{{ rowTitle(row,label) }}</text><text v-if="rowStatus(row)" class="state">{{formatField(rowStatus(row))}}</text></view>
    <view v-for="entry in rowFields(row).filter(f=>f.value!==rowTitle(row,label))" :key="entry.key" class="field"><text>{{entry.label}}</text><text>{{entry.value}}</text></view>
    <ReInvitationReply v-if="key==='visits/invitations' && row.status==='PENDING' && row.canRespond && hasReAction('visit')" :key="row.id" :invitation-id="row.id" @saved="saved"/>
    <ReMobileOrderChange v-if="key==='contracts/changes' && hasReAction('trade')" :order="row" @saved="saved"/>
    <view class="buttons"><button v-if="row.sourceReceiptId && canOpen('funds','receipts')" @click="move('funds','receipts',row.sourceReceiptId)">查看原收款凭证</button><button v-if="row.orderId && canOpen('contracts','orders')" @click="move('contracts','orders',row.orderId)">查看来源成交单</button><button v-if="(row.sourceLedgerId || row.originalLedgerId) && canOpen('commissions','payments')" @click="move('commissions','payments',row.sourceLedgerId || row.originalLedgerId)">查看原佣金明细</button><button v-for="a in actions(row)" :key="a.label" :disabled="busy" @click="act(a,row)">{{ a.label }}</button><button v-if="row.opportunityId && canOpen('customers','opportunities')" @click="move('customers','opportunities',row.opportunityId)">查看客户</button></view>
  </view>
  <button v-if="more" :disabled="busy" @click="readPage(pageNo+1)">加载更多</button>
</template><view v-if="!permitted && error" role="alert">{{error}}<button @click="initialize">重新读取</button></view></view></template>
<style scoped>
.work-page{padding-bottom:calc(80px + env(safe-area-inset-bottom))}
.heading{display:block;font-size:20px;font-weight:750;margin:14px 0;color:#0f172a}
.choice{display:flex;align-items:center;justify-content:space-between;padding:0 12px;height:42px;background:#fff;border:1px solid #cbd5e1;color:#0f172a;border-radius:10px;margin-bottom:10px;font-size:14px}
.message{display:flex;flex-direction:column;align-items:center;gap:10px;text-align:center;padding:24px 16px;background:rgba(255,255,255,.92);border:1px solid #e7edf5;color:#64748b;border-radius:16px;margin:10px 0;font-size:13.5px}
.row-title,.field,.buttons{display:flex;align-items:center;gap:10px}
.row-title,.field{justify-content:space-between}
.row-title{font-weight:700;font-size:15px;color:#0f172a;margin-bottom:8px}
.work-row{padding:14px;margin-bottom:10px;background:#fff;border:1px solid #e7edf5;border-radius:16px;box-shadow:0 4px 12px rgba(15,23,42,.03)}
.expense-row{padding:8px 0;border-top:1px solid #f1f5f9}
.state{padding:2px 8px;border-radius:999px;background:#eff6ff;color:#1d4ed8;font-size:11.5px;font-weight:600;flex-shrink:0}
.field{font-size:13px;padding:4px 0;border-bottom:1px solid #f8fafc}
.field:last-of-type{border-bottom:none}
.field text:first-child{color:#64748b;flex-shrink:0}
.field text:last-child{color:#0f172a;font-weight:500;text-align:right;word-break:break-all}
.buttons{flex-wrap:wrap;margin-top:10px;padding-top:10px;border-top:1px solid #f1f5f9}
.buttons button,.message button{margin:0;height:36px;min-height:36px;padding:0 12px;border-radius:10px;font-size:13px;font-weight:600;display:inline-flex;align-items:center;justify-content:center;line-height:1;background:#eff6ff;color:#1d4ed8}
.buttons button::after,.message button::after{border:none}
.quotes{display:grid;gap:8px;margin-bottom:10px}
</style>
