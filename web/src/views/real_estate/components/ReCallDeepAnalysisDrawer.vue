<script setup lang="ts">
import { ref, watch } from "vue";
import { ElMessage } from "element-plus";
import { getCallDeepAnalysis, type CallDeepAnalysisResponse } from "@/api/modules/real-estate-feed-ai";
import { resolveWorkphoneAudioUrl } from "@/api/modules/real-estate-workphone";
import ReAdvisorAiToolkitDrawer from "./ReAdvisorAiToolkitDrawer.vue";

const props = defineProps<{
  modelValue: boolean;
  callId?: number;
}>();

const emit = defineEmits<{
  "update:modelValue": [val: boolean];
}>();

const loading = ref(false);
const data = ref<CallDeepAnalysisResponse | null>(null);
const roleplayVisible = ref(false);

async function loadAnalysis(refresh = false) {
  if (!props.callId) return;
  loading.value = true;
  try {
    data.value = await getCallDeepAnalysis(props.callId, refresh);
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "双向录音深度分析加载失败");
  } finally {
    loading.value = false;
  }
}

async function copyQuote(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    ElMessage.success("销冠示范话术已复制");
  } catch {
    ElMessage.info(text);
  }
}

watch(
  () => [props.modelValue, props.callId] as const,
  ([open, id]) => {
    if (open && id) void loadAnalysis();
  },
  { immediate: true }
);
</script>

