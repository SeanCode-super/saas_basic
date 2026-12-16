<script setup lang="ts">
import { computed, reactive, ref } from "vue";
import { onPullDownRefresh } from "@dcloudio/uni-app";
import ReMobileNav from "../../components/real-estate/ReMobileNav.vue";
import ReAccessNotice from "../../components/real-estate/ReAccessNotice.vue";
import ReStaffPicker from "../../components/real-estate/ReStaffPicker.vue";
import {
  apiDispatchReCompanyLead,
  apiGetReDispatchLedger,
  apiListReDispatchTargets,
  apiNudgeReDispatchedLead,
  apiReassignReDispatchedLead,
  type ReMobileDispatchLedger,
  type ReMobileDispatchRow,
  type ReMobileDispatchTarget
} from "../../api/real-estate";
import { mobileWorkUrl } from "../../utils/re-navigation";
import { useEstatePageAccess } from "../../utils/re-page-access";

const { state: estateAccess, retry: retryAccess } = useEstatePageAccess("dispatch", (firstOpen) => {
  if (firstOpen || !ledger.value) {
    void loadAll();
  }
});

const loading = ref(false);
const ledger = ref<ReMobileDispatchLedger | null>(null);
const targets = ref<ReMobileDispatchTarget[]>([]);
const keyword = ref("");
const statusFilter = ref<"ALL" | "UNCONTACTED" | "ACTIVE" | "OVERDUE" | "DEAL">("ALL");

const showDispatchForm = ref(false);
const submitting = ref(false);
const selectedTargetUserId = ref<number | null>(null);
const form = reactive({
  customerSalutation: "",
  customerMobile: "",
  title: "",
  originalSource: "安居客/贝壳线索",
  budgetMin: "",
  budgetMax: "",
  nextAction: "24小时内电话回访并邀约到访",
  dispatchNote: ""
});

const reassignTargetRow = ref<ReMobileDispatchRow | null>(null);
const reassignTargetUserId = ref<number | null>(null);
const reassignReason = ref("");
const reassigning = ref(false);

const stageLabelMap: Record<string, string> = {
  NEW: "新客建档",
  CONTACTED: "已联系",
  QUALIFIED: "需求明确",
  VISITED: "已到访",
  NEGOTIATING: "谈价逼定",
  SUBSCRIBED: "已认购",
  SIGNED: "已签约",
  LOST: "已流失"
};

function stageText(stage?: string) {
  return stageLabelMap[(stage || "").toUpperCase()] || stage || "跟进中";
}

const targetLabels = computed(() =>
  targets.value.map((t) => `${t.userName}${t.deptName ? `（${t.deptName}）` : ""}`)
);

const filteredItems = computed(() => {
  const rows = ledger.value?.items || [];
  const kw = keyword.value.trim().toLowerCase();
  return rows.filter((row) => {
    if (statusFilter.value === "UNCONTACTED" && row.followUpCount > 0) return false;
    if (statusFilter.value === "ACTIVE" && (row.followUpCount === 0 || row.stage === "SIGNED" || row.stage === "LOST")) return false;
    if (statusFilter.value === "OVERDUE" && !row.overdue) return false;
    if (statusFilter.value === "DEAL" && row.stage !== "SUBSCRIBED" && row.stage !== "SIGNED") return false;
    if (!kw) return true;
    const hay = `${row.title || ""} ${row.ownerUserName || ""} ${row.ownerDeptName || ""} ${row.dispatcherUserName || ""} ${row.sourceChannel || ""}`.toLowerCase();
    return hay.includes(kw);
  });
});

async function loadAll() {
  loading.value = true;
  try {
    const [ledgerRes, targetsRes] = await Promise.all([
      apiGetReDispatchLedger(),
      apiListReDispatchTargets().catch(() => [] as ReMobileDispatchTarget[])
    ]);
    ledger.value = ledgerRes || null;
    targets.value = Array.isArray(targetsRes) ? targetsRes : [];
  } catch (err: any) {
    uni.showToast({ title: err?.message || "加载客资台账失败", icon: "none" });
  } finally {
    loading.value = false;
  }
}

