<script setup lang="ts">
import {computed,ref,watch} from "vue";
export interface Choice { id:number; label:string; note?:string }
const props=defineProps<{label:string;modelValue?:number;options:Choice[];disabled?:boolean;remote?:boolean;hasMore?:boolean;loading?:boolean}>();
const emit=defineEmits<{"update:modelValue":[number];search:[string];more:[]}>();
const open=ref(false),query=ref(""),applied=ref(""),limit=ref(25);
const selected=computed(()=>props.options.find(option=>option.id===props.modelValue));
const matches=computed(()=>{
  const term=query.value.trim();
  if (!term || (props.remote && term===applied.value)) return props.options;
  return props.options.filter(option=>[option.label,option.note].join(" ").includes(term));
});
function choose(option:Choice){emit("update:modelValue",option.id);open.value=false;query.value="";}
function search(){limit.value=25;applied.value=query.value.trim();if(props.remote)emit("search",applied.value);}
function toggle(){open.value=!open.value;if(open.value && props.remote && !query.value && applied.value)search();}
watch(()=>props.disabled,disabled=>{if(disabled)open.value=false;});
</script>
<template><view class="trade-choice">
  <text>{{label}}</text>
  <button class="choice-value" :disabled="disabled" :aria-expanded="open" @click="toggle">{{selected?.label || '选择'+label}}　›</button>
  <view v-if="open" class="choice-list">
    <view class="choice-search"><input v-model="query" :placeholder="'查找'+label" confirm-type="search" @confirm="search"/>
      <button v-if="remote" @click="search">查找</button></view>
    <button v-for="option in matches.slice(0,limit)" :key="option.id" class="choice-row" @click="choose(option)">
      <text>{{option.label}}</text><text v-if="option.note" class="choice-note">{{option.note}}</text>
    </button>
    <text v-if="loading" class="choice-note" role="status">正在读取{{label}}…</text>
    <text v-else-if="!matches.length" class="choice-note">没有符合条件的{{label}}</text>
    <button v-if="matches.length>limit" @click="limit+=25">查看更多</button>
    <button v-else-if="hasMore" :disabled="loading" @click="emit('more')">载入更多房号</button>
  </view>
</view></template>
<style scoped>
.trade-choice,.choice-list{display:grid;gap:6px}.choice-list{border:1px solid #d5dee7;border-radius:6px;padding:8px;background:#fff}.trade-choice button{margin:0;font-size:15px;min-height:44px;line-height:1.4;padding:8px 12px;text-align:left}.choice-value{color:#174b83;background:#eef4fa}.choice-row{display:flex;flex-direction:column;justify-content:center;background:white;border-bottom:1px solid #e4e9ef}.choice-note{font-size:13px;color:#485970}.choice-search{display:flex;align-items:center;gap:8px}.choice-search input{height:44px;min-width:80px;flex:1;border-bottom:1px solid #9ba9b9}.choice-search button{flex:none}
</style>
