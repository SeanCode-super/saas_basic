<script setup lang="ts">
import { onBeforeUnmount, shallowRef, watch } from "vue";
import { pageReFollowUps } from "@/api/modules/real-estate";
import { createFollowUpHistory, followUpChannel, followUpDetails, followUpTime, newFollowUpHistoryState } from "../../../../shared/real-estate/follow-up-history";

const props = defineProps<{ opportunityId: number; revision: number }>();
const state = shallowRef(newFollowUpHistoryState());
const history = createFollowUpHistory(pageReFollowUps, next => { state.value = next; });
watch(() => [props.opportunityId, props.revision], () => { void history.open(props.opportunityId); }, { immediate: true });
onBeforeUnmount(history.clear);
</script>

<template>
  <section class="history" aria-label="跟进记录">
    <el-table v-if="state.items.length" :data="state.items" size="small" border max-height="360">
      <el-table-column label="跟进时间" width="145"><template #default="{row}">{{followUpTime(row.occurredAt)}}</template></el-table-column>
      <el-table-column label="方式" width="85"><template #default="{row}">{{followUpChannel(row.channel)}}</template></el-table-column>
      <el-table-column label="沟通摘要" min-width="180"><template #default="{row}">
        <div>{{row.quoteOrSummary}}</div>
        <details class="record-detail"><summary>查看详情</summary>
          <dl><template v-for="field in followUpDetails(row)" :key="field.label"><dt>{{field.label}}</dt><dd>{{field.value}}</dd></template></dl>
        </details>
      </template></el-table-column>
      <el-table-column prop="nextAction" label="约定下一步" min-width="110"/>
    </el-table>
    <div class="history-navigation" aria-live="polite">
      <span v-if="state.items.length">{{state.cursor ? '已显示' : '共'}} {{state.items.length}} 条</span>
      <span v-if="state.loading">正在读取跟进记录…</span>
      <span v-else-if="state.error" role="alert">{{state.error}}</span>
      <span v-else-if="state.restricted">当前只可查看客户摘要</span>
      <span v-else-if="state.loaded && !state.items.length">还没有跟进记录</span>
      <el-button v-if="!state.restricted && (state.error || state.cursor)" :disabled="state.loading" @click="history.more">
        {{state.error ? '重新读取' : '查看更早记录'}}
      </el-button>
    </div>
  </section>
</template>

<style scoped>
.history { margin-bottom: 16px; }
.record-detail summary { cursor:pointer; color:var(--el-color-primary); padding:4px 0; }
.record-detail dl { display:grid; grid-template-columns:max-content minmax(0,1fr); gap:5px 10px; margin:6px 0; }
.record-detail dt { color:var(--el-text-color-secondary); }
.record-detail dd { margin:0; overflow-wrap:anywhere; }
.history-navigation { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; padding: 10px 0; color: var(--el-text-color-regular); }
</style>
