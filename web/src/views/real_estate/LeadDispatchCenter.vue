<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import ReFollowUpHistory from "./ReFollowUpHistory.vue";
import ReTablePager from "./components/ReTablePager.vue";
import { useClientPagination } from "./components/useTablePagination";
import {
  dispatchReCompanyLead,
  getReLeadDispatchLedger,
  listReLeadDispatchHistory,
  listReLeadDispatchTargets,
  nudgeReDispatchedLead,
  reassignReDispatchedLead,
  type ReLeadDispatchHistoryItem,
  type ReLeadDispatchLedgerResponse,
  type ReLeadDispatchRow,
  type ReSubtreePeerOption
} from "@/api/modules/real-estate";

type StatusTab = "ALL" | "UNCONTACTED" | "FOLLOWING" | "OVERDUE" | "DEAL" | "LOST";

const STAGE_LABELS: Record<string, string> = {
  NEW: "新建待联系",
  CONTACTED: "已联系确认",
  VISITED: "已到访带看",
  QUOTED: "已报价选房",
  NEGOTIATING: "方案谈判中",
  SUBSCRIBED: "已认购锁房",
  DEAL: "已签约成交",
  LOST: "已流失归档"
};

const LEAD_DISPATCH_CHANNELS = [
  "抖音/短视频线索",
  "百度/搜索投放",
  "案场来电",
  "渠道转介",
  "线下展会",
  "公司资源下发"
];

const loading = ref(false);
const ledger = ref<ReLeadDispatchLedgerResponse>({
  totalDispatched: 0,
  todayDispatched: 0,
  uncontactedCount: 0,
  activeFollowingCount: 0,
  overdueCount: 0,
  dealCount: 0,
  lostCount: 0,
  items: []
});
const targets = ref<ReSubtreePeerOption[]>([]);

const statusTab = ref<StatusTab>("ALL");
const keyword = ref("");
const filterOwnerId = ref<number | undefined>();
const filterChannel = ref<string>("");

// 下发弹窗
const dispatchVisible = ref(false);
const dispatchSaving = ref(false);
const dispatchForm = reactive({
  targetUserId: undefined as number | undefined,
  customerSalutation: "",
  customerMobile: "",
  originalSource: "公司资源下发",
  title: "",
  budgetMinWan: undefined as number | undefined,
  budgetMaxWan: undefined as number | undefined,
  nextAction: "24小时内首次联系确认客户购房意向",
  dispatchNote: ""
});

// 改派弹窗
const reassignVisible = ref(false);
const reassignSaving = ref(false);
const reassignRow = ref<ReLeadDispatchRow | null>(null);
const reassignForm = reactive({
  targetUserId: undefined as number | undefined,
  reason: ""
});

// 进度详情抽屉
const drawerVisible = ref(false);
const activeRow = ref<ReLeadDispatchRow | null>(null);
const historyLoading = ref(false);
const historyList = ref<ReLeadDispatchHistoryItem[]>([]);

const channelOptions = computed(() => {
  const set = new Set<string>();
  for (const item of ledger.value.items) {
    if (item.sourceChannel) set.add(item.sourceChannel);
  }
  return Array.from(set);
});

const filteredItems = computed(() => {
  const kw = keyword.value.trim().toLowerCase();
  return ledger.value.items.filter((row) => {
    if (statusTab.value === "UNCONTACTED" && !(row.followUpCount === 0 && row.stage === "NEW")) return false;
    if (statusTab.value === "FOLLOWING" && (["DEAL", "LOST"].includes(row.stage) || (row.followUpCount === 0 && row.stage === "NEW"))) {
      return false;
    }
    if (statusTab.value === "OVERDUE" && !row.overdue) return false;
    if (statusTab.value === "DEAL" && row.stage !== "DEAL") return false;
    if (statusTab.value === "LOST" && row.stage !== "LOST") return false;
    if (filterOwnerId.value && row.ownerUserId !== filterOwnerId.value) return false;
    if (filterChannel.value && row.sourceChannel !== filterChannel.value) return false;
    if (kw) {
      const hay = `${row.title} ${row.ownerUserName} ${row.dispatcherUserName} ${row.sourceChannel} ${row.ownerDeptName}`.toLowerCase();
      if (!hay.includes(kw)) return false;
    }
    return true;
  });
});

