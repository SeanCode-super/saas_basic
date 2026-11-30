<script setup lang="ts">
import { reactive, ref, watch } from "vue";
import { ElMessage } from "element-plus";
import ReMoneyInput from "./ReMoneyInput.vue";
import { formatExactMoney } from "@/utils/re-money";
import {
  adjustReCommissionCrossPeriod,
  clawbackReCommissions,
  createReAfterSalesTicket,
  createReCrossStoreCoop,
  decideReCrossStoreCoop,
  generateReLegalEntityBatches,
  importReLegacyData,
  reassignReDepartedTickets,
  recordReReceipt,
  saveReCommissionScheme,
  saveReGroupPolicy,
  submitReDirectExpense,
  submitReStoreOaItem,
  updateReAfterSalesTicket,
  type ReAfterSalesTicketRow,
  type ReCommissionLedgerRow,
  type ReOrderRow,
  type ReTeamUser
} from "@/api/modules/real-estate";

const props = withDefaults(
  defineProps<{
    section: "finance" | "group";
    selectedProjectId?: number;
    orders: ReOrderRow[];
    ledgers: ReCommissionLedgerRow[];
    tickets: ReAfterSalesTicketRow[];
    teamUsers?: ReTeamUser[];
  }>(),
  {
    teamUsers: () => []
  }
);

const emit = defineEmits<{
  (e: "refreshAll"): void;
}>();

const financeDialogVisible = ref(false);
const enterpriseDialogVisible = ref(false);

const finForm = reactive({
  commissionRatePct: 2.0,
  receiptOrderId: undefined as number | undefined,
  receiptKind: "HOUSING_CASH",
  receiptAmount: undefined as number | undefined,
  voucherNo: "",
  adjustLedgerId: undefined as number | undefined,
  adjustDeltaAmount: undefined as number | undefined,
  adjustReason: "",
  clawbackReason: "",
  expenseAmount: undefined as number | undefined,
  expenseDesc: ""
});

const entForm = reactive({
  orderId: undefined as number | undefined,
  ticketTitle: "",
  ticketId: undefined as number | undefined,
  deedStage: "CERT_APPLIED",
  departedUserId: undefined as number | undefined,
  takeoverUserId: undefined as number | undefined,
  importKind: "OPPORTUNITY",
  importSalutation: "",
  importTitle: "",
  coopOrderId: undefined as number | undefined,
  partnerDeptId: undefined as number | undefined,
  partnerUserId: undefined as number | undefined,
  partnerSplitPct: 40,
  policyKey: "POOL_RECLAIM_DAYS",
  policyJson: "{\"days\":5}",
  batchNo: `B-${new Date().toISOString().slice(0, 7)}`,
  settlementMonth: new Date().toISOString().slice(0, 7),
  oaSubject: ""
});

watch(
  () => props.orders,
  (list) => {
    if (finForm.receiptOrderId && !list.some((o) => o.id === finForm.receiptOrderId)) {
      finForm.receiptOrderId = undefined;
    }
    if (entForm.orderId && !list.some((o) => o.id === entForm.orderId)) {
      entForm.orderId = undefined;
    }
  }
);

async function handleSaveScheme() {
  if (!props.selectedProjectId) {
    ElMessage.warning("请先在顶部或项目页选择具体项目");
    return;
  }
  try {
    await saveReCommissionScheme({
      projectId: props.selectedProjectId,
      schemeName: `标准(${finForm.commissionRatePct}%)分佣方案`,
      commissionRatePct: finForm.commissionRatePct,
      developerSplitPct: 30,
      visitSplitPct: 30,
      closerSplitPct: 40,
      penaltySplitPct: 20
    });
    ElMessage.success("分佣规则方案已保存");
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "保存分佣方案失败");
  }
}

