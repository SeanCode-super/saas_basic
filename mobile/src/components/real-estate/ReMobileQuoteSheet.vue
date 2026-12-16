<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";
import AppModal from "../ui/AppModal.vue";

const props = defineProps<{
  visible: boolean;
  projectName?: string;
  unitLabel?: string;
  areaSqm?: number;
  totalPrice?: number;
}>();

const emit = defineEmits<{
  (e: "update:visible", v: boolean): void;
}>();

const showHoldingSettings = ref(false);

const form = reactive({
  homeTier: "FIRST" as "FIRST" | "SECOND",
  loanMode: "COMMERCIAL" as "COMMERCIAL" | "PROVIDENT" | "COMBO" | "FULL",
  repayMethod: "EQUAL_PAYMENT" as "EQUAL_PAYMENT" | "EQUAL_PRINCIPAL",
  discountMode: "AMOUNT" as "AMOUNT" | "RATE",
  discountAmount: 0,
  discountRate: 100,
  downPaymentPct: 15,
  loanYears: 30,
  commercialRate: 3.05,
  providentRate: 2.6,
  providentWan: 120,
  parkingPrice: 0,
  propertyFeePerSqm: 2.8,
  monthlyUtilities: 320,
  heatingFeePerSqm: 24
});

watch(
  () => props.visible,
  (open) => {
    if (open) {
      form.discountAmount = 0;
      form.discountRate = 100;
    }
  }
);

function selectHomeTier(tier: "FIRST" | "SECOND") {
  form.homeTier = tier;
  if (tier === "FIRST") {
    form.downPaymentPct = 15;
    form.commercialRate = 3.05;
    form.providentRate = 2.6;
  } else {
    form.downPaymentPct = 25;
    form.commercialRate = 3.45;
    form.providentRate = 3.075;
  }
}

const area = computed(() => Math.max(1, Number(props.areaSqm || 98)));
const baseTotal = computed(() => Math.max(0, Number(props.totalPrice || 0)));

const dealTotal = computed(() => {
  if (form.discountMode === "RATE") {
    const pct = Math.min(100, Math.max(10, Number(form.discountRate || 100)));
    return Math.round((baseTotal.value * pct) / 100);
  }
  return Math.max(0, baseTotal.value - Number(form.discountAmount || 0));
});
const savedByDiscount = computed(() => Math.max(0, baseTotal.value - dealTotal.value));
const unitPrice = computed(() => Math.round(dealTotal.value / area.value));

// 2025-2026 契税新政（140㎡ 分界）
const deedTaxRate = computed(() => {
  if (area.value <= 140) return 0.01;
  return form.homeTier === "FIRST" ? 0.015 : 0.02;
});
const deedTax = computed(() => Math.round(dealTotal.value * deedTaxRate.value));
const repairFund = computed(() => Math.round(area.value * 100));
const stampAndReg = 80;

const downPayment = computed(() =>
  form.loanMode === "FULL"
    ? dealTotal.value
    : Math.round((dealTotal.value * Math.min(90, Math.max(10, Number(form.downPaymentPct || 15)))) / 100)
);
const loanTotal = computed(() => Math.max(0, dealTotal.value - downPayment.value));

const providentPrincipal = computed(() => {
  if (form.loanMode === "PROVIDENT") return loanTotal.value;
  if (form.loanMode === "COMBO") {
    return Math.min(loanTotal.value, Math.max(0, Math.round(Number(form.providentWan || 0) * 10000)));
  }
  return 0;
});
const commercialPrincipal = computed(() => {
  if (form.loanMode === "COMMERCIAL") return loanTotal.value;
  if (form.loanMode === "COMBO") return Math.max(0, loanTotal.value - providentPrincipal.value);
  return 0;
});

interface LoanSchedule {
  firstMonth: number;
  monthlyDecrease: number;
  totalInterest: number;
  totalRepayment: number;
}

