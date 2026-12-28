import { expect, it, vi } from "vitest";
import { checkoutAddress, progressSummary, renewal, serviceHint, startCheckout, subscriptionOffer } from "../../../shared/real-estate/subscription";

const area = { workspacePublicId: "local", kind: "TEAM", canRenew: true, seats: 5, serviceStatus: "TRIAL" as const,
  serviceUntil: "2027-02-03T14:15:00" };
const quote = { amount: 399, currency: "CNY", seats: 5, durationDays: 30, workspaceType: "TEAM", availableChannels: ["WECHAT", "MOCK_SANDBOX"] };
const offer = subscriptionOffer(area, quote);
it("到期时间来自服务端，试用与只读分开显示，沙箱不是顾问付款渠道", () => {
  expect(serviceHint(area)).toBe("试用至 2027-02-03 14:15");
  expect(serviceHint({ ...area, serviceStatus: "READ_ONLY" })).toContain("仅可查看");
  expect(offer.channels).toEqual(["WECHAT"]);
  expect(offer.summary).toContain("399.00");
  expect(() => subscriptionOffer({ ...area, canRenew: false }, quote)).toThrow();
  expect(() => subscriptionOffer(area, { ...quote, seats: 6 })).toThrow();
  expect(() => renewal(offer, "ALIPAY", "order")).toThrow();
});
it("续费下单丢回执后复用原单，失效旧单不再跳转，重新确认可另起一单", async () => {
  const next = vi.fn().mockReturnValueOnce("a").mockReturnValueOnce("b");
  const expired = { ...renewal(offer,"WECHAT","a"), status: "EXPIRED", durationDays: 30, payUrl: "https://example.invalid" };
  const send = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(expired)
    .mockResolvedValueOnce({ ...expired, orderNo: "b", status: "PENDING" });
  await expect(startCheckout(offer,"WECHAT",next,send)).rejects.toThrow("offline");
  await expect(startCheckout(offer,"WECHAT",next,send)).rejects.toThrow("失效");
  await expect(startCheckout(offer,"WECHAT",next,send)).resolves.toBe("https://example.invalid/");
  expect(send.mock.calls.map(([v]) => v.orderNo)).toEqual(["a","a","b"]);
  for (const change of [{ amount: 1 }, { currency: "USD" }, { purpose: "TOP_UP" }, { payUrl: "http://example.invalid" }]) {
    expect(() => checkoutAddress({ ...expired, status: "PENDING", ...change },expired,30)).toThrow();
  }
});
it("只导出非受限记录的编号、阶段与创建日期，翻页数据不一致时停止", async () => {
  const first = { opportunityCode: "A", stage: "NEW", createdAt: "2026-01-01", title: "客户姓名" };
  const second = { ...first, opportunityCode: "B", summaryRestricted: true };
  const report = await progressSummary(async page => ({ total: 2, items: [page === 1 ? first : second] }));
  expect(JSON.parse(report)).toEqual([{ code: "A", stage: "NEW", createdAt: "2026-01-01" }]);
  await expect(progressSummary(async () => ({ total: 2, items: [first] }))).rejects.toThrow("变化");
});

it("到期首页仅保留授权商机进度，跨页不展示受限记录", async () => {
  const { historyPage } = await import("../../../shared/real-estate/read-only-history");
  const row = { opportunityCode: "A", stage: "NEW", createdAt: "2026-12-28T10:01:00", title: "姓名" };
  const data = { total: 21, items: [row, { ...row, opportunityCode: "B", summaryRestricted: true }] };
  expect(historyPage(data, 1)).toEqual({ page: 1, more: true, rows: [{ code: "A", stage: "新建", time: "2026-12-28 10:01" }] });
  expect(historyPage({ ...data, items: [] }, 2).more).toBe(false);
  expect(() => historyPage({ ...data, total: -1 }, 1)).toThrow();
});
