<script setup lang="ts">
import {computed,reactive,watch} from "vue";
import {useRouter} from "vue-router";
import {ElMessage} from "element-plus";
import {listReNotifications,markReNotificationRead} from "@/api/modules/real-estate";
import {useMenuStore} from "@/stores/modules/menu";
import {createInboxPager,initialInboxState,reminderDate,reminderDestination,type Reminder,type ReminderDestination} from "../../../../shared/real-estate/notifications";

const props=defineProps<{recordId?:number;revision?:number}>();
const emit=defineEmits<{read:[]}>();
const menu=useMenuStore();
const router=useRouter();
const paths=computed(()=>new Set(menu.enabledMenus.filter(item=>item.visible && item.appCode==="real_estate").map(item=>item.routePath?.replace("/apps/real_estate/","") || "")));
const state=reactive(initialInboxState());
const inbox=createInboxPager(state,listReNotifications,markReNotificationRead);
watch(()=>[props.recordId,props.revision,state.unread],()=>void inbox.load(props.recordId),{immediate:true});
const entries=computed(()=>state.rows.map(row=>({row,destination:reminderDestination(row.target,paths.value)})));
function open(destination:ReminderDestination) {
  const path="/apps/real_estate/"+destination.domain+"/"+destination.page+(destination.recordId?"/"+destination.recordId:"");
  void router.push({path,query:destination.query});
}
async function mark(row:Reminder) {
  if(await inbox.markRead(row,props.recordId)){emit("read");ElMessage.success("已标为已读");}
}
</script>
<template>
  <el-card class="re-inbox" shadow="never">
    <template #header><div class="inbox-head">
      <strong>{{recordId ? '提醒详情' : '我的提醒'}}</strong>
      <div class="inbox-tools"><label v-if="!recordId" class="unread-filter"><input v-model="state.unread" type="checkbox">只看未读</label><el-button size="small" :disabled="state.busy" @click="inbox.load(recordId)">刷新</el-button></div>
    </div></template>
    <el-alert v-if="state.error" :title="state.error" type="error" :closable="false"><el-button link type="primary" @click="inbox.load(recordId)">重新读取</el-button></el-alert>
    <p v-else-if="!entries.length" class="inbox-empty" role="status">{{state.busy ? '正在读取提醒…' : recordId ? '找不到这条提醒，或当前账号无权查看。' : state.unread ? '没有未读提醒' : '还没有收到提醒'}}</p>
    <article v-for="{row,destination} in entries" :key="row.id" class="inbox-row">
      <div class="inbox-title"><strong>{{row.title}}</strong><span class="status" :class="{unread:!row.readFlag}">{{row.readFlag?'已读':'未读'}}</span></div>
      <p v-if="destination && row.target" class="inbox-reference">{{row.target.kind==='OPPORTUNITY'?'客户编号 ':''}}{{row.target.reference}}</p>
      <p v-if="row.sanitizedBody" class="inbox-body">{{row.sanitizedBody}}</p>
      <div class="inbox-meta"><time :datetime="row.sentAt || row.createdAt">{{reminderDate(row)}}</time><span v-if="!destination"> · 提醒 #{{row.id}}</span></div>
      <div v-if="destination || !row.readFlag" class="inbox-actions">
        <el-button v-if="destination" link type="primary" @click="open(destination)">{{destination.label}}</el-button>
        <el-button v-if="!row.readFlag" link :disabled="state.marking.includes(row.id)" @click="mark(row)">标为已读</el-button>
      </div>
    </article>
    <el-button v-if="state.more" :loading="state.busy" @click="inbox.load(recordId,true)">更多提醒</el-button>
  </el-card>
</template>
<style scoped>
.re-inbox{margin-bottom:12px}.inbox-head,.inbox-tools,.inbox-title,.inbox-actions{display:flex;align-items:center;gap:12px;flex-wrap:wrap}.inbox-head,.inbox-title{justify-content:space-between}.inbox-tools{gap:8px}.unread-filter{display:inline-flex;align-items:center;gap:6px;min-height:32px;cursor:pointer}.unread-filter input{width:16px;height:16px;accent-color:var(--el-color-primary);cursor:pointer}.inbox-row{padding:14px 0;border-bottom:1px solid var(--el-border-color-lighter)}.inbox-row:first-of-type{padding-top:0}.inbox-row:last-of-type{border-bottom:0}.status,.inbox-meta,.inbox-empty{font-size:13px;color:var(--el-text-color-secondary)}.unread{color:var(--el-color-primary)}.inbox-reference{font-size:14px;margin:6px 0;overflow-wrap:anywhere}.inbox-body{font-size:14px;color:var(--el-text-color-regular);margin:4px 0}.inbox-meta{margin-top:5px}.inbox-actions{margin-top:4px}.inbox-actions .el-button{margin-left:0;min-height:30px}.inbox-empty{padding:12px 0}
</style>