function calcPart(principal: number, annualPct: number, years: number, method: "EQUAL_PAYMENT" | "EQUAL_PRINCIPAL"): LoanSchedule {
  if (principal <= 0 || years <= 0) {
    return { firstMonth: 0, monthlyDecrease: 0, totalInterest: 0, totalRepayment: 0 };
  }
  const n = years * 12;
  const r = Math.max(0, annualPct) / 100 / 12;
  if (r === 0) {
    return { firstMonth: principal / n, monthlyDecrease: 0, totalInterest: 0, totalRepayment: principal };
  }
  if (method === "EQUAL_PAYMENT") {
    const f = Math.pow(1 + r, n);
    const m = (principal * r * f) / (f - 1);
    const totalRepay = m * n;
    return { firstMonth: m, monthlyDecrease: 0, totalInterest: totalRepay - principal, totalRepayment: totalRepay };
  }
  const basePrincipal = principal / n;
  const firstMonth = basePrincipal + principal * r;
  const monthlyDecrease = basePrincipal * r;
  const totalInterest = ((n + 1) * principal * r) / 2;
  return { firstMonth, monthlyDecrease, totalInterest, totalRepayment: principal + totalInterest };
}

function combineSchedules(method: "EQUAL_PAYMENT" | "EQUAL_PRINCIPAL"): LoanSchedule {
  if (form.loanMode === "FULL" || loanTotal.value <= 0) {
    return { firstMonth: 0, monthlyDecrease: 0, totalInterest: 0, totalRepayment: 0 };
  }
  const years = Math.min(30, Math.max(1, Math.round(Number(form.loanYears || 30))));
  const c = calcPart(commercialPrincipal.value, Number(form.commercialRate || 0), years, method);
  const p = calcPart(providentPrincipal.value, Number(form.providentRate || 0), years, method);
  return {
    firstMonth: Math.round(c.firstMonth + p.firstMonth),
    monthlyDecrease: Math.round(c.monthlyDecrease + p.monthlyDecrease),
    totalInterest: Math.round(c.totalInterest + p.totalInterest),
    totalRepayment: Math.round(c.totalRepayment + p.totalRepayment)
  };
}

const activeSchedule = computed(() => combineSchedules(form.repayMethod));
const equalPaymentInterest = computed(() => combineSchedules("EQUAL_PAYMENT").totalInterest);
const savedInterestByPrincipal = computed(() =>
  form.repayMethod === "EQUAL_PRINCIPAL"
    ? Math.max(0, equalPaymentInterest.value - activeSchedule.value.totalInterest)
    : 0
);
const fullPaySavedInterest = computed(() => {
  if (form.loanMode !== "FULL") return 0;
  const refLoan = Math.round(dealTotal.value * 0.85);
  return Math.round(calcPart(refLoan, form.commercialRate, 30, "EQUAL_PAYMENT").totalInterest);
});

const yearlyPropertyFee = computed(() => Math.round(area.value * Number(form.propertyFeePerSqm || 0) * 12));
const yearlyUtilities = computed(() => Math.round(Number(form.monthlyUtilities || 0) * 12));
const yearlyHeating = computed(() => Math.round(area.value * Number(form.heatingFeePerSqm || 0)));
const yearlyHolding = computed(() => yearlyPropertyFee.value + yearlyUtilities.value + yearlyHeating.value);
const initialCashTotal = computed(
  () => downPayment.value + deedTax.value + repairFund.value + stampAndReg + Number(form.parkingPrice || 0)
);

function fmt(n: number) {
  return `¥${Math.round(n).toLocaleString()}`;
}

function fmtWan(n: number) {
  return `${(n / 10000).toFixed(2).replace(/\.00$/, "")}万`;
}

