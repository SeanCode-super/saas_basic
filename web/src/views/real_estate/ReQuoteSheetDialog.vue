<script setup lang="ts">
import { computed, reactive, watch } from "vue";
import { ElMessage } from "element-plus";
import { CopyDocument, Document, Printer } from "@element-plus/icons-vue";
import type { ReProjectRow, ReUnitRow } from "@/api/modules/real-estate";
import { formatExactMoney } from "@/utils/re-money";

const props = defineProps<{
  modelValue: boolean;
  project?: ReProjectRow | null;
  unit?: ReUnitRow | null;
  customerName?: string;
}>();

const emit = defineEmits<{ (e: "update:modelValue", v: boolean): void }>();

const visible = computed({
  get: () => props.modelValue,
  set: (v: boolean) => emit("update:modelValue", v)
});

const form = reactive({
  customerName: "",
  projectName: "",
  unitLabel: "",
  layoutText: "",
  areaSqm: 100,
  listPrice: 1000000,
  discountPct: 100,
  extraDeduction: 0,

  // 付款与按揭
  payMode: "COMMERCIAL" as "FULL" | "COMMERCIAL" | "PROVIDENT" | "COMBINED",
  repayMethod: "EQUAL_INSTALLMENT" as "EQUAL_INSTALLMENT" | "EQUAL_PRINCIPAL",
  downPaymentPct: 20,
  loanYears: 30,
  commercialRatePct: 3.2,
  providentRatePct: 2.6,
  providentLoanAmount: 600000,

  // 税费与交房代收 (2025-2026 新政 140㎡ 线)
  homeCount: 1 as 1 | 2 | 3,
  deedTaxRateOverride: null as number | null,
  maintenanceFeePerSqm: 100,
  registrationFee: 80,
  agencyMiscFee: 0,
  prepaidPropertyMonths: 12,

  // 车位
  parkingMode: "NONE" as "NONE" | "BUY" | "RENT",
  parkingPrice: 120000,
  parkingDeedTaxPct: 3,
  parkingMonthlyMgmt: 80,
  parkingMonthlyRent: 350,

  // 物业、水电、燃气与供暖
  propertyFeePerSqm: 2.8,
  monthlyWater: 80,
  monthlyElectricity: 220,
  monthlyGas: 90,
  heatingFeePerSqm: 0,
  monthlyOther: 60
});

function hydrateFromProps() {
  form.customerName = props.customerName || "";
  form.projectName = props.project?.projectName || "";
  form.unitLabel = props.unit?.unitLabel || "";
  form.layoutText = props.unit?.layoutText || "";
  form.areaSqm = props.unit?.areaSqm != null && Number(props.unit.areaSqm) > 0 ? Number(props.unit.areaSqm) : 100;
  form.listPrice = props.unit?.totalPrice != null && Number(props.unit.totalPrice) > 0 ? Number(props.unit.totalPrice) : 1000000;
  const dossierPropFee = Number(props.project?.dossier?.facts?.propertyFee);
  if (Number.isFinite(dossierPropFee) && dossierPropFee > 0) {
    form.propertyFeePerSqm = dossierPropFee;
  }
  const heatingText = String(props.project?.dossier?.facts?.heating || "");
  if (heatingText.includes("供暖") || heatingText.includes("地暖")) {
    form.heatingFeePerSqm = 26;
  }
}

watch(
  () => [props.modelValue, props.unit?.id, props.project?.id] as const,
  ([open]) => {
    if (open) hydrateFromProps();
  },
  { immediate: true }
);

// 1. 折后房款
const dealPrice = computed(() => {
  const discounted = form.listPrice * (Math.max(1, Math.min(100, form.discountPct)) / 100) - Math.max(0, form.extraDeduction || 0);
  return Math.max(0, Math.round(discounted));
});

const unitPricePerSqm = computed(() => (form.areaSqm > 0 ? Math.round(dealPrice.value / form.areaSqm) : 0));

// 2. 首付、贷款与月供
const downPayment = computed(() => {
  if (form.payMode === "FULL") return dealPrice.value;
  return Math.round(dealPrice.value * (Math.max(10, Math.min(90, form.downPaymentPct)) / 100));
});

