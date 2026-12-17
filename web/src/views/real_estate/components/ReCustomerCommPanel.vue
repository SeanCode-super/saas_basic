<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from "vue";
import { ElMessage } from "element-plus";
import {
  getCustomerWorkphoneTimeline,
  importBatchWorkphoneWechat,
  resolveWorkphoneAudioUrl,
  triggerEcDualSync,
  uploadWechatScreenshot,
  uploadWorkphoneCallAudio,
  type CustomerCommTimelineResponse
} from "@/api/modules/real-estate-workphone";
import ReCallDeepAnalysisDrawer from "./ReCallDeepAnalysisDrawer.vue";
import ReCustomerAudioHub from "./ReCustomerAudioHub.vue";

const deepVisible = ref(false);
const deepCallId = ref<number | undefined>(undefined);
function openDeep(callId: number) {
  deepCallId.value = callId;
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
const activeSubTab = ref<"wechat" | "calls" | "synthesis">("synthesis");
const timeline = ref<CustomerCommTimelineResponse | null>(null);

const importVisible = ref(false);
const importMode = ref<"screenshot" | "text">("screenshot");
const importSaving = ref(false);
const rawChatText = ref("");
const selectedScreenshot = ref<File | null>(null);
const screenshotPreviewUrl = ref("");

const uploadVisible = ref(false);
const uploadSaving = ref(false);
const selectedFile = ref<File | null>(null);
const uploadForm = reactive({
  sceneType: "CALL",
  projectName: "",
  durationSec: 86,
  direction: "OUTBOUND",
  transcriptText: ""
});

const sceneFilter = ref<"ALL" | "CALL" | "VISIT_ONSITE" | "NEGOTIATION">("ALL");
const filteredCalls = computed(() => {
  const list = timeline.value?.calls || [];
  if (sceneFilter.value === "ALL") return list;
  return list.filter((c) => (c.sceneType || "CALL") === sceneFilter.value);
});
function sceneLabel(sceneType?: string): string {
  if (sceneType === "VISIT_ONSITE") return "现场带看录音";
  if (sceneType === "NEGOTIATION") return "案场谈单录音";
  return "电话外呼录音";
}
function sceneTagType(sceneType?: string): "warning" | "danger" | "primary" {
  if (sceneType === "VISIT_ONSITE") return "warning";
  if (sceneType === "NEGOTIATION") return "danger";
  return "primary";
}

const sourceLabels: Record<string, string> = {
  EC_SYNC: "EC双推同步",
  WORKPHONE_WEBHOOK: "定制工作机直推",
  WECOM_ARCHIVE: "企微会话存档",
  APP_LOCAL_UPLOAD: "工作机App直传",
  APP_IMPORT: "微信转发归档",
  APP_SCREENSHOT_OCR: "微信截图识图",
  WECHAT_SCREENSHOT_OCR: "微信截图识图",
  CLOUD_AXB: "隐私号云外呼"
};

function formatDuration(sec: number): string {
  if (!sec || sec <= 0) return "0秒";
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}分${s}秒` : `${s}秒`;
}

function formatTime(val?: string): string {
  if (!val) return "-";
  return String(val).replace("T", " ").slice(0, 19);
}

const totalDurationLabel = computed(() => formatDuration(timeline.value?.totalDurationSec || 0));

async function loadData() {
  if (!props.opportunityId) return;
  loading.value = true;
  try {
    timeline.value = await getCustomerWorkphoneTimeline(props.opportunityId);
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || "读取客户通话与微信记录失败");
  } finally {
    loading.value = false;
  }
}

async function handleEcSync() {
  syncing.value = true;
  try {
    const res = await triggerEcDualSync({ opportunityId: props.opportunityId, scenario: "STANDARD" });
    ElMessage.success(res.message);
    await loadData();
    emit("synced");
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || "EC 同步触发失败");
  } finally {
    syncing.value = false;
  }
}

function onPickScreenshot(ev: Event) {
  const input = ev.target as HTMLInputElement;
  const f = input.files?.[0] || null;
  selectedScreenshot.value = f;
  if (screenshotPreviewUrl.value) {
    URL.revokeObjectURL(screenshotPreviewUrl.value);
    screenshotPreviewUrl.value = "";
  }
  if (f) {
    screenshotPreviewUrl.value = URL.createObjectURL(f);
  }
}

async function submitBatchWechat() {
  if (importMode.value === "screenshot") {
    if (!selectedScreenshot.value) {
      ElMessage.warning("请先选择微信聊天截图（支持 PNG / JPG / WebP）");
      return;
    }
    importSaving.value = true;
    try {
      const fd = new FormData();
      fd.append("file", selectedScreenshot.value);
      fd.append("opportunityId", String(props.opportunityId));
      if (props.customerName) fd.append("customerName", props.customerName);
      const rows = await uploadWechatScreenshot(fd);
      ElMessage.success(`AI 视觉识图已解析归档 ${rows.length} 条微信对话，并已并入客户全渠道研判`);
      selectedScreenshot.value = null;
      if (screenshotPreviewUrl.value) {
        URL.revokeObjectURL(screenshotPreviewUrl.value);
        screenshotPreviewUrl.value = "";
      }
      importVisible.value = false;
      activeSubTab.value = "wechat";
      await loadData();
      emit("synced");
    } catch (e: any) {
      ElMessage.error(e?.response?.data?.message || e?.message || "微信截图识图失败");
    } finally {
      importSaving.value = false;
    }
    return;
  }

  if (!rawChatText.value.trim()) {
    ElMessage.warning("请粘贴微信聊天记录内容");
    return;
  }
  importSaving.value = true;
  try {
    const rows = await importBatchWorkphoneWechat({
      opportunityId: props.opportunityId,
      rawChatText: rawChatText.value,
      sourceChannel: "APP_IMPORT"
    });
    ElMessage.success(`已归档 ${rows.length} 条微信对话并完成防飞单扫描`);
    rawChatText.value = "";
    importVisible.value = false;
    activeSubTab.value = "wechat";
    await loadData();
    emit("synced");
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || "归档微信记录失败");
  } finally {
    importSaving.value = false;
  }
}

function onPickAudio(ev: Event) {
  const input = ev.target as HTMLInputElement;
  selectedFile.value = input.files?.[0] || null;
}

async function submitAudioUpload() {
  if (!selectedFile.value) {
    ElMessage.warning("请先选择手机录音文件（支持 mp3/wav/m4a/amr）");
    return;
  }
  uploadSaving.value = true;
  try {
    const fd = new FormData();
    fd.append("file", selectedFile.value);
    fd.append("opportunityId", String(props.opportunityId));
    if (props.customerName) fd.append("customerName", props.customerName);
    fd.append("durationSec", String(uploadForm.durationSec || 60));
    fd.append("direction", uploadForm.direction);
    fd.append("sceneType", uploadForm.sceneType || "CALL");
    if (uploadForm.projectName.trim()) {
      fd.append("projectName", uploadForm.projectName.trim());
    }
    if (uploadForm.transcriptText.trim()) {
      fd.append("transcriptText", uploadForm.transcriptText.trim());
    }
    await uploadWorkphoneCallAudio(fd);
    ElMessage.success("全场景录音已上传归档，AI 已生成质检摘要");
    uploadVisible.value = false;
    selectedFile.value = null;
    uploadForm.transcriptText = "";
    activeSubTab.value = "calls";
    await loadData();
    emit("synced");
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || "上传录音失败");
  } finally {
    uploadSaving.value = false;
  }
}

watch(() => props.opportunityId, () => void loadData(), { immediate: true });
onMounted(() => void loadData());
</script>

<template>
  <div v-loading="loading" class="re-comm-panel">
    <!-- 顶部真实跟进指标与双推操作栏 -->
    <div class="re-comm-summary-bar">
      <div class="re-comm-kpis">
        <div class="re-comm-kpi">
          <span class="label">通话总计 / 有效通次</span>
          <strong>{{ timeline?.totalCalls ?? 0 }} 通 / <em class="ok">{{ timeline?.validCalls ?? 0 }} 有效</em></strong>
        </div>
        <div class="re-comm-kpi">
          <span class="label">累计真实通时</span>
          <strong>{{ totalDurationLabel }}</strong>
        </div>
        <div class="re-comm-kpi">
          <span class="label">微信存档消息</span>
          <strong>{{ timeline?.totalWechatMsgs ?? 0 }} 条</strong>
        </div>
        <div class="re-comm-kpi">
          <span class="label">防飞单预警</span>
          <strong :class="{ danger: (timeline?.riskCount || 0) > 0 }">
            {{ timeline?.riskCount ?? 0 }} 条
          </strong>
        </div>
      </div>
      <div class="re-comm-actions">
        <el-button size="small" type="primary" :loading="syncing" @click="handleEcSync">
          EC / 工作机立即同步
        </el-button>
        <el-button size="small" @click="uploadVisible = true">上传电话/带看/谈单录音</el-button>
        <el-button size="small" @click="importVisible = true">导入微信（截图/文本）</el-button>
      </div>
    </div>

    <el-alert
      v-if="(timeline?.riskCount || 0) > 0"
      type="error"
      show-icon
      :closable="false"
      style="margin-bottom: 10px"
      title="检测到该客户名下存在疑似私单 / 返佣违规或撤回敏感消息，系统已强制留底并推送店长审计！"
    />

    <el-radio-group v-model="activeSubTab" size="small" style="margin-bottom: 12px">
      <el-radio-button value="synthesis">
        全阶段录音综合研判（{{ timeline?.calls?.length || 0 }}）
      </el-radio-button>
      <el-radio-button value="wechat">
        微信会话还原（{{ timeline?.wechatMessages?.length || 0 }}）
      </el-radio-button>
      <el-radio-button value="calls">
        原始录音列表（{{ timeline?.calls?.length || 0 }}）
      </el-radio-button>
    </el-radio-group>

    <!-- 视图 0：以客户为中心的多阶段录音逐一剖析与跨阶段合并研判 -->
    <ReCustomerAudioHub v-if="activeSubTab === 'synthesis'" :opportunity-id="opportunityId" />

    <!-- 视图 A：仿真微信聊天气泡窗口 -->
    <div v-else-if="activeSubTab === 'wechat'" class="re-wx-window">
      <el-empty
        v-if="!timeline?.wechatMessages?.length"
        description="暂无该客户的微信存档消息，定制机或EC产生聊天后将自动同步至此"
      />
      <div v-else class="re-wx-stream">
        <div
          v-for="msg in timeline.wechatMessages"
          :key="msg.id"
          class="re-wx-row"
          :class="[msg.senderRole === 'ADVISOR' ? 'is-advisor' : 'is-customer', { 'is-risk': msg.riskFlag }]"
        >
          <div class="re-wx-meta">
            <span class="who">
              {{ msg.senderRole === "ADVISOR" ? `顾问 · ${msg.advisorName}` : `客户 · ${msg.customerWechatNick || msg.customerName}` }}
            </span>
            <el-tag size="small" effect="plain" type="info">
              {{ sourceLabels[msg.sourceChannel] || msg.sourceChannel }}
            </el-tag>
            <el-tag v-if="msg.dualForwarded" size="small" type="success" effect="light">EC双推同步</el-tag>
            <el-tag v-if="msg.recalled" size="small" type="warning" effect="dark">已撤回·存档留底</el-tag>
            <span class="time">{{ formatTime(msg.sentAt) }}</span>
          </div>
          <div class="re-wx-bubble" :class="{ recalled: msg.recalled }">
            <div class="content">{{ msg.contentText }}</div>
            <div v-if="msg.riskFlag" class="risk-banner">合规提醒：{{ msg.riskReason }}</div>
          </div>
        </div>
      </div>
    </div>

    <!-- 视图 B：历次全触点录音（电话 + 现场带看 + 案场谈单）在线播放 + AI 语音转写 -->
    <div v-else class="re-call-list">
      <div style="margin-bottom: 6px">
        <el-radio-group v-model="sceneFilter" size="small">
          <el-radio-button value="ALL">全部录音 ({{ timeline?.calls?.length || 0 }})</el-radio-button>
          <el-radio-button value="CALL">电话外呼</el-radio-button>
          <el-radio-button value="VISIT_ONSITE">现场带看</el-radio-button>
          <el-radio-button value="NEGOTIATION">案场谈单</el-radio-button>
        </el-radio-group>
      </div>
      <el-empty
        v-if="!filteredCalls.length"
        description="暂无该场景下的录音记录，支持点击上方按钮上传电话、带看或案场谈单录音"
      />
      <el-card
        v-for="call in filteredCalls"
        :key="call.id"
        shadow="never"
        class="re-call-card"
        :class="{ 'is-risk-card': call.riskFlag }"
      >
        <div class="re-call-head">
          <div class="re-call-title">
            <el-tag :type="sceneTagType(call.sceneType)" size="small" effect="dark">
              {{ sceneLabel(call.sceneType) }}
            </el-tag>
            <el-tag v-if="call.projectName" size="small" type="info" effect="plain">
              {{ call.projectName }}
            </el-tag>
            <el-tag v-if="(call.sceneType || 'CALL') === 'CALL'" :type="call.direction === 'INBOUND' ? 'success' : 'primary'" size="small">
              {{ call.direction === "INBOUND" ? "客户呼入" : "顾问外呼" }}
            </el-tag>
            <strong>{{ call.advisorName }} ↔ {{ call.customerName }} ({{ call.customerPhoneMasked }})</strong>
            <el-tag :type="call.validCall ? 'success' : 'info'" size="small" effect="dark">
              {{ call.validCall ? `有效跟进 · ${formatDuration(call.durationSec)}` : `未达标短呼 · ${formatDuration(call.durationSec)} (<${timeline?.validCallMinSeconds || 30}秒)` }}
            </el-tag>
            <el-tag size="small" effect="plain">{{ sourceLabels[call.sourceChannel] || call.sourceChannel }}</el-tag>
            <el-tag v-if="call.autoFollowupWritten" size="small" type="success" effect="plain">已自动顺延保护期</el-tag>
          </div>
          <span class="re-call-time">{{ formatTime(call.startedAt) }}</span>
        </div>

        <div class="re-audio-box">
          <audio :src="resolveWorkphoneAudioUrl(call.recordingUrl)" controls preload="none" class="re-audio-player" />
          <el-button size="small" type="primary" plain @click="openDeep(call.id)">AI 录音分析</el-button>
          <span v-if="call.deviceCode" class="device-hint">采集设备：{{ call.deviceCode }} {{ call.workPhone ? `(${call.workPhone})` : "" }}</span>
        </div>

        <div v-if="call.aiSummary" class="re-ai-summary">
          <strong>AI 录音质检摘要：</strong>{{ call.aiSummary }}
        </div>
        <div v-if="call.riskFlag" class="re-risk-alert">
          合规预警：{{ call.riskReason }}
        </div>
        <details v-if="call.transcriptText" class="re-transcript-details">
          <summary>查看完整语音转写对话原文</summary>
          <pre class="re-transcript-pre">{{ call.transcriptText }}</pre>
        </details>
      </el-card>
    </div>

    <!-- 弹窗 1：导入微信聊天记录（支持截图 AI 识图 + 粘贴文本） -->
    <el-dialog v-model="importVisible" title="导入 / 归档微信聊天记录" width="560px" append-to-body>
      <div style="margin-bottom: 12px">
        <el-radio-group v-model="importMode" size="small">
          <el-radio-button value="screenshot">上传微信截图（AI 自动识图）</el-radio-button>
          <el-radio-button value="text">粘贴合并转发文本</el-radio-button>
        </el-radio-group>
      </div>

      <template v-if="importMode === 'screenshot'">
        <p style="margin: 0 0 10px; font-size: 13px; color: #64748b">
          直接上传微信聊天截图（PNG / JPG / WebP），AI 视觉模型将自动按气泡左右位置区分<strong>客户（左侧白底）</strong>与<strong>顾问（右侧绿底）</strong>，逐条归档并执行防飞单扫描、同步更新全渠道研判。
        </p>
        <label class="el-button el-button--primary el-button--small is-plain" style="cursor: pointer">
          选择微信聊天截图
          <input type="file" accept="image/png,image/jpeg,image/webp,image/*" style="display: none" @change="onPickScreenshot" />
        </label>
        <div v-if="screenshotPreviewUrl" style="margin-top: 10px; max-height: 260px; overflow: auto; border: 1px solid #e2e8f0; border-radius: 8px; padding: 6px; background: #f8fafc">
          <img :src="screenshotPreviewUrl" alt="微信截图预览" style="max-width: 100%; display: block; border-radius: 4px" />
        </div>
      </template>

      <template v-else>
        <p style="margin: 0 0 8px; font-size: 13px; color: #64748b">
          支持个人微信多选「合并转发」文本粘贴，每行一条（如 <code>客户：周六有空看房</code> / <code>顾问：我帮您提前报备</code>），系统将自动还原气泡并执行防飞单质检。
        </p>
        <el-input
          v-model="rawChatText"
          type="textarea"
          :rows="6"
          placeholder="客户：中海寰宇未来125平还有中间楼层吗？&#10;顾问：目前8号楼11层和15层都在售，总价776万，周六带您实地看下采光？&#10;客户：可以，周六上午10点见。"
        />
      </template>

      <template #footer>
        <el-button @click="importVisible = false">取消</el-button>
        <el-button type="primary" :loading="importSaving" @click="submitBatchWechat">
          {{ importMode === "screenshot" ? "AI 识图解析并归档" : "立即解析并归档" }}
        </el-button>
      </template>
    </el-dialog>

    <!-- 弹窗 2：上传全场景录音（电话 / 现场带看 / 案场谈单） -->
    <el-dialog v-model="uploadVisible" title="上传全触点录音（电话 / 现场带看 / 案场谈单）" width="520px" append-to-body>
      <el-form label-width="96px" size="small">
        <el-form-item label="录音场景" required>
          <el-radio-group v-model="uploadForm.sceneType">
            <el-radio-button value="CALL">电话外呼</el-radio-button>
            <el-radio-button value="VISIT_ONSITE">现场带看</el-radio-button>
            <el-radio-button value="NEGOTIATION">案场谈单</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item v-if="uploadForm.sceneType !== 'CALL'" label="涉及楼盘">
          <el-input v-model="uploadForm.projectName" placeholder="如：中海·寰宇未来" />
        </el-form-item>
        <el-form-item label="录音音频文件" required>
          <label class="el-button el-button--primary el-button--small is-plain" style="cursor: pointer">
            选择录音音频文件
            <input type="file" accept=".mp3,.wav,.m4a,.aac,.amr,.ogg,.webm,audio/*" style="display: none" @change="onPickAudio" />
          </label>
        </el-form-item>
        <el-form-item v-if="uploadForm.sceneType === 'CALL'" label="呼叫方向">
          <el-radio-group v-model="uploadForm.direction">
            <el-radio value="OUTBOUND">顾问外呼</el-radio>
            <el-radio value="INBOUND">客户呼入</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="录音秒数">
          <el-input-number v-model="uploadForm.durationSec" :min="1" :max="7200" />
          <span style="margin-left: 8px; color: #64748b; font-size: 12px">带看/谈单录音自动识别多决策人站队</span>
        </el-form-item>
        <el-form-item label="对话原文(选填)">
          <el-input v-model="uploadForm.transcriptText" type="textarea" :rows="3" placeholder="可粘贴【顾问】【太太】【先生】多角色转写文本，留空自动生成摘要" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="uploadVisible = false">取消</el-button>
        <el-button type="primary" :loading="uploadSaving" @click="submitAudioUpload">上传并入档</el-button>
      </template>
    </el-dialog>
    <ReCallDeepAnalysisDrawer v-model="deepVisible" :call-id="deepCallId" />
  </div>
</template>

<style scoped>
.re-comm-panel {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.re-comm-summary-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  padding: 12px 14px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
}
.re-comm-kpis {
  display: flex;
  gap: 20px;
  flex-wrap: wrap;
}
.re-comm-kpi {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.re-comm-kpi .label {
  font-size: 12px;
  color: #64748b;
}
.re-comm-kpi strong {
  font-size: 15px;
  color: #0f172a;
}
.re-comm-kpi em.ok {
  font-style: normal;
  color: #16a34a;
}
.re-comm-kpi strong.danger {
  color: #dc2626;
}
.re-comm-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.re-wx-window {
  background: #f1f5f9;
  border-radius: 10px;
  padding: 14px;
  max-height: 460px;
  overflow-y: auto;
  border: 1px solid #e2e8f0;
}
.re-wx-stream {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.re-wx-row {
  display: flex;
  flex-direction: column;
  max-width: 82%;
}
.re-wx-row.is-customer {
  align-self: flex-start;
}
.re-wx-row.is-advisor {
  align-self: flex-end;
  align-items: flex-end;
}
.re-wx-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  margin-bottom: 4px;
  font-size: 12px;
  color: #64748b;
}
.re-wx-bubble {
  padding: 10px 14px;
  border-radius: 10px;
  background: #ffffff;
  color: #1e293b;
  font-size: 13.5px;
  line-height: 1.55;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.06);
  border: 1px solid #e2e8f0;
}
.re-wx-row.is-advisor .re-wx-bubble {
  background: #dcfce7;
  border-color: #bbf7d0;
}
.re-wx-row.is-risk .re-wx-bubble {
  background: #fef2f2;
  border-color: #fca5a5;
}
.re-wx-bubble.recalled .content {
  text-decoration: line-through;
  opacity: 0.88;
}
.risk-banner {
  margin-top: 6px;
  padding-top: 6px;
  border-top: 1px dashed #f87171;
  color: #dc2626;
  font-size: 12px;
  font-weight: 600;
}
.re-call-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.re-call-card {
  border-radius: 10px;
}
.re-call-card.is-risk-card {
  border-color: #fca5a5;
  background: #fffafa;
}
.re-call-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 8px;
}
.re-call-title {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.re-call-time {
  font-size: 12px;
  color: #64748b;
}
.re-audio-box {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  margin: 8px 0;
}
.re-audio-player {
  height: 36px;
  width: 320px;
  max-width: 100%;
}
.device-hint {
  font-size: 12px;
  color: #64748b;
}
.re-ai-summary {
  font-size: 13px;
  color: #1e40af;
  background: #eff6ff;
  padding: 8px 10px;
  border-radius: 6px;
  margin-top: 6px;
}
.re-risk-alert {
  font-size: 12.5px;
  color: #b91c1c;
  background: #fee2e2;
  padding: 6px 10px;
  border-radius: 6px;
  margin-top: 6px;
  font-weight: 600;
}
.re-transcript-details {
  margin-top: 8px;
  font-size: 12.5px;
  color: #475569;
}
.re-transcript-details summary {
  cursor: pointer;
  color: #2563eb;
  user-select: none;
}
.re-transcript-pre {
  margin: 6px 0 0;
  padding: 10px;
  background: #f8fafc;
  border-radius: 6px;
  white-space: pre-wrap;
  font-family: inherit;
  line-height: 1.6;
}
</style>
