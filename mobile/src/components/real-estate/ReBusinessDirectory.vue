<script setup lang="ts">
import { computed, ref } from "vue";
import AppIcon from "../ui/AppIcon.vue";
import { mobileWorkUrl, type reDomains } from "../../utils/re-navigation";
import { openCrm } from "../../utils/crm-navigation";

const props = defineProps<{groups: typeof reDomains; integratedPool:boolean}>();
const search = ref("");
const expanded = ref("");
const icons: Record<string,string> = {
  work:"clock", customers:"users", visits:"visit", projects:"building", matching:"search",
  onsite:"scan", contracts:"clipboard", funds:"wallet", commissions:"chart", aftersales:"chat",
  team:"users", oa:"workflow", analytics:"chart", settings:"settings"
};
const visible = computed(() => {
  const term = search.value.trim();
  return props.groups.map(group => ({
    ...group, pages: group.pages.filter(page => (group.label + page.label).includes(term))
  })).filter(group => group.pages.length);
});
function open(domain: string, leaf: string) {
  if (props.integratedPool && domain === "customers" && leaf === "pool") openCrm({tab:"demands"});
  else uni.navigateTo({url:mobileWorkUrl(domain, leaf)});
}
</script>

<template>
  <view class="estate-directory">
    <view class="directory-search"><AppIcon name="search" :size="17"/>
      <input v-model="search" class="search-input" aria-label="查找房产业务" placeholder="搜索房产业务" confirm-type="search"/>
      <button v-if="search" class="clear-search" aria-label="清空搜索" @click="search=''"><AppIcon name="close" :size="14"/></button>
    </view>
    <text v-if="!visible.length" class="directory-empty">{{ search ? "没有匹配的房产业务" : "当前岗位尚未分配房产业务" }}</text>
    <view v-for="group in visible" :key="group.key" class="directory-domain">
      <button class="domain-toggle" :aria-expanded="expanded===group.key || !!search.trim()" @click="expanded=expanded===group.key?'':group.key">
        <AppIcon :name="icons[group.key]" :size="18"/><text>{{ group.label }}</text>
        <text class="domain-count">{{ group.pages.length }} 项</text>
        <view class="domain-arrow" :class="{opened:expanded===group.key || search.trim()}"><AppIcon name="chevron-right" :size="14"/></view>
      </button>
      <view v-if="expanded===group.key || search.trim()" class="domain-items">
        <button v-for="page in group.pages" :key="page.key" class="domain-page" @click="open(group.key,page.key)">
          <text>{{ page.label }}</text><AppIcon name="chevron-right" :size="14"/>
        </button>
      </view>
    </view>
  </view>
</template>

<style scoped>
.directory-search,.domain-toggle,.domain-page,.clear-search{display:flex;align-items:center}
.directory-search{gap:8px;padding:0 12px;margin:0 0 6px;border:1px solid var(--ios-glass-border-subtle);border-radius:var(--ios-radius-sm);background:#f3f6fa;color:var(--ios-text-secondary)}
.search-input{height:44px;min-width:0;flex:1;font-size:15px}
.clear-search{margin:0;padding:0 7px;min-height:40px;background:transparent}
.domain-toggle,.domain-page{margin:0;width:100%;min-height:49px;line-height:1.45;text-align:left;background:transparent;justify-content:space-between;color:var(--ios-text-primary)}
.domain-toggle{padding:6px 2px;gap:10px;font-size:15px;font-weight:600;border-radius:0;border-bottom:1px solid #e8edf3}
.domain-toggle>.app-icon{color:var(--ios-primary)}.domain-count{margin-left:auto;font-size:12px;font-weight:400;color:var(--ios-text-secondary)}.domain-arrow{display:flex;color:#62738c}.domain-arrow.opened{transform:rotate(90deg)}
.domain-items{padding:3px 8px 5px 26px;background:#f5f8fc;border-radius:var(--ios-radius-sm)}
.domain-page{padding:6px;font-size:14px;gap:8px}.directory-empty{display:block;padding:22px 4px;text-align:center;color:var(--ios-text-secondary);font-size:14px}
</style>
