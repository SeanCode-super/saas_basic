import { useEffect, useMemo, useState } from "react";
import { Button, Input, Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import AppModal from "@/components/AppModal";
import "./batch-b.scss";

export interface ReMobileQuoteSheetProps {
  visible: boolean;
  projectName?: string;
  unitLabel?: string;
  areaSqm?: number;
  totalPrice?: number;
  onClose: () => void;
}

interface LoanSchedule {
  firstMonth: number;
  monthlyDecrease: number;
  totalInterest: number;
  totalRepayment: number;
}

function calcPart(
  principal: number,
  annualPct: number,
  years: number,
  method: "EQUAL_PAYMENT" | "EQUAL_PRINCIPAL"
): LoanSchedule {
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

export default function ReMobileQuoteSheet({
  visible,
  projectName,
  unitLabel,
  areaSqm,
  totalPrice,
  onClose
}: ReMobileQuoteSheetProps) {
  const [showHoldingSettings, setShowHoldingSettings] = useState(false);
  const [homeTier, setHomeTier] = useState<"FIRST" | "SECOND">("FIRST");
  const [loanMode, setLoanMode] = useState<"COMMERCIAL" | "PROVIDENT" | "COMBO" | "FULL">("COMMERCIAL");
  const [repayMethod, setRepayMethod] = useState<"EQUAL_PAYMENT" | "EQUAL_PRINCIPAL">("EQUAL_PAYMENT");
  const [discountMode, setDiscountMode] = useState<"AMOUNT" | "RATE">("AMOUNT");
  const [discountAmount, setDiscountAmount] = useState("0");
  const [discountRate, setDiscountRate] = useState("100");
  const [downPaymentPct, setDownPaymentPct] = useState("15");
  const [loanYears, setLoanYears] = useState("30");
  const [commercialRate, setCommercialRate] = useState("3.05");
  const [providentRate, setProvidentRate] = useState("2.6");
  const [providentWan, setProvidentWan] = useState("120");
  const [parkingPrice, setParkingPrice] = useState("0");
  const [propertyFeePerSqm, setPropertyFeePerSqm] = useState("2.8");
  const [monthlyUtilities, setMonthlyUtilities] = useState("320");
  const [heatingFeePerSqm, setHeatingFeePerSqm] = useState("24");

  useEffect(() => {
    if (visible) {
      setDiscountAmount("0");
      setDiscountRate("100");
    }
  }, [visible]);

  function selectHomeTier(tier: "FIRST" | "SECOND") {
    setHomeTier(tier);
    if (tier === "FIRST") {
      setDownPaymentPct("15");
      setCommercialRate("3.05");
      setProvidentRate("2.6");
    } else {
      setDownPaymentPct("25");
      setCommercialRate("3.45");
      setProvidentRate("3.075");
    }
  }

  const area = Math.max(1, Number(areaSqm || 98));
  const baseTotal = Math.max(0, Number(totalPrice || 0));
  const numDiscountAmount = Number(discountAmount || 0);
  const numDiscountRate = Number(discountRate || 100);
  const numDownPct = Number(downPaymentPct || 15);
  const numYears = Number(loanYears || 30);
  const numCommRate = Number(commercialRate || 0);
  const numProvRate = Number(providentRate || 0);
  const numProvWan = Number(providentWan || 0);
  const numParking = Number(parkingPrice || 0);
  const numPropFee = Number(propertyFeePerSqm || 0);
  const numUtilities = Number(monthlyUtilities || 0);
  const numHeating = Number(heatingFeePerSqm || 0);

  const dealTotal =
    discountMode === "RATE"
      ? Math.round((baseTotal * Math.min(100, Math.max(10, numDiscountRate))) / 100)
      : Math.max(0, baseTotal - numDiscountAmount);

  const savedByDiscount = Math.max(0, baseTotal - dealTotal);
  const unitPrice = Math.round(dealTotal / area);
  const deedTaxRate = area <= 140 ? 0.01 : homeTier === "FIRST" ? 0.015 : 0.02;
  const deedTax = Math.round(dealTotal * deedTaxRate);
  const repairFund = Math.round(area * 100);
  const stampAndReg = 80;

  const downPayment =
    loanMode === "FULL"
      ? dealTotal
      : Math.round((dealTotal * Math.min(90, Math.max(10, numDownPct))) / 100);
  const loanTotal = Math.max(0, dealTotal - downPayment);

  const providentPrincipal =
    loanMode === "PROVIDENT"
      ? loanTotal
      : loanMode === "COMBO"
        ? Math.min(loanTotal, Math.max(0, Math.round(numProvWan * 10000)))
        : 0;
  const commercialPrincipal =
    loanMode === "COMMERCIAL"
      ? loanTotal
      : loanMode === "COMBO"
        ? Math.max(0, loanTotal - providentPrincipal)
        : 0;

  const combineSchedules = (method: "EQUAL_PAYMENT" | "EQUAL_PRINCIPAL"): LoanSchedule => {
    if (loanMode === "FULL" || loanTotal <= 0) {
      return { firstMonth: 0, monthlyDecrease: 0, totalInterest: 0, totalRepayment: 0 };
    }
    const years = Math.min(30, Math.max(1, Math.round(numYears || 30)));
    const c = calcPart(commercialPrincipal, numCommRate, years, method);
    const p = calcPart(providentPrincipal, numProvRate, years, method);
    return {
      firstMonth: Math.round(c.firstMonth + p.firstMonth),
      monthlyDecrease: Math.round(c.monthlyDecrease + p.monthlyDecrease),
      totalInterest: Math.round(c.totalInterest + p.totalInterest),
      totalRepayment: Math.round(c.totalRepayment + p.totalRepayment)
    };
  };

  const activeSchedule = useMemo(
    () => combineSchedules(repayMethod),
    [loanMode, loanTotal, numYears, commercialPrincipal, providentPrincipal, numCommRate, numProvRate, repayMethod]
  );
  const equalPaymentInterest = useMemo(
    () => combineSchedules("EQUAL_PAYMENT").totalInterest,
    [loanMode, loanTotal, numYears, commercialPrincipal, providentPrincipal, numCommRate, numProvRate]
  );
  const savedInterestByPrincipal =
    repayMethod === "EQUAL_PRINCIPAL" ? Math.max(0, equalPaymentInterest - activeSchedule.totalInterest) : 0;
  const fullPaySavedInterest =
    loanMode === "FULL"
      ? Math.round(calcPart(Math.round(dealTotal * 0.85), numCommRate, 30, "EQUAL_PAYMENT").totalInterest)
      : 0;

  const yearlyPropertyFee = Math.round(area * numPropFee * 12);
  const yearlyUtilities = Math.round(numUtilities * 12);
  const yearlyHeating = Math.round(area * numHeating);
  const yearlyHolding = yearlyPropertyFee + yearlyUtilities + yearlyHeating;
  const initialCashTotal = downPayment + deedTax + repairFund + stampAndReg + numParking;

  const fmt = (n: number) => `¥${Math.round(n).toLocaleString()}`;
  const fmtWan = (n: number) => `${(n / 10000).toFixed(2).replace(/\.00$/, "")}万`;

  function copyWechatQuote() {
    const modeLabel =
      loanMode === "FULL"
        ? "全款购房"
        : loanMode === "COMMERCIAL"
          ? `商业贷款（利率 ${commercialRate}%）`
          : loanMode === "PROVIDENT"
            ? `公积金贷款（利率 ${providentRate}%）`
            : `组合贷款（公积金 ${fmtWan(providentPrincipal)}@${providentRate}% + 商贷 ${fmtWan(commercialPrincipal)}@${commercialRate}%）`;
    const repayLabel = repayMethod === "EQUAL_PAYMENT" ? "等额本息" : "等额本金";
    const loanLine =
      loanMode === "FULL"
        ? `付款方式：全款购房（对比30年商贷可省利息约 ${fmtWan(fullPaySavedInterest)}）`
        : [
            `付款方式：${modeLabel}`,
            `首付(${downPaymentPct}%)：${fmt(downPayment)} ｜ 贷款总额：${fmt(loanTotal)}（${loanYears}年 · ${repayLabel}）`,
            repayMethod === "EQUAL_PAYMENT"
              ? `每月月供：${fmt(activeSchedule.firstMonth)}/月 ｜ 贷款总利息：${fmt(activeSchedule.totalInterest)}`
              : `首月月供：${fmt(activeSchedule.firstMonth)}/月（每月递减 ${fmt(activeSchedule.monthlyDecrease)}）｜ 总利息：${fmt(activeSchedule.totalInterest)}（省息 ${fmt(savedInterestByPrincipal)}）`
          ].join("\n");

    const text = [
      `【专业置业报价单】${projectName || ""} · ${unitLabel || ""}`,
      `建面：${area}㎡ ｜ 套数政策：${homeTier === "FIRST" ? "首套房" : "二套房"}`,
      `折后总价：${fmt(dealTotal)}（${fmtWan(dealTotal)}，约 ${fmt(unitPrice)}/㎡）${savedByDiscount > 0 ? `，已优惠 ${fmt(savedByDiscount)}` : ""}`,
      loanLine,
      `税费预估：契税(${(deedTaxRate * 100).toFixed(1)}%) ${fmt(deedTax)} + 维修基金 ${fmt(repairFund)} + 登记费 ¥80`,
      numParking > 0 ? `车位预算：${fmt(numParking)}` : "",
      `首期需备资金合计：${fmt(initialCashTotal)}（约 ${fmtWan(initialCashTotal)}）`,
      `年度持有预估：物业 ${fmt(yearlyPropertyFee)} + 水电燃气 ${fmt(yearlyUtilities)} + 供暖 ${fmt(yearlyHeating)} = ${fmt(yearlyHolding)}/年`
    ]
      .filter(Boolean)
      .join("\n");

    void Taro.setClipboardData({
      data: text,
      success: () => {
        void Taro.showToast({ title: "专业报价单已复制，可直接发微信", icon: "success" });
      }
    });
  }

  return (
    <AppModal
      visible={visible}
      title={`专业置业算价单 · ${unitLabel || ""}`}
      confirmText="复制发微信"
      cancelText="关闭"
      onClose={onClose}
      onConfirm={copyWechatQuote}
    >
      <View className="qs-hero">
        <View className="qs-hero-top">
          <Text className="qs-proj">
            {projectName} · {unitLabel}（{area}㎡）
          </Text>
          {savedByDiscount > 0 && <Text className="qs-save-pill">已省 {fmtWan(savedByDiscount)}</Text>}
        </View>
        <View className="qs-hero-price-row">
          <Text className="qs-price">{fmtWan(dealTotal)}</Text>
          <Text className="qs-unit-price">约 {fmt(unitPrice)}/㎡</Text>
        </View>
        <View className="qs-hero-kpis">
          <View className="qs-hk">
            <Text className="qs-hk-label">首期备款</Text>
            <Text className="qs-hk-val">{fmtWan(initialCashTotal)}</Text>
          </View>
          <View className="qs-hk">
            <Text className="qs-hk-label">
              {loanMode === "FULL" ? "全款省息" : repayMethod === "EQUAL_PAYMENT" ? "预估月供" : "首月月供"}
            </Text>
            <Text className="qs-hk-val blue">
              {loanMode === "FULL" ? fmtWan(fullPaySavedInterest) : `${fmt(activeSchedule.firstMonth)}/月`}
            </Text>
          </View>
          <View className="qs-hk">
            <Text className="qs-hk-label">{loanMode === "FULL" ? "贷款金额" : "总利息"}</Text>
            <Text className="qs-hk-val">{loanMode === "FULL" ? "¥0" : fmtWan(activeSchedule.totalInterest)}</Text>
          </View>
        </View>
      </View>

      <View className="qs-modes">
        <View className="qs-row">
          <Text className="qs-row-label">套数</Text>
          <Button
            className={`qs-chip${homeTier === "FIRST" ? " active" : ""}`}
            onClick={() => selectHomeTier("FIRST")}
          >
            首套房
          </Button>
          <Button
            className={`qs-chip${homeTier === "SECOND" ? " active" : ""}`}
            onClick={() => selectHomeTier("SECOND")}
          >
            二套房
          </Button>
        </View>
        <View className="qs-row">
          <Text className="qs-row-label">方式</Text>
          <Button
            className={`qs-chip${loanMode === "COMMERCIAL" ? " active" : ""}`}
            onClick={() => setLoanMode("COMMERCIAL")}
          >
            商贷
          </Button>
          <Button
            className={`qs-chip${loanMode === "PROVIDENT" ? " active" : ""}`}
            onClick={() => setLoanMode("PROVIDENT")}
          >
            公积金
          </Button>
          <Button
            className={`qs-chip${loanMode === "COMBO" ? " active" : ""}`}
            onClick={() => setLoanMode("COMBO")}
          >
            组合贷
          </Button>
          <Button
            className={`qs-chip${loanMode === "FULL" ? " active" : ""}`}
            onClick={() => setLoanMode("FULL")}
          >
            全款
          </Button>
        </View>
        {loanMode !== "FULL" && (
          <View className="qs-row">
            <Text className="qs-row-label">还款</Text>
            <Button
              className={`qs-chip${repayMethod === "EQUAL_PAYMENT" ? " active" : ""}`}
              onClick={() => setRepayMethod("EQUAL_PAYMENT")}
            >
              等额本息
            </Button>
            <Button
              className={`qs-chip${repayMethod === "EQUAL_PRINCIPAL" ? " active" : ""}`}
              onClick={() => setRepayMethod("EQUAL_PRINCIPAL")}
            >
              等额本金
            </Button>
          </View>
        )}
      </View>

      <View className="qs-grid">
        <View className="qs-field">
          <View className="qs-label-bar">
            <Text>{discountMode === "AMOUNT" ? "优惠直减(元)" : "成交折扣(%)"}</Text>
            <Text
              className="qs-switch-link"
              onClick={() => setDiscountMode(discountMode === "AMOUNT" ? "RATE" : "AMOUNT")}
            >
              切{discountMode === "AMOUNT" ? "折扣" : "直减"}
            </Text>
          </View>
          {discountMode === "AMOUNT" ? (
            <Input
              value={discountAmount}
              type="digit"
              className="qs-input"
              onInput={(e) => setDiscountAmount(e.detail.value)}
            />
          ) : (
            <Input
              value={discountRate}
              type="digit"
              className="qs-input"
              placeholder="如 98"
              onInput={(e) => setDiscountRate(e.detail.value)}
            />
          )}
        </View>

        {loanMode !== "FULL" && (
          <View className="qs-field">
            <Text>首付比例(%)</Text>
            <Input
              value={downPaymentPct}
              type="digit"
              className="qs-input"
              onInput={(e) => setDownPaymentPct(e.detail.value)}
            />
          </View>
        )}

        {loanMode !== "FULL" && (
          <View className="qs-field">
            <Text>贷款年限(年)</Text>
            <Input
              value={loanYears}
              type="number"
              className="qs-input"
              onInput={(e) => setLoanYears(e.detail.value)}
            />
          </View>
        )}

        {(loanMode === "COMMERCIAL" || loanMode === "COMBO") && (
          <View className="qs-field">
            <Text>商贷利率(%)</Text>
            <Input
              value={commercialRate}
              type="digit"
              className="qs-input"
              onInput={(e) => setCommercialRate(e.detail.value)}
            />
          </View>
        )}

        {(loanMode === "PROVIDENT" || loanMode === "COMBO") && (
          <View className="qs-field">
            <Text>公积金利率(%)</Text>
            <Input
              value={providentRate}
              type="digit"
              className="qs-input"
              onInput={(e) => setProvidentRate(e.detail.value)}
            />
          </View>
        )}

        {loanMode === "COMBO" && (
          <View className="qs-field">
            <Text>公积金贷款(万)</Text>
            <Input
              value={providentWan}
              type="digit"
              className="qs-input"
              onInput={(e) => setProvidentWan(e.detail.value)}
            />
          </View>
        )}
      </View>

      {loanMode !== "FULL" && (
        <View className="qs-section-card">
          <View className="qs-sec-head">
            <Text className="qs-sec-title">贷款与还款明细</Text>
            {savedInterestByPrincipal > 0 && (
              <Text className="qs-sec-badge green">比等额本息省 {fmtWan(savedInterestByPrincipal)}</Text>
            )}
          </View>
          <View className="qs-kv-grid">
            <View className="qs-kv">
              <Text className="qs-k">贷款总额</Text>
              <Text className="qs-v">{fmt(loanTotal)}</Text>
            </View>
            <View className="qs-kv">
              <Text className="qs-k">本息总额</Text>
              <Text className="qs-v">{fmt(activeSchedule.totalRepayment)}</Text>
            </View>
            {loanMode === "COMBO" && (
              <View className="qs-kv">
                <Text className="qs-k">公积金部分</Text>
                <Text className="qs-v">{fmt(providentPrincipal)}</Text>
              </View>
            )}
            {loanMode === "COMBO" && (
              <View className="qs-kv">
                <Text className="qs-k">商业贷款部分</Text>
                <Text className="qs-v">{fmt(commercialPrincipal)}</Text>
              </View>
            )}
            <View className="qs-kv">
              <Text className="qs-k">总支付利息</Text>
              <Text className="qs-v">{fmt(activeSchedule.totalInterest)}</Text>
            </View>
            <View className="qs-kv">
              <Text className="qs-k">{repayMethod === "EQUAL_PAYMENT" ? "每月固定月供" : "每月递减金额"}</Text>
              <Text className="qs-v blue">
                {repayMethod === "EQUAL_PAYMENT"
                  ? `${fmt(activeSchedule.firstMonth)}/月`
                  : `-${fmt(activeSchedule.monthlyDecrease)}/月`}
              </Text>
            </View>
          </View>
        </View>
      )}

      <View className="qs-section-card">
        <View className="qs-sec-head">
          <Text className="qs-sec-title">首期资金与税费</Text>
          <Text className="qs-sec-badge blue">合计 {fmt(initialCashTotal)}</Text>
        </View>
        <View className="qs-kv-grid">
          <View className="qs-kv">
            <Text className="qs-k">{loanMode === "FULL" ? "全款房款" : `首付款(${downPaymentPct}%)`}</Text>
            <Text className="qs-v">{fmt(downPayment)}</Text>
          </View>
          <View className="qs-kv">
            <Text className="qs-k">契税({(deedTaxRate * 100).toFixed(1)}%)</Text>
            <Text className="qs-v">{fmt(deedTax)}</Text>
          </View>
          <View className="qs-kv">
            <Text className="qs-k">公共维修基金</Text>
            <Text className="qs-v">{fmt(repairFund)}</Text>
          </View>
          <View className="qs-kv">
            <Text className="qs-k">车位/登记费</Text>
            <Text className="qs-v">{fmt(numParking + stampAndReg)}</Text>
          </View>
        </View>
      </View>

      <View className="qs-section-card">
        <View className="qs-sec-head" onClick={() => setShowHoldingSettings(!showHoldingSettings)}>
          <Text className="qs-sec-title">年度持有成本（{fmt(yearlyHolding)}/年）</Text>
          <Text className="qs-switch-link">{showHoldingSettings ? "收起参数 ▴" : "调整参数 ▾"}</Text>
        </View>
        {showHoldingSettings && (
          <View className="qs-grid qs-grid--holding">
            <View className="qs-field">
              <Text>车位预算(元)</Text>
              <Input
                value={parkingPrice}
                type="digit"
                className="qs-input"
                onInput={(e) => setParkingPrice(e.detail.value)}
              />
            </View>
            <View className="qs-field">
              <Text>物业费(元/㎡/月)</Text>
              <Input
                value={propertyFeePerSqm}
                type="digit"
                className="qs-input"
                onInput={(e) => setPropertyFeePerSqm(e.detail.value)}
              />
            </View>
            <View className="qs-field">
              <Text>月水电燃气(元)</Text>
              <Input
                value={monthlyUtilities}
                type="digit"
                className="qs-input"
                onInput={(e) => setMonthlyUtilities(e.detail.value)}
              />
            </View>
            <View className="qs-field">
              <Text>供暖费(元/㎡/年)</Text>
              <Input
                value={heatingFeePerSqm}
                type="digit"
                className="qs-input"
                onInput={(e) => setHeatingFeePerSqm(e.detail.value)}
              />
            </View>
          </View>
        )}
        <View className="qs-kv-grid">
          <View className="qs-kv">
            <Text className="qs-k">年物业费</Text>
            <Text className="qs-v">{fmt(yearlyPropertyFee)}</Text>
          </View>
          <View className="qs-kv">
            <Text className="qs-k">年水电燃气</Text>
            <Text className="qs-v">{fmt(yearlyUtilities)}</Text>
          </View>
          <View className="qs-kv">
            <Text className="qs-k">年供暖费</Text>
            <Text className="qs-v">{fmt(yearlyHeating)}</Text>
          </View>
          <View className="qs-kv">
            <Text className="qs-k">月均持有</Text>
            <Text className="qs-v">{fmt(Math.round(yearlyHolding / 12))}/月</Text>
          </View>
        </View>
      </View>
    </AppModal>
  );
}
