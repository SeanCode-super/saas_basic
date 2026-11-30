<script setup lang="ts">
import {onBeforeUnmount, ref, watch} from "vue";
import {listReQuotes, type ReQuoteRow} from "@/api/modules/real-estate";
const props=defineProps<{modelValue:boolean;projectId?:number;opportunityId?:number;projectName:(id:number)=>string;opportunityName:(id:number)=>string;canQuote:boolean}>();
const emit=defineEmits<{"update:modelValue":[value:boolean];select:[quote:ReQuoteRow];create:[]}>();
const rows=ref<ReQuoteRow[]>([]),busy=ref(false),issue=ref(""),hasMore=ref(false);
let request:AbortController|undefined;
async function load(append=false){
  request?.abort();const current=new AbortController();request=current;busy.value=true;issue.value="";
  if(!append){rows.value=[];hasMore.value=false;}
  try{
    const found=await listReQuotes(props.projectId,props.opportunityId,undefined,{size:21,subscribable:true,
      beforeId:append?rows.value[rows.value.length-1]?.id:undefined,signal:current.signal});
    if(current.signal.aborted)return;
    rows.value=[...rows.value,...found.slice(0,20)];hasMore.value=found.length>20;
  }catch(e){if(!current.signal.aborted)issue.value=e instanceof Error?e.message:"报价暂时无法读取";}
  finally{if(!current.signal.aborted)busy.value=false;}
}
function choose(row:ReQuoteRow){emit("update:modelValue",false);emit("select",row);}
watch(()=>[props.modelValue,props.projectId,props.opportunityId],()=>{if(props.modelValue)void load();else request?.abort();});
onBeforeUnmount(()=>request?.abort());
</script>
<template>
  <el-dialog :model-value="modelValue" title="选择认购报价" width="min(680px, 94vw)" align-center @update:model-value="emit('update:modelValue',$event)">
    <p class="source-state" v-if="busy && !rows.length" role="status">正在读取可认购报价…</p>
    <p class="source-state" v-if="issue" role="alert">{{issue}} <el-button link type="primary" @click="load(!!rows.length)">重试</el-button></p>
    <p class="source-state" v-else-if="!busy && !rows.length">当前范围没有可认购报价。报价通过审批、仍在有效期内，且房号可以认购时会列在这里。</p>
    <ul v-if="rows.length" class="quote-sources"><li v-for="row in rows" :key="row.id">
      <div><strong>{{opportunityName(row.opportunityId)}}</strong><span>{{projectName(row.projectId)}} · {{row.unitLabel || '房号 #'+row.unitId}}</span>
      <small>报价 #{{row.id}} · {{row.currency}} {{Number(row.payableTotalPrice).toLocaleString('zh-CN')}} · 有效至 {{row.validUntil.replace('T',' ')}}</small></div>
      <el-button type="primary" plain @click="choose(row)">按此报价认购</el-button>
    </li></ul>
    <el-button v-if="hasMore" :loading="busy" @click="load(true)">继续查看报价</el-button>
    <template #footer><el-button @click="emit('update:modelValue',false)">关闭</el-button><el-button v-if="canQuote" type="primary" plain @click="emit('create')">去报价</el-button></template>
  </el-dialog>
</template>
<style scoped>
.source-state { color:var(--sb-text-secondary); line-height:1.6; }
.quote-sources { margin:0; padding:0; max-height:52vh; overflow-y:auto; list-style:none; }
.quote-sources li { display:flex; justify-content:space-between; align-items:center; gap:12px; padding:12px 0; border-bottom:1px solid var(--sb-border-color); }
.quote-sources strong,.quote-sources span,.quote-sources small { display:block; }
.quote-sources span,.quote-sources small { margin-top:4px; color:var(--sb-text-secondary); }
</style>