async function handleRecordReceipt() {
  if (!finForm.receiptOrderId) {
    ElMessage.warning("请先选择具体的成交单");
    return;
  }
  if (!finForm.receiptAmount || finForm.receiptAmount <= 0 || !finForm.voucherNo.trim()) {
    ElMessage.warning("请填写有效的实收金额与凭证号");
    return;
  }
  try {
    await recordReReceipt(
      {
        orderId: finForm.receiptOrderId,
        receiptKind: finForm.receiptKind,
        settlementChannel: "CASH",
        amount: finForm.receiptAmount,
        voucherNo: finForm.voucherNo.trim()
      },
      `pc-receipt-${finForm.receiptOrderId}-${Date.now()}`
    );
    ElMessage.success("实收凭证已入账并生成对应分佣明细");
    finForm.voucherNo = "";
    emit("refreshAll");
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "录入实收失败");
  }
}

async function handleClawbackOrder() {
  if (!finForm.receiptOrderId || !finForm.clawbackReason.trim()) {
    ElMessage.warning("请选择需要冲回的成交单并填写冲回原因");
    return;
  }
  try {
    await clawbackReCommissions({
      orderId: finForm.receiptOrderId,
      reason: finForm.clawbackReason.trim(),
      settlementMonth: entForm.settlementMonth
    });
    ElMessage.warning("已按选择成交单生成负数冲回台账");
    finForm.clawbackReason = "";
    emit("refreshAll");
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "冲回失败");
  }
}

async function handleCrossPeriodAdjust() {
  if (!finForm.adjustLedgerId || !finForm.adjustDeltaAmount || !finForm.adjustReason.trim()) {
    ElMessage.warning("请选择原佣金明细并填写调整差额与原因");
    return;
  }
  try {
    await adjustReCommissionCrossPeriod({
      originalLedgerId: finForm.adjustLedgerId,
      deltaAmount: finForm.adjustDeltaAmount,
      settlementMonth: entForm.settlementMonth,
      reason: finForm.adjustReason.trim()
    });
    ElMessage.success("已基于原明细生成跨期差额调佣单");
    finForm.adjustReason = "";
    emit("refreshAll");
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "跨期调佣失败");
  }
}

async function handleSubmitExpense() {
  if (!finForm.expenseAmount || finForm.expenseAmount <= 0 || !finForm.expenseDesc.trim()) {
    ElMessage.warning("请填写直接费用金额与事由说明");
    return;
  }
  try {
    await submitReDirectExpense({
      projectId: props.selectedProjectId,
      expenseCategory: "MARKETING_MATERIAL",
      amount: finForm.expenseAmount,
      description: finForm.expenseDesc.trim()
    });
    ElMessage.success("门店直接费用报销申请已提交");
    finForm.expenseDesc = "";
    emit("refreshAll");
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "费用提交失败");
  }
}

async function handleCreateTicket() {
  if (!entForm.orderId || !entForm.ticketTitle.trim()) {
    ElMessage.warning("请选择关联成交单并填写售后办证事项名称");
    return;
  }
  try {
    await createReAfterSalesTicket({
      orderId: entForm.orderId,
      ticketType: "DEED",
      title: entForm.ticketTitle.trim(),
      deedStage: entForm.deedStage
    });
    ElMessage.success("售后办证工单已创建");
    entForm.ticketTitle = "";
    emit("refreshAll");
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "创建售后单失败");
  }
}

async function handleAdvanceDeedStage() {
  if (!entForm.ticketId) {
    ElMessage.warning("请选择要推进的售后工单");
    return;
  }
  try {
    await updateReAfterSalesTicket(entForm.ticketId, {
      deedStage: "CERT_ISSUED",
      ticketStatus: "IN_PROGRESS",
      resolutionNote: "产证已办理核发，待客户签领"
    });
    ElMessage.success("工单办证节点已推进至【已出证】");
    emit("refreshAll");
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "推进办证失败");
  }
}

