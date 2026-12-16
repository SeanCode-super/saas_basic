<script setup lang="ts">
import {computed,reactive,ref,watch} from "vue";
import {hasReAction,mobileWorkUrl} from "../../utils/re-navigation";
import {reGet,rePost,type WorkRow} from "../../utils/re-queues";
import {request} from "../../utils/request";
import {localWorkDate} from "../../../../shared/real-estate/calendar";

const props=defineProps<{pageKey:string; selected?:WorkRow; directoryPaths?:string[]}>();
const emit=defineEmits<{(event:"saved"):void}>();
type Input={key:string;label:string;type?:"number"|"signed"|"date"|"select"|"month"|"multi"|"textarea";source?:string;choices?:Record<string,string>;optional?:boolean;when?:[string,string]};
type Form={label:string;path:string;permission:string;inputs:Input[];method?:"PUT";defaults?:Record<string,unknown>};
const title:Input={key:"title",label:"事项名称"},due:Input={key:"dueDate",label:"完成日期",type:"date"},
  amount:Input={key:"amount",label:"金额（元）",type:"number"},date:Input={key:"date",label:"业务日期",type:"date"},
  month:Input={key:"month",label:"月份",type:"month"},staff:Input={key:"ownerUserId",label:"经办同事",type:"select",source:"team/members"},
  customer:Input={key:"opportunityId",label:"购房机会",type:"select",source:"opportunities"},
  project:Input={key:"projectId",label:"项目",type:"select",source:"projects"},order:Input={key:"orderId",label:"成交单",type:"select",source:"orders"};
