import type { FeedbackSignal } from "./feedback-signal";
import type { ComparisonRoom } from "./comparison";

export type Choice = ComparisonRoom & { priceVersion: number };
export interface ComparisonGrant { id: number; shareToken: string; expiresAt: string }

export function comparisonRequest(choices: Choice[], recipientPhoneLast4: string) {
  const rooms = choices.map(({unitId, priceVersion, totalPrice, currency, projectName, unitLabel, layoutText, areaSqm}) =>
    ({unitId, priceVersion, totalPrice, currency, projectName, unitLabel, layoutText, areaSqm}));
  return { rooms, recipientPhoneLast4 };
}

export function shareMessage(origin: string, grant: ComparisonGrant) {
  return "这是看房后整理的选房方案，请用受邀手机号后四位打开。您想复看哪一套，或者还有什么顾虑，都可以在页面里留言。\n" +
    origin + "/public/re-share/" + encodeURIComponent(grant.shareToken);
}

const actions = {
  MATCH: ["ai", "去选房"],
  VISIT: ["visit", "安排复看"],
  FOLLOW: ["followup", "记录跟进"],
  TRADE: ["trade", "核对报价"]
} as const;

export interface DealSection { title: string; lines: string[]; emptyHint: string }
export interface DealObstacle {
  code: string;
  title: string;
  evidence: string;
  step: string;
  question: string;
  doneWhen: string;
}
export interface DealSheet {
  signals?: import("./sales-signals").SalesSignals | null;
  obstacles?: DealObstacle[];
  promises?: import("./customer-promises").PromiseBook | null;
  sections: DealSection[];
  checks: { topic: string; question: string }[];
}

export interface SalesBrief {
  sheet?: DealSheet | null;
  signal?: FeedbackSignal | null;
  plan: {
    action: keyof typeof actions | "STOP";
    title: string;
    step: string;
    materials: string;
    question?: string | null;
  };
  evidence: string[];
  recap?: string[];
  choices?: Choice[];
  commitment?: string | null;
  dueAt?: string | null;
  draft?: string | null;
}

export function briefView(brief: SalesBrief, can: (action: string) => boolean, now = Date.now()) {
  const { action, step } = brief.plan;
  const target = action === "STOP" ? undefined : actions[action];
  const date = brief.dueAt?.replace(" ", "T").slice(0, 16);
  const pending = !!date && Date.parse(date) > now;
  const due = date ? (pending ? "已约定 " : "已到期 ") + date.replace("T", " ") : "";
  return {
    label: target && can(target[0]) ? target[1] : undefined,
    canLog: (action === "VISIT" || action === "MATCH") && can("followup"),
    promise: [due, brief.commitment].filter(Boolean).join(" · "),
    nextAction: brief.commitment?.trim() || step,
    nextDueAt: pending ? date : undefined
  };
}

export function obstacleFollowUp(brief: SalesBrief, item: DealObstacle, can: (action: string) => boolean) {
  if (!can("followup") || brief.plan.action === "STOP" || brief.plan.action === "TRADE") return;
  const view = briefView(brief, can);
  if (brief.commitment?.trim() || brief.dueAt) return;
  return { ...view, nextAction: item.step };
}
