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
  <text class="tc-label">{{label}}</text>
  <button class="choice-value" :disabled="disabled" :aria-expanded="open" @click="toggle">
    <text class="choice-text" :class="{ placeholder: !selected }">{{selected?.label || '选择'+label}}</text>
    <text class="choice-arrow">{{ open ? '▾' : '›' }}</text>
  </button>
  <view v-if="open" class="choice-list">
    <view class="choice-search">
      <input v-model="query" class="tc-input" :placeholder="'搜索'+label" confirm-type="search" @confirm="search"/>
      <button v-if="remote" class="tc-search-btn" @click="search">搜索</button>
    </view>
    <button v-for="option in matches.slice(0,limit)" :key="option.id" class="choice-row" :class="{ active: option.id === modelValue }" @click="choose(option)">
      <text class="choice-row-title">{{option.label}}</text>
      <text v-if="option.note" class="choice-note">{{option.note}}</text>
    </button>
    <text v-if="loading" class="choice-note tc-empty" role="status">正在读取{{label}}…</text>
    <text v-else-if="!matches.length" class="choice-note tc-empty">没有符合条件的{{label}}</text>
    <button v-if="matches.length>limit" class="tc-more-btn" @click="limit+=25">查看更多</button>
    <button v-else-if="hasMore" class="tc-more-btn" :disabled="loading" @click="emit('more')">载入更多</button>
  </view>
</view></template>
<style scoped>
.trade-choice{display:flex;flex-direction:column;gap:5px}
.tc-label{font-size:12.5px;font-weight:550;color:#475569}
.trade-choice button::after{border:none}
.choice-value{width:100%;height:42px;margin:0;padding:0 12px;border-radius:10px;border:1px solid #cbd5e1;background:#f8fafc;display:flex;align-items:center;justify-content:space-between;gap:8px;line-height:1}
.choice-text{font-size:14px;font-weight:600;color:#0f172a;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.choice-text.placeholder{color:#64748b;font-weight:400}
.choice-arrow{font-size:16px;color:#94a3b8;flex-shrink:0}
.choice-list{display:flex;flex-direction:column;gap:6px;border:1px solid #dbe4f0;border-radius:12px;padding:10px;background:#fff;box-shadow:0 6px 18px rgba(15,23,42,.06)}
.choice-search{display:flex;align-items:center;gap:8px}
.tc-input{flex:1;height:36px;min-height:36px;line-height:36px;padding:0 10px;border-radius:8px;background:#f1f5f9;border:1px solid #e2e8f0;font-size:13.5px;box-sizing:border-box}
.tc-search-btn{margin:0;height:36px;padding:0 12px;border-radius:8px;background:#eff6ff;color:#1d4ed8;font-size:13px;font-weight:600;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0}
.choice-row{width:100%;margin:0;padding:9px 10px;border-radius:8px;background:#f8fafc;display:flex;flex-direction:column;align-items:flex-start;justify-content:center;gap:2px;line-height:1.35;text-align:left}
.choice-row.active{background:#eff6ff;border:1px solid #bfdbfe}
.choice-row-title{font-size:13.5px;font-weight:600;color:#0f172a}
.choice-note{font-size:12px;color:#64748b}
.tc-empty{display:block;text-align:center;padding:10px 0}
.tc-more-btn{margin:4px 0 0;height:34px;border-radius:8px;background:#f1f5f9;color:#1d4ed8;font-size:12.5px;font-weight:600;display:flex;align-items:center;justify-content:center}
</style>
