<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { reGet, rePost } from "../../utils/re-queues";

const props = defineProps<{ mode: "overview" | "inventory" | "finance" | "rankings" }>();

const loading = ref(false);
const error = ref("");
const periodMonth = ref(new Date().toISOString().slice(0, 7));
const periodType = ref<"MONTH" | "QUARTER" | "YEAR">("MONTH");
const rankMetric = ref<"GMV" | "UNITS" | "CASH" | "VISITS" | "CONVERSION">("GMV");
const rankTab = ref<"personal" | "team" | "project">("personal");
const orgNodes = ref<any[]>([]);
const selectedDeptId = ref<number | undefined>(undefined);
const overview = ref<any>(null);
const inventory = ref<any>(null);
const financeRisk = ref<any>(null);
const rankings = ref<any>(null);
const mgmtAiTab = ref<"briefing" | "loss" | "risk">("briefing");
const mgmtAiLoading = ref(false);
const mgmtBriefing = ref<any>(null);
const mgmtLoss = ref<any>(null);
const mgmtRisk = ref<any>(null);

async function loadMgmtAi(which: "briefing" | "loss" | "risk" = mgmtAiTab.value) {
  mgmtAiTab.value = which;
  mgmtAiLoading.value = true;
  try {
    if (which === "briefing") {
      mgmtBriefing.value = await rePost("ai/management/briefing/generate", {
        deptId: selectedDeptId.value,
        month: periodMonth.value,
        briefingType: "MORNING"
      });
    } else if (which === "loss") {
      mgmtLoss.value = await reGet("ai/management/loss-attribution", {
        deptId: selectedDeptId.value,
        month: periodMonth.value
      });
    } else {
      mgmtRisk.value = await reGet("ai/management/risk-radar", {
        deptId: selectedDeptId.value
      });
    }
  } catch (e: any) {
    uni.showToast({ title: e?.message || "加载管理 AI 参谋失败", icon: "none" });
  } finally {
    mgmtAiLoading.value = false;
  }
}

function copyBriefingText() {
  const txt = mgmtBriefing.value?.wecomBroadcastText || mgmtBriefing.value?.contentMarkdown;
  if (!txt) return;
  uni.setClipboardData({
    data: txt,
    success: () => uni.showToast({ title: "简报群播报稿已复制", icon: "success" })
  });
}

const PERIOD_OPTIONS = [
  { key: "MONTH", label: "月度榜" },
  { key: "QUARTER", label: "季度榜" },
  { key: "YEAR", label: "年度榜" }
] as const;
const METRIC_OPTIONS = [
  { key: "GMV", label: "签约金额" },
  { key: "UNITS", label: "成交套数" },
  { key: "CASH", label: "回款额" },
  { key: "VISITS", label: "带看量" },
  { key: "CONVERSION", label: "转化率" }
] as const;

const selectedDeptLabel = computed(() => {
  if (!selectedDeptId.value) return "全管辖范围";
  return orgNodes.value.find((n) => n.id === selectedDeptId.value)?.deptName || "已选组织";
});

function fmtMoney(v?: number) {
  if (v == null || !Number.isFinite(Number(v))) return "-";
  return "¥" + Math.round(Number(v)).toLocaleString("zh-CN");
}

async function loadData() {
  loading.value = true;
  error.value = "";
  try {
    const tree = await reGet<any>("cockpit/org-tree");
    orgNodes.value = tree?.nodes || [];
    if (props.mode === "overview") {
      overview.value = await reGet<any>("cockpit/overview", { deptId: selectedDeptId.value, month: periodMonth.value });
    } else if (props.mode === "rankings") {
      rankings.value = await reGet<any>("cockpit/rankings", {
        deptId: selectedDeptId.value,
        periodType: periodType.value,
        month: periodMonth.value,
        metric: rankMetric.value
      });
    } else if (props.mode === "inventory") {
      inventory.value = await reGet<any>("cockpit/inventory-diagnostics");
    } else {
      financeRisk.value = await reGet<any>("cockpit/finance-risk");
    }
  } catch (e: any) {
    error.value = e?.message || "加载经营看板失败，请重试";
  } finally {
    loading.value = false;
  }
}

function onPickDept(e: any) {
  const idx = Number(e.detail.value);
  selectedDeptId.value = idx === 0 ? undefined : orgNodes.value[idx - 1]?.id;
  void loadData();
}

watch(() => props.mode, loadData);
onMounted(loadData);
</script>