function copyWechatQuote() {
  const modeLabel =
    form.loanMode === "FULL"
      ? "全款购房"
      : form.loanMode === "COMMERCIAL"
        ? `商业贷款（利率 ${form.commercialRate}%）`
        : form.loanMode === "PROVIDENT"
          ? `公积金贷款（利率 ${form.providentRate}%）`
          : `组合贷款（公积金 ${fmtWan(providentPrincipal.value)}@${form.providentRate}% + 商贷 ${fmtWan(commercialPrincipal.value)}@${form.commercialRate}%）`;
  const repayLabel = form.repayMethod === "EQUAL_PAYMENT" ? "等额本息" : "等额本金";
  const loanLine =
    form.loanMode === "FULL"
      ? `付款方式：全款购房（对比30年商贷可省利息约 ${fmtWan(fullPaySavedInterest.value)}）`
      : [
          `付款方式：${modeLabel}`,
          `首付(${form.downPaymentPct}%)：${fmt(downPayment.value)} ｜ 贷款总额：${fmt(loanTotal.value)}（${form.loanYears}年 · ${repayLabel}）`,
          form.repayMethod === "EQUAL_PAYMENT"
            ? `每月月供：${fmt(activeSchedule.value.firstMonth)}/月 ｜ 贷款总利息：${fmt(activeSchedule.value.totalInterest)}`
            : `首月月供：${fmt(activeSchedule.value.firstMonth)}/月（每月递减 ${fmt(activeSchedule.value.monthlyDecrease)}）｜ 总利息：${fmt(activeSchedule.value.totalInterest)}（省息 ${fmt(savedInterestByPrincipal.value)}）`
        ].join("\n");

  const text = [
    `【专业置业报价单】${props.projectName || ""} · ${props.unitLabel || ""}`,
    `建面：${area.value}㎡ ｜ 套数政策：${form.homeTier === "FIRST" ? "首套房" : "二套房"}`,
    `折后总价：${fmt(dealTotal.value)}（${fmtWan(dealTotal.value)}，约 ${fmt(unitPrice.value)}/㎡）${savedByDiscount.value > 0 ? `，已优惠 ${fmt(savedByDiscount.value)}` : ""}`,
    loanLine,
    `税费预估：契税(${(deedTaxRate.value * 100).toFixed(1)}%) ${fmt(deedTax.value)} + 维修基金 ${fmt(repairFund.value)} + 登记费 ¥80`,
    form.parkingPrice > 0 ? `车位预算：${fmt(form.parkingPrice)}` : "",
    `首期需备资金合计：${fmt(initialCashTotal.value)}（约 ${fmtWan(initialCashTotal.value)}）`,
    `年度持有预估：物业 ${fmt(yearlyPropertyFee.value)} + 水电燃气 ${fmt(yearlyUtilities.value)} + 供暖 ${fmt(yearlyHeating.value)} = ${fmt(yearlyHolding.value)}/年`
  ]
    .filter(Boolean)
    .join("\n");

  uni.setClipboardData({
    data: text,
    success: () => uni.showToast({ title: "专业报价单已复制，可直接发微信", icon: "success" })
  });
}
</script>

