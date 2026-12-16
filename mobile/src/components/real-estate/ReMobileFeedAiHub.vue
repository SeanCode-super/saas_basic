<script setup lang="ts">
import { onMounted, reactive, ref } from "vue";
import { hasReAction, mobileWorkUrl } from "../../utils/re-navigation";
import { reGet, rePost } from "../../utils/re-queues";

const tab = ref<"rescue" | "visit" | "grading" | "wakeup" | "roi">("rescue");
const loading = ref(false);
const canManage = hasReAction("governance") || hasReAction("manage") || hasReAction("assign") || hasReAction("lead_dispatch");

const roi = ref<any>(null);
const rescue = ref<any>(null);
const visitRadar = ref<any>(null);
const grading = ref<any>(null);
const wakeup = ref<any>(null);

const wakeupForm = reactive({
  triggerType: "DISCOUNT_SPECIAL",
  projectName: "",
  hookDetail: ""
});

function fmtMoney(n?: number): string {
  return "¥" + Number(n || 0).toLocaleString("zh-CN", { maximumFractionDigits: 0 });
}

function copyScript(text: string, label = "AI话术") {
  uni.setClipboardData({
    data: text,
    success: () => uni.showToast({ title: `${label}已复制`, icon: "success" })
  });
}

function openOpp(id?: number) {
  if (!id) return;
  uni.navigateTo({ url: mobileWorkUrl("customers", "opportunities", id) });
}

async function loadAll() {
  loading.value = true;
  try {
    const [r1, r2, r3, r4, r5] = await Promise.all([
      reGet<any>("ai/feed/roi"),
      reGet<any>("ai/feed/golden-rescue"),
      reGet<any>("ai/feed/intent-grading"),
      reGet<any>("ai/feed/dormant-wakeup", { ...wakeupForm }),
      reGet<any>("ai/feed/visit-conversion")
    ]);
    roi.value = r1;
    rescue.value = r2;
    grading.value = r3;
    wakeup.value = r4;
    visitRadar.value = r5;
  } catch (e: any) {
    uni.showToast({ title: e?.message || "加载AI提转化引擎失败", icon: "none" });
  } finally {
    loading.value = false;
  }
}

async function handleReassign(oppId: number, targetUserId?: number) {
  if (!targetUserId) return;
  try {
    const res: any = await rePost(`ai/feed/golden-rescue/${oppId}/reassign`, { targetUserId });
    uni.setClipboardData({ data: res?.icebreakerScript || "" });
    uni.showToast({ title: `已改派给${res?.newOwnerName}`, icon: "success" });
    rescue.value = await reGet<any>("ai/feed/golden-rescue");
  } catch (e: any) {
    uni.showToast({ title: e?.message || "改派失败", icon: "none" });
  }
}

async function scanWakeup() {
  try {
    wakeup.value = await reGet<any>("ai/feed/dormant-wakeup", { ...wakeupForm });
    uni.showToast({ title: `匹配到 ${wakeup.value?.matchedCount || 0} 位老客`, icon: "none" });
  } catch (e: any) {
    uni.showToast({ title: e?.message || "扫描失败", icon: "none" });
  }
}

async function dispatchOneWakeup(oppId: number) {
  try {
    await rePost("ai/feed/dormant-wakeup/dispatch", {
      opportunityIds: [oppId],
      triggerLabel: wakeup.value?.triggerLabel,
      projectName: wakeupForm.projectName,
      hookDetail: wakeupForm.hookDetail
    });
    uni.showToast({ title: "已下发唤醒提醒任务", icon: "success" });
  } catch (e: any) {
    uni.showToast({ title: e?.message || "下发失败", icon: "none" });
  }
}

onMounted(() => void loadAll());
</script>