<template>
  <view class="mc-wrap">
    <view v-if="error" class="mc-card mc-err">
      <text>{{ error }}</text>
      <button size="mini" @click="loadData">重新读取</button>
    </view>

    <!-- 组织与月份筛选 -->
    <view v-if="mode === 'overview' || mode === 'rankings'" class="mc-filters">
      <picker :range="['全管辖范围', ...orgNodes.map(n => n.deptName)]" @change="onPickDept">
        <view class="mc-pick">组织：{{ selectedDeptLabel }} ⌄</view>
      </picker>
      <picker mode="date" fields="month" :value="periodMonth" @change="periodMonth = $event.detail.value; loadData()">
        <view class="mc-pick">{{ periodMonth }} ⌄</view>
      </picker>
    </view>

    <!-- 0. 销售龙虎榜与多维排行 -->
    <template v-if="mode === 'rankings' && rankings">
      <view class="mc-filters">
        <picker :range="PERIOD_OPTIONS.map(p => p.label)" @change="periodType = PERIOD_OPTIONS[Number($event.detail.value)].key; loadData()">
          <view class="mc-pick">{{ PERIOD_OPTIONS.find(p => p.key === periodType)?.label }} ⌄</view>
        </picker>
        <picker :range="METRIC_OPTIONS.map(m => m.label)" @change="rankMetric = METRIC_OPTIONS[Number($event.detail.value)].key; loadData()">
          <view class="mc-pick">按{{ METRIC_OPTIONS.find(m => m.key === rankMetric)?.label }} ⌄</view>
        </picker>
      </view>
      <view class="mc-tab-row">
        <view class="mc-tab" :class="{ active: rankTab === 'personal' }" @click="rankTab = 'personal'">个人榜</view>
        <view class="mc-tab" :class="{ active: rankTab === 'team' }" @click="rankTab = 'team'">团队PK</view>
        <view class="mc-tab" :class="{ active: rankTab === 'project' }" @click="rankTab = 'project'">热销项目</view>
      </view>

      <view v-if="rankTab === 'personal'" class="mc-card">
        <text class="mc-title">个人销冠榜（{{ rankings.periodLabel }}）</text>
        <view v-if="!rankings.personalRankings?.length" class="mc-meta">当前周期暂无排行数据</view>
        <view v-for="r in rankings.personalRankings" :key="r.userId" class="mc-row-item">
          <view class="mc-between">
            <text class="mc-strong">#{{ r.rankNo }} {{ r.userName }} · {{ r.deptName }}</text>
            <text class="mc-val-sm blue">{{ fmtMoney(r.signedGmv) }}</text>
          </view>
          <text class="mc-meta">{{ r.signedOrders }}套 · 实收 {{ fmtMoney(r.cashReceived) }} · 带看 {{ r.periodVisits }} · 转化 {{ r.conversionPct }}%</text>
        </view>
      </view>

      <view v-else-if="rankTab === 'team'" class="mc-card">
        <text class="mc-title">团队 / 门店 PK 榜</text>
        <view v-if="!rankings.teamRankings?.length" class="mc-meta">当前周期暂无团队排行数据</view>
        <view v-for="t in rankings.teamRankings" :key="t.deptId" class="mc-row-item">
          <view class="mc-between">
            <text class="mc-strong">#{{ t.rankNo }} {{ t.deptName }}</text>
            <text class="mc-val-sm green">{{ fmtMoney(t.signedGmv) }} ({{ t.achievementPct }}%)</text>
          </view>
          <text class="mc-meta">在编 {{ t.memberCount }}人 · 人均 {{ fmtMoney(t.perCapitaGmv) }} · {{ t.signedOrders }}套 · 带看 {{ t.periodVisits }}</text>
        </view>
      </view>

      <view v-else class="mc-card">
        <text class="mc-title">项目热销榜</text>
        <view v-if="!rankings.projectRankings?.length" class="mc-meta">当前周期暂无项目成交数据</view>
        <view v-for="p in rankings.projectRankings" :key="p.projectId" class="mc-row-item">
          <view class="mc-between">
            <text class="mc-strong">#{{ p.rankNo }} {{ p.projectName }} ({{ p.city }})</text>
            <text class="mc-val-sm blue">{{ fmtMoney(p.signedGmv) }}</text>
          </view>
          <text class="mc-meta">{{ p.signedOrders }}套 · 实收 {{ fmtMoney(p.cashReceived) }} · 去化 {{ p.sellThroughPct }}%</text>
        </view>
      </view>
    </template>

    <!-- 1. 经营与团队作战总览 -->
    <template v-if="mode === 'overview' && overview">
      <view class="mc-card">
        <view class="mc-between" style="margin-bottom: 8px">
          <text class="mc-title" style="margin-bottom: 0">管理侧 AI 经营参谋</text>
          <button size="mini" type="primary" :disabled="mgmtAiLoading" @click="loadMgmtAi(mgmtAiTab)">
            {{ mgmtAiLoading ? "分析中…" : "立即刷新" }}
          </button>
        </view>
        <view class="mc-tab-row">
          <view class="mc-tab" :class="{ active: mgmtAiTab === 'briefing' }" @click="loadMgmtAi('briefing')">早晚会简报</view>
          <view class="mc-tab" :class="{ active: mgmtAiTab === 'loss' }" @click="loadMgmtAi('loss')">丢单归因</view>
          <view class="mc-tab" :class="{ active: mgmtAiTab === 'risk' }" @click="loadMgmtAi('risk')">风控雷达</view>
        </view>
        <view v-if="mgmtAiTab === 'briefing'">
          <template v-if="mgmtBriefing">
            <view class="mc-between" style="margin-bottom: 6px">
              <text class="mc-strong">{{ mgmtBriefing.title }}</text>
              <button size="mini" @click="copyBriefingText">复制群发</button>
            </view>
            <text class="mc-meta" style="white-space: pre-wrap; color: #1e293b">{{ mgmtBriefing.contentMarkdown }}</text>
          </template>
          <text v-else class="mc-meta">点击上方按钮，1 分钟自动生成本组织早晚会冲刺简报。</text>
        </view>
        <view v-else-if="mgmtAiTab === 'loss'">
          <template v-if="mgmtLoss">
            <text class="mc-meta" style="color: #1e293b; margin-bottom: 6px">{{ mgmtLoss.executiveDiagnosis }}</text>
            <view v-for="d in (mgmtLoss.topDrivers || []).slice(0, 3)" :key="d.category" class="mc-row-item">
              <view class="mc-between">
                <text class="mc-strong">{{ d.label }}</text>
                <text class="mc-val-sm red">{{ d.count }}组 ({{ d.sharePct }}%)</text>
              </view>
              <text class="mc-meta">{{ d.correctivePlaybook }}</text>
            </view>
          </template>
          <text v-else class="mc-meta">点击「丢单归因」分析当前停滞客户与丢单 Top 原因。</text>
        </view>
        <view v-else>
          <template v-if="mgmtRisk">
            <text class="mc-strong">风控健康度：{{ mgmtRisk.healthScore }} 分（高危 {{ mgmtRisk.highCount }} 项）</text>
            <text class="mc-meta" style="margin-bottom: 6px">{{ mgmtRisk.summaryHeadline }}</text>
            <view v-for="a in (mgmtRisk.alerts || []).slice(0, 4)" :key="a.alertCode" class="mc-row-item">
              <text class="mc-strong">[{{ a.severity }}] {{ a.title }} · {{ a.advisorName }}</text>
              <text class="mc-meta">{{ a.evidence }}</text>
            </view>
          </template>
          <text v-else class="mc-meta">点击「风控雷达」扫描飞单、撞单、刷跟进与超期风险。</text>
        </view>
      </view>

      <view class="mc-kpi-grid">
        <view class="mc-kpi"><text class="mc-label">签约 GMV</text><text class="mc-val blue">{{ fmtMoney(overview.kpis.signedGmv) }}</text></view>
        <view class="mc-kpi"><text class="mc-label">目标达成</text><text class="mc-val green">{{ overview.kpis.achievementPct }}%</text></view>
        <view class="mc-kpi"><text class="mc-label">当月带看</text><text class="mc-val">{{ overview.kpis.periodVisits }}</text></view>
        <view class="mc-kpi"><text class="mc-label">逾期风险客</text><text class="mc-val red">{{ overview.kpis.overdueOpportunities }}</text></view>
      </view>

      <view v-if="overview.childNodes?.length" class="mc-card">
        <text class="mc-title">下级组织 PK（点任意组织下钻）</text>
        <view v-for="c in overview.childNodes" :key="c.deptId" class="mc-row-item" @click="selectedDeptId = c.deptId; loadData()">
          <view class="mc-between">
            <text class="mc-strong">{{ c.deptName }}</text>
            <text class="mc-val-sm blue">{{ fmtMoney(c.signedGmv) }} ({{ c.achievementPct }}%)</text>
          </view>
          <text class="mc-meta">在编 {{ c.memberCount }}人 · 带看 {{ c.periodVisits }} · 签约 {{ c.signedOrders }}套 · 逾期 {{ c.overdueOpportunities }}</text>
        </view>
      </view>

      <view class="mc-card">
        <text class="mc-title">6 阶段转化漏斗</text>
        <view v-for="f in overview.funnel" :key="f.stageKey" class="mc-between mc-funnel-row">
          <text>{{ f.stageLabel }}</text>
          <text class="mc-strong">{{ f.count }}（{{ f.conversionPct }}%）</text>
        </view>
      </view>

      <view v-if="overview.memberRankings?.length" class="mc-card">
        <text class="mc-title">团队成员效能诊断</text>
        <view v-for="m in overview.memberRankings.slice(0, 15)" :key="m.userId" class="mc-row-item">
          <view class="mc-between">
            <text class="mc-strong">{{ m.userName }} · {{ m.deptName }}</text>
            <text class="mc-tag">{{ m.quadrantTag }}</text>
          </view>
          <text class="mc-meta">带看 {{ m.periodVisits }} · 签约 {{ m.signedOrders }} · {{ fmtMoney(m.signedGmv) }} · 逾期 {{ m.overdueOpportunities }}</text>
        </view>
      </view>
    </template>

    <!-- 2. 项目去化与高阻原因 -->
    <template v-else-if="mode === 'inventory' && inventory">
      <view class="mc-card">
        <text class="mc-title">在售项目去化率</text>
        <view v-for="p in inventory.projects" :key="p.projectId" class="mc-row-item">
          <view class="mc-between">
            <text class="mc-strong">{{ p.projectName }} ({{ p.city }})</text>
            <text class="mc-val-sm blue">去化 {{ p.sellThroughPct }}%</text>
          </view>
          <text class="mc-meta">总 {{ p.totalUnits }} / 可售 {{ p.forSaleUnits }} / 已签 {{ p.signedUnits }} · 超期未核 {{ p.staleUnits }}</text>
        </view>
      </view>
      <view v-if="inventory.rejectionReasons?.length" class="mc-card">
        <text class="mc-title">高阻房源客户拒绝原因分布</text>
        <view v-for="r in inventory.rejectionReasons" :key="r.reasonCode" class="mc-between mc-funnel-row">
          <text>{{ r.reasonLabel }}</text>
          <text class="mc-strong">{{ r.count }} 次</text>
        </view>
      </view>
    </template>

    <!-- 3. 资金回款与风险 -->
    <template v-else-if="mode === 'finance' && financeRisk">
      <view class="mc-kpi-grid">
        <view class="mc-kpi"><text class="mc-label">自销实收</text><text class="mc-val blue">{{ fmtMoney(financeRisk.selfSaleCash) }}</text></view>
        <view class="mc-kpi"><text class="mc-label">代理费实收</text><text class="mc-val green">{{ fmtMoney(financeRisk.agencyFeeCash) }}</text></view>
        <view class="mc-kpi"><text class="mc-label">累计退佣</text><text class="mc-val">{{ fmtMoney(financeRisk.totalClawback) }}</text></view>
        <view class="mc-kpi"><text class="mc-label">个人待抵扣</text><text class="mc-val red">{{ fmtMoney(financeRisk.pendingDeficit) }}</text></view>
      </view>
      <view class="mc-card">
        <text class="mc-title">应收账款账龄分布</text>
        <view v-for="b in financeRisk.agingBuckets" :key="b.bucketLabel" class="mc-between mc-funnel-row">
          <text>{{ b.bucketLabel }} ({{ b.scheduleCount }}期)</text>
          <text class="mc-strong">{{ fmtMoney(b.unpaidAmount) }}</text>
        </view>
      </view>
    </template>
  </view>
