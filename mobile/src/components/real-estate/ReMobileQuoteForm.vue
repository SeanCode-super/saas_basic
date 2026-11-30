<script setup lang="ts">
import {computed,onMounted,ref} from "vue";
import ReTradeChoice from "./ReTradeChoice.vue";
import {apiGetReProject,apiGetRealEstateOpportunityDetail,apiListReProjects,apiListRealEstateOpportunities,apiTradeRoomOptions} from "../../api/real-estate";
import {mobileWorkUrl} from "../../utils/re-navigation";
import {request} from "../../utils/request";
import {saleableRoom,roomTypes} from "../../../../shared/real-estate/project";
const props=defineProps<{opportunityId?:number;projectId?:number;unitId?:number;directoryPaths?:string[]}>();
const emit=defineEmits<{saved:[any];cancel:[]}>();
const opportunities=ref<any[]>([]),projects=ref<any[]>([]),units=ref<any[]>([]);
const opportunity=ref<number>(),project=ref<any>(),unitId=ref<number>();
const discount=ref("0"),storeSubsidy=ref(""),parkingAllowance=ref(""),costBearer=ref("DEVELOPER"),expiry=ref("");
const completed=ref(false),clientSearch=ref(""),projectSearch=ref("");
function openPage(d:string,p:string){if(props.directoryPaths?.includes(d+"/"+p))uni.navigateTo({url:mobileWorkUrl(d,p)});}
const busy=ref(false),roomLoading=ref(false),error=ref("");let roomVersion=0;const moreRooms=ref(false),roomSearch=ref("");
const chosenUnit=computed(()=>units.value.find(row=>row.id===unitId.value));
const customers=computed(()=>opportunities.value.map(row=>({id:row.id,label:row.title,note:row.opportunityCode})));
const schemes=computed(()=>projects.value.map(row=>({id:row.id,label:row.projectName,note:row.city})));
const rooms=computed(()=>units.value.filter(row=>saleableRoom(row,project.value)).map(row=>({
  id:row.id,label:row.unitLabel,note:[roomTypes[row.productType]||row.productType,row.layoutText,Number(row.totalPrice).toLocaleString()+" "+row.currency].filter(Boolean).join(" · ")
})));
const total=computed(()=>Math.round((Number(chosenUnit.value?.totalPrice)-Number(discount.value || 0))*100)/100);
const currencyLabel=computed(()=>chosenUnit.value?.currency && chosenUnit.value.currency!=="CNY"?chosenUnit.value.currency:"元");
async function safe(action:()=>Promise<void>){try{error.value="";await action();}catch(e:any){error.value=e.message || "读取失败，请重试";}}
function include(rows:any[],row:any,id?:number){return row && row.id===id && !rows.some(r=>r.id===id)?[row,...rows]:rows;}
let clientQueryVersion=0,projectQueryVersion=0;
async function findClients(q:string){
  clientSearch.value=q;const version=++clientQueryVersion;
  await safe(async()=>{
    const rows=await apiListRealEstateOpportunities({keyword:q});
    if(version===clientQueryVersion)opportunities.value=include(rows.filter(row=>!row.summaryRestricted),opportunities.value.find(r=>r.id===opportunity.value),opportunity.value);
  });
}
async function findProjects(q:string){
  projectSearch.value=q;const version=++projectQueryVersion;
  await safe(async()=>{
    const rows=await apiListReProjects({keyword:q,size:50});
    if(version===projectQueryVersion)projects.value=include(rows.filter(row=>row.saleStatus==="ON_SALE"),project.value,project.value?.id);
  });
}
async function findRooms(query:string,append=false){
  if(!project.value || append && roomLoading.value)return;
  const seq=++roomVersion;roomSearch.value=query;roomLoading.value=true;
  await safe(async()=>{
    const found=await apiTradeRoomOptions(project.value.id,{keyword:query,beforeId:append?units.value[units.value.length-1]?.id:undefined,size:50});
    if(seq!==roomVersion)return;
    units.value=append?[...units.value,...found]:include(found,chosenUnit.value,unitId.value);
    moreRooms.value=found.length===50;
  });
  if(seq===roomVersion)roomLoading.value=false;
}
async function pickProject(id:number){
  project.value=projects.value.find(p=>p.id===id);unitId.value=undefined;units.value=[];moreRooms.value=false;
  await findRooms("");
}
onMounted(async()=>{
  await Promise.all([findClients(""),findProjects("")]);
  await safe(async()=>{
    if(props.opportunityId){
      const row=opportunities.value.find(o=>o.id===props.opportunityId) || await apiGetRealEstateOpportunityDetail(props.opportunityId);
      if(row.summaryRestricted)throw new Error("该机会仅开放摘要，不能为客户制单");
      opportunities.value=include(opportunities.value,row,props.opportunityId);opportunity.value=props.opportunityId;
    }
    if(props.projectId){
      const row=projects.value.find(p=>p.id===props.projectId) || await apiGetReProject(props.projectId);
      if(row.saleStatus!=="ON_SALE")throw new Error("这个项目已停止销售");
      projects.value=include(projects.value,row,props.projectId);await pickProject(props.projectId);
      if(props.unitId && !rooms.value.some(r=>r.id===props.unitId)){
        const [source]=await apiTradeRoomOptions(props.projectId,{ids:[props.unitId]});
        if(!source || !saleableRoom(source,row)) throw new Error("该房号当前不可报价，请重新选择");
        units.value=include(units.value,source,props.unitId);
      }
      unitId.value=props.unitId;
    }
  });
  completed.value=true;
});
function isMoney(value:string){return /^(0|[1-9]\d*)(\.\d{1,2})?$/.test(value || "0");}
async function save(){
  if(busy.value || !chosenUnit.value || !opportunity.value)return;
  if(![discount.value,storeSubsidy.value,parkingAllowance.value].every(isMoney) || total.value<=0){error.value="请填写非负金额，保留两位以内小数，实付须大于零";return;}
  busy.value=true;
  await safe(async()=>{
    const row=await request<any>({url:"/api/real-estate/quotes",method:"POST",silent:true,data:{
      opportunityId:opportunity.value,unitId:unitId.value,discountAmount:Number(discount.value||0),costBearer:costBearer.value,
      storeSubsidyCost:Number(storeSubsidy.value||0),benefitsJson:Number(parkingAllowance.value)>0?JSON.stringify({publicParkingAllowance:Number(parkingAllowance.value)}):undefined,
      validUntil:expiry.value?expiry.value+"T23:59:59":undefined
    }});
    emit("saved",row);
  });
  busy.value=false;
}
</script>
<template><view class="trade-form"><text class="trade-title">新建报价</text>
  <ReTradeChoice label="购房机会" :model-value="opportunity" :options="customers" remote @search="findClients" @update:model-value="v=>opportunity=v"/>
  <ReTradeChoice label="在售项目" :model-value="project?.id" :options="schemes" remote @search="findProjects" @update:model-value="pickProject"/>
  <ReTradeChoice label="可售房号" :model-value="unitId" :options="rooms" remote :has-more="moreRooms" :loading="roomLoading" :disabled="!project" @search="q=>findRooms(q)" @more="findRooms(roomSearch,true)" @update:model-value="v=>unitId=v"/>
  <view v-if="completed && !error" class="entry-hint">
    <template v-if="!customers.length"><text>{{clientSearch?'没有符合搜索条件的购房机会。':'当前没有可用于报价的客户机会。'}}</text><button v-if="!clientSearch && directoryPaths?.includes('customers/opportunities')" @click="openPage('customers','opportunities')">打开客户建档</button></template>
    <template v-if="!schemes.length"><text>{{projectSearch?'没有匹配的在售项目。':'当前没有可见的在售项目。'}}</text><button v-if="directoryPaths?.includes('projects/list')" @click="openPage('projects','list')">查看在售项目</button></template>
    <text v-if="project && !roomLoading && !rooms.length">{{roomSearch?'没有匹配这个房号条件的可售房源。':'该项目当前没有可报价的房源。'}}</text>
  </view>
  <text v-if="chosenUnit">当前售价 {{Number(chosenUnit.totalPrice).toLocaleString()}} {{chosenUnit.currency}} · 价格版本 {{chosenUnit.priceVersion}}</text>
  <label>房款优惠（{{currencyLabel}}）<input v-model="discount" type="digit" aria-label="房款优惠" placeholder="0"/></label>
  <label>门店承担的成本（{{currencyLabel}}）<input v-model="storeSubsidy" type="digit" aria-label="门店承担的成本" placeholder="0"/></label>
  <label>给客户的车位补贴（{{currencyLabel}}）<input v-model="parkingAllowance" type="digit" aria-label="给客户的车位补贴" placeholder="0"/></label>
  <view>优惠承担方 <radio-group @change="costBearer=$event.detail.value"><label><radio value="DEVELOPER" :checked="costBearer==='DEVELOPER'"/>开发商</label><label><radio value="STORE" :checked="costBearer==='STORE'"/>门店</label></radio-group></view>
  <picker mode="date" :value="expiry" @change="expiry=$event.detail.value"><view>报价有效期　{{expiry || '7 天，可更改'}}　›</view></picker>
  <text v-if="chosenUnit">客户实付房款 {{total.toLocaleString()}} {{chosenUnit.currency}}</text>
  <text v-if="error" class="trade-error" role="alert">{{error}}</text>
  <view class="trade-actions"><button :disabled="busy" @click="emit('cancel')">取消</button><button type="primary" :disabled="busy || !chosenUnit || !opportunity" @click="save">保存报价单</button></view>
</view></template>
<style scoped src="./mobile-trade-form.css"></style>