<template>
  <el-drawer
    :model-value="modelValue"
    title="🎯 AI 双向通话录音深度解剖（顾问侧 + 客户侧 + 纵向演变）"
    size="780px"
    append-to-body
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div
      v-loading="loading"
      element-loading-text="🤖 正在调用大模型深度剖析录音（首次约 6~12 秒，之后秒开）…"
      class="deep-wrap"
      style="min-height: 220px"
    >
      <template v-if="data">
        <!-- 顶部录音播放与总分概览 -->
        <div class="deep-hero">
          <div class="hero-left">
            <div class="hero-who">
              <el-tag
                :type="data.sceneType === 'NEGOTIATION' ? 'danger' : data.sceneType === 'VISIT_ONSITE' ? 'warning' : 'primary'"
                size="small"
                effect="dark"
                style="margin-right: 6px"
              >
                {{ data.sceneLabel || "电话外呼录音" }}
              </el-tag>
              <el-tag v-if="data.projectName" size="small" type="info" effect="plain" style="margin-right: 6px">
                {{ data.projectName }}
              </el-tag>
              <el-tag
                v-if="data.aiSource"
                size="small"
                :type="data.aiSource.startsWith('LLM:') ? 'success' : 'info'"
                effect="light"
                style="margin-right: 6px"
              >
                {{ data.aiSource.startsWith("LLM:") ? `🤖 真实大模型: ${data.aiSource.slice(4)}` : "规则兜底引擎" }}
              </el-tag>
              <el-button size="small" link type="primary" :loading="loading" @click="loadAnalysis(true)">🔄 重新剖析</el-button>
              <el-button size="small" type="primary" plain style="margin-right: 8px" @click="roleplayVisible = true">拿这个客户实战对练</el-button>
              <strong>{{ data.advisorName }}</strong> ↔ <strong>{{ data.customerName }}</strong> ({{ data.customerPhoneMasked }})
            </div>
            <audio :src="resolveWorkphoneAudioUrl(data.recordingUrl)" controls style="height: 34px; width: 320px; margin-top: 8px" />
          </div>
          <div class="hero-scores">
            <div class="score-pill">
              <span class="lbl">顾问 SOP 综合得分</span>
              <strong :class="data.overallAdvisorScore >= 80 ? 'ok' : data.overallAdvisorScore >= 60 ? 'warn' : 'bad'">
                {{ data.overallAdvisorScore }} 分
              </strong>
            </div>
            <div class="score-pill">
              <span class="lbl">客户实时意向分</span>
              <strong :class="data.customerIntentScore >= 80 ? 'ok' : data.customerIntentScore >= 60 ? 'warn' : 'bad'">
                {{ data.customerIntentScore }} 分
              </strong>
            </div>
          </div>
        </div>

        <!-- 双向开口占比进度条 -->
        <el-card shadow="never" class="sec-card">
          <template #header>
            <div class="card-head">
              <strong>① 双向对话节奏（开口占比 Talk-to-Listen）</strong>
              <el-tag size="small" type="primary">{{ data.talkBalanceLabel }}</el-tag>
            </div>
          </template>
          <div class="talk-bar">
            <div class="talk-adv" :style="{ width: data.advisorTalkPct + '%' }">
              顾问发言 {{ data.advisorTalkPct }}%
            </div>
            <div class="talk-cust" :style="{ width: data.customerTalkPct + '%' }">
              客户发言 {{ data.customerTalkPct }}%
            </div>
          </div>
          <div class="hint">房产电销黄金比例：顾问 45%~55% / 客户 45%~55%（给足客户暴露真实抗性与需求的空间）</div>
        </el-card>

        <!-- 顾问侧 5 维 SOP 体检 -->
        <el-card shadow="never" class="sec-card">
          <template #header><strong>② 销售顾问侧 · 5 维黄金动作 SOP 体检</strong></template>
          <div class="sop-grid">
            <div v-for="s in data.advisorSopChecks" :key="s.key" class="sop-item" :class="{ failed: !s.passed }">
              <div class="sop-top">
                <span class="sop-title">{{ s.passed ? "✅" : "❌" }} {{ s.title }}</span>
                <strong class="sop-score">{{ s.score }}/{{ s.maxScore }}</strong>
              </div>
              <div class="sop-desc">{{ s.comment }}</div>
            </div>
          </div>
        </el-card>

        <!-- 失分原话 vs 销冠示范逐句改写 -->
        <el-card shadow="never" class="sec-card">
          <template #header><strong>③ 「致命失分原话 ↔ 销冠示范改写」逐句对标（立即可练）</strong></template>
          <div v-for="(rw, idx) in data.championRewrites" :key="idx" class="rw-card">
            <el-tag type="danger" size="small" effect="dark" style="margin-bottom: 6px">{{ rw.issueTag }}</el-tag>
            <div class="rw-weak"><strong>原话/缺漏：</strong>{{ rw.weakQuote }}</div>
            <div class="rw-good">
              <div><strong>🏆 销冠示范改写：</strong>{{ rw.championRewrite }}</div>
              <el-button size="small" link type="success" @click="copyQuote(rw.championRewrite)">一键复制</el-button>
            </div>
          </div>
        </el-card>

        <!-- 现场带看 / 案场谈单专属：多决策人站队拆解 & 房号真实好恶提取 -->
        <el-card
          v-if="(data.decisionMakerStances && data.decisionMakerStances.length) || (data.onsiteUnitFeedback && data.onsiteUnitFeedback.length)"
          shadow="never"
          class="sec-card"
          style="border-color: #f59e0b; background: #fffbeb"
        >
          <template #header>
            <strong>👥 现场多决策人站队拆解（支持派 vs 卡点人）&amp; 房号真实好恶提取</strong>
          </template>
          <div v-if="data.decisionMakerStances?.length" class="sop-grid" style="margin-bottom: 10px">
            <div
              v-for="(st, i) in data.decisionMakerStances"
              :key="i"
              class="sop-item"
              :class="{ failed: st.stance.includes('卡点') }"
            >
              <div class="sop-top">
                <span class="sop-title">{{ st.roleName }}</span>
                <el-tag
                  size="small"
                  :type="st.stance.includes('支持') ? 'success' : st.stance.includes('卡点') ? 'danger' : 'warning'"
                  effect="dark"
                >
                  {{ st.stance }}
                </el-tag>
              </div>
              <div class="sop-desc"><strong>核心关注：</strong>{{ st.keyFocus }}</div>
              <div class="sop-desc" style="margin-top: 2px"><strong>真实表态：</strong>{{ st.concern }}</div>
            </div>
          </div>
          <div v-if="data.onsiteUnitFeedback?.length" class="tags">
            <el-tag v-for="(fb, i) in data.onsiteUnitFeedback" :key="i" type="warning" effect="plain" size="small">
              {{ fb }}
            </el-tag>
          </div>
        </el-card>

        <!-- 客户侧深度心理画像与隐性抗性 -->
        <el-card shadow="never" class="sec-card">
          <template #header><strong>④ 客户侧 · 情绪温度、隐性抗性与自动提炼画像</strong></template>
          <div class="cust-row">
            <span class="c-lbl">情绪走势：</span>
            <strong style="color: #1e40af">{{ data.customerSentimentTrajectory }}</strong>
          </div>
          <div class="cust-row">
            <span class="c-lbl">隐性抗性：</span>
            <div class="tags">
              <el-tag v-for="o in data.customerHiddenObjections" :key="o" type="danger" effect="light" size="small">
                {{ o }}
              </el-tag>
            </div>
          </div>
          <div class="cust-row">
            <span class="c-lbl">提炼画像：</span>
            <div class="tags">
              <el-tag v-for="t in data.extractedProfileTags" :key="t" type="success" effect="plain" size="small">
                {{ t }}
              </el-tag>
            </div>
          </div>
          <div class="next-move">🚀 <strong>AI 下一步致命推进动作：</strong>{{ data.nextWinningMove }}</div>
        </el-card>

        <!-- 纵向多通演变轨迹 -->
        <el-card shadow="never" class="sec-card">
          <template #header>
            <div class="card-head">
              <strong>⑤ 单客户纵向多通电话演变轨迹</strong>
              <el-tag size="small" type="warning">{{ data.longitudinalTrendLabel }}</el-tag>
            </div>
          </template>
          <div class="long-list">
            <div v-for="pt in data.longitudinalPoints" :key="pt.callId" class="long-item" :class="{ current: pt.callId === data.callId }">
              <div class="l-seq">第 {{ pt.sequenceNo }} 通</div>
              <div class="l-bar">
                <div class="l-fill" :style="{ width: pt.customerIntentScore + '%' }" />
              </div>
              <div class="l-meta">
                <strong>{{ pt.customerIntentScore }}分 ({{ pt.sentimentLabel }})</strong> · {{ pt.durationSec }}秒 · {{ pt.keyShift }}
              </div>
            </div>
          </div>
        </el-card>
      </template>
    </div>
    <ReAdvisorAiToolkitDrawer
      v-model="roleplayVisible"
      initial-tab="roleplay"
      :call-id="data?.callId || callId"
      :opportunity-id="data?.opportunityId"
      :customer-name="data?.customerName"
    />
  </el-drawer>
