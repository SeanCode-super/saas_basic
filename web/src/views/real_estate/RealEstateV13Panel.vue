<script setup lang="ts">
import ReReminderInbox from "./ReReminderInbox.vue";
import { onMounted, reactive, ref, watch } from "vue";
import { ElMessage } from "element-plus";
import { formatExactMoney } from "@/utils/re-money";
import {
  approveReOrphanDeal,
  claimReOrphanDeal,
  createPublicReShare,
  createReCommissionDispute,
  getRePurchaseSituation,
  importReOrphanDeal,
  listReAutoRecommendations,
  listReCommissionDisputes,
  listReOrphanDeals,
  listRePersonalDeficits,
  resolveReCommissionDispute,
  triggerReAutoRecommend,
  triggerReTierRollbackDeficit,
  type ReCommissionLedgerRow,
  type ReOpportunitySummary,
  type ReOrderRow,
  type RePurchaseSituation,
  type ReUnitRow
} from "@/api/modules/real-estate";

const props = withDefaults(
  defineProps<{
    mode?: "situation" | "match" | "orphan" | "dispute" | "notifications" | "all";
    selectedProjectId?: number;
    defaultOpportunityId?: number;
    opportunities: ReOpportunitySummary[];
    units: ReUnitRow[];
    orders: ReOrderRow[];
    ledgers: ReCommissionLedgerRow[];
  }>(),
  {
    mode: "all"
  }
);

const activeOppId = ref<number | undefined>(props.defaultOpportunityId);
const situation = ref<RePurchaseSituation | null>(null);
const recommendations = ref<any[]>([]);
const orphanDeals = ref<any[]>([]);
const disputes = ref<any[]>([]);
const deficits = ref<any[]>([]);
const loadError = ref("");
const generatedShareUrl = ref("");
const selectedShareUnitIds = ref<number[]>([]);

const shareForm = reactive({
  recipientPhoneLast4: ""
});

const orphanForm = reactive({
  externalDealRef: "",
  buyerMaskedName: "",
  unitLabel: "",
  dealAmount: undefined as number | undefined,
  claimEvidence: "客户签收凭证与带看记录"
});

const disputeForm = reactive({
  ledgerId: undefined as number | undefined,
  reasonCode: "SPLIT_RATIO_ERROR",
  detailText: ""
});

const resolveDisputeForm = reactive({
  disputeId: undefined as number | undefined,
  upheld: true,
  financeReply: "",
  adjustmentDelta: 0,
  settlementMonth: new Date().toISOString().slice(0, 7)
});

const deficitForm = reactive({
  orderId: undefined as number | undefined,
  beneficiaryUserId: undefined as number | undefined,
  settlementMonth: new Date().toISOString().slice(0, 7)
});

function currentOppId(): number | undefined {
  return activeOppId.value || props.defaultOpportunityId;
}

watch(
  () => props.defaultOpportunityId,
  (val) => {
    if (val) {
      activeOppId.value = val;
      void loadAllV13();
    }
  }
);

async function loadAllV13() {
  const oppId = currentOppId();
  loadError.value = "";
  try {
    const show = (mode: string) => props.mode === "all" || props.mode === mode;
    const [orphans, disp, def, sit, recs] = await Promise.all([
      show("orphan") ? listReOrphanDeals(props.selectedProjectId) : [],
      show("dispute") ? listReCommissionDisputes() : [],
      show("dispute") ? listRePersonalDeficits() : [],
      oppId && show("situation") ? getRePurchaseSituation(oppId) : null,
      oppId && show("match") ? listReAutoRecommendations(oppId) : []
    ]);
    orphanDeals.value = orphans; disputes.value = disp; deficits.value = def;
    situation.value = sit; recommendations.value = recs;
  } catch (err: any) {
    loadError.value = err?.response?.data?.message || err?.message || "读取失败，请点击重试";
  }
}

async function handleAutoRecommend() {
  const oppId = currentOppId();
  if (!oppId) {
    ElMessage.warning("请先选择客户购房档案");
    return;
  }
  try {
    await triggerReAutoRecommend(oppId, "MANUAL_RECALC");
    ElMessage.success("已按最新家庭预算、成员诉求及在售库存重算推荐");
    await loadAllV13();
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "重算失败");
  }
}

