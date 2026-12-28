import type { FeedbackSignal } from "./feedback-signal";
export interface DailyActionItem {
  signal?: FeedbackSignal | null;
  rank: number;
  opportunityId: number;
  customerName: string;
  ownerUserId: number;
  ownerUserName?: string;
  urgencyCode: string;
  urgencyLabel: string;
  whyNow: string;
  actionGoal: string;
  readyWechatScript?: string;
  action: string;
  commitment?: string;
  promiseLines?: string[];
  signalLines?: string[];
}

export interface AdvisorSummary {
  ownerUserId: number;
  ownerUserName?: string;
  count: number;
  overdue: number;
  pendingRevisits?: number;
  reasons: Record<string, number>;
}

export interface DailyActionQueueResponse {
  reviewCounts?: number[] | null;
  dateLabel: string;
  totalActiveCustomers: number;
  headlineSummary: string;
  items: DailyActionItem[];
  advisors: AdvisorSummary[];
  total: number;
  page: number;
  pages: number;
}

export function advisorLabel(row: AdvisorSummary) {
  const name = row.ownerUserName || "顾问 #" + row.ownerUserId;
  return name + " · " + row.count + " 组" + (row.overdue ? " · 逾期 " + row.overdue : "")
    + (row.pendingRevisits ? " · 待约复看 " + row.pendingRevisits : "");
}

export function reasons(row: AdvisorSummary) {
  return Object.entries(row.reasons).sort((a,b) => b[1] - a[1]).map(([title,count]) => title + " " + count + " 组").join("　");
}

// Queue cutoffs belong to the service. Never move a scheduled visit to match a device clock.
export function dailyQueueDateNote(label: string, local = new Date()): string {
  const deviceDay = String(local.getMonth() + 1).padStart(2, "0") + "月" +
    String(local.getDate()).padStart(2, "0") + "日";
  if (!/^[0-9]{2}月[0-9]{2}日$/.test(label) || label === deviceDay) return "";
  return `跟进按业务日 ${label} 统计，设备日期为 ${deviceDay}。`;
}

// Refresh an open workbench at the next local day boundary, including after sleep.
export function refreshOnNewDay(refresh: () => void) {
  let timer: ReturnType<typeof setTimeout>;
  function schedule() {
    const now = new Date();
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    timer = setTimeout(() => { refresh(); schedule(); }, next.getTime() - now.getTime() + 1000);
  }
  schedule();
  return () => clearTimeout(timer);
}

export const REVIEW_LABELS = ["今日推进", "待处理", "明日约定"] as const;
export const reviewEmpty = ["今天暂无有效沟通或已完成带看", "暂无待回访或需补时间的客户", "明天暂无已约回访或带看"];