async function handleReassignDeparted() {
  if (!entForm.departedUserId || !entForm.takeoverUserId || entForm.departedUserId === entForm.takeoverUserId) {
    ElMessage.warning("请选择不同的离职原经办人与接手同事");
    return;
  }
  try {
    const count = await reassignReDepartedTickets(entForm.departedUserId, entForm.takeoverUserId);
    ElMessage.success(`已完成离职在途售后工单交接：共 ${count} 单`);
    emit("refreshAll");
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "离职交接失败");
  }
}

async function handleLegacyImport(previewOnly: boolean) {
  if (!entForm.importSalutation.trim()) {
    ElMessage.warning("请填写历史存量客户称呼");
    return;
  }
  try {
    const res = await importReLegacyData({
      importKind: entForm.importKind,
      previewOnly,
      rows: [
        {
          customerSalutation: entForm.importSalutation.trim(),
          opportunityTitle: entForm.importTitle.trim() || undefined
        }
      ]
    });
    ElMessage.success(previewOnly ? `预检通过 ${res.successCount} 条` : `历史存量已迁入 ${res.successCount} 条`);
    if (!previewOnly) {
      entForm.importSalutation = "";
      entForm.importTitle = "";
    }
    emit("refreshAll");
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "存量迁入失败");
  }
}

async function handleCreateCoop() {
  const matchedOrder = props.orders.find((o) => o.id === entForm.coopOrderId);
  if (!matchedOrder || !entForm.partnerDeptId || !entForm.partnerUserId) {
    ElMessage.warning("请选择联卖成交单、协作门店部门与协作成员");
    return;
  }
  try {
    const coop = await createReCrossStoreCoop({
      opportunityId: matchedOrder.opportunityId,
      orderId: matchedOrder.id,
      partnerDeptId: entForm.partnerDeptId,
      partnerUserId: entForm.partnerUserId,
      partnerSplitPct: entForm.partnerSplitPct
    });
    await decideReCrossStoreCoop(coop.id, "ACCEPT", "确认跨店联卖协作");
    ElMessage.success("跨店联卖协作已登记确认");
    emit("refreshAll");
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "跨店联卖设置失败");
  }
}

async function handleSavePolicyAndBatch() {
  try {
    await saveReGroupPolicy({
      scopeLevel: "HEADQUARTERS",
      policyKey: entForm.policyKey,
      policyJson: entForm.policyJson
    });
    await generateReLegalEntityBatches(entForm.batchNo, entForm.settlementMonth);
    ElMessage.success(`已保存集团政策并生成 ${entForm.settlementMonth} 多法人结账批次`);
    emit("refreshAll");
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "集团结算处理失败");
  }
}

async function handleSubmitStoreOa() {
  if (!entForm.oaSubject.trim()) {
    ElMessage.warning("请填写门店 OA 用印或审批事项名称");
    return;
  }
  try {
    await submitReStoreOaItem({ oaKind: "SEAL", title: entForm.oaSubject.trim(), amount: 0 });
    ElMessage.success("门店 OA 审批已发起");
    entForm.oaSubject = "";
    emit("refreshAll");
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "门店 OA 发起失败");
  }
}
</script>

