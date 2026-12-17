<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { ElMessage } from "element-plus";
import { BookOpen, Clock, Copy, Download, RefreshCw, ShieldAlert, Sparkles } from "@lucide/vue";
import ReMicroMotionBadge from "@/components/real_estate/ReMicroMotionBadge.vue";
import { useSpringNumber } from "@/composables/useSpringNumber";
import { renderSafeMarkdown } from "@/utils/safe-markdown";
import { formatEnumLabel } from "@/utils/display-format";
import {
  getReMgmtBriefingDetail,
  getReMgmtLossAttribution,
  getReMgmtRiskRadar,
  listReMgmtBriefingHistory,
  streamReMgmtBriefing,
  type BriefingHistoryItem,
  type LossAttributionResponse,
  type ManagementBriefingResponse,
  type RiskRadarResponse
} from "@/api/modules/real-estate-management-ai";
import type { RagCitationItem } from "@/api/modules/real-estate-advisor-ai";

const props = defineProps<{
  deptId?: number;
  month?: string;
}>();

const router = useRouter();
const activeTab = ref<"briefing" | "loss" | "risk">("briefing");

// ==================== 1. 早晚会 1 分钟 AI 经营简报（SSE 流式） ====================
const briefingType = ref<"MORNING" | "EVENING" | "WEEKLY">("MORNING");
const briefingStreaming = ref(false);
const briefingStage = ref("");
const briefingStreamMd = ref("");
const briefingCitations = ref<RagCitationItem[]>([]);
const currentBriefing = ref<ManagementBriefingResponse | null>(null);
const briefingHistory = ref<BriefingHistoryItem[]>([]);
let briefingAbort: AbortController | null = null;

function stopBriefingStream() {
  if (briefingAbort) {
    briefingAbort.abort();
    briefingAbort = null;
  }
  briefingStreaming.value = false;
}

async function loadBriefingHistory() {
  try {
    briefingHistory.value = await listReMgmtBriefingHistory({ deptId: props.deptId });
  } catch {
    // ignore
  }
}

async function runStreamBriefing() {
  stopBriefingStream();
  briefingStreaming.value = true;
  briefingStage.value = "正在汇总实时签约、带看、丢单归因与风控雷达数据…";
  briefingStreamMd.value = "";
  briefingCitations.value = [];
  currentBriefing.value = null;
  briefingAbort = new AbortController();

  try {
    await streamReMgmtBriefing(
      {
        deptId: props.deptId,
        month: props.month,
        briefingType: briefingType.value
      },
      {
        onStatus: (p) => {
          if (p?.message) briefingStage.value = p.message;
        },
        onCitations: (p) => {
          briefingCitations.value = (p?.citations || []) as RagCitationItem[];
        },
        onDelta: (chunk) => {
          briefingStreamMd.value += chunk;
        },
        onResult: (res) => {
          currentBriefing.value = res;
          if (res?.contentMarkdown) briefingStreamMd.value = res.contentMarkdown;
          if (res?.ragCitations?.length) briefingCitations.value = res.ragCitations;
          void loadBriefingHistory();
        },
        onError: (msg) => {
          ElMessage.error(msg || "AI 简报生成中断");
        },
        onDone: () => {
          briefingStage.value = "";
        }
      },
      briefingAbort.signal
    );
  } catch (e: any) {
    if (e?.name !== "AbortError") {
      ElMessage.error(e?.message || "生成管理简报失败");
    }
  } finally {
    briefingStreaming.value = false;
    briefingAbort = null;
  }
}

async function openHistoryBriefing(id: number) {
  try {
    const detail = await getReMgmtBriefingDetail(id);
    currentBriefing.value = detail;
    briefingStreamMd.value = detail.contentMarkdown;
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "加载历史简报失败");
  }
}

async function copyWecomText() {
  const txt = currentBriefing.value?.wecomBroadcastText || briefingStreamMd.value;
  if (!txt) return;
  try {
    await navigator.clipboard.writeText(txt);
    ElMessage.success("企微/钉钉群播报稿已复制");
  } catch {
    ElMessage.info(txt);
  }
}

