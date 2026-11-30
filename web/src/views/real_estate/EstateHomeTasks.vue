<script setup lang="ts">
import {computed,ref,watch} from "vue";
import {useRouter} from "vue-router";
import {estateWorkspaceEnabled} from "@/api/modules/crm";
import {http} from "@/api/http";
import {useMenuStore} from "@/stores/modules/menu";
import {homeActions,visibleHomeTasks,type HomeTask} from "../../../../shared/real-estate/home-tasks";
const menus=useMenuStore(),router=useRouter();
const paths=computed(()=>new Set(menus.enabledMenus.filter(m=>m.visible && m.appCode==="real_estate").map(m=>m.routePath?.replace("/apps/real_estate/","") || "")));
const enabled=ref(false);
const rows=ref<HomeTask[]>([]),issue=ref(""),busy=ref(false);
let sequence=0;
async function load() {
  const ticket=++sequence;
  rows.value=[];issue.value="";enabled.value=false;
  if(!paths.value.size)return;
  busy.value=true;
  try {const active=await estateWorkspaceEnabled();if(ticket!==sequence)return;enabled.value=active;if(!active)return;
    const {data}=await http.get("/real-estate/home/tasks");if(ticket===sequence)rows.value=visibleHomeTasks(data.data,paths.value);}
  catch(error:any){if(ticket===sequence)issue.value=error.message || "岗位事项读取失败";}
  finally{if(ticket===sequence)busy.value=false;}
}
watch(paths,load,{immediate:true});
function open(row:HomeTask) {
  const [domain,page]=homeActions[row.kind];
  if(row.kind==="ASSIGN")void router.push({path:"/apps/real_estate/customers/pool",query:{assignmentId:row.recordId}});
  else void router.push("/apps/real_estate/"+domain+"/"+page+"/"+row.recordId);
}
</script>
<template><el-card v-if="paths.size && (enabled || issue)" shadow="never">
  <template #header><strong>房产业务待办</strong></template>
  <el-button v-if="issue" @click="load">{{issue}} · 重试</el-button>
  <span v-else-if="!rows.length">{{busy?'正在读取岗位事项…':'当前岗位暂无待办房产业务'}}</span>
  <div v-for="r in rows" :key="r.kind+r.recordId"><el-button link type="primary" @click="open(r)">{{homeActions[r.kind][2]}} · {{r.reference}}</el-button> {{r.dueAt?.replace('T',' ').slice(5,16)}}</div>
</el-card></template>
