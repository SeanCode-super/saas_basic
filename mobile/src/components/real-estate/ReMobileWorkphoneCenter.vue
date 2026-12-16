<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from "vue";
import { hasReAction, mobileWorkUrl } from "../../utils/re-navigation";
import { reGet, rePost, reUploadFile } from "../../utils/re-queues";
import ReMobileCallDeepModal from "./ReMobileCallDeepModal.vue";

const deepVisible = ref(false);
const deepCallId = ref<number | undefined>(undefined);
function openDeep(id: number) {
  deepCallId.value = id;
  deepVisible.value = true;
}

const props = defineProps<{
  initialMode?: "recordings" | "integrations";
}>();

// 4 层角色权限收口：EC 双推与回调秘钥仅总管理侧/平台超管（governance）可见；队内演练仅店长及以上（manage/assign/lead_dispatch）可见
const isCompanyAdmin = computed(() => hasReAction("governance"));
const isTeamManager = computed(
  () => isCompanyAdmin.value || hasReAction("manage") || hasReAction("assign") || hasReAction("lead_dispatch")
);
const activeTab = ref<"calls" | "wechat" | "devices" | "config">(
  props.initialMode === "integrations" && isCompanyAdmin.value ? "config" : "calls"
);

const loading = ref(false);
const syncing = ref(false);

const callFilter = ref("ALL");
const callSceneFilter = ref("ALL");
const callData = ref<any>(null);
const wxFilter = ref("ALL");
const wxData = ref<any>(null);
const devices = ref<any[]>([]);
const config = ref<any>(null);

const sourceLabels: Record<string, string> = {
  EC_SYNC: "EC双推",
  WORKPHONE_WEBHOOK: "定制工作机",
  WECOM_ARCHIVE: "企微存档",
  APP_LOCAL_UPLOAD: "工作机App直传",
  APP_IMPORT: "微信归档",
  APP_SCREENSHOT_OCR: "微信截图识图",
  WECHAT_SCREENSHOT_OCR: "微信截图识图",
  CLOUD_AXB: "隐私号外呼"
};

const showQuickUpload = ref(false);
const quickSaving = ref(false);
const ocrUploading = ref(false);
const quickForm = reactive({
  customerName: "",
  sceneType: "CALL",
  projectName: "",
  durationSec: "120",
  transcriptText: ""
});

function pickWechatScreenshotHub() {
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
        const form: Record<string, string> = {};
        if (quickForm.customerName.trim()) form.customerName = quickForm.customerName.trim();
        const rows = await reUploadFile<any[]>("workphone/wechat/upload-screenshot", filePath, form);
        uni.showToast({ title: `已识图归档 ${Array.isArray(rows) ? rows.length : 1} 条微信`, icon: "success" });
        activeTab.value = "wechat";
        await loadAll();
      } catch (e: any) {
        uni.showToast({ title: e?.message || "微信截图识图失败", icon: "none" });
      } finally {
        uni.hideLoading();
        ocrUploading.value = false;
      }
    }
  });
}

async function submitQuickCallHub() {
  quickSaving.value = true;
  try {
    await rePost("workphone/calls", {
      sceneType: quickForm.sceneType,
      projectName: quickForm.projectName.trim() || undefined,
      customerName: quickForm.customerName.trim() || "现场客户",
      durationSec: Math.max(1, Number(quickForm.durationSec) || 90),
      direction: "OUTBOUND",
      connectStatus: "CONNECTED",
      transcriptText: quickForm.transcriptText.trim() || undefined,
      sourceChannel: "APP_LOCAL_UPLOAD"
    });
    uni.showToast({ title: "录音记录已上报归档", icon: "success" });
    quickForm.transcriptText = "";
    showQuickUpload.value = false;
    activeTab.value = "calls";
    await loadAll();
  } catch (e: any) {
    uni.showToast({ title: e?.message || "上报失败", icon: "none" });
  } finally {
    quickSaving.value = false;
  }
}

function fmtDuration(sec: number): string {
  const n = Number(sec || 0);
  if (n <= 0) return "0秒";
  const m = Math.floor(n / 60);
  const s = n % 60;
  return m > 0 ? `${m}分${s}秒` : `${s}秒`;
}