const {
  page: dispatchPage,
  size: dispatchSize,
  total: dispatchTotal,
  pagedRows: pagedDispatchItems
} = useClientPagination(filteredItems, 20);

function stageLabel(stage?: string): string {
  return (stage && STAGE_LABELS[stage]) || stage || "待跟进";
}

function stageTagType(stage?: string): "primary" | "success" | "warning" | "info" | "danger" {
  switch (stage) {
    case "DEAL":
    case "SUBSCRIBED":
      return "success";
    case "NEGOTIATING":
    case "QUOTED":
      return "warning";
    case "LOST":
      return "info";
    default:
      return "primary";
  }
}

function formatBudget(min?: number, max?: number): string {
  const fmt = (v: number) => {
    if (v >= 10000) {
      const wan = v / 10000;
      return `${Number.isInteger(wan) ? wan : wan.toFixed(1)}万`;
    }
    return `¥${v.toLocaleString("zh-CN")}`;
  };
  if (min != null && max != null) return `${fmt(min)} ~ ${fmt(max)}`;
  if (min != null) return `${fmt(min)}起`;
  if (max != null) return `${fmt(max)}以内`;
  return "预算待确认";
}

async function loadAll() {
  loading.value = true;
  try {
    const [ledgerRes, targetRes] = await Promise.all([
      getReLeadDispatchLedger(),
      targets.value.length ? Promise.resolve(targets.value) : listReLeadDispatchTargets()
    ]);
    ledger.value = ledgerRes;
    targets.value = targetRes;
  } catch (e: unknown) {
    ElMessage.error(e instanceof Error ? e.message : "加载客资管理台账失败");
  } finally {
    loading.value = false;
  }
}

function openDispatchDialog() {
  dispatchForm.targetUserId = undefined;
  dispatchForm.customerSalutation = "";
  dispatchForm.customerMobile = "";
  dispatchForm.originalSource = "公司资源下发";
  dispatchForm.title = "";
  dispatchForm.budgetMinWan = undefined;
  dispatchForm.budgetMaxWan = undefined;
  dispatchForm.nextAction = "24小时内首次联系确认客户购房意向";
  dispatchForm.dispatchNote = "";
  dispatchVisible.value = true;
}

async function submitDispatch() {
  if (!dispatchForm.targetUserId) {
    ElMessage.warning("请选择接收客户资源的销售人员");
    return;
  }
  if (!dispatchForm.customerSalutation.trim()) {
    ElMessage.warning("请输入客户称呼");
    return;
  }
  dispatchSaving.value = true;
  try {
    const receipt = await dispatchReCompanyLead({
      targetUserId: dispatchForm.targetUserId,
      customerSalutation: dispatchForm.customerSalutation.trim(),
      customerMobile: dispatchForm.customerMobile.trim() || undefined,
      title: dispatchForm.title.trim() || undefined,
      originalSource: dispatchForm.originalSource.trim() || "公司资源下发",
      budgetMin: dispatchForm.budgetMinWan != null ? Math.round(dispatchForm.budgetMinWan * 10000) : undefined,
      budgetMax: dispatchForm.budgetMaxWan != null ? Math.round(dispatchForm.budgetMaxWan * 10000) : undefined,
      nextAction: dispatchForm.nextAction.trim() || undefined,
      dispatchNote: dispatchForm.dispatchNote.trim() || undefined
    });
    ElMessage.success(receipt.message || "下发成功");
    dispatchVisible.value = false;
    await loadAll();
  } catch (e: unknown) {
    ElMessage.error(e instanceof Error ? e.message : "下发失败，请稍后重试");
  } finally {
    dispatchSaving.value = false;
  }
}

function openReassignDialog(row: ReLeadDispatchRow) {
  reassignRow.value = row;
  reassignForm.targetUserId = undefined;
  reassignForm.reason = "";
  reassignVisible.value = true;
}

