<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { listReOrders, type ReOrderRow } from "@/api/modules/real-estate";

const props=defineProps<{modelValue?:number; options:ReOrderRow[]; projectId?:number; scope?:"active"|"agency"|"cancelled"}>();
const emit=defineEmits<{ "update:modelValue":[id:number]; select:[order:ReOrderRow] }>();
const matches=ref<ReOrderRow[]>();
const picked=ref<ReOrderRow>();
const prefix=ref("");
const busy=ref(false);
const failure=ref("");
const pageSize=100;
const hasMore=ref(false);
let request=0;
const current=computed(()=>matches.value ?? props.options);
const canLoadMore=computed(()=>matches.value ? hasMore.value : props.options.length>=pageSize);
const choices=computed(()=>{
  const rows=new Map(current.value.map(row=>[row.id,row]));
  const selected=picked.value?.id===props.modelValue ? picked.value : props.options.find(row=>row.id===props.modelValue);
  if(selected)rows.set(selected.id,selected);
  return [...rows.values()].filter(row=>{
    if(props.scope==="agency")return row.saleMode==="AGENCY";
    if(props.scope==="active")return row.orderStatus!=="CANCELLED";
    return props.scope!=="cancelled" || row.orderStatus==="CANCELLED";
  });
});
function reset(){
  ++request;matches.value=undefined;prefix.value="";busy.value=false;failure.value="";
}
watch(()=>props.projectId,()=>{reset();picked.value=undefined;});
async function read(term:string,append=false){
  const version=++request;
  const needle=term.trim();
  const beforeId=append ? [...current.value].sort((a,b)=>b.id-a.id).slice(0,matches.value ? undefined:pageSize).at(-1)?.id : undefined;
  const previous=append ? current.value : [];
  prefix.value=needle;busy.value=true;failure.value="";
  if(!append)matches.value=[];
  try {
    const rows=await listReOrders(props.projectId,undefined,{orderNo:needle || undefined,beforeId,size:pageSize});
    if(version===request){
      matches.value=[...new Map([...previous,...rows].map(row=>[row.id,row])).values()];
      hasMore.value=rows.length===pageSize;
    }
  } catch(e:any){
    if(version===request)failure.value=e?.response?.data?.message || "成交单未能读取";
  } finally {if(version===request)busy.value=false;}
}
function search(value:string){ if(value.trim())void read(value); else reset(); }
function choose(id:number){
  const row=choices.value.find(order=>order.id===id);
  if(row){picked.value=row;emit("select",row);emit("update:modelValue",id);}
}
</script>

<template>
  <el-select :model-value="modelValue" filterable remote remote-show-suffix :remote-method="search" :loading="busy"
    placeholder="输入成交单号查找" no-data-text="没有符合条件的成交单" @update:model-value="choose" @visible-change="open=>{if(!open)reset()}">
    <el-option v-for="o in choices" :key="o.id" :value="o.id" :label="o.orderNo+(o.unitLabel?' · '+o.unitLabel:'')"/>
    <template v-if="canLoadMore || failure" #footer>
      <span v-if="failure" role="alert">{{ failure }} </span>
      <el-button link type="primary" :disabled="busy" @click.stop="read(prefix,!failure)">{{failure?'重新查询':'载入较早的成交单'}}</el-button>
    </template>
  </el-select>
</template>
