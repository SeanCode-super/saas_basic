<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { ElMessage } from "element-plus";
import {
  getCustomerAudioSynthesis,
  type CustomerAudioSynthesisResponse
} from "@/api/modules/real-estate-feed-ai";
import { resolveWorkphoneAudioUrl } from "@/api/modules/real-estate-workphone";
import ReCallDeepAnalysisDrawer from "./ReCallDeepAnalysisDrawer.vue";
import ReAdvisorAiToolkitDrawer, { type AdvisorAiTab } from "./ReAdvisorAiToolkitDrawer.vue";

const props = defineProps<{
  opportunityId: number;
}>();

const loading = ref(false);
const data = ref<CustomerAudioSynthesisResponse | null>(null);
const innerTab = ref<"summary" | "review" | "audios">("summary");
const stageFilter = ref<"ALL" | "CALL" | "VISIT_ONSITE" | "NEGOTIATION">("ALL");

const deepVisible = ref(false);
const deepCallId = ref<number | undefined>(undefined);
function openSingleDeep(callId: number) {
  deepCallId.value = callId;
  deepVisible.value = true;
}

const toolkitVisible = ref(false);
const toolkitTab = ref<AdvisorAiTab>("battle");
const toolkitCallId = ref<number | undefined>(undefined);
function openToolkit(tab: AdvisorAiTab, callId?: number) {
  toolkitTab.value = tab;
  toolkitCallId.value = callId;
  toolkitVisible.value = true;
}

const filteredAudios = computed(() => {
  const list = data.value?.individualAudios || [];
  if (stageFilter.value === "ALL") return list;
  return list.filter((a) => (a.sceneType || "CALL") === stageFilter.value);
});

