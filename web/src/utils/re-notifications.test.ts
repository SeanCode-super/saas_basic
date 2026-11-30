import {describe,expect,it} from "vitest";
import {createInboxPager,initialInboxState,reminderDestination,type Reminder,type ReminderQuery} from "../../../shared/real-estate/notifications";

function reminder(id:number):Reminder { return {id,title:"建档",createdAt:"2026-11-29T08:10:00",readFlag:false}; }
describe("顾问的消息提醒",()=>{
  it("刷新时收到迟到的列表仍保留已确认的已读状态",async()=>{
    const state=initialInboxState();
    let respond!:(rows:Reminder[])=>void;
    const pager=createInboxPager(state,()=>new Promise(resolve=>{respond=resolve;}),async()=>{});
    const opened=reminder(8), pending=pager.load();
    await pager.markRead(opened);
    respond([reminder(8),reminder(7)]);await pending;
    expect(state.rows.map(r=>r.id)).toEqual([7]);
  });
  it("第一页全部标读后还能沿服务端游标接着读",async()=>{
    const state=initialInboxState(),requests:ReminderQuery[]=[];
    const pager=createInboxPager(state,async query=>{
      requests.push(query);
      const rows = query.beforeId ? [reminder(1)] : Array.from({length:50},(_,i)=>reminder(51-i));
      // The native Android runtime used by this shared pager predates Array.at.
      Object.defineProperty(rows, "at", { value: undefined });
      return rows;
    },async()=>{});
    await pager.load();for(const row of [...state.rows])await pager.markRead(row);
    expect(requests[1]?.beforeId).toBe(2);expect(state.rows.map(r=>r.id)).toEqual([1]);
  });
  it("兼岗切换后只出现该岗位能打开的业务入口",()=>{
    const to={kind:"ASSIGNMENT" as const,recordId:8,reference:"交接单 #8"};
    expect(reminderDestination(to,new Set(["customers/assignments"]))).toMatchObject({domain:"customers",recordId:8});
    expect(reminderDestination(to,new Set(["work/today","customers/pool"]))).toMatchObject({domain:"work",query:{assignmentId:"8"}});
    expect(reminderDestination(to,new Set(["work/today","funds/receipts"]))).toBeUndefined();
    expect(reminderDestination({kind:"UNIT",recordId:10,projectId:4,reference:"1栋201"},new Set(["projects/inventory"]))).toMatchObject({recordId:4,query:{unitId:"10"}});
    expect(reminderDestination(null,new Set(["customers/opportunities"]))).toBeUndefined();
  });
});
