import { describe, expect, it } from "vitest";
import {
  MAX_RECAP_TEXT_LENGTH,
  emptyRecap,
  recapPayload,
  recapSuggestions,
  setRoomPassReason,
  toggleRoomDecision,
  type VisitRecap,
} from "../../../shared/real-estate/visit-recap";

const FIXED_NOW = new Date(2030, 4, 15, 10, 30, 0, 0).getTime();
const FIXED_BEFORE_NON_LEAP_FEB = new Date(2030, 0, 10, 9, 0, 0, 0).getTime();
const FIXED_BEFORE_LEAP_DAY = new Date(2032, 1, 28, 9, 0, 0, 0).getTime();

function makeRecap(
  overrides: Partial<VisitRecap> = {},
  labels: string[] = ["1栋101", "2栋202"],
): VisitRecap {
  return {
    ...emptyRecap(labels),
    ...overrides,
  };
}

describe("emptyRecap", () => {
  it("去除空值与重复房号并默认全部未选", () => {
    const recap = emptyRecap([
      "",
      "  ",
      " 1栋101 ",
      "2栋202",
      "1栋101",
      "3栋303 ",
      "2栋202",
    ]);

    expect(recap).toEqual({
      likes: "",
      concerns: "",
      family: "",
      question: "",
      promise: "",
      date: "",
      time: "",
      rooms: [
        { unitLabel: "1栋101", decision: "", reason: "" },
        { unitLabel: "2栋202", decision: "", reason: "" },
        { unitLabel: "3栋303", decision: "", reason: "" },
      ],
    });
  });

  it("空数组或全空白标签返回空房源列表", () => {
    expect(emptyRecap([]).rooms).toEqual([]);
    expect(emptyRecap(["", "   "]).rooms).toEqual([]);
  });
});

