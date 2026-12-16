<script setup lang="ts">
import {computed,onMounted,onUnmounted,reactive,ref,watch} from "vue";
import {apiListReNotifications} from "../../api/real-estate";
import {request} from "../../utils/request";
import {estateViewScope,loadReDirectory,mobileWorkUrl} from "../../utils/re-navigation";
import {createInboxPager,initialInboxState,reminderDate,reminderDestination,type Reminder,type ReminderDestination} from "../../../../shared/real-estate/notifications";

const props=defineProps<{recordId?:number;revision?:number;directoryPaths?:string[]}>();
const emit=defineEmits<{read:[]}>();
const state=reactive(initialInboxState());
const paths=ref<Set<string>>(new Set());
const inbox=createInboxPager(state,apiListReNotifications,id=>request({url:"/api/real-estate/notifications/"+id+"/read",method:"POST"}));
let generation=0;
async function reload() {
  const call=++generation;
  paths.value=new Set();
  const pageLoad=inbox.load(props.recordId,false,estateViewScope());
  if(props.directoryPaths)paths.value=new Set(props.directoryPaths);
  else {
    try {
      const groups=await loadReDirectory();
      if(call===generation)paths.value=new Set(groups.flatMap(g=>g.pages.map(p=>g.key+"/"+p.key)));
    } catch { /* A role directory is required before offering a destination. */ }
  }
  await pageLoad;
}
watch(()=>[props.recordId,props.revision,props.directoryPaths],reload,{immediate:true});
onMounted(()=>uni.$on("re-workspace-role-change",reload));
onUnmounted(()=>{generation++;uni.$off("re-workspace-role-change",reload);});
const entries=computed(()=>state.rows.map(row=>({row,destination:reminderDestination(row.target,paths.value,row)})));
function changeFilter(e:{detail:{value:boolean}}){state.unread=e.detail.value;void inbox.load(props.recordId,false,estateViewScope());}
async function mark(row:Reminder){if(await inbox.markRead(row,props.recordId)){emit("read");uni.showToast({title:"已标为已读",icon:"success"});}}
function open(link:ReminderDestination){
  let url=mobileWorkUrl(link.domain,link.page,link.recordId);
  for(const [key,value] of Object.entries(link.query || {}))url+="&"+encodeURIComponent(key)+"="+encodeURIComponent(value);
  uni.navigateTo({url});
}
</script>
<template><view class="mobile-inbox">
  <view class="inbox-head"><text class="heading">{{recordId?'提醒详情':'我的提醒'}}</text><label v-if="!recordId" class="filter"><switch :checked="state.unread" aria-label="只看未读" color="#2754a3" @change="changeFilter"/>只看未读</label></view>
  <view v-if="state.error" class="notice" role="alert"><text>{{state.error}}</text><button @click="reload">重新读取</button></view>
  <text v-else-if="!entries.length" class="notice">{{state.busy && !state.loaded?'正在读取提醒…':recordId?'找不到这条提醒，或当前账号无权查看。':state.unread?'没有未读提醒':'还没有收到提醒'}}</text>
  <view v-for="{row,destination} in entries" :key="row.id" class="inbox-row">
    <view class="inbox-title"><text>{{row.title}}</text><text class="status" :class="{unread:!row.readFlag}">{{row.readFlag?'已读':'未读'}}</text></view>
    <text v-if="destination && row.target" class="reference">{{row.target.kind==='OPPORTUNITY'?'客户编号 ':''}}{{row.target.reference}}</text>
    <text v-if="row.sanitizedBody" class="body">{{row.sanitizedBody}}</text>
    <text class="date">{{reminderDate(row)}}{{destination?'':' · 提醒 #'+row.id}}</text>
    <view class="actions"><button v-if="destination" class="go" @click="open(destination)">{{destination.label}}</button><button v-if="!row.readFlag" :disabled="state.marking.includes(row.id)" @click="mark(row)">标为已读</button></view>
  </view>
  <button v-if="state.more" :disabled="state.busy" @click="inbox.load(recordId,true)">更多提醒</button>
</view></template>
<style scoped>
.mobile-inbox{padding:16px;background:#fff;border:1px solid #e2e7ef;border-radius:8px;margin:14px 0}.inbox-head,.inbox-title,.filter,.actions{display:flex;align-items:center;gap:8px}.inbox-head,.inbox-title{justify-content:space-between}.heading,.inbox-title{font-weight:650}.heading{font-size:17px}.filter,.date,.status{font-size:13px;color:#4f5d70}.filter switch{transform:scale(.8);margin-right:-3px}.inbox-row{padding:14px 0 8px;border-top:1px solid #e1e7ee}.inbox-head{padding-bottom:12px}.inbox-title{font-size:16px}.unread,.actions .go{color:#205397}.reference,.body,.date,.notice{display:block;margin-top:5px;line-height:1.5}.reference{font-size:14px;overflow-wrap:anywhere}.body,.notice{font-size:14px;color:#465566}.actions{flex-wrap:wrap}.actions button,.notice button{margin:2px 0 0;padding:0 10px;min-height:44px;line-height:44px;font-size:15px;background:transparent;color:#465566}.actions button:after,.notice button:after{border:0}
</style>
