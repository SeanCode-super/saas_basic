export interface FunnelStage {
  stageKey: string;
  stageLabel: string;
  count: number;
  conversionPct: number;
  openCount: number;
  lostCount: number;
}
export interface FunnelSelection { stage: string; status: "OPEN" | "LOST" }
export interface FunnelQuery extends FunnelSelection { month: string; deptId?: number; ownerId?: number; page: number }
export interface FunnelPage {
  owners: Array<{ ownerId: number; ownerName?: string; count: number }>;
  items: Array<{ id: number; title: string; ownerName?: string; nextStep: string }>;
  total: number;
  page: number;
  pages: number;
}
export interface FunnelProps { stages: FunnelStage[]; month: string; deptId?: number }
export function ownerLabel(row: FunnelPage["owners"][number]) {
  return (row.ownerName || "顾问 #" + row.ownerId) + " · " + row.count + " 组";
}
export function bucketTitle(stages: FunnelStage[], selection: FunnelSelection) {
  const label = stages.find(s => s.stageKey === selection.stage)?.stageLabel;
  return label + " · " + (selection.status === "LOST" ? "已流失" : "推进中");
}
export const funnelNote = "按建档月追踪至今，仅统计有负责人的非公海客户。达成按实际记录统计，允许跳过阶段。推进中和已流失各按最高达成阶段归类，已签约及其他关闭客户不列入这两栏。";
