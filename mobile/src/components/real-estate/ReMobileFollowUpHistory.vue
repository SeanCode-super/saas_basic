<script setup lang="ts">
import { onBeforeUnmount, ref, shallowRef, watch } from "vue";
import { apiPageReFollowUps } from "../../api/real-estate";
import { type FollowUpEntry,createFollowUpHistory, followUpChannel, followUpDetails, followUpTime, newFollowUpHistoryState } from "../../../../shared/real-estate/follow-up-history";

const props = defineProps<{ opportunityId: number; revision?: number }>();
const state = shallowRef(newFollowUpHistoryState());
const expanded=ref<FollowUpEntry["id"]>();
const history = createFollowUpHistory(apiPageReFollowUps, next => { state.value = next; });
watch(() => [props.opportunityId, props.revision], () => { expanded.value=undefined; void history.open(props.opportunityId); }, { immediate: true });
onBeforeUnmount(history.clear);
</script>

<template>
  <view class="follow-history">
    <text class="follow-title">跟进记录</text>
    <view v-for="entry in state.items" :key="entry.id" class="entry">
      <text class="meta">{{ followUpTime(entry.occurredAt) }} · {{ followUpChannel(entry.channel) }}</text>
      <text>{{ entry.quoteOrSummary }}</text>
      <text v-if="entry.nextAction" class="meta">下一步　{{ entry.nextAction }}</text>
      <button class="expand" :aria-expanded="expanded===entry.id" @click="expanded=expanded===entry.id ? undefined : entry.id">{{expanded===entry.id ? '收起详情' : '查看详情'}}</button>
      <view v-if="expanded===entry.id" class="record-detail">
        <view v-for="field in followUpDetails(entry)" :key="field.label"><text class="meta">{{field.label}}</text><text>{{field.value}}</text></view>
      </view>
    </view>
    <text v-if="state.items.length" class="meta">{{state.cursor ? '已显示' : '共'}} {{state.items.length}} 条</text>
    <text v-if="state.loading && !state.loaded" class="meta">正在读取跟进记录…</text>
    <text v-else-if="state.error" class="meta" role="alert">{{state.error}}</text>
    <text v-else-if="state.restricted" class="meta">当前只可查看客户摘要</text>
    <text v-else-if="state.loaded && !state.items.length" class="meta">还没有跟进记录</text>
    <button v-if="!state.restricted && (state.error || state.cursor)" :disabled="state.loading" @click="state.error && !state.cursor ? history.open(opportunityId) : history.more()">
      {{state.error ? '重新读取' : '查看更早记录'}}
    </button>
  </view>
</template>

<style scoped>
.follow-history { margin: 14px 0; }
.follow-title, .meta, .entry text { display: block; }
.follow-title { font-size: 17px; font-weight: 600; }
.entry { display: grid; gap: 5px; padding: 12px 0; border-bottom: 1px solid #e0e5eb; }
.meta { margin: 4px 0; color: #475569; font-size: 14px; }
.follow-history button { margin: 10px 0 0; min-height: 44px; font-size: 16px; }
.follow-history .expand { margin:0; justify-self:start; background:transparent; font-size:14px; color:#2453a1; padding:0 8px; }
.record-detail { display:grid; gap:6px; }
</style>
