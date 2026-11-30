<script setup lang="ts">
import { ref, watch, onUnmounted } from "vue";
import { request } from "../../utils/request";
import { estateAccessDenied, estateViewScope, mobileWorkUrl } from "../../utils/re-navigation";
import { homeActions, visibleHomeTasks, type HomeTask } from "../../../../shared/real-estate/home-tasks";
const props=defineProps<{revision:number;paths:string[]}>();

const rows=ref<HomeTask[]>([]), issue=ref("");
let ticket=0, previousScope="";
async function load() {
  const call=++ticket;
  const scope = estateViewScope()+JSON.stringify(props.paths);
  if (scope !== previousScope) { rows.value=[]; previousScope=scope; }
  const current = () => call===ticket && scope===estateViewScope()+JSON.stringify(props.paths);
  issue.value="";
  try {
    const tasks=await request<HomeTask[]>({url:"/api/real-estate/home/tasks",silent:true});
    if(current()) rows.value=visibleHomeTasks(tasks,new Set(props.paths));
  } catch(error:any) {if(current()) { if(estateAccessDenied(error)) rows.value=[]; issue.value=error.message || "工作事项读取失败"; }}
}
function open(row:HomeTask) {
  const [domain,page]=homeActions[row.kind];
  const url=row.kind==="ASSIGN"?mobileWorkUrl(domain,page)+"&assignmentId="+row.recordId:
    row.kind==="VISIT"?mobileWorkUrl(domain,page)+"&completeVisit="+row.recordId:mobileWorkUrl(domain,page,row.recordId);
  uni.navigateTo({url});
}
watch(()=>[props.revision,props.paths.join("|")],load,{immediate:true});
onUnmounted(()=>{ticket++;});
</script>
<template><view v-if="rows.length || issue" class="home-tasks">
  <text class="tasks-title">房产待办</text>
  <button v-if="issue" @click="load">{{issue}} · 重试</button>
  <button v-for="row in rows" :key="row.kind+row.recordId" class="home-task" @click="open(row)">
    <text>{{homeActions[row.kind][2]}} · {{row.reference}}</text><text>{{row.dueAt?.replace('T',' ').slice(5,16)}}</text>
  </button>
</view></template>
<style scoped>.home-tasks{padding:16px;margin-bottom:16px;border-radius:var(--ios-radius-lg);background:var(--ios-glass-bg);box-shadow:var(--ios-glass-shadow)}.tasks-title{font-weight:650}.home-task{background:transparent;border-bottom:1px solid var(--ios-glass-border-subtle);display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;min-height:44px;margin:4px 0;text-align:left;font-size:14px}</style>
