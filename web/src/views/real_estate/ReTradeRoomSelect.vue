<script setup lang="ts">
import {computed,onBeforeUnmount,ref,watch} from "vue";
import {listReProjectUnits,readReProjectInventory} from "@/api/modules/real-estate";
import {roomPriceLabel} from "../../../../shared/real-estate/project-inventory";
const props=defineProps<{modelValue?:number;projectId?:number;linkedHold?:boolean}>();
const emit=defineEmits<{"update:modelValue":[id:number|undefined]}>();
type Choice={id:number;label:string};
const rows=ref<Choice[]>([]),pinned=ref<Choice>(),keyword=ref(""),cursor=ref<number>(),busy=ref(false),issue=ref("");
const choices=computed(()=>pinned.value && !rows.value.some(u=>u.id===pinned.value?.id)?[pinned.value,...rows.value]:rows.value);
let request:AbortController|undefined,identity=0;
async function refresh(search="",append=false){
  if(!append && busy.value && keyword.value===search)return;
  request?.abort();const pid=props.projectId;keyword.value=search;
  if(!append){rows.value=[];cursor.value=undefined;}
  if(!pid)return;
  const current=new AbortController();request=current;busy.value=true;issue.value="";
  try{
    const result=await readReProjectInventory(pid,{keyword:search.trim()||undefined,beforeId:append?cursor.value:undefined,size:30,saleableOnly:true},current.signal);
    if(current.signal.aborted)return;
    rows.value=[...rows.value,...result.items.map(u=>({id:u.id,label:u.unitLabel+" · "+roomPriceLabel(u)}))];
    cursor.value=result.hasMore ? result.nextBeforeId ?? undefined : undefined;
  }catch(e){if(!current.signal.aborted)issue.value=e instanceof Error?e.message:"房表读取失败";}
  finally{if(!current.signal.aborted)busy.value=false;}
}
watch(()=>[props.projectId,props.modelValue] as const,async([pid,id],previous)=>{
  const revision=++identity;pinned.value=undefined;
  if(pid!==previous?.[0]){request?.abort();keyword.value="";cursor.value=undefined;rows.value=[];issue.value="";busy.value=false;if(pid)void refresh();}
  if(!pid||!id||rows.value.some(u=>u.id===id))return;
  try{const [room]=await listReProjectUnits(pid,undefined,id);if(revision!==identity)return;
    if(room?.id===id && !room.externalConflictFlag && (room.unitStatus==="AVAILABLE" || (props.linkedHold && room.unitStatus==="HELD")))
      pinned.value={id,label:room.unitLabel+" · "+roomPriceLabel({totalPrice:room.totalPrice,currency:room.currency || "CNY"})};
    else {emit("update:modelValue",undefined);issue.value="所选房号已不可办理，请重新选房。";}
  }catch(e){if(revision===identity)issue.value=e instanceof Error?e.message:"房号暂时无法读取";}
},{immediate:true});
function select(id:number|undefined){pinned.value=choices.value.find(r=>r.id===id);emit("update:modelValue",id);}
onBeforeUnmount(()=>{identity++;request?.abort();});
</script>
<template>
  <div class="trade-room-select">
    <el-select :model-value="modelValue" :disabled="!projectId" clearable filterable remote :remote-method="refresh" :loading="busy && !rows.length" loading-text="正在读取房号" :placeholder="projectId?'搜索楼栋或房号':'先选楼盘'" @update:model-value="select">
      <el-option v-for="u in choices" :key="u.id" :label="u.label" :value="u.id"/>
      <template #empty><p class="room-picker-empty">{{busy?'正在读取房号':issue?'房表暂时无法读取':'未查到可售房号'}}</p></template>
      <template v-if="cursor" #footer><el-button :loading="busy" link type="primary" @click="refresh(keyword,true)">查看更多可售房号</el-button></template>
    </el-select>
    <small v-if="issue" role="alert">{{issue}} <button type="button" @click="refresh(keyword)">重试</button></small>
  </div>
</template>
<style scoped>
.trade-room-select { width:100%; }
.trade-room-select small { display:block; color:var(--sb-text-secondary); }
.trade-room-select button { cursor:pointer; }
.room-picker-empty { margin:0; padding:10px; color:var(--sb-text-secondary); text-align:center; }
</style>
