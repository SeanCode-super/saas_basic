import { followUpTime, opportunityStageLabel } from "./follow-up-history";
import type { ProgressPage } from "./subscription";

export const historySize = 20;
export type HistoryPage = ReturnType<typeof historyPage>;

export function historyPage(data: ProgressPage, page: number) {
  if (!Array.isArray(data?.items) || !Number.isSafeInteger(Number(data.total)) || Number(data.total) < 0) {
    throw new Error("无法读取商机进度");
  }
  const rows = data.items.filter(row => !row.summaryRestricted).map(row => ({
    code: row.opportunityCode,
    stage: opportunityStageLabel(row.stage),
    time: row.createdAt ? followUpTime(row.createdAt) : "日期待核对"
  }));
  return { rows, page, more: page * historySize < Number(data.total) };
}