describe("recapPayload", () => {
  it("空复盘返回空列表且省略可选字段", () => {
    const payload = recapPayload(emptyRecap(["1栋101"]), FIXED_NOW);

    expect(payload).toEqual({
      unitFeedbacks: [],
      pendingQuestions: [],
      roomDecisions: [],
    });
    expect("nextPromise" in payload).toBe(false);
    expect("followUpAt" in payload).toBe(false);
  });

  it("按规则为非空反馈加前缀并将问题写入 pendingQuestions", () => {
    const recap = makeRecap({
      likes: " 南北通透采光好 ",
      concerns: "  楼层略低 ",
      family: " 父母在意电梯速度 ",
      question: " 物业费具体多少钱？ ",
      promise: " 核实物业费后回复 ",
    });

    const payload = recapPayload(recap, FIXED_NOW);

    expect(payload).toEqual({
      unitFeedbacks: [
        "喜欢：南北通透采光好",
        "顾虑：楼层略低",
        "家人意见：父母在意电梯速度",
      ],
      pendingQuestions: ["物业费具体多少钱？"],
      nextPromise: "核实物业费后回复",
      roomDecisions: [],
    });
    expect("followUpAt" in payload).toBe(false);
  });

  it("忽略纯空白文本项", () => {
    const recap = makeRecap({
      likes: "   ",
      concerns: "预算有点紧",
      family: "\t\n",
      question: "  ",
      promise: "  ",
    });

    const payload = recapPayload(recap, FIXED_NOW);

    expect(payload.unitFeedbacks).toEqual(["顾虑：预算有点紧"]);
    expect(payload.pendingQuestions).toEqual([]);
    expect("nextPromise" in payload).toBe(false);
  });

  it("仅提交已选房间并规范化 decision 与 reason", () => {
    const recap = makeRecap(
      {
        rooms: [
          { unitLabel: "1栋101", decision: "", reason: "PRICE" },
          { unitLabel: "2栋202", decision: "INTERESTED", reason: "PRICE" },
          { unitLabel: "3栋303", decision: "CONSIDERING", reason: "LAYOUT" },
          { unitLabel: "4栋404", decision: "PASS", reason: "PRICE" },
          { unitLabel: "5栋505", decision: "PASS", reason: "LAYOUT" },
          { unitLabel: "6栋606", decision: "PASS", reason: "SURROUNDINGS" },
          { unitLabel: "7栋707", decision: "PASS", reason: "OTHER" },
          { unitLabel: "8栋808", decision: "PASS", reason: "" },
          { unitLabel: "9栋909", decision: "PASS", reason: "UNEXPECTED" },
        ],
      },
      [],
    );

    const payload = recapPayload(recap, FIXED_NOW);

    expect(payload.roomDecisions).toEqual([
      { unitLabel: "2栋202", decision: "INTERESTED", reason: "UNKNOWN" },
      { unitLabel: "3栋303", decision: "CONSIDERING", reason: "UNKNOWN" },
      { unitLabel: "4栋404", decision: "PASS", reason: "PRICE" },
      { unitLabel: "5栋505", decision: "PASS", reason: "LAYOUT" },
      { unitLabel: "6栋606", decision: "PASS", reason: "SURROUNDINGS" },
      { unitLabel: "7栋707", decision: "PASS", reason: "OTHER" },
      { unitLabel: "8栋808", decision: "PASS", reason: "UNKNOWN" },
      { unitLabel: "9栋909", decision: "PASS", reason: "UNKNOWN" },
    ]);
  });

  it("非法房间意向值抛出中文错误", () => {
    const recap = makeRecap(
      {
        rooms: [{ unitLabel: "1栋101", decision: "MAYBE", reason: "" }],
      },
      [],
    );

    expect(() => recapPayload(recap, FIXED_NOW)).toThrow(/意向状态无效/);
  });

  it("合法未来回访时间配承诺返回本地 yyyy-MM-ddTHH:mm:00", () => {
    const recap = makeRecap({
      date: "2030-05-15",
      time: "10:31",
      promise: "发送同预算房源对比表",
    });

    const payload = recapPayload(recap, FIXED_NOW);

    expect(payload.followUpAt).toBe("2030-05-15T10:31:00");
    expect(payload.nextPromise).toBe("发送同预算房源对比表");
  });

  it("支持合法闰年日期", () => {
    const recap = makeRecap({
      date: "2032-02-29",
      time: "14:00",
      promise: "电话回访确认复看时间",
    });

    const payload = recapPayload(recap, FIXED_BEFORE_LEAP_DAY);

    expect(payload.followUpAt).toBe("2032-02-29T14:00:00");
  });

  it("日期或时间缺失其一时抛出中文错误", () => {
    expect(() =>
      recapPayload(
        makeRecap({ date: "2030-05-16", time: "", promise: "发对比表" }),
        FIXED_NOW,
      ),
    ).toThrow(/回访时间/);

    expect(() =>
      recapPayload(
        makeRecap({ date: "", time: "14:00", promise: "发对比表" }),
        FIXED_NOW,
      ),
    ).toThrow(/回访日期/);
  });

  it("格式错误或不存在的日期时间抛出中文错误", () => {
    const invalidCases: [string, string, number][] = [
      ["2030/05/16", "14:00", FIXED_NOW],
      ["2030-05-16", "9:00", FIXED_NOW],
      ["2030-02-29", "14:00", FIXED_BEFORE_NON_LEAP_FEB],
      ["2030-04-31", "14:00", FIXED_BEFORE_NON_LEAP_FEB],
      ["2030-13-01", "14:00", FIXED_NOW],
      ["2030-05-16", "24:00", FIXED_NOW],
      ["2030-05-16", "12:60", FIXED_NOW],
    ];

    for (const [date, time, now] of invalidCases) {
      expect(() =>
        recapPayload(
          makeRecap({ date, time, promise: "跟进报价" }),
          now,
        ),
      ).toThrow(Error);
    }
  });

  it("回访时间早于或等于当前时间抛出中文错误", () => {
    expect(() =>
      recapPayload(
        makeRecap({ date: "2030-05-15", time: "10:29", promise: "发资料" }),
        FIXED_NOW,
      ),
    ).toThrow(/晚于当前时间/);

    expect(() =>
      recapPayload(
        makeRecap({ date: "2030-05-15", time: "10:30", promise: "发资料" }),
        FIXED_NOW,
      ),
    ).toThrow(/晚于当前时间/);
  });

  it("填写有效回访时间但缺少 promise 时抛出中文错误", () => {
    expect(() =>
      recapPayload(
        makeRecap({ date: "2030-05-16", time: "09:30", promise: "   " }),
        FIXED_NOW,
      ),
    ).toThrow(/下一步承诺/);
  });

  it("文本字段恰好 200 字通过，超过 200 字抛出中文错误", () => {
    const okText = "房".repeat(MAX_RECAP_TEXT_LENGTH);
    const overText = "房".repeat(MAX_RECAP_TEXT_LENGTH + 1);

    expect(() =>
      recapPayload(
        makeRecap({
          likes: okText,
          concerns: okText,
          family: okText,
          question: okText,
          promise: okText,
        }),
        FIXED_NOW,
      ),
    ).not.toThrow();

    const fields = ["likes", "concerns", "family", "question", "promise"] as const;
    for (const field of fields) {
      expect(() =>
        recapPayload(makeRecap({ [field]: overText }), FIXED_NOW),
      ).toThrow(/不能超过200字/);
    }
  });
});

