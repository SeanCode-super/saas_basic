<script setup lang="ts">
import { estateReadState } from "../../utils/re-read-state";
import { estateAccessDenied } from "../../utils/re-navigation";
import { useEstatePageAccess } from "../../utils/re-page-access";
import ReAccessNotice from "../../components/real-estate/ReAccessNotice.vue";
import {computed,onBeforeUnmount,ref} from "vue";
import {onLoad} from "@dcloudio/uni-app";
import ReMobileNav from "../../components/real-estate/ReMobileNav.vue";
import ReMobileQuoteForm from "../../components/real-estate/ReMobileQuoteForm.vue";
import ReMobileSubscribeForm from "../../components/real-estate/ReMobileSubscribeForm.vue";
import ReMobileWorkForm from "../../components/real-estate/ReMobileWorkForm.vue";
import ReMobileOrphanClaim from "../../components/real-estate/ReMobileOrphanClaim.vue";
import ReBuyerDocuments from "../../components/real-estate/ReBuyerDocuments.vue";
import {loadReDirectory,hasReAction,mobileWorkUrl} from "../../utils/re-navigation";
import {formatField,reGet} from "../../utils/re-queues";
import {apiApproveReQuote,apiConfirmReAgencyHold,apiConfirmReSigning,apiUpdateReMortgageStage,
 apiGetRealEstateOpportunityDetail,apiGetReProject,apiTradeRoomOptions} from "../../api/real-estate";
type Tab="orders"|"holds"|"quotes"|"orphan";
const sections: {key:Tab;title:string;domain:string;page:string;source:string}[]=[
 {key:"quotes",title:"报价单",domain:"contracts",page:"quotes",source:"quotes"},
 {key:"orders",title:"认购与签约",domain:"contracts",page:"orders",source:"orders"},
 {key:"holds",title:"锁房回执",domain:"onsite",page:"holds",source:"holds"},
 {key:"orphan",title:"外部成交认领",domain:"contracts",page:"claims",source:"orphan-deals"}
];
const statuses:Record<string,string>={APPROVED:"已获批",PENDING_APPROVAL:"待经理核价",REJECTED:"已驳回",SUBSCRIBED:"已认购",SIGNED:"已签约",SIGN_PENDING:"待签约",PENDING_CONFIRMATION:"等案场回执",CONFIRMED:"已确认",UNCLAIMED:"待认领",CLAIM_PENDING:"待核准",CANCELLED:"已撤销",BREACHED:"已违约"};
const claimStatuses:Record<string,string>={UNCLAIMED:"待认领",CLAIM_PENDING:"待核准",REJECTED:"已退回，可补证重领",APPROVED:"已核准"};
const paymentNames:Record<string,string>={FULL:"一次性付款",COMMERCIAL_LOAN:"商业贷款",PROVIDENT_FUND:"公积金贷款",COMBINED_LOAN:"组合贷款",MORTGAGE:"按揭贷款"};
const visible=ref<typeof sections>([]),tab=ref<Tab>("orders"),rows=ref<any[]>([]),busy=ref(false),acting=ref(false),issue=ref("");
const linked=ref<number>(),project=ref<number>(),opp=ref<number>(),room=ref<number>(),editor=ref(false),subscribe=ref<any>();
const detail=ref<any>(),evidence=ref(""),holdDecision=ref<boolean>();
const names=ref<{opportunity?:string;project?:string;unit?:string}>({}),bundle=ref<any>();
let generation=0,viewGeneration=0,directoryVersion=0,requested="",requestedDomain="",requestedLeaf="",intent="",ready=false;
const orderPage=ref("orders"),paths=ref<string[]>([]),approvedOnly=ref(false);
const shownRows=computed(()=>approvedOnly.value && tab.value==="quotes"?rows.value.filter(validQuote):rows.value);
const filtered=computed(()=>!!linked.value || !!project.value || !!opp.value || approvedOnly.value);
function startSubscription(){uni.navigateTo({url:mobileWorkUrl("contracts","quotes")+"&intent=subscribe"});}
function openLedger(d:string,p:string,id?:number){if(paths.value.includes(d+"/"+p))uni.navigateTo({url:mobileWorkUrl(d,p,id)});}

