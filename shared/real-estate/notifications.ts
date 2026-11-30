export type ReminderTarget = {
  kind: "OPPORTUNITY" | "ASSIGNMENT" | "UNIT";
  recordId: number;
  projectId?: number;
  reference: string;
};
export type Reminder = {
  id: number;
  title: string;
  sanitizedBody?: string;
  readFlag: boolean;
  createdAt: string;
  sentAt?: string;
  target?: ReminderTarget | null;
};
export type ReminderQuery = { recordId?: number; beforeId?: number; unreadOnly?: boolean };
export type ReminderDestination = { domain: string; page: string; recordId?: number; query?: Record<string, string>; label: string };

export function reminderDestination(target: ReminderTarget | null | undefined, allowed: Set<string>): ReminderDestination | undefined {
  if (!target?.recordId) return;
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
