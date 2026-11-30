<script setup lang="ts">
import { reactive, ref } from "vue";
import { ElMessage,ElMessageBox } from "element-plus";
import { formatExactMoney } from "@/utils/re-money";
import ReMoneyInput from "./ReMoneyInput.vue";
import {
  adjudicateReFiling,
  approveReQuote,
  changeReUnitStatus,
  confirmReAgencyHold,
  confirmReSigning,
  createReQuote,
  decideReSwap,
  handleReOrderBreach,
  initiateReSwap,
  modifyReOrder,
  publishReLotteryBatch,
  registerReLotteryChip,
  reportReUnitConflict,
  selectReLotteryUnit,
  submitReFiling,
  subscribeReOrder,
  updateReMortgageStage,
  upsertReProjectUnits,
  verifyReFiling,
  type ReOpportunitySummary,
  type ReOrderRow,
  type ReUnitHoldRow,
  type ReUnitRow
} from "@/api/modules/real-estate";

const props = defineProps<{
  selectedProjectId?: number;
  defaultOpportunityId?: number;
  opportunities: ReOpportunitySummary[];
  units: ReUnitRow[];
  holds: ReUnitHoldRow[];
  orders: ReOrderRow[];
}>();

const emit = defineEmits<{
  (e: "refreshProjects"): void;
  (e: "refreshTrade"): void;
}>();

const unitDialogVisible = ref(false);
const unitForm = reactive({
  buildingCode: "6#",
  unitNo: "1",
  floorNo: 12,
  roomNo: "1201",
  layoutText: "3室2厅2卫",
  areaSqm: 118,
  totalPrice: 3200000,
  filedPrice: 3400000,
  maxDiscountPct: 5
});

const filingDialogVisible = ref(false);
const filingForm = reactive({
  opportunityId: undefined as number | undefined,
  maskedMobile: "138****8888",
  expectedVisitAt: new Date(Date.now() + 3600 * 1000).toISOString().slice(0, 19),
  lastFilingId: undefined as number | undefined,
  lastVerifyCode: "",
  nonPhoneArrival: false,
  adjudicateBasis: "首访与保护期均有效"
});

const quoteDialogVisible = ref(false);
const quoteForm = reactive({
  opportunityId: undefined as number | undefined,
  unitId: undefined as number | undefined,
  discountAmount: 50000,
  storeSubsidyCost: 0,
  costBearer: "DEVELOPER",
  createdQuoteId: undefined as number | undefined
});

const subscribeDialogVisible = ref(false);
const subscribeForm = reactive({
  opportunityId: undefined as number | undefined,
  unitId: undefined as number | undefined,
  quoteId: undefined as number | undefined,
  paymentMethod: "COMMERCIAL_LOAN",
  buyerName: ""
});

const lotteryDialogVisible = ref(false);
const lotteryForm = reactive({
  batchCode: "2026-BATCH-01",
  chipNo: "C-001",
  intentLayout: "3室2厅",
  earnestAmount: 50000,
  chips: [] as any[],
  selectedUnitId: undefined as number | undefined
});

const selectedActionUnitId = ref<number | undefined>(undefined);
const selectedActionOrderId = ref<number | undefined>(undefined);
const swapTargetUnitId = ref<number | undefined>(undefined);
const swapOrderId = ref<number | undefined>(undefined);
const swapDialogVisible = ref(false);

async function handleUpsertUnit(previewOnly: boolean) {
  if (!props.selectedProjectId) {
    ElMessage.warning("请先选择在售项目");
    return;
  }
  try {
    const res = await upsertReProjectUnits(props.selectedProjectId, {
      previewOnly,
      units: [{ ...unitForm, unitStatus: "AVAILABLE" }]
    });
    ElMessage.success(previewOnly
      ? `预检通过：新增 ${res.insertCount} 套，更新 ${res.updateCount} 套`
      : "房源台账已发布上线");
    if (!previewOnly) {
      unitDialogVisible.value = false;
      emit("refreshProjects");
    }
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "房源操作失败");
  }
}

