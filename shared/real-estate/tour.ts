import type { Amap3DPoiItem } from "./amap-3d-sandtable";

export type XY = [number, number];
export type Point = { lng: number; lat: number };
export type Tower = {
  code: string;
  center: Point;
  width: number;
  depth: number;
  angle: number;
  storey: number;
  floors: number;
};
export const placeKinds = {
  GATE: "小区出入口",
  GARAGE: "车库",
  LOCKER: "快递柜",
  GARDEN: "景观 / 中庭",
  MARKET: "菜市场",
  KINDERGARTEN: "幼儿园",
  ELDERLY: "养老服务",
  RISK: "不利因素",
  PLAN: "区域规划 / 土地",
  ROAD: "交通建设",
  SHOP: "商业进度"
};
export const states = {
  CHECK: "待核实",
  OPEN: "已投入使用",
  BUILDING: "在建",
  PLANNED: "规划中",
  PAUSED: "暂停使用"
};
export const concerns = {
  COMMUTE: "通勤",
  FAMILY: "家庭配套",
  LIGHT: "采光视野",
  NOISE: "噪音与不利因素",
  BUDGET: "预算",
  DELIVERY: "交付",
  OTHER: "其他"
};
export type Review = { poiId: number; state: keyof typeof states; source: string; checked: string; photo?: string };
export type Place = Omit<Review, "poiId"> & { kind: keyof typeof placeKinds; name: string; point: Point };
export type TourProfile = {
  revision: number;
  updated?: string;
  source: string;
  outline: Point[];
  towers: Tower[];
  places: Place[];
  reviews: Review[];
};
export const emptyTour = (): TourProfile => ({
  revision: 0,
  source: "",
  outline: [],
  towers: [],
  places: [],
  reviews: []
});
export interface TourTotal {
  label: string;
  presentations: number;
  customers: number;
  booked: number;
  visited: number;
  revisited: number;
  signed: number;
  rejected: number;
}
export interface TourReport {
  total: TourTotal;
  advisors: TourTotal[];
  buildings: TourTotal[];
  rooms: TourTotal[];
  concerns: TourTotal[];
  competitors: TourTotal[];
  rejections: TourTotal[];
  limited: boolean;
}
export const xy = (point: Point): XY => [point.lng, point.lat];
export const poiLabels: Record<string, string> = {
  SUBWAY: "地铁",
  SCHOOL: "学校",
  MALL: "商业",
  HOSPITAL: "医院",
  PARK: "公园",
  ADVERSE: "不利因素",
  ...placeKinds
};
export function poiPoint(p: Amap3DPoiItem): XY | undefined {
  if (p.gcj02Lng == null || p.gcj02Lat == null || !Number.isFinite(p.gcj02Lng) || !Number.isFinite(p.gcj02Lat))
    return;
  return [p.gcj02Lng, p.gcj02Lat];
}
export function displacement(from: XY, to: XY): XY {
  return [(to[0] - from[0]) * 111320 * Math.cos((from[1] * Math.PI) / 180), (to[1] - from[1]) * 111320];
}
export const meters = (a: XY, b: XY) => Math.round(Math.hypot(...displacement(a, b)));
export function labelDistance(m?: number | null) {
  return m == null || !Number.isFinite(m)
    ? "距离待核"
    : m >= 1000
      ? (m / 1000).toFixed(2) + " km"
      : Math.round(m) + " m";
}
export function groupName(p: Amap3DPoiItem) {
  const n = p.poiName.replace(/（/g, "(").replace(/）/g, ")").trim();
  if (p.poiType === "SUBWAY")
    return n.replace(/(?:\(地铁站\)|地铁站)(?:[A-Z0-9]+)?(?:出入口|入口|出口|口)?$/i, "") || n;
  if (p.poiType === "HOSPITAL") {
    const campus = n.match(/^(.+?医院)\(?([^()]*?院区)\)?/);
    return campus ? campus[1] + " · " + campus[2] : n.replace(/(?:门诊楼?|住院楼|门诊部|急诊楼?|服务中心)$/, "");
  }
  return n;
}
export function groupPois(points: readonly Amap3DPoiItem[]) {
  const groups = new Map<string, { name: string; kind: string; points: Amap3DPoiItem[] }>();
  for (const p of [...points].sort((a, b) => (a.distanceMeters ?? Infinity) - (b.distanceMeters ?? Infinity))) {
    const name = groupName(p),
      kind = p.adverseFlag ? "ADVERSE" : p.poiType,
      key = kind + "/" + name;
    const row = groups.get(key) ?? { name, kind, points: [] };
    row.points.push(p);
    groups.set(key, row);
  }
  return Array.from(groups.values());
}
export function tourPlaces(profile: TourProfile, center: XY): Amap3DPoiItem[] {
  return profile.places.map((p, i) => ({
    id: -1 - i,
    poiName: p.name,
    poiType: p.kind,
    gcj02Lng: p.point.lng,
    gcj02Lat: p.point.lat,
    distanceMeters: meters(center, xy(p.point)),
    adverseFlag: p.kind === "RISK",
    note: [states[p.state], p.source, p.checked].filter(Boolean).join(" · ")
  }));
}
export function placeState(p: Amap3DPoiItem, profile: TourProfile) {
  const review = p.id < 0 ? profile.places[-p.id - 1] : profile.reviews.find((r) => r.poiId === p.id);
  return (
    review?.state ??
    (/暂停营业|已关闭|歇业/.test(p.poiName) ? "PAUSED" : /在建/.test(p.poiName) ? "BUILDING" : "CHECK")
  );
}
export function inferConcern(text: string): keyof typeof concerns {
  if (/吵|噪音|安静|高架|临街/.test(text)) return "NOISE";
  if (/地铁|公交|上班|通勤|出行/.test(text)) return "COMMUTE";
  if (/学校|孩子|小孩|父母|公园|医院|老人|幼儿园/.test(text)) return "FAMILY";
  if (/采光|朝向|光照|遮挡|楼层/.test(text)) return "LIGHT";
  if (/交付|交房|装修/.test(text)) return "DELIVERY";
  return "BUDGET";
}
export const attention: Record<keyof typeof concerns, string[]> = {
  COMMUTE: ["SUBWAY", "GATE", "ROAD"],
  FAMILY: ["SCHOOL", "HOSPITAL", "KINDERGARTEN", "PARK", "ELDERLY", "MARKET"],
  LIGHT: ["GARDEN"],
  NOISE: ["ADVERSE", "RISK"],
  BUDGET: ["MALL", "MARKET"],
  DELIVERY: ["PLAN", "SHOP", "ROAD"],
  OTHER: []
};
export const questions: Record<keyof typeof concerns, string> = {
  COMMUTE: "从哪个门出发？工作日早晚能接受多久，换乘几次？",
  FAMILY: "接送、就医和买菜哪个更重要？入学范围需要另查当年政策。",
  LIGHT: "偏爱晨光还是下午采光？约相同时段现场看窗外遮挡。",
  NOISE: "卧室是否朝向道路？约早晚高峰开窗和关窗各听一次。",
  BUDGET: "先核对总价、首付与月供上限，再确认可接受的面积取舍。",
  DELIVERY: "先核对合同交付日，再逐项确认装修范围和配套进度。",
  OTHER: "哪一点会让家人放弃这套房？"
};
export function verifiedGates(profile: TourProfile) {
  return profile.places.filter((p) => p.kind === "GATE" && p.state === "OPEN");
}
export function activeTowers(profile: TourProfile, buildings: readonly { code: string; floors?: number }[]) {
  return profile.towers.filter((t) => {
    const found = buildings.filter((b) => b.code === t.code);
    return found.length === 1 && (!found[0].floors || found[0].floors === t.floors);
  });
}