async function handleCreateGuestShare() {
  const oppId = currentOppId();
  if (!oppId) {
    ElMessage.warning("请先选择客户购房档案");
    return;
  }
  if (selectedShareUnitIds.value.length === 0) {
    ElMessage.warning("请勾选实际要发送给客户看的房源");
    return;
  }
  if (!/^\d{4}$/.test(shareForm.recipientPhoneLast4.trim())) {
    ElMessage.warning("请填写受邀客户手机号后 4 位数字，用于打开页面核验");
    return;
  }
  try {
    const share = await createPublicReShare({
      opportunityId: oppId,
      unitIds: [...selectedShareUnitIds.value],
      recipientPhoneLast4: shareForm.recipientPhoneLast4.trim()
    });
    generatedShareUrl.value = `/public/re-share/${share.shareToken}`;
    ElMessage.success(`已生成外客选房短链（共 ${selectedShareUnitIds.value.length} 套，支持尾号核验与撤回）`);
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "生成分享失败");
  }
}

async function handleImportOrphan() {
  if (!props.selectedProjectId) {
    ElMessage.warning("请先选择在售项目");
    return;
  }
  if (!orphanForm.externalDealRef.trim() || !orphanForm.unitLabel.trim() || !orphanForm.dealAmount) {
    ElMessage.warning("请填写外部单号、房号与成交金额");
    return;
  }
  try {
    await importReOrphanDeal({
      projectId: props.selectedProjectId,
      externalDealRef: orphanForm.externalDealRef.trim(),
      buyerMaskedName: orphanForm.buyerMaskedName.trim() || undefined,
      unitLabel: orphanForm.unitLabel.trim(),
      dealAmount: orphanForm.dealAmount
    });
    ElMessage.success("外部无主成交已录入暂存池，等待认领");
    orphanForm.externalDealRef = "";
    orphanForm.unitLabel = "";
    await loadAllV13();
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "导入失败");
  }
}

async function handleClaimOrphan(dealId: number) {
  const oppId = currentOppId();
  if (!oppId) {
    ElMessage.warning("请先在上方选择要归属的客户档案");
    return;
  }
  try {
    await claimReOrphanDeal(dealId, oppId, orphanForm.claimEvidence.trim() || "带看及客户凭证");
    ElMessage.success("认领申请已提交，待主管或案场审核");
    await loadAllV13();
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "认领失败");
  }
}

async function handleApproveOrphan(dealId: number, approved: boolean) {
  try {
    await approveReOrphanDeal(dealId, approved);
    ElMessage.success(approved ? "无主成交认领已审核通过" : "无主成交认领已驳回");
    await loadAllV13();
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "审核失败");
  }
}

async function handleCreateDispute() {
  if (!disputeForm.ledgerId) {
    ElMessage.warning("请先选择具体一笔佣金明细");
    return;
  }
  if (!disputeForm.detailText.trim()) {
    ElMessage.warning("请填写异议说明与核对依据");
    return;
  }
  try {
    await createReCommissionDispute({
      ledgerId: disputeForm.ledgerId,
      reasonCode: disputeForm.reasonCode,
      detailText: disputeForm.detailText.trim()
    });
    ElMessage.success("佣金异议已提交，进入财务复核待办");
    disputeForm.detailText = "";
    await loadAllV13();
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "提交异议失败");
  }
}

async function handleResolveDispute() {
  if (!resolveDisputeForm.disputeId || !resolveDisputeForm.financeReply.trim()) {
    ElMessage.warning("请选择待复核异议单并填写财务复核说明");
    return;
  }
  try {
    await resolveReCommissionDispute(resolveDisputeForm.disputeId, {
      upheld: resolveDisputeForm.upheld,
      financeReply: resolveDisputeForm.financeReply.trim(),
      adjustmentDelta: resolveDisputeForm.upheld ? resolveDisputeForm.adjustmentDelta : 0
    });
    ElMessage.success("财务复核已确认处理（原凭证不变，调账差额另立明细）");
    resolveDisputeForm.disputeId = undefined;
    resolveDisputeForm.financeReply = "";
    await loadAllV13();
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "复核失败（申请人本人不可自审）");
  }
}

async function handleTierRollback() {
  if (!props.selectedProjectId || !deficitForm.orderId || !deficitForm.beneficiaryUserId) {
    ElMessage.warning("请选择项目、退房成交单与关联顾问");
    return;
  }
  try {
    await triggerReTierRollbackDeficit({
      projectId: props.selectedProjectId,
      cancelledOrderId: deficitForm.orderId,
      beneficiaryUserId: deficitForm.beneficiaryUserId,
      settlementMonth: deficitForm.settlementMonth
    });
    ElMessage.warning("已完成跳档退佣回算（已发原凭证保持不变）");
    await loadAllV13();
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "回算失败");
  }
}

onMounted(() => {
  void loadAllV13();
});
</script>

