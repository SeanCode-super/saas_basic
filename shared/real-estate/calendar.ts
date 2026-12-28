export function localWorkDate(daysFromToday = 0, now = new Date()) {
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysFromToday, 12);
  return [day.getFullYear(), String(day.getMonth()+1).padStart(2,"0"), String(day.getDate()).padStart(2,"0")].join("-");
}

export interface WorkPlanTiming {
  allDay?: boolean;
  scheduledStartAt?: string;
  scheduledEndAt?: string;
}

type PlanTimeForm={planDate:string;timed:boolean;startTime:string;endTime:string};
type PlanTimeResult={ok:true;fields: WorkPlanTiming} | {ok:false;issue:string};

export function personalPlanTiming(form:PlanTimeForm):PlanTimeResult {
  const day=form.planDate;
  const date=new Date(day+"T12:00:00Z");
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0,10)!==day)
    return {ok:false,issue:"请选择有效的计划日期"};
  if(!form.timed) return {ok:true,fields:{allDay:true}};
  const clock=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
  if(!clock.test(form.startTime)) return {ok:false,issue:"请选择开始时间"};
  if(form.endTime && !clock.test(form.endTime)) return {ok:false,issue:"请选择有效的结束时间"};
  if(form.endTime && form.endTime<=form.startTime) return {ok:false,issue:"结束时间须晚于开始时间"};
  return {ok:true,fields:{
    allDay:false,scheduledStartAt:day+"T"+form.startTime+":00",
    ...(form.endTime?{scheduledEndAt:day+"T"+form.endTime+":00"}:{})
  }};
}

export function workPlanSlot(plan:{taskType:string} & WorkPlanTiming,day:string) {
  const start=plan.allDay ? undefined : plan.scheduledStartAt;
  const kind=plan.taskType?.startsWith("PROMISE_") ? "客户承诺" : plan.taskType==="INTERNAL_REVIEW" ? "内部督办" : plan.taskType==="CALL_BACK"?"回电待办":"个人计划";
  const end=plan.scheduledEndAt;
  const interval=start && end && (plan.taskType==="PERSONAL" || plan.taskType==="SELF_TASK") && end>start
    ? "–"+(end.slice(0,10)===start.slice(0,10) ? end.slice(11,16) : end.slice(5,16).replace("T"," "))
    : "";
  return {
    sortAt:start || day+"T23:59:59.999",
    label:start ? start.slice(11,16)+interval+" · "+kind : kind
  };
}

export function workPlanTitle(plan:{taskType:string;title:string},customer?:{opportunityCode:string;title:string;summaryRestricted?:boolean}) {
  if (customer?.title && !customer.summaryRestricted && plan.taskType?.startsWith("PROMISE_")) return customer.title + " · " + plan.title;
  if (customer?.title && !customer.summaryRestricted && plan.taskType==="CALL_BACK" && plan.title==="婉拒后跟进："+customer.opportunityCode) {
    return "回电确认下次带看 · "+customer.title;
  }
  return plan.title;
}
