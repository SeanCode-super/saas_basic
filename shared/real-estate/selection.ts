import type { Point, Tower } from "./tour";
import type { Itinerary } from "./tour-route";
export const importance = {
  cost: "总价",
  space: "空间",
  commute: "通勤",
  light: "朝向",
  quiet: "避不利因素",
  family: "家庭意见",
  metro: "地铁",
  delivery: "交付"
};
export type Weight = keyof typeof importance;
export type Needs = {
  city: string;
  district: string;
  budget: number;
  area: number;
  beds: number;
  floor: number;
  facing: string;
  minutes: number;
  delivery: string;
  weights: Record<Weight, number>;
};
export function emptyNeeds(city = ""): Needs {
  return {
    city,
    district: "",
    budget: 0,
    area: 0,
    beds: 0,
    floor: 0,
    facing: "",
    minutes: 0,
    delivery: "",
    weights: { cost: 3, space: 3, commute: 3, light: 1, quiet: 1, family: 3, metro: 1, delivery: 1 }
  };
}
export type Note = { state: "LIKE" | "PASS" | "ASK"; text: string };
export type Plan = { revision: number; needs: Needs; shortlist: number[]; notes: Record<number, Note> };
export type Room = {
  id: number;
  label: string;
  building: string;
  floor?: number;
  layout?: string;
  facing?: string;
  area?: number;
  price: number;
  verified: string;
  block: string;
  hits: string[];
  likes: number;
  excludes: number;
};
export type Poi = { name: string; type: string; meters?: number; adverse: boolean; point: Point };
export type Project = {
  id: number;
  code: string;
  name: string;
  city: string;
  district: string;
  delivery: string;
  point: Point;
  pois: Poi[];
  towers: Tower[];
  rooms: Room[];
};
export type GuestSignal = {
  unitId?: number;
  room: string;
  opens: number;
  seconds: number;
  calculations: number;
  note: string;
  revisit: boolean;
  receivedAt: string;
};
export type Catalog = {
  projects: Project[];
  more: boolean;
  ceiling?: number;
  evidence: string[];
  questions: string[];
  editable: boolean;
  plan?: Plan;
  family: { priorities: string[]; members: number; partial: boolean; signals?: GuestSignal[] };
};
export type Routes = Record<number, (Itinerary | undefined)[]>;
export type PickRow = {
  p: Project;
  r: Room;
  score: number;
  blocks: string[];
  pending: string[];
  pros: string[];
  risks: string[];
  evidence: string[];
  minutes: number[];
  metro?: Poi;
};

export const wan = (n: number) => Number((n / 10000).toFixed(2)) + " 万";
export const xy = (point?: Point): [number, number] | undefined =>
  point?.lng && point?.lat && Math.abs(point.lng) <= 180 && Math.abs(point.lat) <= 90
    ? [+point.lng, +point.lat]
    : undefined;
