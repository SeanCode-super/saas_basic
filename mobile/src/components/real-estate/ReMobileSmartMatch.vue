<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from "vue";
import {
  calculateFullPurchasePlan,
  defaultDeedTaxRatePct,
  type LoanType,
  type RepaymentMethod
} from "../../../../shared/real-estate/purchase-cost";
import { reGet, rePost } from "../../utils/re-queues";
import { request } from "../../utils/request";
import { hasReAction } from "../../utils/re-navigation";

const props = defineProps<{ mode: "needs" | "compare" | "waitlist" }>();

const loading = ref(false);
const error = ref("");
const opportunities = ref<any[]>([]);
const selectedOppId = ref<number | undefined>(undefined);
const selectedOppLabel = computed(() => {
  const o = opportunities.value.find((x) => x.id === selectedOppId.value);
  return o ? `${o.title} (${o.opportunityCode})` : "点击选择客户";
});

// ==================== 1. 客户购房需求 ====================
const detail = ref<any>(null);
const situation = ref<any>(null);
const hardForm = reactive({ title: "", budgetMin: "", budgetMax: "", nextAction: "" });
const prefForm = reactive({ category: "LAYOUT", priority: "HARD", content: "" });
const PREF_CATS = ["LAYOUT", "LOCATION", "AREA_FLOOR", "SCHOOL_FACILITY", "DELIVERY_DECO", "COMMUTE_PARKING"];
const PREF_CAT_LABELS = ["户型/居室", "区域/板块", "面积/楼层", "学区/配套", "交付/装修", "通勤/车位"];

// ==================== 2. 房源对比与费用测算 ====================
const compareTab = ref<"units" | "quotes">("units");
const matchedUnits = ref<any[]>([]);
const pickedUnitIds = ref<number[]>([]);
const quotes = ref<any[]>([]);
const quoteA = ref<number | undefined>(undefined);
const quoteB = ref<number | undefined>(undefined);
const quoteDiff = ref<any>(null);

const calc = reactive({
  loanType: "COMMERCIAL" as LoanType,
  repaymentMethod: "EQUAL_INSTALLMENT" as RepaymentMethod,
  downPct: "30",
  years: "30",
  commRate: "3.35",
  provRate: "2.85",
  provAmount: "600000",
  firstHome: true,
  maintPerSqm: "100"
});

const LOAN_TYPES: LoanType[] = ["COMMERCIAL", "PROVIDENT", "MIXED"];
const LOAN_LABELS = ["纯商贷", "纯公积金", "组合贷"];
const REPAY_TYPES: RepaymentMethod[] = ["EQUAL_INSTALLMENT", "EQUAL_PRINCIPAL"];
const REPAY_LABELS = ["等额本息", "等额本金"];

const comparedUnits = computed(() =>
  pickedUnitIds.value.length > 0
    ? matchedUnits.value.filter((c) => pickedUnitIds.value.includes(c.unit.id))
    : matchedUnits.value.slice(0, 2)
);

function togglePickUnit(id: number) {
  if (pickedUnitIds.value.includes(id)) {
    pickedUnitIds.value = pickedUnitIds.value.filter((x) => x !== id);
  } else if (pickedUnitIds.value.length < 4) {
    pickedUnitIds.value = [...pickedUnitIds.value, id];
  } else {
    uni.showToast({ title: "最多同时对比 4 套房源", icon: "none" });
  }
}

function planFor(item: any) {
  const price = Number(item?.unit?.totalPrice || 0);
  const area = Number(item?.unit?.areaSqm || 0);
  return calculateFullPurchasePlan({
    totalPrice: price,
    areaSqm: area,
    downPaymentPercent: Number(calc.downPct) || 30,
    years: Math.max(1, Math.round(Number(calc.years) || 30)),
    loanType: calc.loanType,
    repaymentMethod: calc.repaymentMethod,
    commercialRatePct: Number(calc.commRate) || 3.35,
    providentRatePct: Number(calc.provRate) || 2.85,
    providentLoanAmount: Number(calc.provAmount) || 0,
    deedTaxRatePct: defaultDeedTaxRatePct(area, calc.firstHome),
    maintenanceFundPerSqm: Number(calc.maintPerSqm) || 0,
    miscFees: 500
  });
}