async function submitDispatch() {
  const target = targets.value.find((t) => t.userId === selectedTargetUserId.value);
  if (!target) {
    uni.showToast({ title: "请选择接收销售顾问", icon: "none" });
    return;
  }
  if (!form.customerSalutation.trim()) {
    uni.showToast({ title: "请填写客户称呼", icon: "none" });
    return;
  }
  submitting.value = true;
  try {
    const minVal = form.budgetMin.trim() ? Number(form.budgetMin) : undefined;
    const maxVal = form.budgetMax.trim() ? Number(form.budgetMax) : undefined;
    const res = await apiDispatchReCompanyLead({
      targetUserId: target.userId,
      customerSalutation: form.customerSalutation.trim(),
      customerMobile: form.customerMobile.trim() || undefined,
      title: form.title.trim() || undefined,
      originalSource: form.originalSource.trim() || undefined,
      budgetMin: Number.isFinite(minVal as number) ? minVal : undefined,
      budgetMax: Number.isFinite(maxVal as number) ? maxVal : undefined,
      nextAction: form.nextAction.trim() || undefined,
      dispatchNote: form.dispatchNote.trim() || undefined
    });
    uni.showToast({ title: res?.message || `已派单给 ${target.userName}`, icon: "success" });
    showDispatchForm.value = false;
    form.customerSalutation = "";
    form.customerMobile = "";
    form.title = "";
    form.budgetMin = "";
    form.budgetMax = "";
    form.dispatchNote = "";
    selectedTargetUserId.value = null;
    await loadAll();
  } catch (err: any) {
    uni.showToast({ title: err?.message || "派单失败", icon: "none" });
  } finally {
    submitting.value = false;
  }
}

function openReassign(row: ReMobileDispatchRow) {
  reassignTargetRow.value = row;
  reassignTargetUserId.value = null;
  reassignReason.value = "";
}

async function confirmReassign() {
  if (!reassignTargetRow.value) return;
  const target = targets.value.find((t) => t.userId === reassignTargetUserId.value);
  if (!target) {
    uni.showToast({ title: "请选择新接收人", icon: "none" });
    return;
  }
  reassigning.value = true;
  try {
    const res = await apiReassignReDispatchedLead(reassignTargetRow.value.opportunityId, {
      targetUserId: target.userId,
      reason: reassignReason.value.trim() || "管理层重新调配客资"
    });
    uni.showToast({ title: res?.message || `已改派给 ${target.userName}`, icon: "success" });
    reassignTargetRow.value = null;
    await loadAll();
  } catch (err: any) {
    uni.showToast({ title: err?.message || "改派失败", icon: "none" });
  } finally {
    reassigning.value = false;
  }
}

async function nudgeRow(row: ReMobileDispatchRow) {
  try {
    const res = await apiNudgeReDispatchedLead(row.opportunityId, {
      message: `请尽快跟进公司下发客资「${row.title}」并更新跟进记录`
    });
    uni.showToast({ title: res?.message || `已催办 ${row.ownerUserName}`, icon: "success" });
  } catch (err: any) {
    uni.showToast({ title: err?.message || "催办失败", icon: "none" });
  }
}

function openProgress(row: ReMobileDispatchRow) {
  uni.navigateTo({
    url: mobileWorkUrl("customers", "opportunities", row.opportunityId)
  });
}

onPullDownRefresh(async () => {
  await loadAll();
  uni.stopPullDownRefresh();
});
</script>