async function handlePauseUnit(unitId: number, paused: boolean) {
  try {
    await changeReUnitStatus(unitId, paused ? "PAUSED" : "AVAILABLE", paused ? "案场调整停售" : "恢复在售");
    ElMessage.success(paused ? "房源已停售并向关联顾问派发改约代办" : "房源已恢复可售");
    emit("refreshProjects");
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "修改房态失败");
  }
}

async function handleReportConflict(unitId: number) {
  try {
    await reportReUnitConflict(unitId, "EXTERNAL_SOLD", "开发商外网已认购冲突");
    ElMessage.warning("已标记外联冲突：冻结转认购并阻断签约");
    emit("refreshProjects");
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "冲突登记失败");
  }
}

async function handleSubmitFiling() {
  const oppId = filingForm.opportunityId || props.defaultOpportunityId;
  if (!props.selectedProjectId || !oppId) {
    ElMessage.warning("请选择项目与购房机会");
    return;
  }
  try {
    const res = await submitReFiling({
      opportunityId: oppId,
      projectId: props.selectedProjectId,
      maskedMobile: filingForm.maskedMobile,
      expectedVisitAt: filingForm.expectedVisitAt
    });
    filingForm.lastFilingId = res.id;
    filingForm.lastVerifyCode = res.verificationCode;
    ElMessage.success(`报备已提交 #${res.id}，核销码 ${res.verificationCode}`);
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "报备提交失败");
  }
}

async function handleVerifyFiling() {
  if (!filingForm.lastFilingId) return;
  try {
    const res = await verifyReFiling(filingForm.lastFilingId, {
      verificationCode: filingForm.nonPhoneArrival ? undefined : filingForm.lastVerifyCode,
      nonPhoneArrival: filingForm.nonPhoneArrival
    });
    ElMessage.success(`报备核销状态：${res.filingStatus}`);
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "报备核销失败");
  }
}

async function handleAdjudicateFiling(status: string) {
  if (!filingForm.lastFilingId) return;
  try {
    await adjudicateReFiling(filingForm.lastFilingId, status, filingForm.adjudicateBasis);
    ElMessage.success(`撞单裁决已完成：${status}`);
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "裁决失败");
  }
}

async function handleConfirmAgencyHold(holdId: number, approved: boolean) {
  try {
    await confirmReAgencyHold(holdId, approved, approved ? "案场盖章确认锁定" : "案场拒锁释放");
    ElMessage.success(approved ? "代理锁房已确认" : "代理锁房已驳回");
    emit("refreshTrade");
    emit("refreshProjects");
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "回执操作失败");
  }
}

async function handleCreateQuote() {
  const oppId = quoteForm.opportunityId || props.defaultOpportunityId;
  const unitId = quoteForm.unitId;
  if (!oppId || !unitId) {
    ElMessage.warning("请明确选择客户机会与目标房源");
    return;
  }
  try {
    const q = await createReQuote({
      opportunityId: oppId,
      unitId,
      discountAmount: quoteForm.discountAmount,
      storeSubsidyCost: quoteForm.storeSubsidyCost,
      costBearer: quoteForm.costBearer
    });
    quoteForm.createdQuoteId = q.id;
    subscribeForm.quoteId = q.id;
    subscribeForm.unitId = unitId;
    subscribeForm.opportunityId = oppId;
    ElMessage.success(`报价单 #${q.id} 已生成（状态：${q.approvalStatus}，折后 ${formatExactMoney(q.payableTotalPrice)}）`);
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "报价校验未通过");
  }
}

async function handleApproveQuote(approved: boolean) {
  if (!quoteForm.createdQuoteId) return;
  try {
    const q = await approveReQuote(quoteForm.createdQuoteId, approved);
    ElMessage.success(`报价单 #${q.id} 已更新为 ${q.approvalStatus}`);
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "审批报价失败");
  }
}