</template>

<style scoped>
.deep-wrap {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.deep-hero {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  padding: 12px 14px;
  background: linear-gradient(135deg, #f8fafc, #eff6ff);
  border: 1px solid #bfdbfe;
  border-radius: 10px;
}
.hero-who {
  font-size: 14px;
  color: #0f172a;
}
.hero-scores {
  display: flex;
  gap: 14px;
}
.score-pill {
  display: flex;
  flex-direction: column;
  align-items: center;
  background: #fff;
  padding: 6px 14px;
  border-radius: 8px;
  border: 1px solid #e2e8f0;
}
.score-pill .lbl {
  font-size: 11px;
  color: #64748b;
}
.score-pill strong {
  font-size: 20px;
}
.score-pill strong.ok {
  color: #16a34a;
}
.score-pill strong.warn {
  color: #d97706;
}
.score-pill strong.bad {
  color: #dc2626;
}
.sec-card {
  border-radius: 10px;
}
.card-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.talk-bar {
  display: flex;
  height: 30px;
  border-radius: 8px;
  overflow: hidden;
  font-size: 12px;
  font-weight: 600;
  color: #fff;
}
.talk-adv {
  background: #2563eb;
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 70px;
}
.talk-cust {
  background: #16a34a;
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 70px;
}
.hint {
  margin-top: 6px;
  font-size: 12px;
  color: #64748b;
}
.sop-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 10px;
}
.sop-item {
  background: #f0fdf4;
  border: 1px solid #bbf7d0;
  border-radius: 8px;
  padding: 10px;
}
.sop-item.failed {
  background: #fef2f2;
  border-color: #fecaca;
}
.sop-top {
  display: flex;
  justify-content: space-between;
  font-size: 13px;
  font-weight: 600;
  margin-bottom: 4px;
}
.sop-desc {
  font-size: 12px;
  color: #475569;
  line-height: 1.45;
}
.rw-card {
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 10px;
  margin-bottom: 10px;
  background: #fff;
}
.rw-weak {
  font-size: 12.5px;
  color: #b91c1c;
  background: #fef2f2;
  padding: 6px 8px;
  border-radius: 6px;
  margin-bottom: 6px;
}
.rw-good {
  font-size: 12.5px;
  color: #15803d;
  background: #f0fdf4;
  padding: 6px 8px;
  border-radius: 6px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}
.cust-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
  font-size: 13px;
  flex-wrap: wrap;
}
.c-lbl {
  color: #64748b;
  font-weight: 600;
}
.tags {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.next-move {
  background: #eff6ff;
  border-left: 3px solid #2563eb;
  padding: 8px 10px;
  border-radius: 6px;
  font-size: 13px;
  color: #1e3a8a;
  margin-top: 6px;
}
.long-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.long-item {
  display: grid;
  grid-template-columns: 60px 120px 1fr;
  align-items: center;
  gap: 10px;
  padding: 6px 8px;
  border-radius: 6px;
  background: #f8fafc;
}
.long-item.current {
  background: #eff6ff;
  border: 1px solid #93c5fd;
}
.l-seq {
  font-size: 12px;
  font-weight: 700;
  color: #334155;
}
.l-bar {
  height: 10px;
  background: #e2e8f0;
  border-radius: 999px;
  overflow: hidden;
}
.l-fill {
  height: 100%;
  background: #2563eb;
}
.l-meta {
  font-size: 12px;
  color: #334155;
}
</style>