const active=computed(()=>sections.find(s=>s.key===tab.value)!);
const pretty=(n:any,currency="CNY")=>n==null?"待核对":Number(n).toLocaleString("zh-CN")+" "+currency;
function status(row:any){const raw=row.approvalStatus||row.orderStatus||row.requestStatus||row.claimStatus;return (tab.value==="orphan"?claimStatuses:statuses)[raw]||formatField(raw);}
function heading(row:any){if(tab.value==="orders")return row.orderNo;if(tab.value==="orphan")return row.externalDealRef+" · "+row.unitLabel;return (tab.value==="quotes"?"报价 #":"锁房单 #")+row.id;}
function validQuote(row:any){return row.approvalStatus==="APPROVED" && Date.parse(row.validUntil)>Date.now();}
function closeDetail(){++viewGeneration;detail.value=undefined;bundle.value=undefined;names.value={};holdDecision.value=undefined;subscribe.value=undefined;evidence.value="";}
const tradeState=estateReadState(), rowsReady=tradeState.ready;
async function read(keepOpenId?:number){
  const seq=++generation;busy.value=true;issue.value="";
  const view=tradeState.begin(tab.value,linked.value,project.value,opp.value);
  if(view.changed)rows.value=[];
  try{
    const data=await reGet<any[]>(active.value.source,{recordId:linked.value,projectId:project.value,
      opportunityId:tab.value==="quotes" || tab.value==="holds"?opp.value:undefined});
    if(seq!==generation || !view.current())return;
    rows.value=data;view.confirm();
    const selected=rows.value.find(row=>row.id===(linked.value || keepOpenId));
    if(selected)await expand(selected);
    else if(tab.value==="orphan")closeDetail();
    if(linked.value && !rows.value.length)issue.value="未找到此单据，可能已移交或当前岗位无权查看";
  }catch(e:any){if(seq===generation && view.current()){if(estateAccessDenied(e)){rows.value=[];closeDetail();rowsReady.value=false;}issue.value=e.message || "读取单据失败";}}
  finally{if(seq===generation)busy.value=false;}
}
async function init(){
  const current=++directoryVersion;
  try{
    const directory=await loadReDirectory();
    if(current!==directoryVersion)return;
    paths.value=directory.flatMap(d=>d.pages.map(p=>d.key+"/"+p.key));
    const accessible=(domain:string,leaf:string)=>directory.some(d=>d.key===domain && d.pages.some(p=>p.key===leaf));
    if(requestedDomain && requestedLeaf && !accessible(requestedDomain,requestedLeaf)){issue.value="当前岗位没有这个业务页面的权限";return;}
    orderPage.value=accessible("contracts","orders")?"orders":"buyers";
    visible.value=sections.filter(s=>accessible(s.domain,s.key==="orders"?orderPage.value:s.page));
    if(!visible.value.length || requested && !visible.value.some(s=>s.key===requested)){issue.value="当前岗位没有这个业务页面的权限";return;}
    tab.value=(requested || visible.value[0].key) as Tab;ready=true;
    approvedOnly.value=intent==="subscribe" && tab.value==="quotes";
    if(intent==="quote" && tab.value==="quotes" && hasReAction("trade"))editor.value=true;
    await read();
  }catch(e:any){if(current===directoryVersion)issue.value=e.message || "未能读取岗位权限";}
}
function roleChanged(){
  ++generation;ready=false;busy.value=false;editor.value=false;rows.value=[];visible.value=[];
  closeDetail();void init();
}
onBeforeUnmount(()=>{++generation;++viewGeneration;++directoryVersion;});
onLoad((p)=>{requested=String(p?.tab||"");requestedDomain=String(p?.domain||"");requestedLeaf=String(p?.page||"");linked.value=Number(p?.recordId)||undefined;project.value=Number(p?.projectId)||undefined;opp.value=Number(p?.opportunityId)||undefined;room.value=Number(p?.unitId)||undefined;intent=String(p?.intent || "");});
const {state: estateAccess, check: retryAccess} = useEstatePageAccess("trade", firstOpen => {
  if (!ready) void init();
  else if(firstOpen)roleChanged();
  else if(tab.value==="orphan")void read(detail.value?.id);
  else if (!editor.value && !subscribe.value && !detail.value) void read();
});
function change(next:Tab){const to=sections.find(s=>s.key===next)!;uni.redirectTo({url:mobileWorkUrl(to.domain,next==="orders"?orderPage.value:to.page)});}
function documentLink(next:Tab,id:number){const to=sections.find(s=>s.key===next)!;uni.redirectTo({url:mobileWorkUrl(to.domain,next==="orders"?orderPage.value:to.page,id)});}
async function expand(row:any){
  closeDetail();const seq=viewGeneration;detail.value=row;issue.value="";
  const [o,p,u,b]=await Promise.allSettled([
    row.opportunityId?apiGetRealEstateOpportunityDetail(row.opportunityId):undefined,
    row.projectId?apiGetReProject(row.projectId):undefined,
    row.projectId && row.unitId?apiTradeRoomOptions(row.projectId,{ids:[row.unitId]}):undefined,
    tab.value==="orders"?reGet<any>("orders/"+row.id+"/bundle"):undefined
  ]);
  if(seq!==viewGeneration)return;
  names.value={opportunity:o.status==="fulfilled"?o.value?.title:undefined,project:p.status==="fulfilled"?p.value?.projectName:undefined,
    unit:u.status==="fulfilled"?u.value?.find((r:any)=>r.id===row.unitId)?.unitLabel:row.unitLabel};
  if(b.status==="fulfilled")bundle.value=b.value;
}
async function action(fn:()=>Promise<unknown>,message:string){
  if(acting.value)return;acting.value=true;issue.value="";
  try{await fn();uni.showToast({title:message,icon:"success"});closeDetail();await read();}
  catch(e:any){issue.value=e.message || "未能办理，请核对后重试";}finally{acting.value=false;}
}
async function sign(row:any){
  const ok=await uni.showModal({title:"确认签约",content:"请核对合同 "+row.orderNo+" 已完成签署。"});
  if(ok.confirm)await action(()=>apiConfirmReSigning(row.id),"已登记签约");
}
async function decideQuote(row:any,yes:boolean){
  const ok=await uni.showModal({title:yes?"核准这份报价":"退回这份报价",content:"客户实付 "+pretty(row.payableTotalPrice,row.currency)});
  if(ok.confirm)await action(()=>apiApproveReQuote(row.id,yes),yes?"报价已核准":"报价已退回");
}
async function mortgage(row:any){
  const stages=[["SUBMITTED","已交银行"],["BANK_APPROVED","已批贷"],["MORTGAGE_REGISTERED","已办抵押登记"],["BANK_DISBURSED","已放款"],["REJECTED","银行拒绝"]];
  const res=await uni.showActionSheet({itemList:stages.map(i=>i[1])}).catch(()=>null);
  if(res && stages[res.tapIndex])await action(()=>apiUpdateReMortgageStage(row.id,stages[res.tapIndex][0]),"按揭进度已更新");
}
const buyerNames=computed(()=>{try{return JSON.parse(detail.value?.buyerInfoJson || "[]").map((p:any)=>p.name).filter(Boolean).join("、");}catch{return "";}});
function savedQuote(row:any){uni.showToast({title:row.approvalStatus==="APPROVED"?"报价已生效":"已提交核价",icon:"none"});documentLink("quotes",row.id);}
</script>
<template><ReAccessNotice v-if="estateAccess !== 'allowed'" :state="estateAccess" @retry="retryAccess"/>
  <view v-else class="estate-page trade-page"><ReMobileNav active="trade" title="交易办理"/>
  <view v-if="visible.length" class="trade-menu"><button v-for="s in visible" :key="s.key" :class="{selected:tab===s.key}" @click="change(s.key)">{{s.title}}</button></view>
  <text v-if="issue" class="trade-error" role="alert">{{issue}}</text><button v-if="issue && !acting" @click="ready?read():init()">重新读取</button>
  <template v-if="visible.some(s=>s.key===tab)">
    <ReMobileQuoteForm v-if="editor" :opportunity-id="opp" :project-id="project" :unit-id="room" :directory-paths="paths" @saved="savedQuote" @cancel="editor=false"/>
    <ReMobileSubscribeForm v-else-if="subscribe" :quote="subscribe" @cancel="subscribe=undefined" @saved="id=>documentLink('orders',id)"/>
    <template v-else>
      <view class="trade-header"><text>{{active.title}}</text><button v-if="tab==='quotes' && hasReAction('trade')" type="primary" @click="editor=true">新建报价</button><button v-if="tab==='orders' && paths.includes('contracts/quotes') && hasReAction('trade')" type="primary" @click="startSubscription">从有效报价办理认购</button></view>
      <ReMobileWorkForm v-if="tab==='orphan'" page-key="contracts/claims" :directory-paths="paths" @saved="read"/>
      <button v-if="tab==='holds' && paths.includes('projects/inventory')" @click="openLedger('projects','inventory')">选择可售房号申请锁房</button>
      <text v-if="approvedOnly" class="muted">当前只显示已获批且仍在有效期内的报价。</text>
      <button v-if="filtered" @click="change(tab)">查看本队列全部单据</button>
      <text v-if="busy && !rowsReady" class="estate-load-hint">正在读取{{active.title}}…</text><text v-else-if="rowsReady && !shownRows.length && !issue" class="trade-page-empty">{{approvedOnly?"暂无可用于认购的有效报价。可先新建报价。":filtered?"筛选条件下没有单据。":"当前可见范围内尚无"+active.title+"。"}}</text>
      <view v-for="row in shownRows" :key="row.id" class="trade-card"><view class="card-head"><text class="document-number">{{heading(row)}}</text><text>{{status(row)}}</text></view>
        <text v-if="tab==='quotes'">客户实付 {{pretty(row.payableTotalPrice,row.currency)}} · 有效至 {{formatField(row.validUntil)}}</text>
        <text v-if="tab==='orders'">{{pretty(row.agreedTotalPrice,row.currency)}} · {{paymentNames[row.paymentMethod]||row.paymentMethod}}</text>
        <text v-if="tab==='holds'">申请锁定至 {{formatField(row.requestedUntil)}}</text>
        <text v-if="tab==='orphan'">成交金额 {{pretty(row.dealAmount,row.currency)}}</text>
        <button v-if="detail?.id!==row.id" @click="expand(row)">查看单据并办理</button>
        <view v-else class="trade-detail">
          <text v-if="row.opportunityId">客户机会　{{names.opportunity || '机会 #'+row.opportunityId}}</text>
          <text v-if="row.projectId">楼盘　{{names.project || '项目 #'+row.projectId}}</text>
          <text v-if="row.unitId">房号　{{names.unit || '房号 #'+row.unitId}}</text>
          <template v-if="tab==='quotes'"><text>房款优惠 {{pretty(row.discountAmount,row.currency)}} · 价格版本 {{row.priceVersionAtQuote}}</text>
            <button v-if="validQuote(row) && hasReAction('trade')" type="primary" @click="subscribe=row">用此报价办理认购</button>
            <view v-if="row.approvalStatus==='PENDING_APPROVAL' && hasReAction('team')" class="trade-actions"><button :disabled="acting" @click="decideQuote(row,true)">核准报价</button><button :disabled="acting" @click="decideQuote(row,false)">退回报价</button></view>
          </template>
          <template v-if="tab==='orders'"><text v-if="buyerNames">合同主体　{{buyerNames}}</text>
            <template v-if="bundle"><text>住宅和车位组合 · 凭证 #{{bundle.id}}</text><button @click="documentLink('orders',row.id===bundle.mainOrderId?bundle.parkingOrderId:bundle.mainOrderId)">查看组合内另一张认购单</button></template>
            <button v-if="hasReAction('trade') && ['SUBSCRIBED','SIGN_PENDING'].includes(row.orderStatus)" type="primary" :disabled="acting" @click="sign(row)">确认签约</button>
            <button v-if="row.orderStatus==='SIGNED' && (hasReAction('service') || hasReAction('trade'))" :disabled="acting" @click="mortgage(row)">更新按揭进度</button>
            <button v-if="paths.includes('contracts/changes')" @click="openLedger('contracts','changes',row.id)">办理合同变更、换退或违约</button>
            <ReBuyerDocuments :order-id="row.id"/>
          </template>
          <template v-if="tab==='holds'"><text v-if="row.confirmEvidence">案场依据　{{row.confirmEvidence}}</text>
            <view v-if="row.requestStatus==='PENDING_CONFIRMATION' && hasReAction('unit')">
              <view class="trade-actions"><button @click="holdDecision=true">登记案场确认</button><button @click="holdDecision=false">登记驳回</button></view>
              <template v-if="holdDecision!==undefined"><textarea v-model="evidence" maxlength="256" placeholder="填写真实回执号、经办人或案场书面意见"/>
               <button :disabled="acting || !evidence.trim()" type="primary" @click="action(()=>apiConfirmReAgencyHold(row.id,holdDecision!,evidence.trim()),'回执已登记')">提交{{holdDecision?'确认':'驳回'}}回执</button></template></view>
          </template>
          <ReMobileOrphanClaim v-if="tab==='orphan'" :key="row.id+row.claimStatus" :deal="row" :initial-opportunity-id="opp" @saved="read(row.id)"/>
          <button v-if="!linked" @click="closeDetail">收起详情</button>
        </view></view>
    </template>
  </template>
