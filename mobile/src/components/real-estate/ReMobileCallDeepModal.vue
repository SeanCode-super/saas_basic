<script setup lang="ts">
import { ref, watch } from "vue";
import { reGet } from "../../utils/re-queues";
import ReMobileAdvisorAiModal from "./ReMobileAdvisorAiModal.vue";

const props = defineProps<{
  visible: boolean;
  callId?: number;
}>();

const emit = defineEmits<{
  "update:visible": [val: boolean];
}>();

const loading = ref(false);
const data = ref<any>(null);
const roleplayVisible = ref(false);

async function load(refresh = false) {
  if (!props.callId) return;
  loading.value = true;
  try {
    data.value = await reGet<any>(`ai/feed/calls/${props.callId}/deep-analysis`, refresh ? { refresh: true } : undefined);
  } catch (e: any) {
    uni.showToast({ title: e?.message || "深度解剖加载失败", icon: "none" });
  } finally {
    loading.value = false;
  }
}

function copyText(txt: string) {
  uni.setClipboardData({
    data: txt,
    success: () => uni.showToast({ title: "销冠示范改写已复制", icon: "success" })
  });
}

function close() {
  emit("update:visible", false);
}

watch(
  () => [props.visible, props.callId] as const,
  ([v, id]) => {
    if (v && id) void load();
  },
  { immediate: true }
);
</script>

<template>
  <view v-if="visible" class="mdeep-mask" @click.self="close">
    <view class="mdeep-sheet">
      <view class="mdeep-head">
        <text class="mdeep-title">🎯 {{ data?.sceneLabel || "AI 双向录音深度解剖" }}</text>
        <view style="display: flex; gap: 6px">
          <button size="mini" class="mdeep-close" @click="load(true)">🔄重析</button>
          <button size="mini" class="mdeep-close" @click="close">关闭</button>
        </view>
      </view>

      <scroll-view scroll-y class="mdeep-body">
        <view v-if="loading" class="mdeep-empty">AI 正在双向剖析顾问与客户对话…</view>
        <template v-else-if="data">
          <!-- 引擎来源标识 + 实战对练快捷入口 -->
          <view style="display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 8px">
            <text v-if="data.aiSource" class="pill" :class="data.aiSource.startsWith('LLM:') ? 'ok' : ''">
              {{ data.aiSource.startsWith("LLM:") ? `真实大模型: ${data.aiSource.slice(4)}` : "规则兜底引擎" }}
            </text>
            <button size="mini" class="btn-copy" style="margin: 0" @click="roleplayVisible = true">拿这个客户实战对练</button>
          </view>
          <!-- 总分卡 -->
          <view class="mdeep-scores">
            <view class="sc"><text class="lbl">顾问SOP得分</text><text class="val">{{ data.overallAdvisorScore }}分</text></view>
            <view class="sc"><text class="lbl">客户实时意向</text><text class="val ok">{{ data.customerIntentScore }}分</text></view>
            <view class="sc"><text class="lbl">顾问/客户开口</text><text class="val">{{ data.advisorTalkPct }}%/{{ data.customerTalkPct }}%</text></view>
          </view>

          <!-- 顾问5维SOP -->
          <view class="mdeep-sec">
            <text class="sec-t">① 销售顾问 5 维 SOP 体检 · {{ data.talkBalanceLabel }}</text>
            <view v-for="s in data.advisorSopChecks" :key="s.key" class="sop-row" :class="{ bad: !s.passed }">
              <text class="s-name">{{ s.passed ? "✅" : "❌" }} {{ s.title }} ({{ s.score }}/{{ s.maxScore }})</text>
              <text class="s-desc">{{ s.comment }}</text>
            </view>
          </view>

          <!-- 失分原话 vs 销冠改写 -->
          <view class="mdeep-sec">
            <text class="sec-t">② 失分原话 ↔ 🏆 销冠示范逐句改写</text>
            <view v-for="(rw, i) in data.championRewrites" :key="i" class="rw-box">
              <text class="rw-tag">{{ rw.issueTag }}</text>
              <text class="rw-bad">原话：{{ rw.weakQuote }}</text>
              <text class="rw-good">🏆 销冠示范：{{ rw.championRewrite }}</text>
              <button size="mini" class="btn-copy" @click="copyText(rw.championRewrite)">一键复制销冠话术</button>
            </view>
          </view>

          <!-- 现场带看 / 案场谈单专属：多决策人站队与房号好恶 -->
          <view v-if="(data.decisionMakerStances && data.decisionMakerStances.length) || (data.onsiteUnitFeedback && data.onsiteUnitFeedback.length)" class="mdeep-sec">
            <text class="sec-t">👥 多决策人站队拆解 &amp; 房号真实好恶{{ data.projectName ? ` (${data.projectName})` : "" }}</text>
            <view
              v-for="(st, idx) in data.decisionMakerStances || []"
              :key="idx"
              class="sop-row"
              :class="{ bad: st.stance && st.stance.includes('卡点') }"
            >
              <text class="s-name">{{ st.roleName }} · {{ st.stance }}</text>
              <text class="s-desc">关注：{{ st.keyFocus }} ｜ {{ st.concern }}</text>
            </view>
            <view v-if="data.onsiteUnitFeedback?.length" class="tag-list">
              <text v-for="(fb, i) in data.onsiteUnitFeedback" :key="i" class="pill ok">{{ fb }}</text>
            </view>
          </view>

          <!-- 客户隐性抗性与画像 -->
          <view class="mdeep-sec">
            <text class="sec-t">③ 客户心理画像与隐性抗性</text>
            <text class="s-desc" style="color: #1d4ed8; font-weight: 600">情绪：{{ data.customerSentimentTrajectory }}</text>
            <view class="tag-list">
              <text v-for="o in data.customerHiddenObjections" :key="o" class="pill bad">{{ o }}</text>
              <text v-for="t in data.extractedProfileTags" :key="t" class="pill ok">{{ t }}</text>
            </view>
            <text class="next-box">🚀 {{ data.nextWinningMove }}</text>
          </view>

          <!-- 单客户纵向演变 -->
          <view class="mdeep-sec">
            <text class="sec-t">④ 纵向多通演变 · {{ data.longitudinalTrendLabel }}</text>
            <view v-for="pt in data.longitudinalPoints" :key="pt.callId" class="long-row">
              <text>第{{ pt.sequenceNo }}通 · {{ pt.customerIntentScore }}分 ({{ pt.sentimentLabel }}) · {{ pt.durationSec }}秒 · {{ pt.keyShift }}</text>
            </view>
          </view>
        </template>
      </scroll-view>
    </view>
    <ReMobileAdvisorAiModal
      v-model:visible="roleplayVisible"
      initial-tab="roleplay"
      :call-id="data?.callId || callId"
      :opportunity-id="data?.opportunityId"
      :customer-name="data?.customerName"
    />
  </view>