<template>
  <view class="mf-ai-wrap">
    <!-- 五大移动端高频 AI 引擎切换 -->
    <view class="mf-tabs" style="grid-template-columns: repeat(5, 1fr)">
      <button class="mf-tab" :class="{ on: tab === 'rescue' }" @click="tab = 'rescue'">
        首呼({{ rescue?.totalAtRisk || 0 }})
      </button>
      <button class="mf-tab" :class="{ on: tab === 'visit' }" @click="tab = 'visit'">
        约看({{ visitRadar?.readyToPushCount || 0 }})
      </button>
      <button class="mf-tab" :class="{ on: tab === 'grading' }" @click="tab = 'grading'">
        A+({{ grading?.aPlusCount || 0 }})
      </button>
      <button class="mf-tab" :class="{ on: tab === 'wakeup' }" @click="tab = 'wakeup'">
        唤醒
      </button>
      <button class="mf-tab" :class="{ on: tab === 'roi' }" @click="tab = 'roi'">
        ROI
      </button>
    </view>

    <view v-if="loading && !roi" class="mf-empty">AI 正在扫描信息流转化数据…</view>

    <!-- 1. 黄金 5 分钟首呼抢救 -->
    <view v-else-if="tab === 'rescue'" class="mf-sec">
      <view class="mf-banner warn">{{ rescue?.aiSummary }}</view>
      <view v-if="!rescue?.rescueLeads?.length" class="mf-empty">所有新线索均已完成有效首呼 🎉</view>
      <view v-for="item in rescue?.rescueLeads || []" :key="item.opportunityId" class="mf-card">
        <view class="c-top">
          <text class="strong" @click="openOpp(item.opportunityId)">{{ item.customerName }} ›</text>
          <text class="tag danger">超时 {{ item.elapsedMinutes }} 分 · {{ item.rescueStatus }}</text>
        </view>
        <text class="sub">归属：{{ item.ownerUserName }} · 推荐销冠：{{ item.recommendedAdvisorName }} ({{ item.recommendedReason }})</text>
        <view class="script-box">{{ item.aiIcebreakerWechat }}</view>
        <view class="btn-row">
          <button size="mini" class="btn-pri" @click="copyScript(item.aiIcebreakerWechat, '破冰微信钩子')">复制破冰微信</button>
          <button
            v-if="canManage && item.recommendedAdvisorId && item.recommendedAdvisorId !== item.ownerUserId"
            size="mini"
            class="btn-danger"
            @click="handleReassign(item.opportunityId, item.recommendedAdvisorId)"
          >
            抢救改派给销冠
          </button>
        </view>
      </view>
    </view>

    <!-- 1.5 AI 邀约带看攻坚（真实把客户约出来） -->
    <view v-else-if="tab === 'visit'" class="mf-sec">
      <view class="mf-banner info">{{ visitRadar?.aiSummary }}</view>
      <view v-if="!visitRadar?.leads?.length" class="mf-empty">当前活跃客户均已完成实地带看 🎉</view>
      <view v-for="v in visitRadar?.leads || []" :key="v.opportunityId" class="mf-card">
        <view class="c-top">
          <text class="strong" @click="openOpp(v.opportunityId)">{{ v.customerName }} ›</text>
          <text class="tag" :class="v.visitPriorityScore >= 80 ? 'danger' : 'warn'">
            约看分 {{ v.visitPriorityScore }} · {{ v.blockerLabel }}
          </text>
        </view>
        <text class="sub">卡点诊断：{{ v.blockerEvidence }}</text>
        <text class="sub" style="color: #15803d; font-weight: 600">🎯 邀约钩子：{{ v.recommendedVisitHook }}</text>
        <view class="script-box">{{ v.tailoredInviteWechatScript }}</view>
        <view class="btn-row">
          <button size="mini" class="btn-pri" @click="copyScript(v.tailoredInviteWechatScript, '定制约看话术')">一键复制约看微信</button>
          <button size="mini" class="btn-soft" @click="openOpp(v.opportunityId)">进入客户档案</button>
        </view>
      </view>
    </view>

    <!-- 2. 录音微信自动 A+ 必成榜 -->
    <view v-else-if="tab === 'grading'" class="mf-sec">
      <view class="mf-banner info">{{ grading?.aiSummary }}</view>
      <view v-for="g in grading?.items || []" :key="g.opportunityId" class="mf-card">
        <view class="c-top">
          <text class="strong" @click="openOpp(g.opportunityId)">{{ g.customerName }} ›</text>
          <text class="tag" :class="g.grade === 'A+' ? 'danger' : g.grade === 'A' ? 'warn' : ''">{{ g.gradeLabel }} · {{ g.aiScore }}分</text>
        </view>
        <view class="sig-row">
          <text v-for="s in g.buyingSignals" :key="s" class="sig">{{ s }}</text>
        </view>
        <text class="sub">{{ g.evidenceSnippet }}</text>
        <text class="sub" style="color: #1d4ed8">💡 下一步：{{ g.recommendedAction }}</text>
        <view class="btn-row">
          <button size="mini" class="btn-pri" @click="copyScript(g.closingScript, 'AI逼定话术')">复制逼定话术</button>
          <button size="mini" class="btn-soft" @click="openOpp(g.opportunityId)">看客户与录音</button>
        </view>
      </view>
    </view>

    <!-- 3. 沉睡老客 AI 二次淘金唤醒 -->
    <view v-else-if="tab === 'wakeup'" class="mf-sec">
      <view class="mf-card" style="background: #f8fafc">
        <input v-model="wakeupForm.projectName" class="mf-inp" placeholder="触发利好楼盘名" />
        <input v-model="wakeupForm.hookDetail" class="mf-inp" placeholder="利好钩子（如：工抵特价直降35万）" />
        <button size="mini" class="btn-pri" @click="scanWakeup">AI 重新扫描存量老客</button>
        <text v-if="wakeup" class="sub" style="color: #15803d; font-weight: 600">{{ wakeup.estimatedValueHint }}</text>
      </view>
      <view v-for="w in wakeup?.leads || []" :key="w.opportunityId" class="mf-card">
        <view class="c-top">
          <text class="strong" @click="openOpp(w.opportunityId)">{{ w.customerName }} ›</text>
          <text class="tag warn">匹配度 {{ w.matchScore }}分 · 沉睡{{ w.dormantDays }}天</text>
        </view>
        <text class="sub">{{ w.memoryAnchor }}</text>
        <view class="script-box">{{ w.aiWakeupWechatScript }}</view>
        <view class="btn-row">
          <button size="mini" class="btn-pri" @click="copyScript(w.aiWakeupWechatScript, '老客唤醒话术')">复制唤醒微信</button>
          <button size="mini" class="btn-soft" @click="dispatchOneWakeup(w.opportunityId)">派发跟进提醒</button>
        </view>
      </view>
    </view>

    <!-- 4. 30万信息流渠道 ROI 归因 -->
    <view v-else class="mf-sec">
      <view class="mf-banner info">{{ roi?.aiExecutiveSummary }}</view>
      <view v-if="roi" class="mf-kpi-grid">
        <view class="k"><text class="v">{{ fmtMoney(roi.totalMonthlySpend) }}</text><text class="l">月度总花费</text></view>
        <view class="k"><text class="v">{{ roi.totalLeads }}条</text><text class="l">总线索({{ fmtMoney(roi.avgCostPerLead) }}/条)</text></view>
        <view class="k"><text class="v danger">{{ roi.totalDeals }}单</text><text class="l">成单({{ roi.overallConversionPct }}%)</text></view>
        <view class="k"><text class="v ok">+{{ roi.projectedExtraDeals }}单</text><text class="l">AI优化预计增量</text></view>
      </view>
      <view v-for="ch in roi?.channels || []" :key="ch.channelCode" class="mf-card">
        <view class="c-top">
          <text class="strong">{{ ch.channelName }}</text>
          <text class="tag" :class="ch.aiDecisionType">{{ ch.aiDecision }}</text>
        </view>
        <text class="sub">花费 {{ fmtMoney(ch.monthlySpend) }} · {{ ch.totalLeads }}条 · 有效通时率 {{ ch.validCallRatePct }}% · 真意向率 {{ ch.highIntentRatePct }}%</text>
        <text class="sub">成单 {{ ch.dealCount }} 单 · 单均成本 {{ fmtMoney(ch.costPerDeal) }}</text>
        <text class="sub" style="color: #334155">{{ ch.aiReason }}</text>
      </view>
    </view>
  </view>
