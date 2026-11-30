import { describe, expect, it } from "vitest";
import { readVoucherTotals, voucherAmount } from "./re-vouchers";

describe("法人对账批次", () => {
  it("按原币显示实收和佣金，保留退款负数及零额", () => {
    const rows = readVoucherTotals('[{"currency":"CNY","receipts":"2300.00","commissions":0},{"currency":"HKD","receipts":"-330.25","commissions":12}]');
    expect(rows.map(row=>voucherAmount(row.receipts,row.currency))).toEqual(["CNY 2,300.00","HKD -330.25"]);
    expect(voucherAmount(rows[0].commissions,"CNY")).toBe("CNY 0.00");
  });
  it("历史批次未保存币种或金额时保留空态", () => {
    for (const source of [null,"","{}","broken",'[{"currency":"CNY","commissions":0}]']) {
      expect(readVoucherTotals(source)).toEqual([]);
    }
    expect(voucherAmount(null,"CNY")).toBe("未登记");
  });
});
