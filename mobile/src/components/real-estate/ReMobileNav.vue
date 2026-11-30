<script setup lang="ts">
import AppIcon from "../ui/AppIcon.vue";
const props=defineProps<{active:string;title:string;backLabel?:string;onReturn?:()=>void}>();
function back() {
  if(props.onReturn){props.onReturn();return;}
  if(getCurrentPages().length>1)uni.navigateBack();
  else uni.switchTab({url:"/pages/index/index"});
}
function directory() {
  const pages=getCurrentPages();
  if(pages.length>1 && pages[pages.length-2].route==="pages/real-estate/directory")uni.navigateBack();
  else uni.navigateTo({url:"/pages/real-estate/directory"});
}
</script>
<template>
  <view class="ios-nav-bar estate-navbar">
    <button class="ios-nav-back-pill estate-back"  :aria-label="backLabel || '返回'" @click="back"><AppIcon name="chevron-left" :size="17"/><text>{{backLabel || "返回"}}</text></button>
    <text class="ios-nav-title">{{props.title}}</text>
    <button v-if="active!=='directory'" class="estate-all" @click="directory">全部业务</button>
    <view v-else aria-hidden="true"/>
  </view>
</template>
<style scoped>
.estate-navbar{display:grid;grid-template-columns:minmax(60px,1fr) minmax(0,2fr) minmax(60px,1fr);align-items:center;gap:6px;height:auto;min-height:48px;margin-bottom:12px}
.estate-navbar .ios-nav-title{text-align:center;font-size:16px;line-height:1.4;overflow-wrap:anywhere}
.estate-navbar button{margin:0;line-height:1.4;font-size:13px;font-weight:550;white-space:nowrap}
.estate-navbar .estate-back{justify-self:start;min-height:40px;height:auto;padding:0 10px 0 6px;color:var(--ios-text-primary);border-radius:var(--ios-radius-full)}
.estate-navbar .estate-all{display:inline-flex;align-items:center;justify-content:flex-end;justify-self:end;padding:0 3px;min-height:42px;color:var(--ios-primary-dark);background:transparent}
</style>
