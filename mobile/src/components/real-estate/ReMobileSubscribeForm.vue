<script setup lang="ts">
import {computed,onMounted,ref} from "vue";
import {operationId} from "../../api/industry";
import {apiTradeRoomOptions} from "../../api/real-estate";
import {reGet} from "../../utils/re-queues";
import {request} from "../../utils/request";
import ReTradeChoice from "./ReTradeChoice.vue";
const props=defineProps<{quote:any}>();
const emit=defineEmits<{saved:[number];cancel:[]}>();
let buyerIndex=0;
function newBuyer(){return {key:++buyerIndex,name:"",phone:"",share:"",role:buyerIndex===1?"PRIMARY":"CO_BUYER"};}
const buyers=ref([newBuyer()]),method=ref("COMMERCIAL_LOAN"),deadline=ref(""),missing=ref("");
const methods=[{id:"COMMERCIAL_LOAN",label:"商业贷款"},{id:"FULL",label:"一次性付款"},{id:"PROVIDENT_FUND",label:"公积金贷款"},{id:"COMBINED_LOAN",label:"组合贷款"}];
const roles=[{id:"PRIMARY",label:"主买受人"},{id:"CO_BUYER",label:"共有人"},{id:"AGENT",label:"委托代理人"}];
const quotes=ref<any[]>([]),units=ref<any[]>([]),parking=ref<number>(),together=ref(false);
const busy=ref(false),error=ref(""),requestKey=ref(operationId());let sent="";
const unit=computed(()=>units.value.find(u=>u.id===props.quote.unitId));
const loading=ref(true);
const mainIssue=computed(()=>{
  if(loading.value)return "";
  if(!unit.value)return "没有查到这套房的最新记录，请重新打开报价。";
  if(unit.value.externalConflictFlag || !["AVAILABLE","HELD"].includes(unit.value.unitStatus))return "当前房态不支持认购，请回到项目核对房号。";
  if(unit.value.priceVersion!==props.quote.priceVersionAtQuote || Date.parse(props.quote.validUntil)<=Date.now())return "这份报价已过期或房价已变，请重新制单。";
  return "";
});
const parkingQuotes=computed(()=>quotes.value.filter(q=>{
  const u=units.value.find(row=>row.id===q.unitId);
  return q.opportunityId===props.quote.opportunityId && q.projectId===props.quote.projectId && q.id!==props.quote.id
    && q.approvalStatus==="APPROVED" && Date.parse(q.validUntil)>Date.now() && u?.productType==="PARKING" && !u.externalConflictFlag
    && ["HELD","AVAILABLE"].includes(u.unitStatus) && u.priceVersion===q.priceVersionAtQuote;
}).map(q=>({id:q.id,label:units.value.find(u=>u.id===q.unitId).unitLabel,note:"报价 #"+q.id+" · "+Number(q.payableTotalPrice).toLocaleString()+" "+q.currency})));
onMounted(async()=>{try{
  units.value=await apiTradeRoomOptions(props.quote.projectId,{ids:[props.quote.unitId]});
  if(unit.value?.productType==="RESIDENTIAL"){
    quotes.value=await reGet("quotes",{opportunityId:props.quote.opportunityId,projectId:props.quote.projectId});
    const ids=[...new Set<number>(quotes.value.filter(q=>q.id!==props.quote.id && q.approvalStatus==="APPROVED" && Date.parse(q.validUntil)>Date.now()).map(q=>q.unitId))];
    for(let offset=0;offset<ids.length;offset+=100){
      units.value.push(...await apiTradeRoomOptions(props.quote.projectId,{ids:ids.slice(offset,offset+100)}));
    }
  }
}catch(e:any){error.value=e.message || "读取关联房号失败";}finally{loading.value=false;}});
function payload(q:any){
  return {opportunityId:q.opportunityId,unitId:q.unitId,quoteId:q.id,paymentMethod:method.value,
    buyerInfoJson:JSON.stringify(buyers.value.map(b=>({name:b.name.trim(),role:b.role,...(b.phone.trim()?{phone:b.phone.trim()}:{}),...(b.role!=="AGENT" && b.share?{sharePct:Number(b.share)}:{})}))),
    missingMaterials:missing.value.split(/[、，,\n]/).map(s=>s.trim()).filter(Boolean),signDeadline:deadline.value || undefined};
}
async function submit(){
  if(busy.value || loading.value || mainIssue.value)return;
  const valid=buyers.value.every(b=>b.name.trim() && b.name.trim().length<=100 && (!b.share || (/^\d+(\.\d{1,2})?$/.test(b.share) && Number(b.share)>0 && Number(b.share)<=100)));
  if(!valid || buyers.value.filter(b=>b.role==="PRIMARY").length!==1){error.value="请填写每名买受人姓名，并保留一名主买受人；持份可留空";return;}
  const withShares=buyers.value.filter(b=>b.role!=="AGENT" && b.share);
  if(withShares.length && (withShares.length!==buyers.value.filter(b=>b.role!=="AGENT").length || Math.round(withShares.reduce((sum,b)=>sum+Number(b.share),0)*100)!==10000)){
    error.value="填写持份时，请为每名产权人填写比例，合计为 100%";return;
  }
  const extra=together.value?quotes.value.find(q=>q.id===parking.value):undefined;
  if(together.value && !extra){error.value="请选择同客户、同项目的有效车位报价";return;}
  const signature=JSON.stringify([payload(props.quote),extra?payload(extra):null]);
  if(sent && sent!==signature)requestKey.value=operationId();sent=signature;busy.value=true;error.value="";
  try{
    const saved=extra?
      await request<any>({url:"/api/real-estate/orders/bundle",method:"POST",silent:true,data:{requestKey:requestKey.value,main:payload(props.quote),parking:payload(extra)}}):
      await request<any>({url:"/api/real-estate/orders/subscribe",method:"POST",silent:true,data:payload(props.quote)});
    emit("saved",extra?saved.mainOrderId:saved.id);
  }catch(e:any){
    error.value=e.message || "认购提交结果待核，请查看成交单后重试";
  }finally{busy.value=false;}
}
</script>
<template><view class="trade-form"><text class="trade-title">确认认购</text>
  <text>报价 #{{quote.id}} · {{unit?.unitLabel || '房号 #'+quote.unitId}} · {{Number(quote.payableTotalPrice).toLocaleString()}} {{quote.currency}}</text>
  <view v-for="(buyer,index) in buyers" :key="buyer.key" class="buyer-block">
    <text>合同主体 {{index+1}}</text>
    <label>姓名<input v-model="buyer.name" :aria-label="'买受人姓名 '+(index+1)" placeholder="合同上的姓名" maxlength="100"/></label>
    <picker :range="roles" range-key="label" @change="buyer.role=roles[Number($event.detail.value)].id"><view>身份　{{roles.find(r=>r.id===buyer.role)?.label}}　›</view></picker>
    <label>电话（选填）<input v-model="buyer.phone" type="text" placeholder="联系电话" maxlength="40"/></label>
    <label v-if="buyer.role!=='AGENT'">持份比例（% 选填）<input v-model="buyer.share" type="digit" placeholder="以合同约定为准"/></label>
    <button v-if="buyers.length>1" @click="buyers.splice(index,1)">移除这名合同主体</button>
  </view>
  <button @click="buyers.push(newBuyer())">添加共有人或代理人</button>
  <picker :range="methods" range-key="label" @change="method=methods[Number($event.detail.value)].id"><view>付款方式　{{methods.find(m=>m.id===method)?.label}}　›</view></picker>
  <picker mode="date" :value="deadline" @change="deadline=$event.detail.value"><view>签约截止　{{deadline || '选择日期（选填）'}}　›</view></picker>
  <label>待补材料<input v-model="missing" placeholder="选填，多项用顿号分开"/></label>
  <label v-if="unit?.productType==='RESIDENTIAL'"><switch :checked="together" @change="together=Boolean($event.detail.value)"/>同时认购车位</label>
  <template v-if="together"><ReTradeChoice label="车位报价" :model-value="parking" :options="parkingQuotes" @update:model-value="v=>parking=v"/>
    <text v-if="!parkingQuotes.length" class="trade-note">请先为同一客户在本项目保存并获批一份车位报价。</text></template>
  <text v-if="mainIssue" class="trade-error" role="alert">{{mainIssue}}</text><text v-if="error" class="trade-error" role="alert">{{error}}</text>
  <view class="trade-actions"><button :disabled="busy" @click="emit('cancel')">返回报价</button>
    <button type="primary" :disabled="busy || loading || !!mainIssue || (together && !parking)" @click="submit">{{together?'确认住宅和车位认购':'确认生成认购单'}}</button></view>
</view></template>
<style scoped src="./mobile-trade-form.css"></style>
