import { describe, expect, it } from "vitest";
import { comparisonRows, type ComparisonRoom } from "../../../shared/real-estate/comparison";

const base: ComparisonRoom = {
  unitId: 101,
  projectName: "星河湾",
  unitLabel: "1栋101",
  layoutText: "三室两厅",
  areaSqm: 120,
  totalPrice: 3_500_000,
  currency: "CNY",
};

describe("comparisonRows", () => {
  it("空列表返回空数组，单套不写差额", () => {
    expect(comparisonRows([])).toEqual([]);
    expect(comparisonRows([base])).toEqual([
      {
        unitId: 101,
        title: "星河湾 · 1栋101",
        detail: "三室两厅 · 120㎡",
        price: "3,500,000元",
        delta: "",
      },
    ]);
  });

  it("保持顺序并计算同价、负差、正差且不输出单价", () => {
    const rooms: ComparisonRoom[] = [
      base,
      { ...base, unitId: 102, unitLabel: "1栋102", areaSqm: 115.5, totalPrice: 3_500_000 },
      { ...base, unitId: 103, unitLabel: "1栋103", areaSqm: 132.25, totalPrice: 3_350_000 },
    ];
    const rows = comparisonRows(rooms);
    expect(rows.map((r) => r.unitId)).toEqual([101, 102, 103]);
    expect(rows[0].delta).toBe("对比基准");
    expect(rows[1].delta).toBe("总价相同 · 面积 -4.5㎡");
    expect(rows[2].delta).toBe("总价 -150,000元 · 面积 +12.25㎡");
    expect(rows.every((r) => !/\/㎡|单价/.test(`${r.detail}${r.price}${r.delta}`))).toBe(true);
  });

  it("非CNY展示币种代码，跨币种不算价差且面积独立计算", () => {
    const usd1: ComparisonRoom = { ...base, unitId: 201, currency: "usd", totalPrice: 1_200_000, areaSqm: 100 };
    const usd2: ComparisonRoom = { ...base, unitId: 202, currency: "USD", totalPrice: 1_250_000, areaSqm: 100 };
    expect(comparisonRows([usd1, usd2])[1]).toMatchObject({
      price: "USD 1,250,000",
      delta: "总价 +USD 50,000 · 面积相同",
    });

    const cross = comparisonRows([base, { ...usd1, areaSqm: 135 }]);
    expect(cross[1].price).toBe("USD 1,200,000");
    expect(cross[1].delta).toBe("跨币种不计价差 · 面积 +15㎡");
  });

  it("缺失面积不作零处理", () => {
    const noArea: ComparisonRoom = { ...base, unitId: 301, layoutText: null, areaSqm: null, totalPrice: 3_600_000 };
    const r1 = comparisonRows([base, noArea]);
    expect(r1[1]).toMatchObject({ detail: "", delta: "总价 +100,000元" });

    const r2 = comparisonRows([noArea, base]);
    expect(r2[1].delta).toBe("总价 -100,000元");
  });

  it("金额与面积按两位小数规避浮点误差", () => {
    const a: ComparisonRoom = { ...base, unitId: 401, totalPrice: 1_000_000.1, areaSqm: 89.1 };
    const b: ComparisonRoom = { ...base, unitId: 402, totalPrice: 1_000_000.3, areaSqm: 89.3 };
    const rows = comparisonRows([a, b]);
    expect(rows[0].detail).toBe("三室两厅 · 89.1㎡");
    expect(rows[1].delta).toBe("总价 +0.2元 · 面积 +0.2㎡");
  });

  it("不透传敏感数据或内部字段", () => {
    const dirty = {
      ...base,
      customerPhone: "13800138000",
      idCard: "110101199001011234",
      internalCost: 2_800_000,
      discountPromise: "保底九折",
    } as ComparisonRoom;
    const [row] = comparisonRows([dirty]);
    expect(Object.keys(row).sort()).toEqual(["delta", "detail", "price", "title", "unitId"]);
    expect(JSON.stringify(row)).not.toMatch(/13800138000|110101|2800000|九折|customerPhone|internalCost/);
  });
});
