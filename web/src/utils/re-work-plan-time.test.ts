import {describe,expect,it} from "vitest";
import {personalPlanTiming,workPlanSlot} from "../../../shared/real-estate/calendar";
const date="2028-02-29";
const form={planDate:date,timed:true,startTime:"16:00",endTime:""};

describe("个人计划时间",()=>{
  it("日期模式丢弃曾填过的隐藏时刻",()=>{
    expect(personalPlanTiming({...form,timed:false,endTime:"17:00"})).toEqual({ok:true,fields:{allDay:true}});
    expect(workPlanSlot({taskType:"PERSONAL"},date).label).toBe("个人计划");
    expect(workPlanSlot({taskType:"PERSONAL",allDay:true,scheduledStartAt:date+"T00:00:00"},date).label).toBe("个人计划");
  });
  it("开始为必填、结束可选，拒绝倒置、无效日期或时间",()=>{
    for(const invalid of [{startTime:""},{endTime:"16:00"},{endTime:"15:59"},{planDate:"2027-02-29"},{startTime:"25:90"},{endTime:"7:30"}]){
      expect(personalPlanTiming({...form,...invalid}).ok).toBe(false);
    }
    expect(personalPlanTiming(form)).toEqual({ok:true,fields:{allDay:false,scheduledStartAt:date+"T16:00:00"}});
    const result=personalPlanTiming({...form,endTime:"16:45"});
    expect(result).toEqual({ok:true,fields:{allDay:false,scheduledStartAt:date+"T16:00:00",scheduledEndAt:date+"T16:45:00"}});
    if(result.ok) expect(workPlanSlot({taskType:"PERSONAL",...result.fields},date).label).toBe("16:00–16:45 · 个人计划");
  });
});