async function submitReassign() {
  if (!reassignRow.value || !reassignForm.targetUserId) {
    ElMessage.warning("请选择新接收销售人员");
    return;
  }
  reassignSaving.value = true;
  try {
    const receipt = await reassignReDispatchedLead(reassignRow.value.opportunityId, {
      targetUserId: reassignForm.targetUserId,
      reason: reassignForm.reason.trim() || "客资管理改派跟进"
    });
    ElMessage.success(receipt.message || "改派成功");
    reassignVisible.value = false;
    await loadAll();
  } catch (e: unknown) {
    ElMessage.error(e instanceof Error ? e.message : "改派失败");
  } finally {
    reassignSaving.value = false;
  }
}

async function handleNudge(row: ReLeadDispatchRow) {
  try {
    const { value } = await ElMessageBox.prompt(
      `将向「${row.ownerUserName}」推送实时业务催办提醒：`,
      "催办跟进",
      {
        inputValue: row.followUpCount === 0
          ? "该下发客资尚未首次联系，请尽快回访并录入跟进记录"
          : "请及时更新该下发客资的最新跟进进展",
        confirmButtonText: "立即发送催办",
        cancelButtonText: "取消"
      }
    );
    const receipt = await nudgeReDispatchedLead(row.opportunityId, value);
    ElMessage.success(receipt.message || "已发送催办提醒");
  } catch {
    // 取消操作
  }
}

async function openProgressDrawer(row: ReLeadDispatchRow) {
  activeRow.value = row;
  drawerVisible.value = true;
  historyLoading.value = true;
  try {
    historyList.value = await listReLeadDispatchHistory(row.opportunityId);
  } catch {
    historyList.value = [];
  } finally {
    historyLoading.value = false;
  }
}

onMounted(() => {
  void loadAll();
});
</script>

