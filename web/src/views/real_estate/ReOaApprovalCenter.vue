<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import {
  decideReSubtreeApproval,
  listReStoreOaItems,
  listReSubtreeApprovals,
  listReSubtreePeers,
  reviewReStoreOaItem,
  submitReLeaveDelegation,
  submitReStoreOaItem,
  type ReSubtreeApprovalItem,
  type ReSubtreePeerOption
} from "@/api/modules/real-estate";
import { useAuthStore } from "@/stores/modules/auth";
import { useRealEstateStore } from "@/stores/modules/real-estate";
import { formatExactMoney } from "@/utils/re-money";
import ReTablePager from "./components/ReTablePager.vue";
import { useClientPagination } from "./components/useTablePagination";

const props = defineProps<{
  mode?: string;
  workflows?: Array<{ id: number; processName: string }>;
}>();

const authStore = useAuthStore();
const store = useRealEstateStore();

const canReviewOa = computed(
  () =>
    authStore.hasPermission("biz_real_estate:oa_review") ||
    authStore.hasPermission("biz_real_estate:manage") ||
    authStore.hasPermission("biz_real_estate:governance")
);
const canTeamApprove = computed(
  () =>
    authStore.hasPermission("biz_real_estate:manage") ||
    authStore.hasPermission("biz_real_estate:governance") ||
    authStore.hasPermission("biz_real_estate:assign")
);
const currentUserId = computed(() => authStore.currentUser?.userId);

const loading = ref(false);
const submitting = ref(false);
const activeTab = ref<"todo" | "mine" | "all">("todo");
const todoTypeFilter = ref<"ALL" | "QUOTE" | "LEAVE" | "COOP" | "OA">("ALL");
const ledgerKindFilter = ref<string>("ALL");
const ledgerStatusFilter = ref<string>("ALL");
const keyword = ref("");

const oaItems = ref<any[]>([]);
const bizApprovals = ref<ReSubtreeApprovalItem[]>([]);
const peers = ref<ReSubtreePeerOption[]>([]);

// 动态发起申请弹窗（按业务类型展示真实专属字段）
type ApplyKind = "LEAVE" | "EXPENSE_REIMBURSE" | "PURCHASE" | "SEAL_USE" | "TRAVEL_APPLY";
const applyDialogVisible = ref(false);
const applyKind = ref<ApplyKind>("EXPENSE_REIMBURSE");

const applyForm = reactive({
  // 公共
  projectId: undefined as number | undefined,
  workflowDefinitionId: undefined as number | undefined,
  // 请假代班
  leaveRange: ["", ""] as [string, string],
  delegateUserId: undefined as number | undefined,
  leaveReason: "",
  // 门店报销
  expenseCategory: "物料印刷",
  expenseDate: new Date().toISOString().slice(0, 10),
  expenseAmount: 0,
  expenseReason: "",
  // 采购付款
  supplierName: "",
  purchaseItems: "",
  purchaseAmount: 0,
  deliveryDate: new Date(Date.now() + 3 * 86400_000).toISOString().slice(0, 10),
  // 案场用印
  sealDocName: "",
  sealType: "公司公章",
  sealCopies: 1,
  sealPurpose: "",
  // 公出审批
  travelDest: "",
  travelRange: ["", ""] as [string, string],
  travelReason: "",
  travelBudget: 0
});

const OA_KIND_LABELS: Record<string, string> = {
  EXPENSE_REIMBURSE: "门店报销",
  PURCHASE: "采购付款",
  SEAL_USE: "案场用印",
  TRAVEL_APPLY: "公出审批",
  NOTICE_ACK: "公告签收",
  TRAINING: "会议培训",
  QUOTE: "特批折扣",
  LEAVE: "请假代班",
  COOP: "跨店联卖"
};

const OA_STATUS_META: Record<string, { label: string; type: "warning" | "success" | "danger" | "info" }> = {
  PENDING: { label: "待审批", type: "warning" },
  PROPOSED: { label: "待确认", type: "warning" },
  APPROVED: { label: "已通过", type: "success" },
  CONFIRMED: { label: "已通过", type: "success" },
  REJECTED: { label: "已驳回", type: "danger" }
};