function fmtTime(val?: string): string {
  if (!val) return "-";
  return String(val).replace("T", " ").slice(5, 19);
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

async function loadAll() {
  loading.value = true;
  try {
    const [cRes, wRes, dRes, cfgRes] = await Promise.all([
      reGet<any>("workphone/calls/paged", {
        filterType: callFilter.value,
        sceneType: callSceneFilter.value === "ALL" ? undefined : callSceneFilter.value,
        page: 1,
        size: 30
      }),
      reGet<any>("workphone/wechat/paged", { filterType: wxFilter.value, page: 1, size: 40 }),
      reGet<any[]>("workphone/devices"),
      reGet<any>("workphone/config")
    ]);
    callData.value = cRes;
    wxData.value = wRes;
    devices.value = dRes || [];
    config.value = cfgRes;
  } catch (e: any) {
    uni.showToast({ title: e?.message || "加载工作机留痕失败", icon: "none" });
  } finally {
    loading.value = false;
  }
}

async function triggerSync(scenario: "STANDARD" | "RISK_DEMO") {
  syncing.value = true;
  try {
    const res: any = await rePost("workphone/ec/sync", { scenario });
    uni.showToast({ title: res?.message || "同步完成", icon: "none" });
    if (scenario === "RISK_DEMO") {
      wxFilter.value = "RISK";
      activeTab.value = "wechat";
    }
    await loadAll();
  } catch (e: any) {
    uni.showToast({ title: e?.message || "同步失败", icon: "none" });
  } finally {
    syncing.value = false;
  }
}

function copyUrl(url?: string) {
  if (!url) return;
  uni.setClipboardData({
    data: url,
    success: () => uni.showToast({ title: "回调地址已复制", icon: "success" })
  });
}

function openCustomer(oppId?: number) {
  if (!oppId) return;
  uni.navigateTo({ url: mobileWorkUrl("customers", "opportunities", oppId) });
}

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
    uni.showToast({ title: "录音加载失败", icon: "none" });
  });
  audioCtx.play();
}

onBeforeUnmount(() => stopAudio());
onMounted(() => void loadAll());
</script>

