<script setup lang="ts">
import { onMounted, ref, watch } from "vue";
import { reGet } from "../../utils/re-queues";

const props = defineProps<{
  opportunityId: number;
}>();

const loading = ref(false);
const data = ref<any>(null);

async function load() {
  if (!props.opportunityId) return;
  loading.value = true;
  try {
    data.value = await reGet<any>(`ai/standards/opportunities/${props.opportunityId}/full-journey-analysis`);
  } catch (e: any) {
    uni.showToast({ title: e?.message || "AI全链路研判失败", icon: "none" });
  } finally {
    loading.value = false;
  }
}

function copyScript(txt: string) {
  uni.setClipboardData({
    data: txt,
    success: () => uni.showToast({ title: "定制微信话术已复制", icon: "success" })
  });
}

function icon(s: string) {
  return s === "HEALTHY" ? "🟢" : s === "RISK" ? "🔴" : s === "WARNING" ? "🟡" : "⚪";
}

watch(() => props.opportunityId, () => void load(), { immediate: true });
onMounted(() => void load());
</script>

<template>
  <view class="mfj-card">
    <view class="mfj-head">
      <text class="mfj-title">🧠 客户完整链路 · AI 全景研判</text>
      <button size="mini" class="mfj-ref" :disabled="loading" @click="load">{{ loading ? "研判中…" : "刷新" }}</button>
    </view>

    <view v-if="loading && !data" class="mfj-empty">AI 正在汇总 6 维链路并按公司底层标准研判…</view>

    <template v-else-if="data">
      <view class="mfj-hero">
        <text class="verdict">{{ data.currentSituationVerdict }}</text>
        <view class="nums">
          <text class="pill ok">胜率 {{ data.winProbabilityPct }}%</text>
          <text class="pill">健康度 {{ data.journeyHealthScore }}分</text>
          <text class="pill">{{ data.aiSource }}</text>
        </view>
        <text class="bneck">最大卡点：{{ data.currentBiggestBottleneck }}</text>
      </view>

      <view class="mfj-six">
        <view v-for="n in data.sixStageHealth" :key="n.nodeKey" class="node" :class="'s-' + (n.status || 'PENDING')">
          <text class="n-t">{{ icon(n.status) }} {{ n.nodeLabel }}</text>
          <text class="n-m">{{ n.metricSummary }}</text>
        </view>
      </view>

      <view class="mfj-sec">
        <text class="sec-h">🚀 未来 24 小时必做动作</text>
        <text v-for="(s, idx) in data.next24hActionPlan" :key="idx" class="step">{{ s }}</text>
      </view>

      <view class="mfj-sec">
        <text class="sec-h">💬 定制微信话术（命中公司话术库：{{ data.matchedPlaybookScenario }}）</text>
        <text class="script">{{ data.tailoredWechatScript }}</text>
        <button size="mini" class="btn-copy" @click="copyScript(data.tailoredWechatScript)">一键复制话术</button>
      </view>
    </template>
  </view>
</template>

<style scoped>
.mfj-card {
  background: #fff;
  border: 1px solid #bfdbfe;
  border-radius: 12px;
  padding: 10px 12px;
  margin-bottom: 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.mfj-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.mfj-title {
  font-size: 13.5px;
  font-weight: 700;
  color: #0f172a;
}
.mfj-ref {
  margin: 0;
  background: #eff6ff;
  color: #1d4ed8;
  border-radius: 6px;
}
.mfj-hero {
  background: #eff6ff;
  border-radius: 8px;
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.verdict {
  font-size: 13.5px;
  font-weight: 700;
  color: #0f172a;
}
.nums {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.pill {
  font-size: 11px;
  background: #fff;
  color: #334155;
  padding: 2px 7px;
  border-radius: 999px;
  border: 1px solid #cbd5e1;
}
.pill.ok {
  background: #dcfce7;
  color: #15803d;
  border-color: #86efac;
  font-weight: 700;
}
.bneck {
  font-size: 12px;
  color: #475569;
  line-height: 1.45;
}
.mfj-six {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 6px;
}
.node {
  border-radius: 8px;
  padding: 6px 8px;
  border: 1px solid #e2e8f0;
  background: #f8fafc;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.node.s-HEALTHY { background: #f0fdf4; border-color: #bbf7d0; }
.node.s-WARNING { background: #fffbeb; border-color: #fde68a; }
.node.s-RISK { background: #fef2f2; border-color: #fecaca; }
.n-t {
  font-size: 11.5px;
  font-weight: 700;
  color: #1e293b;
}
.n-m {
  font-size: 11.5px;
  color: #475569;
}
.mfj-sec {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.sec-h {
  font-size: 12px;
  font-weight: 700;
  color: #1e293b;
}
.step {
  font-size: 12px;
  color: #334155;
  line-height: 1.45;
}
.script {
  font-size: 12.5px;
  color: #15803d;
  background: #f0fdf4;
  border: 1px solid #bbf7d0;
  padding: 8px;
  border-radius: 6px;
  line-height: 1.5;
}
.btn-copy {
  align-self: flex-start;
  margin: 2px 0 0;
  background: #16a34a;
  color: #fff;
  border-radius: 6px;
}
.mfj-empty {
  text-align: center;
  font-size: 12px;
  color: #64748b;
  padding: 12px 0;
}
</style>