</template>

<style scoped>
.mf-ai-wrap {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.mf-tabs {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
}
.mf-tab {
  margin: 0;
  padding: 0;
  height: 36px;
  line-height: 36px;
  font-size: 12px;
  border-radius: 8px;
  background: #f1f5f9;
  color: #475569;
}
.mf-tab.on {
  background: #1e293b;
  color: #fff;
  font-weight: 600;
}
.mf-sec {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.mf-banner {
  padding: 10px 12px;
  border-radius: 10px;
  font-size: 12.5px;
  line-height: 1.5;
}
.mf-banner.warn {
  background: #fef2f2;
  color: #991b1b;
  border: 1px solid #fecaca;
}
.mf-banner.info {
  background: #eff6ff;
  color: #1e3a8a;
  border: 1px solid #bfdbfe;
}
.mf-kpi-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 8px;
}
.mf-kpi-grid .k {
  background: #fff;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  padding: 10px;
  display: flex;
  flex-direction: column;
}
.mf-kpi-grid .v {
  font-size: 16px;
  font-weight: 700;
  color: #0f172a;
}
.mf-kpi-grid .v.danger {
  color: #dc2626;
}
.mf-kpi-grid .v.ok {
  color: #16a34a;
}
.mf-kpi-grid .l {
  font-size: 11px;
  color: #64748b;
  margin-top: 2px;
}
.mf-card {
  background: #fff;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.c-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.strong {
  font-size: 14px;
  font-weight: 600;
  color: #0f172a;
}
.sub {
  font-size: 12px;
  color: #64748b;
  line-height: 1.45;
}
.tag {
  font-size: 11px;
  padding: 2px 6px;
  border-radius: 4px;
  background: #e2e8f0;
  color: #334155;
}
.tag.danger {
  background: #fee2e2;
  color: #dc2626;
  font-weight: 600;
}
.tag.warning,
.tag.warn {
  background: #fef3c7;
  color: #b45309;
  font-weight: 600;
}
.tag.success {
  background: #dcfce7;
  color: #15803d;
  font-weight: 600;
}
.sig-row {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
}
.sig {
  font-size: 11px;
  background: #dcfce7;
  color: #15803d;
  padding: 1px 6px;
  border-radius: 4px;
}
.script-box {
  font-size: 12px;
  color: #1e3a8a;
  background: #eff6ff;
  padding: 8px;
  border-radius: 6px;
  line-height: 1.5;
}
.btn-row {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.btn-pri {
  margin: 0;
  background: #2563eb;
  color: #fff;
  border-radius: 8px;
}
.btn-soft {
  margin: 0;
  background: #eff6ff;
  color: #1d4ed8;
  border-radius: 8px;
}
.btn-danger {
  margin: 0;
  background: #dc2626;
  color: #fff;
  border-radius: 8px;
}
.mf-inp {
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  padding: 6px 8px;
  background: #fff;
  font-size: 12.5px;
}
.mf-empty {
  text-align: center;
  color: #64748b;
  font-size: 13px;
  padding: 20px 0;
}
</style>