function fmtDuration(sec: number): string {
  if (!sec || sec <= 0) return "0秒";
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}分${s}秒` : `${s}秒`;
}

function fmtTime(val?: string): string {
  if (!val) return "-";
  return String(val).replace("T", " ").slice(0, 16);
}

async function copyScript(txt: string) {
  try {
    await navigator.clipboard.writeText(txt);
    ElMessage.success("定制微信话术已复制");
  } catch {
    ElMessage.info(txt);
  }
}

async function load(refresh = false) {
  if (!props.opportunityId) return;
  loading.value = true;
  try {
    data.value = await getCustomerAudioSynthesis(props.opportunityId, refresh);
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "加载客户多阶段录音合并研判失败");
  } finally {
    loading.value = false;
  }
}

watch(() => props.opportunityId, () => void load(false), { immediate: true });
onMounted(() => void load(false));
</script>

<template>
  <div
    v-loading="loading"
    element-loading-text="正在综合该客户全部阶段录音进行研判…"
    class="hub-root"
  >
    <template v-if="data">
      <!-- 顶部精简指标条 -->
      <div class="hub-header">
        <div class="hh-left">
          <div class="hh-title">
            <span class="name">{{ data.customerName }}</span>
            <span class="meta">
              电话 {{ data.callCount }} · 带看 {{ data.visitOnsiteCount }} · 谈单 {{ data.negotiationCount }} · 微信 {{ data.wechatMsgCount || 0 }} 条（录音 {{ fmtDuration(data.totalDurationSec) }}）
            </span>
          </div>
          <div class="hh-sub">
            引擎：{{ data.aiSource.startsWith("LLM:") ? data.aiSource.slice(4) : "规则引擎" }}
            <span v-if="data.analyzedAt"> · 更新于 {{ fmtTime(data.analyzedAt) }}</span>
          </div>
        </div>
        <div class="hh-right">
          <div class="win-metric">
            <span class="wm-lbl">综合成交胜率</span>
            <span class="wm-val" :class="data.dealWinProbabilityPct >= 75 ? 'ok' : data.dealWinProbabilityPct >= 50 ? 'warn' : 'bad'">
              {{ data.dealWinProbabilityPct }}%
            </span>
          </div>
          <el-button size="small" :loading="loading" @click="load(true)">重新研判</el-button>
        </div>
      </div>

      <!-- 3 个清爽分段视图 + 顾问 AI 实战工具栏 -->
      <div class="hub-nav">
        <el-segmented
          v-model="innerTab"
          :options="[
            { label: '核心结论与行动', value: 'summary' },
            { label: '交叉验真与复盘', value: 'review' },
            { label: `逐条录音剖析 (${data.totalAudios})`, value: 'audios' }
          ]"
        />
        <div class="hub-tools">
          <el-button size="small" plain @click="openToolkit('battle')">30秒战前卡</el-button>
          <el-button size="small" type="primary" plain @click="openToolkit('reply')">秒回外挂</el-button>
          <el-button size="small" plain @click="openToolkit('crm')">零打字回写CRM</el-button>
          <el-button size="small" plain @click="openToolkit('proposal')">算价方案卡</el-button>
          <el-button size="small" plain @click="openToolkit('roleplay', data.individualAudios?.[0]?.callId)">真实客户对练</el-button>
        </div>
      </div>

      <!-- 视图 1：核心结论与行动（默认一屏看完） -->
      <div v-if="innerTab === 'summary'" class="hub-pane">
        <div class="clean-section">
          <div class="sec-label">全渠道心态与意向演变</div>
          <p class="sec-body">{{ data.evolutionStory }}</p>
        </div>

        <div v-if="data.wechatInteractionSummary" class="clean-section">
          <div class="sec-label">微信互动诊断（{{ data.wechatMsgCount || 0 }} 条留痕）</div>
          <p class="sec-body">{{ data.wechatInteractionSummary }}</p>
        </div>

        <div v-if="data.unifiedDecisionMap?.length" class="clean-section">
          <div class="sec-label">家庭决策人站队</div>
          <div class="stance-grid">
            <div v-for="(st, i) in data.unifiedDecisionMap" :key="i" class="stance-card">
              <div class="sc-top">
                <span class="sc-name">{{ st.roleName }}</span>
                <span
                  class="sc-badge"
                  :class="st.stance.includes('支持') ? 'is-ok' : st.stance.includes('卡点') ? 'is-bad' : 'is-warn'"
                >
                  {{ st.stance }}
                </span>
              </div>
              <div class="sc-row"><span class="k">关注</span>{{ st.keyFocus }}</div>
              <div class="sc-row"><span class="k">顾虑</span>{{ st.concern }}</div>
            </div>
          </div>
        </div>

        <div class="clean-section">
          <div class="sec-label">48~72 小时破局动作</div>
          <ol class="step-list">
            <li v-for="(step, i) in data.closingBattlePlan" :key="i">{{ step }}</li>
          </ol>
        </div>

        <div class="clean-section">
          <div class="sec-head">
            <span class="sec-label" style="margin: 0">定制破局微信话术</span>
            <el-button size="small" type="primary" plain @click="copyScript(data.mergedWechatScript)">复制话术</el-button>
          </div>
          <div class="script-quote">{{ data.mergedWechatScript }}</div>
        </div>
      </div>

      <!-- 视图 2：跨阶段交叉验真 & 顾问反复短板 -->
      <div v-else-if="innerTab === 'review'" class="hub-pane">
        <div class="two-col">
          <div class="clean-section">
            <div class="sec-label">跨阶段交叉验真（客户真实想法）</div>
            <ul class="bullet-list">
              <li v-for="(t, i) in data.contradictionsAndTruths" :key="i">{{ t }}</li>
            </ul>
          </div>
          <div class="clean-section">
            <div class="sec-label">顾问贯穿多段录音的反复短板</div>
            <ul class="bullet-list is-warn">
              <li v-for="(g, i) in data.consistentAdvisorGaps" :key="i">{{ g }}</li>
            </ul>
          </div>
        </div>
      </div>

      <!-- 视图 3：按阶段逐条录音剖析 -->
      <div v-else class="hub-pane">
        <div class="filter-row">
          <el-radio-group v-model="stageFilter" size="small">
            <el-radio-button value="ALL">全部 ({{ data.totalAudios }})</el-radio-button>
            <el-radio-button value="CALL">电话 ({{ data.callCount }})</el-radio-button>
            <el-radio-button value="VISIT_ONSITE">现场带看 ({{ data.visitOnsiteCount }})</el-radio-button>
            <el-radio-button value="NEGOTIATION">坐下谈单 ({{ data.negotiationCount }})</el-radio-button>
          </el-radio-group>
        </div>

        <el-empty v-if="!filteredAudios.length" description="该阶段暂无录音记录" />
        <div v-else class="audio-list">
          <div v-for="item in filteredAudios" :key="item.callId" class="audio-item">
            <div class="ai-top">
              <div class="ai-left">
                <span class="seq">#{{ item.sequenceNo }}</span>
                <el-tag
                  size="small"
                  effect="plain"
                  :type="item.sceneType === 'NEGOTIATION' ? 'danger' : item.sceneType === 'VISIT_ONSITE' ? 'warning' : 'primary'"
                >
                  {{ item.sceneLabel }}
                </el-tag>
                <span v-if="item.projectName" class="proj">{{ item.projectName }}</span>
                <span class="muted">{{ item.advisorName }} · {{ fmtDuration(item.durationSec) }} · {{ fmtTime(item.startedAt) }}</span>
              </div>
              <div class="ai-scores">
                <span class="score-chip">SOP <strong>{{ item.advisorScore }}</strong></span>
                <span class="score-chip">意向 <strong>{{ item.customerIntentScore }}</strong></span>
                <span class="score-chip">开口 {{ item.advisorTalkPct }}/{{ item.customerTalkPct }}%</span>
              </div>
            </div>

            <div class="ai-body">
              <div class="ai-note"><span class="k">抗性</span>{{ item.topObjection }}</div>
              <div class="ai-note"><span class="k">建议</span>{{ item.keyTakeaway }}</div>
            </div>

            <div class="ai-foot">
              <audio :src="resolveWorkphoneAudioUrl(item.recordingUrl)" controls preload="none" class="mini-audio" />
              <el-button size="small" type="primary" link @click="openSingleDeep(item.callId)">
                查看逐句剖析 →
              </el-button>
            </div>
          </div>
        </div>
      </div>
    </template>

    <ReCallDeepAnalysisDrawer v-model="deepVisible" :call-id="deepCallId" />
    <ReAdvisorAiToolkitDrawer
      v-model="toolkitVisible"
      :initial-tab="toolkitTab"
      :opportunity-id="opportunityId"
      :call-id="toolkitCallId"
      :customer-name="data?.customerName"
    />
  </div>
</template>

<style scoped>
.hub-root {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-height: 220px;
  color: #0f172a;
}
.hub-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  padding: 14px 16px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  flex-wrap: wrap;
}
.hh-title {
  display: flex;
  align-items: baseline;
  gap: 10px;
  flex-wrap: wrap;
}
.hh-title .name {
  font-size: 16px;
  font-weight: 600;
  color: #0f172a;
}
.hh-title .meta {
  font-size: 13px;
  color: #475569;
}
.hh-sub {
  margin-top: 4px;
  font-size: 12px;
  color: #94a3b8;
}
.hh-right {
  display: flex;
  align-items: center;
  gap: 16px;
}
.win-metric {
  display: flex;
  align-items: baseline;
  gap: 6px;
}
.wm-lbl {
  font-size: 12px;
  color: #64748b;
}
.wm-val {
  font-size: 22px;
  font-weight: 700;
  letter-spacing: -0.02em;
}
.wm-val.ok { color: #16a34a; }
.wm-val.warn { color: #d97706; }
.wm-val.bad { color: #dc2626; }

.hub-nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.hub-tools {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.hub-pane {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.clean-section {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  padding: 14px 16px;
}
.sec-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 10px;
}
.sec-label {
  font-size: 13px;
  font-weight: 600;
  color: #334155;
  margin-bottom: 10px;
}
.sec-body {
  margin: 0;
  font-size: 13.5px;
  color: #1e293b;
  line-height: 1.7;
}
.stance-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 12px;
}
.stance-card {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 12px;
}
.sc-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
}
.sc-name {
  font-size: 14px;
  font-weight: 600;
  color: #0f172a;
}
.sc-badge {
  font-size: 11px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 999px;
}
.sc-badge.is-ok { background: #dcfce7; color: #15803d; }
.sc-badge.is-bad { background: #fee2e2; color: #b91c1c; }
.sc-badge.is-warn { background: #fef3c7; color: #b45309; }
.sc-row {
  font-size: 12.5px;
  color: #475569;
  line-height: 1.6;
  margin-top: 4px;
}
.sc-row .k, .ai-note .k {
  display: inline-block;
  font-size: 11px;
  font-weight: 600;
  color: #64748b;
  background: #e2e8f0;
  padding: 0 6px;
  border-radius: 4px;
  margin-right: 6px;
}
.step-list {
  margin: 0;
  padding-left: 18px;
  font-size: 13px;
  color: #1e293b;
  line-height: 1.75;
}
.step-list li + li {
  margin-top: 6px;
}
.script-quote {
  background: #f8fafc;
  border-left: 3px solid #2563eb;
  padding: 12px 14px;
  border-radius: 6px;
  font-size: 13.5px;
  color: #0f172a;
  line-height: 1.7;
}
.two-col {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
  gap: 14px;
}
.bullet-list {
  margin: 0;
  padding-left: 18px;
  font-size: 13px;
  color: #334155;
  line-height: 1.75;
}
.bullet-list li + li {
  margin-top: 8px;
}
.bullet-list.is-warn li::marker {
  color: #dc2626;
}
.filter-row {
  display: flex;
  align-items: center;
}
.audio-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.audio-item {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.ai-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.ai-left, .ai-scores {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.seq {
  font-size: 12px;
  font-weight: 600;
  color: #64748b;
}
.proj {
  font-size: 12.5px;
  font-weight: 500;
  color: #0f172a;
}
.muted {
  font-size: 12px;
  color: #94a3b8;
}
.score-chip {
  font-size: 12px;
  color: #475569;
  background: #f1f5f9;
  padding: 2px 8px;
  border-radius: 4px;
}
.ai-body {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12.5px;
  color: #334155;
  line-height: 1.55;
}
.ai-foot {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  padding-top: 6px;
  border-top: 1px solid #f1f5f9;
}
.mini-audio {
  height: 30px;
  width: 280px;
}
</style>