<template>
  <section class="ld-page">
    <!-- 顶部栏 -->
    <header class="ld-header">
      <div>
        <h2>客资管理</h2>
        <p class="ld-subtitle">统一管理公司客户资源下发、销售接单响应与全链路跟进进度追踪</p>
      </div>
      <div class="ld-header-actions">
        <el-button :loading="loading" @click="loadAll">刷新台账</el-button>
        <el-button type="primary" @click="openDispatchDialog">+ 下发客户资源</el-button>
      </div>
    </header>

    <!-- KPI 统计卡片 -->
    <div class="ld-kpi-grid">
      <div class="ld-kpi-card" :class="{ active: statusTab === 'ALL' }" @click="statusTab = 'ALL'">
        <div class="ld-kpi-label">累计下发客资</div>
        <div class="ld-kpi-value">{{ ledger.totalDispatched }}</div>
        <div class="ld-kpi-sub">今日新增 {{ ledger.todayDispatched }} 条</div>
      </div>
      <div class="ld-kpi-card is-warn" :class="{ active: statusTab === 'UNCONTACTED' }" @click="statusTab = 'UNCONTACTED'">
        <div class="ld-kpi-label">待首次跟进</div>
        <div class="ld-kpi-value">{{ ledger.uncontactedCount }}</div>
        <div class="ld-kpi-sub">下发后尚未录入首次联系</div>
      </div>
      <div class="ld-kpi-card is-ok" :class="{ active: statusTab === 'FOLLOWING' }" @click="statusTab = 'FOLLOWING'">
        <div class="ld-kpi-label">活跃跟进中</div>
        <div class="ld-kpi-value">{{ ledger.activeFollowingCount }}</div>
        <div class="ld-kpi-sub">已签约成交 {{ ledger.dealCount }} 组</div>
      </div>
      <div class="ld-kpi-card is-danger" :class="{ active: statusTab === 'OVERDUE' }" @click="statusTab = 'OVERDUE'">
        <div class="ld-kpi-label">逾期未跟进</div>
        <div class="ld-kpi-value">{{ ledger.overdueCount }}</div>
        <div class="ld-kpi-sub">建议立即催办或改派销售</div>
      </div>
    </div>

    <!-- 筛选与追踪台账 -->
    <el-card shadow="never" class="ld-table-card">
      <div class="ld-filter-bar">
        <div class="ld-pills">
          <button type="button" class="ld-pill" :class="{ active: statusTab === 'ALL' }" @click="statusTab = 'ALL'">
            全部 <span>{{ ledger.totalDispatched }}</span>
          </button>
          <button type="button" class="ld-pill" :class="{ active: statusTab === 'UNCONTACTED' }" @click="statusTab = 'UNCONTACTED'">
            待首联 <span>{{ ledger.uncontactedCount }}</span>
          </button>
          <button type="button" class="ld-pill" :class="{ active: statusTab === 'FOLLOWING' }" @click="statusTab = 'FOLLOWING'">
            跟进中 <span>{{ ledger.activeFollowingCount }}</span>
          </button>
          <button type="button" class="ld-pill is-danger" :class="{ active: statusTab === 'OVERDUE' }" @click="statusTab = 'OVERDUE'">
            已逾期 <span>{{ ledger.overdueCount }}</span>
          </button>
          <button type="button" class="ld-pill" :class="{ active: statusTab === 'DEAL' }" @click="statusTab = 'DEAL'">
            已签约 <span>{{ ledger.dealCount }}</span>
          </button>
        </div>

        <div class="ld-filter-controls">
          <el-input v-model="keyword" placeholder="搜索需求/接收销售/下发人" clearable style="width: 200px" />
          <el-select v-model="filterOwnerId" clearable filterable placeholder="按接收销售筛选" style="width: 150px">
            <el-option v-for="u in targets" :key="u.userId" :value="u.userId" :label="u.userName" />
          </el-select>
          <el-select v-model="filterChannel" clearable placeholder="按来源渠道" style="width: 140px">
            <el-option v-for="ch in channelOptions" :key="ch" :value="ch" :label="ch" />
          </el-select>
        </div>
      </div>

      <el-table v-loading="loading" :data="pagedDispatchItems" class="ld-table" @row-click="openProgressDrawer">
        <el-table-column label="客户与资源来源" min-width="230">
          <template #default="{ row }">
            <div class="ld-title">{{ row.title }}</div>
            <div class="ld-sub">
              <el-tag size="small" type="primary" effect="light">{{ row.sourceChannel || "公司资源下发" }}</el-tag>
              <span class="ld-budget">{{ formatBudget(row.budgetMin, row.budgetMax) }}</span>
            </div>
          </template>
        </el-table-column>

        <el-table-column label="接收销售" width="160">
          <template #default="{ row }">
            <div class="ld-owner">
              <strong>{{ row.ownerUserName }}</strong>
              <el-tag v-if="row.reassignCount > 0" size="small" type="warning" effect="plain">改派×{{ row.reassignCount }}</el-tag>
            </div>
            <div class="ld-sub-text">{{ row.ownerDeptName || "未分配部门" }}</div>
          </template>
        </el-table-column>

        <el-table-column label="下发人与时间" width="165">
          <template #default="{ row }">
            <div class="ld-dispatcher">{{ row.dispatcherUserName }}</div>
            <div class="ld-sub-text">{{ row.dispatchedAt || "-" }}</div>
          </template>
        </el-table-column>

        <el-table-column label="当前进度与跟进" min-width="210">
          <template #default="{ row }">
            <div class="ld-progress-head">
              <el-tag size="small" :type="stageTagType(row.stage)" effect="plain">{{ stageLabel(row.stage) }}</el-tag>
              <span class="ld-count-text">跟进 {{ row.followUpCount }} 次 · 带看 {{ row.visitCount }} 次</span>
            </div>
            <div v-if="row.followUpCount === 0" class="ld-uncontacted">尚未首次联系跟进</div>
            <div v-else class="ld-followup-summary" :title="row.lastFollowUpSummary">
              {{ row.lastFollowUpAt }} · {{ row.lastFollowUpSummary || "已录入跟进记录" }}
            </div>
          </template>
        </el-table-column>

        <el-table-column label="下一步计划" min-width="190">
          <template #default="{ row }">
            <div class="ld-next-text">{{ row.nextAction || "待安排下一步计划" }}</div>
            <div v-if="row.nextActionDueAt" class="ld-sub-text">
              <el-tag v-if="row.overdue" size="small" type="danger" effect="dark" style="margin-right: 4px">已逾期</el-tag>
              <span>截止 {{ row.nextActionDueAt }}</span>
            </div>
          </template>
        </el-table-column>

        <el-table-column label="管理操作" width="190" fixed="right">
          <template #default="{ row }">
            <div class="ld-actions">
              <el-button size="small" link type="primary" @click.stop="openProgressDrawer(row)">进度详情</el-button>
              <el-button size="small" link type="warning" @click.stop="handleNudge(row)">催办</el-button>
              <el-button size="small" link type="success" @click.stop="openReassignDialog(row)">改派</el-button>
            </div>
          </template>
        </el-table-column>
      </el-table>
      <ReTablePager
        v-model:page="dispatchPage"
        v-model:size="dispatchSize"
        :total="dispatchTotal"
      />
    </el-card>

    <!-- 下发客户资源弹窗 -->
    <el-dialog v-model="dispatchVisible" title="下发公司客户资源" width="540px" align-center destroy-on-close>
      <el-form label-position="top">
        <el-form-item label="接收销售人员" required>
          <el-select v-model="dispatchForm.targetUserId" filterable placeholder="请选择接收该客户资源的置业顾问/销售人员" style="width: 100%">
            <el-option
              v-for="u in targets"
              :key="u.userId"
              :value="u.userId"
              :label="`${u.userName}${u.deptName ? ' · ' + u.deptName : ''}`"
            />
          </el-select>
        </el-form-item>

        <el-row :gutter="12">
          <el-col :span="12">
            <el-form-item label="客户称呼" required>
              <el-input v-model="dispatchForm.customerSalutation" placeholder="如：王先生 / 李女士" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="联系电话">
              <el-input v-model="dispatchForm.customerMobile" placeholder="选填，便于销售首次回访" />
            </el-form-item>
          </el-col>
        </el-row>

        <el-row :gutter="12">
          <el-col :span="12">
            <el-form-item label="资源来源渠道">
              <el-select v-model="dispatchForm.originalSource" filterable allow-create default-first-option style="width: 100%">
                <el-option v-for="ch in LEAD_DISPATCH_CHANNELS" :key="ch" :label="ch" :value="ch" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="预算区间（万元）">
              <div class="ld-budget-inputs">
                <el-input-number v-model="dispatchForm.budgetMinWan" :min="0" :controls="false" placeholder="最低" />
                <span class="ld-sep">~</span>
                <el-input-number v-model="dispatchForm.budgetMaxWan" :min="0" :controls="false" placeholder="最高" />
              </div>
            </el-form-item>
          </el-col>
        </el-row>

        <el-form-item label="购房需求简述">
          <el-input v-model="dispatchForm.title" placeholder="如：海淀改善三居（留空将自动按客户称呼生成）" />
        </el-form-item>

        <el-form-item label="首次跟进要求">
          <el-input v-model="dispatchForm.nextAction" placeholder="如：24小时内首次联系确认客户购房意向" />
        </el-form-item>

        <el-form-item label="下发备注说明">
          <el-input v-model="dispatchForm.dispatchNote" type="textarea" :rows="2" placeholder="选填，记录客户背景或特别交代事项" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dispatchVisible = false">取消</el-button>
        <el-button type="primary" :loading="dispatchSaving" @click="submitDispatch">确认下发资源</el-button>
      </template>
    </el-dialog>

    <!-- 改派弹窗 -->
    <el-dialog v-model="reassignVisible" title="改派公司客户资源" width="460px" align-center destroy-on-close>
      <div v-if="reassignRow" class="ld-reassign-summary">
        <strong>{{ reassignRow.title }}</strong>
        <div class="ld-sub-text">当前负责销售：{{ reassignRow.ownerUserName }}（{{ reassignRow.ownerDeptName }}）</div>
      </div>
      <el-form label-position="top">
        <el-form-item label="改派给新的销售人员" required>
          <el-select v-model="reassignForm.targetUserId" filterable placeholder="请选择新接收人" style="width: 100%">
            <el-option
              v-for="u in targets"
              :key="u.userId"
              :value="u.userId"
              :disabled="u.userId === reassignRow?.ownerUserId"
              :label="`${u.userName}${u.deptName ? ' · ' + u.deptName : ''}`"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="改派原因">
          <el-input v-model="reassignForm.reason" type="textarea" :rows="2" placeholder="如：原销售超期未首联，改派给值班顾问跟进" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="reassignVisible = false">取消</el-button>
        <el-button type="primary" :loading="reassignSaving" @click="submitReassign">确认改派</el-button>
      </template>
    </el-dialog>

    <!-- 客资全链路进度抽屉 -->
    <el-drawer v-model="drawerVisible" :title="activeRow ? `客资进度 · ${activeRow.title}` : '客资进度详情'" size="580px" destroy-on-close>
      <template v-if="activeRow">
        <div class="ld-drawer-summary">
          <div class="ld-summary-grid">
            <div><span class="ld-k">当前负责</span><strong>{{ activeRow.ownerUserName }} · {{ activeRow.ownerDeptName }}</strong></div>
            <div><span class="ld-k">下发人</span><strong>{{ activeRow.dispatcherUserName }}</strong></div>
            <div><span class="ld-k">下发时间</span><strong>{{ activeRow.dispatchedAt || "-" }}</strong></div>
            <div><span class="ld-k">来源渠道</span><strong>{{ activeRow.sourceChannel }}</strong></div>
            <div><span class="ld-k">预算区间</span><strong>{{ formatBudget(activeRow.budgetMin, activeRow.budgetMax) }}</strong></div>
            <div><span class="ld-k">当前阶段</span><el-tag size="small" :type="stageTagType(activeRow.stage)">{{ stageLabel(activeRow.stage) }}</el-tag></div>
          </div>
          <div class="ld-drawer-quick">
            <el-button size="small" type="warning" plain @click="handleNudge(activeRow)">立即催办销售</el-button>
            <el-button size="small" type="success" plain @click="openReassignDialog(activeRow)">改派其他销售</el-button>
          </div>
        </div>

        <h4 class="ld-section-title">下发与改派流转记录</h4>
        <div v-loading="historyLoading" class="ld-history-box">
          <el-empty v-if="!historyList.length" description="暂无流转流水记录" :image-size="56" />
          <el-timeline v-else>
            <el-timeline-item
              v-for="h in historyList"
              :key="h.id"
              :type="h.dispatchType === 'REASSIGN' ? 'warning' : 'primary'"
              :timestamp="h.dispatchedAt"
              placement="top"
            >
              <div class="ld-history-item">
                <el-tag size="small" :type="h.dispatchType === 'REASSIGN' ? 'warning' : 'primary'" effect="light">
                  {{ h.dispatchType === "REASSIGN" ? "改派" : "首次下发" }}
                </el-tag>
                <strong>{{ h.dispatcherUserName }}</strong> → <strong>{{ h.targetUserName }}</strong>
                <span class="ld-sub-text">（{{ h.targetDeptName }}）</span>
              </div>
              <div v-if="h.dispatchNote" class="ld-history-note">说明：{{ h.dispatchNote }}</div>
            </el-timeline-item>
          </el-timeline>
        </div>

        <h4 class="ld-section-title">销售跟进记录（{{ activeRow.followUpCount }} 条）</h4>
        <ReFollowUpHistory :opportunity-id="activeRow.opportunityId" :revision="activeRow.followUpCount" />
      </template>
    </el-drawer>
  </section>
