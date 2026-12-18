import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Copy, FileText, Printer } from "lucide-react";
import { Button, Input, ModalDialog, Select, StatusBadge } from "@saas-basics/ui";
import type { ReProjectRow, ReUnitRow } from "../../api";
import { formatExactMoney } from "../../utils/re-money";

export interface ReQuoteSheetDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  project?: ReProjectRow | null;
  unit?: ReUnitRow | null;
  customerName?: string;
}

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function calcEqualInstallment(principal: number, years: number, annualRatePct: number) {
  if (principal <= 0) return { monthly: 0, totalInterest: 0 };
  const r = annualRatePct / 100 / 12;
  const n = Math.max(1, years * 12);
  const f = Math.pow(1 + r, n);
  const monthly = r === 0 ? principal / n : (principal * r * f) / (f - 1);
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

export function ReQuoteSheetDialog({
  open,
  onOpenChange,
  project,
  unit,
  customerName
}: ReQuoteSheetDialogProps) {
  const [custName, setCustName] = useState("");
  const [projectName, setProjectName] = useState("");
  const [unitLabel, setUnitLabel] = useState("");
  const [layoutText, setLayoutText] = useState("");
  const [areaSqm, setAreaSqm] = useState(100);
  const [listPrice, setListPrice] = useState(1000000);
  const [discountPct, setDiscountPct] = useState(100);
  const [extraDeduction, setExtraDeduction] = useState(0);

  const [payMode, setPayMode] = useState<"FULL" | "COMMERCIAL" | "PROVIDENT" | "COMBINED">("COMMERCIAL");
  const [repayMethod, setRepayMethod] = useState<"EQUAL_INSTALLMENT" | "EQUAL_PRINCIPAL">("EQUAL_INSTALLMENT");
  const [downPaymentPct, setDownPaymentPct] = useState(20);
  const [loanYears, setLoanYears] = useState(30);
  const [commercialRatePct, setCommercialRatePct] = useState(3.2);
  const [providentRatePct, setProvidentRatePct] = useState(2.6);
  const [providentLoanAmount, setProvidentLoanAmount] = useState(600000);

  const [homeCount, setHomeCount] = useState<1 | 2 | 3>(1);
  const [deedTaxRateOverride, setDeedTaxRateOverride] = useState<number | null>(null);
  const [maintenanceFeePerSqm, setMaintenanceFeePerSqm] = useState(100);
  const [registrationFee, setRegistrationFee] = useState(80);
  const [agencyMiscFee, setAgencyMiscFee] = useState(0);
  const [prepaidPropertyMonths, setPrepaidPropertyMonths] = useState(12);

  const [parkingMode, setParkingMode] = useState<"NONE" | "BUY" | "RENT">("NONE");
  const [parkingPrice, setParkingPrice] = useState(120000);
  const [parkingDeedTaxPct, setParkingDeedTaxPct] = useState(3);
  const [parkingMonthlyMgmt, setParkingMonthlyMgmt] = useState(80);
  const [parkingMonthlyRent, setParkingMonthlyRent] = useState(350);

  const [propertyFeePerSqm, setPropertyFeePerSqm] = useState(2.8);
  const [monthlyWater, setMonthlyWater] = useState(80);
  const [monthlyElectricity, setMonthlyElectricity] = useState(220);
  const [monthlyGas, setMonthlyGas] = useState(90);
  const [heatingFeePerSqm, setHeatingFeePerSqm] = useState(0);
  const [monthlyOther, setMonthlyOther] = useState(60);

  useEffect(() => {
    if (!open) return;
    setCustName(customerName || "");
    setProjectName(project?.projectName || "");
    setUnitLabel(unit?.unitLabel || "");
    setLayoutText(unit?.layoutText || "");
    setAreaSqm(unit?.areaSqm != null && Number(unit.areaSqm) > 0 ? Number(unit.areaSqm) : 100);
    setListPrice(unit?.totalPrice != null && Number(unit.totalPrice) > 0 ? Number(unit.totalPrice) : 1000000);
    const facts = (project?.dossier as { facts?: Record<string, string> } | undefined)?.facts;
    const dossierPropFee = Number(facts?.propertyFee);
    if (Number.isFinite(dossierPropFee) && dossierPropFee > 0) setPropertyFeePerSqm(dossierPropFee);
    const heatingText = String(facts?.heating || "");
    if (heatingText.includes("供暖") || heatingText.includes("地暖")) setHeatingFeePerSqm(26);
  }, [open, project, unit, customerName]);

  const dealPrice = useMemo(() => {
    const discounted =
      listPrice * (Math.max(1, Math.min(100, discountPct)) / 100) - Math.max(0, extraDeduction || 0);
    return Math.max(0, Math.round(discounted));
  }, [listPrice, discountPct, extraDeduction]);

  const unitPricePerSqm = useMemo(() => (areaSqm > 0 ? Math.round(dealPrice / areaSqm) : 0), [dealPrice, areaSqm]);

  const downPayment = useMemo(() => {
    if (payMode === "FULL") return dealPrice;
    return Math.round(dealPrice * (Math.max(10, Math.min(90, downPaymentPct)) / 100));
  }, [payMode, dealPrice, downPaymentPct]);

  const totalLoan = Math.max(0, dealPrice - downPayment);

  const loanSummary = useMemo(() => {
    if (payMode === "FULL" || totalLoan <= 0) {
      return { monthly: 0, monthlyDecrease: 0, totalInterest: 0, providentPart: 0, commercialPart: 0 };
    }
    let prov = 0;
    let comm = 0;
    if (payMode === "PROVIDENT") prov = totalLoan;
    else if (payMode === "COMBINED") {
      prov = Math.min(totalLoan, Math.max(0, providentLoanAmount || 0));
      comm = Math.max(0, totalLoan - prov);
    } else comm = totalLoan;

    if (repayMethod === "EQUAL_INSTALLMENT") {
      const p = calcEqualInstallment(prov, loanYears, providentRatePct);
      const c = calcEqualInstallment(comm, loanYears, commercialRatePct);
      return {
        monthly: p.monthly + c.monthly,
        monthlyDecrease: 0,
        totalInterest: p.totalInterest + c.totalInterest,
        providentPart: prov,
        commercialPart: comm
      };
    }
    const p = calcEqualPrincipal(prov, loanYears, providentRatePct);
    const c = calcEqualPrincipal(comm, loanYears, commercialRatePct);
    return {
      monthly: p.firstMonth + c.firstMonth,
      monthlyDecrease: Math.round((p.monthlyDecrease + c.monthlyDecrease) * 10) / 10,
      totalInterest: p.totalInterest + c.totalInterest,
      providentPart: prov,
      commercialPart: comm
    };
  }, [payMode, totalLoan, providentLoanAmount, repayMethod, loanYears, providentRatePct, commercialRatePct]);

  const autoDeedTaxPct = homeCount === 1 ? (areaSqm <= 140 ? 1.0 : 1.5) : homeCount === 2 ? (areaSqm <= 140 ? 1.0 : 2.0) : 3.0;
  const effectiveDeedTaxPct = deedTaxRateOverride != null && deedTaxRateOverride >= 0 ? deedTaxRateOverride : autoDeedTaxPct;
  const deedTaxAmount = Math.round(dealPrice * (effectiveDeedTaxPct / 100));
  const maintenanceFund = Math.round(areaSqm * Math.max(0, maintenanceFeePerSqm || 0));
  const monthlyPropertyFee = Math.round(areaSqm * Math.max(0, propertyFeePerSqm || 0));
  const prepaidPropertyFee = monthlyPropertyFee * Math.max(0, prepaidPropertyMonths || 0);

  const parkingBuyCost = parkingMode === "BUY" ? Math.max(0, parkingPrice || 0) : 0;
  const parkingDeedTax = parkingMode === "BUY" ? Math.round(parkingBuyCost * (Math.max(0, parkingDeedTaxPct || 0) / 100)) : 0;
  const monthlyParkingCost =
    parkingMode === "BUY" ? Math.max(0, parkingMonthlyMgmt || 0) : parkingMode === "RENT" ? Math.max(0, parkingMonthlyRent || 0) : 0;

  const annualHeatingFee = Math.round(areaSqm * Math.max(0, heatingFeePerSqm || 0));
  const monthlyHeatingAvg = Math.round(annualHeatingFee / 12);
  const monthlyUtilities =
    Math.max(0, monthlyWater || 0) +
    Math.max(0, monthlyElectricity || 0) +
    Math.max(0, monthlyGas || 0) +
    Math.max(0, monthlyOther || 0);

  const initialCashRequired =
    downPayment +
    deedTaxAmount +
    maintenanceFund +
    Math.max(0, registrationFee || 0) +
    Math.max(0, agencyMiscFee || 0) +
    prepaidPropertyFee +
    parkingBuyCost +
    parkingDeedTax;

  const monthlyHoldingCost =
    loanSummary.monthly + monthlyPropertyFee + monthlyParkingCost + monthlyUtilities + monthlyHeatingAvg;

  const payModeLabel =
    payMode === "FULL"
      ? "一次性全款"
      : payMode === "PROVIDENT"
        ? "纯公积金贷款"
        : payMode === "COMBINED"
          ? "商贷+公积金组合贷"
          : "商业按揭贷款";

  const wechatQuoteText = useMemo(() => {
    const lines = [
      `【天枢置业计划书与全成本报价单】`,
      `项目房源：${projectName || "在售项目"} ${unitLabel || ""}${layoutText ? `（${layoutText} / ${areaSqm}㎡）` : `（${areaSqm}㎡）`}`,
      custName ? `尊贵客户：${custName}` : "",
      ``,
      `一、房款与付款方案`,
      `• 房屋表价：${formatExactMoney(listPrice)}，折后成交价：${formatExactMoney(dealPrice)}（折合单价 ¥${unitPricePerSqm}/㎡）`,
      `• 付款方式：${payModeLabel}（${repayMethod === "EQUAL_INSTALLMENT" ? "等额本息" : "等额本金"}）`,
      `• 首付款：${formatExactMoney(downPayment)}${payMode !== "FULL" ? `（${downPaymentPct}%），贷款额：${formatExactMoney(totalLoan)}（${loanYears}年）` : ""}`,
      payMode !== "FULL"
        ? `• 参考月供：¥${loanSummary.monthly}/月${loanSummary.monthlyDecrease ? `（首月，每月递减约¥${loanSummary.monthlyDecrease}）` : ""}，总利息约 ${formatExactMoney(loanSummary.totalInterest)}`
        : "",
      ``,
      `二、税费与交房前期费用`,
      `• 契税（${effectiveDeedTaxPct}%，按现行140㎡标准）：${formatExactMoney(deedTaxAmount)}`,
      `• 住宅专项维修资金：${formatExactMoney(maintenanceFund)}（按 ¥${maintenanceFeePerSqm}/㎡）`,
      `• 登记及杂费：${formatExactMoney((registrationFee || 0) + (agencyMiscFee || 0))}`,
      `• 交房预缴物业费（${prepaidPropertyMonths}个月）：${formatExactMoney(prepaidPropertyFee)}`,
      parkingMode === "BUY" ? `• 产权车位及车位契税：${formatExactMoney(parkingBuyCost + parkingDeedTax)}` : "",
      `▶ 拿钥匙前初期总现金准备：${formatExactMoney(initialCashRequired)}`,
      ``,
      `三、入住后每月持有成本估算`,
      `• 物业费：¥${monthlyPropertyFee}/月（¥${propertyFeePerSqm}/㎡·月）`,
      parkingMode !== "NONE" ? `• 车位${parkingMode === "BUY" ? "管理费" : "租金"}：¥${monthlyParkingCost}/月` : "",
      `• 水电燃气及宽带估算：¥${monthlyUtilities}/月（水¥${monthlyWater}+电¥${monthlyElectricity}+燃气¥${monthlyGas}+其他¥${monthlyOther}）`,
      annualHeatingFee > 0 ? `• 供暖费：¥${annualHeatingFee}/年（折合 ¥${monthlyHeatingAvg}/月）` : "",
      `▶ 入住后月均总支出（含月供）：¥${monthlyHoldingCost}/月`,
      ``,
      `注：以上税费、按揭利率及水电物业费用供置业测算参考，最终以网签合同、银行审批及税局/物业公示为准。`
    ];
    return lines.filter((l, i, arr) => !(l === "" && arr[i - 1] === "")).join("\n");
  }, [
    projectName, unitLabel, layoutText, areaSqm, custName, listPrice, dealPrice, unitPricePerSqm, payModeLabel,
    repayMethod, downPayment, payMode, downPaymentPct, totalLoan, loanYears, loanSummary, effectiveDeedTaxPct,
    deedTaxAmount, maintenanceFund, maintenanceFeePerSqm, registrationFee, agencyMiscFee, prepaidPropertyMonths,
    prepaidPropertyFee, parkingMode, parkingBuyCost, parkingDeedTax, initialCashRequired, monthlyPropertyFee,
    propertyFeePerSqm, monthlyParkingCost, monthlyUtilities, monthlyWater, monthlyElectricity, monthlyGas,
    monthlyOther, annualHeatingFee, monthlyHeatingAvg, monthlyHoldingCost
  ]);

  const copyQuoteText = async () => {
    try {
      await navigator.clipboard.writeText(wechatQuoteText);
      toast.success("已复制客户微信版《置业全成本报价单》");
    } catch {
      toast.warning("请手动复制报价单内容");
    }
  };

  const printQuoteSheet = () => {
    const win = window.open("", "_blank", "width=900,height=780");
    if (!win) {
      toast.warning("请允许浏览器弹出打印窗口");
      return;
    }
    const safeProjectName = escapeHtml(projectName || "-");
    const safeUnitLabel = escapeHtml(unitLabel || "-");
    const safeLayoutText = escapeHtml(layoutText || "-");
    const safeTitle = escapeHtml(`${projectName} ${unitLabel}`.trim());
    const safePayModeLabel = escapeHtml(payModeLabel);
    const safeAreaSqm = escapeHtml(areaSqm);
    const safeDate = escapeHtml(new Date().toLocaleDateString("zh-CN"));
    const safeParkingDesc = escapeHtml(
      parkingMode === "BUY"
        ? "购买产权车位含契税"
        : parkingMode === "RENT"
          ? `租赁车位（月租 ¥${parkingMonthlyRent}）`
          : "暂未配置车位"
    );
    const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<title>置业计划书与全成本报价单 - ${safeTitle}</title>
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
  <div class="sub">项目：${safeProjectName} ｜ 房号：${safeUnitLabel} ｜ 户型：${safeLayoutText} ｜ 建面：${safeAreaSqm}㎡ ｜ 生成日期：${safeDate}</div>
  <div class="kpi">
    <div><span>折后成交总价</span><strong>${escapeHtml(formatExactMoney(dealPrice))}</strong></div>
    <div><span>拿钥匙前初期总现金准备</span><strong>${escapeHtml(formatExactMoney(initialCashRequired))}</strong></div>
    <div><span>入住后月均总支出（含月供）</span><strong>¥${escapeHtml(monthlyHoldingCost)}/月</strong></div>
  </div>
  <table>
    <thead><tr><th>类别</th><th>费用项目</th><th>计费说明</th><th class="num">金额</th></tr></thead>
    <tbody>
      <tr><td>房款</td><td>折后成交总价</td><td>表价 ${escapeHtml(formatExactMoney(listPrice))} × ${escapeHtml(discountPct)}% - 优惠 ¥${escapeHtml(extraDeduction)}（单价 ¥${escapeHtml(unitPricePerSqm)}/㎡）</td><td class="num">${escapeHtml(formatExactMoney(dealPrice))}</td></tr>
      <tr><td>付款</td><td>首付款（${safePayModeLabel}）</td><td>首付比例 ${escapeHtml(payMode === "FULL" ? "100%" : `${downPaymentPct}%`)}</td><td class="num">${escapeHtml(formatExactMoney(downPayment))}</td></tr>
      <tr><td>按揭</td><td>贷款本金与参考月供</td><td>贷款 ${escapeHtml(formatExactMoney(totalLoan))} / ${escapeHtml(loanYears)}年 / 总利息约 ${escapeHtml(formatExactMoney(loanSummary.totalInterest))}</td><td class="num">¥${escapeHtml(loanSummary.monthly)}/月</td></tr>
      <tr><td>税费</td><td>契税</td><td>按现行140㎡标准（${escapeHtml(effectiveDeedTaxPct)}%）</td><td class="num">${escapeHtml(formatExactMoney(deedTaxAmount))}</td></tr>
      <tr><td>代收</td><td>住宅专项维修资金</td><td>${safeAreaSqm}㎡ × ¥${escapeHtml(maintenanceFeePerSqm)}/㎡</td><td class="num">${escapeHtml(formatExactMoney(maintenanceFund))}</td></tr>
      <tr><td>代收</td><td>不动产登记及杂费</td><td>登记费 ¥${escapeHtml(registrationFee)} + 其他 ¥${escapeHtml(agencyMiscFee)}</td><td class="num">${escapeHtml(formatExactMoney((registrationFee || 0) + (agencyMiscFee || 0)))}</td></tr>
      <tr><td>物业</td><td>交房预缴物业费</td><td>¥${escapeHtml(propertyFeePerSqm)}/㎡·月 × ${safeAreaSqm}㎡ × ${escapeHtml(prepaidPropertyMonths)}个月</td><td class="num">${escapeHtml(formatExactMoney(prepaidPropertyFee))}</td></tr>
      <tr><td>车位</td><td>车位购置与契税</td><td>${safeParkingDesc}</td><td class="num">${escapeHtml(formatExactMoney(parkingBuyCost + parkingDeedTax))}</td></tr>
      <tr><td>持有</td><td>月度日常持有费用（不含月供）</td><td>物业 ¥${escapeHtml(monthlyPropertyFee)} + 车位 ¥${escapeHtml(monthlyParkingCost)} + 水电燃气杂费 ¥${escapeHtml(monthlyUtilities)}${annualHeatingFee > 0 ? ` + 供暖折月 ¥${escapeHtml(monthlyHeatingAvg)}` : ""}</td><td class="num">¥${escapeHtml(monthlyPropertyFee + monthlyParkingCost + monthlyUtilities + monthlyHeatingAvg)}/月</td></tr>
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
  };

  return (
    <ModalDialog
      open={open}
      onOpenChange={onOpenChange}
      maxWidth="1040px"
      title={
        <div className="flex flex-wrap items-center gap-2">
          <FileText className="h-4 w-4 text-brand" />
          <span>专业置业计划书 &amp; 全成本报价单生成器</span>
          {projectName && (
            <StatusBadge tone="primary">
              {projectName} {unitLabel}
            </StatusBadge>
          )}
        </div>
      }
      footer={
        <>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            关闭
          </Button>
          <Button variant="soft" size="sm" onClick={() => void copyQuoteText()}>
            <Copy className="h-3.5 w-3.5" />
            复制客户微信版报价单
          </Button>
          <Button variant="primary" size="sm" onClick={printQuoteSheet}>
            <Printer className="h-3.5 w-3.5" />
            打印 / 导出 PDF 报价单
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3 text-xs">
        {/* 顶部三大核心总计看板 */}
        <section className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
          <div className="rounded-xl border border-line-subtle bg-surface-subtle p-3">
            <span className="block text-[11px] text-fg-muted">折后成交总价（单价 ¥{unitPricePerSqm}/㎡）</span>
            <strong className="mt-1 block text-lg font-extrabold tabular-nums text-fg">
              {formatExactMoney(dealPrice)}
            </strong>
          </div>
          <div className="rounded-xl border border-brand-border bg-brand-soft/60 p-3">
            <span className="block text-[11px] text-fg-secondary">
              拿钥匙前初期总现金准备（首付+税费+维修基金+车位+预缴物业）
            </span>
            <strong className="mt-1 block text-lg font-extrabold tabular-nums text-brand-text">
              {formatExactMoney(initialCashRequired)}
            </strong>
          </div>
          <div className="rounded-xl border border-success-border bg-success-soft/60 p-3">
            <span className="block text-[11px] text-fg-secondary">
              入住后每月固定总支出（月供+物业+车位+水电燃气+供暖）
            </span>
            <strong className="mt-1 block text-lg font-extrabold tabular-nums text-success">
              ¥{monthlyHoldingCost}/月
            </strong>
          </div>
        </section>

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {/* 1. 房款与按揭 */}
          <section className="rounded-xl border border-line-subtle bg-surface-subtle/50 p-3.5">
            <h4 className="mb-2.5 text-[13px] font-bold text-fg">一、房款、折扣与按揭月供</h4>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-fg-secondary">建筑面积(㎡)</span>
                <Input type="number" className="h-8 text-xs" min={1} step={0.01} value={areaSqm} onChange={(e) => setAreaSqm(Number(e.target.value) || 1)} />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-fg-secondary">房屋表价(元)</span>
                <Input type="number" className="h-8 text-xs" min={1} value={listPrice} onChange={(e) => setListPrice(Number(e.target.value) || 0)} />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-fg-secondary">案场折扣(%)</span>
                <Input type="number" className="h-8 text-xs" min={50} max={100} step={0.1} value={discountPct} onChange={(e) => setDiscountPct(Number(e.target.value) || 100)} />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-fg-secondary">额外立减优惠(元)</span>
                <Input type="number" className="h-8 text-xs" min={0} value={extraDeduction} onChange={(e) => setExtraDeduction(Number(e.target.value) || 0)} />
              </label>
              <div className="flex flex-col gap-1">
                <span className="text-[11px] text-fg-secondary">付款方式</span>
                <Select
                  size="sm"
                  value={payMode}
                  onValueChange={(v) => setPayMode(v as typeof payMode)}
                  options={[
                    { value: "COMMERCIAL", label: "商业按揭贷款" },
                    { value: "PROVIDENT", label: "纯公积金贷款" },
                    { value: "COMBINED", label: "商贷+公积金组合" },
                    { value: "FULL", label: "一次性全款" }
                  ]}
                />
              </div>
              {payMode !== "FULL" && (
                <>
                  <div className="flex flex-col gap-1">
                    <span className="text-[11px] text-fg-secondary">还款方式</span>
                    <Select
                      size="sm"
                      value={repayMethod}
                      onValueChange={(v) => setRepayMethod(v as typeof repayMethod)}
                      options={[
                        { value: "EQUAL_INSTALLMENT", label: "等额本息（月供固定）" },
                        { value: "EQUAL_PRINCIPAL", label: "等额本金（逐月递减）" }
                      ]}
                    />
                  </div>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-fg-secondary">首付比例(%)</span>
                    <Input type="number" className="h-8 text-xs" min={15} max={90} value={downPaymentPct} onChange={(e) => setDownPaymentPct(Number(e.target.value) || 20)} />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-fg-secondary">贷款年限(年)</span>
                    <Input type="number" className="h-8 text-xs" min={5} max={30} value={loanYears} onChange={(e) => setLoanYears(Number(e.target.value) || 30)} />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-fg-secondary">商贷利率(%)</span>
                    <Input type="number" className="h-8 text-xs" min={1} max={8} step={0.05} value={commercialRatePct} onChange={(e) => setCommercialRatePct(Number(e.target.value) || 3.2)} />
                  </label>
                  {(payMode === "PROVIDENT" || payMode === "COMBINED") && (
                    <label className="flex flex-col gap-1">
                      <span className="text-[11px] text-fg-secondary">公积金利率(%)</span>
                      <Input type="number" className="h-8 text-xs" min={1} max={6} step={0.05} value={providentRatePct} onChange={(e) => setProvidentRatePct(Number(e.target.value) || 2.6)} />
                    </label>
                  )}
                  {payMode === "COMBINED" && (
                    <label className="flex flex-col gap-1">
                      <span className="text-[11px] text-fg-secondary">公积金贷款额(元)</span>
                      <Input type="number" className="h-8 text-xs" min={0} step={10000} value={providentLoanAmount} onChange={(e) => setProvidentLoanAmount(Number(e.target.value) || 0)} />
                    </label>
                  )}
                </>
              )}
            </div>
            <div className="mt-2.5 flex flex-wrap gap-3 border-t border-dashed border-line pt-2 text-fg-secondary">
              <span>首付：<b className="text-fg">{formatExactMoney(downPayment)}</b></span>
              {payMode !== "FULL" && (
                <>
                  <span>贷款：<b className="text-fg">{formatExactMoney(totalLoan)}</b></span>
                  <span>
                    月供：<b className="text-fg">¥{loanSummary.monthly}/月</b>
                    {loanSummary.monthlyDecrease ? `（递减¥${loanSummary.monthlyDecrease}）` : ""}
                  </span>
                  <span>总利息：<b className="text-fg">{formatExactMoney(loanSummary.totalInterest)}</b></span>
                </>
              )}
            </div>
          </section>

          {/* 2. 税费、维修基金与交房前期费用 */}
          <section className="rounded-xl border border-line-subtle bg-surface-subtle/50 p-3.5">
            <h4 className="mb-2.5 text-[13px] font-bold text-fg">二、税费与交房代收费用（按 140㎡ 契税新政）</h4>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              <div className="flex flex-col gap-1">
                <span className="text-[11px] text-fg-secondary">家庭购房套数</span>
                <Select
                  size="sm"
                  value={String(homeCount)}
                  onValueChange={(v) => setHomeCount(Number(v) as 1 | 2 | 3)}
                  options={[
                    { value: "1", label: "首套房（≤140㎡ 1%）" },
                    { value: "2", label: "二套房（≤140㎡ 1%）" },
                    { value: "3", label: "三套及以上（3%）" }
                  ]}
                />
              </div>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-fg-secondary">契税税率(%) 自动{autoDeedTaxPct}%</span>
                <Input
                  type="number"
                  className="h-8 text-xs"
                  min={0}
                  max={5}
                  step={0.1}
                  placeholder="默认按政策"
                  value={deedTaxRateOverride ?? ""}
                  onChange={(e) => setDeedTaxRateOverride(e.target.value === "" ? null : Number(e.target.value))}
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-fg-secondary">维修基金(元/㎡)</span>
                <Input type="number" className="h-8 text-xs" min={0} value={maintenanceFeePerSqm} onChange={(e) => setMaintenanceFeePerSqm(Number(e.target.value) || 0)} />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-fg-secondary">不动产登记费(元)</span>
                <Input type="number" className="h-8 text-xs" min={0} value={registrationFee} onChange={(e) => setRegistrationFee(Number(e.target.value) || 0)} />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-fg-secondary">权证/抵押杂费(元)</span>
                <Input type="number" className="h-8 text-xs" min={0} value={agencyMiscFee} onChange={(e) => setAgencyMiscFee(Number(e.target.value) || 0)} />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-fg-secondary">交房预缴物业(月)</span>
                <Input type="number" className="h-8 text-xs" min={0} max={24} value={prepaidPropertyMonths} onChange={(e) => setPrepaidPropertyMonths(Number(e.target.value) || 0)} />
              </label>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-3 border-t border-dashed border-line pt-2 text-fg-secondary">
              <span>契税：<b className="text-fg">{formatExactMoney(deedTaxAmount)}</b></span>
              <span>维修基金：<b className="text-fg">{formatExactMoney(maintenanceFund)}</b></span>
              <span>预缴物业费：<b className="text-fg">{formatExactMoney(prepaidPropertyFee)}</b></span>
            </div>
          </section>

          {/* 3. 车位与物业水电燃气供暖 */}
          <section className="rounded-xl border border-line-subtle bg-surface-subtle/50 p-3.5 lg:col-span-2">
            <h4 className="mb-2.5 text-[13px] font-bold text-fg">三、车位配置 + 入住后物业、水电燃气与供暖成本</h4>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-6">
              <div className="flex flex-col gap-1">
                <span className="text-[11px] text-fg-secondary">车位方案</span>
                <Select
                  size="sm"
                  value={parkingMode}
                  onValueChange={(v) => setParkingMode(v as typeof parkingMode)}
                  options={[
                    { value: "NONE", label: "暂不配置车位" },
                    { value: "BUY", label: "购买产权车位" },
                    { value: "RENT", label: "按月租赁车位" }
                  ]}
                />
              </div>
              {parkingMode === "BUY" && (
                <>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-fg-secondary">车位总价(元)</span>
                    <Input type="number" className="h-8 text-xs" min={0} value={parkingPrice} onChange={(e) => setParkingPrice(Number(e.target.value) || 0)} />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-fg-secondary">车位契税(%)</span>
                    <Input type="number" className="h-8 text-xs" min={0} max={5} step={0.1} value={parkingDeedTaxPct} onChange={(e) => setParkingDeedTaxPct(Number(e.target.value) || 0)} />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-fg-secondary">车位管理费(元/月)</span>
                    <Input type="number" className="h-8 text-xs" min={0} value={parkingMonthlyMgmt} onChange={(e) => setParkingMonthlyMgmt(Number(e.target.value) || 0)} />
                  </label>
                </>
              )}
              {parkingMode === "RENT" && (
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-fg-secondary">车位月租金(元/月)</span>
                  <Input type="number" className="h-8 text-xs" min={0} value={parkingMonthlyRent} onChange={(e) => setParkingMonthlyRent(Number(e.target.value) || 0)} />
                </label>
              )}
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-fg-secondary">物业费(元/㎡·月)</span>
                <Input type="number" className="h-8 text-xs" min={0} step={0.1} value={propertyFeePerSqm} onChange={(e) => setPropertyFeePerSqm(Number(e.target.value) || 0)} />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-fg-secondary">水费估算(元/月)</span>
                <Input type="number" className="h-8 text-xs" min={0} value={monthlyWater} onChange={(e) => setMonthlyWater(Number(e.target.value) || 0)} />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-fg-secondary">电费估算(元/月)</span>
                <Input type="number" className="h-8 text-xs" min={0} value={monthlyElectricity} onChange={(e) => setMonthlyElectricity(Number(e.target.value) || 0)} />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-fg-secondary">燃气费(元/月)</span>
                <Input type="number" className="h-8 text-xs" min={0} value={monthlyGas} onChange={(e) => setMonthlyGas(Number(e.target.value) || 0)} />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-fg-secondary">供暖费(元/㎡·季)</span>
                <Input type="number" className="h-8 text-xs" min={0} step={0.5} value={heatingFeePerSqm} onChange={(e) => setHeatingFeePerSqm(Number(e.target.value) || 0)} />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-fg-secondary">宽带/其他(元/月)</span>
                <Input type="number" className="h-8 text-xs" min={0} value={monthlyOther} onChange={(e) => setMonthlyOther(Number(e.target.value) || 0)} />
              </label>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-3 border-t border-dashed border-line pt-2 text-fg-secondary">
              <span>月物业费：<b className="text-fg">¥{monthlyPropertyFee}/月</b>（年 ¥{monthlyPropertyFee * 12}）</span>
              <span>车位月费：<b className="text-fg">¥{monthlyParkingCost}/月</b></span>
              <span>水电燃气杂费：<b className="text-fg">¥{monthlyUtilities}/月</b></span>
              {annualHeatingFee > 0 && (
                <span>供暖费：<b className="text-fg">¥{annualHeatingFee}/季</b>（折合 ¥{monthlyHeatingAvg}/月）</span>
              )}
            </div>
          </section>
        </div>
      </div>
    </ModalDialog>
  );
}