const num = (s: string) => Number(s) || "零一二三四五六七八九十".indexOf(s.replace("两", "二")) || 0;
export function bedrooms(s?: string | null) {
  const match = s?.match(/(\d+|[一二两三四五六七八九])\s*[室房居]/);
  return match ? num(match[1]) : 0;
}
export const limits = { budget: 10000000, area: 100000, beds: 20, floor: 500, minutes: 480 };
// Spoken Chinese often contains whole amounts and relative dates rather than digits.
function chineseNumber(raw: string) {
  let result = 0,
    unit = 0;
  for (const char of raw) {
    const multiple = ({ 十: 10, 百: 100, 千: 1000 } as Record<string, number>)[char];
    if (multiple) {
      result += (unit || 1) * multiple;
      unit = 0;
    } else unit = unit * 10 + Math.max(0, num(char));
  }
  return result + unit;
}
export function parseNeeds(
  raw: string,
  base: Needs,
  projects: Pick<Project, "city" | "district">[],
  ai: Record<string, string> = {}
) {
  const n = { ...base, weights: { ...base.weights } };
  const text = raw
    .normalize("NFKC")
    .replace(/(\d),(\d{3})/g, "$1$2")
    .replace(/\s+/g, "")
    .replace(/[零一二两三四五六七八九十百千]+(?=万|平|㎡|m2|层|楼|分钟|年)/g, (s) => String(chineseNumber(s)));
  const positive = text.replace(/(?:不考虑|不要|排除|不想要|不接受|避免)[^，。；、,;]*/g, "");
  const city = projects.find((p) => p.city && positive.includes(p.city.replace(/市$/, "")))?.city;
  const district = projects.find(
    (p) => (!city || city === p.city) && p.district && positive.includes(p.district.replace(/[区县]$/, ""))
  );
  if (city && city !== n.city) {
    n.city = city;
    n.district = "";
  }
  if (district) {
    n.district = district.district;
    n.city = district.city;
  }
  const priceText = positive.replace(/(?:首付|月供|装修|车位)(?:最多|大约|是|不超|约)?\d+(?:\.\d+)?万?/g, "");
  const amount =
    priceText.match(
      /(?:预算|总价|不超|上限|控制在|最多|顶多|最高)(?:不超过|最多|在|是|约|上限|不超|到)?(\d+(?:\.\d+)?)(?:万)?(?:[-~至到](\d+(?:\.\d+)?))?万/
    ) ?? priceText.match(/(?<!首付)(?<!\d)(\d+(?:\.\d+)?)万(?!首付)/);
  const area = positive.match(/(\d+(?:\.\d+)?)(?:㎡|平|m2)/i)?.[1];
  const floor = positive.match(/(?:至少|不低于|最低|从)?(\d+|[一二两三四五六七八九十])(?:层|楼)(?:以上|起)?/)?.[1];
  const minutes = text.match(/(\d+)(?:分钟|分内)/)?.[1];
  const nums = {
    budget: Number(amount?.[2] || amount?.[1]),
    area: Number(area),
    floor: floor ? num(floor) : 0,
    beds: bedrooms(positive),
    minutes: Number(minutes) || (/半小时/.test(text) ? 30 : 0)
  };
  for (const k of Object.keys(nums) as (keyof typeof nums)[]) {
    const value = Number(ai[k]) || nums[k];
    if (value > 0 && value <= limits[k]) n[k] = k === "area" || k === "budget" ? value : Math.floor(value);
  }
  const face = ai.facing || positive.match(/(?:朝|只要|必须)([东南西北]{1,2})/)?.[1];
  if (face && /^[东南西北]{1,4}$/.test(face)) n.facing = face;
  const year = text.match(/(20\d\d)年(?:底|前|内|交)/)?.[1];
  if (year) n.delivery = year + "-12-31";
  const within = text.match(/(?<!\d)([1-9])年内(?:交付|交房)/);
  if (within) {
    const date = new Date();
    n.delivery =
      String(date.getFullYear() + Number(within[1])) +
      "-" +
      String(date.getMonth() + 1).padStart(2, "0") +
      "-" +
      String(date.getDate()).padStart(2, "0");
  }
  if (ai.delivery && /^\d{4}-\d\d-\d\d$/.test(ai.delivery)) n.delivery = ai.delivery;
  const patterns: Record<Weight, RegExp> = {
    cost: /省钱|性价比|控制总价|便宜|低总价/,
    space: /宽敞|大户型|改善|空间/,
    commute: /上班|通勤/,
    light: /采光|日照|朝南/,
    quiet: /安静|怕吵|噪音/,
    metro: /地铁/,
    family: /家人|父母/,
    delivery: /交房|交付|现房/
  };
  for (const k of Object.keys(patterns) as Weight[]) if (patterns[k].test(text)) n.weights[k] = 5;
  const pair = text.match(/(?:分别在|分别去|在)([^，。、和与]{1,18})[和与、]([^，。]{1,18}?)(?:上班|工作|通勤)/);
  const one = text.match(/在([^，。]{1,18}?)(?:上班|工作)/);
  const destinations = pair ? [pair[1], pair[2]] : one ? [one[1], ""] : undefined;
  const questions = [];
  if (!n.budget) questions.push("总价最高能接受多少万？");
  if (!n.beds && !n.area) questions.push("至少需要几间卧室？");
  if (/低楼层|低层|不要一楼/.test(text) && !n.floor) questions.push("几层以下不能接受？");
  if (/上班|通勤/.test(text) && !n.minutes) questions.push("单程最多多少分钟？");
  if (/交房|交付/.test(text) && !n.delivery) questions.push("最晚什么时候交房？");
  if (/首付|月供/.test(text)) questions.push("首付和月供请在方案对比中单独试算。");
  if (/最好|优先|左右|以内|以下|不想|不要|不考虑|排除/.test(text))
    questions.push("请核对上下限和否定条件，只保留必须满足的要求。");
  return { needs: n, destinations, questions };
}
const clamp = (x: number) => Math.max(0, Math.min(1, x));
export function evaluate(projects: Project[], n: Needs, notes: Plan["notes"], routes: Routes = {}, targets = 0) {
  const rows: PickRow[] = [];
  for (const p of projects) {
    if (n.city && p.city !== n.city) continue;
    const metro = p.pois.find((x) => x.type === "SUBWAY" && !x.adverse && x.meters != null);
    const risks = p.pois.filter((x) => x.adverse);
    const minutes = (routes[p.id] || []).filter((x): x is Itinerary => !!x).map((x) => Math.ceil(x.seconds / 60));
    for (const r of p.rooms) {
      const blocks: string[] = [],
        pending: string[] = [],
        pros: string[] = [],
        warnings: string[] = [],
        evidence: string[] = [];
      if (r.block) blocks.push(r.block);
      if (notes[r.id]?.state === "PASS") blocks.push("现场放弃");
      if (n.district && n.district !== p.district) blocks.push("区域");
      if (n.budget && r.price > n.budget * 10000) blocks.push("总价");
      if (n.area && (!r.area || r.area < n.area)) blocks.push(r.area ? "面积" : "面积待核");
      if (n.floor && (r.floor == null || r.floor < n.floor)) blocks.push(r.floor == null ? "楼层待核" : "楼层");
      if (n.beds && bedrooms(r.layout) < n.beds) blocks.push(bedrooms(r.layout) ? "居室数" : "户型待核");
      if (n.facing && !r.facing?.includes(n.facing)) blocks.push(r.facing ? "朝向" : "朝向待核");
      if (n.delivery && p.delivery && p.delivery > n.delivery) blocks.push("交付");
      if (n.delivery && !p.delivery) pending.push("交付日期");
      if (n.minutes && minutes.some((m) => m > n.minutes)) blocks.push("通勤");
      if ((n.minutes || targets) && (!targets || minutes.length !== targets)) pending.push("通勤时间");

      if (n.budget) pros.push("预算余量 " + wan(n.budget * 10000 - r.price));
      if (r.area) pros.push(Number(r.area) + "㎡" + (r.layout ? " · " + r.layout : ""));
      if (metro) pros.push(metro.name + " " + metro.meters + "m");
      if (!p.pois.length) warnings.push("周边资料待补");
      if (!p.delivery && !n.delivery) warnings.push("交付待核");
      if (risks.length) warnings.push("核实" + risks[0].name + "影响");
      if (notes[r.id]?.state === "ASK") warnings.push("现场疑问待答");
      if (r.likes) pros.push("家庭喜欢 " + r.likes + " 票");
      if (notes[r.id]?.state === "LIKE") pros.push("现场喜欢");
      pros.push(...r.hits);
      if (minutes.length) pros.push("通勤 " + minutes.join(" / ") + " 分钟");
      rows.push({ r, p, blocks, pending, pros, risks: warnings, evidence, score: 0, minutes, metro });
    }
  }
  const viable = rows.filter((x) => !x.blocks.length);
  const maxPrice = viable.reduce((v, x) => Math.max(v, x.r.price), 1);
  const minPrice = viable.reduce((v, x) => Math.min(v, x.r.price), Infinity);
  const maxArea = viable.reduce((v, x) => Math.max(v, x.r.area || 0), 1);
  // Compare objective, verifiable attributes on the same scale. No family vote means unknown,
  // and an empty adverse POI list never proves that the location is quiet.
  const observed: Partial<Record<Weight, boolean>> = {
    space: viable.some((x) => !!x.r.area),
    light: viable.some((x) => !!x.r.facing),
    delivery: viable.some((x) => !!x.p.delivery),
    metro: viable.some((x) => !!x.metro),
    commute: targets > 0 && viable.some((x) => x.minutes.length === targets)
  };
  for (const row of viable) {
    const { r, p, minutes, metro } = row;
    const maxTime = Math.max(...minutes, 0);
    const values: Partial<Record<Weight, number>> = {
      cost: maxPrice === minPrice ? 1 : (maxPrice - r.price) / (maxPrice - minPrice),
      space: r.area ? +r.area / maxArea : undefined,
      commute: targets && minutes.length === targets ? 1 - maxTime / Math.max(90, n.minutes * 1.5) : undefined,
      light: r.facing ? (r.facing.includes("南") ? 1 : 0.45) : undefined,
      quiet: p.pois.some((x) => x.adverse) ? 0 : undefined,
      metro: metro ? 1 - (metro.meters || 0) / 2000 : undefined,
      delivery: p.delivery ? 1 - Math.max(0, Date.parse(p.delivery) - Date.now()) / (4 * 365 * 86400000) : undefined,
      family: r.likes || notes[r.id]?.state === "LIKE" ? 1 : r.hits.length ? 0.6 : undefined
    };
    let points = 0,
      total = 0;
    for (const key of Object.keys(importance) as Weight[]) {
      const w = n.weights[key],
        v = values[key];
      if (!w) continue;
      if (v === undefined) {
        if (observed[key]) {
          total += w;
          row.evidence.push(importance[key] + " 待核（暂不加分）");
        }
        if (
          w >= 4 &&
          !(key === "commute" && row.pending.includes("通勤时间")) &&
          !(key === "delivery" && row.pending.includes("交付日期"))
        )
          row.risks.push(importance[key] + "缺依据");
        continue;
      }
      total += w;
      points += clamp(v) * w;
      row.evidence.push(importance[key] + " " + (clamp(v) * w).toFixed(1) + "/" + w);
    }
    row.score = total ? Math.round((points / total) * 100) : 0;
  }
  return rows.sort(
    (a, b) =>
      a.blocks.length - b.blocks.length ||
      a.pending.length - b.pending.length ||
      b.score - a.score ||
      a.r.price - b.r.price ||
      a.r.id - b.r.id
  );
}
export const uniqueProjects = (rows: PickRow[]) => {
  const seen = new Set<number>();
  return rows.filter((x) => !seen.has(x.p.id) && seen.add(x.p.id));
};
export function alternatives(rows: PickRow[]) {
  const viable = rows.filter((x) => !x.blocks.length);
  const [best] = viable;
  if (!best) return [];
  // Lock the top eligible unit before allocating distinct projects to trade-offs.
  const result = [{ row: best, label: best.pending.length ? "待核首选" : "综合首选" }];
  const remaining = () => viable.filter((x) => !result.some((y) => y.row.p.id === x.p.id));
  while (result.length < 3) {
    const pool = remaining();
    if (!pool.length) break;
    const ready = pool.filter((x) => x.pending.length === pool[0].pending.length);
    const cheap =
      !result.some((x) => x.label === "预算优先") &&
      ready.filter((x) => x.r.price < best.r.price).sort((a, b) => a.r.price - b.r.price)[0];
    const large =
      !result.some((x) => x.label === "空间优先") &&
      best.r.area &&
      ready.filter((x) => (x.r.area || 0) > best.r.area!).sort((a, b) => b.r.area! - a.r.area!)[0];
    result.push(
      cheap
        ? { row: cheap, label: "预算优先" }
        : large
          ? { row: large, label: "空间优先" }
          : { row: ready[0], label: "备选 " + result.length }
    );
  }
  return result;
}
export function variations(
  projects: Project[],
  n: Needs,
  notes: Plan["notes"],
  routes: Routes,
  targets: number,
  ceiling?: number
) {
  const catalog = evaluate(projects, n, notes, routes, targets);
  const base = catalog.filter((x) => !x.blocks.length);
  const old = new Set(base.map((x) => x.r.id));
  const opts: [string, Partial<Needs>][] = [];
  if (n.budget && (!ceiling || n.budget < ceiling / 10000))
    opts.push([
      "预算提至 " + Math.min(n.budget + 50, (ceiling || Infinity) / 10000) + " 万",
      { budget: Math.min(n.budget + 50, (ceiling || Infinity) / 10000) }
    ]);
  const nearest = catalog
    .filter((x) => x.blocks.length === 1 && x.blocks[0] === "总价")
    .reduce((best, x) => Math.min(best, x.r.price), Infinity);
  if (Number.isFinite(nearest) && nearest > (n.budget + 50) * 10000 && (!ceiling || nearest <= ceiling))
    opts.push([(base.length ? "预算提至 " : "最低需 ") + wan(nearest), { budget: nearest / 10000 }]);
  if (n.area) opts.push(["面积减 10㎡", { area: Math.max(0, n.area - 10) }]);
  if (n.beds > 1) opts.push(["少一居", { beds: n.beds - 1 }]);
  if (n.district) opts.push(["扩大至全市", { district: "" }]);
  if (n.minutes) opts.push(["通勤加 10 分钟", { minutes: Math.min(480, n.minutes + 10) }]);
  if (n.floor) opts.push(["放宽楼层", { floor: 0 }]);
  if (n.facing) opts.push(["不限朝向", { facing: "" }]);
  if (n.delivery) opts.push(["不限交付日", { delivery: "" }]);
  return opts
    .map(([label, patch]) => {
      const added = evaluate(projects, { ...n, ...patch }, notes, routes, targets).filter(
        (x) => !x.blocks.length && !old.has(x.r.id)
      );
      return { label, patch, added };
    })
    .filter((change) => change.added.length > 0)
    .sort((a, b) => b.added.length - a.added.length);
}