</template>

<style scoped>
.ld-page {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.ld-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
}

.ld-header h2 {
  margin: 0;
  font-size: 20px;
  font-weight: 700;
  color: #0f172a;
}

.ld-subtitle {
  margin: 4px 0 0;
  font-size: 13px;
  color: #64748b;
}

.ld-header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.ld-kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}

.ld-kpi-card {
  padding: 14px 16px;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
  background: #fff;
  cursor: pointer;
  transition: all 0.15s ease;
}

.ld-kpi-card:hover {
  border-color: #93c5fd;
  box-shadow: 0 2px 10px rgb(37 99 235 / 0.08);
}

.ld-kpi-card.active {
  border-color: #2563eb;
  background: #eff6ff;
}

.ld-kpi-label {
  font-size: 13px;
  color: #64748b;
  font-weight: 500;
}

.ld-kpi-value {
  margin: 6px 0 4px;
  font-size: 26px;
  font-weight: 700;
  color: #0f172a;
  line-height: 1.1;
}

.ld-kpi-card.is-warn .ld-kpi-value {
  color: #d97706;
}

.ld-kpi-card.is-ok .ld-kpi-value {
  color: #16a34a;
}

.ld-kpi-card.is-danger .ld-kpi-value {
  color: #dc2626;
}

.ld-kpi-sub {
  font-size: 12px;
  color: #64748b;
}