</template>

<style scoped>
.mdeep-mask {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.55);
  z-index: 999;
  display: flex;
  align-items: flex-end;
}
.mdeep-sheet {
  width: 100%;
  max-height: 86vh;
  background: #fff;
  border-radius: 16px 16px 0 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.mdeep-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 14px;
  border-bottom: 1px solid #e2e8f0;
}
.mdeep-title {
  font-size: 15px;
  font-weight: 700;
  color: #0f172a;
}
.mdeep-close {
  margin: 0;
  background: #f1f5f9;
  color: #334155;
}
.mdeep-body {
  padding: 12px 14px 24px;
  max-height: 75vh;
  box-sizing: border-box;
}
.mdeep-scores {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  margin-bottom: 12px;
}
.sc {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 8px;
  display: flex;
  flex-direction: column;
  align-items: center;
}
.sc .lbl {
  font-size: 11px;
  color: #64748b;
}
.sc .val {
  font-size: 15px;
  font-weight: 700;
  color: #0f172a;
  margin-top: 2px;
}
.sc .val.ok {
  color: #16a34a;
}
.mdeep-sec {
  margin-bottom: 14px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.sec-t {
  font-size: 13px;
  font-weight: 700;
  color: #0f172a;
}
.sop-row {
  background: #f0fdf4;
  border: 1px solid #bbf7d0;
  border-radius: 8px;
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.sop-row.bad {
  background: #fef2f2;
  border-color: #fecaca;
}
.s-name {
  font-size: 12.5px;
  font-weight: 600;
  color: #0f172a;
}
.s-desc {
  font-size: 12px;
  color: #475569;
  line-height: 1.45;
}
.rw-box {
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.rw-tag {
  align-self: flex-start;
  font-size: 11px;
  background: #fee2e2;
  color: #dc2626;
  padding: 2px 6px;
  border-radius: 4px;
  font-weight: 600;
}
.rw-bad {
  font-size: 12px;
  color: #b91c1c;
}
.rw-good {
  font-size: 12.5px;
  color: #15803d;
  background: #f0fdf4;
  padding: 6px;
  border-radius: 6px;
  line-height: 1.5;
}
.btn-copy {
  align-self: flex-start;
  margin: 0;
  background: #16a34a;
  color: #fff;
  border-radius: 6px;
}
.tag-list {
  display: flex;
  gap: 5px;
  flex-wrap: wrap;
}
.pill {
  font-size: 11px;
  padding: 2px 7px;
  border-radius: 999px;
}
.pill.bad {
  background: #fee2e2;
  color: #dc2626;
}
.pill.ok {
  background: #dcfce7;
  color: #15803d;
}
.next-box {
  font-size: 12px;
  color: #1e3a8a;
  background: #eff6ff;
  padding: 8px;
  border-radius: 6px;
}
.long-row {
  font-size: 12px;
  color: #334155;
  background: #f8fafc;
  padding: 6px 8px;
  border-radius: 6px;
}
.mdeep-empty {
  text-align: center;
  padding: 24px 0;
  color: #64748b;
  font-size: 13px;
}
</style>
