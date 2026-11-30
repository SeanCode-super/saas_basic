<script setup lang="ts">
import { computed } from "vue";
interface PolicySource { id:number; scope:string; policyKey:string; validFrom:string; content:string|Record<string,unknown>; store?:number; project?:number }
const props=defineProps<{snapshot?:string|PolicySource[]|null}>();
const sources=computed<PolicySource[]|null>(()=>{
  if(!props.snapshot) return null;
  if(Array.isArray(props.snapshot)) return props.snapshot;
  try {const saved=JSON.parse(props.snapshot);return Array.isArray(saved)?saved:null;} catch {return null;}
});
const scopeNames:Record<string,string>={HEADQUARTERS:"集团",CITY_REGION:"区域",STORE:"门店",PROJECT:"项目"};
function value(row:PolicySource){
  if(row.policyKey!=="FILING_PROTECTION_DAYS") return typeof row.content==="string"?row.content:JSON.stringify(row.content);
  try {const saved=typeof row.content==="string"?JSON.parse(row.content):row.content;return "报备保护 "+saved.days+" 天";} catch {return "请核对原政策记录";}
}
</script>
<template>
  <section class="policy-evidence" aria-label="结算时生效的政策">
    <h3>结算时生效的政策</h3>
    <p v-if="!sources">该历史凭证未保存政策依据。</p>
    <p v-else-if="sources.length===0">结算当期没有适用于该批业务的已发布政策。</p>
    <ul v-else><li v-for="row in sources" :key="row.id+'-'+row.store+'-'+row.project">
      {{scopeNames[row.scope] || row.scope}}政策 #{{row.id}} · {{row.validFrom}} 生效 · {{value(row)}}
      <span v-if="row.store"> · 门店 #{{row.store}}</span><span v-if="row.project"> · 项目 #{{row.project}}</span>
    </li></ul>
  </section>
</template>
<style scoped>
.policy-evidence { padding: 8px 16px; } .policy-evidence h3 { margin: 0 0 8px; font-size: 15px; } .policy-evidence p { margin: 0; } .policy-evidence li {margin-bottom:5px;}
</style>