const totalLoan = computed(() => Math.max(0, dealPrice.value - downPayment.value));

function calcEqualInstallment(principal: number, years: number, annualRatePct: number) {
  if (principal <= 0) return { monthly: 0, totalInterest: 0 };
  const r = annualRatePct / 100 / 12;
  const n = Math.max(1, years * 12);
  const f = Math.pow(1 + r, n);
  const monthly = (principal * r * f) / (f - 1);
  return { monthly: Math.round(monthly), totalInterest: Math.round(monthly * n - principal) };
}

function calcEqualPrincipal(principal: number, years: number, annualRatePct: number) {
  if (principal <= 0) return { firstMonth: 0, monthlyDecrease: 0, totalInterest: 0 };
  const r = annualRatePct / 100 / 12;
  const n = Math.max(1, years * 12);
  const perPrincipal = principal / n;
  const firstMonth = perPrincipal + principal * r;
  const monthlyDecrease = perPrincipal * r;
  const totalInterest = ((n + 1) * principal * r) / 2;
  return {
    firstMonth: Math.round(firstMonth),
    monthlyDecrease: Math.round(monthlyDecrease * 10) / 10,
    totalInterest: Math.round(totalInterest)
  };
}

const loanSummary = computed(() => {
  if (form.payMode === "FULL" || totalLoan.value <= 0) {
    return { monthly: 0, monthlyDecrease: 0, totalInterest: 0, providentPart: 0, commercialPart: 0 };
  }
  let prov = 0;
  let comm = 0;
  if (form.payMode === "PROVIDENT") {
    prov = totalLoan.value;
  } else if (form.payMode === "COMBINED") {
    prov = Math.min(totalLoan.value, Math.max(0, form.providentLoanAmount || 0));
    comm = Math.max(0, totalLoan.value - prov);
  } else {
    comm = totalLoan.value;
  }

  if (form.repayMethod === "EQUAL_INSTALLMENT") {
    const p = calcEqualInstallment(prov, form.loanYears, form.providentRatePct);
    const c = calcEqualInstallment(comm, form.loanYears, form.commercialRatePct);
    return {
      monthly: p.monthly + c.monthly,
      monthlyDecrease: 0,
      totalInterest: p.totalInterest + c.totalInterest,
      providentPart: prov,
      commercialPart: comm
    };
  }
  const p = calcEqualPrincipal(prov, form.loanYears, form.providentRatePct);
  const c = calcEqualPrincipal(comm, form.loanYears, form.commercialRatePct);
  return {
    monthly: p.firstMonth + c.firstMonth,
    monthlyDecrease: Math.round((p.monthlyDecrease + c.monthlyDecrease) * 10) / 10,
    totalInterest: p.totalInterest + c.totalInterest,
    providentPart: prov,
    commercialPart: comm
  };
});

// 3. 契税（2025-2026 140㎡ 政策）与交房前期费用
const autoDeedTaxPct = computed(() => {
  if (form.homeCount === 1) return form.areaSqm <= 140 ? 1.0 : 1.5;
  if (form.homeCount === 2) return form.areaSqm <= 140 ? 1.0 : 2.0;
  return 3.0;
});

const effectiveDeedTaxPct = computed(() =>
  form.deedTaxRateOverride != null && form.deedTaxRateOverride >= 0 ? form.deedTaxRateOverride : autoDeedTaxPct.value
);

const deedTaxAmount = computed(() => Math.round(dealPrice.value * (effectiveDeedTaxPct.value / 100)));
const maintenanceFund = computed(() => Math.round(form.areaSqm * Math.max(0, form.maintenanceFeePerSqm || 0)));
const monthlyPropertyFee = computed(() => Math.round(form.areaSqm * Math.max(0, form.propertyFeePerSqm || 0)));
const prepaidPropertyFee = computed(() => monthlyPropertyFee.value * Math.max(0, form.prepaidPropertyMonths || 0));

