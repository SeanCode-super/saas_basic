export type UsageBalance = { allowance: number; used: number; pending: number; remaining: number };
export type UsageJob = {
  jobId: string; attemptId: string; period: string; scene: string; units: number; giftTicks: number; state: string;
  created: string; updated: string; model?: string; reconciled: boolean;
};
export type WorkspaceUsage = {
  workspaceId: string; period: string; timezone: string; teamView: boolean; seats: number;
  text: UsageBalance; ocr: UsageBalance; memo: UsageBalance; giftTicks: UsageBalance; recent: UsageJob[];
};
export const scenes: Record<string, string> = {
  TEXT: "日常文字", OCR: "资料识别", MEMO: "两分钟口述", LONG: "长录音", DEEP: "深度分析"
};
export const jobStates: Record<string, string> = {
  RESERVED: "已预留", SENT: "处理中", UNKNOWN: "待核对", SETTLED: "已使用",
  FAILED: "失败已释放", EXPIRED: "超时已释放", REVERSED: "已冲正"
};
export function gift(ticks: number) {
  if (!Number.isSafeInteger(ticks) || ticks < 0) throw Error("赠额数据异常");
  // Round cumulative amounts once for display. Small jobs retain their actual duration.
  const fen = Math.floor((ticks + 3) / 6);
  return ticks > 0 && fen === 0 ? "不足 0.01 元" : (fen / 100).toFixed(2) + " 元";
}
export function quotas(summary: WorkspaceUsage) {
  return [
    { title: scenes.TEXT, unit: "次", balance: summary.text },
    { title: scenes.OCR, unit: "页", balance: summary.ocr },
    { title: scenes.MEMO, unit: "次", balance: summary.memo }
  ];
}
export function previousPeriod(month: string) {
  const [year, m] = month.split("-").map(Number);
  return m === 1 ? (year - 1) + "-12" : year + "-" + String(m - 1).padStart(2, "0");
}
export function describeUsage(job: UsageJob) {
  const volume = job.units + (job.scene === "LONG" ? " 秒" : job.scene === "OCR" ? " 页" : " 次");
  const held = ["SENT", "RESERVED", "UNKNOWN"].includes(job.state);
  const fee = job.giftTicks > 0 && (held || job.state === "SETTLED")
    ? " · " + (held ? "预留 " : "使用 ") + gift(job.giftTicks)
    : job.giftTicks === 0 ? " · 基础包" : "";
  return (scenes[job.scene] || "AI 任务") + " · " + volume + fee;
}
export const usageHint = "基础包用完即停。深度分析每次 0.30 元，长录音每分钟 0.10 元，按秒累计，分项显示四舍五入到分，合计以累计用量为准。仅用赠额，不自动付费。";
export function verifyUsage(data: WorkspaceUsage, workspace: string, period?: string) {
  if (!workspace || data.workspaceId !== workspace || (period && data.period !== period)) throw Error("工作区或账期已切换");
  return data;
}
