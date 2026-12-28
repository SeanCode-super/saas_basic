import { estimatePurchaseCost } from "./purchase-cost";
import type { FamilyShareNote } from "./share-feedback";
export type CashInputs = {
  cash: string;
  down: string;
  years: string;
  rate: string;
  expenses: string;
  cap: string;
  proceeds: string;
  arrival: string;
  due: string;
  discount: string;
  early: string;
};
export const initialCash: CashInputs = {
  cash: "",
  down: "30",
  years: "30",
  rate: "3",
  expenses: "",
  cap: "",
  proceeds: "",
  arrival: "",
  due: "",
  discount: "10",
  early: "15"
};
export function funding(price: number, values: CashInputs) {
  const v = values;
  if (
    [v.down, v.years, v.rate, v.discount, v.early].some((s) => !s) ||
    [v.cash, v.cap, v.proceeds, v.expenses, v.down, v.years, v.rate, v.discount, v.early].some(
      (s) => !Number.isFinite(+s) || +s < 0
    ) ||
    +v.years > 50 ||
    +v.rate > 100 ||
    +v.discount > 100 ||
    !Number.isInteger(+v.early) ||
    +v.early > 365
  )
    return;
  if (
    [v.arrival, v.due].some(
      (value) =>
        value &&
        (!/^\d{4}-\d{2}-\d{2}$/.test(value) ||
          !Number.isFinite(Date.parse(value)) ||
          new Date(value).toISOString().slice(0, 10) !== value)
    )
  )
    return;
  const loan = estimatePurchaseCost(price, +v.down, +v.years, +v.rate);
  if (!loan || !Number.isFinite(loan.monthly)) return;
  const upfront = loan.downPayment + Math.round(+v.expenses * 10000);
  const show = (label: string, months: number, cut: number, days: number) => {
    const due = v.due ? new Date(v.due + "T00:00:00Z") : undefined;
    const arrival = v.arrival ? new Date(v.arrival + "T00:00:00Z") : undefined;
    if (due) due.setUTCDate(due.getUTCDate() - days);
    if (arrival && months) {
      const day = arrival.getUTCDate();
      arrival.setUTCDate(1);
      arrival.setUTCMonth(arrival.getUTCMonth() + months);
      const end = new Date(arrival);
      end.setUTCMonth(end.getUTCMonth() + 1);
      end.setUTCDate(0);
      arrival.setUTCDate(Math.min(day, end.getUTCDate()));
    }
    const diff = due && arrival ? Math.round((arrival.getTime() - due.getTime()) / 86400000) : undefined;
    const available =
      Math.round(+v.cash * 10000) +
      (diff != null && diff <= 0 ? Math.round(+v.proceeds * 10000 * (1 - cut / 100)) : 0);
    return {
      label,
      due: due?.toISOString().slice(0, 10),
      arrival: arrival?.toISOString().slice(0, 10),
      diff,
      remaining: v.cash === "" ? undefined : available - upfront
    };
  };
  return {
    upfront,
    monthly: loan.monthly,
    margin: v.cap === "" ? undefined : +v.cap - loan.monthly,
    scenarios: [
      show("按计划", 0, 0, 0),
      show("回款晚三个月", 3, 0, 0),
      show("净回款少 " + v.discount + "%", 0, +v.discount, 0),
      show("付款提前 " + v.early + " 天", 0, 0, +v.early)
    ]
  };
}

export function consensus(notes: FamilyShareNote[], units: string[]) {
  const shared = notes.filter((n) => n.scope === "GROUP");
  const priorities = [...new Set(shared.flatMap((n) => (n.priority ? [n.priority] : [])))];
  const choices = [...new Set(units)]
    .filter((u) => units.indexOf(u) === units.lastIndexOf(u))
    .map((room) => {
      const votes = shared.map((n) => n.reactions[room]);
      const yes = votes.filter((v) => v === "FAVORITE").length;
      const no = votes.filter((v) => v === "EXCLUDE").length;
      const state =
        no && yes
          ? "意见分歧"
          : no
            ? "有人排除"
            : yes > 1 && yes === shared.length
              ? "共同喜欢"
              : yes
                ? "有人喜欢"
                : "待表态";
      return { room, yes, no, state };
    });
  return { count: shared.length, priorities, choices };
}
export type Changes = {
  kind: string;
  topic: string;
  detail: string;
  happened: string;
  id: number;
  facts: string;
  room?: string;
  deadline?: string;
  parent?: number;
  unitId?: number;
};
export function fields(e: Changes): Record<string, any> {
  try {
    return typeof e.facts === "string" ? JSON.parse(e.facts) || {} : e.facts || {};
  } catch {
    return {};
  }
}
export function shifts(e: Changes) {
  const { prior, current } = fields(e);
  if (!current) return [];
  const units: Record<string, [string, string]> = {
    budget: ["预算", "万"],
    area: ["面积下限", "㎡"],
    city: ["城市", ""],
    district: ["区域", ""],
    beds: ["最少居室", "居"],
    floor: ["楼层下限", "层"],
    facing: ["朝向", ""],
    minutes: ["通勤上限", "分钟"],
    delivery: ["最晚交付", ""]
  };
  return Object.entries(units).flatMap(([key, [name, suffix]]) => {
    const before = prior?.[key],
      after = current[key];
    const fmt = (v: unknown) => (v ? String(v) + suffix : "不限");
    return (before || after) && before !== after
      ? [name + " " + (before !== undefined ? fmt(before) + " → " : "") + fmt(after)]
      : [];
  });
}
export interface Method {
  obstacle: string;
  step: string;
  band: number;
  replacement: number;
  clients: number;
  visits: number;
  quotes: number;
  days?: number;
  signed: number;
  lost: number;
  revisited: number;
}
export function similar(samples: Method[], budget: number, replacement: boolean, barrier: string) {
  return samples
    .filter(
      (m) =>
        (!budget || Number(m.band) === Math.ceil(budget / 100) * 100) &&
        !!Number(m.replacement) === replacement &&
        (!barrier || m.obstacle === barrier)
    )
    .sort((a, b) => b.clients - a.clients);
}
export function advisorTip(r: {
  clients: number;
  contacted: number;
  visited: number;
  revisited: number;
  quoted: number;
  ordered: number;
  signed: number;
}) {
  if (r.clients < 5) return "样本较少，逐单复核";
  if (!r.contacted) return "抽查接待后是否取得有效联系";
  if (!r.visited) return "复盘首次邀约和未到场原因";
  if (r.ordered > r.signed) return "逐单核实签约资料及期限";
  if (!r.quoted && !r.ordered) return "从带看到报价，核对异议和复看计划";
  if (r.quoted > r.ordered) return "复盘报价反馈与谈判记录";
  if (r.revisited < r.visited) return "抽查首次带看后的问题是否答复";
  return "复核已签案例，提炼可复用动作";
}