describe("room helpers", () => {
  it("toggleRoomDecision 支持切换与取消选中且不修改原对象", () => {
    const initial = emptyRecap(["1栋101", "2栋202"]);

    const selectedPass = toggleRoomDecision(initial, "1栋101", "PASS");
    expect(selectedPass.rooms[0]).toEqual({
      unitLabel: "1栋101",
      decision: "PASS",
      reason: "UNKNOWN",
    });
    expect(initial.rooms[0]).toEqual({
      unitLabel: "1栋101",
      decision: "",
      reason: "",
    });

    const withReason = setRoomPassReason(selectedPass, "1栋101", "PRICE");
    expect(withReason.rooms[0]).toEqual({
      unitLabel: "1栋101",
      decision: "PASS",
      reason: "PRICE",
    });

    const switched = toggleRoomDecision(withReason, "1栋101", "INTERESTED");
    expect(switched.rooms[0]).toEqual({
      unitLabel: "1栋101",
      decision: "INTERESTED",
      reason: "UNKNOWN",
    });

    const cleared = toggleRoomDecision(switched, "1栋101", "INTERESTED");
    expect(cleared.rooms[0]).toEqual({
      unitLabel: "1栋101",
      decision: "",
      reason: "",
    });
  });
});

describe("recapSuggestions", () => {
  it("空白复盘不臆造任何建议", () => {
    expect(recapSuggestions(emptyRecap(["1栋101", "2栋202"]))).toEqual([]);
  });

  it("按价格顾虑、家人意见、排除房源与待核实问题生成对应准备建议", () => {
    const recap = makeRecap(
      {
        concerns: "觉得总价偏贵，超出预算",
        family: "父母想再看看其他楼层",
        question: "确认满五唯一情况",
        rooms: [
          { unitLabel: "1栋101", decision: "PASS", reason: "PRICE" },
          { unitLabel: "2栋202", decision: "INTERESTED", reason: "UNKNOWN" },
          { unitLabel: "3栋303", decision: "CONSIDERING", reason: "UNKNOWN" },
        ],
      },
      [],
    );

    const suggestions = recapSuggestions(recap);

    expect(suggestions.filter((s) => s.includes("价差对照"))).toHaveLength(1);
    expect(suggestions.some((s) => s.includes("核实家庭成员"))).toBe(true);
    expect(
      suggestions.some((s) => s.includes("已排除 1栋101") && s.includes("换选")),
    ).toBe(true);
    expect(suggestions.some((s) => s.includes("2栋202"))).toBe(true);
    expect(suggestions.some((s) => s.includes("3栋303"))).toBe(true);
    expect(suggestions.some((s) => s.includes("待确认问题"))).toBe(true);
  });

  it("非分类顾虑仍给出客观核验建议", () => {
    const recap = makeRecap({
      concerns: "担心业主腾房周期较长",
    });

    const suggestions = recapSuggestions(recap);

    expect(suggestions).toHaveLength(1);
    expect(suggestions[0]).toContain("顾虑");
  });
});
