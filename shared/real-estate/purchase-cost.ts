export type LoanType = "COMMERCIAL" | "PROVIDENT" | "MIXED";
export type RepaymentMethod = "EQUAL_INSTALLMENT" | "EQUAL_PRINCIPAL";

export interface PurchasePlanInput {
  totalPrice: number;
  areaSqm?: number;
  downPaymentPercent: number;
  years: number;
  loanType: LoanType;
  repaymentMethod: RepaymentMethod;
  commercialRatePct: number;
  providentRatePct?: number;
  /** 公积金贷款额（仅组合贷使用，元） */
  providentLoanAmount?: number;
  /** 契税税率（%），默认按常见首套口径或顾问填写 */
  deedTaxRatePct?: number;
  /** 公共维修基金（元/㎡） */
  maintenanceFundPerSqm?: number;
  /** 其他预估杂费（元，如不动产登记费、评估费等） */
  miscFees?: number;
}

export interface PurchasePlanResult {
  totalPrice: number;
  downPayment: number;
  totalPrincipal: number;
  commercialPrincipal: number;
  providentPrincipal: number;
  firstMonthPayment: number;
  lastMonthPayment: number;
  monthlyDecrease: number;
  totalInterest: number;
  totalRepayment: number;
  deedTax: number;
  maintenanceFund: number;
  miscFees: number;
  totalTaxesAndFees: number;
  totalUpfrontCash: number;
}

export function estimatePurchaseCost(price: number, downPaymentPercent: number, years: number, annualRate: number) {
  if (
    ![price, downPaymentPercent, years, annualRate].every(Number.isFinite) ||
    price <= 0 ||
    downPaymentPercent < 0 ||
    downPaymentPercent > 100 ||
    years < 1 ||
    !Number.isInteger(years) ||
    annualRate < 0
  ) {
    return undefined;
  }
  const downPayment = (price * downPaymentPercent) / 100;
  const principal = price - downPayment;
  const months = years * 12;
  const rate = annualRate / 1200;
  const monthly =
    rate === 0 ? principal / months : (principal * rate) / -Math.expm1(-months * Math.log1p(rate));
  return { downPayment, principal, monthly, interest: Math.max(0, monthly * months - principal) };
}

function calcLoanPart(principal: number, months: number, annualRatePct: number, method: RepaymentMethod) {
  if (principal <= 0) {
    return { firstMonth: 0, lastMonth: 0, monthlyDecrease: 0, interest: 0 };
  }
  const r = annualRatePct / 1200;
  if (method === "EQUAL_INSTALLMENT") {
    const monthly = r === 0 ? principal / months : (principal * r) / -Math.expm1(-months * Math.log1p(r));
    return {
      firstMonth: monthly,
      lastMonth: monthly,
      monthlyDecrease: 0,
      interest: Math.max(0, monthly * months - principal)
    };
  }
  const monthlyPrincipal = principal / months;
  const firstMonth = monthlyPrincipal + principal * r;
  const lastMonth = monthlyPrincipal + monthlyPrincipal * r;
  const monthlyDecrease = monthlyPrincipal * r;
  const interest = ((months + 1) * principal * r) / 2;
  return { firstMonth, lastMonth, monthlyDecrease, interest };
}

export function calculateFullPurchasePlan(input: PurchasePlanInput): PurchasePlanResult | undefined {
  const { totalPrice, downPaymentPercent, years, loanType, repaymentMethod, commercialRatePct } = input;
  const providentRatePct = input.providentRatePct ?? 2.85;
  if (
    ![totalPrice, downPaymentPercent, years, commercialRatePct, providentRatePct].every(Number.isFinite) ||
    totalPrice <= 0 ||
    downPaymentPercent < 0 ||
    downPaymentPercent > 100 ||
    years < 1 ||
    years > 40 ||
    !Number.isInteger(years) ||
    commercialRatePct < 0 ||
    providentRatePct < 0
  ) {
    return undefined;
  }

  const downPayment = (totalPrice * downPaymentPercent) / 100;
  const totalPrincipal = Math.max(0, totalPrice - downPayment);
  let commercialPrincipal = 0;
  let providentPrincipal = 0;

  if (loanType === "COMMERCIAL") {
    commercialPrincipal = totalPrincipal;
  } else if (loanType === "PROVIDENT") {
    providentPrincipal = totalPrincipal;
  } else {
    const rawProv = Number.isFinite(input.providentLoanAmount) ? Math.max(0, Number(input.providentLoanAmount)) : 0;
    providentPrincipal = Math.min(totalPrincipal, rawProv);
    commercialPrincipal = Math.max(0, totalPrincipal - providentPrincipal);
  }

  const months = years * 12;
  const comm = calcLoanPart(commercialPrincipal, months, commercialRatePct, repaymentMethod);
  const prov = calcLoanPart(providentPrincipal, months, providentRatePct, repaymentMethod);

  const deedTaxRatePct = Number.isFinite(input.deedTaxRatePct) ? Math.max(0, Number(input.deedTaxRatePct)) : 0;
  const maintenancePerSqm = Number.isFinite(input.maintenanceFundPerSqm) ? Math.max(0, Number(input.maintenanceFundPerSqm)) : 0;
  const area = Number.isFinite(input.areaSqm) && Number(input.areaSqm) > 0 ? Number(input.areaSqm) : 0;
  const miscFees = Number.isFinite(input.miscFees) ? Math.max(0, Number(input.miscFees)) : 0;

  const deedTax = (totalPrice * deedTaxRatePct) / 100;
  const maintenanceFund = area * maintenancePerSqm;
  const totalTaxesAndFees = deedTax + maintenanceFund + miscFees;
  const totalInterest = comm.interest + prov.interest;

  return {
    totalPrice,
    downPayment,
    totalPrincipal,
    commercialPrincipal,
    providentPrincipal,
    firstMonthPayment: comm.firstMonth + prov.firstMonth,
    lastMonthPayment: comm.lastMonth + prov.lastMonth,
    monthlyDecrease: comm.monthlyDecrease + prov.monthlyDecrease,
    totalInterest,
    totalRepayment: totalPrincipal + totalInterest,
    deedTax,
    maintenanceFund,
    miscFees,
    totalTaxesAndFees,
    totalUpfrontCash: downPayment + totalTaxesAndFees
  };
}

export function defaultDeedTaxRatePct(areaSqm?: number, firstHome = true): number {
  if (!areaSqm || areaSqm <= 0) return 1.5;
  if (firstHome) return areaSqm <= 140 ? 1 : 1.5;
  return areaSqm <= 140 ? 1 : 2;
}
