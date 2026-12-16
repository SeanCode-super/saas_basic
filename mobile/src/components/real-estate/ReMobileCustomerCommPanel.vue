<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import { reGet, rePost, reUploadFile } from "../../utils/re-queues";
import ReMobileCallDeepModal from "./ReMobileCallDeepModal.vue";
import ReMobileCustomerAudioHub from "./ReMobileCustomerAudioHub.vue";

const deepVisible = ref(false);
const deepCallId = ref<number | undefined>(undefined);
function openDeep(id: number) {
  deepCallId.value = id;
  deepVisible.value = true;
}

const props = defineProps<{
  opportunityId: number;
  customerName?: string;
}>();

const emit = defineEmits<{
  synced: [];
}>();

const loading = ref(false);
const syncing = ref(false);
const subTab = ref<"synthesis" | "wechat" | "calls">("synthesis");
const timeline = ref<any>(null);

const showImportForm = ref(false);
const rawChatText = ref("");
const importSaving = ref(false);

const showQuickCallForm = ref(false);
const callSaving = ref(false);
const callForm = reactive({
  sceneType: "CALL",
  projectName: "",
  durationSec: "85",
  direction: "OUTBOUND",
  transcriptText: ""
});
const sceneFilter = ref<"ALL" | "CALL" | "VISIT_ONSITE" | "NEGOTIATION">("ALL");
const filteredCalls = computed(() => {
  const list = timeline.value?.calls || [];
  if (sceneFilter.value === "ALL") return list;
  return list.filter((c: any) => (c.sceneType || "CALL") === sceneFilter.value);
});
function sceneLabel(s?: string): string {
  if (s === "VISIT_ONSITE") return "🏠 现场带看";
  if (s === "NEGOTIATION") return "🤝 案场谈单";
  return "📞 电话外呼";
}

const sourceLabels: Record<string, string> = {
  EC_SYNC: "EC双推",
  WORKPHONE_WEBHOOK: "定制机",
  WECOM_ARCHIVE: "企微存档",
  APP_LOCAL_UPLOAD: "工作机App",
  APP_IMPORT: "微信归档",
  APP_SCREENSHOT_OCR: "截图识图",
  WECHAT_SCREENSHOT_OCR: "截图识图",
  CLOUD_AXB: "隐私外呼"
};

function fmtDuration(sec: number): string {
  const n = Number(sec || 0);
  if (n <= 0) return "0秒";
  const m = Math.floor(n / 60);
  const s = n % 60;
  return m > 0 ? `${m}分${s}秒` : `${s}秒`;
}