interface UnifiedTodoRow {
  uid: string;
  source: "BIZ" | "OA";
  itemType: "QUOTE" | "LEAVE" | "COOP" | "OA";
  subTypeLabel: string;
  itemId: number;
  title: string;
  applicantName: string;
  summary: string;
  amount: number;
  createdAt: string;
  workflowInstanceId?: number | null;
}

// 聚合全平台所有「待我审批」单据（特批折扣 + 请假代班 + 跨店联卖 + 门店 OA）
const unifiedTodos = computed<UnifiedTodoRow[]>(() => {
  const rows: UnifiedTodoRow[] = [];
  for (const b of bizApprovals.value) {
    rows.push({
      uid: `BIZ-${b.itemType}-${b.itemId}`,
      source: "BIZ",
      itemType: b.itemType,
      subTypeLabel: OA_KIND_LABELS[b.itemType] || b.itemType,
      itemId: b.itemId,
      title: b.title,
      applicantName: b.applicantName || "-",
      summary: b.summary || "-",
      amount: Number(b.amount || 0),
      createdAt: b.createdAt || ""
    });
  }
  for (const oa of oaItems.value) {
    if (oa.status === "PENDING" && oa.applicantUserId !== currentUserId.value) {
      rows.push({
        uid: `OA-${oa.id}`,
        source: "OA",
        itemType: "OA",
        subTypeLabel: OA_KIND_LABELS[oa.oaKind] || oa.oaKind,
        itemId: oa.id,
        title: oa.title,
        applicantName: oa.applicantUserName || `员工#${oa.applicantUserId || "-"}`,
        summary: oa.amount ? `申请金额 ${formatExactMoney(oa.amount)}` : "无金额审批项",
        amount: Number(oa.amount || 0),
        createdAt: oa.createdAt || "",
        workflowInstanceId: oa.workflowInstanceId
      });
    }
  }
  return rows.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
});

const filteredTodos = computed(() => {
  const kw = keyword.value.trim().toLowerCase();
  return unifiedTodos.value.filter((r) => {
    if (todoTypeFilter.value !== "ALL" && r.itemType !== todoTypeFilter.value) return false;
    if (kw && !`${r.title} ${r.applicantName} ${r.summary}`.toLowerCase().includes(kw)) return false;
    return true;
  });
});

const myItems = computed(() =>
  oaItems.value.filter((r) => !currentUserId.value || r.applicantUserId === currentUserId.value)
);

const filteredLedger = computed(() => {
  const kw = keyword.value.trim().toLowerCase();
  return oaItems.value.filter((r) => {
    if (ledgerKindFilter.value !== "ALL" && r.oaKind !== ledgerKindFilter.value) return false;
    if (ledgerStatusFilter.value !== "ALL" && r.status !== ledgerStatusFilter.value) return false;
    if (kw && !String(r.title || "").toLowerCase().includes(kw)) return false;
    return true;
  });
});

const { page: todoPage, size: todoSize, total: todoTotal, pagedRows: pagedTodos } = useClientPagination(filteredTodos, 20);
const activeLedgerSource = computed(() => (activeTab.value === "mine" ? myItems.value : filteredLedger.value));
const { page: ledgerPage, size: ledgerSize, total: ledgerTotal, pagedRows: pagedLedger } = useClientPagination(activeLedgerSource, 20);

const summaryCounts = computed(() => ({
  todo: unifiedTodos.value.length,
  mine: myItems.value.length,
  approved: oaItems.value.filter((r) => r.status === "APPROVED").length,
  rejected: oaItems.value.filter((r) => r.status === "REJECTED").length
}));

async function loadAll() {
  loading.value = true;
  try {
    const [oaRes, bizRes, peerRes] = await Promise.all([
      listReStoreOaItems().catch(() => []),
      listReSubtreeApprovals({}).catch(() => []),
      listReSubtreePeers().catch(() => [])
    ]);
    oaItems.value = oaRes || [];
    bizApprovals.value = bizRes || [];
    peers.value = peerRes || [];
  } finally {
    loading.value = false;
  }
}

function openApply(kind: ApplyKind) {
  applyKind.value = kind;
  applyForm.leaveReason = "";
  applyForm.expenseReason = "";
  applyForm.expenseAmount = 0;
  applyForm.supplierName = "";
  applyForm.purchaseItems = "";
  applyForm.purchaseAmount = 0;
  applyForm.sealDocName = "";
  applyForm.sealCopies = 1;
  applyForm.sealPurpose = "";
  applyForm.travelDest = "";
  applyForm.travelReason = "";
  applyForm.travelBudget = 0;
  applyDialogVisible.value = true;
}