<template>
  <div class="re-v13-panel">
    <div v-if="mode !== 'notifications'" class="re-v13-toolbar">
      <el-select v-model="activeOppId" placeholder="选择客户购房档案" style="width: 240px" @change="loadAllV13">
        <el-option v-for="o in opportunities" :key="o.id" :label="`${o.opportunityCode} · ${o.title}`" :value="o.id" />
      </el-select>
      <el-button size="small" @click="loadAllV13">刷新</el-button>
    </div>

    <el-alert v-if="loadError" :title="loadError" type="error" :closable="false" style="margin-bottom: 10px">
      <template #default>
        <el-button link type="primary" @click="loadAllV13">重新加载</el-button>
      </template>
    </el-alert>

    <el-card
      v-if="mode === 'all' || mode === 'situation'"
      shadow="never"
      header="家庭购房诉求"
      style="margin-bottom: 12px"
    >
      <template v-if="situation">
        <el-alert v-if="situation.summaryRestricted" title="仅摘要：已隐藏详细家庭成员与客户原话" type="warning" :closable="false" />
        <p v-else class="re-sub-row">
          共同目标：{{ situation.jointGoals.join("；") || "待补充" }} ｜ 待核实：{{ situation.blockers.join("；") || "无" }}
        </p>
        <ul v-if="!situation.summaryRestricted">
          <li v-for="requirement in situation.memberRequirements" :key="requirement">{{ requirement }}</li>
          <li v-for="item in situation.recordingEvidence" :key="item.recordingId+'-'+item.startSec+'-'+item.endSec">
            {{ item.speaker }} · {{ item.unitLabel || '本次带看' }} · {{ item.value || item.quote }}
            <router-link :to="{path: '/apps/real_estate/visits/recordings/'+situation.opportunityId, query: {visitId:item.visitId, recordingId:item.recordingId, second:item.startSec}}">
              回听 {{ item.startSec }}–{{ item.endSec }} 秒
            </router-link>
          </li>
        </ul>
        <el-table v-if="situation.statementConflicts.length > 0" :data="situation.statementConflicts" size="small" border style="margin-top: 8px">
          <el-table-column prop="topic" label="冲突主题" width="110" />
          <el-table-column prop="priorStatement" label="此前说法" />
          <el-table-column prop="latestStatement" label="最新说法" />
        </el-table>
      </template>
      <el-empty v-else description="选择客户后查看家庭共同目标与待核对的分歧" :image-size="48" />
    </el-card>

    <el-card
      v-if="mode === 'all' || mode === 'match'"
      shadow="never"
      header="选中房源分享给客户（仅发勾选房源）"
      style="margin-bottom: 12px"
    >
      <div class="re-v13-toolbar">
        <el-button size="small" type="success" @click="handleAutoRecommend">按家庭需求重算 Top-3</el-button>
        <el-input
          v-model="shareForm.recipientPhoneLast4"
          size="small"
          maxlength="4"
          placeholder="受邀人手机后4位（必填）"
          style="width: 185px"
        />
        <el-button size="small" type="primary" @click="handleCreateGuestShare">生成外客选房分享链接</el-button>
        <a v-if="generatedShareUrl" :href="generatedShareUrl" target="_blank" style="font-size: 13px; color: #2563eb">
          预览当前外客链接 ({{ generatedShareUrl }})
        </a>
      </div>
      <el-checkbox-group v-model="selectedShareUnitIds" style="margin-bottom: 10px">
        <el-checkbox v-for="u in units" :key="u.id" :value="u.id">
          {{ u.unitLabel }} · {{ formatExactMoney(u.totalPrice) }} ({{ u.unitStatus }})
        </el-checkbox>
      </el-checkbox-group>
      <el-table :data="recommendations" size="small" border>
        <el-table-column prop="triggerSource" label="触发来源" width="130" />
        <el-table-column prop="status" label="状态" width="110" />
        <el-table-column prop="invalidReason" label="失效原因" width="180" />
        <el-table-column label="推荐房数 / 待补充问题" min-width="220">
          <template #default="{ row }">
            Top{{ (row.topRecommendations || []).length }} · {{ (row.followUpQuestions || []).join("；") || "需求信息齐全" }}
          </template>
        </el-table-column>
      </el-table>
    </el-card>

    <ReReminderInbox v-if="mode === 'all' || mode === 'notifications'"/>

    <el-card
      v-if="mode === 'all' || mode === 'orphan'"
      shadow="never"
      header="案场无主成交认领池"
      style="margin-bottom: 12px"
    >
      <div class="re-v13-toolbar">
        <el-input v-model="orphanForm.externalDealRef" size="small" placeholder="外部成交单号" style="width: 150px" />
        <el-input v-model="orphanForm.buyerMaskedName" size="small" placeholder="买方脱敏称呼" style="width: 120px" />
        <el-input v-model="orphanForm.unitLabel" size="small" placeholder="房号" style="width: 120px" />
        <el-input-number v-model="orphanForm.dealAmount" size="small" :min="1" placeholder="成交金额(元)" />
        <el-button size="small" type="primary" @click="handleImportOrphan">登记无主成交</el-button>
      </div>
      <el-table :data="orphanDeals" size="small" border>
        <el-table-column prop="externalDealRef" label="外部单号" width="150" />
        <el-table-column prop="unitLabel" label="房号" width="130" />
        <el-table-column label="成交金额（元）" min-width="155">
          <template #default="{ row }">{{ formatExactMoney(row.dealAmount) }}</template>
        </el-table-column>
        <el-table-column prop="claimStatus" label="状态" width="130" />
        <el-table-column label="操作" width="190">
          <template #default="{ row }">
            <el-button v-if="row.claimStatus === 'UNCLAIMED'" link type="primary" @click="handleClaimOrphan(row.id)">
              认领到选中客户
            </el-button>
            <template v-else-if="row.claimStatus === 'CLAIM_PENDING'">
              <el-button link type="success" @click="handleApproveOrphan(row.id, true)">审核通过</el-button>
              <el-button link type="danger" @click="handleApproveOrphan(row.id, false)">驳回</el-button>
            </template>
          </template>
        </el-table-column>
      </el-table>
    </el-card>

    <el-card
      v-if="mode === 'all' || mode === 'dispute'"
      shadow="never"
      header="佣金异议提交、财务独立复核与退佣欠款台账"
    >
      <div class="re-v13-toolbar">
        <el-select v-model="disputeForm.ledgerId" size="small" placeholder="选择有疑问的佣金明细" style="width: 240px">
          <el-option
            v-for="l in ledgers"
            :key="l.id"
            :label="`#${l.id} ${l.contributionRole} ${formatExactMoney(l.commissionAmount)}`"
            :value="l.id"
          />
        </el-select>
        <el-input v-model="disputeForm.detailText" size="small" placeholder="填写具体异议依据与差额说明" style="flex: 1; min-width: 200px" />
        <el-button size="small" type="warning" @click="handleCreateDispute">对选定明细提出异议</el-button>
      </div>

      <div v-if="disputes.some((d) => d.disputeStatus === 'OPEN')" class="re-v13-toolbar">
        <el-select v-model="resolveDisputeForm.disputeId" size="small" placeholder="财务复核：选择待处理异议单" style="width: 220px">
          <el-option
            v-for="d in disputes.filter((x) => x.disputeStatus === 'OPEN')"
            :key="d.id"
            :label="`#${d.id} 申请人:${d.appellantUserId} · ${d.reasonCode}`"
            :value="d.id"
          />
        </el-select>
        <el-input-number v-model="resolveDisputeForm.adjustmentDelta" size="small" :step="100" placeholder="调账差额(元)" />
        <el-input v-model="resolveDisputeForm.financeReply" size="small" placeholder="财务复核说明（申请人不可自审）" style="flex: 1; min-width: 180px" />
        <el-button size="small" type="primary" @click="handleResolveDispute">财务确认调账</el-button>
      </div>

      <div class="re-v13-toolbar">
        <el-select v-model="deficitForm.orderId" size="small" placeholder="阶梯跳档：选择退房订单" style="width: 200px">
          <el-option v-for="o in orders" :key="o.id" :label="o.orderNo" :value="o.id" />
        </el-select>
        <el-input-number v-model="deficitForm.beneficiaryUserId" size="small" :min="1" placeholder="涉事顾问ID" />
        <el-button size="small" type="danger" @click="handleTierRollback">重算个人退佣欠款台账</el-button>
      </div>

      <el-row :gutter="12">
        <el-col :span="12">
          <el-table :data="disputes" size="small" border>
            <el-table-column prop="id" label="单号" width="70" />
            <el-table-column prop="appellantUserId" label="申请人" width="90" />
            <el-table-column prop="detailText" label="异议说明" min-width="140" />
            <el-table-column prop="disputeStatus" label="处理状态" width="130" />
          </el-table>
        </el-col>
        <el-col :span="12">
          <el-table :data="deficits" size="small" border>
            <el-table-column prop="beneficiaryUserId" label="顾问ID" width="85" />
            <el-table-column label="待抵扣欠款（元）">
              <template #default="{ row }">{{ formatExactMoney(row.deficitAmount) }}</template>
            </el-table-column>
            <el-table-column prop="status" label="状态" width="120" />
          </el-table>
        </el-col>
      </el-row>
    </el-card>
  </div>
</template>

<style scoped>
.re-v13-panel {
  margin-top: 8px;
}

.re-v13-toolbar {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
  margin-bottom: 12px;
}

.re-sub-row {
  font-size: 13px;
  color: #334155;
  margin: 0 0 6px;
}

.re-card-header-flex {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}

.re-flex-mini {
  display: flex;
  align-items: center;
  gap: 8px;
}
</style>
