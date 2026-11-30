export function estimatePurchaseCost(price: number, downPaymentPercent: number, years: number, annualRate: number) {
  if (![price, downPaymentPercent, years, annualRate].every(Number.isFinite) || price <= 0 ||
      downPaymentPercent < 0 || downPaymentPercent > 100 || years < 1 || !Number.isInteger(years) || annualRate < 0) return undefined;
  const downPayment = price * downPaymentPercent / 100;
  const principal = price - downPayment;
  const months = years * 12;
  const rate = annualRate / 1200;
  const monthly = rate === 0 ? principal / months : principal * rate / -Math.expm1(-months * Math.log1p(rate));
  return { downPayment, principal, monthly, interest: Math.max(0, monthly * months - principal) };
}