async function handleSubscribeOrder() {
  const oppId = subscribeForm.opportunityId || props.defaultOpportunityId;
  const unitId = subscribeForm.unitId;
  if (!oppId || !unitId || !subscribeForm.quoteId || !subscribeForm.buyerName.trim()) {
    ElMessage.warning("请选择客户机会、房源、获批报价单并填写买受人姓名");
    return;
  }
  try {
    const ord = await subscribeReOrder({
      opportunityId: oppId,
      unitId,
      quoteId: subscribeForm.quoteId,
      paymentMethod: subscribeForm.paymentMethod,
      buyerInfoJson: JSON.stringify([{ name: subscribeForm.buyerName.trim(), role: "PRIMARY" }])
    });
    subscribeDialogVisible.value = false;
    ElMessage.success(`认购单 ${ord.orderNo} 创建成功，已生成分期应收计划`);
    emit("refreshTrade");
    emit("refreshProjects");
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "发起认购失败");
  }
}

async function handleConfirmSign(orderId: number) {
  try {
    const ord = await confirmReSigning(orderId);
    ElMessage.success(`成交单 ${ord.orderNo} 已确认签约并同步 CRM 合同`);
    emit("refreshTrade");
    emit("refreshProjects");
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "签约失败");
  }
}

function openSwapDialog(orderId: number) {
  swapOrderId.value = orderId;
  swapDialogVisible.value = true;
}

async function handleInitiateSwap() {
  if (!swapOrderId.value || !swapTargetUnitId.value) return;
  try {
    await initiateReSwap(swapOrderId.value, swapTargetUnitId.value);
    ElMessage.success("二阶段换房已锁定目标新房，原房保留占用，待审批");
    emit("refreshTrade");
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "发起换房失败");
  }
}

async function handleDecideSwap(approved: boolean) {
  if (!swapOrderId.value) return;
  try {
    await decideReSwap(swapOrderId.value, approved, approved ? "同意换房" : "驳回释放目标新房");
    swapDialogVisible.value = false;
    ElMessage.success(approved ? "换房通过：已切至新房并释放旧房" : "换房驳回：已释放新房，原成交保持");
    emit("refreshTrade");
    emit("refreshProjects");
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "换房审批失败");
  }
}

async function handleAdvanceMortgage(orderId: number, stage: string) {
  try {
    await updateReMortgageStage(orderId, stage);
    ElMessage.success(`按揭节点已更新：${stage}`);
    emit("refreshTrade");
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "更新按揭失败");
  }
}

async function handleModifyPayment(orderId: number) {
  try {
    const {value:reason}=await ElMessageBox.prompt("填写申请改用一次性全款的原因","变更付款方案",{inputValidator:v=>Boolean(v?.trim())});
    await modifyReOrder(orderId, { paymentMethod: "ALL_CASH",reason });
    ElMessage.success("已提交变更，等待复核");
    emit("refreshTrade");
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "变更付款方式失败");
  }
}

async function handleBreachCancel(orderId: number) {
  try {
    await handleReOrderBreach(orderId, "RELEASE_UNIT", "超期未签退房释放");
    ElMessage.warning("已办理退房违约释放");
    emit("refreshTrade");
    emit("refreshProjects");
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "违约处置失败");
  }
}

async function handleRegisterLottery() {
  const oppId = props.defaultOpportunityId;
  if (!props.selectedProjectId || !oppId) {
    ElMessage.warning("请先选择项目与机会");
    return;
  }
  try {
    const chip = await registerReLotteryChip({
      projectId: props.selectedProjectId,
      batchCode: lotteryForm.batchCode,
      opportunityId: oppId,
      chipNo: lotteryForm.chipNo,
      intentLayout: lotteryForm.intentLayout,
      earnestAmount: lotteryForm.earnestAmount
    });
    lotteryForm.chips = [chip, ...lotteryForm.chips];
    ElMessage.success(`认筹号 ${chip.chipNo} 登记成功（不占用房源库存）`);
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "认筹登记失败");
  }
}

