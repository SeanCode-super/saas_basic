export type PoolChoice = { id: number; poolName: string };
export type DemandHandover = {
  poolId: number;
  reason: string;
  unresolvedCommitments?: string[];
  handoverOwnerUserId?: number;
  excludePrevOwner: boolean;
};

export function demandHandover(poolId: number | undefined, reason: string, notes: string, delegate?: number): DemandHandover {
  if (!poolId) throw new Error("请选择目标公海");
  if (!reason.trim()) throw new Error("请填写交接原因");
  if (delegate != null && (!Number.isSafeInteger(delegate) || delegate < 1)) throw new Error("请选择有效的接办人");
  return { poolId, reason: reason.trim(), unresolvedCommitments: notes.split("\n").map(s => s.trim()).filter(Boolean),
    handoverOwnerUserId: delegate, excludePrevOwner: true };
}

const stages: Record<string, string> = {
  INITIAL: "初步接洽", PROPOSAL: "方案报价", NEGOTIATION: "商务谈判",
  SUBSCRIBED: "进行中 · 已认购", WON: "已成交", LOST: "输单"
};
const reported = new Set<string>();
export function crmStageLabel(stage: string) {
  if (Object.prototype.hasOwnProperty.call(stages, stage)) return stages[stage];
  if (!reported.has(stage)) {
    reported.add(stage);
    console.warn("CRM 商机阶段待核对", stage);
  }
  return "阶段待核对";
}
