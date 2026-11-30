<script setup lang="ts">
import {computed,onBeforeUnmount,ref,watch} from "vue";
import {getReOpportunityDetail,getReProject,listReOpportunities,listReProjects,type ReOpportunitySummary} from "@/api/modules/real-estate";
import {useRealEstateStore} from "@/stores/modules/real-estate";
const props=defineProps<{kind:"project"|"opportunity";modelValue?:number;placeholder?:string;clearable?:boolean}>();
const emit=defineEmits<{"update:modelValue":[id:number|undefined]}>();
const store=useRealEstateStore();
type Choice={id:number;label:string};
const customer=(o:ReOpportunitySummary):Choice=>({id:o.id,label:o.title+" ("+o.opportunityCode+")"});
const initial=computed<Choice[]>(()=>props.kind==="project"?store.projects.map(p=>({id:p.id,label:p.projectName})):store.opportunities.filter(o=>!o.summaryRestricted).map(customer));
const found=ref<Choice[]>(),selected=ref<Choice>(),busy=ref(false),issue=ref(""),query=ref(""),more=ref(false);let page=0,before:number|undefined,serial=0,selection=0;
const options=computed(()=>{const r=found.value ?? initial.value;return selected.value && selected.value.id===props.modelValue && !r.some(v=>v.id===selected.value?.id)?[selected.value,...r]:r;});
async function search(text="",append=false){const n=++serial;query.value=text;busy.value=true;issue.value="";
  if(!append){page=0;before=undefined;found.value=[];more.value=false;}
  try{
    const nextPage=page+1;let result:Choice[],size:number,cursor:number|undefined;
    if(props.kind==="project"){
      const rows=await listReProjects(false,{keyword:text.trim()||undefined,beforeId:before,size:30});size=rows.length;cursor=rows[rows.length-1]?.id;result=rows.map(p=>({id:p.id,label:p.projectName}));
    }else{const rows=await listReOpportunities({keyword:text.trim()||undefined,page:nextPage,size:30});size=rows.length;result=rows.filter(o=>!o.summaryRestricted).map(customer);}
    if(n===serial){before=cursor;page=nextPage;more.value=size===30;found.value=[...found.value??[],...result];}
  }catch(e){if(n===serial)issue.value=e instanceof Error?e.message:"读取失败";}finally{if(n===serial)busy.value=false;}
}
watch(()=>props.modelValue,async id=>{const n=++selection;selected.value=(found.value??[]).find(v=>v.id===id) || initial.value.find(v=>v.id===id);if(!id||selected.value)return;
  try{let match:Choice|undefined;if(props.kind==="project"){const p=await getReProject(id);match={id:p.id,label:p.projectName};}
    else{const o=await getReOpportunityDetail(id);if(!o.summaryRestricted)match=customer(o);}
    if(n===selection)selected.value=match;
  }catch(e){if(n===selection)issue.value=e instanceof Error?e.message:"无法读取选中的资料";}
},{immediate:true});
onBeforeUnmount(()=>{serial++;selection++;});
</script>
<template>
  <div class="trade-source-select"><el-select :model-value="modelValue" :clearable="clearable" filterable remote :remote-method="search" :loading="busy && !options.length" :placeholder="placeholder || (kind==='project'?'搜索楼盘':'搜索客户或购房机会')" @visible-change="v=>v && !busy && found===undefined && search()" @update:model-value="v=>emit('update:modelValue',v || undefined)">
    <el-option v-for="o in options" :key="o.id" :value="o.id" :label="o.label"/>
    <template #empty><p class="source-picker-empty">{{busy?'正在读取':issue?'资料暂时无法读取':kind==='project'?'没有匹配的楼盘':'没有匹配的客户或购房机会'}}</p></template>
    <template v-if="more" #footer><el-button type="primary" link :loading="busy" @click="search(query,true)">查看下一页</el-button></template>
  </el-select><small v-if="issue" role="alert">{{issue}} <button type="button" @click="search(query)">重试</button></small></div>
</template>
<style scoped>
.trade-source-select { width:100%; }
.trade-source-select small { display:block; color:var(--sb-text-secondary); }
.source-picker-empty { margin:0; padding:10px; color:var(--sb-text-secondary); text-align:center; }
</style>