async function handleSubmitApply() {
  submitting.value = true;
  try {
    if (applyKind.value === "LEAVE") {
      if (!applyForm.leaveRange?.[0] || !applyForm.leaveRange?.[1] || !applyForm.leaveReason.trim()) {
        ElMessage.warning("请填写请假起止时间与请假事由");
        return;
      }
      await submitReLeaveDelegation({
        startAt: applyForm.leaveRange[0],
        endAt: applyForm.leaveRange[1],
        reason: applyForm.leaveReason.trim(),
        delegateUserId: applyForm.delegateUserId
      });
      ElMessage.success("请假代班申请已提交审批");
    } else if (applyKind.value === "EXPENSE_REIMBURSE") {
      if (!applyForm.expenseReason.trim() || Number(applyForm.expenseAmount) <= 0) {
        ElMessage.warning("请填写报销事由与大于 0 的报销金额");
        return;
      }
      const title = `[${applyForm.expenseCategory}] ${applyForm.expenseReason.trim()}（${applyForm.expenseDate}）`;
      await submitReStoreOaItem({
        oaKind: "EXPENSE_REIMBURSE",
        title,
        amount: Number(applyForm.expenseAmount),
        projectId: applyForm.projectId,
        workflowDefinitionId: applyForm.workflowDefinitionId
      });
      ElMessage.success("门店报销申请已提交");
    } else if (applyKind.value === "PURCHASE") {
      if (!applyForm.supplierName.trim() || !applyForm.purchaseItems.trim() || Number(applyForm.purchaseAmount) <= 0) {
        ElMessage.warning("请填写供应商、采购明细与付款金额");
        return;
      }
      const title = `[采购·${applyForm.supplierName.trim()}] ${applyForm.purchaseItems.trim()}（期望交付 ${applyForm.deliveryDate}）`;
      await submitReStoreOaItem({
        oaKind: "PURCHASE",
        title,
        amount: Number(applyForm.purchaseAmount),
        projectId: applyForm.projectId,
        workflowDefinitionId: applyForm.workflowDefinitionId
      });
      ElMessage.success("采购付款申请已提交");
    } else if (applyKind.value === "SEAL_USE") {
      if (!applyForm.sealDocName.trim() || !applyForm.sealPurpose.trim()) {
        ElMessage.warning("请填写用印文件名称与用途说明");
        return;
      }
      const title = `[${applyForm.sealType}·${applyForm.sealCopies}份] ${applyForm.sealDocName.trim()} - ${applyForm.sealPurpose.trim()}`;
      await submitReStoreOaItem({
        oaKind: "SEAL_USE",
        title,
        projectId: applyForm.projectId,
        workflowDefinitionId: applyForm.workflowDefinitionId
      });
      ElMessage.success("案场用印申请已提交");
    } else {
      if (!applyForm.travelDest.trim() || !applyForm.travelReason.trim()) {
        ElMessage.warning("请填写外出地点与公出事由");
        return;
      }
      const dateStr = applyForm.travelRange?.[0] ? `${applyForm.travelRange[0]}~${applyForm.travelRange[1]}` : "近期";
      const title = `[公出·${applyForm.travelDest.trim()}] ${applyForm.travelReason.trim()}（${dateStr}）`;
      await submitReStoreOaItem({
        oaKind: "TRAVEL_APPLY",
        title,
        amount: Number(applyForm.travelBudget || 0) || undefined,
        projectId: applyForm.projectId,
        workflowDefinitionId: applyForm.workflowDefinitionId
      });
      ElMessage.success("公出审批申请已提交");
    }
    applyDialogVisible.value = false;
    await loadAll();
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "提交申请失败");
  } finally {
    submitting.value = false;
  }
}

async function handleApproveTodo(row: UnifiedTodoRow, approved: boolean) {
  let note = "";
  if (!approved) {
    try {
      const { value } = await ElMessageBox.prompt("请输入驳回原因：", "驳回审批", {
        confirmButtonText: "确认驳回",
        cancelButtonText: "取消",
        inputPlaceholder: "请说明驳回依据"
      });
      note = value || "";
    } catch {
      return;
    }
  }
  try {
    if (row.source === "BIZ" && row.itemType !== "OA") {
      await decideReSubtreeApproval({
        itemType: row.itemType,
        itemId: row.itemId,
        approved,
        comment: note || undefined
      });
    } else {
      await reviewReStoreOaItem(row.itemId, approved);
    }
    ElMessage.success(approved ? "已审批通过" : "已驳回申请");
    await loadAll();
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "审批办理失败");
  }
}

