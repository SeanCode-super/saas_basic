export interface InventoryChange {
  id: number;
  projectName: string;
  unitLabel: string;
  reason: string;
  evidence: string;
  changeTime: string;
  beforePrice: number | null;
  price: number;
  currency: string;
}

export const responses = {
  SENT: "已实际发出",
  NO_REPLY: "跟进后未回复",
  BUDGET: "预算不合适",
  FAMILY: "等家人决定",
  QUESTION: "有疑问待核实",
  PROCEED: "愿意继续商谈",
  DECLINED: "明确不考虑",
  CLOSED: "结束跟进"
} as const;
export type ResponseCode = keyof typeof responses;
export const responseOptions = (Object.keys(responses) as ResponseCode[]).filter(code => code !== "SENT");

export interface QuoteEvent {
  id: number;
  response: ResponseCode;
  label: string;
  note: string;
  recordedAt: string;
  nextAt?: string | null;
}
export interface QuoteTracking {
  quoteId: number;
  priceVersion: number;
  projectName: string;
  unitLabel: string;
  amount: number;
  currency: string;
  validUntil: string;
  latest: boolean;
  valid: boolean;
  events: QuoteEvent[];
}
export interface SalesSignals {
  changes: InventoryChange[];
  quotes: QuoteTracking[];
  canEdit: boolean;
}
export interface QuoteDraft {
  quoteId: number;
  previousId: number;
  response: ResponseCode | "";
  note: string;
  date: string;
  time: string;
}
export function price(amount: number, currency: string) {
  const n = Number(amount);
  if (!Number.isFinite(n)) return "待核实";
  return (currency === "CNY" ? "¥" : currency + " ") +
    n.toLocaleString("zh-CN", { maximumFractionDigits: 2 });
}
export const stamp = (date?: string | null) => date?.replace("T", " ").slice(0, 16) || "待核实";
export const ended = (code?: string) => code === "DECLINED" || code === "CLOSED";
export function quoteView(q: QuoteTracking, now = Date.now()) {
  const current = q.events[0];
  const usable = q.latest && q.valid && Date.parse(q.validUntil.replace(" ", "T")) > now;
  const closed = ended(current?.response);
  return {
    current, closed, usable,
    status: current?.label || (usable ? "获批，尚未确认发出" : "未确认发出"),
    warning: usable ? "" : !q.latest ? "已有新版，原报价仅供复盘" : "有效期、房态或价格需复核，请勿沿用",
    overdue: !!current?.nextAt && Date.parse(current.nextAt.replace(" ", "T")) <= now,
    button: closed ? "" : current ? "登记跟进" : usable ? "确认已发出" : "",
    reference: "报价单 #" + q.quoteId + " · 房价 V" + q.priceVersion
  };
}
export function quoteDraft(q: QuoteTracking): QuoteDraft {
  return { quoteId: q.quoteId, previousId: q.events[0]?.id ?? 0, response: q.events.length ? "" : "SENT",
    note: "", date: "", time: "" };
}
export function notePrompt(code: QuoteDraft["response"]) {
  if (code === "SENT") return "登记实际发送方式和时间";
  if (code === "NO_REPLY") return "记录尝试联系的情况";
  if (code === "CLOSED") return "填写结束跟进的原因";
  return "记录客户原话、具体顾虑或协商结果";
}
export function feedbackPayload(d: QuoteDraft, now = Date.now()) {
  const { quoteId, previousId, response, date, time } = d;
  if (!response || (response === "SENT") !== (previousId === 0)) throw new Error("请选择本次跟进结果");
  const note = d.note.trim();
  if (!note || note.length > 360) throw new Error("请" + notePrompt(response) + "，最多 360 字");
  const nextAt = ended(response) ? null : date + "T" + time + ":00";
  if (nextAt && !(Date.parse(nextAt) > now)) throw new Error("请选择未来的下次跟进时间");
  return {quoteId, previousId, response, note, nextAt};
}
export function signalPath(id: number, changeId?: number) {
  return "opportunities/" + id + "/sales-brief/" + (changeId ? "changes/" + changeId + "/review" : "quote-feedback");
}
