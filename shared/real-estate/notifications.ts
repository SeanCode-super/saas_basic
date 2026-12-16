export type ReminderTarget = {
  kind: "OPPORTUNITY" | "ASSIGNMENT" | "UNIT";
  recordId: number;
  projectId?: number;
  reference: string;
};
export type Reminder = {
  id: number;
  eventType?: string;
  opportunityId?: number | null;
  title: string;
  sanitizedBody?: string;
  readFlag: boolean;
  createdAt: string;
  sentAt?: string;
  target?: ReminderTarget | null;
};
export type ReminderQuery = { recordId?: number; beforeId?: number; unreadOnly?: boolean };
export type ReminderDestination = { domain: string; page: string; recordId?: number; query?: Record<string, string>; label: string };

export function reminderDestination(
  target: ReminderTarget | null | undefined,
  allowed: Set<string>,
  row?: Partial<Reminder>
): ReminderDestination | undefined {
  if (target?.recordId) {
    const id = target.recordId;
    if (target.kind === "OPPORTUNITY" && allowed.has("customers/opportunities")) {
      return {domain:"customers",page:"opportunities",recordId:id,label:"查看客户"};
    }
    if (target.kind === "UNIT" && target.projectId && allowed.has("projects/inventory")) {
      return {domain:"projects",page:"inventory",recordId:target.projectId,query:{unitId:String(id)},label:"查看房号"};
    }
    if (target.kind === "ASSIGNMENT") {
      if (allowed.has("customers/assignments")) return {domain:"customers",page:"assignments",recordId:id,label:"查看交接单"};
      if (allowed.has("work/today") && allowed.has("customers/pool")) {
        return {domain:"work",page:"today",query:{assignmentId:String(id)},label:"查看待接客户"};
      }
    }
  }
  const ev = (row?.eventType || "").toUpperCase();
  const title = row?.title || "";
  if (ev.includes("RADAR") || ev.includes("FLOOR_PLAN_LEAD") || title.includes("访客雷达") || title.includes("海报扫码")) {
    if (allowed.has("customers/opportunities")) {
      return row?.opportunityId
        ? {domain:"customers",page:"opportunities",recordId:row.opportunityId,label:"立即跟进客户"}
        : {domain:"customers",page:"opportunities",label:"查看意向客户"};
    }
  }
  if (ev.startsWith("PLAN_") || title.includes("计划") || title.includes("待办")) {
    if (allowed.has("work/today")) return {domain:"work",page:"today",label:"前往今日工作"};
    if (allowed.has("work/calendar")) return {domain:"work",page:"calendar",label:"前往日历计划"};
  }
  if (ev.startsWith("VISIT") || title.includes("带看")) {
    if (allowed.has("visits/schedule")) return {domain:"visits",page:"schedule",label:"前往带看管理"};
    if (allowed.has("work/today")) return {domain:"work",page:"today",label:"前往今日工作"};
  }
  if (ev.includes("POOL") || title.includes("公海")) {
    if (allowed.has("customers/pool")) return {domain:"customers",page:"pool",label:"前往公海抢客"};
  }
  if (ev.includes("APPROVAL") || ev.includes("OA") || ev.includes("LEAVE") || title.includes("审批") || title.includes("请假")) {
    if (allowed.has("oa/approvals")) return {domain:"oa",page:"approvals",label:"前往审批中心"};
  }
  if (ev.includes("COMMISSION") || ev.includes("PAYMENT") || ev.includes("RECEIPT") || title.includes("佣金") || title.includes("回款")) {
    if (allowed.has("commissions/mine")) return {domain:"commissions",page:"mine",label:"前往我的佣金"};
    if (allowed.has("funds/receipts")) return {domain:"funds",page:"receipts",label:"前往收付核销"};
  }
  if (ev.includes("LEAD") || ev.includes("OPPORTUNITY") || ev.includes("ASSIGNMENT") || title.includes("客户") || title.includes("商机")) {
    if (allowed.has("customers/opportunities")) {
      return {domain:"customers",page:"opportunities",label:"前往我的客户"};
    }
    if (allowed.has("customers/pool")) return {domain:"customers",page:"pool",label:"前往公海客户"};
  }
  if (allowed.has("work/today")) {
    return {domain:"work",page:"today",label:"前往今日工作"};
  }
}
export function reminderDate(row: Pick<Reminder,"createdAt"|"sentAt">) {
  if (row.sentAt) {
    const local=new Date(row.sentAt);
    if (Number.isFinite(local.getTime())) {
      const two=(n:number)=>String(n).padStart(2,"0");
      return local.getFullYear()+"-"+two(local.getMonth()+1)+"-"+two(local.getDate())+" "
        +two(local.getHours())+":"+two(local.getMinutes())+":"+two(local.getSeconds());
    }
  }
  return (row.createdAt || "").slice(0,19).replace("T"," ");
}

export function initialInboxState() {
  return {rows:[] as Reminder[],loaded:false,busy:false,more:false,marking:[] as number[],error:"",unread:true};
}
export function createInboxPager(state: ReturnType<typeof initialInboxState>,
  fetchPage: (query: ReminderQuery) => Promise<Reminder[]>, mark: (id:number) => Promise<unknown>) {
  let sequence=0;
  let cursor:number|undefined, lastScope="";
  const markedWhileLoading=new Set<number>();
  async function load(recordId?: number, append=false, view="") {
    const beforeId=append ? cursor : undefined;
    if (append && (!beforeId || state.busy)) return;
    const call=++sequence;
    state.busy=true;
    state.error="";
    markedWhileLoading.clear();
    const scope=JSON.stringify([view,recordId,state.unread]);
    if (!append && lastScope!==scope) {state.rows=[];state.loaded=false;state.more=false;cursor=undefined;}
    if(!append)lastScope=scope;
    try {
      const fetched=await fetchPage({recordId,beforeId,unreadOnly:recordId ? false : state.unread});
      if (call !== sequence) return;
      if(!append)state.rows=[];
      state.loaded=true;
      const seen=new Set(state.rows.map(r=>r.id));
      cursor=fetched[fetched.length - 1]?.id;
      for(const row of fetched) {
        if(markedWhileLoading.has(row.id))row.readFlag=true;
        if(!seen.has(row.id) && (recordId || !state.unread || !row.readFlag)) state.rows.push(row);
      }
      state.more=!recordId && fetched.length===50;
    } catch (error: any) {
      if (call===sequence) {
        if([401,403,404].includes(error?.statusCode ?? error?.response?.status)){state.rows=[];state.loaded=false;state.more=false;cursor=undefined;}
        state.error=error?.message || "提醒读取失败，请重试";
      }
    } finally {
      if (call===sequence) state.busy=false;
    }
  }
  async function markRead(row:Reminder,recordId?:number) {
    if (row.readFlag || state.marking.includes(row.id)) return false;
    state.marking.push(row.id);
    try {
      await mark(row.id);
      if(state.busy)markedWhileLoading.add(row.id);
      const current=state.rows.find(item=>item.id===row.id);
      if (current) current.readFlag=true;
      if (!recordId && state.unread) state.rows=state.rows.filter(item=>!item.readFlag);
      if(!recordId && state.unread && !state.rows.length && state.more && !state.busy)await load(undefined,true);
      return true;
    } catch (error: any) {
      state.error=error?.message || "标记失败，请重试";
      return false;
    } finally { state.marking=state.marking.filter(id=>id!==row.id); }
  }
  return {load, markRead};
}