watch(
  () => props.mode,
  (m) => {
    if (m === "oa/expenses") {
      activeTab.value = "all";
      ledgerKindFilter.value = "EXPENSE_REIMBURSE";
    } else if (m === "oa/purchasing") {
      activeTab.value = "all";
      ledgerKindFilter.value = "PURCHASE";
    } else {
      activeTab.value = "todo";
      ledgerKindFilter.value = "ALL";
    }
  },
  { immediate: true }
);

onMounted(loadAll);
</script>

<template>
  <section v-loading="loading" class="re-oa-center">
    <!-- 顶部 4 项审批汇总指标卡 -->
    <el-row :gutter="12" style="margin-bottom: 14px">
      <el-col :xs="12" :sm="6">
        <el-card shadow="never" class="re-stat-card" :class="{ active: activeTab === 'todo' }" @click="activeTab = 'todo'">
          <div class="re-stat-label">{{ canReviewOa ? "待我审批（全平台汇总）" : "待我办理" }}</div>
          <div class="re-stat-num danger">{{ summaryCounts.todo }}</div>
          <div class="re-stat-sub">{{ canReviewOa ? "含特批折扣 / 请假 / 联卖 / 门店 OA" : "需本人确认或处理的审批事项" }}</div>
        </el-card>
      </el-col>
      <el-col :xs="12" :sm="6">
        <el-card shadow="never" class="re-stat-card" :class="{ active: activeTab === 'mine' }" @click="activeTab = 'mine'">
          <div class="re-stat-label">我发起的申请</div>
          <div class="re-stat-num primary">{{ summaryCounts.mine }}</div>
          <div class="re-stat-sub">实时追踪审批办理进度</div>
        </el-card>
      </el-col>
      <el-col :xs="12" :sm="6">
        <el-card shadow="never" class="re-stat-card" @click="activeTab = 'all'; ledgerStatusFilter = 'APPROVED'">
          <div class="re-stat-label">已通过台账</div>
          <div class="re-stat-num success">{{ summaryCounts.approved }}</div>
          <div class="re-stat-sub">已完成审批归档</div>
        </el-card>
      </el-col>
      <el-col :xs="12" :sm="6">
        <el-card shadow="never" class="re-stat-card" @click="activeTab = 'all'; ledgerStatusFilter = 'REJECTED'">
          <div class="re-stat-label">已驳回记录</div>
          <div class="re-stat-num warning">{{ summaryCounts.rejected }}</div>
          <div class="re-stat-sub">可修改后重新发起</div>
        </el-card>
      </el-col>
    </el-row>

    <!-- 标准快捷发起申请入口栏（5 大房产门店高频审批类型，各有独立规范表单） -->
    <el-card shadow="never" style="margin-bottom: 14px">
      <div class="re-launch-bar">
        <div class="re-launch-left">
          <strong>发起新申请：</strong>
          <el-button size="small" type="primary" plain @click="openApply('LEAVE')">请假 / 代班</el-button>
          <el-button size="small" type="success" plain @click="openApply('EXPENSE_REIMBURSE')">门店报销</el-button>
          <el-button size="small" type="warning" plain @click="openApply('PURCHASE')">采购付款</el-button>
          <el-button size="small" plain @click="openApply('SEAL_USE')">案场用印</el-button>
          <el-button size="small" plain @click="openApply('TRAVEL_APPLY')">公出审批</el-button>
        </div>
        <el-button size="small" @click="loadAll">刷新审批</el-button>
      </div>
    </el-card>

    <!-- 3 大标准审批视角（待我审批 / 我发起的 / 全部台账） -->
    <el-card shadow="never">
      <div class="re-tab-header">
        <el-tabs v-model="activeTab" class="re-clean-tabs">
          <el-tab-pane name="todo">
            <template #label>
              <span>待我审批 <el-tag v-if="summaryCounts.todo > 0" type="danger" size="small" round>{{ summaryCounts.todo }}</el-tag></span>
            </template>
          </el-tab-pane>
          <el-tab-pane :label="`我发起的 (${summaryCounts.mine})`" name="mine" />
          <el-tab-pane :label="`门店 OA 台账 (${oaItems.length})`" name="all" />
        </el-tabs>
        <div class="re-filter-right">
          <el-radio-group v-if="activeTab === 'todo'" v-model="todoTypeFilter" size="small">
            <el-radio-button value="ALL">全部</el-radio-button>
            <el-radio-button value="QUOTE">特批折扣</el-radio-button>
            <el-radio-button value="LEAVE">请假代班</el-radio-button>
            <el-radio-button value="COOP">跨店联卖</el-radio-button>
            <el-radio-button value="OA">门店 OA</el-radio-button>
          </el-radio-group>
          <template v-else-if="activeTab === 'all'">
            <el-select v-model="ledgerKindFilter" size="small" style="width: 115px">
              <el-option label="全部类型" value="ALL" />
              <el-option label="门店报销" value="EXPENSE_REIMBURSE" />
              <el-option label="采购付款" value="PURCHASE" />
              <el-option label="案场用印" value="SEAL_USE" />
              <el-option label="公出审批" value="TRAVEL_APPLY" />
            </el-select>
            <el-select v-model="ledgerStatusFilter" size="small" style="width: 105px">
              <el-option label="全部状态" value="ALL" />
              <el-option label="待审批" value="PENDING" />
              <el-option label="已通过" value="APPROVED" />
              <el-option label="已驳回" value="REJECTED" />
            </el-select>
          </template>
          <el-input v-model="keyword" size="small" clearable placeholder="搜索标题/申请人" style="width: 170px" />
        </div>
      </div>

      <!-- 视图 1：待我审批（全平台统一收件箱） -->
      <template v-if="activeTab === 'todo'">
        <el-table :data="pagedTodos" size="small" border>
          <el-table-column label="审批类别" width="105">
            <template #default="{ row }">
              <el-tag
                size="small"
                :type="row.itemType === 'QUOTE' ? 'danger' : row.itemType === 'LEAVE' ? 'warning' : row.itemType === 'COOP' ? 'primary' : 'info'"
              >
                {{ row.subTypeLabel }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="title" label="审批事项" min-width="200" show-overflow-tooltip />
          <el-table-column prop="applicantName" label="申请人" width="105" />
          <el-table-column prop="summary" label="详情摘要" min-width="190" show-overflow-tooltip />
          <el-table-column prop="createdAt" label="提交时间" width="150" />
          <el-table-column label="审批办理" width="145" fixed="right">
            <template #default="{ row }">
              <template v-if="(row.source === 'BIZ' && canTeamApprove) || (row.source === 'OA' && canReviewOa && !row.workflowInstanceId)">
                <el-button size="small" link type="success" @click="handleApproveTodo(row, true)">同意</el-button>
                <el-button size="small" link type="danger" @click="handleApproveTodo(row, false)">驳回</el-button>
              </template>
              <router-link v-else-if="row.workflowInstanceId" :to="{ path: '/workflow', query: { instanceId: row.workflowInstanceId } }">
                查看流程 #{{ row.workflowInstanceId }}
              </router-link>
              <span v-else class="re-muted">待上级办理</span>
            </template>
          </el-table-column>
          <template #empty>
            <el-empty :image-size="56" description="当前没有需要您处理的待审批事项" />
          </template>
        </el-table>
        <ReTablePager v-model:page="todoPage" v-model:size="todoSize" :total="todoTotal" />
      </template>

      <!-- 视图 2 & 3：我发起的 / 全部门店 OA 台账 -->
      <template v-else>
        <el-table :data="pagedLedger" size="small" border>
          <el-table-column label="申请类型" width="105">
            <template #default="{ row }">
              <el-tag size="small" effect="plain">{{ OA_KIND_LABELS[row.oaKind] || row.oaKind }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="title" label="申请事由与明细" min-width="240" show-overflow-tooltip />
          <el-table-column label="申请金额" width="125">
            <template #default="{ row }">
              <strong>{{ row.amount ? formatExactMoney(row.amount) : "—" }}</strong>
            </template>
          </el-table-column>
          <el-table-column label="当前状态" width="100">
            <template #default="{ row }">
              <el-tag size="small" :type="OA_STATUS_META[row.status]?.type || 'info'">
                {{ OA_STATUS_META[row.status]?.label || row.status }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="审批进度" width="150" fixed="right">
            <template #default="{ row }">
              <router-link v-if="row.workflowInstanceId" :to="{ path: '/workflow', query: { instanceId: row.workflowInstanceId } }">
                查看审批流 #{{ row.workflowInstanceId }}
              </router-link>
              <span v-else class="re-muted">{{ row.status === "PENDING" ? "等待直属主管审批" : "已办结归档" }}</span>
            </template>
          </el-table-column>
          <template #empty>
            <el-empty :image-size="56" description="暂无申请记录，可点击上方按钮快速发起" />
          </template>
        </el-table>
        <ReTablePager v-model:page="ledgerPage" v-model:size="ledgerSize" :total="ledgerTotal" />
      </template>
    </el-card>

    <!-- 标准业务发起弹窗（5 类业务各自独立规范字段，绝不混用玩具表单） -->
    <el-dialog
      v-model="applyDialogVisible"
      :title="`发起申请 · ${OA_KIND_LABELS[applyKind] || applyKind}`"
      width="540px"
      align-center
      destroy-on-close
    >
      <el-form label-width="96px" size="default">
        <!-- 1. 请假代班专属表单 -->
        <template v-if="applyKind === 'LEAVE'">
          <el-form-item label="请假时间" required>
            <el-date-picker
              v-model="applyForm.leaveRange"
              type="datetimerange"
              value-format="YYYY-MM-DDTHH:mm:ss"
              start-placeholder="开始时间"
              end-placeholder="结束时间"
              style="width: 100%"
            />
          </el-form-item>
          <el-form-item label="带看代班人">
            <el-select v-model="applyForm.delegateUserId" filterable clearable placeholder="选择请假期间代接客户的同事" style="width: 100%">
              <el-option v-for="p in peers" :key="p.userId" :label="`${p.userName}（${p.deptName}）`" :value="p.userId" />
            </el-select>
          </el-form-item>
          <el-form-item label="请假事由" required>
            <el-input v-model="applyForm.leaveReason" type="textarea" :rows="3" placeholder="请填写请假原因与客户交接说明" />
          </el-form-item>
        </template>

        <!-- 2. 门店报销专属表单 -->
        <template v-else-if="applyKind === 'EXPENSE_REIMBURSE'">
          <el-row :gutter="12">
            <el-col :span="12">
              <el-form-item label="费用类别" required>
                <el-select v-model="applyForm.expenseCategory" style="width: 100%">
                  <el-option label="物料印刷" value="物料印刷" />
                  <el-option label="客户招待" value="客户招待" />
                  <el-option label="交通差旅" value="交通差旅" />
                  <el-option label="活动推广" value="活动推广" />
                  <el-option label="办公耗材" value="办公耗材" />
                </el-select>
              </el-form-item>
            </el-col>
            <el-col :span="12">
              <el-form-item label="发生日期" required>
                <el-date-picker v-model="applyForm.expenseDate" type="date" value-format="YYYY-MM-DD" style="width: 100%" />
              </el-form-item>
            </el-col>
          </el-row>
          <el-form-item label="报销金额" required>
            <el-input-number v-model="applyForm.expenseAmount" :min="0" :precision="2" :step="100" style="width: 100%" />
          </el-form-item>
          <el-form-item label="费用说明" required>
            <el-input v-model="applyForm.expenseReason" type="textarea" :rows="2" placeholder="如：玉带湾加推活动展架与户型单页印刷费" />
          </el-form-item>
        </template>

        <!-- 3. 采购付款专属表单 -->
        <template v-else-if="applyKind === 'PURCHASE'">
          <el-form-item label="供应商名称" required>
            <el-input v-model="applyForm.supplierName" placeholder="如：华彩广告制作有限公司" />
          </el-form-item>
          <el-form-item label="采购明细" required>
            <el-input v-model="applyForm.purchaseItems" type="textarea" :rows="2" placeholder="填写物品名称、规格、数量等明细" />
          </el-form-item>
          <el-row :gutter="12">
            <el-col :span="12">
              <el-form-item label="付款金额" required>
                <el-input-number v-model="applyForm.purchaseAmount" :min="0" :precision="2" :step="500" style="width: 100%" />
              </el-form-item>
            </el-col>
            <el-col :span="12">
              <el-form-item label="期望交付日">
                <el-date-picker v-model="applyForm.deliveryDate" type="date" value-format="YYYY-MM-DD" style="width: 100%" />
              </el-form-item>
            </el-col>
          </el-row>
        </template>

        <!-- 4. 案场用印专属表单 -->
        <template v-else-if="applyKind === 'SEAL_USE'">
          <el-form-item label="用印文件" required>
            <el-input v-model="applyForm.sealDocName" placeholder="如：玉带湾渠道分销补充协议" />
          </el-form-item>
          <el-row :gutter="12">
            <el-col :span="12">
              <el-form-item label="印章类型" required>
                <el-select v-model="applyForm.sealType" style="width: 100%">
                  <el-option label="公司公章" value="公司公章" />
                  <el-option label="合同专用章" value="合同专用章" />
                  <el-option label="财务专用章" value="财务专用章" />
                  <el-option label="法人私章" value="法人私章" />
                </el-select>
              </el-form-item>
            </el-col>
            <el-col :span="12">
              <el-form-item label="用印份数" required>
                <el-input-number v-model="applyForm.sealCopies" :min="1" :max="100" style="width: 100%" />
              </el-form-item>
            </el-col>
          </el-row>
          <el-form-item label="用印用途" required>
            <el-input v-model="applyForm.sealPurpose" type="textarea" :rows="2" placeholder="说明合作方及用印具体用途" />
          </el-form-item>
        </template>

        <!-- 5. 公出审批专属表单 -->
        <template v-else>
          <el-form-item label="外出地点" required>
            <el-input v-model="applyForm.travelDest" placeholder="如：秦皇岛海港区住建局 / 合作银行支行" />
          </el-form-item>
          <el-form-item label="起止日期">
            <el-date-picker
              v-model="applyForm.travelRange"
              type="daterange"
              value-format="YYYY-MM-DD"
              start-placeholder="出发日期"
              end-placeholder="返回日期"
              style="width: 100%"
            />
          </el-form-item>
          <el-form-item label="公出事由" required>
            <el-input v-model="applyForm.travelReason" type="textarea" :rows="2" placeholder="说明外出办理事项" />
          </el-form-item>
          <el-form-item label="预计差旅费">
            <el-input-number v-model="applyForm.travelBudget" :min="0" :precision="2" :step="100" style="width: 100%" />
          </el-form-item>
        </template>

        <!-- 公共关联项（请假不需要关联项目与自定义流程） -->
        <template v-if="applyKind !== 'LEAVE'">
          <el-form-item label="关联项目">
            <el-select v-model="applyForm.projectId" clearable placeholder="选填，关联在售楼盘项目" style="width: 100%">
              <el-option v-for="p in store.projects" :key="p.id" :label="p.projectName" :value="p.id" />
            </el-select>
          </el-form-item>
          <el-form-item v-if="workflows?.length" label="审批流程">
            <el-select v-model="applyForm.workflowDefinitionId" clearable placeholder="默认直属主管审批" style="width: 100%">
              <el-option v-for="w in workflows" :key="w.id" :label="w.processName" :value="w.id" />
            </el-select>
          </el-form-item>
        </template>
      </el-form>
      <template #footer>
        <el-button @click="applyDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="handleSubmitApply">提交审批</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<style scoped>
.re-stat-card {
  cursor: pointer;
  transition: border-color 0.2s, box-shadow 0.2s;
}

.re-stat-card.active {
  border-color: #2563eb;
  box-shadow: 0 0 0 1px rgba(37, 99, 235, 0.15);
}

.re-stat-label {
  font-size: 12px;
  color: #64748b;
}

.re-stat-num {
  font-size: 24px;
  font-weight: 700;
  margin: 4px 0 2px;
}

.re-stat-num.danger { color: #dc2626; }
.re-stat-num.primary { color: #2563eb; }
.re-stat-num.success { color: #16a34a; }
.re-stat-num.warning { color: #d97706; }

.re-stat-sub,
.re-muted {
  font-size: 12px;
  color: #94a3b8;
}

.re-launch-bar,
.re-launch-left,
.re-tab-header,
.re-filter-right {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.re-launch-bar,
.re-tab-header {
  justify-content: space-between;
}

.re-clean-tabs :deep(.el-tabs__header) {
  margin-bottom: 10px;
}
</style>
