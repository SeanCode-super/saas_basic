import { importance, wan, type Needs, type PickRow, type Catalog, type Plan, type Weight } from "./selection";

export type Metrics = {
  dimension: string;
  name: string;
  projectId?: number;
  presented: number;
  customers: number;
  visits: number;
  quotes: number;
  orders: number;
  signed: number;
  passed: number;
  inactive: number;
  daysToSign: number | null;
  cash?: number | null;
  commission?: number | null;
};
export type Report = { days: number; team: boolean; canTeam: boolean; total: Metrics; groups: Metrics[] };

export function coaching(m: Metrics) {
  if (m.presented < 5) return "不足 5 次推荐，先逐单核实反馈。";
  if (m.passed >= 2 && m.passed * 3 >= m.presented)
    return "多次到访后放弃。先核对现场噪声、采光与展示差异，带看前讲清取舍。";
  if (m.inactive * 3 >= m.presented) return "多套推荐一周后仍未推进。先确认顾虑，再提供两档到访时间。";
  if (m.visits >= 3 && m.quotes === 0 && m.orders === 0)
    return "有带看，尚无获批报价或认购。复盘客户犹豫的总价和付款节点。";
  if (m.quotes >= 3 && m.orders === 0) return "已有多份报价，尚无认购。核实优惠条件、首付安排与共同决策人意见。";
  if (m.orders > m.signed) return "有未签约的认购，先核对资料、付款和签约期限。";
  return "复盘已推进案例的需求、房源差异与客户原话。";
}
export function difference(x: PickRow, base: PickRow) {
  const gap = x.r.price - base.r.price;
  const area = x.r.area && base.r.area ? +(x.r.area - base.r.area).toFixed(1) : undefined;
  return [
    gap ? (gap > 0 ? "多花 " : "少花 ") + wan(Math.abs(gap)) : "同价",
    area == null ? "面积待核" : area === 0 ? "同面积" : (area > 0 ? "多 " : "少 ") + Math.abs(area) + "㎡"
  ].join(" · ");
}
export function strategy(rows: PickRow[], all: PickRow[], n: Needs, c: Catalog, notes: Plan["notes"]) {
  const ranked = all.filter((x) => !x.blocks.length && rows.some((s) => s.r.id === x.r.id));
  const first = ranked[0];
  const priority = (Object.keys(importance) as Weight[])
    .filter((k) => n.weights[k] >= 4)
    .sort((a, b) => n.weights[b] - n.weights[a])
    .map((k) => importance[k]);
  const motives: string[] = [];
  if (n.budget) motives.push("总价上限 " + n.budget + " 万");
  if (n.beds || n.area)
    motives.push(
      "空间至少 " + [n.beds ? n.beds + " 居" : "", n.area ? n.area + "㎡" : ""].filter(Boolean).join(" / ")
    );
  if (n.minutes) motives.push("单程不超过 " + n.minutes + " 分钟");
  if (n.delivery) motives.push("希望 " + n.delivery + " 前交付");
  if (priority.length) motives.push("选盘侧重 " + priority.join("、"));
  if (c.family.priorities.length) motives.push("家庭填写的重点 " + [...new Set(c.family.priorities)].join("、"));
  const conflict = all.find((x) => x.r.likes > 0 && x.r.excludes > 0);
  const signals = c.family.signals || [];
  const calc = signals.some((x) => x.calculations >= 2);
  const concerns = [...c.questions];
  for (const row of ranked) {
    const note = notes[row.r.id];
    if (note?.state === "ASK") concerns.push(row.r.label + " 现场待答 · " + (note.text || "请补充疑问"));
  }
  if (first) concerns.push(...first.pending.map((x) => x + "待核"), ...first.risks);
  if (conflict) concerns.unshift(conflict.p.name + " " + conflict.r.label + " 有人喜欢、有人排除，已避开这套");
  const priceAlternative =
    first &&
    all
      .filter((x) => !x.blocks.length && !x.pending.length && x.r.price < first.r.price)
      .sort((a, b) => b.score - a.score)[0];
  const revisit = signals.find((x) => x.revisit);
  const reply = signals.find((x) => x.note.trim());
  const question = conflict
    ? "家里意见不同的地方，哪一项是肯定不能接受的？"
    : revisit
      ? "这次复看想重点看哪一套？家人哪两个时段方便一起到场？"
      : calc
        ? "月供每月控制在什么范围会更安心？需要一起对比两档首付吗？"
        : n.minutes
          ? "早高峰单程能接受多久？要不要按实际出门时间再走一遍？"
          : n.beds || n.area
            ? "家里最需要增加的是一间独立卧室，还是更宽敞的公共空间？"
            : "这次换房最想解决哪个问题？如果只能保留一个条件，您会选什么？";
  const next = conflict
    ? "先核对家庭分歧，保留双方都能接受的备选"
    : !first
      ? "确认可调整的条件，重新选盘"
      : revisit
        ? [
            reply ? "回复留言" : "",
            first.pending.length ? "核验" + first.pending.join("、") : "",
            "确认复看房号、参与人和可选时段"
          ]
            .filter(Boolean)
            .join("，")
        : first.pending.length
          ? "核验" + first.pending.join("、") + "，确认后再邀约"
          : ranked.some((x) => notes[x.r.id]?.state === "ASK")
            ? "先查证现场问题，回复后再确定下一步"
            : reply
              ? "先查证并回复家庭留言，确认是否需要补充资料"
              : calc
                ? "核对月供上限，准备两档付款试算"
                : "确认共同决策人，约两个可选带看时段";
  const talk =
    revisit && !conflict
      ? "收到您的复看需求，我先核对房态" +
        (first?.pending.length ? "和" + first.pending.join("、") : "") +
        "。" +
        question
      : first
        ? "我按咱们聊的条件筛了一遍，建议先了解" +
          first.p.name +
          " " +
          first.r.label +
          "，总价 " +
          wan(first.r.price) +
          (first.r.area ? "，面积 " + first.r.area + "㎡" : "") +
          "。" +
          (first.pending.length ? "我会先把" + first.pending.join("、") + "核实清楚。" : "") +
          (priceAlternative
            ? "另有一套" +
              priceAlternative.p.name +
              " " +
              priceAlternative.r.label +
              "，" +
              difference(priceAlternative, first).replace(" · ", "，") +
              "。"
            : "") +
          question
        : question;
  return {
    first,
    ranked,
    motives: [...new Set([...motives, ...c.evidence])],
    concerns: [...new Set(concerns)],
    question,
    next,
    talk,
    priceAlternative
  };
}
export function weeklyMinutes(legs: ({ seconds: number } | undefined)[], frequencies: number[]) {
  const needed = frequencies.map((n, i) => ({ n, leg: legs[i] })).filter((x) => x.n > 0);
  if (!needed.length || needed.some((x) => !x.leg)) return undefined;
  return Math.round(needed.reduce((v, x) => v + x.n * x.leg!.seconds * 2, 0) / 60);
}
