/**
 * 房地产销售平台金额工具：
 * 1. 数据库与接口严格以“元”为基准，精确保留至个位数/角分，避免抹零或失真；
 * 2. 展示时保留精确千分位金额，同时对大额（>= 1万元）附带“万元”换算参考，兼顾精准核账与直观阅读。
 */
export function wanToYuan(wan?: number | null): number | undefined {
  if (wan === undefined || wan === null || Number.isNaN(wan)) {
    return undefined;
  }
  return Math.round(wan * 10000);
}

export function yuanToWan(yuan?: number | null): number | undefined {
  if (yuan === undefined || yuan === null || Number.isNaN(yuan)) {
    return undefined;
  }
  return Number((yuan / 10000).toFixed(4));
}

export function formatExactMoney(yuan?: number | null, withWanHint = true): string {
  if (yuan === undefined || yuan === null || Number.isNaN(Number(yuan))) {
    return "—";
  }
  const num = Number(yuan);
  const formatted = num.toLocaleString("zh-CN", {
    minimumFractionDigits: Number.isInteger(num) ? 0 : 2,
    maximumFractionDigits: 2
  });
  if (withWanHint && Math.abs(num) >= 10000) {
    const wan = Number((num / 10000).toFixed(2));
    return `¥${formatted} (${wan}万)`;
  }
  return `¥${formatted}`;
}

export function formatExactMoneyRange(minYuan?: number | null, maxYuan?: number | null): string {
  const minText =
    minYuan !== undefined && minYuan !== null
      ? `¥${Number(minYuan).toLocaleString("zh-CN", { maximumFractionDigits: 2 })}`
      : "¥0";
  const maxText =
    maxYuan !== undefined && maxYuan !== null
      ? `¥${Number(maxYuan).toLocaleString("zh-CN", { maximumFractionDigits: 2 })}`
      : "不限";
  const minWan = minYuan !== undefined && minYuan !== null ? Number((Number(minYuan) / 10000).toFixed(2)) : 0;
  const maxWan = maxYuan !== undefined && maxYuan !== null ? `${Number((Number(maxYuan) / 10000).toFixed(2))}万` : "不限";
  if (
    (minYuan !== undefined && minYuan !== null && Math.abs(Number(minYuan)) >= 10000) ||
    (maxYuan !== undefined && maxYuan !== null && Math.abs(Number(maxYuan)) >= 10000)
  ) {
    return `${minText} ~ ${maxText} (${minWan}~${maxWan})`;
  }
  return `${minText} ~ ${maxText}`;
}