</view></template>
<style scoped>
.trade-menu,.trade-actions,.trade-header,.card-head{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.trade-header,.card-head{justify-content:space-between}
.trade-header{margin:14px 0 10px;font-size:18px;font-weight:750;color:#0f172a}
.trade-page{padding-bottom:calc(80px + env(safe-area-inset-bottom))}
.trade-page button{margin:0;height:38px;min-height:38px;padding:0 14px;border-radius:10px;font-size:13.5px;font-weight:600;display:inline-flex;align-items:center;justify-content:center;line-height:1;background:#eff6ff;color:#1d4ed8}
.trade-page button[type="primary"]{background:linear-gradient(135deg,#2563eb,#1d4ed8);color:#fff}
.trade-page button::after{border:none}
.trade-menu button{height:36px;border-radius:9px;background:transparent;color:#64748b;font-weight:500}
.trade-menu .selected{background:#fff;color:#1d4ed8;font-weight:700;box-shadow:0 2px 6px rgba(15,23,42,.06)}
.trade-page-empty{display:block;width:100%;box-sizing:border-box;text-align:center;padding:28px 16px;background:rgba(255,255,255,.92);border:1px solid #e7edf5;border-radius:16px;color:#64748b;font-size:13.5px;margin-top:12px}
.trade-card,.trade-detail{display:grid;gap:8px}
.trade-card{padding:14px;margin:10px 0;background:#fff;border:1px solid #e7edf5;border-radius:16px;box-shadow:0 4px 12px rgba(15,23,42,.03)}
.trade-detail{padding-top:10px;border-top:1px solid #f1f5f9}
.trade-detail textarea{box-sizing:border-box;width:100%;border:1px solid #cbd5e1;border-radius:10px;padding:10px;min-height:80px;margin:8px 0;background:#f8fafc}
.trade-error{display:block;color:#dc2626;font-size:13px}
.muted{color:#64748b;font-size:12.5px}
.card-head text{color:#334155;font-size:13px}
.document-number{font-weight:700;color:#0f172a !important;font-size:15px !important}
</style>
