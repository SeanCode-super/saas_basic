import { cleanup, render, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { reviewNote, reviewedPayload, dictate } from "../../../shared/real-estate/reviewed-note";
import ReviewedNote from "../../../packages/plugin-real-estate/src/web/customers/ReviewedNote";
import { saveReviewedNote } from "../../../packages/plugin-real-estate/src/api/real-estate";

vi.mock("../../../packages/plugin-real-estate/src/api/real-estate",()=>({saveReviewedNote:vi.fn()}));
afterEach(()=>{cleanup();vi.resetAllMocks();vi.unstubAllGlobals();});
const profile = {id:5,version:2,budgetCurrency:"CNY",budgetMin:1800000,budgetMax:2200000,
  nextAction:"核对车位",familyMembers:[{id:7,salutation:"太太",roles:["PAYER"]}]};
const text = "客户预算上限调到230万，想要朝南三居，担心车位不够，太太拍板，明天下午三点发户型图";

it("未选择的候选不写入，勾选后保留原计划校验值",()=>{
  const draft=reviewNote(text,new Date(2026,11,31,11));
  expect(draft.budgetMax).toBe("2300000");
  expect(draft.nextAction).toContain("发户型图");
  expect(draft.date).toBe("2027-01-01");
  expect(draft.time).toBe("15:00");
  expect(reviewedPayload(profile,text,"CALL",draft,true,false)).toEqual({
    expectedVersion:2,summary:text,channel:"CALL",confirmedEffective:true
  });
  draft.selected={budgetMax:true,plan:true,decider:true};
  expect(()=>reviewedPayload(profile,text,"CALL",draft,true,true,0)).toThrow(/成员/);
  draft.member="7";
  expect(reviewedPayload(profile,text,"CALL",draft,true,true,0)).toMatchObject({
    budgetMax:"2300000",priorAction:"核对车位",deciderId:7,nextDueAt:"2027-01-01T15:00:00"
  });
  expect(()=>reviewedPayload(profile,text,"CALL",draft,true,false,0)).toThrow(/无权/);
  draft.budgetMax="230";
  expect(()=>reviewedPayload(profile,text,"CALL",draft,true,true,0)).toThrow(/下限/);
});

it("重新编辑原文后必须重新提取和确认，不能重复点击保存",async()=>{
  vi.mocked(saveReviewedNote).mockResolvedValue(true);
  const onSaved=vi.fn();
  render(<ReviewedNote profile={profile} canUpdate onSaved={onSaved}/>);
  fireEvent.click(screen.getByText("口述跟进"));
  const input=screen.getByPlaceholderText(/用输入法语音或粘贴/);
  fireEvent.change(input,{target:{value:text}});
  fireEvent.click(screen.getByText("电话"));
  fireEvent.click(screen.getByText("提取并核对"));
  fireEvent.click(screen.getByLabelText("更新总价上限（元）"));
  fireEvent.change(input,{target:{value:"只确认了朝向"}});
  expect(screen.queryByText("保存跟进及勾选项")).toBeNull();
  fireEvent.click(screen.getByText("提取并核对"));
  fireEvent.click(screen.getByLabelText("已核对本次有效沟通和勾选项"));
  const button=screen.getByText("保存跟进及勾选项");
  fireEvent.click(button);
  fireEvent.click(button);
  await screen.findByText(/跟进已保存/);
  expect(saveReviewedNote).toHaveBeenCalledTimes(1);
  expect(saveReviewedNote).toHaveBeenCalledWith(5,{summary:"只确认了朝向",channel:"CALL",expectedVersion:2,confirmedEffective:true});
  expect(onSaved).toHaveBeenCalledTimes(1);
});

it("离开客户后忽略迟到的听写结果",()=>{
  let emit!:()=>void;
  class Speech {
    onresult!: (event:unknown)=>void;
    start(){emit=()=>this.onresult({results:[[{transcript:"语音内容"}]]});}
    abort(){}
  }
  vi.stubGlobal("SpeechRecognition",Speech);
  const write=vi.fn();
  const mic=dictate(write,vi.fn(),vi.fn());
  emit();
  mic.cancel();
  emit();
  expect(write).toHaveBeenCalledTimes(1);
});