<template>
  <view class="m-wp-center">
    <!-- 顶部汇总条 -->
    <view class="m-wp-hero">
      <view class="m-wp-kpis">
        <view class="kpi">
          <text class="num">{{ callData?.totalCalls ?? 0 }}/{{ callData?.validCalls ?? 0 }}</text>
          <text class="lbl">总呼/有效通次</text>
        </view>
        <view class="kpi">
          <text class="num">{{ wxData?.totalMessages ?? 0 }}</text>
          <text class="lbl">微信存档条数</text>
        </view>
        <view class="kpi">
          <text class="num danger">{{ (callData?.riskCallCount || 0) + (wxData?.riskMessageCount || 0) }}</text>
          <text class="lbl">防飞单预警</text>
        </view>
        <view class="kpi">
          <text class="num ok">{{ devices.length }}台</text>
          <text class="lbl">EC/定制机在线</text>
        </view>
      </view>
      <view class="m-wp-top-btns">
        <button size="mini" class="btn-pri" :disabled="ocrUploading" @click="pickWechatScreenshotHub">
          {{ ocrUploading ? "识图中…" : "微信截图AI识图" }}
        </button>
        <button size="mini" class="btn-soft" @click="showQuickUpload = !showQuickUpload">
          {{ showQuickUpload ? "收起上报" : "+上报录音" }}
        </button>
        <button size="mini" class="btn-soft" :disabled="syncing" @click="triggerSync('STANDARD')">
          {{ syncing ? "同步中…" : "同步EC" }}
        </button>
      </view>
    </view>

    <!-- 总页快捷全场景录音上报面板 -->
    <view v-if="showQuickUpload" class="m-card">
      <text class="strong">快捷上报录音（电话 / 现场带看 / 坐下谈单）</text>
      <view class="m-filter-pills">
        <button size="mini" :class="{ on: quickForm.sceneType === 'CALL' }" @click="quickForm.sceneType = 'CALL'">电话</button>
        <button size="mini" :class="{ on: quickForm.sceneType === 'VISIT_ONSITE' }" @click="quickForm.sceneType = 'VISIT_ONSITE'">现场带看</button>
        <button size="mini" :class="{ on: quickForm.sceneType === 'NEGOTIATION' }" @click="quickForm.sceneType = 'NEGOTIATION'">坐下谈单</button>
      </view>
      <input v-model="quickForm.customerName" class="m-inp" placeholder="客户称呼（如：周先生）" />
      <input v-if="quickForm.sceneType !== 'CALL'" v-model="quickForm.projectName" class="m-inp" placeholder="楼盘名称（选填）" />
      <input v-model="quickForm.durationSec" type="number" class="m-inp" placeholder="录音时长（秒）" />
      <textarea v-model="quickForm.transcriptText" class="m-area" placeholder="选填：粘贴语音转写或核心纪要" />
      <button size="mini" class="btn-pri" :disabled="quickSaving" @click="submitQuickCallHub">
        {{ quickSaving ? "归档中…" : "提交归档并触发 AI 剖析" }}
      </button>
    </view>

    <!-- 移动标签页（EC双推地址仅总管理侧/平台超管可见） -->
    <view class="m-wp-tabs" :style="{ gridTemplateColumns: isCompanyAdmin ? 'repeat(4, 1fr)' : 'repeat(3, 1fr)' }">
      <button class="tab" :class="{ active: activeTab === 'calls' }" @click="activeTab = 'calls'">通话录音</button>
      <button class="tab" :class="{ active: activeTab === 'wechat' }" @click="activeTab = 'wechat'">微信留痕</button>
      <button class="tab" :class="{ active: activeTab === 'devices' }" @click="activeTab = 'devices'">定制手机</button>
      <button v-if="isCompanyAdmin" class="tab" :class="{ active: activeTab === 'config' }" @click="activeTab = 'config'">EC双推地址</button>
    </view>

    <view v-if="loading" class="m-empty">正在读取数据…</view>

    <!-- 1. 全触点录音列表（电话外呼 + 现场带看 + 案场谈单） -->
    <view v-else-if="activeTab === 'calls'" class="m-wp-section">
      <view class="m-filter-pills">
        <button size="mini" :class="{ on: callSceneFilter === 'ALL' }" @click="callSceneFilter = 'ALL'; loadAll()">全部场景</button>
        <button size="mini" :class="{ on: callSceneFilter === 'CALL' }" @click="callSceneFilter = 'CALL'; loadAll()">📞 电话</button>
        <button size="mini" :class="{ on: callSceneFilter === 'VISIT_ONSITE' }" @click="callSceneFilter = 'VISIT_ONSITE'; loadAll()">🏠 现场带看</button>
        <button size="mini" :class="{ on: callSceneFilter === 'NEGOTIATION' }" @click="callSceneFilter = 'NEGOTIATION'; loadAll()">🤝 案场谈单</button>
      </view>
      <view class="m-filter-pills">
        <button size="mini" :class="{ on: callFilter === 'ALL' }" @click="callFilter = 'ALL'; loadAll()">全部状态</button>
        <button size="mini" :class="{ on: callFilter === 'VALID' }" @click="callFilter = 'VALID'; loadAll()">有效跟进</button>
        <button size="mini" :class="{ on: callFilter === 'SHORT' }" @click="callFilter = 'SHORT'; loadAll()">未达标短呼</button>
        <button size="mini" :class="{ on: callFilter === 'RISK' }" @click="callFilter = 'RISK'; loadAll()">疑似飞单</button>
      </view>
      <view v-if="!callData?.items?.length" class="m-empty">当前筛选下暂无录音记录</view>
      <view v-for="c in callData?.items || []" :key="c.id" class="m-card" :class="{ 'risk-border': c.riskFlag }">
        <view class="c-head">
          <text class="badge" :class="c.sceneType === 'NEGOTIATION' ? 'warn' : c.sceneType === 'VISIT_ONSITE' ? 'ok' : ''">
            {{ c.sceneType === "NEGOTIATION" ? "🤝 案场谈单" : c.sceneType === "VISIT_ONSITE" ? "🏠 现场带看" : "📞 电话外呼" }}
          </text>
          <text v-if="c.projectName" class="badge">{{ c.projectName }}</text>
          <text class="badge" :class="c.validCall ? 'ok' : ''">{{ fmtDuration(c.durationSec) }}</text>
          <text class="time">{{ fmtTime(c.startedAt) }}</text>
        </view>
        <view class="c-who" @click="openCustomer(c.opportunityId)">
          <text class="strong">{{ c.advisorName }} ↔ {{ c.customerName }}</text>
          <text class="sub"> ({{ c.customerPhoneMasked }}) ›</text>
        </view>
        <view style="margin: 4px 0; display: flex; gap: 6px; flex-wrap: wrap">
          <button size="mini" class="btn-pri" @click="togglePlay(c)">
            {{ playingCallId === c.id ? "⏹ 停止播放录音" : `▶ 播放通话录音 (${fmtDuration(c.durationSec)})` }}
          </button>
          <button size="mini" class="btn-soft" @click="openDeep(c.id)">🎯 AI双向解剖</button>
        </view>
        <text v-if="c.aiSummary" class="ai-box">🤖 {{ c.aiSummary }}</text>
        <text v-if="c.riskFlag" class="risk-box">🚨 {{ c.riskReason }}</text>
      </view>
    </view>

    <!-- 2. 微信聊天记录审计 -->
    <view v-else-if="activeTab === 'wechat'" class="m-wp-section">
      <view class="m-filter-pills">
        <button size="mini" :class="{ on: wxFilter === 'ALL' }" @click="wxFilter = 'ALL'; loadAll()">全部消息</button>
        <button size="mini" :class="{ on: wxFilter === 'RISK' }" @click="wxFilter = 'RISK'; loadAll()">飞单预警 ({{ wxData?.riskMessageCount || 0 }})</button>
        <button size="mini" :class="{ on: wxFilter === 'RECALLED' }" @click="wxFilter = 'RECALLED'; loadAll()">撤回留底 ({{ wxData?.recalledCount || 0 }})</button>
      </view>
      <view v-if="!wxData?.items?.length" class="m-empty">当前筛选下暂无微信存档消息</view>
      <view v-for="w in wxData?.items || []" :key="w.id" class="m-card" :class="{ 'risk-border': w.riskFlag }">
        <view class="c-head">
          <text class="badge">{{ w.senderRole === "ADVISOR" ? "顾问发出" : "客户发来" }}</text>
          <text class="badge">{{ sourceLabels[w.sourceChannel] || w.sourceChannel }}</text>
          <text v-if="w.recalled" class="badge warn">已撤回·留底</text>
          <text class="time">{{ fmtTime(w.sentAt) }}</text>
        </view>
        <view class="c-who" @click="openCustomer(w.opportunityId)">
          <text class="strong">{{ w.advisorName }} ↔ {{ w.customerWechatNick || w.customerName }} ›</text>
        </view>
        <text class="wx-content" :class="{ strike: w.recalled }">{{ w.contentText }}</text>
        <text v-if="w.riskFlag" class="risk-box">⚠️ {{ w.riskReason }}</text>
      </view>
    </view>

    <!-- 3. 定制工作手机绑定台账 -->
    <view v-else-if="activeTab === 'devices'" class="m-wp-section">
      <view v-if="!devices.length" class="m-empty">暂未绑定定制工作手机</view>
      <view v-for="d in devices" :key="d.id" class="m-card">
        <view class="c-head">
          <text class="strong">{{ d.deviceModel }}</text>
          <text class="badge ok">{{ d.deviceStatus === "ONLINE" ? "双推在线" : d.deviceStatus }}</text>
        </view>
        <text class="meta-line">设备号：{{ d.deviceCode }} · 本机号：{{ d.workPhone || "-" }}</text>
        <text class="meta-line">工作微信：{{ d.wechatNickname || "-" }} ({{ d.wechatId || "-" }})</text>
        <text class="meta-line">EC坐席ID：{{ d.ecUserId || "-" }} · 领用人：{{ d.boundUserName || "待分配" }}</text>
        <text class="meta-line">累计采集：通话 {{ d.callCount }} 通 · 微信 {{ d.wechatCount }} 条</text>
      </view>
    </view>

    <!-- 4. EC 双推与回调地址查看 -->
    <view v-else class="m-wp-section">
      <view class="m-card">
        <text class="strong">双推并行模式：{{ config?.dualForwardEnabled ? "✅ 已开启（EC原软件与天枢同时收数据）" : "单向接收" }}</text>
        <text class="meta-line">EC 企业ID (corpId)：{{ config?.ecCorpId || "未填写" }}</text>
        <text class="meta-line">EC 应用ID (appId)：{{ config?.ecAppId || "未填写" }}</text>
        <text class="meta-line">有效跟进通时门槛：≥ {{ config?.validCallMinSeconds || 30 }} 秒自动顺延公海保护期</text>
      </view>
      <view class="m-card">
        <text class="strong">① EC 开放平台统一 Webhook 地址</text>
        <text class="code-line">{{ config?.ecWebhookUrl }}</text>
        <button size="mini" class="btn-pri" @click="copyUrl(config?.ecWebhookUrl)">一键复制 EC 回调地址</button>
      </view>
      <view class="m-card">
        <text class="strong">② 定制工作机通话录音回调地址</text>
        <text class="code-line">{{ config?.callWebhookUrl }}</text>
        <button size="mini" class="btn-soft" @click="copyUrl(config?.callWebhookUrl)">复制录音回调地址</button>
      </view>
      <view class="m-card">
        <text class="strong">③ 定制工作机微信消息回调地址</text>
        <text class="code-line">{{ config?.wechatWebhookUrl }}</text>
        <button size="mini" class="btn-soft" @click="copyUrl(config?.wechatWebhookUrl)">复制微信回调地址</button>
      </view>
    </view>

    <ReMobileCallDeepModal v-model:visible="deepVisible" :call-id="deepCallId" />
  </view>