.ld-table-card :deep(.el-card__body) {
  padding: 14px 16px 16px;
}

.ld-filter-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 12px;
}

.ld-pills,
.ld-filter-controls {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.ld-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 12px;
  border-radius: 999px;
  border: 1px solid #e2e8f0;
  background: #f8fafc;
  color: #334155;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
}

.ld-pill.active {
  background: #2563eb;
  border-color: #2563eb;
  color: #fff;
}

.ld-pill.is-danger.active {
  background: #dc2626;
  border-color: #dc2626;
}

.ld-table :deep(.el-table__row) {
  cursor: pointer;
}

.ld-title {
  font-size: 14px;
  font-weight: 600;
  color: #0f172a;
  margin-bottom: 4px;
}

.ld-sub {
  display: flex;
  align-items: center;
  gap: 8px;
}

.ld-budget {
  font-size: 12px;
  font-weight: 600;
  color: #334155;
  white-space: nowrap;
}

.ld-owner {
  display: flex;
  align-items: center;
  gap: 6px;
  color: #0f172a;
}

.ld-dispatcher {
  font-size: 13px;
  font-weight: 500;
  color: #1e293b;
}

.ld-sub-text {
  font-size: 12px;
  color: #64748b;
  margin-top: 2px;
}

.ld-progress-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
}