// 4. 车位与水电燃气供暖持有成本
const parkingBuyCost = computed(() => (form.parkingMode === "BUY" ? Math.max(0, form.parkingPrice || 0) : 0));
const parkingDeedTax = computed(() =>
  form.parkingMode === "BUY" ? Math.round(parkingBuyCost.value * (Math.max(0, form.parkingDeedTaxPct || 0) / 100)) : 0
);
const monthlyParkingCost = computed(() => {
  if (form.parkingMode === "BUY") return Math.max(0, form.parkingMonthlyMgmt || 0);
  if (form.parkingMode === "RENT") return Math.max(0, form.parkingMonthlyRent || 0);
  return 0;
});

const annualHeatingFee = computed(() => Math.round(form.areaSqm * Math.max(0, form.heatingFeePerSqm || 0)));
const monthlyHeatingAvg = computed(() => Math.round(annualHeatingFee.value / 12));
const monthlyUtilities = computed(
  () => Math.max(0, form.monthlyWater || 0) + Math.max(0, form.monthlyElectricity || 0) + Math.max(0, form.monthlyGas || 0) + Math.max(0, form.monthlyOther || 0)
);

// 两大核心总计
const initialCashRequired = computed(
  () =>
    downPayment.value +
    deedTaxAmount.value +
    maintenanceFund.value +
    Math.max(0, form.registrationFee || 0) +
    Math.max(0, form.agencyMiscFee || 0) +
    prepaidPropertyFee.value +
    parkingBuyCost.value +
    parkingDeedTax.value
);

const monthlyHoldingCost = computed(
  () => loanSummary.value.monthly + monthlyPropertyFee.value + monthlyParkingCost.value + monthlyUtilities.value + monthlyHeatingAvg.value
);

const payModeLabel = computed(() => {
  if (form.payMode === "FULL") return "一次性全款";
  if (form.payMode === "PROVIDENT") return "纯公积金贷款";
  if (form.payMode === "COMBINED") return "商贷+公积金组合贷";
  return "商业按揭贷款";
});

const wechatQuoteText = computed(() => {
  const lines = [
    `【天枢置业计划书与全成本报价单】`,
    `项目房源：${form.projectName || "在售项目"} ${form.unitLabel || ""}${form.layoutText ? `（${form.layoutText} / ${form.areaSqm}㎡）` : `（${form.areaSqm}㎡）`}`,
    form.customerName ? `尊贵客户：${form.customerName}` : "",
    ``,
    `一、房款与付款方案`,
    `• 房屋表价：${formatExactMoney(form.listPrice)}，折后成交价：${formatExactMoney(dealPrice.value)}（折合单价 ¥${unitPricePerSqm.value}/㎡）`,
    `• 付款方式：${payModeLabel.value}（${form.repayMethod === "EQUAL_INSTALLMENT" ? "等额本息" : "等额本金"}）`,
    `• 首付款：${formatExactMoney(downPayment.value)}${form.payMode !== "FULL" ? `（${form.downPaymentPct}%），贷款额：${formatExactMoney(totalLoan.value)}（${form.loanYears}年）` : ""}`,
    form.payMode !== "FULL"
      ? `• 参考月供：¥${loanSummary.value.monthly}/月${loanSummary.value.monthlyDecrease ? `（首月，每月递减约¥${loanSummary.value.monthlyDecrease}）` : ""}，总利息约 ${formatExactMoney(loanSummary.value.totalInterest)}`
      : "",
    ``,
    `二、税费与交房前期费用`,
    `• 契税（${effectiveDeedTaxPct.value}%，按现行140㎡标准）：${formatExactMoney(deedTaxAmount.value)}`,
    `• 住宅专项维修资金：${formatExactMoney(maintenanceFund.value)}（按 ¥${form.maintenanceFeePerSqm}/㎡）`,
    `• 登记及杂费：${formatExactMoney((form.registrationFee || 0) + (form.agencyMiscFee || 0))}`,
    `• 交房预缴物业费（${form.prepaidPropertyMonths}个月）：${formatExactMoney(prepaidPropertyFee.value)}`,
    form.parkingMode === "BUY" ? `• 产权车位及车位契税：${formatExactMoney(parkingBuyCost.value + parkingDeedTax.value)}` : "",
    `▶ 拿钥匙前初期总现金准备：${formatExactMoney(initialCashRequired.value)}`,
    ``,
    `三、入住后每月持有成本估算`,
    `• 物业费：¥${monthlyPropertyFee.value}/月（¥${form.propertyFeePerSqm}/㎡·月）`,
    form.parkingMode !== "NONE" ? `• 车位${form.parkingMode === "BUY" ? "管理费" : "租金"}：¥${monthlyParkingCost.value}/月` : "",
    `• 水电燃气及宽带估算：¥${monthlyUtilities.value}/月（水¥${form.monthlyWater}+电¥${form.monthlyElectricity}+燃气¥${form.monthlyGas}+其他¥${form.monthlyOther}）`,
    annualHeatingFee.value > 0 ? `• 供暖费：¥${annualHeatingFee.value}/年（折合 ¥${monthlyHeatingAvg.value}/月）` : "",
    `▶ 入住后月均总支出（含月供）：¥${monthlyHoldingCost.value}/月`,
    ``,
    `注：以上税费、按揭利率及水电物业费用供置业测算参考，最终以网签合同、银行审批及税局/物业公示为准。`
  ];
  return lines.filter((l, i, arr) => !(l === "" && arr[i - 1] === "")).join("\n");
});

