import { describe, expect, it } from "vitest";
import { calculateFullPurchasePlan, defaultDeedTaxRatePct } from "../../../../../shared/real-estate/purchase-cost";
import { familyShareNotes, revisitQuestions, summarizeShareReactions } from "../../../../../shared/real-estate/share-feedback";

describe("smart matching purchase cost and share feedback engine", () => {
  it("calculates commercial, provident, and mixed loan plans with equal installment and equal principal", () => {
    const eqInst = calculateFullPurchasePlan({
      totalPrice: 2_000_000,
      areaSqm: 120,
      downPaymentPercent: 30,
      years: 30,
      loanType: "COMMERCIAL",
      repaymentMethod: "EQUAL_INSTALLMENT",
      commercialRatePct: 3.6,
      deedTaxRatePct: defaultDeedTaxRatePct(120, true),
      maintenanceFundPerSqm: 100,
      miscFees: 500
    })!;
    expect(eqInst.downPayment).toBe(600_000);
    expect(eqInst.totalPrincipal).toBe(1_400_000);
    expect(eqInst.deedTax).toBe(20_000);
    expect(eqInst.maintenanceFund).toBe(12_000);
    expect(eqInst.totalUpfrontCash).toBe(632_500);
    expect(eqInst.firstMonthPayment).toBeCloseTo(eqInst.lastMonthPayment, 2);

    const mixedPrin = calculateFullPurchasePlan({
      totalPrice: 2_000_000,
      areaSqm: 145,
      downPaymentPercent: 30,
      years: 20,
      loanType: "MIXED",
      repaymentMethod: "EQUAL_PRINCIPAL",
      commercialRatePct: 3.5,
      providentRatePct: 2.85,
      providentLoanAmount: 600_000,
      deedTaxRatePct: defaultDeedTaxRatePct(145, false),
      maintenanceFundPerSqm: 100,
      miscFees: 0
    })!;
    expect(mixedPrin.providentPrincipal).toBe(600_000);
    expect(mixedPrin.commercialPrincipal).toBe(800_000);
    expect(mixedPrin.deedTax).toBe(40_000);
    expect(mixedPrin.firstMonthPayment).toBeGreaterThan(mixedPrin.lastMonthPayment);
    expect(mixedPrin.monthlyDecrease).toBeGreaterThan(0);
  });

  it("aggregates guest favorite/exclude reactions and revisit questions per unit", () => {
    const raw = JSON.stringify([
      {
        scope: "GROUP",
        mine: "true",
        payload: JSON.stringify({
          room: "17-1203",
          note: "确认客厅采光",
          revisit: true,
          reactions: { "17-1203": "FAVORITE", "17-1204": "EXCLUDE" }
        })
      },
      {
        scope: "ADVISOR_ONLY",
        payload: JSON.stringify({
          room: "17-1203",
          note: "预算可再谈",
          revisit: false,
          reactions: { "17-1203": "FAVORITE" }
        })
      }
    ]);
    expect(familyShareNotes(raw)).toHaveLength(2);
    const summary = summarizeShareReactions(raw);
    expect(summary["17-1203"]).toEqual({ favorites: 2, excludes: 0, questionCount: 1 });
    expect(summary["17-1204"]).toEqual({ favorites: 0, excludes: 1, questionCount: 0 });
    expect(revisitQuestions(raw)).toContain("17-1203 · 确认客厅采光");
  });
});
