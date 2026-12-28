import type { XY } from "./tour";
export type Mode = "Walking" | "Driving" | "Transfer" | "Riding";
export const modes: Record<Mode, string> = { Walking: "步行", Riding: "骑行", Transfer: "公交地铁", Driving: "驾车" };
export interface Itinerary {
  mode: Mode;
  distance: number;
  seconds: number;
  changes?: number;
  lights?: number;
  details: string[];
  segments: XY[][];
  start: XY;
  end: XY;
  at: string;
}
interface LngLat {
  lng: number;
  lat: number;
}
interface Step {
  path?: LngLat[];
  instruction?: string;
  road?: string;
}
interface Plan {
  distance: number;
  time: number;
  traffic_lights?: number;
  steps?: Step[];
  rides?: Step[];
  path?: LngLat[];
  segments?: {
    walking?: { steps?: Step[] };
    transit?: { lines?: { name: string; path?: LngLat[] }[] };
    instruction?: string;
  }[];
}
interface Result {
  routes?: Plan[];
  plans?: Plan[];
  geocodes?: { location: LngLat; formattedAddress: string }[];
  info?: string;
}
interface Search {
  search: (a: XY, b: XY, cb: (status: string, r: Result) => void) => void;
  getLocation: (s: string, cb: (status: string, r: Result) => void) => void;
}
type SDK = Record<Mode | "Geocoder", new (options: Record<string, unknown>) => Search> & {
  plugin: (plugins: string[], ready: () => void) => void;
};
function sendQuery(
  name: Mode | "Geocoder",
  city: string,
  query: (s: Search, cb: (status: string, r: Result) => void) => void
): Promise<Result> {
  return new Promise((resolve, reject) => {
    const api = (window as Window & { AMap?: SDK }).AMap;
    if (!api) return reject(new Error("请等高德底图加载完成"));
    let done = false;
    const finish = (error?: string, result?: Result) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (result) resolve(result);
      else reject(new Error(error));
    };
    const timer = setTimeout(() => finish("高德响应超时，请稍后重试"), 12000);
    try {
      api.plugin(["AMap." + name], () => {
        if (done) return;
        try {
          const options = name === "Transfer" ? { city, cityd: city } : name === "Geocoder" ? { city } : {};
          query(new api[name](options), (status, r) => {
            if (status === "complete" && r) finish(undefined, r);
            else if (status === "no_data") finish("未找到路线或地址，请换一个地点");
            else {
              const info = typeof r === "string" ? String(r) : r?.info || "";
              if (/LIMIT|FREQUENT|QPS|EXCEEDED/i.test(info)) finish("高德服务查询配额或频率受限，请稍后重试");
              else if (/KEY|USER|PERMISSION|PRIVILEGE/i.test(info)) finish("请检查高德服务授权");
              else finish("高德查询未成功，请检查服务授权或网络");
            }
          });
        } catch {
          finish("高德服务暂时不可用");
        }
      });
    } catch {
      finish("高德插件加载失败");
    }
  });
}
// Avoid a burst when a household compares several outbound and return routes.
const nextRequest = new Map<string, number>();
async function service(...args: Parameters<typeof sendQuery>) {
  const name = args[0];
  const now = Date.now();
  const slot = Math.max(now, nextRequest.get(name) ?? 0);
  nextRequest.set(name, slot + 540);
  if (slot > now) await new Promise((r) => setTimeout(r, slot - now));
  try {
    return await sendQuery(...args);
  } catch (err) {
    if (!(err instanceof Error) || !err.message.startsWith("高德查询未成功")) throw err;
    await new Promise((r) => setTimeout(r, 850));
    return sendQuery(...args);
  }
}
function coords(p: LngLat): XY {
  const x = Number(p.lng),
    y = Number(p.lat);
  if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error("高德返回坐标无效");
  return [x, y];
}
export async function locate(city: string, name: string) {
  if (!name.trim()) throw new Error("请先填写目的地");
  const r = await service("Geocoder", city, (s, cb) => s.getLocation(name.trim(), cb));
  const found = r.geocodes?.[0];
  if (!found) throw new Error("未匹配到地址，请补充区县和街道");
  return { name: found.formattedAddress, point: coords(found.location) };
}
export function parsePlan(plan: Plan | undefined, mode: Mode, start: XY, end: XY): Itinerary {
  if (!plan || !(Number(plan.time) > 0) || !(Number(plan.distance) > 0))
    throw new Error("未获得可用路线，暂不估算时长");
  const details: string[] = [],
    segments: XY[][] = [];
  function push(path?: LngLat[]) {
    if (path && path.length > 1) segments.push(path.map(coords));
  }
  function read(steps?: Step[]) {
    for (const step of steps ?? []) {
      push(step.path);
      if (step.instruction) details.push(step.instruction);
    }
  }
  let lines = 0;
  read(plan.steps ?? plan.rides);
  for (const s of plan.segments ?? []) {
    read(s.walking?.steps);
    const line = s.transit?.lines?.[0];
    if (line) {
      lines++;
      push(line.path);
      details.push(line.name);
    }
    if (s.instruction) details.push(s.instruction);
  }
  if (!segments.length) push(plan.path);
  return {
    mode,
    distance: Number(plan.distance),
    seconds: Number(plan.time),
    start,
    end,
    segments,
    details,
    changes: mode === "Transfer" && lines ? lines - 1 : undefined,
    lights: plan.traffic_lights,
    at: new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })
  };
}
export async function planRoute(city: string, mode: Mode, start: XY, end: XY) {
  const r = await service(mode, city, (s, cb) => s.search(start, end, cb));
  return parsePlan((r.routes ?? r.plans)?.[0], mode, start, end);
}
export function routeLabel(it: Itinerary) {
  const parts = [
    modes[it.mode],
    Math.ceil(it.seconds / 60) + " 分钟",
    it.distance < 1000 ? Math.round(it.distance) + " m" : (it.distance / 1000).toFixed(1) + " km"
  ];
  if (it.changes != null) parts.push("换乘 " + it.changes + " 次");
  if (it.lights != null) parts.push("红绿灯 " + it.lights + " 个");
  return parts.join(" · ");
}