function fmtMoney(v?: number) {
  if (v == null || !Number.isFinite(v)) return "-";
  return "¥" + Math.round(v).toLocaleString("zh-CN");
}

// ==================== 3. 候补与置换计划 ====================
const planTab = ref<"REPLACEMENT" | "WAITLIST">("REPLACEMENT");
const plans = ref<any[]>([]);
const holds = ref<any[]>([]);
const showCreatePlan = ref(false);
const planForm = reactive({
  kind: "REPLACEMENT" as "REPLACEMENT" | "WAITLIST",
  title: "",
  dueDate: new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10),
  certainty: "ESTIMATED" as "CONFIRMED" | "ESTIMATED" | "UNKNOWN",
  fundsDate: "",
  holdRequestId: undefined as number | undefined,
  evidence: ""
});
const CERTAINTY_CODES: Array<"CONFIRMED" | "ESTIMATED" | "UNKNOWN"> = ["CONFIRMED", "ESTIMATED", "UNKNOWN"];
const CERTAINTY_LABELS = ["合同确定", "客户预计", "暂未确定"];
const certaintyText = (code?: string) => CERTAINTY_LABELS[CERTAINTY_CODES.indexOf((code as any) || "ESTIMATED")] || "客户预计";

const replacementRows = computed(() => plans.value.filter((r) => r.kind === "REPLACEMENT"));
const waitlistRows = computed(() => plans.value.filter((r) => r.kind === "WAITLIST"));

// ==================== 加载与操作 ====================
async function init() {
  loading.value = true;
  error.value = "";
  try {
    const opps = await reGet<any[]>("opportunities", { page: 1, size: 100 });
    opportunities.value = opps;
    if (!selectedOppId.value && opps.length > 0) selectedOppId.value = opps[0].id;
    await refreshActiveMode();
  } catch (e: any) {
    error.value = e?.message || "加载失败，请重试";
  } finally {
    loading.value = false;
  }
}

async function refreshActiveMode() {
  error.value = "";
  if (props.mode === "waitlist") {
    const res = await reGet<{ rows: any[] }>("work-pages/matching/waitlist", { pageNo: 1, size: 100 });
    plans.value = res?.rows || [];
    if (selectedOppId.value) {
      holds.value = await reGet<any[]>("home-plans/holds", { opportunityId: selectedOppId.value }).catch(() => []);
    }
    return;
  }
  if (!selectedOppId.value) return;
  if (props.mode === "needs") {
    const [d, sit] = await Promise.all([
      reGet<any>(`opportunities/${selectedOppId.value}`),
      reGet<any>(`opportunities/${selectedOppId.value}/purchase-situation`).catch(() => null)
    ]);
    detail.value = d;
    situation.value = sit;
    hardForm.title = d?.title || "";
    hardForm.budgetMin = d?.budgetMin != null ? String(d.budgetMin) : "";
    hardForm.budgetMax = d?.budgetMax != null ? String(d.budgetMax) : "";
    hardForm.nextAction = d?.nextAction || "";
  } else if (props.mode === "compare") {
    const [matchRes, qList] = await Promise.all([
      rePost<any>("ai/match-units", { opportunityId: selectedOppId.value, limit: 8 }).catch(() => ({ candidates: [] })),
      reGet<any[]>("quotes", { opportunityId: selectedOppId.value }).catch(() => [])
    ]);
    matchedUnits.value = matchRes?.candidates || [];
    pickedUnitIds.value = matchedUnits.value.slice(0, 2).map((x: any) => x.unit.id);
    quotes.value = qList || [];
    if (quotes.value.length >= 2) {
      quoteA.value = quotes.value[0].id;
      quoteB.value = quotes.value[1].id;
      quoteDiff.value = await reGet<any>("quotes/compare", { quoteIdA: quoteA.value, quoteIdB: quoteB.value }).catch(() => null);
    } else {
      quoteDiff.value = null;
    }
  }
}