</template>

<style scoped>
.m-wp-center {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-bottom: 20px;
}
.m-wp-hero {
  background: linear-gradient(135deg, #0f172a, #1e3a8a);
  border-radius: 12px;
  padding: 12px;
  color: #fff;
}
.m-wp-kpis {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
  margin-bottom: 10px;
}
.kpi {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
}
.kpi .num {
  font-size: 15px;
  font-weight: 700;
}
.kpi .num.danger {
  color: #fca5a5;
}
.kpi .num.ok {
  color: #86efac;
}
.kpi .lbl {
  font-size: 11px;
  opacity: 0.85;
  margin-top: 2px;
}
.m-wp-top-btns {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.m-inp {
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  padding: 6px 8px;
  background: #f8fafc;
  font-size: 12.5px;
}
.m-area {
  width: 100%;
  min-height: 60px;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  padding: 6px 8px;
  background: #f8fafc;
  font-size: 12.5px;
  box-sizing: border-box;
}
.btn-pri {
  margin: 0;
  background: #3b82f6;
  color: #fff;
  border-radius: 8px;
}
.btn-warn {
  margin: 0;
  background: #ef4444;
  color: #fff;
  border-radius: 8px;
}
.btn-soft {
  margin: 0;
  background: #eff6ff;
  color: #1d4ed8;
  border-radius: 8px;
}
.m-wp-tabs {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
}
.m-wp-tabs .tab {
  margin: 0;
  height: 36px;
  line-height: 36px;
  font-size: 12.5px;
  border-radius: 8px;
  background: #f1f5f9;
  color: #475569;
  padding: 0;
}
.m-wp-tabs .tab.active {
  background: #1e293b;
  color: #fff;
  font-weight: 600;
}
.m-wp-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.m-filter-pills {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.m-filter-pills button {
  margin: 0;
  background: #f1f5f9;
  color: #475569;
  border-radius: 999px;
}
.m-filter-pills button.on {
  background: #2563eb;
  color: #fff;
}
.m-card {
  background: #fff;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.m-card.risk-border {
  border-color: #fca5a5;
  background: #fffafa;
}
.c-head {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.badge {
  font-size: 11px;
  padding: 1px 6px;
  border-radius: 4px;
  background: #e2e8f0;
  color: #334155;
}
.badge.ok {
  background: #dcfce7;
  color: #15803d;
}
.badge.warn {
  background: #fef3c7;
  color: #b45309;
}
.time {
  margin-left: auto;
  font-size: 11px;
  color: #64748b;
}
.strong {
  font-size: 13.5px;
  font-weight: 600;
  color: #0f172a;
}
.sub {
  font-size: 12px;
  color: #2563eb;
}
.ai-box {
  font-size: 12px;
  color: #1e40af;
  background: #eff6ff;
  padding: 6px 8px;
  border-radius: 6px;
}
.risk-box {
  font-size: 12px;
  color: #dc2626;
  background: #fee2e2;
  padding: 5px 8px;
  border-radius: 6px;
  font-weight: 600;
}
.wx-content {
  font-size: 13px;
  color: #1e293b;
  line-height: 1.5;
}
.wx-content.strike {
  text-decoration: line-through;
  color: #64748b;
}
.meta-line {
  font-size: 12px;
  color: #475569;
}
.code-line {
  font-size: 11.5px;
  color: #1d4ed8;
  background: #eff6ff;
  padding: 6px 8px;
  border-radius: 6px;
  word-break: break-all;
}
.m-empty {
  text-align: center;
  color: #64748b;
  font-size: 13px;
  padding: 20px 0;
}
</style>