<template>
  <ReAccessNotice v-if="estateAccess !== 'allowed'" :state="estateAccess" @retry="retryAccess" />
  <view v-else class="estate-page dp-page">
    <ReMobileNav active="dispatch" title="客资管理" />

    <view class="dp-header">
      <view>
        <text class="dp-title">公司客资派单与追踪</text>
        <text class="dp-sub">下发线索、实时查看跟进进度、改派与催办</text>
      </view>
      <button class="dp-primary-btn" @click="showDispatchForm = !showDispatchForm">
        {{ showDispatchForm ? "收起派单" : "+ 下发客资" }}
      </button>
    </view>

    <!-- 6 KPI Cards -->
    <view class="dp-kpi-grid" v-if="ledger">
      <view class="dp-kpi-card">
        <text class="dp-kpi-label">总派单</text>
        <text class="dp-kpi-val blue">{{ ledger.totalDispatched }}</text>
      </view>
      <view class="dp-kpi-card">
        <text class="dp-kpi-label">今日下发</text>
        <text class="dp-kpi-val">{{ ledger.todayDispatched }}</text>
      </view>
      <view class="dp-kpi-card">
        <text class="dp-kpi-label">待首联</text>
        <text class="dp-kpi-val orange">{{ ledger.uncontactedCount }}</text>
      </view>
      <view class="dp-kpi-card">
        <text class="dp-kpi-label">跟进中</text>
        <text class="dp-kpi-val blue">{{ ledger.activeFollowingCount }}</text>
      </view>
      <view class="dp-kpi-card">
        <text class="dp-kpi-label">已逾期</text>
        <text class="dp-kpi-val red">{{ ledger.overdueCount }}</text>
      </view>
      <view class="dp-kpi-card">
        <text class="dp-kpi-label">已成交</text>
        <text class="dp-kpi-val green">{{ ledger.dealCount }}</text>
      </view>
    </view>

    <!-- Collapsible Dispatch Form -->
    <view v-if="showDispatchForm" class="dp-form-card">
      <text class="dp-section-title">下发公司客资</text>
      <ReStaffPicker
        v-model="selectedTargetUserId"
        :options="targets"
        title="选择接收销售顾问"
        placeholder="搜索或选择接收销售顾问（必选）"
      />
      <input v-model="form.customerSalutation" class="dp-input" placeholder="客户称呼（必填，如：张先生）" />
      <input v-model="form.customerMobile" class="dp-input" type="number" placeholder="客户手机号（选填，自动加密脱敏）" />
      <input v-model="form.title" class="dp-input" placeholder="购房需求标题（选填，如：海淀改善四居）" />
      <input v-model="form.originalSource" class="dp-input" placeholder="来源渠道（如：安居客/贝壳/直播间）" />
      <view class="dp-row-2">
        <input v-model="form.budgetMin" class="dp-input" type="digit" placeholder="最低预算(万)" />
        <input v-model="form.budgetMax" class="dp-input" type="digit" placeholder="最高预算(万)" />
      </view>
      <input v-model="form.nextAction" class="dp-input" placeholder="要求首联动作（如：24小时内回访）" />
      <textarea v-model="form.dispatchNote" class="dp-textarea" placeholder="派单说明 / 客户背景备注（选填）" />
      <button class="dp-submit-btn" :disabled="submitting" @click="submitDispatch">
        {{ submitting ? "正在下发..." : "确认下发并通知销售" }}
      </button>
    </view>

    <!-- Search & Filter Pills -->
    <view class="dp-search-row">
      <input v-model="keyword" class="dp-search-input" placeholder="搜索需求标题 / 负责销售 / 部门 / 来源" />
      <button class="dp-refresh-btn" @click="loadAll">刷新</button>
    </view>
    <scroll-view scroll-x class="dp-pills">
      <view class="dp-pills-inner">
        <button
          v-for="pill in [
            { key: 'ALL', label: '全部' },
            { key: 'UNCONTACTED', label: '待首联' },
            { key: 'ACTIVE', label: '跟进中' },
            { key: 'OVERDUE', label: '已逾期' },
            { key: 'DEAL', label: '已成交' }
          ]"
          :key="pill.key"
          class="dp-pill"
          :class="{ active: statusFilter === pill.key }"
          @click="statusFilter = pill.key as any"
        >
          {{ pill.label }}
        </button>
      </view>
    </scroll-view>

    <!-- Reassign Drawer Card -->
    <view v-if="reassignTargetRow" class="dp-form-card dp-reassign-card">
      <text class="dp-section-title">改派客资：{{ reassignTargetRow.title }}</text>
      <text class="dp-meta">当前责任人：{{ reassignTargetRow.ownerUserName }}</text>
      <ReStaffPicker
        v-model="reassignTargetUserId"
        :options="targets"
        title="选择新接收销售顾问"
        placeholder="搜索或选择新接收销售顾问"
      />
      <input v-model="reassignReason" class="dp-input" placeholder="改派原因（选填，如：原顾问休假/超期未跟进）" />
      <view class="dp-row-2">
        <button class="dp-cancel-btn" @click="reassignTargetRow = null">取消</button>
        <button class="dp-submit-btn" :disabled="reassigning" @click="confirmReassign">
          {{ reassigning ? "改派中..." : "确认改派" }}
        </button>
      </view>
    </view>

    <!-- Ledger List -->
    <view v-if="loading && !ledger" class="dp-empty">正在加载派单台账...</view>
    <view v-else-if="!filteredItems.length" class="dp-empty">当前筛选条件下暂无公司派单记录</view>

    <view v-for="row in filteredItems" :key="row.opportunityId" class="dp-card">
      <view class="dp-card-top">
        <text class="dp-card-title">{{ row.title }}</text>
        <view class="dp-badges">
          <text v-if="row.overdue" class="dp-tag red">已逾期</text>
          <text class="dp-tag blue">{{ stageText(row.stage) }}</text>
        </view>
      </view>

      <view class="dp-meta-grid">
        <text class="dp-meta">归属销售：{{ row.ownerUserName }}{{ row.ownerDeptName ? ` · ${row.ownerDeptName}` : "" }}</text>
        <text class="dp-meta">派单人：{{ row.dispatcherUserName || "-" }} · {{ row.dispatchedAt || "-" }}</text>
        <text class="dp-meta">来源：{{ row.sourceChannel || "公司资源下发" }} · 跟进 {{ row.followUpCount }} 次 · 带看 {{ row.visitCount }} 次</text>
        <text v-if="row.lastFollowUpSummary" class="dp-summary">最新跟进：{{ row.lastFollowUpSummary }}</text>
        <text v-else-if="row.nextAction" class="dp-summary">待办动作：{{ row.nextAction }}</text>
      </view>

      <view class="dp-actions">
        <button class="dp-act-btn warn" @click="nudgeRow(row)">催办</button>
        <button class="dp-act-btn" @click="openReassign(row)">改派</button>
        <button class="dp-act-btn primary" @click="openProgress(row)">查看链路</button>
      </view>
    </view>
  </view>