<template>
  <AppModal
    :visible="visible"
    :title="`专业置业算价单 · ${unitLabel || ''}`"
    confirm-text="复制发微信"
    cancel-text="关闭"
    @update:visible="emit('update:visible', $event)"
    @confirm="copyWechatQuote"
  >
    <!-- 核心结果总览卡 -->
    <view class="qs-hero">
      <view class="qs-hero-top">
        <text class="qs-proj">{{ projectName }} · {{ unitLabel }}（{{ area }}㎡）</text>
        <text v-if="savedByDiscount > 0" class="qs-save-pill">已省 {{ fmtWan(savedByDiscount) }}</text>
      </view>
      <view class="qs-hero-price-row">
        <text class="qs-price">{{ fmtWan(dealTotal) }}</text>
        <text class="qs-unit-price">约 {{ fmt(unitPrice) }}/㎡</text>
      </view>
      <view class="qs-hero-kpis">
        <view class="qs-hk">
          <text class="qs-hk-label">首期备款</text>
          <text class="qs-hk-val">{{ fmtWan(initialCashTotal) }}</text>
        </view>
        <view class="qs-hk">
          <text class="qs-hk-label">{{ form.loanMode === "FULL" ? "全款省息" : form.repayMethod === "EQUAL_PAYMENT" ? "预估月供" : "首月月供" }}</text>
          <text class="qs-hk-val blue">
            {{ form.loanMode === "FULL" ? fmtWan(fullPaySavedInterest) : `${fmt(activeSchedule.firstMonth)}/月` }}
          </text>
        </view>
        <view class="qs-hk">
          <text class="qs-hk-label">{{ form.loanMode === "FULL" ? "贷款金额" : "总利息" }}</text>
          <text class="qs-hk-val">{{ form.loanMode === "FULL" ? "¥0" : fmtWan(activeSchedule.totalInterest) }}</text>
        </view>
      </view>
    </view>

    <!-- 模式切换区 -->
    <view class="qs-modes">
      <view class="qs-row">
        <text class="qs-row-label">套数</text>
        <button class="qs-chip" :class="{ active: form.homeTier === 'FIRST' }" @click="selectHomeTier('FIRST')">首套房</button>
        <button class="qs-chip" :class="{ active: form.homeTier === 'SECOND' }" @click="selectHomeTier('SECOND')">二套房</button>
      </view>
      <view class="qs-row">
        <text class="qs-row-label">方式</text>
        <button class="qs-chip" :class="{ active: form.loanMode === 'COMMERCIAL' }" @click="form.loanMode = 'COMMERCIAL'">商贷</button>
        <button class="qs-chip" :class="{ active: form.loanMode === 'PROVIDENT' }" @click="form.loanMode = 'PROVIDENT'">公积金</button>
        <button class="qs-chip" :class="{ active: form.loanMode === 'COMBO' }" @click="form.loanMode = 'COMBO'">组合贷</button>
        <button class="qs-chip" :class="{ active: form.loanMode === 'FULL' }" @click="form.loanMode = 'FULL'">全款</button>
      </view>
      <view v-if="form.loanMode !== 'FULL'" class="qs-row">
        <text class="qs-row-label">还款</text>
        <button class="qs-chip" :class="{ active: form.repayMethod === 'EQUAL_PAYMENT' }" @click="form.repayMethod = 'EQUAL_PAYMENT'">等额本息</button>
        <button class="qs-chip" :class="{ active: form.repayMethod === 'EQUAL_PRINCIPAL' }" @click="form.repayMethod = 'EQUAL_PRINCIPAL'">等额本金</button>
      </view>
    </view>

    <!-- 动态联动参数区 -->
    <view class="qs-grid">
      <view class="qs-field">
        <view class="qs-label-bar">
          <text>{{ form.discountMode === "AMOUNT" ? "优惠直减(元)" : "成交折扣(%)" }}</text>
          <text class="qs-switch-link" @click="form.discountMode = form.discountMode === 'AMOUNT' ? 'RATE' : 'AMOUNT'">
            切{{ form.discountMode === "AMOUNT" ? "折扣" : "直减" }}
          </text>
        </view>
        <input v-if="form.discountMode === 'AMOUNT'" v-model.number="form.discountAmount" type="digit" class="qs-input" />
        <input v-else v-model.number="form.discountRate" type="digit" class="qs-input" placeholder="如 98" />
      </view>

      <view v-if="form.loanMode !== 'FULL'" class="qs-field">
        <text>首付比例(%)</text>
        <input v-model.number="form.downPaymentPct" type="digit" class="qs-input" />
      </view>

      <view v-if="form.loanMode !== 'FULL'" class="qs-field">
        <text>贷款年限(年)</text>
        <input v-model.number="form.loanYears" type="number" class="qs-input" />
      </view>

      <view v-if="form.loanMode === 'COMMERCIAL' || form.loanMode === 'COMBO'" class="qs-field">
        <text>商贷利率(%)</text>
        <input v-model.number="form.commercialRate" type="digit" class="qs-input" />
      </view>

      <view v-if="form.loanMode === 'PROVIDENT' || form.loanMode === 'COMBO'" class="qs-field">
        <text>公积金利率(%)</text>
        <input v-model.number="form.providentRate" type="digit" class="qs-input" />
      </view>

      <view v-if="form.loanMode === 'COMBO'" class="qs-field">
        <text>公积金贷款(万)</text>
        <input v-model.number="form.providentWan" type="digit" class="qs-input" />
      </view>
    </view>

    <!-- 贷款明细卡 -->
    <view v-if="form.loanMode !== 'FULL'" class="qs-section-card">
      <view class="qs-sec-head">
        <text class="qs-sec-title">贷款与还款明细</text>
        <text v-if="savedInterestByPrincipal > 0" class="qs-sec-badge green">比等额本息省 {{ fmtWan(savedInterestByPrincipal) }}</text>
      </view>
      <view class="qs-kv-grid">
        <view class="qs-kv"><text class="qs-k">贷款总额</text><text class="qs-v">{{ fmt(loanTotal) }}</text></view>
        <view class="qs-kv"><text class="qs-k">本息总额</text><text class="qs-v">{{ fmt(activeSchedule.totalRepayment) }}</text></view>
        <view v-if="form.loanMode === 'COMBO'" class="qs-kv"><text class="qs-k">公积金部分</text><text class="qs-v">{{ fmt(providentPrincipal) }}</text></view>
        <view v-if="form.loanMode === 'COMBO'" class="qs-kv"><text class="qs-k">商业贷款部分</text><text class="qs-v">{{ fmt(commercialPrincipal) }}</text></view>
        <view class="qs-kv"><text class="qs-k">总支付利息</text><text class="qs-v">{{ fmt(activeSchedule.totalInterest) }}</text></view>
        <view class="qs-kv">
          <text class="qs-k">{{ form.repayMethod === "EQUAL_PAYMENT" ? "每月固定月供" : "每月递减金额" }}</text>
          <text class="qs-v blue">{{ form.repayMethod === "EQUAL_PAYMENT" ? `${fmt(activeSchedule.firstMonth)}/月` : `-${fmt(activeSchedule.monthlyDecrease)}/月` }}</text>
        </view>
      </view>
    </view>

    <!-- 首期资金与税费卡 -->
    <view class="qs-section-card">
      <view class="qs-sec-head">
        <text class="qs-sec-title">首期资金与税费</text>
        <text class="qs-sec-badge blue">合计 {{ fmt(initialCashTotal) }}</text>
      </view>
      <view class="qs-kv-grid">
        <view class="qs-kv"><text class="qs-k">{{ form.loanMode === "FULL" ? "全款房款" : `首付款(${form.downPaymentPct}%)` }}</text><text class="qs-v">{{ fmt(downPayment) }}</text></view>
        <view class="qs-kv"><text class="qs-k">契税({{ (deedTaxRate * 100).toFixed(1) }}%)</text><text class="qs-v">{{ fmt(deedTax) }}</text></view>
        <view class="qs-kv"><text class="qs-k">公共维修基金</text><text class="qs-v">{{ fmt(repairFund) }}</text></view>
        <view class="qs-kv"><text class="qs-k">车位/登记费</text><text class="qs-v">{{ fmt(Number(form.parkingPrice || 0) + stampAndReg) }}</text></view>
      </view>
    </view>

    <!-- 年度持有成本（可折叠参数） -->
    <view class="qs-section-card">
      <view class="qs-sec-head" @click="showHoldingSettings = !showHoldingSettings">
        <text class="qs-sec-title">年度持有成本（{{ fmt(yearlyHolding) }}/年）</text>
        <text class="qs-switch-link">{{ showHoldingSettings ? "收起参数 ▴" : "调整参数 ▾" }}</text>
      </view>
      <view v-if="showHoldingSettings" class="qs-grid" style="margin: 8px 0">
        <view class="qs-field"><text>车位预算(元)</text><input v-model.number="form.parkingPrice" type="digit" class="qs-input" /></view>
        <view class="qs-field"><text>物业费(元/㎡/月)</text><input v-model.number="form.propertyFeePerSqm" type="digit" class="qs-input" /></view>
        <view class="qs-field"><text>月水电燃气(元)</text><input v-model.number="form.monthlyUtilities" type="digit" class="qs-input" /></view>
        <view class="qs-field"><text>供暖费(元/㎡/年)</text><input v-model.number="form.heatingFeePerSqm" type="digit" class="qs-input" /></view>
      </view>
      <view class="qs-kv-grid">
        <view class="qs-kv"><text class="qs-k">年物业费</text><text class="qs-v">{{ fmt(yearlyPropertyFee) }}</text></view>
        <view class="qs-kv"><text class="qs-k">年水电燃气</text><text class="qs-v">{{ fmt(yearlyUtilities) }}</text></view>
        <view class="qs-kv"><text class="qs-k">年供暖费</text><text class="qs-v">{{ fmt(yearlyHeating) }}</text></view>
        <view class="qs-kv"><text class="qs-k">月均持有</text><text class="qs-v">{{ fmt(Math.round(yearlyHolding / 12)) }}/月</text></view>
      </view>
    </view>
  </AppModal>
