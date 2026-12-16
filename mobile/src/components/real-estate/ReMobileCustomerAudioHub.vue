<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { reGet } from "../../utils/re-queues";
import ReMobileCallDeepModal from "./ReMobileCallDeepModal.vue";
import ReMobileAdvisorAiModal, { type MobileAdvisorAiTab } from "./ReMobileAdvisorAiModal.vue";

const props = defineProps<{
  opportunityId: number;
}>();

const loading = ref(false);
const data = ref<any>(null);
const innerTab = ref<"summary" | "review" | "audios">("summary");
const stageFilter = ref<"ALL" | "CALL" | "VISIT_ONSITE" | "NEGOTIATION">("ALL");

const deepVisible = ref(false);
const deepCallId = ref<number | undefined>(undefined);
function openDeep(id: number) {
  deepCallId.value = id;
  deepVisible.value = true;
}

const aiModalVisible = ref(false);
const aiModalTab = ref<MobileAdvisorAiTab>("battle");
const aiModalCallId = ref<number | undefined>(undefined);
function openAiTool(t: MobileAdvisorAiTab, callId?: number) {
  aiModalTab.value = t;
  aiModalCallId.value = callId;
  aiModalVisible.value = true;
}

const filteredAudios = computed(() => {
  const list = data.value?.individualAudios || [];
  if (stageFilter.value === "ALL") return list;
  return list.filter((a: any) => (a.sceneType || "CALL") === stageFilter.value);
});

function fmtDuration(sec: number): string {
  const n = Number(sec || 0);
  if (n <= 0) return "0秒";
  const m = Math.floor(n / 60);
  const s = n % 60;
  return m > 0 ? `${m}分${s}秒` : `${s}秒`;
}