const target:Form={label:"设置个人目标",path:"team/targets",method:"PUT",permission:"team",inputs:[staff,month,{key:"signedUnits",label:"目标套数",type:"number"},{key:"signedAmount",label:"目标签约额（元）",type:"number"}]};
const notice:Input[]=[title,{key:"body",label:"内容",type:"textarea"},due,{key:"recipients",label:"接收同事",type:"multi",source:"team/members"}];
const finance:Input[]=[order,{key:"reference",label:"业务凭证号"},{key:"counterparty",label:"收付对象"},amount,date,{key:"evidence",label:"凭据或单据依据",type:"textarea"}];
const oa:Input[]=[title,project,amount];
const tasks=computed<Form[]>(()=>{
  const key=props.pageKey;
  const forms:Record<string,Form[]> = {
    "team/coaching":[{label:"指派陪访或辅导",path:"team/coaching",permission:"team",inputs:[staff,{...customer,optional:true},title,due]}],
    "analytics/targets":[target],"team/roster":[target],
    "matching/waitlist":[{label:"登记购房计划",path:"home-plans",permission:"followup",inputs:[customer,{key:"kind",label:"计划类型",type:"select",choices:{WAITLIST:"候补",REPLACEMENT:"置换"}},title,due,{key:"oldHomeFundsDate",label:"旧房款预计到账日",type:"date",when:["kind","REPLACEMENT"]},{key:"holdRequestId",label:"本次已生效锁房",type:"select",source:"holds",when:["kind","REPLACEMENT"],optional:true},{key:"timelineEvidence",label:"预计到账依据",when:["kind","REPLACEMENT"]}]}],
    "oa/notices":[{label:"发布公告",path:"staff-notices",permission:"oa_review",inputs:notice,defaults:{kind:"NOTICE"}}],
    "oa/training":[{label:"安排培训",path:"staff-notices",permission:"oa_review",inputs:notice,defaults:{kind:"TRAINING"}}],
    "oa/expenses":[{label:"申请报销",path:"oa-items",permission:"oa",inputs:oa,defaults:{oaKind:"EXPENSE_REIMBURSE"}}],
    "oa/purchasing":[{label:"申请采购",path:"oa-items",permission:"oa",inputs:oa,defaults:{oaKind:"PURCHASE"}},{label:"申请用印",path:"oa-items",permission:"oa",inputs:[title,{...project,optional:true}],defaults:{oaKind:"SEAL_USE"}}],
    "contracts/claims":[{label:"登记外部成交",path:"orphan-deals",permission:"unit",inputs:[project,{key:"externalDealRef",label:"外部成交凭据号"},{key:"buyerMaskedName",label:"脱敏买方称谓",optional:true},{key:"unitLabel",label:"成交房号"},{key:"dealAmount",label:"成交金额（元）",type:"number"}]}],
    "commissions/schemes":[{label:"新建分佣方案",path:"commission-schemes",permission:"commission_rules",defaults:{productType:"ANY",developerSplitPct:30,visitSplitPct:30,closerSplitPct:40},inputs:[project,{key:"schemeName",label:"方案名称"},{key:"productType",label:"适用产品",type:"select",choices:{ANY:"全部产品",RESIDENTIAL:"住宅",PARKING:"车位",SHOP:"商铺",APARTMENT:"公寓",OFFICE:"写字楼"}},{key:"commissionRatePct",label:"佣金费率（%）",type:"number"},{key:"developerSplitPct",label:"获客人比例（%）",type:"number"},{key:"visitSplitPct",label:"带看人比例（%）",type:"number"},{key:"closerSplitPct",label:"成交人比例（%）",type:"number"},{key:"collectionTriggerPct",label:"收款达多少比例后计提（%）",type:"number",optional:true}]}],
    "commissions/adjustments":[{label:"登记跨期调账",path:"commissions/adjust-cross-period",permission:"commission_adjust",inputs:[{key:"originalLedgerId",label:"原佣金明细",type:"select",source:"commissions/ledgers"},{key:"deltaAmount",label:"调账金额（增加填正、扣减填负）",type:"signed"},{...month,key:"settlementMonth",label:"入账月份"},{key:"reason",label:"调账依据",type:"textarea"}]}],
    "funds/receipts":[{label:"登记收款凭证",path:"receipts",permission:"cashier",inputs:[order,{key:"receiptKind",label:"收款性质",type:"select",choices:{HOUSING_CASH:"自销房款",AGENCY_SERVICE_FEE:"代理服务费",DEVELOPER_ESCROW:"购房人付给开发商（备案）"}},{key:"scheduleId",label:"对应付款期次",source:"schedules",type:"select",optional:true},amount,{key:"voucherNo",label:"银行流水或凭证号"},{key:"settlementChannel",label:"收款渠道",type:"select",choices:{BANK:"银行转账",CASH:"现金"}},{key:"payerName",label:"实际付款人",optional:true},{key:"payerAccountRef",label:"账户尾号或渠道代号",optional:true}]}],
    "funds/invoices":[{label:"登记开票或退款",path:"finance/documents",permission:"cashier",inputs:[...finance,{key:"kind",label:"事项",type:"select",choices:{INVOICE:"开票",REFUND:"退款"}},{key:"sourceReceiptId",label:"退款关联实收",type:"select",source:"receipts",when:["kind","REFUND"]},{key:"refundRoute",label:"退款路径",type:"select",choices:{ORIGINAL:"原路退回",AUTHORIZED:"按书面授权退至指定账户"},when:["kind","REFUND"]},{key:"recipientAccountRef",label:"收款渠道代号或尾号",optional:true,when:["kind","REFUND"]},{key:"authorizationRef",label:"书面授权凭据",when:["refundRoute","AUTHORIZED"]}]}],
    "funds/partners":[{label:"登记往来凭证",path:"finance/documents",permission:"cashier",inputs:[...finance,{key:"kind",label:"往来类型",type:"select",choices:{AGENCY_RECEIVABLE:"代理费应收",PARTNER_PAYABLE:"合作方应付",OFFSET:"非现金抵扣"}}]}],
    "funds/expenses":[{label:"登记月度费用预算",path:"finance/budgets",method:"PUT",permission:"cash_review",inputs:[project,month,amount]}]
  };
  const directExpense:Form={label:"登记项目直接费用",path:"expenses",permission:"oa",inputs:[project,{key:"expenseCategory",label:"费用类别"},{...date,key:"expenseDate",label:"发生日期"},amount,{key:"description",label:"费用说明及凭据",type:"textarea"}]};
  forms["funds/expenses"].unshift(directExpense);
  forms["oa/expenses"].push(directExpense);
  if(key==="funds/accounts")forms[key]=forms["funds/receipts"];
  if(key==="commissions/adjustments")forms[key].push({label:"登记退佣冲回",path:"commissions/clawback",permission:"commission_adjust",inputs:[order,{...month,key:"settlementMonth",label:"入账月份"},{key:"reason",label:"冲回原委和依据",type:"textarea"}]});
  if(key.startsWith("aftersales/")){
    const types:Record<string,string>={handover:"DEED_TRANSFER",delivery:"HANDOVER",tickets:"COMPLAINT"};
    const kind=types[key.split("/")[1]];
    if(kind)forms[key]=[{label:"创建售后工单",path:"after-sales/tickets",permission:"service",inputs:[order,title,{key:"commitmentText",label:"办理要求与承诺",type:"textarea"}],defaults:{ticketType:kind}}];
  }
  return (forms[key] || []).filter(f=>hasReAction(f.permission));
});
const active=ref<Form>(),values=reactive<Record<string,any>>({}),options=reactive<Record<string,{id:any;label:string}[]>>({}),issue=ref(""),busy=ref(false);
const sourceRows=reactive<Record<string,WorkRow[]>>({});
const visibleInputs=computed(()=>active.value?.inputs.filter(f=>(!f.when || values[f.when[0]]===f.when[1]) && (f.key!=="scheduleId" || values.receiptKind!=="AGENCY_SERVICE_FEE") && (f.key!=="authorizationRef" || values.kind==="REFUND")) || []);
function labelFor(input:Input){
  const currency=sourceRows.orders?.find(r=>r.id===values.orderId)?.currency;
  return currency && currency!=="CNY" && /（元）/.test(input.label)?input.label.replace("（元）","（"+currency+"）"):input.label;
}
function list(input:Input){
  if(input.source==="orders" && active.value?.path==="commissions/clawback")return (sourceRows.orders||[]).filter(o=>["CANCELLED","BREACHED"].includes(o.orderStatus)).map(o=>({id:o.id,label:o.orderNo}));
  if(input.source==="holds")return (sourceRows.holds || []).filter(r=>r.opportunityId===values.opportunityId && r.requestStatus==="CONFIRMED").map(r=>({id:r.id,label:String(r.unitLabel || r.unitId)+" · "+r.expiresAt}));
  if(input.source==="schedules")return (sourceRows.orders?.find(r=>r.id===values.orderId)?.paymentSchedules || []).filter((p:WorkRow)=>p.status!=="PAID").map((p:WorkRow)=>({id:p.id,label:"第 "+p.phaseNo+" 期 · "+p.dueAmount+" 元"}));
  if(input.key==="receiptKind" && values.orderId){
    const o=sourceRows.orders?.find(r=>r.id===values.orderId);
    if(o?.saleMode){const agency=o.saleMode==="AGENCY";return Object.entries(input.choices||{}).filter(([key])=>agency?key!=="HOUSING_CASH":key==="HOUSING_CASH").map(([id,label])=>({id,label}));}
  }
  if(input.choices)return Object.entries(input.choices).map(([id,label])=>({id,label}));
  return options[input.source || ""] || [];
}
const reading=ref(false),opened=ref(""),searchTerm=ref(""),optionCount=ref(30),lastProjectQuery=ref(""),moreProjects=ref(false),projectReading=ref(false);
let projectVersion=0;
async function getProjects(append=false){
  const round=++projectVersion,query=searchTerm.value.trim(),last=sourceRows.projects?.[sourceRows.projects.length-1];projectReading.value=true;
  try{const list=await reGet<WorkRow[]>("projects",{keyword:query || undefined,beforeId:append?last?.id:undefined,size:50});if(round!==projectVersion)return;
    lastProjectQuery.value=query;moreProjects.value=list.length===50;
    sourceRows.projects=append?[...sourceRows.projects,...list]:list;options.projects=sourceRows.projects.map(r=>({id:r.id,label:r.projectName}));
  }catch(e:any){if(round===projectVersion)issue.value=e.message||"项目读取失败";}finally{if(round===projectVersion)projectReading.value=false;}
}
function openChoices(f:Input){if(opened.value===f.key){opened.value="";return;}opened.value=f.key;searchTerm.value="";optionCount.value=30;if(f.source==="projects" && lastProjectQuery.value)void getProjects();}
function shownChoices(f:Input){const term=searchTerm.value.trim();return list(f).filter(r=>!term || r.label.includes(term));}
function choose(f:Input,choice:{id:string|number;label:string}){values[f.key]=choice.id;opened.value="";}