function downloadMarkdown() {
  const md = currentBriefing.value?.contentMarkdown || briefingStreamMd.value;
  if (!md) return;
  const title = currentBriefing.value?.title || "房产AI经营简报";
  const blob = new Blob([`# ${title}\n\n${md}\n`], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${title.replace(/[\\/:*?"<>|]/g, "_")}.md`;
  a.click();
  URL.revokeObjectURL(url);
}

// ==================== 2. 丢单与转化卡点 AI 归因 ====================
const lossLoading = ref(false);
const lossData = ref<LossAttributionResponse | null>(null);
const springTotalAnalyzed = useSpringNumber(() => Number(lossData.value?.totalAnalyzedOpportunities || 0));
const springStalledCount = useSpringNumber(() => Number(lossData.value?.stalledOrLostCount || 0));
const springVisitedNotSub = useSpringNumber(() => Number(lossData.value?.visitedNotSubscribedCount || 0));
const springAtRiskGmv = useSpringNumber(() => Number(lossData.value?.atRiskGmv || 0));
async function loadLossAttribution() {
  lossLoading.value = true;
  try {
    lossData.value = await getReMgmtLossAttribution({ deptId: props.deptId, month: props.month });
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "加载丢单归因失败");
  } finally {
    lossLoading.value = false;
  }
}

// ==================== 3. 异常风控与作弊预警雷达 ====================
const riskLoading = ref(false);
const riskData = ref<RiskRadarResponse | null>(null);
async function loadRiskRadar() {
  riskLoading.value = true;
  try {
    riskData.value = await getReMgmtRiskRadar({ deptId: props.deptId });
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "加载风控雷达失败");
  } finally {
    riskLoading.value = false;
  }
}

function fmtWan(n?: number | null): string {
  if (n == null || n <= 0) return "¥0";
  if (n >= 10000) return `¥${(n / 10000).toFixed(1).replace(/\.0$/, "")}万`;
  return `¥${Math.round(n)}`;
}

function jumpTo(path?: string) {
  if (!path) return;
  void router.push(path);
}

watch(
  () => [props.deptId, props.month],
  () => {
    void loadBriefingHistory();
    if (activeTab.value === "loss") void loadLossAttribution();
    if (activeTab.value === "risk") void loadRiskRadar();
  }
);

watch(activeTab, (tab) => {
  if (tab === "loss" && !lossData.value) void loadLossAttribution();
  if (tab === "risk" && !riskData.value) void loadRiskRadar();
});

onMounted(() => {
  void loadBriefingHistory();
  void loadRiskRadar();
});

onBeforeUnmount(() => {
  stopBriefingStream();
});
</script>

<template>
  <section class="mgmt-ai-panel sb-ai-beam re-craft-enter" :class="{ 'is-streaming': briefingStreaming }">
    <div class="ma-header">
      <div class="ma-identity">
        <div class="ma-emblem" aria-hidden="true">
          <Sparkles :size="16" class="re-lucide-icon" />
        </div>
        <div class="ma-title">
          <span>管理侧 AI 经营参谋</span>
          <span class="ma-engine-pill">
            <ReMicroMotionBadge variant="ai-wave" label="知识库联动" />
          </span>
          <span v-if="riskData" class="ma-health re-tabular" :class="riskData.healthScore >= 85 ? 'ok' : riskData.healthScore >= 65 ? 'warn' : 'bad'">
            健康度 {{ riskData.healthScore }}
          </span>
          <span v-if="riskData?.highCount" class="ma-alert-pill">
            <ReMicroMotionBadge variant="radar-pulse" :label="`红灯 ${riskData.highCount}`" />
          </span>
        </div>
      </div>
      <el-segmented
        v-model="activeTab"
        size="small"
        :options="[
          { label: '早晚会简报', value: 'briefing' },
          { label: '丢单与卡点归因', value: 'loss' },
          { label: `风控雷达${riskData?.alerts?.length ? ` (${riskData.alerts.length})` : ''}`, value: 'risk' }
        ]"
      />
    </div>

    <!-- ==================== Tab 1: 早晚会 1 分钟 AI 经营简报 ==================== -->
    <div v-if="activeTab === 'briefing'" class="ma-body">
      <div class="ma-toolbar">
        <div class="ma-toolbar__left">
          <span class="ma-muted">简报模板</span>
          <el-select v-model="briefingType" size="small" style="width: 118px">
            <el-option value="MORNING" label="早会简报" />
            <el-option value="EVENING" label="晚会复盘" />
            <el-option value="WEEKLY" label="经营周报" />
          </el-select>
        </div>
        <div class="ma-toolbar__right">
          <el-dropdown v-if="briefingHistory.length" trigger="click" @command="(id: number) => openHistoryBriefing(id)">
            <el-button size="small" plain>
              <Clock :size="13" class="re-lucide-icon" style="margin-right: 4px" />
              历史归档 ({{ briefingHistory.length }})
            </el-button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item v-for="h in briefingHistory.slice(0, 8)" :key="h.id" :command="h.id">
                  <span>{{ h.title }}</span>
                  <span style="margin-left: 10px; font-size: 11px; color: #94a3b8">{{ h.createdAt ? h.createdAt.replace("T", " ").slice(5, 16) : h.periodLabel }}</span>
                </el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
          <el-button v-if="briefingStreaming" size="small" type="danger" plain @click="stopBriefingStream">停止</el-button>
          <el-button size="small" type="primary" :loading="briefingStreaming" @click="runStreamBriefing">
            <Sparkles :size="13" class="re-lucide-icon" style="margin-right: 4px" />
            流式生成简报
          </el-button>
          <el-button v-if="briefingStreamMd" size="small" plain @click="copyWecomText">
            <Copy :size="13" class="re-lucide-icon" style="margin-right: 4px" />
            复制群播报
          </el-button>
          <el-button v-if="briefingStreamMd" size="small" plain @click="downloadMarkdown">
            <Download :size="13" class="re-lucide-icon" style="margin-right: 4px" />
            导出 MD
          </el-button>
        </div>
      </div>

      <div v-if="briefingStage" class="ma-stage-bar">
        <ReMicroMotionBadge variant="ai-wave" />
        <span :class="{ 'sb-ai-shimmer': briefingStreaming }">{{ briefingStage }}</span>
      </div>

      <div v-if="briefingStreamMd" class="ma-briefing-box sb-blur-reveal">
        <div v-if="currentBriefing" class="ma-briefing-head">
          <strong>{{ currentBriefing.title }}</strong>
          <span class="ma-muted">{{ currentBriefing.deptName }}</span>
        </div>
        <div class="ma-briefing-md" v-html="renderSafeMarkdown(briefingStreamMd)" />
        <span v-if="briefingStreaming" class="ma-stream-tail sb-ai-shimmer">正在实时撰写…</span>
      </div>

      <div v-if="briefingCitations.length" class="ma-cite-strip">
        <span class="ma-cite-label">
          <BookOpen :size="13" class="re-lucide-icon" style="margin-right: 4px" />
          知识库依据：
        </span>
        <span v-for="c in briefingCitations" :key="c.citationNo" class="ma-cite-tag">
          [{{ c.citationNo }}] 《{{ c.docName }}》P{{ c.pageNo }}
        </span>
      </div>
    </div>

    <!-- ==================== Tab 2: 丢单与转化卡点 AI 归因 ==================== -->
    <div v-else-if="activeTab === 'loss'" v-loading="lossLoading" class="ma-body">
      <div class="ma-toolbar">
        <span class="ma-muted">{{ lossData?.scopeLabel || "管辖范围" }} · 周期 {{ lossData?.periodMonth || month || "本月" }}</span>
        <el-button size="small" :loading="lossLoading" @click="loadLossAttribution">
          <RefreshCw :size="13" class="re-lucide-icon" style="margin-right: 4px" />
          重新归因扫描
        </el-button>
      </div>

      <template v-if="lossData">
        <div class="ma-kpi-strip re-craft-enter">
          <div class="ma-kpi">
            <span>扫描商机数</span>
            <strong class="re-tabular">{{ springTotalAnalyzed }}</strong>
          </div>
          <div class="ma-kpi">
            <span>停滞 / 流失客户</span>
            <strong class="is-warn re-tabular">{{ springStalledCount }}</strong>
          </div>
          <div class="ma-kpi">
            <span>已带看未认购</span>
            <strong class="re-tabular">{{ springVisitedNotSub }}</strong>
          </div>
          <div class="ma-kpi">
            <span>潜在风险货值</span>
            <strong class="is-bad re-tabular">{{ fmtWan(springAtRiskGmv) }}</strong>
          </div>
        </div>

        <div class="ma-diag-box">
          <div class="ma-section-lbl">AI 营销归因诊断（{{ formatEnumLabel(lossData.aiSource) }}）</div>
          <p class="ma-diag-txt">{{ lossData.executiveDiagnosis }}</p>
        </div>

        <div v-if="lossData.topDrivers.length" class="ma-driver-list">
          <div v-for="(d, idx) in lossData.topDrivers" :key="d.category" class="ma-driver-card">
            <div class="ma-driver-head">
              <div>
                <span class="ma-rank-tag">Top {{ idx + 1 }}</span>
                <strong>{{ d.label }}</strong>
              </div>
              <div class="ma-driver-nums">
                <span>{{ d.count }} 组（{{ d.sharePct }}%）</span>
                <span class="is-bad">风险货值 {{ fmtWan(d.estimatedLostGmv) }}</span>
              </div>
            </div>
            <el-progress :percentage="Math.min(100, d.sharePct)" :show-text="false" :stroke-width="6" />
            <div class="ma-driver-meta"><strong>根因：</strong>{{ d.rootCause }}</div>
            <div class="ma-driver-meta"><strong>整改打法：</strong>{{ d.correctivePlaybook }}</div>
            <div v-if="d.sampleCustomers?.length" class="ma-samples">
              涉及客户样本：{{ d.sampleCustomers.join("、") }}
            </div>
          </div>
        </div>

        <div v-if="lossData.managementActions.length" class="ma-actions-box">
          <div class="ma-section-lbl">建议本周落地管理动作</div>
          <ul>
            <li v-for="(act, idx) in lossData.managementActions" :key="idx">{{ act }}</li>
          </ul>
        </div>
      </template>
    </div>

    <!-- ==================== Tab 3: 异常风控与作弊预警雷达 ==================== -->
    <div v-else v-loading="riskLoading" class="ma-body">
      <div class="ma-toolbar">
        <span class="ma-muted" style="display: inline-flex; align-items: center; gap: 5px">
          <ShieldAlert :size="14" class="re-lucide-icon" />
          {{ riskData?.summaryHeadline || "正在扫描飞单、撞单、刷跟进与超期占房风险…" }}
        </span>
        <el-button size="small" :loading="riskLoading" @click="loadRiskRadar">
          <RefreshCw :size="13" class="re-lucide-icon" style="margin-right: 4px" />
          重新风控扫描
        </el-button>
      </div>

      <template v-if="riskData">
        <div v-if="!riskData.alerts.length" class="ma-empty-hint is-ok">
          本周期暂无异常风控告警。
        </div>
        <div v-else class="ma-risk-list">
          <div v-for="a in riskData.alerts" :key="a.alertCode" class="ma-risk-card" :class="a.severity.toLowerCase()">
            <div class="ma-risk-top">
              <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap">
                <span class="ma-sev" :class="a.severity.toLowerCase()">
                  {{ a.severity === "HIGH" ? "高危" : a.severity === "MEDIUM" ? "中危" : "提示" }}
                </span>
                <strong>{{ a.title }}</strong>
                <span class="ma-muted">{{ a.advisorName }} · {{ a.targetLabel }}</span>
              </div>
              <el-button v-if="a.jumpPath" size="small" link type="primary" @click="jumpTo(a.jumpPath)">
                立即督办
              </el-button>
            </div>
            <div class="ma-driver-meta"><strong>异常证据：</strong>{{ a.evidence }}</div>
            <div class="ma-driver-meta"><strong>处置建议：</strong>{{ a.suggestedAction }}</div>
          </div>
        </div>
      </template>
    </div>
  </section>
</template>

<style scoped>
.mgmt-ai-panel {
  position: relative;
  overflow: hidden;
  background:
    radial-gradient(640px 200px at 96% -20%, rgba(22, 119, 255, 0.085), transparent 68%),
    radial-gradient(420px 160px at 4% -10%, rgba(99, 102, 241, 0.06), transparent 65%),
    var(--sb-stage-bg, #ffffff);
  border: 1px solid rgba(22, 119, 255, 0.16);
  border-radius: 16px;
  padding: 18px 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  box-shadow: 0 10px 30px -14px rgba(15, 23, 42, 0.12), 0 1px 2px rgba(15, 23, 42, 0.04);
}
.ma-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.ma-identity {
  display: flex;
  align-items: center;
  gap: 12px;
}
.ma-emblem {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  background: linear-gradient(135deg, #1677ff 0%, #4f46e5 100%);
  color: #ffffff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  box-shadow: 0 6px 14px -4px rgba(22, 119, 255, 0.45);
}
.ma-engine-pill {
  display: inline-flex;
  align-items: center;
  padding: 3px 9px;
  border-radius: 99px;
  background: rgba(22, 119, 255, 0.08);
  border: 1px solid rgba(22, 119, 255, 0.18);
  color: var(--sb-primary-color, #1677ff);
}
.ma-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 16px;
  font-weight: 700;
  letter-spacing: -0.015em;
  color: var(--sb-text-primary, #0f172a);
  flex-wrap: wrap;
}
.ma-sub {
  font-size: 12px;
  color: var(--sb-text-muted, #64748b);
  margin-top: 3px;
}
.ma-health {
  font-size: 11.5px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 99px;
}
.ma-health.ok { background: #dcfce7; color: #15803d; }
.ma-health.warn { background: #fef3c7; color: #b45309; }
.ma-health.bad { background: #fee2e2; color: #b91c1c; }
.ma-alert-pill {
  font-size: 11.5px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 99px;
  background: #fee2e2;
  color: #dc2626;
}
.ma-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.ma-toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.ma-toolbar__left,
.ma-toolbar__right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.ma-muted {
  font-size: 12px;
  color: var(--sb-text-muted, #64748b);
}
.ma-stage-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  background: #eff6ff;
  border: 1px solid #bfdbfe;
  border-radius: 8px;
  font-size: 12.5px;
  color: #1d4ed8;
}
.ma-pulse-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #1677ff;
}
.ma-briefing-box {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  padding: 14px 16px;
}
.ma-briefing-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  padding-bottom: 8px;
  margin-bottom: 10px;
  border-bottom: 1px solid #e2e8f0;
  font-size: 14px;
}
.ma-briefing-md {
  font-size: 13px;
  line-height: 1.72;
  color: #1e293b;
}
.ma-briefing-md :deep(h1),
.ma-briefing-md :deep(h2),
.ma-briefing-md :deep(h3),
.ma-briefing-md :deep(h4) {
  margin: 12px 0 6px;
  font-size: 13.5px;
  font-weight: 700;
  color: #0f172a;
}
.ma-briefing-md :deep(h1:first-child),
.ma-briefing-md :deep(h2:first-child),
.ma-briefing-md :deep(h3:first-child) {
  margin-top: 0;
}
.ma-briefing-md :deep(p) {
  margin: 4px 0;
}
.ma-briefing-md :deep(ul),
.ma-briefing-md :deep(ol) {
  margin: 4px 0 8px;
  padding-left: 18px;
}
.ma-briefing-md :deep(li) {
  margin: 2px 0;
}
.ma-briefing-md :deep(strong) {
  color: #0f172a;
  font-weight: 650;
}
.ma-stream-tail {
  display: inline-block;
  margin-top: 6px;
  font-size: 12px;
  font-weight: 500;
}
.ma-empty-hint {
  padding: 16px;
  background: #f8fafc;
  border: 1px dashed #cbd5e1;
  border-radius: 10px;
  font-size: 13px;
  color: #475569;
  line-height: 1.6;
}
.ma-empty-hint.is-ok {
  background: #f0fdf4;
  border-color: #bbf7d0;
  color: #15803d;
}
.ma-cite-strip {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 12px;
}
.ma-cite-label { color: #64748b; font-weight: 600; }
.ma-cite-tag {
  background: #eff6ff;
  color: #1d4ed8;
  border: 1px solid #bfdbfe;
  padding: 2px 8px;
  border-radius: 99px;
}
.ma-section-lbl {
  font-size: 13px;
  font-weight: 600;
  color: #334155;
  margin-bottom: 6px;
}
.ma-history-list {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.ma-history-chip {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  padding: 7px 10px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  cursor: pointer;
  font-size: 12px;
  color: #0f172a;
}
.ma-history-chip:hover { border-color: var(--sb-primary-color, #1677ff); }
.ma-history-chip span { font-size: 11px; color: #64748b; }
.ma-kpi-strip {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}
.ma-kpi {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.ma-kpi span { font-size: 12px; color: #64748b; }
.ma-kpi strong { font-size: 18px; color: #0f172a; font-variant-numeric: tabular-nums; }
.ma-kpi strong.is-warn { color: #d97706; }
.ma-kpi strong.is-bad, .is-bad { color: #dc2626; }
.ma-diag-box {
  background: rgba(37, 99, 235, 0.04);
  border: 1px solid rgba(37, 99, 235, 0.14);
  border-radius: 10px;
  padding: 11px 14px;
}
.ma-diag-txt { margin: 0; font-size: 13px; line-height: 1.65; color: #1e293b; }
.ma-driver-list { display: flex; flex-direction: column; gap: 10px; }
.ma-driver-card {
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.ma-driver-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 13.5px;
}
.ma-rank-tag {
  display: inline-block;
  padding: 1px 6px;
  border-radius: 4px;
  background: #eff6ff;
  color: #1d4ed8;
  font-size: 11px;
  font-weight: 700;
  margin-right: 6px;
}
.ma-driver-nums { display: flex; gap: 12px; font-size: 12.5px; color: #334155; }
.ma-driver-meta { font-size: 12.5px; color: #334155; line-height: 1.55; }
.ma-samples { font-size: 11.5px; color: #64748b; }
.ma-actions-box {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  padding: 10px 14px;
}
.ma-actions-box ul { margin: 0; padding-left: 18px; font-size: 13px; line-height: 1.7; color: #1e293b; }
.ma-risk-list { display: flex; flex-direction: column; gap: 10px; }
.ma-risk-card {
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  padding: 11px 14px;
  display: flex;
  flex-direction: column;
  gap: 5px;
  background: #ffffff;
}
.ma-risk-card.high { border-color: rgba(220, 38, 38, 0.24); background: #fffafa; }
.ma-risk-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
.ma-sev { font-size: 11px; font-weight: 700; padding: 1px 7px; border-radius: 99px; }
.ma-sev.high { background: #fee2e2; color: #b91c1c; }
.ma-sev.medium { background: #fef3c7; color: #b45309; }
.ma-sev.low { background: #e2e8f0; color: #475569; }
@media (max-width: 900px) {
  .ma-kpi-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>