.ld-count-text {
  font-size: 12px;
  color: #475569;
}

.ld-uncontacted {
  font-size: 12px;
  font-weight: 500;
  color: #d97706;
}

.ld-followup-summary {
  font-size: 12px;
  color: #475569;
  max-width: 240px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ld-next-text {
  font-size: 13px;
  color: #1e293b;
  margin-bottom: 3px;
}

.ld-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  white-space: nowrap;
}

.ld-budget-inputs {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
}

.ld-budget-inputs :deep(.el-input-number) {
  flex: 1;
}

.ld-sep {
  color: #94a3b8;
}

.ld-reassign-summary {
  padding: 10px 12px;
  margin-bottom: 14px;
  border-radius: 8px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
}

.ld-drawer-summary {
  padding: 14px;
  border-radius: 10px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  margin-bottom: 16px;
}

.ld-summary-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 14px;
  font-size: 13px;
}

.ld-k {
  display: block;
  font-size: 12px;
  color: #64748b;
  margin-bottom: 2px;
}

.ld-drawer-quick {
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px dashed #cbd5e1;
  display: flex;
  gap: 8px;
}

.ld-section-title {
  margin: 14px 0 10px;
  font-size: 14px;
  font-weight: 600;
  color: #0f172a;
}

.ld-history-box {
  margin-bottom: 16px;
}

.ld-history-item {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 13px;
}

.ld-history-note {
  margin-top: 4px;
  font-size: 12px;
  color: #475569;
}

@media (max-width: 960px) {
  .ld-kpi-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
