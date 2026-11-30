export interface FollowUpEntry {
  id: number | string;
  occurredAt: string;
  operatorUserName?: string;
  channel: string;
  quoteOrSummary: string;
  nextAction?: string;
  nextDueAt?: string;
  recordedAt?: string;
  effectiveComm?: boolean;
  communicatedMembers?: { id: string | number | null; salutation: string }[];
  projectCode?: string;
  projectName?: string;
  unitLabel?: string;
  interestsAndObjections?: string;
  stageBefore?: string;
  stageAfter?: string;
  intentLevel?: number;
  intentBasis?: string;
  nextOwnerUserId?: number | string;
  nextOwnerName?: string;
  deferred?: boolean;
  deferReason?: string;
  backfill?: boolean;
  renewsProtection?: boolean;
}

export interface FollowUpCursor {
  occurredAt: string;
  id: string;
}

export interface FollowUpPage {
  items: FollowUpEntry[];
  nextCursor: FollowUpCursor | null;
  summaryRestricted: boolean;
}

export interface FollowUpHistoryState {
  items: FollowUpEntry[];
  cursor: FollowUpCursor | null;
  loading: boolean;
  loaded: boolean;
  restricted: boolean;
  error: string;
}

export function newFollowUpHistoryState(): FollowUpHistoryState {
  return { items: [], cursor: null, loading: false, loaded: false, restricted: false, error: "" };
}

type FetchPage = (id: number, before: FollowUpCursor | null) => Promise<FollowUpPage>;

export function createFollowUpHistory(fetchPage: FetchPage, changed: (state: FollowUpHistoryState) => void) {
  let opportunityId: number | undefined;
  let generation = 0;
  let state = newFollowUpHistoryState();

  function setState(next: FollowUpHistoryState) {
    state = next;
    changed(next);
  }

  function clear() {
    generation++;
    opportunityId = undefined;
    setState(newFollowUpHistoryState());
  }

  async function read(refresh: boolean) {
    if (!opportunityId || (!refresh && (state.loading || state.restricted || (state.loaded && !state.cursor)))) return;
    const active = generation;
    setState({ ...state, loading: true, error: "" });
    try {
      const page = await fetchPage(opportunityId, refresh ? null : state.cursor);
      if (active !== generation) return;
      if (page.summaryRestricted) {
        setState({ ...newFollowUpHistoryState(), loaded: true, restricted: true });
        return;
      }
      setState({ items: refresh ? page.items : [...state.items, ...page.items], cursor: page.nextCursor, loading: false, loaded: true, restricted: false, error: "" });
    } catch (error) {
      if (active !== generation) return;
      const failure = error as { code?: string; message?: string; statusCode?: number; response?: { status?: number; data?: { code?: string } } };
      const status = failure?.response?.status ?? failure?.statusCode;
      const code = failure?.response?.data?.code ?? failure?.code ?? "";
      const lostAccess = [401, 403, 404].includes(status ?? 0) || failure?.message === "SESSION_CHANGED"
        || ["FORBIDDEN", "UNAUTHORIZED", "AUTH_FORBIDDEN", "AUTH_UNAUTHORIZED", "OPPORTUNITY_NOT_FOUND"].includes(code);
      if (lostAccess) {
        setState({ ...newFollowUpHistoryState(), restricted: true, error: "当前账号已无法查看这位客户的跟进记录" });
      } else {
        setState({ ...state, loading: false, error: "跟进记录读取失败，请重试" });
      }
    }
  }

  function open(id: number) {
    if(id !== opportunityId)clear(); else generation++;
    opportunityId = id;
    return read(true);
  }

  return { open, clear, more: () => read(false) };
}

const channels: Record<string, string> = {
  PHONE: "电话", CALL: "电话", WECHAT: "微信", IN_PERSON: "案场面谈", ONSITE: "到访",
  ONLINE_TOUR: "线上带看", VISIT: "带看", SMS: "短信", OTHER: "其他"
};
export function followUpChannel(channel: string) { return channels[channel] || channel; }
export function followUpTime(time: string) { return time.replace("T", " ").slice(0, 16); }


const stageNames: Record<string,string> = {
  NEW:"新建", CONTACTED:"已联系", VISITING:"带看中", NEGOTIATING:"洽谈中", INTENT:"有意向",
  SUBSCRIBED:"已认购", SIGNED:"已签约", DEFERRED:"暂缓", PAUSED:"暂缓", LOST:"已结束"
};
export function opportunityStageLabel(stage?: string) { return stage ? stageNames[stage] || "阶段待核对" : "阶段待核对"; }
export function followUpDetails(row: FollowUpEntry) {
  const details: {label:string;value:string}[] = [];
  function add(label:string, value?:string) { if(value) details.push({label,value}); }
  add("经办人",row.operatorUserName);
  add("参与家庭成员",row.communicatedMembers?.map(m=>m.salutation).join("、"));
  add("楼盘与房号",[row.projectName || row.projectCode,row.unitLabel].filter(Boolean).join(" · "));
  add("关注与异议",row.interestsAndObjections);
  const stages=[row.stageBefore,row.stageAfter].filter((v,i,a): v is string=>!!v && a.indexOf(v)===i);
  add("跟进阶段",stages.map(opportunityStageLabel).join(" → "));
  if (row.intentLevel!=null) add("意向评分",row.intentLevel===0 ? "资料不足" : row.intentLevel+" / 5");
  add("评分依据",row.intentBasis);
  if (row.effectiveComm!=null) add("沟通结果",row.effectiveComm ? "有效沟通" : "未形成有效沟通");
  add("下次负责人",row.nextOwnerName || (row.nextOwnerUserId!=null ? "员工 "+row.nextOwnerUserId : undefined));
  if (row.nextDueAt) add("下次联系",followUpTime(row.nextDueAt));
  if (row.deferred || row.deferReason) add("暂缓原因",row.deferReason || "已暂缓，未填写原因");
  if (row.backfill) add("补录时间",row.recordedAt ? followUpTime(row.recordedAt) : "已补录");
  return details;
}