function onPickOpportunity(e: any) {
  const item = opportunities.value[Number(e.detail.value)];
  if (item) {
    selectedOppId.value = item.id;
    void refreshActiveMode();
  }
}

async function saveNeeds() {
  if (!detail.value || !hardForm.title.trim()) {
    uni.showToast({ title: "请填写购房计划标题", icon: "none" });
    return;
  }
  try {
    await request({
      url: `/api/real-estate/opportunities/${detail.value.id}`,
      method: "PUT",
      data: {
        title: hardForm.title.trim(),
        budgetMin: hardForm.budgetMin ? Number(hardForm.budgetMin) : undefined,
        budgetMax: hardForm.budgetMax ? Number(hardForm.budgetMax) : undefined,
        nextAction: hardForm.nextAction.trim() || undefined,
        expectedVersion: detail.value.version
      }
    });
    await rePost(`opportunities/${detail.value.id}/auto-recommend`, {}, { triggerSource: "MOBILE_NEEDS" }).catch(() => undefined);
    uni.showToast({ title: "硬条件已保存并重算", icon: "success" });
    await refreshActiveMode();
  } catch (e: any) {
    uni.showToast({ title: e?.message || "保存失败", icon: "none" });
  }
}

async function addPref() {
  if (!detail.value || !prefForm.content.trim()) {
    uni.showToast({ title: "请填写购房诉求", icon: "none" });
    return;
  }
  try {
    await rePost(`opportunities/${detail.value.id}/preferences`, {
      isJointRequirement: true,
      category: prefForm.category,
      requirementLevel: prefForm.priority === "HARD" ? "REQUIRED" : "PREFERRED",
      content: prefForm.content.trim()
    });
    prefForm.content = "";
    uni.showToast({ title: "诉求已添加", icon: "success" });
    await refreshActiveMode();
  } catch (e: any) {
    uni.showToast({ title: e?.message || "添加失败", icon: "none" });
  }
}

async function runQuoteCompare() {
  if (!quoteA.value || !quoteB.value || quoteA.value === quoteB.value) {
    uni.showToast({ title: "请选择两份不同的报价方案", icon: "none" });
    return;
  }
  quoteDiff.value = await reGet<any>("quotes/compare", { quoteIdA: quoteA.value, quoteIdB: quoteB.value });
}

async function submitHomePlan() {
  if (!selectedOppId.value || !planForm.title.trim() || !planForm.dueDate) {
    uni.showToast({ title: "请选择客户并填写计划名称和节点日期", icon: "none" });
    return;
  }
  if (planForm.kind === "REPLACEMENT" && planForm.certainty !== "UNKNOWN" && (!planForm.fundsDate || !planForm.evidence.trim())) {
    uni.showToast({ title: "请填写旧房款到账日期与依据", icon: "none" });
    return;
  }
  try {
    await rePost("home-plans", {
      opportunityId: selectedOppId.value,
      kind: planForm.kind,
      title: planForm.title.trim(),
      dueDate: planForm.dueDate,
      fundsDateCertainty: planForm.certainty,
      oldHomeFundsDate: planForm.kind === "REPLACEMENT" && planForm.certainty !== "UNKNOWN" ? planForm.fundsDate : undefined,
      holdRequestId: planForm.holdRequestId,
      timelineEvidence: planForm.evidence.trim() || undefined
    });
    showCreatePlan.value = false;
    planForm.title = "";
    planForm.evidence = "";
    uni.showToast({ title: "计划已登记", icon: "success" });
    await refreshActiveMode();
  } catch (e: any) {
    uni.showToast({ title: e?.message || "登记失败", icon: "none" });
  }
}