// Intersect a ray in the horizontal plane with an oriented rectangular footprint.
function bounds(origin: XY, direction: XY, tower: Tower) {
  const rad = (-tower.angle * Math.PI) / 180,
    c = Math.cos(rad),
    s = Math.sin(rad);
  const local = ([x, y]: XY): XY => [c * x - s * y, s * x + c * y];
  const p = local(displacement(xy(tower.center), origin)),
    v = local(direction);
  let from = -Infinity,
    to = Infinity;
  for (const i of [0, 1]) {
    const extent = (i ? tower.depth : tower.width) / 2;
    if (Math.abs(v[i]) < 1e-9) {
      if (Math.abs(p[i]) > extent) return;
      continue;
    }
    const low = (-extent - p[i]) / v[i],
      high = (extent - p[i]) / v[i];
    from = Math.max(from, Math.min(low, high));
    to = Math.min(to, Math.max(low, high));
  }
  return to >= Math.max(from, 0) ? { from, to } : undefined;
}
export function windowView(towers: Tower[], code: string, floor: number, bearing: number, offset = 0) {
  const home = towers.find((t) => t.code === code);
  if (!home || !Number.isInteger(floor) || floor < 1 || floor > home.floors || Math.abs(offset) > 1) return;
  const rad = (bearing * Math.PI) / 180,
    dx = Math.sin(rad),
    dy = Math.cos(rad);
  const center = xy(home.center),
    eye = (floor - 1) * home.storey + 1.5;
  const shift = (x: number, y: number): XY => [
    center[0] + x / (111320 * Math.cos((center[1] * Math.PI) / 180)),
    center[1] + y / 111320
  ];
  const side = offset * Math.min(home.width, home.depth) * 0.47;
  const origin = shift(side * dy, -side * dx);
  const front = bounds(origin, [dx, dy], home);
  if (!front) return;
  const window = shift(side * dy + front.to * dx, -side * dx + front.to * dy);
  const ray = (east: number, north: number) => {
    const horizontal = Math.hypot(east, north);
    if (horizontal < 1e-8) return [];
    return towers
      .flatMap((t) => {
        if (t.code === home.code) return [];
        const hit = bounds(window, [east / horizontal, north / horizontal], t);
        if (!hit) return [];
        const dist = Math.max(0, hit.from),
          height = t.floors * t.storey;
        return [{ code: t.code, dist, height, angle: (Math.atan2(height - eye, dist) * 180) / Math.PI }];
      })
      .sort((a, b) => a.dist - b.dist);
  };
  const exposure = (sun: { E: number; N: number; telemetry: { altitudeDeg: number } }) => {
    if (sun.telemetry.altitudeDeg <= 0) return "日落或日出前";
    if (sun.E * dx + sun.N * dy <= 0) return "窗面背光";
    const hit = ray(sun.E, sun.N).find((t) => t.angle > sun.telemetry.altitudeDeg);
    return hit ? hit.code + " 遮挡" : "已标楼栋无遮挡";
  };
  return { window, eye, front: ray(dx, dy)[0], exposure, ray };
}
export interface GuestScene {
  projectName: string;
  unitIds: number[];
  center: Point;
  width: number;
  height: number;
  nodes: import("./project").ModelNode[];
  places: { name: string; kind: string; point: Point; distance: number; state: keyof typeof states }[];
}
