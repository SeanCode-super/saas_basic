/** The server owns service time, plans, prices and seat counts. Clients only confirm its quote. */
export interface ServiceWindow {
  kind: string;
  workspacePublicId: string;
  seats: number;
  serviceStatus?: "TRIAL" | "ACTIVE" | "READ_ONLY";
  serviceUntil?: string;
  canRenew?: boolean;
}
export type CheckoutChannel = "WECHAT" | "ALIPAY";
export const paymentNames = { WECHAT: "微信支付", ALIPAY: "支付宝" };
export type SubscriptionQuote = {
  amount: number;
  currency: string;
  durationDays: number;
  seats: number;
  workspaceType: string;
  availableChannels: string[];
};
export function serviceHint(area: ServiceWindow) {
  if (area.kind !== "PERSONAL" && area.kind !== "TEAM") return "";
  if (area.serviceStatus === "READ_ONLY") return "服务已到期 · 仅可查看已有资料";
  if (!area.serviceUntil) return "";
  return (area.serviceStatus === "TRIAL" ? "试用至 " : "服务至 ") + area.serviceUntil.replace("T", " ").slice(0, 16);
}
export function subscriptionOffer(area: ServiceWindow, quote: SubscriptionQuote) {
  if (!area.canRenew || !["PERSONAL","TEAM"].includes(area.kind) || quote?.workspaceType !== area.kind ||
      quote.seats !== area.seats || !Number.isSafeInteger(quote.seats) || quote.seats < 1 ||
      quote.currency !== "CNY" || !(Number(quote.amount) > 0) || !/^\d+(\.\d{1,2})?$/.test(String(quote.amount)) ||
      !Number.isSafeInteger(quote.durationDays) || quote.durationDays < 1 || !Array.isArray(quote.availableChannels))
    throw new Error("订阅或席位已变化，请刷新空间后重新核价");
  const channels = (["WECHAT","ALIPAY"] as const).filter(c => quote.availableChannels.includes(c));
  const summary = quote.seats + " 席 · " + quote.durationDays + " 天 · 合计 ¥" + Number(quote.amount).toFixed(2);
  return { summary, channels, quote, workspace: area.workspacePublicId };
}
export type Offer = ReturnType<typeof subscriptionOffer>;
export function renewal(offer: Offer, channel: CheckoutChannel, orderNo: string) {
  if (!offer.channels.includes(channel) || !orderNo) throw new Error("当前支付渠道不可用");
  return { orderNo, purpose: "SUBSCRIPTION" as const, currency: "CNY" as const, amount: offer.quote.amount,
    channel, subject: "房产工作区订阅续费" };
}
export type Checkout = {
  payUrl?: string | null; orderNo: string; purpose: string; amount: number; currency: string; channel: string;
  status: string; durationDays?: number;
};
export function checkoutAddress(order: Checkout, intent: ReturnType<typeof renewal>, days: number) {
  if (order?.orderNo !== intent.orderNo || order.purpose !== intent.purpose || order.channel !== intent.channel ||
      order.currency !== intent.currency || Number(order.amount) !== Number(intent.amount) || order.durationDays !== days ||
      order.status !== "PENDING" || !order.payUrl) throw new Error("请核对原订单状态，暂不重复支付");
  const url = new URL(order.payUrl);
  if (url.protocol !== "https:" || url.username || url.password) throw new Error("支付地址无效，请联系运营人员");
  return url.href;
}

// A portable progress summary for the space owner, scoped exactly like the existing
// authenticated list. Never export phone numbers, names, notes, budgets or shared briefs.
export type ProgressPage = {
  total: number;
  items: Array<{ opportunityCode: string; stage: string; createdAt: string; summaryRestricted?: boolean }>;
};
export async function progressSummary(read: (page: number) => Promise<ProgressPage>) {
  const entries = [];
  const seen = new Set<string>();
  let total: number | undefined;
  for (let page = 1; ; page++) {
    const result = await read(page);
    if (total === undefined) total = Number(result.total);
    if (!Number.isSafeInteger(total) || total < 0 || total !== Number(result.total) ||
        !Array.isArray(result.items) || (!result.items.length && seen.size < total)) throw new Error("记录有变化，请重试");
    for (const item of result.items) {
      if (!item.opportunityCode || seen.has(item.opportunityCode)) throw new Error("记录有变化，请重试");
      seen.add(item.opportunityCode);
      if (!item.summaryRestricted) entries.push({ code: item.opportunityCode, stage: item.stage, createdAt: item.createdAt });
    }
    if (seen.size === total) return JSON.stringify(entries, null, 2);
    if (seen.size > total) throw new Error("记录有变化，请重试");
  }
}
export function downloadSummary(summary: string) {
  const href = URL.createObjectURL(new Blob([summary], { type: "application/json;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = href;
  link.download = "商机进度摘要.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 30000);
}

// Retain just the order number across a closed sheet, a reload, or a lost response.
// The same intent resolves to the original server order until a terminal state.
const outstanding = new Map<string,string>();
export async function startCheckout(
  offer: Offer, channel: CheckoutChannel, createId: () => string,
  send: (intent: ReturnType<typeof renewal>) => Promise<Checkout>
) {
  const key = ["re:renew", offer.workspace, offer.quote.seats, offer.quote.durationDays, offer.quote.amount, channel].join(":");
  let orderNo = outstanding.get(key);
  try { orderNo ||= sessionStorage.getItem(key) || undefined; } catch { /* memory-only retry */ }
  if (!orderNo || !/^[a-zA-Z0-9_-]{1,60}$/.test(orderNo)) orderNo = createId();
  outstanding.set(key, orderNo);
  try { sessionStorage.setItem(key, orderNo); } catch { /* memory-only retry */ }
  const intent = renewal(offer, channel, orderNo);
  const order = await send(intent);
  if (order?.orderNo === orderNo && ["EXPIRED","FAILED","REFUNDED","SUCCESS"].includes(order.status)) {
    outstanding.delete(key);
    try { sessionStorage.removeItem(key); } catch { /* memory-only retry */ }
    if (order.status === "SUCCESS") throw new Error("原订单已付款，请重新登录核对服务期限，勿重复支付。");
    throw new Error("原订单已失效，未跳转收银台。请先核对付款记录，再确认是否重新下单。");
  }
  return checkoutAddress(order, intent, offer.quote.durationDays);
}