async function closePlan(row: any, result: "COMPLETED" | "WITHDRAWN") {
  const modal = await uni.showModal({
    title: result === "COMPLETED" ? "标记计划已完成" : "撤回计划",
    editable: true,
    placeholderText: "填写办理说明"
  });
  if (!modal.confirm || !modal.content?.trim()) return;
  await rePost(`home-plans/${row.id}/close`, { note: modal.content.trim() }, { result });
  uni.showToast({ title: "已更新", icon: "success" });
  await refreshActiveMode();
}

async function lockFromWaitlist(row: any) {
  if (!row.targetUnitId) return;
  await rePost("holds", { unitId: row.targetUnitId, opportunityId: row.opportunityId });
  uni.showToast({ title: "已发起锁房申请", icon: "success" });
  await refreshActiveMode();
}

watch(() => props.mode, refreshActiveMode);
onMounted(init);
</script>

<template>
  <view class="sm-wrap">
    <view v-if="error" class="sm-card sm-error">
      <text>{{ error }}</text>
      <button size="mini" @click="init">重新读取</button>
    </view>

    <!-- 客户选择器 -->
    <picker :range="opportunities" range-key="title" @change="onPickOpportunity">
      <view class="sm-picker">当前客户：{{ selectedOppLabel }} ⌄</view>
    </picker>

    <!-- ==================== 1. 客户购房需求（可编辑） ==================== -->
    <template v-if="mode === 'needs'">
      <view v-if="detail" class="sm-card">
        <text class="sm-title">全家硬性条件（保存后自动重算推荐）</text>
        <input v-model="hardForm.title" class="sm-input" placeholder="购房计划标题" />
        <view class="sm-row">
          <input v-model="hardForm.budgetMin" type="digit" class="sm-input" placeholder="预算下限(元)" />
          <input v-model="hardForm.budgetMax" type="digit" class="sm-input" placeholder="预算上限(元)" />
        </view>
        <input v-model="hardForm.nextAction" class="sm-input" placeholder="下一步跟进安排" />
        <button class="sm-btn-primary" @click="saveNeeds">保存硬条件并重算推荐</button>
      </view>

      <view v-if="detail" class="sm-card">
        <text class="sm-title">新增家庭成员诉求</text>
        <view class="sm-row">
          <picker :range="PREF_CAT_LABELS" @change="prefForm.category = PREF_CATS[Number($event.detail.value)]">
            <view class="sm-picker-mini">{{ PREF_CAT_LABELS[PREF_CATS.indexOf(prefForm.category)] }} ⌄</view>
          </picker>
          <picker :range="['硬性必需', '优先偏好']" @change="prefForm.priority = Number($event.detail.value) === 0 ? 'HARD' : 'SOFT'">
            <view class="sm-picker-mini">{{ prefForm.priority === "HARD" ? "硬性必需" : "优先偏好" }} ⌄</view>
          </picker>
        </view>
        <input v-model="prefForm.content" class="sm-input" placeholder="如：必须三房、南北通透、父母要低楼层" />
        <button class="sm-btn-secondary" @click="addPref">添加诉求</button>

        <view v-for="p in detail.preferences || []" :key="p.id" class="sm-pref-item">
          <text class="sm-tag" :class="p.priority === 'HARD' ? 'sm-tag-red' : ''">{{ p.priority === "HARD" ? "硬性" : "偏好" }}</text>
          <text class="sm-pref-text">{{ p.content }}</text>
        </view>
      </view>

      <view v-if="situation?.nextVerificationItems?.length" class="sm-card">
        <text class="sm-title">待补问与家庭分歧提示</text>
        <text v-for="q in situation.nextVerificationItems" :key="q" class="sm-meta">• {{ q }}</text>
      </view>
    </template>

    <!-- ==================== 2. 房源对比与费用测算 ==================== -->
    <template v-else-if="mode === 'compare'">
      <view class="sm-tabs">
        <button class="sm-tab" :class="{ active: compareTab === 'units' }" @click="compareTab = 'units'">房源对比与月供</button>
        <button class="sm-tab" :class="{ active: compareTab === 'quotes' }" @click="compareTab = 'quotes'">优惠方案对比</button>
      </view>

      <template v-if="compareTab === 'units'">
        <view class="sm-card">
          <text class="sm-title">测算参数（商贷 / 公积金 / 组合贷）</text>
          <view class="sm-row">
            <picker :range="LOAN_LABELS" @change="calc.loanType = LOAN_TYPES[Number($event.detail.value)]">
              <view class="sm-picker-mini">{{ LOAN_LABELS[LOAN_TYPES.indexOf(calc.loanType)] }} ⌄</view>
            </picker>
            <picker :range="REPAY_LABELS" @change="calc.repaymentMethod = REPAY_TYPES[Number($event.detail.value)]">
              <view class="sm-picker-mini">{{ REPAY_LABELS[REPAY_TYPES.indexOf(calc.repaymentMethod)] }} ⌄</view>
            </picker>
            <button size="mini" @click="calc.firstHome = !calc.firstHome">{{ calc.firstHome ? "首套" : "二套" }}</button>
          </view>
          <view class="sm-row">
            <input v-model="calc.downPct" type="digit" class="sm-input" placeholder="首付%" />
            <input v-model="calc.years" type="number" class="sm-input" placeholder="年限" />
            <input v-model="calc.commRate" type="digit" class="sm-input" placeholder="商贷利率%" />
          </view>
          <view v-if="calc.loanType === 'MIXED'" class="sm-row">
            <input v-model="calc.provAmount" type="digit" class="sm-input" placeholder="公积金贷款额(元)" />
            <input v-model="calc.provRate" type="digit" class="sm-input" placeholder="公积金利率%" />
          </view>
        </view>

        <view v-if="matchedUnits.length" class="sm-card">
          <text class="sm-title">点选要对比的在售房源（已选 {{ pickedUnitIds.length }} 套）</text>
          <view class="sm-chip-list">
            <button
              v-for="item in matchedUnits"
              :key="item.unit.id"
              size="mini"
              :class="['sm-chip', pickedUnitIds.includes(item.unit.id) ? 'active' : '']"
              @click="togglePickUnit(item.unit.id)"
            >
              {{ item.unit.unitLabel }}
            </button>
          </view>
        </view>

        <view v-for="item in comparedUnits" :key="item.unit.id" class="sm-card">
          <view class="sm-between">
            <text class="sm-title">{{ item.projectName }} · {{ item.unit.unitLabel }}</text>
            <text class="sm-price">{{ fmtMoney(Number(item.unit.totalPrice)) }}</text>
          </view>
          <text class="sm-meta">{{ item.unit.layoutText || "-" }} · {{ item.unit.areaSqm || "-" }}㎡ · {{ item.unit.orientation || "朝向待补" }}</text>
          <view v-if="planFor(item)" class="sm-cost-panel">
            <view class="sm-between"><text>预计首付</text><text>{{ fmtMoney(planFor(item)!.downPayment) }}</text></view>
            <view class="sm-between"><text>{{ calc.repaymentMethod === "EQUAL_INSTALLMENT" ? "参考月供" : "首月月供" }}</text><text class="sm-price">{{ fmtMoney(planFor(item)!.firstMonthPayment) }}/月</text></view>
            <view class="sm-between"><text>预估税费(契税+维修基金)</text><text>{{ fmtMoney(planFor(item)!.totalTaxesAndFees) }}</text></view>
            <view class="sm-between"><text>首付+税费准备金</text><text class="sm-strong">{{ fmtMoney(planFor(item)!.totalUpfrontCash) }}</text></view>
          </view>
          <text class="sm-meta">匹配原因：{{ item.matchReason }}</text>
          <text v-if="item.adverseFactorNotes?.length" class="sm-warn">不利因素：{{ item.adverseFactorNotes.join("；") }}</text>
        </view>
      </template>

      <template v-else>
        <view class="sm-card">
          <text class="sm-title">选择两套报价 / 优惠方案</text>
          <picker :range="quotes" range-key="unitLabel" @change="quoteA = quotes[Number($event.detail.value)]?.id">
            <view class="sm-picker">方案 A：{{ quoteA ? `#${quoteA}` : "请选择" }} ⌄</view>
          </picker>
          <picker :range="quotes" range-key="unitLabel" @change="quoteB = quotes[Number($event.detail.value)]?.id">
            <view class="sm-picker">方案 B：{{ quoteB ? `#${quoteB}` : "请选择" }} ⌄</view>
          </picker>
          <button class="sm-btn-primary" @click="runQuoteCompare">对比方案差额</button>
          <view v-if="quoteDiff" class="sm-cost-panel" style="margin-top: 10px">
            <view class="sm-between"><text>方案 A 实付</text><text>{{ fmtMoney(Number(quoteDiff.quoteA?.payableTotalPrice)) }}</text></view>
            <view class="sm-between"><text>方案 B 实付</text><text>{{ fmtMoney(Number(quoteDiff.quoteB?.payableTotalPrice)) }}</text></view>
            <view class="sm-between"><text>客户实付差额</text><text class="sm-price">{{ fmtMoney(Number(quoteDiff.payableDiff)) }}</text></view>
            <view v-if="hasReAction('team')" class="sm-between"><text>门店成本差额(经理可见)</text><text class="sm-warn">{{ fmtMoney(Number(quoteDiff.storeCostDiff || 0)) }}</text></view>
          </view>
        </view>
      </template>
    </template>

    <!-- ==================== 3. 候补与置换计划 ==================== -->
    <template v-else>
      <view class="sm-tabs">
        <button class="sm-tab" :class="{ active: planTab === 'REPLACEMENT' }" @click="planTab = 'REPLACEMENT'">置换倒排 ({{ replacementRows.length }})</button>
        <button class="sm-tab" :class="{ active: planTab === 'WAITLIST' }" @click="planTab = 'WAITLIST'">候补池 ({{ waitlistRows.length }})</button>
      </view>
      <button class="sm-btn-primary" style="margin-bottom: 10px" @click="planForm.kind = planTab; showCreatePlan = !showCreatePlan">
        {{ showCreatePlan ? "收起登记表单" : planTab === "REPLACEMENT" ? "+ 登记置换资金倒排" : "+ 登记候补（不占库存）" }}
      </button>

      <view v-if="showCreatePlan" class="sm-card">
        <input v-model="planForm.title" class="sm-input" placeholder="计划名称（必填）" />
        <picker mode="date" :value="planForm.dueDate" @change="planForm.dueDate = $event.detail.value">
          <view class="sm-picker">目标节点日期：{{ planForm.dueDate }} ⌄</view>
        </picker>
        <template v-if="planForm.kind === 'REPLACEMENT'">
          <picker :range="CERTAINTY_LABELS" @change="planForm.certainty = CERTAINTY_CODES[Number($event.detail.value)]">
            <view class="sm-picker">旧房款到账确定度：{{ certaintyText(planForm.certainty) }} ⌄</view>
          </picker>
          <picker v-if="planForm.certainty !== 'UNKNOWN'" mode="date" :value="planForm.fundsDate" @change="planForm.fundsDate = $event.detail.value">
            <view class="sm-picker">旧房款到账日：{{ planForm.fundsDate || "请选择" }} ⌄</view>
          </picker>
          <picker v-if="holds.length" :range="holds" range-key="label" @change="planForm.holdRequestId = holds[Number($event.detail.value)]?.id">
            <view class="sm-picker">关联锁房：{{ holds.find(h => h.id === planForm.holdRequestId)?.label || "可选" }} ⌄</view>
          </picker>
          <input v-model="planForm.evidence" class="sm-input" placeholder="到账依据（如银行批贷函）" />
        </template>
        <button class="sm-btn-primary" @click="submitHomePlan">确认登记</button>
      </view>

      <view v-for="row in (planTab === 'REPLACEMENT' ? replacementRows : waitlistRows)" :key="row.id" class="sm-card">
        <view class="sm-between">
          <text class="sm-title">{{ row.opportunity }} · {{ row.title }}</text>
          <text class="sm-tag">{{ row.status === "OPEN" ? "进行中" : row.status === "COMPLETED" ? "已完成" : "已撤回" }}</text>
        </view>
        <template v-if="row.kind === 'REPLACEMENT'">
          <text class="sm-meta">旧房款：{{ row.fundsDate || "日期未知" }}（{{ certaintyText(row.certainty) }}） · 节点：{{ row.deadline || row.due }}</text>
          <text v-if="row.gapDays != null && row.gapDays > 0" class="sm-warn">资金时间差预警：缺口 {{ row.gapDays }} 天</text>
          <text v-if="row.evidence" class="sm-meta">依据：{{ row.evidence }}</text>
        </template>
        <template v-else>
          <text class="sm-meta">候补目标：{{ row.targetUnitLabel || "按条件候补" }}（不占销控库存）</text>
          <text v-if="row.targetUnitStatus === 'FOR_SALE'" class="sm-ok">目标房源已释出可售！</text>
        </template>
        <view v-if="row.status === 'OPEN'" class="sm-row" style="margin-top: 8px">
          <button v-if="row.kind === 'WAITLIST' && row.targetUnitId && row.targetUnitStatus === 'FOR_SALE'" size="mini" class="sm-btn-primary" @click="lockFromWaitlist(row)">一键转锁房</button>
          <button size="mini" @click="closePlan(row, 'COMPLETED')">已完成</button>
          <button size="mini" @click="closePlan(row, 'WITHDRAWN')">撤回</button>
        </view>
      </view>
    </template>
  </view>
