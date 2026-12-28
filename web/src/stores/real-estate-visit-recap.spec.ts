import { describe, expect, it } from "vitest";
import { emptyRecap, recapPayload } from "../../../shared/real-estate/visit-recap";

describe("带看复盘", () => {
  const now = new Date(2026, 11, 25, 10, 0).getTime();
  it("只入档真实填写的内容，不默认预约", () => {
    const value = emptyRecap(["301","302","301"," "]);
    expect(value.rooms.map(r => r.unitLabel)).toEqual(["301","302"]);
    expect(recapPayload(value,now).roomDecisions).toEqual([]);
    expect(recapPayload(value,now).followUpAt).toBeUndefined();
    Object.assign(value, { likes:" 南向 ", concerns:"总价", family:"想看低楼层", question:"车位价格" });
    Object.assign(value.rooms[0], {decision:"INTERESTED",reason:"PRICE"});
    Object.assign(value.rooms[1], {decision:"PASS",reason:"LAYOUT"});
    const payload = recapPayload(value,now);
    expect(payload.unitFeedbacks).toEqual(["喜欢：南向","顾虑：总价","家人意见：想看低楼层"]);
    expect(payload.pendingQuestions).toEqual(["车位价格"]);
    expect(payload.roomDecisions.map(r=>r.reason)).toEqual(["UNKNOWN","LAYOUT"]);
  });
  it("坚持按顾问选择的本地时间安排，拒绝缺项、过去或无效日期", () => {
    const value = { ...emptyRecap([]), date:"2026-12-26",time:"11:30",promise:"提供价差" };
    expect(recapPayload(value,now).followUpAt).toBe("2026-12-26T11:30:00");
    for (const input of [{time:""},{date:""},{date:"2026-12-24"},{time:"24:00"},{date:"2027-02-29"},{promise:" "}]) {
      expect(()=>recapPayload({...value,...input},now)).toThrow();
    }
  });
});