function resolveAudioUrl(url?: string): string {
  if (!url) return "";
  if (/^https?:\/\//i.test(url)) return url;
  // #ifdef H5
  return url;
  // #endif
  // #ifndef H5
  const origin = String(import.meta.env.VITE_MOBILE_API_ORIGIN || "http://localhost:18082").replace(/\/+$/, "");
  return `${origin}${url.startsWith("/") ? "" : "/"}${url}`;
  // #endif
}

const playingId = ref<number | null>(null);
let audioCtx: any = null;
function stopAudio() {
  if (audioCtx) {
    try { audioCtx.stop(); audioCtx.destroy(); } catch {}
    audioCtx = null;
  }
  playingId.value = null;
}
function togglePlay(item: any) {
  if (playingId.value === item.callId) {
    stopAudio();
    return;
  }
  stopAudio();
  const src = resolveAudioUrl(item.recordingUrl);
  if (!src) return;
  audioCtx = uni.createInnerAudioContext();
  audioCtx.src = src;
  playingId.value = item.callId;
  audioCtx.onEnded(() => stopAudio());
  audioCtx.onError(() => {
    stopAudio();
    uni.showToast({ title: "音频加载失败", icon: "none" });
  });
  audioCtx.play();
}

function copyScript(txt: string) {
  uni.setClipboardData({
    data: txt,
    success: () => uni.showToast({ title: "定制微信话术已复制", icon: "success" })
  });
}

async function load(refresh = false) {
  if (!props.opportunityId) return;
  loading.value = true;
  try {
    data.value = await reGet<any>(
      `ai/feed/opportunities/${props.opportunityId}/audio-synthesis`,
      refresh ? { refresh: true } : undefined
    );
  } catch (e: any) {
    uni.showToast({ title: e?.message || "加载客户合并研判失败", icon: "none" });
  } finally {
    loading.value = false;
  }
}

onBeforeUnmount(() => stopAudio());
watch(() => props.opportunityId, () => void load(false), { immediate: true });
onMounted(() => void load(false));
</script>

<template>
  <view class="mhub">
    <view v-if="loading && !data" class="mhub-empty">正在综合全阶段录音研判…</view>
    <template v-else-if="data">
      <!-- 顶部精简概览 -->
      <view class="mhub-head">
        <view class="mh-left">
          <text class="mh-meta">电话 {{ data.callCount }} · 带看 {{ data.visitOnsiteCount }} · 谈单 {{ data.negotiationCount }} · 微信 {{ data.wechatMsgCount || 0 }}</text>
          <text class="mh-sub">{{ data.aiSource?.startsWith("LLM:") ? data.aiSource.slice(4) : "规则引擎" }}</text>
        </view>
        <view class="mh-right">
          <text class="mh-win">胜率 {{ data.dealWinProbabilityPct }}%</text>
          <button size="mini" class="mh-btn" :disabled="loading" @click="load(true)">重析</button>
        </view>
      </view>

      <!-- 3 分段切换 -->
      <view class="mhub-seg">
        <button class="seg" :class="{ on: innerTab === 'summary' }" @click="innerTab = 'summary'">结论与行动</button>
        <button class="seg" :class="{ on: innerTab === 'review' }" @click="innerTab = 'review'">验真与复盘</button>
        <button class="seg" :class="{ on: innerTab === 'audios' }" @click="innerTab = 'audios'">录音({{ data.totalAudios }})</button>
      </view>

      <!-- 顾问 AI 5 合 1 实战工具条 -->
      <view class="pills">
        <button size="mini" class="fp" @click="openAiTool('battle')">30秒战前卡</button>
        <button size="mini" class="fp on" @click="openAiTool('reply')">秒回外挂</button>
        <button size="mini" class="fp" @click="openAiTool('crm')">回写CRM</button>
        <button size="mini" class="fp" @click="openAiTool('proposal')">算价方案</button>
        <button size="mini" class="fp" @click="openAiTool('roleplay', data.individualAudios?.[0]?.callId)">客户对练</button>
      </view>

      <!-- 1. 结论与行动 -->
      <view v-if="innerTab === 'summary'" class="mhub-sec">
        <view class="card">
          <text class="c-lbl">全渠道心态演变</text>
          <text class="c-txt">{{ data.evolutionStory }}</text>
        </view>

        <view v-if="data.wechatInteractionSummary" class="card">
          <text class="c-lbl">微信互动诊断（{{ data.wechatMsgCount || 0 }} 条留痕）</text>
          <text class="c-txt">{{ data.wechatInteractionSummary }}</text>
        </view>

        <view v-if="data.unifiedDecisionMap?.length" class="card">
          <text class="c-lbl">家庭决策人站队</text>
          <view v-for="(st, i) in data.unifiedDecisionMap" :key="i" class="st-row">
            <view class="st-head">
              <text class="st-name">{{ st.roleName }}</text>
              <text class="st-tag" :class="st.stance.includes('支持') ? 'ok' : st.stance.includes('卡点') ? 'bad' : 'warn'">{{ st.stance }}</text>
            </view>
            <text class="c-sub">{{ st.keyFocus }} ｜ {{ st.concern }}</text>
          </view>
        </view>

        <view class="card">
          <text class="c-lbl">48~72 小时破局动作</text>
          <text v-for="(p, i) in data.closingBattlePlan || []" :key="i" class="c-txt">{{ p }}</text>
        </view>

        <view class="card">
          <view class="st-head">
            <text class="c-lbl" style="margin: 0">定制微信话术</text>
            <button size="mini" class="copy-btn" @click="copyScript(data.mergedWechatScript)">复制话术</button>
          </view>
          <text class="quote">{{ data.mergedWechatScript }}</text>
        </view>
      </view>

      <!-- 2. 验真与复盘 -->
      <view v-else-if="innerTab === 'review'" class="mhub-sec">
        <view class="card">
          <text class="c-lbl">跨阶段交叉验真（真实想法）</text>
          <text v-for="(t, i) in data.contradictionsAndTruths || []" :key="i" class="c-txt">• {{ t }}</text>
        </view>
        <view class="card">
          <text class="c-lbl">顾问反复短板</text>
          <text v-for="(g, i) in data.consistentAdvisorGaps || []" :key="i" class="c-txt">• {{ g }}</text>
        </view>
      </view>

      <!-- 3. 逐条录音 -->
      <view v-else class="mhub-sec">
        <view class="pills">
          <button size="mini" class="fp" :class="{ on: stageFilter === 'ALL' }" @click="stageFilter = 'ALL'">全部</button>
          <button size="mini" class="fp" :class="{ on: stageFilter === 'CALL' }" @click="stageFilter = 'CALL'">电话</button>
          <button size="mini" class="fp" :class="{ on: stageFilter === 'VISIT_ONSITE' }" @click="stageFilter = 'VISIT_ONSITE'">带看</button>
          <button size="mini" class="fp" :class="{ on: stageFilter === 'NEGOTIATION' }" @click="stageFilter = 'NEGOTIATION'">谈单</button>
        </view>
        <view v-for="item in filteredAudios" :key="item.callId" class="card">
          <view class="st-head">
            <text class="st-name">#{{ item.sequenceNo }} {{ item.sceneLabel }}</text>
            <text class="c-sub">SOP {{ item.advisorScore }} · 意向 {{ item.customerIntentScore }} · {{ fmtDuration(item.durationSec) }}</text>
          </view>
          <text class="c-sub">抗性：{{ item.topObjection }}</text>
          <text class="c-txt">{{ item.keyTakeaway }}</text>
          <view class="pills" style="margin-top: 4px">
            <button size="mini" class="mh-btn" @click="togglePlay(item)">{{ playingId === item.callId ? "停止" : "播放录音" }}</button>
            <button size="mini" class="copy-btn" @click="openDeep(item.callId)">逐句剖析</button>
          </view>
        </view>
      </view>
    </template>

    <ReMobileCallDeepModal v-model:visible="deepVisible" :call-id="deepCallId" />
    <ReMobileAdvisorAiModal
      v-model:visible="aiModalVisible"
      :initial-tab="aiModalTab"
      :opportunity-id="opportunityId"
      :call-id="aiModalCallId"
      :customer-name="data?.customerName"
    />
  </view>
</template>

<style scoped>
.mhub { display: flex; flex-direction: column; gap: 10px; }
.mhub-empty { text-align: center; padding: 20px 0; color: #64748b; font-size: 13px; }
.mhub-head {
  display: flex; justify-content: space-between; align-items: center;
  padding: 10px 12px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px;
}
.mh-left { display: flex; flex-direction: column; gap: 2px; }
.mh-meta { font-size: 12.5px; font-weight: 600; color: #0f172a; }
.mh-sub { font-size: 11px; color: #94a3b8; }
.mh-right { display: flex; align-items: center; gap: 8px; }
.mh-win { font-size: 14px; font-weight: 700; color: #16a34a; }
.mh-btn { margin: 0; background: #fff; color: #334155; border: 1px solid #cbd5e1; border-radius: 6px; }
.mhub-seg { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
.seg { margin: 0; height: 34px; line-height: 34px; font-size: 12.5px; border-radius: 8px; background: #f1f5f9; color: #475569; padding: 0; }
.seg.on { background: #0f172a; color: #fff; font-weight: 600; }
.mhub-sec { display: flex; flex-direction: column; gap: 8px; }
.card { background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px 12px; display: flex; flex-direction: column; gap: 6px; }
.c-lbl { font-size: 12.5px; font-weight: 600; color: #334155; }
.c-txt { font-size: 12.5px; color: #1e293b; line-height: 1.6; }
.c-sub { font-size: 12px; color: #64748b; line-height: 1.5; }
.st-row { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px; display: flex; flex-direction: column; gap: 3px; }
.st-head { display: flex; justify-content: space-between; align-items: center; gap: 6px; }
.st-name { font-size: 13px; font-weight: 600; color: #0f172a; }
.st-tag { font-size: 11px; padding: 1px 7px; border-radius: 999px; font-weight: 600; }
.st-tag.ok { background: #dcfce7; color: #15803d; }
.st-tag.bad { background: #fee2e2; color: #b91c1c; }
.st-tag.warn { background: #fef3c7; color: #b45309; }
.quote { background: #f8fafc; border-left: 3px solid #2563eb; padding: 8px 10px; border-radius: 4px; font-size: 12.5px; color: #0f172a; line-height: 1.6; }
.copy-btn { margin: 0; background: #2563eb; color: #fff; border-radius: 6px; }
.pills { display: flex; gap: 6px; flex-wrap: wrap; }
.fp { margin: 0; background: #f1f5f9; color: #475569; border-radius: 999px; }
.fp.on { background: #2563eb; color: #fff; }
</style>
