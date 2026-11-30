<script setup lang="ts">
import {computed,ref,onMounted} from "vue";
import {currentReUser,workspaceNavigation,setReRoleId,mobileWorkUrl,type reDomains,type WorkspaceRole} from "../../utils/re-navigation";
import {cachedHomeDirectory} from "../../utils/re-home-data";
const warm=cachedHomeDirectory();
const roles=ref<WorkspaceRole[]>(warm?.roles ?? []),active=ref<WorkspaceRole|undefined>(warm?.active),groups=ref<typeof reDomains>(warm?.groups ?? []),error=ref("");
let sequence=0;
const options=computed(()=>[{id:0,name:"我的全部岗位"},...roles.value]);
const shortcuts=computed(()=>groups.value.filter(group=>!["work","settings"].includes(group.key)).slice(0,5).map(group=>({...group.pages[0],domain:group.key})));
async function load(){
  const ticket=++sequence;
  try{const result=await workspaceNavigation();if(ticket!==sequence)return;roles.value=result.roles;active.value=result.active;groups.value=result.groups;error.value="";}
  catch(e:any){if(ticket!==sequence)return;groups.value=[];roles.value=[];active.value=undefined;error.value=e.message || "岗位信息未能读取";}
}
function choose(e:any){const selected=options.value[Number(e.detail.value)];if(selected){setReRoleId(selected.id);void load();}}
function open(domain:string,page:string){uni.navigateTo({url:mobileWorkUrl(domain,page)});}
onMounted(load);
</script>
<template><view class="role-home"><view class="context"><text>{{ currentReUser()?.tenantName || currentReUser()?.tenantCode }}　{{ active?.department }}</text>
  <picker v-if="roles.length" :range="options" range-key="name" @change="choose"><view class="role-picker">{{active?.name || "我的全部岗位"}}　⌄</view></picker>
</view><button v-if="error" @click="load">岗位读取失败，重试</button>
<view v-if="shortcuts.length" class="role-links"><button v-for="item in shortcuts" :key="item.domain" @click="open(item.domain,item.key)">{{item.label}}</button></view></view></template>
<style scoped>
.role-home{padding:2px 0 10px}.context,.role-links{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.context{justify-content:space-between;color:#485666;font-size:14px}.role-picker,.role-links button{min-height:44px;line-height:44px}.role-links button{font-size:14px;margin:4px 0;padding:0 8px;color:#29405d;background:#eff3f7}
</style>