let editorVersion=0,receiptsVersion=0;
const upstream:Record<string,[string,string,string]>={projects:["projects","list","查看项目台账"],opportunities:["customers","opportunities","查看客户机会"],orders:["contracts","orders","查看认购与签约"],receipts:["funds","receipts","查看收款凭证"],"commissions/ledgers":["commissions","payments","查看佣金计提"]};
function upstreamAllowed(source?:string){const to=source && upstream[source];return to && props.directoryPaths?.includes(to[0]+"/"+to[1])?to:undefined;}
function openSource(source?:string){const to=upstreamAllowed(source);if(to)uni.navigateTo({url:mobileWorkUrl(to[0],to[1])+(source==="projects"?"&view=archive":"")});}
function choiceLabel(f:Input){if(values[f.key]!==undefined)return list(f).find(x=>x.id===values[f.key])?.label || "请选择";return "请选择";}
function emptyChoice(f:Input){if(!f.source || reading.value || list(f).length || issue.value)return "";
  if(f.source==="receipts")return values.orderId?"这张成交单尚无可关联的实收凭证。":"先选成交单，再选择原收款凭证。";
  if(f.source==="schedules")return values.orderId?"没有待收款期次，可留空。":"先选择成交单。";
  if(f.source==="holds")return values.opportunityId?"这个机会暂无已生效锁房。":"先选择购房机会。";
  return "当前可办理范围内没有"+f.label+"。";
}
async function open(form:Form){
  const version=++editorVersion;opened.value="";searchTerm.value="";lastProjectQuery.value="";moreProjects.value=false;reading.value=true;Object.keys(options).forEach(k=>delete options[k]);Object.keys(sourceRows).forEach(k=>delete sourceRows[k]);
  active.value=form;issue.value="";Object.keys(values).forEach(k=>delete values[k]);Object.assign(values,form.defaults);
  for(const input of form.inputs){
    if(input.type==="date" && !input.when)values[input.key]=localWorkDate();
    if(input.type==="month")values[input.key]=localWorkDate().slice(0,7);
    if(input.type==="multi")values[input.key]=[];
  }
  try{
    await Promise.all([...new Set(form.inputs.map(f=>f.source).filter((x):x is string=>!!x && !["receipts","schedules"].includes(x)))].map(async source=>{
      const data=await reGet<WorkRow[]>(source,source==="opportunities"?{page:1,size:100}:source==="projects"?{size:50}:undefined);
      if(source==="projects" && version===editorVersion)moreProjects.value=data.length===50;
      if(version!==editorVersion || active.value?.label!==form.label)return;
      sourceRows[source]=data;
      options[source]=data.map(r=>({id:r.id,label:String(r.label || r.title || r.projectName || r.orderNo || (source==="commissions/ledgers"?"明细 #"+r.id+" · "+r.commissionAmount+" "+r.currency+" · "+r.settlementMonth:r.id))}));
    }));
    if(version===editorVersion && props.selected?.orderId && options.orders?.some(r=>r.id===props.selected?.orderId))values.orderId=props.selected.orderId;
  }catch(e:any){if(version===editorVersion)issue.value=e.message || "读取可选对象失败";}finally{if(version===editorVersion)reading.value=false;}
}
watch(()=>values.orderId,async orderId=>{
  const version=++receiptsVersion;options.receipts=[];delete values.receiptKind;delete values.sourceReceiptId;delete values.scheduleId;
  if(!orderId || !active.value?.inputs.some(i=>i.source==="receipts"))return;
  try{
    const data=await reGet<{rows:WorkRow[]}>("work-pages/funds/receipts",{owner:orderId,pageNo:1,size:100});
    if(version===receiptsVersion && orderId===values.orderId)options.receipts=data.rows.filter(r=>r.kind!=="DEVELOPER_ESCROW" && (r.refundable==null || Number(r.refundable)>0)).map(r=>({id:r.id,label:r.voucher+" · "+r.amount+" "+(r.currency||"CNY")+(r.refundable!=null?" · 可退 "+r.refundable:"")}));
  }catch(e:any){if(version===receiptsVersion)issue.value=e.message || "读取原收款凭证失败";}
});
function checked(f:Input,event:any){values[f.key]=event.detail.value.map(Number);}
async function save(){
  const form=active.value;if(!form || busy.value)return;
  const body:Record<string,any>={...form.defaults};
  for(const f of visibleInputs.value){
    const val=values[f.key];
    if(val===undefined || val===null || typeof val==="string" && !val.trim() || Array.isArray(val) && !val.length){
      if(f.optional)continue;issue.value="请填写"+f.label;return;
    }
    body[f.key]=f.type==="number" || f.type==="signed"?Number(val):val;
    if(f.type==="signed" && (!Number.isFinite(body[f.key]) || body[f.key]===0)){issue.value=f.label+"须为有效的非零金额";return;}
    if(f.type==="number" && (!Number.isFinite(body[f.key]) || body[f.key]<0)){issue.value=f.label+"须是有效的非负数";return;}
  }
  if(("amount" in body && body.amount<=0) || ("dealAmount" in body && body.dealAmount<=0)){issue.value="金额须大于零";return;}
  if(body.kind==="REFUND" && body.refundRoute==="AUTHORIZED" && !body.recipientAccountRef?.trim()){issue.value="授权退款须填写收款账户标识";return;}
  if(form.path==="commission-schemes" && (Math.abs(body.developerSplitPct+body.visitSplitPct+body.closerSplitPct-100)>0.00001 || body.commissionRatePct<=0 || body.commissionRatePct>100)){issue.value="角色分配比例之和须为 100%，佣金费率须大于零且不超过 100%";return;}
  if(body.kind==="REFUND" && !body.sourceReceiptId){issue.value="请选择退款对应的实收凭证";return;}
  busy.value=true;issue.value="";
  try{
    if(form.method==="PUT")await request({url:"/api/real-estate/"+form.path,method:"PUT",data:body,silent:true});
    else await rePost(form.path,body);
    active.value=undefined;uni.showToast({title:"已保存",icon:"success"});emit("saved");
  }catch(e:any){issue.value=e.message || "保存失败，已保留填写内容";}finally{busy.value=false;}
}
</script>
<template><view class="work-forms"><button v-if="!active" v-for="form in tasks" :key="form.label" @click="open(form)">{{form.label}}</button>
  <view v-if="active" class="editor"><text class="title">{{active.label}}</text>
    <text v-if="reading" class="source-note" role="status">正在读取可办理的业务单据…</text>
    <view v-for="f in visibleInputs" :key="f.key" class="field">
      <text>{{labelFor(f)}}{{f.optional?'（选填）':''}}</text>
      <template v-if="f.type==='select'"><button class="choice" :aria-label="f.label" :aria-expanded="opened===f.key" :disabled="reading || (!list(f).length && f.source!=='projects')" @click="openChoices(f)">{{choiceLabel(f)}}　›</button>
        <view v-if="opened===f.key" class="option-list">
          <view v-if="f.source==='projects' || list(f).length>15" class="option-search"><input v-model="searchTerm" :aria-label="'查找'+f.label" :placeholder="'查找'+f.label" confirm-type="search" @confirm="f.source==='projects' && getProjects()"/><button v-if="f.source==='projects'" @click="getProjects()">查找</button></view>
          <button v-for="o in shownChoices(f).slice(0,optionCount)" :key="o.id" class="form-option" @click="choose(f,o)">{{o.label}}</button>
          <text v-if="!shownChoices(f).length" class="source-note">{{projectReading?'正在查询…':'没有匹配选项'}}</text>
          <button v-if="shownChoices(f).length>optionCount" @click="optionCount+=30">显示更多选项</button><button v-else-if="f.source==='projects' && moreProjects && searchTerm.trim()===lastProjectQuery" :disabled="projectReading" @click="getProjects(true)">加载更多项目</button>
        </view>
      </template>
      <checkbox-group v-else-if="f.type==='multi'" @change="checked(f,$event)"><label v-for="o in list(f)" :key="o.id"><checkbox :value="String(o.id)"/>{{o.label}}</label></checkbox-group>
      <picker v-else-if="f.type==='date' || f.type==='month'" mode="date" :fields="f.type==='month'?'month':'day'" :value="values[f.key]" @change="values[f.key]=$event.detail.value"><view class="choice">{{values[f.key] || "选择日期"}}</view></picker>
      <textarea v-else-if="f.type==='textarea'" v-model="values[f.key]" maxlength="4000" auto-height/>
      <input v-else v-model="values[f.key]" :aria-label="labelFor(f)" :type="f.type==='number'?'digit':'text'"/>
      <view v-if="emptyChoice(f)" class="source-note">{{emptyChoice(f)}}<button v-if="upstreamAllowed(f.source)" @click="openSource(f.source)">{{upstreamAllowed(f.source)?.[2]}}</button></view>
    </view>
    <text v-if="issue" class="error">{{issue}}</text><view class="buttons"><button :disabled="busy" @click="active=undefined;editorVersion++">取消</button><button type="primary" :loading="busy" :disabled="busy" @click="save">确认保存</button></view>
  </view></view></template>