async function copyQuoteText() {
  try {
    await navigator.clipboard.writeText(wechatQuoteText.value);
    ElMessage.success("已复制客户微信版《置业全成本报价单》");
  } catch {
    ElMessage.warning("请手动复制下方报价单内容");
  }
}

function printQuoteSheet() {
  const win = window.open("", "_blank", "width=900,height=780");
  if (!win) {
    ElMessage.warning("请允许浏览器弹出打印窗口");
    return;
  }
  const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<title>置业计划书与全成本报价单 - ${form.projectName} ${form.unitLabel}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif; color: #0f172a; margin: 28px 36px; line-height: 1.55; }
  h1 { font-size: 20px; margin: 0 0 6px; text-align: center; }
  .sub { text-align: center; color: #475569; font-size: 12px; margin-bottom: 18px; }
  .kpi { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 18px; }
  .kpi div { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px 12px; background: #f8fafc; }
  .kpi span { display: block; font-size: 11px; color: #64748b; }
  .kpi strong { font-size: 18px; color: #1d4ed8; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 14px; font-size: 12.5px; }
  th, td { border: 1px solid #cbd5e1; padding: 7px 10px; text-align: left; }
  th { background: #f1f5f9; font-weight: 600; }
  .num { text-align: right; font-variant-numeric: tabular-nums; font-weight: 600; }
  .foot { font-size: 11px; color: #64748b; margin-top: 14px; border-top: 1px dashed #cbd5e1; padding-top: 8px; }
</style>
</head>
<body>
  <h1>天枢置业计划书与全成本报价单</h1>
  <div class="sub">项目：${form.projectName || "-"} ｜ 房号：${form.unitLabel || "-"} ｜ 户型：${form.layoutText || "-"} ｜ 建面：${form.areaSqm}㎡ ｜ 生成日期：${new Date().toLocaleDateString("zh-CN")}</div>
  <div class="kpi">
    <div><span>折后成交总价</span><strong>${formatExactMoney(dealPrice.value)}</strong></div>
    <div><span>拿钥匙前初期总现金准备</span><strong>${formatExactMoney(initialCashRequired.value)}</strong></div>
    <div><span>入住后月均总支出（含月供）</span><strong>¥${monthlyHoldingCost.value}/月</strong></div>
  </div>
  <table>
    <thead><tr><th>类别</th><th>费用项目</th><th>计费说明</th><th class="num">金额</th></tr></thead>
    <tbody>
      <tr><td>房款</td><td>折后成交总价</td><td>表价 ${formatExactMoney(form.listPrice)} × ${form.discountPct}% - 优惠 ¥${form.extraDeduction}（单价 ¥${unitPricePerSqm.value}/㎡）</td><td class="num">${formatExactMoney(dealPrice.value)}</td></tr>
      <tr><td>付款</td><td>首付款（${payModeLabel.value}）</td><td>首付比例 ${form.payMode === "FULL" ? "100%" : form.downPaymentPct + "%"}</td><td class="num">${formatExactMoney(downPayment.value)}</td></tr>
      <tr><td>按揭</td><td>贷款本金与参考月供</td><td>贷款 ${formatExactMoney(totalLoan.value)} / ${form.loanYears}年 / 总利息约 ${formatExactMoney(loanSummary.value.totalInterest)}</td><td class="num">¥${loanSummary.value.monthly}/月</td></tr>
      <tr><td>税费</td><td>契税</td><td>按现行140㎡标准（${effectiveDeedTaxPct.value}%）</td><td class="num">${formatExactMoney(deedTaxAmount.value)}</td></tr>
      <tr><td>代收</td><td>住宅专项维修资金</td><td>${form.areaSqm}㎡ × ¥${form.maintenanceFeePerSqm}/㎡</td><td class="num">${formatExactMoney(maintenanceFund.value)}</td></tr>
      <tr><td>代收</td><td>不动产登记及杂费</td><td>登记费 ¥${form.registrationFee} + 其他 ¥${form.agencyMiscFee}</td><td class="num">${formatExactMoney((form.registrationFee || 0) + (form.agencyMiscFee || 0))}</td></tr>
      <tr><td>物业</td><td>交房预缴物业费</td><td>¥${form.propertyFeePerSqm}/㎡·月 × ${form.areaSqm}㎡ × ${form.prepaidPropertyMonths}个月</td><td class="num">${formatExactMoney(prepaidPropertyFee.value)}</td></tr>
      <tr><td>车位</td><td>车位购置与契税</td><td>${form.parkingMode === "BUY" ? "购买产权车位含契税" : form.parkingMode === "RENT" ? "租赁车位（月租 ¥" + form.parkingMonthlyRent + "）" : "暂未配置车位"}</td><td class="num">${formatExactMoney(parkingBuyCost.value + parkingDeedTax.value)}</td></tr>
      <tr><td>持有</td><td>月度日常持有费用（不含月供）</td><td>物业 ¥${monthlyPropertyFee.value} + 车位 ¥${monthlyParkingCost.value} + 水电燃气杂费 ¥${monthlyUtilities.value}${annualHeatingFee.value > 0 ? " + 供暖折月 ¥" + monthlyHeatingAvg.value : ""}</td><td class="num">¥${monthlyPropertyFee.value + monthlyParkingCost.value + monthlyUtilities.value + monthlyHeatingAvg.value}/月</td></tr>
    </tbody>
  </table>
  <div class="foot">免责声明：本报价单仅作购房资金规划与成本测算参考，具体成交价格、折扣审批、按揭利率、契税及维修资金标准以网签备案合同、贷款银行审批结果及税务/住建部门最新公示为准。</div>
</body>
</html>`;
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 250);
}
</script>

<template>
  <el-dialog v-model="visible" width="1040px" top="4vh" destroy-on-close>
    <template #header>
      <div class="qs-head">
        <el-icon style="color: #2563eb"><Document /></el-icon>
        <span>专业置业计划书 &amp; 全成本报价单生成器</span>
        <el-tag v-if="form.projectName" size="small" type="primary" effect="plain">{{ form.projectName }} {{ form.unitLabel }}</el-tag>
      </div>
    </template>

    <!-- 顶部三大核心总计看板 -->
    <section class="qs-summary-strip">
      <div class="qs-kpi">
        <span>折后成交总价（单价 ¥{{ unitPricePerSqm }}/㎡）</span>
        <strong>{{ formatExactMoney(dealPrice) }}</strong>
      </div>
      <div class="qs-kpi is-primary">
        <span>拿钥匙前初期总现金准备（首付+税费+维修基金+车位+预缴物业）</span>
        <strong>{{ formatExactMoney(initialCashRequired) }}</strong>
      </div>
      <div class="qs-kpi is-emerald">
        <span>入住后每月固定总支出（月供+物业+车位+水电燃气+供暖）</span>
        <strong>¥{{ monthlyHoldingCost }}/月</strong>
      </div>
    </section>

    <div class="qs-grid">
      <!-- 1. 房款与按揭 -->
      <section class="qs-card">
        <h4>一、房款、折扣与按揭月供</h4>
        <el-row :gutter="10">
          <el-col :sm="8"><label class="qs-f"><span>建筑面积(㎡)</span><el-input-number v-model="form.areaSqm" :min="1" :precision="2" :controls="false" size="small" style="width: 100%" /></label></el-col>
          <el-col :sm="8"><label class="qs-f"><span>房屋表价(元)</span><el-input-number v-model="form.listPrice" :min="1" :precision="0" :controls="false" size="small" style="width: 100%" /></label></el-col>
          <el-col :sm="8"><label class="qs-f"><span>案场折扣(%)</span><el-input-number v-model="form.discountPct" :min="50" :max="100" :precision="2" :controls="false" size="small" style="width: 100%" /></label></el-col>
          <el-col :sm="8"><label class="qs-f"><span>额外立减优惠(元)</span><el-input-number v-model="form.extraDeduction" :min="0" :precision="0" :controls="false" size="small" style="width: 100%" /></label></el-col>
          <el-col :sm="8">
            <label class="qs-f">
              <span>付款方式</span>
              <el-select v-model="form.payMode" size="small" style="width: 100%">
                <el-option value="COMMERCIAL" label="商业按揭贷款" />
                <el-option value="PROVIDENT" label="纯公积金贷款" />
                <el-option value="COMBINED" label="商贷+公积金组合" />
                <el-option value="FULL" label="一次性全款" />
              </el-select>
            </label>
          </el-col>
          <el-col v-if="form.payMode !== 'FULL'" :sm="8">
            <label class="qs-f">
              <span>还款方式</span>
              <el-select v-model="form.repayMethod" size="small" style="width: 100%">
                <el-option value="EQUAL_INSTALLMENT" label="等额本息（月供固定）" />
                <el-option value="EQUAL_PRINCIPAL" label="等额本金（逐月递减）" />
              </el-select>
            </label>
          </el-col>
          <template v-if="form.payMode !== 'FULL'">
            <el-col :sm="8"><label class="qs-f"><span>首付比例(%)</span><el-input-number v-model="form.downPaymentPct" :min="15" :max="90" :controls="false" size="small" style="width: 100%" /></label></el-col>
            <el-col :sm="8"><label class="qs-f"><span>贷款年限(年)</span><el-input-number v-model="form.loanYears" :min="5" :max="30" :controls="false" size="small" style="width: 100%" /></label></el-col>
            <el-col :sm="8"><label class="qs-f"><span>商贷利率(%)</span><el-input-number v-model="form.commercialRatePct" :min="1" :max="8" :precision="2" :controls="false" size="small" style="width: 100%" /></label></el-col>
            <el-col v-if="form.payMode === 'PROVIDENT' || form.payMode === 'COMBINED'" :sm="8">
              <label class="qs-f"><span>公积金利率(%)</span><el-input-number v-model="form.providentRatePct" :min="1" :max="6" :precision="2" :controls="false" size="small" style="width: 100%" /></label>
            </el-col>
            <el-col v-if="form.payMode === 'COMBINED'" :sm="8">
              <label class="qs-f"><span>公积金贷款额(元)</span><el-input-number v-model="form.providentLoanAmount" :min="0" :precision="0" :controls="false" size="small" style="width: 100%" /></label>
            </el-col>
          </template>
        </el-row>
        <div class="qs-sub-result">
          <span>首付：<b>{{ formatExactMoney(downPayment) }}</b></span>
          <span v-if="form.payMode !== 'FULL'">贷款：<b>{{ formatExactMoney(totalLoan) }}</b></span>
          <span v-if="form.payMode !== 'FULL'">月供：<b>¥{{ loanSummary.monthly }}/月</b>{{ loanSummary.monthlyDecrease ? `（递减¥${loanSummary.monthlyDecrease}）` : "" }}</span>
          <span v-if="form.payMode !== 'FULL'">总利息：<b>{{ formatExactMoney(loanSummary.totalInterest) }}</b></span>
        </div>
      </section>

      <!-- 2. 税费、维修基金与交房前期费用 -->
      <section class="qs-card">
        <h4>二、税费与交房代收费用（按 140㎡ 契税新政）</h4>
        <el-row :gutter="10">
          <el-col :sm="8">
            <label class="qs-f">
              <span>家庭购房套数</span>
              <el-select v-model="form.homeCount" size="small" style="width: 100%">
                <el-option :value="1" label="首套房（≤140㎡ 1%）" />
                <el-option :value="2" label="二套房（≤140㎡ 1%）" />
                <el-option :value="3" label="三套及以上（3%）" />
              </el-select>
            </label>
          </el-col>
          <el-col :sm="8"><label class="qs-f"><span>契税税率(%) 自动{{ autoDeedTaxPct }}%</span><el-input-number v-model="form.deedTaxRateOverride" :min="0" :max="5" :precision="2" :controls="false" placeholder="默认按政策" size="small" style="width: 100%" /></label></el-col>
          <el-col :sm="8"><label class="qs-f"><span>维修基金(元/㎡)</span><el-input-number v-model="form.maintenanceFeePerSqm" :min="0" :precision="0" :controls="false" size="small" style="width: 100%" /></label></el-col>
          <el-col :sm="8"><label class="qs-f"><span>不动产登记费(元)</span><el-input-number v-model="form.registrationFee" :min="0" :controls="false" size="small" style="width: 100%" /></label></el-col>
          <el-col :sm="8"><label class="qs-f"><span>权证/抵押杂费(元)</span><el-input-number v-model="form.agencyMiscFee" :min="0" :controls="false" size="small" style="width: 100%" /></label></el-col>
          <el-col :sm="8"><label class="qs-f"><span>交房预缴物业(月)</span><el-input-number v-model="form.prepaidPropertyMonths" :min="0" :max="24" :controls="false" size="small" style="width: 100%" /></label></el-col>
        </el-row>
        <div class="qs-sub-result">
          <span>契税：<b>{{ formatExactMoney(deedTaxAmount) }}</b></span>
          <span>维修基金：<b>{{ formatExactMoney(maintenanceFund) }}</b></span>
          <span>预缴物业费：<b>{{ formatExactMoney(prepaidPropertyFee) }}</b></span>
        </div>
      </section>

      <!-- 3. 车位与物业水电燃气供暖 -->
      <section class="qs-card qs-card--full">
        <h4>三、车位配置 + 入住后物业、水电燃气与供暖成本</h4>
        <el-row :gutter="10">
          <el-col :sm="6">
            <label class="qs-f">
              <span>车位方案</span>
              <el-select v-model="form.parkingMode" size="small" style="width: 100%">
                <el-option value="NONE" label="暂不配置车位" />
                <el-option value="BUY" label="购买产权车位" />
                <el-option value="RENT" label="按月租赁车位" />
              </el-select>
            </label>
          </el-col>
          <el-col v-if="form.parkingMode === 'BUY'" :sm="6"><label class="qs-f"><span>车位总价(元)</span><el-input-number v-model="form.parkingPrice" :min="0" :controls="false" size="small" style="width: 100%" /></label></el-col>
          <el-col v-if="form.parkingMode === 'BUY'" :sm="6"><label class="qs-f"><span>车位契税(%)</span><el-input-number v-model="form.parkingDeedTaxPct" :min="0" :max="5" :precision="1" :controls="false" size="small" style="width: 100%" /></label></el-col>
          <el-col v-if="form.parkingMode === 'BUY'" :sm="6"><label class="qs-f"><span>车位管理费(元/月)</span><el-input-number v-model="form.parkingMonthlyMgmt" :min="0" :controls="false" size="small" style="width: 100%" /></label></el-col>
          <el-col v-if="form.parkingMode === 'RENT'" :sm="6"><label class="qs-f"><span>车位月租金(元/月)</span><el-input-number v-model="form.parkingMonthlyRent" :min="0" :controls="false" size="small" style="width: 100%" /></label></el-col>

          <el-col :sm="4"><label class="qs-f"><span>物业费(元/㎡·月)</span><el-input-number v-model="form.propertyFeePerSqm" :min="0" :precision="2" :controls="false" size="small" style="width: 100%" /></label></el-col>
          <el-col :sm="4"><label class="qs-f"><span>水费估算(元/月)</span><el-input-number v-model="form.monthlyWater" :min="0" :controls="false" size="small" style="width: 100%" /></label></el-col>
          <el-col :sm="4"><label class="qs-f"><span>电费估算(元/月)</span><el-input-number v-model="form.monthlyElectricity" :min="0" :controls="false" size="small" style="width: 100%" /></label></el-col>
          <el-col :sm="4"><label class="qs-f"><span>燃气费(元/月)</span><el-input-number v-model="form.monthlyGas" :min="0" :controls="false" size="small" style="width: 100%" /></label></el-col>
          <el-col :sm="4"><label class="qs-f"><span>供暖费(元/㎡·季)</span><el-input-number v-model="form.heatingFeePerSqm" :min="0" :precision="1" :controls="false" size="small" style="width: 100%" /></label></el-col>
          <el-col :sm="4"><label class="qs-f"><span>宽带/其他(元/月)</span><el-input-number v-model="form.monthlyOther" :min="0" :controls="false" size="small" style="width: 100%" /></label></el-col>
        </el-row>
        <div class="qs-sub-result">
          <span>月物业费：<b>¥{{ monthlyPropertyFee }}/月</b>（年 ¥{{ monthlyPropertyFee * 12 }}）</span>
          <span>车位月费：<b>¥{{ monthlyParkingCost }}/月</b></span>
          <span>水电燃气杂费：<b>¥{{ monthlyUtilities }}/月</b></span>
          <span v-if="annualHeatingFee > 0">供暖费：<b>¥{{ annualHeatingFee }}/季</b>（折合 ¥{{ monthlyHeatingAvg }}/月）</span>
        </div>
      </section>
    </div>

    <template #footer>
      <el-button @click="visible = false">关闭</el-button>
      <el-button type="success" plain :icon="CopyDocument" @click="copyQuoteText">复制客户微信版报价单</el-button>
      <el-button type="primary" :icon="Printer" @click="printQuoteSheet">打印 / 导出 PDF 报价单</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.qs-head {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 16px;
  font-weight: 700;
}

.qs-summary-strip {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  margin-bottom: 12px;
}

.qs-kpi {
  padding: 12px 14px;
  border-radius: 10px;
  background: var(--el-fill-color-light);
  border: 1px solid var(--el-border-color-lighter);
}

.qs-kpi.is-primary {
  background: linear-gradient(135deg, #eff6ff 0%, #ffffff 100%);
  border-color: #bfdbfe;
}

.qs-kpi.is-emerald {
  background: linear-gradient(135deg, #ecfdf5 0%, #ffffff 100%);
  border-color: #a7f3d0;
}

.qs-kpi span {
  display: block;
  font-size: 11px;
  color: var(--el-text-color-secondary);
  margin-bottom: 4px;
}

.qs-kpi strong {
  font-size: 20px;
  font-weight: 800;
  color: #0f172a;
}

.qs-kpi.is-primary strong {
  color: #1d4ed8;
}

.qs-kpi.is-emerald strong {
  color: #047857;
}

.qs-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.qs-card {
  padding: 12px 14px;
  border-radius: 10px;
  background: var(--el-fill-color-lighter);
  border: 1px solid var(--el-border-color-lighter);
}

.qs-card--full {
  grid-column: 1 / -1;
}

.qs-card h4 {
  margin: 0 0 10px;
  font-size: 13px;
  font-weight: 700;
}

.qs-f {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 8px;
  font-size: 11.5px;
  color: var(--el-text-color-regular);
}

.qs-sub-result {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  margin-top: 6px;
  padding-top: 8px;
  border-top: 1px dashed var(--el-border-color);
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.qs-sub-result b {
  color: var(--el-text-color-primary);
}

@media (max-width: 820px) {
  .qs-summary-strip,
  .qs-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
