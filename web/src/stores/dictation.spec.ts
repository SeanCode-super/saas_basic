import { expect, it } from "vitest";
import { extractNote } from "../../../shared/real-estate/dictation";

const now = new Date(2026,11,25,13,0);
it.each(["首付预算80万","每月月供预算9000元","预算不是230万","预算230万左右","预算两百多万","原预算230万，现预算210万","预算200到230万","总价240万","预算不是230万，是220万","预算230万美元","总价上限未定"])("金额不明时不填 %s",text=>{
  expect(extractNote(text,now).budgetMax).toBeUndefined();
});
it("区分需求、顾虑、决策人与回访约定",()=>{
  expect(extractNote("预算不超过230.5万元，想要朝南三居，担心车位不够，太太拍板，明天下午三点半发户型图",now)).toEqual({
    budgetMax:"2305000",preference:"朝南三居",concern:"车位不够",decider:"太太",
    nextDueAt:"2026-12-26T15:30",nextAction:"发户型图"
  });
  expect(extractNote("下周一14:05回访",now).nextDueAt).toBe("2026-12-28T14:05");
  expect(extractNote("太太拍板，先生决定",now).decider).toBeUndefined();
  expect(extractNote("不是太太拍板，不想要大户型，不担心车位",now)).toEqual({});
});
it.each(["明天三点回访","周末再说","今天上午九点回访","明天下午三点左右回访","明天15:80回访","明天下午三点不再回访","明天15:00回访，后天15:00回访"])("不猜时间 %s",text=>{
  expect(extractNote(text,now).nextDueAt).toBeUndefined();
});

it("口述不带标点，中文金额和全角数字按原意识别",()=>{
  const draft=extractNote("客户预算两百三十万想要朝南三居担心车位不够太太拍板明天下午三点发户型图",now);
  expect(draft).toEqual({budgetMax:"2300000",preference:"朝南三居",concern:"车位不够",
    decider:"太太",nextDueAt:"2026-12-26T15:00",nextAction:"发户型图"});
  expect(extractNote("预算上限２１０万").budgetMax).toBe("2100000");
  expect(extractNote("预算两百三万").budgetMax).toBeUndefined();
  expect(extractNote("不介意车位").concern).toBeUndefined();
});