</template>

<style scoped>
.sm-wrap { padding-bottom: 24px; }
.sm-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px; margin-bottom: 10px; }
.sm-error { border-color: #fca5a5; background: #fef2f2; }
.sm-title { display: block; font-size: 15px; font-weight: 600; color: #0f172a; margin-bottom: 8px; }
.sm-meta { display: block; font-size: 13px; color: #475569; margin-top: 4px; }
.sm-warn { display: block; font-size: 13px; color: #dc2626; font-weight: 600; margin-top: 4px; }
.sm-ok { display: block; font-size: 13px; color: #16a34a; font-weight: 600; margin-top: 4px; }
.sm-price { color: #2563eb; font-weight: 700; }
.sm-strong { font-weight: 700; color: #0f172a; }
.sm-picker, .sm-picker-mini { background: #f1f5f9; padding: 10px 12px; border-radius: 8px; font-size: 14px; color: #1e293b; margin-bottom: 8px; }
.sm-picker-mini { flex: 1; text-align: center; }
.sm-input { border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px 10px; font-size: 14px; margin-bottom: 8px; background: #fff; min-height: 40px; box-sizing: border-box; flex: 1; }
.sm-row, .sm-between, .sm-tabs, .sm-chip-list { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.sm-between { justify-content: space-between; }
.sm-tabs { margin-bottom: 10px; }
.sm-tab { flex: 1; font-size: 14px; background: #f1f5f9; color: #334155; border-radius: 8px; }
.sm-tab.active { background: #2563eb; color: #fff; }
.sm-btn-primary { background: #2563eb; color: #fff; border-radius: 8px; font-size: 14px; }
.sm-btn-secondary { background: #f1f5f9; color: #1e293b; border-radius: 8px; font-size: 14px; }
.sm-pref-item { display: flex; gap: 8px; align-items: center; padding: 6px 0; border-bottom: 1px solid #f1f5f9; }
.sm-tag { font-size: 11px; padding: 2px 6px; border-radius: 4px; background: #e2e8f0; color: #334155; }
.sm-tag-red { background: #fee2e2; color: #dc2626; }
.sm-pref-text { font-size: 14px; color: #0f172a; flex: 1; }
.sm-cost-panel { background: #f8fafc; border-radius: 8px; padding: 8px 10px; margin: 8px 0; font-size: 13px; }
.sm-chip { background: #f1f5f9; color: #334155; }
.sm-chip.active { background: #2563eb; color: #fff; }
</style>