</template>

<style scoped>
.mc-wrap { padding-bottom: 24px; }
.mc-filters { display: flex; gap: 8px; margin-bottom: 10px; }
.mc-pick { background: #f1f5f9; padding: 10px 12px; border-radius: 8px; font-size: 14px; color: #0f172a; }
.mc-kpi-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 10px; }
.mc-kpi { background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px; }
.mc-label { display: block; font-size: 12px; color: #64748b; }
.mc-val { display: block; font-size: 17px; font-weight: 700; margin-top: 4px; color: #0f172a; }
.mc-val-sm { font-size: 14px; font-weight: 700; }
.blue { color: #2563eb; } .green { color: #16a34a; } .red { color: #dc2626; }
.mc-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px; margin-bottom: 10px; }
.mc-err { border-color: #fca5a5; background: #fef2f2; }
.mc-title { display: block; font-size: 15px; font-weight: 600; margin-bottom: 8px; color: #0f172a; }
.mc-row-item { padding: 8px 0; border-bottom: 1px solid #f1f5f9; }
.mc-between { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.mc-funnel-row { padding: 6px 0; border-bottom: 1px solid #f8fafc; font-size: 14px; }
.mc-strong { font-weight: 600; color: #0f172a; }
.mc-meta { display: block; font-size: 12px; color: #64748b; margin-top: 3px; }
.mc-tag { font-size: 11px; padding: 2px 6px; border-radius: 4px; background: #eff6ff; color: #2563eb; }
.mc-tab-row { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin-bottom: 10px; }
.mc-tab { text-align: center; padding: 8px 4px; border-radius: 8px; background: #f1f5f9; color: #475569; font-size: 13px; font-weight: 600; }
.mc-tab.active { background: #1d4ed8; color: #fff; }
</style>
