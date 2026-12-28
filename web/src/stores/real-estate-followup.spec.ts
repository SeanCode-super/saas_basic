import { describe, expect, it } from "vitest";
import { suggestedCall } from "../../../mobile/src/utils/re-follow-up";
import { useTradeGovernanceStore } from "../../../packages/plugin-real-estate/src/web/trade-governance/_shared";

describe("房产顾问的回访安排", () => {
  const now = new Date(2026, 11, 26, 0, 41);
  it("按原话带出时间，不统一推迟 24 小时", () => {
    expect(suggestedCall("微信确认，约2026年12月30日下午3点回访，讨论三居报价", now))
      .toEqual({ date: "2026-12-30", time: "15:00" });
    expect(suggestedCall("下周三下午2点半复看", now)).toEqual({ date: "2026-12-30", time: "14:30" });
    expect(suggestedCall("明天 10:30 回电", now)).toEqual({ date: "2026-12-27", time: "10:30" });
  });
  it("没有明确安排时由顾问选择", () => {
    expect(suggestedCall("未接听", now)).toEqual({});
    expect(suggestedCall("明天或后天再约", now)).toEqual({});
    expect(suggestedCall("明天发报价", now).time).toBeFalsy();
    expect(suggestedCall("2月30日看房", now)).toEqual({});
  });
});

it("同一客户跨页保留选房，切换客户不混入旧房号和迟到请求", () => {
  const { setSelectedOpportunityId, updateMatch } = useTradeGovernanceStore.getState();
  const read = () => useTradeGovernanceStore.getState().matchDraft;
  setSelectedOpportunityId(23);
  updateMatch(23, { unitIds: [2, 3], projectId: 1 });
  setSelectedOpportunityId(23);
  expect(read()).toEqual({ unitIds: [2, 3], projectId: 1 });
  setSelectedOpportunityId(31);
  updateMatch(23, { unitIds: [1, 2, 3] });
  expect(read()).toEqual({ unitIds: [] });
  setSelectedOpportunityId(undefined);
});