</template>

<style scoped>
@import "../../components/real-estate/estate-workspace.css";

.dp-page {
  padding: 12px 14px calc(96px + env(safe-area-inset-bottom));
}
.dp-page button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  line-height: 1.2;
}
.dp-page button::after {
  border: none;
}
.dp-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 12px;
}
.dp-title {
  display: block;
  font-size: 18px;
  font-weight: 700;
  color: var(--ios-text-primary);
}
.dp-sub {
  display: block;
  font-size: 12px;
  color: var(--ios-text-secondary);
  margin-top: 2px;
}
.dp-primary-btn {
  margin: 0;
  padding: 0 14px;
  height: 36px;
  border-radius: 999px;
  background: var(--ios-primary, #2563eb);
  color: #fff;
  font-size: 13px;
  font-weight: 600;
  flex-shrink: 0;
}
.dp-kpi-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  margin-bottom: 12px;
}
.dp-kpi-card {
  background: #fff;
  border: 1px solid #e7edf5;
  border-radius: 12px;
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.dp-kpi-label {
  font-size: 11px;
  color: #64748b;
}
.dp-kpi-val {
  font-size: 18px;
  font-weight: 700;
  color: #0f172a;
}
.dp-kpi-val.blue { color: #2563eb; }
.dp-kpi-val.orange { color: #d97706; }
.dp-kpi-val.red { color: #dc2626; }
.dp-kpi-val.green { color: #16a34a; }

.dp-form-card {
  background: #fff;
  border: 1px solid #dbe4f0;
  border-radius: 14px;
  padding: 14px;
  margin-bottom: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.dp-reassign-card {
  border-color: #93c5fd;
  background: #f8fbff;
}
.dp-section-title {
  font-size: 15px;
  font-weight: 700;
  color: #0f172a;
}
.dp-input {
  height: 40px;
  padding: 0 12px;
  border-radius: 10px;
  background: #f4f7fb;
  border: 1px solid #e2e8f0;
  font-size: 14px;
  color: #0f172a;
  box-sizing: border-box;
}
.dp-picker {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.dp-arrow {
  color: #94a3b8;
  font-size: 18px;
}
.dp-textarea {
  width: 100%;
  min-height: 70px;
  padding: 10px 12px;
  border-radius: 10px;
  background: #f4f7fb;
  border: 1px solid #e2e8f0;
  font-size: 14px;
  box-sizing: border-box;
}
.dp-row-2 {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.dp-submit-btn {
  margin: 0;
  height: 40px;
  line-height: 40px;
  border-radius: 10px;
  background: #2563eb;
  color: #fff;
  font-size: 14px;
  font-weight: 600;
}
.dp-cancel-btn {
  margin: 0;
  height: 40px;
  line-height: 40px;
  border-radius: 10px;
  background: #e2e8f0;
  color: #334155;
  font-size: 14px;
  font-weight: 600;
}
.dp-search-row {
  display: flex;
  gap: 8px;
  margin-bottom: 10px;
}
.dp-search-input {
  flex: 1;
  height: 38px;
  padding: 0 12px;
  border-radius: 10px;
  background: #fff;
  border: 1px solid #e2e8f0;
  font-size: 13px;
}
.dp-refresh-btn {
  margin: 0;
  padding: 0 14px;
  height: 38px;
  line-height: 38px;
  border-radius: 10px;
  background: #f1f5f9;
  color: #1e293b;
  font-size: 13px;
}
.dp-pills {
  width: 100%;
  white-space: nowrap;
  margin-bottom: 10px;
}
.dp-pills-inner {
  display: inline-flex;
  gap: 8px;
}
.dp-pill {
  margin: 0;
  padding: 0 12px;
  height: 30px;
  line-height: 30px;
  border-radius: 999px;
  background: #eef2f7;
  color: #475569;
  font-size: 12px;
}
.dp-pill.active {
  background: #2563eb;
  color: #fff;
  font-weight: 600;
}
.dp-empty {
  text-align: center;
  padding: 28px 12px;
  color: #64748b;
  font-size: 13px;
}
.dp-card {
  background: #fff;
  border: 1px solid #e7edf5;
  border-radius: 14px;
  padding: 13px;
  margin-bottom: 10px;
}
.dp-card-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}
.dp-card-title {
  font-size: 15px;
  font-weight: 700;
  color: #0f172a;
  flex: 1;
}
.dp-badges {
  display: flex;
  gap: 6px;
  flex-shrink: 0;
}
.dp-tag {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
}
.dp-tag.blue { background: #eff6ff; color: #1d4ed8; }
.dp-tag.red { background: #fef2f2; color: #dc2626; }
.dp-meta-grid {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.dp-meta {
  font-size: 12px;
  color: #64748b;
}
.dp-summary {
  margin-top: 4px;
  padding: 6px 10px;
  border-radius: 8px;
  background: #f8fafc;
  font-size: 12px;
  color: #334155;
}
.dp-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid #f1f5f9;
}
.dp-act-btn {
  margin: 0;
  padding: 0 12px;
  height: 30px;
  line-height: 30px;
  border-radius: 8px;
  background: #f1f5f9;
  color: #334155;
  font-size: 12px;
  font-weight: 600;
}
.dp-act-btn.warn {
  background: #fffbeb;
  color: #b45309;
}
.dp-act-btn.primary {
  background: #eff6ff;
  color: #1d4ed8;
}
</style>