<style scoped>
.work-forms>button{width:100%;height:42px;min-height:42px;margin:8px 0;border-radius:12px;background:linear-gradient(135deg,#2563eb,#1d4ed8);color:#fff;font-size:14px;font-weight:600;display:flex;align-items:center;justify-content:center;line-height:1;box-shadow:0 4px 12px rgba(37,99,235,.2)}.work-forms>button::after{border:none}.editor{margin:12px 0;padding:16px;background:#fff;border:1px solid #e7edf5;border-radius:16px}.title{display:block;font-size:18px;font-weight:650;margin-bottom:10px}.field{display:grid;gap:5px;margin:12px 0}.field label{display:inline-block;padding:6px}.field input,.field textarea,.choice{background:white;padding:10px;border:1px solid #c1ccd4;border-radius:6px}.field textarea{box-sizing:border-box;width:100%;min-height:70px}.buttons{display:flex;gap:10px}.buttons button{margin:4px 0;min-height:44px}.option-list{display:grid;gap:4px;border-left:2px solid var(--ios-primary);padding:4px 8px}.field button.choice,.form-option,.option-list button{margin:0;text-align:left;min-height:44px;line-height:1.45;font-size:15px;padding:10px}.option-search{display:flex;align-items:center;gap:5px}.option-search input{flex:1}.option-search button{flex:none}.form-option{background:white}.field input{box-sizing:border-box;height:44px;width:100%}.source-note{font-size:13px;color:var(--ios-text-secondary)}.source-note button{display:inline-block;min-height:44px;color:var(--ios-primary-dark)}.error{color:#a92920}
</style>