</template>

<style scoped>
.qs-hero {
  background: linear-gradient(135deg, #eff6ff 0%, #f8fbff 100%);
  border: 1px solid #bfdbfe;
  border-radius: 14px;
  padding: 12px;
  margin-bottom: 12px;
}
.qs-hero-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.qs-proj {
  font-size: 12.5px;
  font-weight: 600;
  color: #334155;
}
.qs-save-pill {
  padding: 2px 7px;
  border-radius: 999px;
  background: #dcfce7;
  color: #15803d;
  font-size: 10.5px;
  font-weight: 700;
}
.qs-hero-price-row {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin: 4px 0 8px;
}
.qs-price {
  font-size: 22px;
  font-weight: 800;
  color: #dc2626;
  font-variant-numeric: tabular-nums;
}
.qs-unit-price {
  font-size: 12px;
  color: #64748b;
}
.qs-hero-kpis {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
  padding-top: 8px;
  border-top: 1px solid rgba(191, 219, 254, 0.7);
}
.qs-hk {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.qs-hk-label {
  font-size: 10.5px;
  color: #64748b;
}
.qs-hk-val {
  font-size: 13px;
  font-weight: 750;
  color: #0f172a;
  font-variant-numeric: tabular-nums;
}
.qs-hk-val.blue {
  color: #1d4ed8;
}
.qs-modes {
  display: flex;
  flex-direction: column;
  gap: 7px;
  margin-bottom: 10px;
}
.qs-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.qs-row-label {
  font-size: 11.5px;
  color: #64748b;
  font-weight: 600;
  min-width: 28px;
}
.qs-chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  height: 29px;
  line-height: 1;
  padding: 0 11px;
  border-radius: 15px;
  background: #f1f5f9;
  color: #334155;
  margin: 0;
  font-weight: 500;
}
.qs-chip::after {
  border: none;
}
.qs-chip.active {
  background: #2563eb;
  color: #fff;
  font-weight: 600;
}
.qs-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 8px 10px;
  margin-bottom: 10px;
}
.qs-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 11.5px;
  color: #64748b;
}
.qs-label-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.qs-switch-link {
  font-size: 11.5px;
  color: #2563eb;
  font-weight: 600;
}
.qs-input {
  width: 100%;
  height: 36px;
  min-height: 36px;
  line-height: 36px;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  padding: 0 10px;
  font-size: 13.5px;
  background: #fff;
  color: #0f172a;
  box-sizing: border-box;
}
.qs-section-card {
  background: #f8fafc;
  border: 1px solid #e7edf5;
  border-radius: 12px;
  padding: 10px 12px;
  margin-bottom: 8px;
}
.qs-sec-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}
.qs-sec-title {
  font-size: 12.5px;
  font-weight: 700;
  color: #0f172a;
}
.qs-sec-badge {
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 650;
}
.qs-sec-badge.blue {
  background: #eff6ff;
  color: #1d4ed8;
}
.qs-sec-badge.green {
  background: #dcfce7;
  color: #15803d;
}
.qs-kv-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 8px 12px;
}
.qs-kv {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.qs-k {
  font-size: 11px;
  color: #64748b;
}
.qs-v {
  font-size: 13px;
  font-weight: 650;
  color: #0f172a;
  font-variant-numeric: tabular-nums;
}
.qs-v.blue {
  color: #1d4ed8;
}
</style>