<template>
  <div class="re-ops-bar">
    <template v-if="section === 'finance'">
      <el-button type="primary" size="small" @click="financeDialogVisible = true">财务结算 / 实收与调佣</el-button>
    </template>
    <template v-else-if="section === 'group'">
      <el-button type="primary" size="small" @click="enterpriseDialogVisible = true">售后办证 / 离职交接 / 集团管理</el-button>
    </template>

    <el-dialog v-model="financeDialogVisible" title="财务结算、实收分佣与费用" width="680px" align-center>
      <el-form label-width="132px">
        <el-divider content-position="left">1. 项目分佣规则与实收分佣</el-divider>
        <el-form-item label="项目提成比例(%)">
          <div class="re-flex-inline">
            <el-input-number v-model="finForm.commissionRatePct" :min="0.1" :max="20" :step="0.5" />
            <el-button @click="handleSaveScheme">保存分佣规则</el-button>
          </div>
        </el-form-item>
        <el-form-item label="选择成交单">
          <el-select v-model="finForm.receiptOrderId" placeholder="请选择具体成交单" style="width: 100%">
            <el-option
              v-for="o in orders"
              :key="o.id"
              :label="`${o.orderNo} · ${o.orderStatus} · ${formatExactMoney(o.agreedTotalPrice)}`"
              :value="o.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="收款类型与凭证号">
          <div class="re-flex-inline">
            <el-select v-model="finForm.receiptKind" style="width: 170px">
              <el-option label="自营房款实收" value="HOUSING_CASH" />
              <el-option label="代理服务费实收" value="AGENCY_SERVICE_FEE" />
            </el-select>
            <el-input v-model="finForm.voucherNo" placeholder="凭证号/流水号（必填）" style="flex: 1" />
          </div>
        </el-form-item>
        <el-form-item label="实收金额(元)">
          <ReMoneyInput
            v-model="finForm.receiptAmount"
            :min="1"
            placeholder="精确到元"
            :steps="[{ label: '+1万', deltaYuan: 10000 }, { label: '+5万', deltaYuan: 50000 }, { label: '+20万', deltaYuan: 200000 }]"
          />
        </el-form-item>
        <el-form-item>
          <el-button type="primary" @click="handleRecordReceipt">确认实收并算佣</el-button>
        </el-form-item>

        <el-divider content-position="left">2. 退房冲回与跨期差额调整</el-divider>
        <el-form-item label="退房冲回说明">
          <div class="re-flex-inline">
            <el-input v-model="finForm.clawbackReason" placeholder="填写冲回依据（如：客户退房退款）" style="flex: 1" />
            <el-button type="danger" @click="handleClawbackOrder">执行退房冲回</el-button>
          </div>
        </el-form-item>
        <el-form-item label="跨期调整原明细">
          <el-select v-model="finForm.adjustLedgerId" placeholder="选择被调整的原佣金台账" style="width: 100%">
            <el-option
              v-for="l in ledgers"
              :key="l.id"
              :label="`#${l.id} 订单${l.orderId} · ${l.contributionRole} · ${formatExactMoney(l.commissionAmount)}`"
              :value="l.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="调账差额与依据">
          <div class="re-flex-inline">
            <el-input-number v-model="finForm.adjustDeltaAmount" :step="100" placeholder="正数补发/负数扣减" />
            <el-input v-model="finForm.adjustReason" placeholder="跨期调整依据（如：面积补差）" style="flex: 1" />
            <el-button :disabled="!finForm.adjustLedgerId" @click="handleCrossPeriodAdjust">提交跨期调整</el-button>
          </div>
        </el-form-item>

        <el-divider content-position="left">3. 门店直接费用</el-divider>
        <el-form-item label="费用金额(元)">
          <ReMoneyInput v-model="finForm.expenseAmount" :min="1" :precision="2" placeholder="精确到元" />
        </el-form-item>
        <el-form-item label="费用说明">
          <div class="re-flex-inline">
            <el-input v-model="finForm.expenseDesc" placeholder="填写具体报销事由" style="flex: 1" />
            <el-button type="warning" @click="handleSubmitExpense">提交费用申请</el-button>
          </div>
        </el-form-item>
      </el-form>
    </el-dialog>

    <el-dialog v-model="enterpriseDialogVisible" title="售后服务、离职交接与集团管控" width="680px" align-center>
      <el-form label-width="132px">
        <el-divider content-position="left">1. 售后办证工单</el-divider>
        <el-form-item label="新建办证工单">
          <div class="re-flex-inline">
            <el-select v-model="entForm.orderId" placeholder="选择成交单" style="width: 210px">
              <el-option v-for="o in orders" :key="o.id" :label="`${o.orderNo} (${o.orderStatus})`" :value="o.id" />
            </el-select>
            <el-input v-model="entForm.ticketTitle" placeholder="办证或交付跟踪事项" style="flex: 1" />
            <el-button type="primary" @click="handleCreateTicket">建工单</el-button>
          </div>
        </el-form-item>
        <el-form-item label="推进出证进度">
          <div class="re-flex-inline">
            <el-select v-model="entForm.ticketId" placeholder="选择在办售后工单" style="flex: 1">
              <el-option v-for="t in tickets" :key="t.id" :label="`#${t.id} ${t.title} (${t.deedStage || t.ticketStatus})`" :value="t.id" />
            </el-select>
            <el-button type="success" :disabled="!entForm.ticketId" @click="handleAdvanceDeedStage">推进至已出证</el-button>
          </div>
        </el-form-item>

        <el-divider content-position="left">2. 离职售后交接与门店 OA</el-divider>
        <el-form-item label="离职批量交接">
          <div class="re-flex-inline">
            <el-select v-if="teamUsers.length > 0" v-model="entForm.departedUserId" placeholder="原经办人" style="width: 170px">
              <el-option v-for="u in teamUsers" :key="u.id" :label="u.nickname || u.username" :value="u.id" />
            </el-select>
            <el-input-number v-else v-model="entForm.departedUserId" :min="1" placeholder="原经办人ID" />
            <el-select v-if="teamUsers.length > 0" v-model="entForm.takeoverUserId" placeholder="接手人" style="width: 170px">
              <el-option v-for="u in teamUsers" :key="u.id" :label="u.nickname || u.username" :value="u.id" />
            </el-select>
            <el-input-number v-else v-model="entForm.takeoverUserId" :min="1" placeholder="接手人ID" />
            <el-button @click="handleReassignDeparted">批量交接</el-button>
          </div>
        </el-form-item>
        <el-form-item label="门店用印/OA">
          <div class="re-flex-inline">
            <el-input v-model="entForm.oaSubject" placeholder="如：签约补充协议用印申请" style="flex: 1" />
            <el-button @click="handleSubmitStoreOa">发起门店 OA</el-button>
          </div>
        </el-form-item>

        <el-divider content-position="left">3. 历史存量迁入与集团设置</el-divider>
        <el-form-item label="迁入客户档案">
          <div class="re-flex-inline">
            <el-input v-model="entForm.importSalutation" placeholder="客户称呼（必填）" style="width: 150px" />
            <el-input v-model="entForm.importTitle" placeholder="需求标题" style="flex: 1" />
            <el-button @click="handleLegacyImport(true)">预检</el-button>
            <el-button type="primary" @click="handleLegacyImport(false)">迁入落库</el-button>
          </div>
        </el-form-item>
        <el-form-item label="跨店联卖分配">
          <div class="re-flex-inline">
            <el-select v-model="entForm.coopOrderId" placeholder="联卖成交单" style="width: 180px">
              <el-option v-for="o in orders" :key="o.id" :label="o.orderNo" :value="o.id" />
            </el-select>
            <el-input-number v-model="entForm.partnerDeptId" :min="1" placeholder="协作部门ID" />
            <el-input-number v-model="entForm.partnerUserId" :min="1" placeholder="协作成员ID" />
            <el-input-number v-model="entForm.partnerSplitPct" :min="1" :max="99" />
            <el-button @click="handleCreateCoop">确认联卖</el-button>
          </div>
        </el-form-item>
        <el-form-item label="多法人结账批次">
          <div class="re-flex-inline">
            <el-input v-model="entForm.settlementMonth" placeholder="YYYY-MM" style="width: 130px" />
            <el-input v-model="entForm.policyJson" style="flex: 1" />
            <el-button type="warning" @click="handleSavePolicyAndBatch">保存政策并生成结账批</el-button>
          </div>
        </el-form-item>
      </el-form>
    </el-dialog>
  </div>
</template>

<style scoped>
.re-ops-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}

.re-flex-inline {
  display: flex;
  gap: 8px;
  align-items: center;
  width: 100%;
  flex-wrap: wrap;
}
</style>