async function handlePublishLottery() {
  if (!props.selectedProjectId) return;
  try {
    lotteryForm.chips = await publishReLotteryBatch(props.selectedProjectId, lotteryForm.batchCode);
    ElMessage.success("开盘摇号顺位已生成并固化快照哈希");
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "发布摇号顺位失败");
  }
}

async function handleLotterySelect(chipId: number) {
  const targetUnit = lotteryForm.selectedUnitId;
  if (!targetUnit) {
    ElMessage.warning("请先选择要锁定的在售房源");
    return;
  }
  try {
    await selectReLotteryUnit(chipId, targetUnit);
    ElMessage.success("集中开盘选房锁定成功");
    emit("refreshProjects");
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "开盘选房失败");
  }
}
</script>

<template>
  <div class="re-ops-bar">
    <el-button size="small" type="primary" @click="unitDialogVisible = true">新增/批量导入房源</el-button>
    <el-button size="small" @click="filingDialogVisible = true">报备/核销与撞单裁决</el-button>
    <el-button size="small" @click="quoteDialogVisible = true">报价与折扣审批</el-button>
    <el-button size="small" type="success" @click="subscribeDialogVisible = true">发起认购成交单</el-button>
    <el-button size="small" type="warning" @click="lotteryDialogVisible = true">认筹排号与开盘选房</el-button>

    <el-select v-if="units.length > 0" v-model="selectedActionUnitId" size="small" placeholder="选择管控房源" style="width: 155px">
      <el-option v-for="u in units" :key="u.id" :label="`${u.unitLabel} (${u.unitStatus})`" :value="u.id" />
    </el-select>
    <el-dropdown v-if="selectedActionUnitId" trigger="click">
      <el-button size="small">房态管控操作</el-button>
      <template #dropdown>
        <el-dropdown-menu>
          <el-dropdown-item @click="handlePauseUnit(selectedActionUnitId!, true)">暂停售（派改约待办）</el-dropdown-item>
          <el-dropdown-item @click="handlePauseUnit(selectedActionUnitId!, false)">恢复在售</el-dropdown-item>
          <el-dropdown-item @click="handleReportConflict(selectedActionUnitId!)">登记外联状态冲突</el-dropdown-item>
        </el-dropdown-menu>
      </template>
    </el-dropdown>

    <el-dropdown v-if="holds.some(h => h.requestStatus === 'PENDING_CONFIRMATION')" trigger="click">
      <el-button size="small" type="warning">代理锁房回执确认</el-button>
      <template #dropdown>
        <el-dropdown-menu>
          <el-dropdown-item
            v-for="h in holds.filter(x => x.requestStatus === 'PENDING_CONFIRMATION')"
            :key="h.id"
            @click="handleConfirmAgencyHold(h.id, true)"
          >
            确认锁定单 #{{ h.id }}（房源 {{ h.unitId }}）
          </el-dropdown-item>
        </el-dropdown-menu>
      </template>
    </el-dropdown>

    <el-select v-if="orders.length > 0" v-model="selectedActionOrderId" size="small" placeholder="选择待办成交单" style="width: 185px">
      <el-option v-for="o in orders" :key="o.id" :label="`${o.orderNo} (${o.orderStatus})`" :value="o.id" />
    </el-select>
    <el-dropdown v-if="selectedActionOrderId" trigger="click">
      <el-button size="small" type="primary">所选成交单办理</el-button>
      <template #dropdown>
        <el-dropdown-menu>
          <el-dropdown-item @click="handleConfirmSign(selectedActionOrderId!)">确认签约并同步CRM</el-dropdown-item>
          <el-dropdown-item @click="openSwapDialog(selectedActionOrderId!)">二阶段换房发起/审批</el-dropdown-item>
          <el-dropdown-item @click="handleModifyPayment(selectedActionOrderId!)">改一次性付款重算计划</el-dropdown-item>
          <el-dropdown-item @click="handleAdvanceMortgage(selectedActionOrderId!, 'BANK_APPROVED')">按揭推进：银行批贷</el-dropdown-item>
          <el-dropdown-item @click="handleAdvanceMortgage(selectedActionOrderId!, 'BANK_DISBURSED')">按揭推进：银行放款</el-dropdown-item>
          <el-dropdown-item @click="handleBreachCancel(selectedActionOrderId!)">违约退房释放房源</el-dropdown-item>
        </el-dropdown-menu>
      </template>
    </el-dropdown>

    <el-dialog v-model="unitDialogVisible" title="房源一房一价录入与预览" width="640px" align-center>
      <el-form label-width="126px">
        <el-form-item label="楼栋 / 单元 / 房号">
          <div class="re-flex-gap">
            <el-input v-model="unitForm.buildingCode" placeholder="楼栋 6#" />
            <el-input v-model="unitForm.unitNo" placeholder="单元 1" />
            <el-input v-model="unitForm.roomNo" placeholder="房号 1201" />
          </div>
        </el-form-item>
        <el-form-item label="户型 / 面积(㎡)">
          <div class="re-flex-gap">
            <el-input v-model="unitForm.layoutText" />
            <el-input-number v-model="unitForm.areaSqm" :min="10" />
          </div>
        </el-form-item>
        <el-form-item label="在售总价(元)">
          <ReMoneyInput v-model="unitForm.totalPrice" :min="1" placeholder="精确到元" />
        </el-form-item>
        <el-form-item label="备案总价(元)">
          <ReMoneyInput v-model="unitForm.filedPrice" :min="1" placeholder="精确到元" />
        </el-form-item>
        <el-form-item label="最大折扣(%)">
          <el-input-number v-model="unitForm.maxDiscountPct" :min="0" :max="50" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="handleUpsertUnit(true)">预检差异</el-button>
        <el-button type="primary" @click="handleUpsertUnit(false)">正式发布上线</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="filingDialogVisible" title="案场报备、核销与撞单裁决" width="580px" align-center>
      <el-form label-width="116px">
        <el-form-item label="关联机会">
          <el-select v-model="filingForm.opportunityId" placeholder="默认首个机会" style="width: 100%">
            <el-option v-for="o in opportunities" :key="o.id" :label="`${o.opportunityCode} · ${o.title}`" :value="o.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="脱敏手机号">
          <el-input v-model="filingForm.maskedMobile" />
        </el-form-item>
        <el-form-item label="无电话到访">
          <el-switch v-model="filingForm.nonPhoneArrival" />
        </el-form-item>
        <el-form-item label="裁决依据">
          <el-input v-model="filingForm.adjudicateBasis" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button type="primary" @click="handleSubmitFiling">1.提交报备</el-button>
        <el-button :disabled="!filingForm.lastFilingId" @click="handleVerifyFiling">2.现场核销</el-button>
        <el-button type="success" :disabled="!filingForm.lastFilingId" @click="handleAdjudicateFiling('VERIFIED')">
          3.判有效归属
        </el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="quoteDialogVisible" title="报价与折扣审批" width="600px" align-center>
      <el-form label-width="124px">
        <el-form-item label="房源">
          <el-select v-model="quoteForm.unitId" placeholder="默认当前首套" style="width: 100%">
            <el-option v-for="u in units" :key="u.id" :label="`${u.unitLabel} (${formatExactMoney(u.totalPrice)})`" :value="u.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="优惠折扣额(元)">
          <ReMoneyInput
            v-model="quoteForm.discountAmount"
            :min="1"
            :steps="[{ label: '+1千', deltaYuan: 1000 }, { label: '+1万', deltaYuan: 10000 }, { label: '+5万', deltaYuan: 50000 }]"
          />
        </el-form-item>
        <el-form-item label="门店补贴(元)">
          <ReMoneyInput
            v-model="quoteForm.storeSubsidyCost"
            :min="0"
            :steps="[{ label: '+500', deltaYuan: 500 }, { label: '+2千', deltaYuan: 2000 }, { label: '+1万', deltaYuan: 10000 }]"
          />
        </el-form-item>
        <el-form-item label="补贴承担方">
          <el-select v-model="quoteForm.costBearer" style="width: 100%">
            <el-option label="开发商承担" value="DEVELOPER" />
            <el-option label="门店直补" value="STORE" />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button type="primary" @click="handleCreateQuote">生成报价单</el-button>
        <el-button type="success" :disabled="!quoteForm.createdQuoteId" @click="handleApproveQuote(true)">经理批价通过</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="subscribeDialogVisible" title="发起认购成交单" width="540px" align-center>
      <el-form label-width="116px">
        <el-form-item label="报价单 ID" required>
          <el-input-number v-model="subscribeForm.quoteId" :min="1" />
        </el-form-item>
        <el-form-item label="付款方式">
          <el-select v-model="subscribeForm.paymentMethod" style="width: 100%">
            <el-option label="商业按揭" value="COMMERCIAL_LOAN" />
            <el-option label="公积金/组合贷" value="COMBINED_LOAN" />
            <el-option label="一次性全款" value="ALL_CASH" />
          </el-select>
        </el-form-item>
        <el-form-item label="买受人姓名">
          <el-input v-model="subscribeForm.buyerName" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="subscribeDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="handleSubscribeOrder">确认发起认购</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="swapDialogVisible" title="二阶段换房操作" width="520px" align-center>
      <el-form label-width="110px">
        <el-form-item label="目标新房">
          <el-select v-model="swapTargetUnitId" style="width: 100%">
            <el-option
              v-for="u in units.filter(x => x.unitStatus === 'AVAILABLE')"
              :key="u.id"
              :label="`${u.unitLabel} · ${formatExactMoney(u.totalPrice)}`"
              :value="u.id"
            />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button type="primary" @click="handleInitiateSwap">1.锁新房保旧房</el-button>
        <el-button type="success" @click="handleDecideSwap(true)">2.审批通过换入</el-button>
        <el-button type="danger" @click="handleDecideSwap(false)">2.驳回释放新房</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="lotteryDialogVisible" title="认筹排号与集中开盘选房" width="700px" align-center>
      <div class="re-flex-gap" style="margin-bottom: 12px">
        <el-input v-model="lotteryForm.batchCode" placeholder="开盘批次" />
        <el-input v-model="lotteryForm.chipNo" placeholder="筹号" />
        <el-select v-model="lotteryForm.selectedUnitId" placeholder="选定目标房源" style="min-width: 190px">
          <el-option
            v-for="u in units.filter((x) => x.unitStatus === 'AVAILABLE')"
            :key="u.id"
            :label="`${u.unitLabel} · ${formatExactMoney(u.totalPrice)}`"
            :value="u.id"
          />
        </el-select>
        <el-button type="primary" @click="handleRegisterLottery">认筹领号</el-button>
        <el-button type="warning" @click="handlePublishLottery">发布摇号顺位</el-button>
      </div>
      <el-table :data="lotteryForm.chips" size="small" border>
        <el-table-column prop="chipNo" label="筹号" width="90" />
        <el-table-column prop="lotteryRank" label="顺位" width="70" />
        <el-table-column prop="selectionStatus" label="状态" width="110" />
        <el-table-column label="开盘选房" min-width="150">
          <template #default="{ row }">
            <el-button size="small" type="success" :disabled="!lotteryForm.selectedUnitId" @click="handleLotterySelect(row.id)">
              限时锁定所选房源
            </el-button>
          </template>
        </el-table-column>
      </el-table>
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

.re-flex-gap {
  display: flex;
  gap: 8px;
  width: 100%;
}
</style>