function fmtTime(val?: string): string {
  if (!val) return "-";
  return String(val).replace("T", " ").slice(0, 19);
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

const totalDurationLabel = computed(() => fmtDuration(timeline.value?.totalDurationSec || 0));
const playingCallId = ref<number | null>(null);
let audioCtx: any = null;

function stopAudio() {
  if (audioCtx) {
    try { audioCtx.stop(); audioCtx.destroy(); } catch {}
    audioCtx = null;
  }
  playingCallId.value = null;
}

function togglePlay(call: any) {
  if (playingCallId.value === call.id) {
    stopAudio();
    return;
  }
  stopAudio();
  const src = resolveAudioUrl(call.recordingUrl);
  if (!src) return;
  audioCtx = uni.createInnerAudioContext();
  audioCtx.src = src;
  playingCallId.value = call.id;
  audioCtx.onEnded(() => stopAudio());
  audioCtx.onError(() => {
    stopAudio();
    uni.showToast({ title: "音频加载失败", icon: "none" });
  });
  audioCtx.play();
}

onBeforeUnmount(() => stopAudio());

async function loadData() {
  if (!props.opportunityId) return;
  loading.value = true;
  try {
    timeline.value = await reGet<any>(`workphone/opportunities/${props.opportunityId}/timeline`);
  } catch (e: any) {
    uni.showToast({ title: e?.message || "读取留痕失败", icon: "none" });
  } finally {
    loading.value = false;
  }
}

async function handleEcSync() {
  syncing.value = true;
  try {
    const res: any = await rePost("workphone/ec/sync", {
      opportunityId: props.opportunityId,
      scenario: "STANDARD"
    });
    uni.showToast({ title: res?.message || "已同步EC最新记录", icon: "none" });
    await loadData();
    emit("synced");
  } catch (e: any) {
    uni.showToast({ title: e?.message || "同步失败", icon: "none" });
  } finally {
    syncing.value = false;
  }
}

const ocrUploading = ref(false);
function uploadWechatScreenshotMobile() {
  uni.chooseImage({
    count: 1,
    sizeType: ["compressed", "original"],
    sourceType: ["album", "camera"],
    success: async (pick) => {
      const filePath = pick.tempFilePaths?.[0];
      if (!filePath) return;
      ocrUploading.value = true;
      uni.showLoading({ title: "AI 正在识图解析微信…" });
      try {
        const rows = await reUploadFile<any[]>("workphone/wechat/upload-screenshot", filePath, {
          opportunityId: String(props.opportunityId),
          ...(props.customerName ? { customerName: props.customerName } : {})
        });
        uni.showToast({ title: `已识图归档 ${Array.isArray(rows) ? rows.length : 1} 条微信`, icon: "success" });
        showImportForm.value = false;
        subTab.value = "wechat";
        await loadData();
        emit("synced");
      } catch (e: any) {
        uni.showToast({ title: e?.message || "微信截图识图失败", icon: "none" });
      } finally {
        uni.hideLoading();
        ocrUploading.value = false;
      }
    }
  });
}

async function submitBatchWechat() {
  if (!rawChatText.value.trim()) {
    uni.showToast({ title: "请粘贴微信对话内容", icon: "none" });
    return;
  }
  importSaving.value = true;
  try {
    await rePost("workphone/wechat/import-batch", {
      opportunityId: props.opportunityId,
      rawChatText: rawChatText.value,
      sourceChannel: "APP_IMPORT"
    });
    uni.showToast({ title: "微信记录已归档", icon: "success" });
    rawChatText.value = "";
    showImportForm.value = false;
    subTab.value = "wechat";
    await loadData();
    emit("synced");
  } catch (e: any) {
    uni.showToast({ title: e?.message || "归档失败", icon: "none" });
  } finally {
    importSaving.value = false;
  }
}

async function submitWorkphoneCall() {
  callSaving.value = true;
  try {
    await rePost("workphone/calls", {
      opportunityId: props.opportunityId,
      sceneType: callForm.sceneType,
      projectName: callForm.projectName.trim() || undefined,
      customerName: props.customerName,
      durationSec: Math.max(1, Number(callForm.durationSec) || 65),
      direction: callForm.direction,
      connectStatus: "CONNECTED",
      transcriptText: callForm.transcriptText.trim() || undefined,
      sourceChannel: "APP_LOCAL_UPLOAD"
    });
    uni.showToast({ title: "全场景录音已上报归档", icon: "success" });
    callForm.transcriptText = "";
    showQuickCallForm.value = false;
    subTab.value = "calls";
    await loadData();
    emit("synced");
  } catch (e: any) {
    uni.showToast({ title: e?.message || "上报失败", icon: "none" });
  } finally {
    callSaving.value = false;
  }
}

watch(() => props.opportunityId, () => void loadData(), { immediate: true });
onMounted(() => void loadData());
</script>

<template>
  <view class="m-comm-box">
    <!-- 顶部真实跟进指标网格 -->
    <view class="m-comm-kpis">
      <view class="m-kpi">
        <text class="k-label">通话 / 有效</text>
        <text class="k-val">{{ timeline?.totalCalls ?? 0 }} / {{ timeline?.validCalls ?? 0 }}</text>
      </view>
      <view class="m-kpi">
        <text class="k-label">累计真实通时</text>
        <text class="k-val">{{ totalDurationLabel }}</text>
      </view>
      <view class="m-kpi">
        <text class="k-label">微信存档</text>
        <text class="k-val">{{ timeline?.totalWechatMsgs ?? 0 }} 条</text>
      </view>
      <view class="m-kpi">
        <text class="k-label">飞单预警</text>
        <text class="k-val" :class="{ danger: (timeline?.riskCount || 0) > 0 }">{{ timeline?.riskCount ?? 0 }}</text>
      </view>
    </view>

    <!-- 快捷动作栏 -->
    <view class="m-comm-actions">
      <button size="mini" class="m-btn primary" :disabled="syncing" @click="handleEcSync">
        {{ syncing ? "同步中…" : "EC双推同步" }}
      </button>
      <button size="mini" class="m-btn soft" @click="showQuickCallForm = !showQuickCallForm">
        {{ showQuickCallForm ? "收起录音上报" : "+电话/带看/谈单录音" }}
      </button>
      <button size="mini" class="m-btn soft" @click="showImportForm = !showImportForm">
        {{ showImportForm ? "收起微信导入" : "+微信截图/文本" }}
      </button>
    </view>

    <!-- 快捷全场景录音回传表单（电话 / 现场带看 / 案场谈单） -->
    <view v-if="showQuickCallForm" class="m-inline-form">
      <text class="f-title">全场景录音上报（支持电话外呼 / 现场带看 / 案场谈单）</text>
      <view class="m-comm-actions">
        <button size="mini" class="m-btn" :class="callForm.sceneType === 'CALL' ? 'primary' : 'soft'" @click="callForm.sceneType = 'CALL'">📞 电话外呼</button>
        <button size="mini" class="m-btn" :class="callForm.sceneType === 'VISIT_ONSITE' ? 'primary' : 'soft'" @click="callForm.sceneType = 'VISIT_ONSITE'">🏠 现场带看</button>
        <button size="mini" class="m-btn" :class="callForm.sceneType === 'NEGOTIATION' ? 'primary' : 'soft'" @click="callForm.sceneType = 'NEGOTIATION'">🤝 案场谈单</button>
      </view>
      <view class="f-row">
        <text>录音秒数：</text>
        <input v-model="callForm.durationSec" type="number" class="m-inp" placeholder="如 360" />
        <input v-if="callForm.sceneType !== 'CALL'" v-model="callForm.projectName" class="m-inp" style="flex: 1" placeholder="涉及楼盘(如中海寰宇)" />
      </view>
      <textarea
        v-model="callForm.transcriptText"
        class="m-area"
        placeholder="选填：输入语音转写（带看/谈单支持【顾问】【太太】【先生】多角色识别）"
      />
      <button class="m-submit" :disabled="callSaving" @click="submitWorkphoneCall">
        {{ callSaving ? "上传归档中…" : "立即上报录音并触发 AI 剖析" }}
      </button>
    </view>

    <!-- 快捷微信导入（支持截图 AI 视觉识图 + 粘贴文本） -->
    <view v-if="showImportForm" class="m-inline-form">
      <text class="f-title">导入微信聊天记录（推荐直接上传聊天截图，AI 自动区分客户与顾问）</text>
      <button class="m-submit" style="background: #2563eb" :disabled="ocrUploading" @click="uploadWechatScreenshotMobile">
        {{ ocrUploading ? "AI 识图解析中…" : "选择微信聊天截图（AI 自动识图）" }}
      </button>
      <text class="f-title" style="margin-top: 4px; color: #64748b">或粘贴合并转发文本：</text>
      <textarea
        v-model="rawChatText"
        class="m-area"
        placeholder="客户：周六上午能看125平样板间吗？&#10;顾问：可以，我提前给您办好报备锁客！"
      />
      <button class="m-submit" :disabled="importSaving" @click="submitBatchWechat">
        {{ importSaving ? "解析中…" : "解析文本归档至客户微信流" }}
      </button>
    </view>

    <view v-if="(timeline?.riskCount || 0) > 0" class="m-risk-banner">
      🚨 检测到该客户存在疑似私单 / 返佣敏感词或撤回违规消息，系统已强制留底！
    </view>

    <!-- 切换：合并研判 vs 微信聊天气泡 vs 原始录音 -->
    <view class="m-subtabs">
      <button class="m-stab" :class="{ active: subTab === 'synthesis' }" @click="subTab = 'synthesis'">
        🧠 合并研判
      </button>
      <button class="m-stab" :class="{ active: subTab === 'wechat' }" @click="subTab = 'wechat'">
        微信 ({{ timeline?.wechatMessages?.length || 0 }})
      </button>
      <button class="m-stab" :class="{ active: subTab === 'calls' }" @click="subTab = 'calls'">
        录音 ({{ timeline?.calls?.length || 0 }})
      </button>
    </view>

    <!-- 0. 客户全阶段录音逐一剖析与合并研判 -->
    <ReMobileCustomerAudioHub v-if="subTab === 'synthesis'" :opportunity-id="opportunityId" />

    <view v-else-if="loading" class="m-empty">正在读取通话与微信留痕…</view>

    <!-- 1. 微信聊天气泡流 -->
    <view v-else-if="subTab === 'wechat'" class="m-wx-box">
      <view v-if="!timeline?.wechatMessages?.length" class="m-empty">暂无微信会话存档消息</view>
      <view
        v-for="msg in timeline?.wechatMessages || []"
        :key="msg.id"
        class="m-wx-item"
        :class="[msg.senderRole === 'ADVISOR' ? 'is-adv' : 'is-cust', { 'is-risk': msg.riskFlag }]"
      >
        <view class="m-wx-head">
          <text>{{ msg.senderRole === "ADVISOR" ? `顾问·${msg.advisorName}` : `客户·${msg.customerWechatNick || msg.customerName}` }}</text>
          <text class="m-tag">{{ sourceLabels[msg.sourceChannel] || msg.sourceChannel }}</text>
          <text v-if="msg.recalled" class="m-tag warn">已撤回·留底</text>
          <text>{{ fmtTime(msg.sentAt).slice(5, 16) }}</text>
        </view>
        <view class="m-wx-bubble" :class="{ recalled: msg.recalled }">
          <text>{{ msg.contentText }}</text>
          <view v-if="msg.riskFlag" class="m-wx-risk">⚠️ {{ msg.riskReason }}</view>
        </view>
      </view>
    </view>

    <!-- 2. 全场景录音在线播放与转写 -->
    <view v-else class="m-calls-box">
      <view class="m-comm-actions">
        <button size="mini" class="m-btn" :class="sceneFilter === 'ALL' ? 'primary' : 'soft'" @click="sceneFilter = 'ALL'">全部</button>
        <button size="mini" class="m-btn" :class="sceneFilter === 'CALL' ? 'primary' : 'soft'" @click="sceneFilter = 'CALL'">📞 电话</button>
        <button size="mini" class="m-btn" :class="sceneFilter === 'VISIT_ONSITE' ? 'primary' : 'soft'" @click="sceneFilter = 'VISIT_ONSITE'">🏠 现场带看</button>
        <button size="mini" class="m-btn" :class="sceneFilter === 'NEGOTIATION' ? 'primary' : 'soft'" @click="sceneFilter = 'NEGOTIATION'">🤝 案场谈单</button>
      </view>
      <view v-if="!filteredCalls.length" class="m-empty">暂无该场景下的录音记录</view>
      <view
        v-for="call in filteredCalls"
        :key="call.id"
        class="m-call-card"
        :class="{ 'is-risk': call.riskFlag }"
      >
        <view class="m-call-top">
          <text class="m-tag" :class="call.sceneType === 'NEGOTIATION' ? 'warn' : call.sceneType === 'VISIT_ONSITE' ? 'ok' : ''">{{ sceneLabel(call.sceneType) }}</text>
          <text v-if="call.projectName" class="m-tag">{{ call.projectName }}</text>
          <text class="m-tag" :class="call.validCall ? 'ok' : ''">{{ fmtDuration(call.durationSec) }}</text>
          <text class="m-time">{{ fmtTime(call.startedAt).slice(5, 16) }}</text>
        </view>
        <text class="m-call-who">{{ call.advisorName }} ↔ {{ call.customerName }} ({{ call.customerPhoneMasked }})</text>
        <view class="m-audio-wrap" style="display: flex; gap: 6px; flex-wrap: wrap">
          <button size="mini" class="m-btn primary" @click="togglePlay(call)">
            {{ playingCallId === call.id ? "⏹ 停止回听录音" : `▶ 在线播放通话录音 (${fmtDuration(call.durationSec)})` }}
          </button>
          <button size="mini" class="m-btn soft" @click="openDeep(call.id)">🎯 AI双向解剖</button>
        </view>
        <text v-if="call.aiSummary" class="m-ai-sum">🤖 {{ call.aiSummary }}</text>
        <text v-if="call.riskFlag" class="m-wx-risk">🚨 {{ call.riskReason }}</text>
        <text v-if="call.transcriptText" class="m-trans">{{ call.transcriptText }}</text>
      </view>
    </view>
    <ReMobileCallDeepModal v-model:visible="deepVisible" :call-id="deepCallId" />
  </view>
</template>

<style scoped>
.m-comm-box {
  margin-top: 8px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.m-comm-kpis {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  padding: 8px;
}
.m-kpi {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
}
.k-label {
  font-size: 11px;
  color: #64748b;
}
.k-val {
  font-size: 13px;
  font-weight: 700;
  color: #0f172a;
  margin-top: 2px;
}
.k-val.danger {
  color: #dc2626;
}
.m-comm-actions {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.m-btn {
  margin: 0;
  border-radius: 8px;
  font-size: 12px;
  padding: 0 10px;
  height: 32px;
  line-height: 32px;
}
.m-btn.primary {
  background: #2563eb;
  color: #fff;
}
.m-btn.soft {
  background: #eff6ff;
  color: #1d4ed8;
  border: 1px solid #bfdbfe;
}
.m-inline-form {
  background: #f8fafc;
  border: 1px solid #cbd5e1;
  border-radius: 10px;
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.f-title {
  font-size: 12px;
  font-weight: 600;
  color: #1e293b;
}
.f-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
}
.m-inp {
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  padding: 4px 8px;
  background: #fff;
  width: 100px;
}
.m-area {
  width: 100%;
  min-height: 68px;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  padding: 6px 8px;
  background: #fff;
  font-size: 12.5px;
  box-sizing: border-box;
}
.m-submit {
  background: #16a34a;
  color: #fff;
  font-size: 13px;
  border-radius: 8px;
  height: 36px;
  line-height: 36px;
}
.m-risk-banner {
  background: #fef2f2;
  border: 1px solid #fca5a5;
  color: #b91c1c;
  padding: 8px 10px;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 600;
}
.m-subtabs {
  display: flex;
  gap: 8px;
}
.m-stab {
  flex: 1;
  height: 34px;
  line-height: 34px;
  font-size: 13px;
  border-radius: 8px;
  background: #f1f5f9;
  color: #475569;
  margin: 0;
}
.m-stab.active {
  background: #1e293b;
  color: #fff;
  font-weight: 600;
}
.m-wx-box {
  background: #f1f5f9;
  border-radius: 10px;
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.m-wx-item {
  display: flex;
  flex-direction: column;
  max-width: 90%;
}
.m-wx-item.is-cust {
  align-self: flex-start;
}
.m-wx-item.is-adv {
  align-self: flex-end;
  align-items: flex-end;
}
.m-wx-head {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
  font-size: 11px;
  color: #64748b;
  margin-bottom: 3px;
}
.m-wx-bubble {
  background: #fff;
  border: 1px solid #e2e8f0;
  padding: 8px 10px;
  border-radius: 8px;
  font-size: 13px;
  color: #0f172a;
  line-height: 1.5;
}
.m-wx-item.is-adv .m-wx-bubble {
  background: #dcfce7;
  border-color: #bbf7d0;
}
.m-wx-item.is-risk .m-wx-bubble {
  background: #fef2f2;
  border-color: #fca5a5;
}
.m-wx-bubble.recalled {
  text-decoration: line-through;
}
.m-wx-risk {
  margin-top: 4px;
  font-size: 11.5px;
  color: #dc2626;
  font-weight: 600;
}
.m-calls-box {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.m-call-card {
  background: #fff;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.m-call-top {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.m-tag {
  font-size: 11px;
  padding: 1px 6px;
  border-radius: 4px;
  background: #e2e8f0;
  color: #334155;
}
.m-tag.ok {
  background: #dcfce7;
  color: #15803d;
}
.m-tag.warn {
  background: #fef3c7;
  color: #b45309;
}
.m-time {
  margin-left: auto;
  font-size: 11px;
  color: #64748b;
}
.m-call-who {
  font-size: 13px;
  font-weight: 600;
  color: #0f172a;
}
.m-ai-sum {
  font-size: 12px;
  color: #1e40af;
  background: #eff6ff;
  padding: 6px 8px;
  border-radius: 6px;
}
.m-trans {
  font-size: 12px;
  color: #475569;
  white-space: pre-wrap;
  background: #f8fafc;
  padding: 6px 8px;
  border-radius: 6px;
}
.m-empty {
  text-align: center;
  color: #64748b;
  font-size: 12.5px;
  padding: 16px 0;
}
</style>
