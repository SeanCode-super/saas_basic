<script setup lang="ts">
import { onMounted, ref } from "vue";
import { mobileWorkUrl } from "../../utils/re-navigation";
import { reGet } from "../../utils/re-queues";
import ReMobileAdvisorAiModal, { type MobileAdvisorAiTab } from "./ReMobileAdvisorAiModal.vue";

const loading = ref(false);
const queue = ref<any>(null);

const modalVisible = ref(false);
const modalTab = ref<MobileAdvisorAiTab>("battle");
const modalOppId = ref<number | undefined>(undefined);
const modalCustName = ref<string | undefined>(undefined);

function openTool(tab: MobileAdvisorAiTab, item?: any) {
  modalTab.value = tab;
  modalOppId.value = item?.opportunityId;
  modalCustName.value = item?.customerName;
  modalVisible.value = true;
}

function openCustomer(id: number) {
  uni.navigateTo({ url: mobileWorkUrl("customers", "opportunities", id) });
}

function copyWechat(txt: string) {
  uni.setClipboardData({
    data: txt,
    success: () => uni.showToast({ title: "微信话术已复制", icon: "success" })
  });
}

async function load() {
  loading.value = true;
  try {
    queue.value = await reGet<any>("ai/advisor/daily-actions");
  } catch {
    // 静默兜底
  } finally {
    loading.value = false;
  }
}

onMounted(() => void load());
</script>

<template>
  <view class="mdaily">
    <view class="md-head">
      <view>
        <text class="md-title">今日 AI 赚钱行动流 · {{ queue?.dateLabel || "今日" }}</text>
        <text class="md-sub">{{ queue?.headlineSummary || "按成交胜率与紧迫度排序" }}</text>
      </view>
      <view class="md-top-ops">
        <button size="mini" class="mb-pri" @click="openTool('reply')">秒回外挂</button>
        <button size="mini" class="mb-soft" @click="openTool('roleplay')">对练</button>
      </view>
    </view>

    <view v-if="queue?.items?.length" class="md-list">
      <view v-for="item in queue.items.slice(0, 4)" :key="item.opportunityId" class="md-item">
        <view class="md-row">
          <text class="md-rank">{{ item.rank }}</text>
          <text class="md-name" @click="openCustomer(item.opportunityId)">{{ item.customerName }} ›</text>
          <text class="md-tag" :class="item.urgencyCode === 'HOT_CLOSE' ? 'ok' : item.urgencyCode === 'POOL_WARNING' ? 'bad' : 'warn'">
            {{ item.urgencyLabel }}
          </text>
          <text class="md-win">{{ item.winProbabilityPct }}%</text>
        </view>
        <text class="md-goal">{{ item.actionGoal }}</text>
        <view class="md-ops">
          <button size="mini" class="mb-pri" @click="openTool('battle', item)">30秒战前卡</button>
          <button size="mini" class="mb-soft" @click="openTool('reply', item)">秒回</button>
          <button size="mini" class="mb-soft" @click="openTool('crm', item)">回写CRM</button>
          <button size="mini" class="mb-soft" @click="openTool('proposal', item)">方案卡</button>
          <button size="mini" class="mb-soft" @click="copyWechat(item.readyWechatScript)">复制微信</button>
        </view>
      </view>
    </view>

    <ReMobileAdvisorAiModal
      v-model:visible="modalVisible"
      :initial-tab="modalTab"
      :opportunity-id="modalOppId"
      :customer-name="modalCustName"
      @synced="load"
    />
  </view>
</template>

<style scoped>
.mdaily { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px; margin-bottom: 10px; display: flex; flex-direction: column; gap: 10px; }
.md-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; }
.md-title { font-size: 14px; font-weight: 700; color: #0f172a; display: block; }
.md-sub { font-size: 11.5px; color: #64748b; display: block; margin-top: 2px; line-height: 1.45; }
.md-top-ops { display: flex; gap: 6px; flex-shrink: 0; }
.md-list { display: flex; flex-direction: column; gap: 8px; }
.md-item { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 9px 10px; display: flex; flex-direction: column; gap: 6px; }
.md-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.md-rank { width: 18px; height: 18px; line-height: 18px; text-align: center; border-radius: 5px; background: #0f172a; color: #fff; font-size: 11px; font-weight: 700; }
.md-name { font-size: 13.5px; font-weight: 600; color: #1d4ed8; }
.md-tag { font-size: 10.5px; font-weight: 600; padding: 1px 6px; border-radius: 999px; }
.md-tag.ok { background: #dcfce7; color: #15803d; }
.md-tag.warn { background: #fef3c7; color: #b45309; }
.md-tag.bad { background: #fee2e2; color: #b91c1c; }
.md-win { margin-left: auto; font-size: 12.5px; font-weight: 700; color: #16a34a; }
.md-goal { font-size: 12px; color: #334155; line-height: 1.5; }
.md-ops { display: flex; gap: 5px; flex-wrap: wrap; }
.mb-pri { margin: 0; background: #2563eb; color: #fff; border-radius: 6px; padding: 0 8px; }
.mb-soft { margin: 0; background: #fff; color: #334155; border: 1px solid #cbd5e1; border-radius: 6px; padding: 0 8px; }
</style>
