<script setup lang="ts">
import { computed, ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import ReMobileNav from "../../components/real-estate/ReMobileNav.vue";
import ReAccessNotice from "../../components/real-estate/ReAccessNotice.vue";
import ReStaffPicker from "../../components/real-estate/ReStaffPicker.vue";
import { opportunityStageLabel } from "../../../../shared/real-estate/follow-up-history";
import { useEstatePageAccess } from "../../utils/re-page-access";
import { hasReAction } from "../../utils/re-navigation";
import {
  apiDecideReSubtreeApproval,
  apiDropReSubtreeOpportunities,
  apiGetReCockpitOrgTree,
  apiGetReCockpitOverview,
  apiGetReSubtreeDossier,
  apiGetReSubtreeFinanceLedger,
  apiGetReSubtreeRiskAudit,
  apiListReSubtreeApprovals,
  apiListReSubtreeOpportunities,
  apiListReSubtreePeers,
  apiReassignReSubtreeOpportunities,
  type MobileSubtreePeriod
} from "../../api/real-estate";

type TeamTab = "overview" | "approvals" | "opportunities" | "finance" | "risk";

const tab = ref<TeamTab>("overview");
const periodType = ref<MobileSubtreePeriod>("MONTH");
const selectedDeptId = ref<number | undefined>(undefined);
const selectedUserId = ref<number | undefined>(undefined);
const selectedTargetName = ref("我的管辖范围");

const loading = ref(false);
const busy = ref(false);
const orgTree = ref<any>(null);
const overview = ref<any>(null);
const dossier = ref<any>(null);
const approvals = ref<any[]>([]);
const opportunities = ref<any[]>([]);
const overdueOnly = ref(false);
const financeLedger = ref<any>(null);
const riskAudit = ref<any>(null);
const peers = ref<any[]>([]);

const canTeam = computed(() => hasReAction("team"));
const periods: Array<{ label: string; value: MobileSubtreePeriod }> = [
  { label: "今日", value: "DAY" },
  { label: "本周", value: "WEEK" },
  { label: "本月", value: "MONTH" },
  { label: "本季", value: "QUARTER" },
  { label: "本年", value: "YEAR" }
];

function money(v?: number | null) {
  const n = Number(v || 0);
  if (Math.abs(n) >= 10000) return `¥${(n / 10000).toFixed(2)}万`;
  return `¥${n.toLocaleString()}`;
}

function deltaText(v?: number | null) {
  const n = Number(v ?? 0);
  if (n > 0) return `↑ +${n}%`;
  if (n < 0) return `↓ ${n}%`;
  return "持平";
}

function scopeQuery() {
  return selectedUserId.value
    ? { userId: selectedUserId.value, periodType: periodType.value }
    : { deptId: selectedDeptId.value, periodType: periodType.value };
}

async function loadAll() {
  loading.value = true;
  try {
    const month = new Date().toISOString().slice(0, 7);
    const [tree, ov, ds, aps, peerList] = await Promise.all([
      apiGetReCockpitOrgTree(),
      apiGetReCockpitOverview(selectedDeptId.value, month),
      apiGetReSubtreeDossier(scopeQuery()),
      apiListReSubtreeApprovals(selectedUserId.value ? { userId: selectedUserId.value } : { deptId: selectedDeptId.value }),
      apiListReSubtreePeers()
    ]);
    orgTree.value = tree;
    overview.value = ov;
    dossier.value = ds;
    approvals.value = aps || [];
    peers.value = peerList || [];
    if (!selectedUserId.value && ov?.activeDeptName) {
      selectedTargetName.value = ov.activeDeptName;
    }
    if (tab.value === "opportunities") await loadOpportunities();
    if (tab.value === "finance") await loadFinance();
    if (tab.value === "risk") await loadRisk();
  } catch (err: any) {
    uni.showToast({ title: err?.message || "加载穿透管理数据失败", icon: "none" });
  } finally {
    loading.value = false;
  }
}

async function loadOpportunities() {
  opportunities.value = await apiListReSubtreeOpportunities({
    deptId: selectedUserId.value ? undefined : selectedDeptId.value,
    userId: selectedUserId.value,
    overdueOnly: overdueOnly.value
  });
}

async function loadFinance() {
  financeLedger.value = await apiGetReSubtreeFinanceLedger(scopeQuery());
}

async function loadRisk() {
  riskAudit.value = await apiGetReSubtreeRiskAudit(scopeQuery());
}

function switchTab(next: TeamTab) {
  tab.value = next;
  if (next === "opportunities") void loadOpportunities();
  if (next === "finance") void loadFinance();
  if (next === "risk") void loadRisk();
}

function switchPeriod(p: MobileSubtreePeriod) {
  periodType.value = p;
  void loadAll();
}

function focusDept(deptId?: number, name?: string) {
  selectedUserId.value = undefined;
  selectedDeptId.value = deptId;
  selectedTargetName.value = name || "全管辖范围";
  void loadAll();
}

function focusUser(userId: number, userName: string) {
  selectedUserId.value = userId;
  selectedTargetName.value = `${userName}（个人）`;
  void loadAll();
}

async function handleApproval(item: any, approved: boolean) {
  busy.value = true;
  try {
    const res = await apiDecideReSubtreeApproval({
      itemType: item.itemType,
      itemId: item.itemId,
      approved,
      comment: approved ? "掌上直批通过" : "掌上直批驳回"
    });
    uni.showToast({ title: res?.message || "已处理", icon: "success" });
    await loadAll();
  } catch (err: any) {
    uni.showToast({ title: err?.message || "审批失败", icon: "none" });
  } finally {
    busy.value = false;
  }
}

const reassigningOpp = ref<any>(null);
const reassignTargetUserId = ref<number | null>(null);

function handleReassignOpp(opp: any) {
  if (!peers.value.length) {
    uni.showToast({ title: "暂无可改派同事", icon: "none" });
    return;
  }
  reassigningOpp.value = opp;
  reassignTargetUserId.value = null;
}

async function confirmTeamReassign() {
  if (!reassigningOpp.value || !reassignTargetUserId.value) {
    uni.showToast({ title: "请先搜索并选择接办同事", icon: "none" });
    return;
  }
  try {
    const res = await apiReassignReSubtreeOpportunities({
      opportunityIds: [reassigningOpp.value.id],
      targetUserId: reassignTargetUserId.value,
      reason: "掌上穿透改派"
    });
    uni.showToast({ title: res?.message || "改派成功", icon: "success" });
    reassigningOpp.value = null;
    reassignTargetUserId.value = null;
    await loadOpportunities();
  } catch (err: any) {
    uni.showToast({ title: err?.message || "改派失败", icon: "none" });
  }
}

async function handleDropOpp(opp: any) {
  try {
    const res = await apiDropReSubtreeOpportunities({
      opportunityIds: [opp.id],
      reason: "掌上穿透退回公海"
    });
    uni.showToast({ title: res?.message || "已退回公海", icon: "success" });
    await loadOpportunities();
  } catch (err: any) {
    uni.showToast({ title: err?.message || "退海失败", icon: "none" });
  }
}

onLoad((params) => {
  if (params?.tab && ["overview", "approvals", "opportunities", "finance", "risk"].includes(params.tab)) {
    tab.value = params.tab as TeamTab;
  }
});

const { state: estateAccess, check: retryAccess } = useEstatePageAccess("team", loadAll);
</script>

<template>
  <ReAccessNotice v-if="estateAccess !== 'allowed'" :state="estateAccess" @retry="retryAccess" />
  <view v-else class="estate-page re-team-page">
    <ReMobileNav active="team" title="掌上穿透管理" />

    <!-- 当前聚焦对象 + 多时段切换 -->
    <view class="re-card re-hero-card">
      <view class="re-hero-top">
        <view>
          <text class="re-target-name">{{ selectedTargetName }}</text>
          <text v-if="dossier" class="re-meta">{{ dossier.startDate }} ~ {{ dossier.endDate }}</text>
        </view>
        <button v-if="selectedUserId || selectedDeptId" class="re-mini-pill" @click="focusDept(undefined, '全管辖范围')">
          返回上级
        </button>
      </view>
      <view class="re-period-row">
        <button
          v-for="p in periods"
          :key="p.value"
          class="re-period-btn"
          :class="{ active: periodType === p.value }"
          @click="switchPeriod(p.value)"
        >
          {{ p.label }}
        </button>
      </view>
    </view>

    <!-- 6 项核心 KPI 卡片（含环比） -->
    <view v-if="dossier" class="re-kpi-grid">
      <view class="re-kpi-item">
        <text class="re-kpi-label">签约 GMV</text>
        <text class="re-kpi-val primary">{{ money(dossier.kpis.signedGmv) }}</text>
        <text v-if="dossier.comparison" class="re-kpi-sub">{{ deltaText(dossier.comparison.gmvDeltaPct) }}</text>
      </view>
      <view class="re-kpi-item">
        <text class="re-kpi-label">目标达成</text>
        <text class="re-kpi-val success">{{ dossier.kpis.achievementPct }}%</text>
        <text class="re-kpi-sub">签约 {{ dossier.kpis.signedOrders }} 套</text>
      </view>
      <view class="re-kpi-item">
        <text class="re-kpi-label">实收回款</text>
        <text class="re-kpi-val">{{ money(dossier.kpis.cashReceived) }}</text>
        <text v-if="dossier.comparison" class="re-kpi-sub">{{ deltaText(dossier.comparison.cashDeltaPct) }}</text>
      </view>
      <view class="re-kpi-item">
        <text class="re-kpi-label">带看量</text>
        <text class="re-kpi-val">{{ dossier.kpis.periodVisits }}</text>
        <text class="re-kpi-sub">转化 {{ dossier.kpis.conversionPct }}%</text>
      </view>
      <view class="re-kpi-item">
        <text class="re-kpi-label">跟进勤奋度</text>
        <text class="re-kpi-val">{{ dossier.kpis.followUpCount }}</text>
        <text class="re-kpi-sub">有效 {{ dossier.kpis.effectiveFollowUps }}</text>
      </view>
      <view class="re-kpi-item">
        <text class="re-kpi-label">逾期预警客</text>
        <text class="re-kpi-val danger">{{ dossier.kpis.overdueOpportunities }}</text>
        <text class="re-kpi-sub">活跃 {{ dossier.kpis.activeOpportunities }}</text>
      </view>
    </view>

    <!-- 5 大穿透功能 Tab -->
    <view class="re-tabs-row">
      <button class="re-tab-btn" :class="{ active: tab === 'overview' }" @click="switchTab('overview')">团队成员</button>
      <button class="re-tab-btn" :class="{ active: tab === 'approvals' }" @click="switchTab('approvals')">
        待批({{ approvals.length }})
      </button>
      <button class="re-tab-btn" :class="{ active: tab === 'opportunities' }" @click="switchTab('opportunities')">商机救单</button>
      <button class="re-tab-btn" :class="{ active: tab === 'finance' }" @click="switchTab('finance')">回款佣金</button>
      <button class="re-tab-btn" :class="{ active: tab === 'risk' }" @click="switchTab('risk')">风控审计</button>
    </view>

    <!-- Tab 1: 下级组织 PK & 团队成员 -->
    <view v-if="tab === 'overview'">
      <view v-if="overview?.childNodes?.length" class="re-card">
        <text class="re-sec-title">下级组织（点击穿透查看）</text>
        <view
          v-for="node in overview.childNodes"
          :key="node.deptId"
          class="re-list-row"
          @click="focusDept(node.deptId, node.deptName)"
        >
          <view>
            <text class="re-row-main">{{ node.deptName }}（{{ node.memberCount }}人）</text>
            <text class="re-meta">活跃 {{ node.activeOpportunities }} · 逾期 {{ node.overdueOpportunities }} · 带看 {{ node.periodVisits }}</text>
          </view>
          <view class="re-row-right">
            <text class="re-money">{{ money(node.signedGmv) }}</text>
            <text class="re-meta">达成 {{ node.achievementPct }}%</text>
          </view>
        </view>
      </view>

      <view class="re-card">
        <text class="re-sec-title">团队成员（点击姓名查看个人业绩）</text>
        <view
          v-for="m in overview?.memberRankings || []"
          :key="m.userId"
          class="re-list-row"
          @click="focusUser(m.userId, m.userName)"
        >
          <view>
            <text class="re-row-main">{{ m.userName }} · {{ m.deptName }}</text>
            <text class="re-meta">活跃 {{ m.activeOpportunities }} · 逾期 {{ m.overdueOpportunities }} · {{ m.quadrantTag }}</text>
          </view>
          <view class="re-row-right">
            <text class="re-money">{{ money(m.signedGmv) }}</text>
            <text class="re-meta">带看 {{ m.periodVisits }}</text>
          </view>
        </view>
      </view>
    </view>

    <!-- Tab 2: 掌上待我直批 -->
    <view v-else-if="tab === 'approvals'" class="re-card">
      <text class="re-sec-title">待我审批（{{ approvals.length }}）</text>
      <text v-if="!approvals.length" class="re-meta">当前范围内暂无待审批事项</text>
      <view v-for="ap in approvals" :key="ap.itemType + '-' + ap.itemId" class="re-item-card">
        <text class="re-row-main">{{ ap.title }}</text>
        <text class="re-meta">申请人：{{ ap.applicantName }} · {{ ap.deptName }}</text>
        <text class="re-meta">{{ ap.summary }}</text>
        <view v-if="canTeam" class="re-btn-row">
          <button class="re-act-btn primary" :disabled="busy" @click="handleApproval(ap, true)">同意</button>
          <button class="re-act-btn danger" :disabled="busy" @click="handleApproval(ap, false)">驳回</button>
        </view>
      </view>
    </view>

    <!-- Tab 3: 商机监控与救单改派 -->
    <view v-else-if="tab === 'opportunities'" class="re-card">
      <view class="re-hero-top" style="margin-bottom: 10px">
        <text class="re-sec-title" style="margin-bottom: 0">在手商机（{{ opportunities.length }}）</text>
        <button class="re-mini-pill" @click="overdueOnly = !overdueOnly; loadOpportunities()">
          {{ overdueOnly ? "显示全部" : "仅看逾期" }}
        </button>
      </view>
      <view v-if="reassigningOpp" class="re-item-card" style="background: #f8fbff; border: 1px solid #93c5fd; margin-bottom: 10px">
        <text class="re-row-main">改派商机：{{ reassigningOpp.title }}</text>
        <text class="re-meta" style="margin-bottom: 8px">当前顾问：{{ reassigningOpp.ownerUserName }}</text>
        <ReStaffPicker
          v-model="reassignTargetUserId"
          :options="peers"
          title="选择接办同事"
          placeholder="搜索或选择接办同事"
        />
        <view class="re-btn-row" style="margin-top: 8px">
          <button class="re-act-btn" @click="reassigningOpp = null">取消</button>
          <button class="re-act-btn primary" @click="confirmTeamReassign">确认改派</button>
        </view>
      </view>
      <text v-if="!opportunities.length" class="re-meta">暂无符合条件的商机</text>
      <view v-for="o in opportunities" :key="o.id" class="re-item-card">
        <text class="re-row-main">{{ o.title }} <text v-if="o.overdue" class="re-danger-tag">[已逾期]</text></text>
        <text class="re-meta">顾问：{{ o.ownerUserName }} · 阶段：{{ opportunityStageLabel(o.stage) }}</text>
        <view v-if="canTeam" class="re-btn-row">
          <button class="re-act-btn primary" @click="handleReassignOpp(o)">改派同事</button>
          <button class="re-act-btn danger" @click="handleDropOpp(o)">退回公海</button>
        </view>
      </view>
    </view>

    <!-- Tab 4: 回款与佣金账本 -->
    <view v-else-if="tab === 'finance'" class="re-card">
      <text class="re-sec-title">回款与佣金概览</text>
      <view v-if="financeLedger" class="re-fin-summary">
        <text class="re-meta">时段实收：{{ money(financeLedger.confirmedCash) }} · 逾期未收：{{ money(financeLedger.overdueReceivable) }}（{{ financeLedger.overdueScheduleCount }}笔）</text>
        <text class="re-meta">计提佣金：{{ money(financeLedger.accruedCommission) }} · 已发：{{ money(financeLedger.paidCommission) }} · 冲回：{{ money(financeLedger.clawbackCommission) }}</text>
      </view>
      <text class="re-sec-title" style="margin-top: 10px">逾期未回款明细</text>
      <text v-if="!(financeLedger?.overdueSchedules?.length)" class="re-meta">当前无逾期未回款分期</text>
      <view v-for="s in financeLedger?.overdueSchedules || []" :key="s.id" class="re-item-card">
        <text class="re-row-main">{{ s.projectName }} · {{ s.orderNo }}</text>
        <text class="re-meta">顾问：{{ s.ownerName }} · 未收 {{ money(s.unpaidAmount) }} · 逾期 {{ s.overdueDays }} 天</text>
      </view>
    </view>

    <!-- Tab 5: 防飞单风控审计 -->
    <view v-else-if="tab === 'risk'" class="re-card">
      <text class="re-sec-title">防飞单风控审计</text>
      <view v-if="riskAudit" class="re-fin-summary">
        <text class="re-meta">审计总数 {{ riskAudit.totalEvents }} · 明文查号/导出 {{ riskAudit.phoneRevealCount }} · 改派退海 {{ riskAudit.poolDropCount }} · 调价折扣 {{ riskAudit.priceChangeCount }}</text>
      </view>
      <text v-if="!(riskAudit?.events?.length)" class="re-meta">该时段暂无敏感操作审计记录</text>
      <view v-for="ev in riskAudit?.events || []" :key="ev.id" class="re-item-card">
        <text class="re-row-main">[{{ ev.riskLevel === "HIGH" ? "高危" : ev.riskLevel === "MEDIUM" ? "中危" : "常规" }}] {{ ev.actionLabel }}</text>
        <text class="re-meta">操作人：{{ ev.actorUserName }} · {{ ev.createdAt }}</text>
      </view>
    </view>
  </view>
</template>

<style scoped>
.re-team-page { padding: 12px; padding-bottom: 36px; }
.re-card { background: #fff; border-radius: 12px; padding: 12px; margin-bottom: 10px; box-shadow: 0 1px 4px rgba(15, 23, 42, 0.05); }
.re-hero-card { background: linear-gradient(135deg, #eff6ff 0%, #ffffff 100%); border: 1px solid #dbeafe; }
.re-hero-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.re-target-name { display: block; font-size: 16px; font-weight: 700; color: #0f172a; }
.re-meta { display: block; font-size: 12px; color: #64748b; margin-top: 2px; }
.re-period-row { display: flex; gap: 6px; margin-top: 10px; }
.re-period-btn { flex: 1; font-size: 12px; height: 30px; padding: 0; border-radius: 8px; background: #fff; color: #334155; border: 1px solid #cbd5e1; display: flex; align-items: center; justify-content: center; line-height: 1; margin: 0; }
.re-period-btn.active { background: #2563eb; color: #fff; border-color: #2563eb; }
.re-kpi-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 10px; }
.re-kpi-item { background: #fff; border-radius: 10px; padding: 10px 8px; border: 1px solid #e2e8f0; }
.re-kpi-label { display: block; font-size: 11px; color: #64748b; }
.re-kpi-val { display: block; font-size: 15px; font-weight: 700; color: #0f172a; margin: 3px 0; }
.re-kpi-val.primary { color: #2563eb; }
.re-kpi-val.success { color: #16a34a; }
.re-kpi-val.danger { color: #dc2626; }
.re-kpi-sub { display: block; font-size: 11px; color: #64748b; }
.re-tabs-row { display: flex; gap: 6px; overflow-x: auto; margin-bottom: 10px; }
.re-tab-btn { flex-shrink: 0; font-size: 12px; height: 32px; padding: 0 12px; border-radius: 16px; background: #f1f5f9; color: #334155; font-weight: 600; display: inline-flex; align-items: center; justify-content: center; line-height: 1; margin: 0; }
.re-tab-btn.active { background: #0f172a; color: #fff; }
.re-team-page button { display: inline-flex; align-items: center; justify-content: center; line-height: 1; }
.re-team-page button::after { border: none; }
.re-sec-title { display: block; font-size: 14px; font-weight: 700; color: #0f172a; margin-bottom: 8px; }
.re-list-row { display: flex; justify-content: space-between; align-items: center; padding: 10px 0; border-bottom: 1px solid #f1f5f9; }
.re-list-row:last-child { border-bottom: none; }
.re-row-main { display: block; font-size: 14px; font-weight: 600; color: #0f172a; }
.re-row-right { text-align: right; }
.re-money { display: block; font-size: 14px; font-weight: 700; color: #2563eb; }
.re-item-card { padding: 10px 0; border-bottom: 1px solid #f1f5f9; }
.re-item-card:last-child { border-bottom: none; }
.re-btn-row { display: flex; gap: 8px; margin-top: 8px; }
.re-act-btn { font-size: 12px; height: 28px; line-height: 28px; padding: 0 12px; border-radius: 6px; margin: 0; }
.re-act-btn.primary { background: #2563eb; color: #fff; }
.re-act-btn.danger { background: #fee2e2; color: #b91c1c; }
.re-mini-pill { font-size: 12px; height: 28px; line-height: 28px; padding: 0 10px; border-radius: 14px; background: #eff6ff; color: #2563eb; margin: 0; }
.re-danger-tag { color: #dc2626; font-size: 12px; }
.re-fin-summary { background: #f8fafc; border-radius: 8px; padding: 8px 10px; margin-bottom: 8px; }
</style>
