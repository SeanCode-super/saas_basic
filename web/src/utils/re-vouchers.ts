export interface VoucherTotals {
  currency: string;
  receipts: string | number;
  commissions: string | number;
  countRows: number;
}

export const voucherStates: Record<string, string> = {
  READY: "待投递", AWAITING_ACK: "等待外部回执", FAILED: "已退回，可重送", POSTED: "已入账", BALANCED: "历史对账摘要"
};

export function readVoucherTotals(raw?: string | null): VoucherTotals[] {
  if (!raw) return [];
  try {
    const rows: unknown = JSON.parse(raw);
    return Array.isArray(rows) ? rows.filter(row => row && typeof row.currency === "string"
      && row.receipts != null && row.commissions != null) : [];
  } catch {
    return [];
  }
}

export function voucherAmount(amount: number | string | null | undefined, currency: string): string {
  if (amount == null || amount === "" || !Number.isFinite(Number(amount))) return "未登记";
  const value = Number(amount).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return [currency, value].filter(Boolean).join(" ");
}
