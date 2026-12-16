<script setup lang="ts">
import { onMounted, ref, watch } from "vue";
import { ElMessage } from "element-plus";
import {
  analyzeCustomerFullJourney,
  type CustomerFullJourneyAnalysisResponse
} from "@/api/modules/real-estate-feed-ai";

const props = defineProps<{
  opportunityId: number;
}>();

const loading = ref(false);
const data = ref<CustomerFullJourneyAnalysisResponse | null>(null);

async function load(refresh = false) {
  if (!props.opportunityId) return;
  loading.value = true;
  try {
    data.value = await analyzeCustomerFullJourney(props.opportunityId, refresh);
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "全链路 AI 研判加载失败");
  } finally {
    loading.value = false;
  }
}

async function copyScript(txt: string) {
  try {
    await navigator.clipboard.writeText(txt);
    ElMessage.success("已复制基于公司底层话术库生成的定制微信话术");
  } catch {
    ElMessage.info(txt);
  }
}

function statusClass(s: string) {
  if (s === "HEALTHY") return "is-ok";
  if (s === "RISK") return "is-risk";
  if (s === "WARNING") return "is-warn";
  return "is-pending";
}

function statusIcon(s: string) {
  if (s === "HEALTHY") return "🟢";
  if (s === "RISK") return "🔴";
  if (s === "WARNING") return "🟡";
  return "⚪";
}

watch(() => props.opportunityId, () => void load(), { immediate: true });
onMounted(() => void load());
</script>

<template>
  <el-card v-loading="loading" shadow="never" class="fj-card">
    <template #header>
      <div class="fj-head">
        <div class="fj-title-row">
          <strong>🧠 客户完整链路当前情况 · AI 全景研判</strong>
          <el-tag v-if="data" size="small" type="info" effect="plain">
            规范：{{ data.appliedProfileName }} · {{ data.aiSource }}
          </el-tag>
        </div>
        <el-button size="small" type="primary" plain :loading="loading" @click="load(true)">🔄 重新研判</el-button>
      </div>
    </template>

    <template v-if="data">
      <!-- 1. 一句话战况定性 + 胜率 + 健康度 -->
      <div class="fj-hero">
        <div class="fj-verdict">
          <div class="v-main">{{ data.currentSituationVerdict }}</div>
          <div class="v-sub"><strong>最大卡点：</strong>{{ data.currentBiggestBottleneck }}</div>
        </div>
        <div class="fj-metrics">
          <div class="m-box">
            <span class="lbl">实时成交胜率</span>
            <strong :class="data.winProbabilityPct >= 70 ? 'ok' : data.winProbabilityPct >= 45 ? 'warn' : 'risk'">
              {{ data.winProbabilityPct }}%
            </strong>
          </div>
          <div class="m-box">
            <span class="lbl">链路健康度</span>
            <strong>{{ data.journeyHealthScore }}分</strong>
          </div>
        </div>
      </div>

      <!-- 2. 6 大完整链路诊断灯 -->
      <div class="fj-six-grid">
        <div v-for="n in data.sixStageHealth" :key="n.nodeKey" class="fj-node" :class="statusClass(n.status)">
          <div class="n-top">
            <span class="n-lbl">{{ statusIcon(n.status) }} {{ n.nodeLabel }}</span>
          </div>
          <div class="n-metric">{{ n.metricSummary }}</div>
          <div class="n-detail">{{ n.detail }}</div>
        </div>
      </div>

      <!-- 3. 未来 24 小时 3 步必做动作 + 命中企业话术库的定制话术 -->
      <div class="fj-bottom">
        <div class="fj-plan">
          <div class="sec-h">🚀 未来 24 小时必做动作（按优先级执行）</div>
          <div v-for="(step, idx) in data.next24hActionPlan" :key="idx" class="plan-item">{{ step }}</div>
        </div>
        <div class="fj-script">
          <div class="sec-h" style="display: flex; justify-content: space-between; align-items: center">
            <span>💬 定制逼定微信话术（命中公司话术库：{{ data.matchedPlaybookScenario }}）</span>
            <el-button size="small" type="success" @click="copyScript(data.tailoredWechatScript)">一键复制</el-button>
          </div>
          <div class="script-body">{{ data.tailoredWechatScript }}</div>
        </div>
      </div>
    </template>
  </el-card>
</template>

<style scoped>
.fj-card {
  margin-bottom: 14px;
  border: 1px solid #bfdbfe;
  border-radius: 10px;
}
.fj-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.fj-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.fj-hero {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  padding: 12px;
  background: linear-gradient(135deg, #eff6ff, #f8fafc);
  border-radius: 8px;
  margin-bottom: 12px;
}
.fj-verdict {
  flex: 1;
  min-width: 260px;
}
.v-main {
  font-size: 15px;
  font-weight: 700;
  color: #0f172a;
  margin-bottom: 4px;
}
.v-sub {
  font-size: 12.5px;
  color: #475569;
  line-height: 1.5;
}
.fj-metrics {
  display: flex;
  gap: 10px;
}
.m-box {
  background: #fff;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 6px 14px;
  display: flex;
  flex-direction: column;
  align-items: center;
}
.m-box .lbl {
  font-size: 11px;
  color: #64748b;
}
.m-box strong {
  font-size: 20px;
  color: #0f172a;
}
.m-box strong.ok { color: #16a34a; }
.m-box strong.warn { color: #d97706; }
.m-box strong.risk { color: #dc2626; }
.fj-six-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  margin-bottom: 12px;
}
@media (max-width: 720px) {
  .fj-six-grid { grid-template-columns: repeat(2, 1fr); }
}
.fj-node {
  border-radius: 8px;
  padding: 8px 10px;
  border: 1px solid #e2e8f0;
  background: #f8fafc;
}
.fj-node.is-ok { background: #f0fdf4; border-color: #bbf7d0; }
.fj-node.is-warn { background: #fffbeb; border-color: #fde68a; }
.fj-node.is-risk { background: #fef2f2; border-color: #fecaca; }
.n-lbl {
  font-size: 12px;
  font-weight: 700;
  color: #1e293b;
}
.n-metric {
  font-size: 12.5px;
  font-weight: 600;
  color: #0f172a;
  margin: 3px 0 2px;
}
.n-detail {
  font-size: 11.5px;
  color: #64748b;
  line-height: 1.4;
}
.fj-bottom {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}
@media (max-width: 720px) {
  .fj-bottom { grid-template-columns: 1fr; }
}
.fj-plan, .fj-script {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 10px 12px;
}
.sec-h {
  font-size: 12.5px;
  font-weight: 700;
  color: #1e293b;
  margin-bottom: 6px;
}
.plan-item {
  font-size: 12.5px;
  color: #334155;
  line-height: 1.55;
  margin-bottom: 4px;
}
.script-body {
  font-size: 13px;
  color: #15803d;
  background: #f0fdf4;
  border: 1px solid #bbf7d0;
  padding: 8px 10px;
  border-radius: 6px;
  line-height: 1.6;
}
</style>
