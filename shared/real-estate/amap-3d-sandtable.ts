import { activeTowers, displacement, xy, type XY, type TourProfile } from "./tour";
import type { Itinerary } from "./tour-route";
import type { BuildingProfile, Sandtable } from "./project";

export interface Amap3DPoiItem {
  id: number;
  poiType: string;
  poiName: string;
  gcj02Lng?: number | null;
  gcj02Lat?: number | null;
  wgs84Lng?: number | null;
  wgs84Lat?: number | null;
  distanceMeters?: number | null;
  adverseFlag?: boolean;
  note?: string | null;
}

/**
 * 标准 WGS-84 / BD-09 → GCJ-02 坐标纠偏（供高德 JS API 2.0 3D 沙盘精确对位，零网络往返）。
 */
export function normalizeToGcj02(
  lng?: number | string | null,
  lat?: number | string | null,
  coordSystem?: string | null
): [number, number] | null {
  if (lng == null || lat == null) return null;
  const x = Number(lng);
  const y = Number(lat);
  if (!Number.isFinite(x) || !Number.isFinite(y) || (x === 0 && y === 0)) return null;
  const sys = (coordSystem || "GCJ02").trim().toUpperCase();
  if (sys === "GCJ02") return [x, y];
  if (sys === "BD09") {
    const bdX = x - 0.0065;
    const bdY = y - 0.006;
    const z = Math.sqrt(bdX * bdX + bdY * bdY) - 0.00002 * Math.sin((bdY * Math.PI * 3000) / 180);
    const theta = Math.atan2(bdY, bdX) - 0.000003 * Math.cos((bdX * Math.PI * 3000) / 180);
    return [Number((z * Math.cos(theta)).toFixed(7)), Number((z * Math.sin(theta)).toFixed(7))];
  }
  // WGS84 / CGCS2000 -> GCJ02
  if (x < 72.004 || x > 137.8347 || y < 0.8293 || y > 55.8271) return [x, y];
  const a = 6378245.0;
  const ee = 0.00669342162296594323;
  const dx = x - 105.0;
  const dy = y - 35.0;
  let dLat =
    -100.0 +
    2.0 * dx +
    3.0 * dy +
    0.2 * dy * dy +
    0.1 * dx * dy +
    0.2 * Math.sqrt(Math.abs(dx)) +
    ((20.0 * Math.sin(6.0 * dx * Math.PI) + 20.0 * Math.sin(2.0 * dx * Math.PI)) * 2.0) / 3.0 +
    ((20.0 * Math.sin(dy * Math.PI) + 40.0 * Math.sin((dy / 3.0) * Math.PI)) * 2.0) / 3.0 +
    ((160.0 * Math.sin((dy / 12.0) * Math.PI) + 320 * Math.sin((dy * Math.PI) / 30.0)) * 2.0) / 3.0;
  let dLng =
    300.0 +
    dx +
    2.0 * dy +
    0.1 * dx * dx +
    0.1 * dx * dy +
    0.1 * Math.sqrt(Math.abs(dx)) +
    ((20.0 * Math.sin(6.0 * dx * Math.PI) + 20.0 * Math.sin(2.0 * dx * Math.PI)) * 2.0) / 3.0 +
    ((20.0 * Math.sin(dx * Math.PI) + 40.0 * Math.sin((dx / 3.0) * Math.PI)) * 2.0) / 3.0 +
    ((150.0 * Math.sin((dx / 12.0) * Math.PI) + 300.0 * Math.sin((dx / 30.0) * Math.PI)) * 2.0) / 3.0;
  const radLat = (y / 180.0) * Math.PI;
  let magic = Math.sin(radLat);
  magic = 1 - ee * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  dLat = (dLat * 180.0) / (((a * (1 - ee)) / (magic * sqrtMagic)) * Math.PI);
  dLng = (dLng * 180.0) / ((a / sqrtMagic) * Math.cos(radLat) * Math.PI);
  return [Number((x + dLng).toFixed(7)), Number((y + dLat).toFixed(7))];
}

export interface Amap3DBuildingFootprint {
  key: string;
  code: string;
  floors: number;
  verified: boolean;
  heightMeters: number;
  center: [number, number];
  polygon: Array<[number, number]>;
}

export type TourMark = { point:XY; label:string; tone?:"danger"|"brand"|"success" };
export interface Amap3DSandtableOptions {
  container: HTMLElement;
  jsKey: string;
  securityCode?: string | null;
  projectName: string;
  center: [number, number]; // GCJ-02 [lng, lat]
  sandtable?: Sandtable | null;
  buildings?: BuildingProfile[];
  pois?: Amap3DPoiItem[];
  selectedBuildingCode?: string;
  selectedPoiId?: number;
  poiCategory?: string; // "ALL" | "SUBWAY" | "SCHOOL" | "MALL" | "HOSPITAL" | "PARK" | "ADVERSE"
  layerMode?: "3d" | "satellite";
  onSelectBuilding?: (building: Amap3DBuildingFootprint) => void;
  onSelectPoi?: (poi: Amap3DPoiItem) => void;
  onReady?: () => void;
  onError?: (message: string) => void;
}

export type SolarSeason = "winter" | "equinox" | "summer";

export interface SolarSimulationState {
  enabled: boolean;
  season: SolarSeason;
  hour: number; // 7.5 .. 17.5
}

export interface SolarTelemetry {
  altitudeDeg: number;
  azimuthLabel: string;
  shadowRatio: number;
  seasonLabel: string;
  timeText: string;
}

export interface Amap3DSandtableController {
  showTour: (marks:TourMark[], route?:Itinerary, fit?:boolean) => void;
  pickPoint: (listener?: (point: XY)=>void) => void;
  updateData: (params: {
    profile?: TourProfile;
    recommended?: string[];
    sandtable?: Sandtable | null;
    buildings?: BuildingProfile[];
    pois?: Amap3DPoiItem[];
    selectedBuildingCode?: string;
    selectedPoiId?: number;
    poiCategory?: string;
    showPois?: boolean;
  }) => void;
  setLayerMode: (mode: "3d" | "satellite") => void;
  setSunSlot: (slot: "morning" | "noon" | "afternoon") => void;
  setSunSimulation: (sim: SolarSimulationState) => SolarTelemetry;
  focusEstate: () => void;
  focusSurroundings: () => void;
  focusPoi: (poi: Amap3DPoiItem) => void;
  rotateBy: (deltaDeg: number) => void;
  togglePitch: () => void;
  resize: () => void;
  destroy: () => void;
}

const POI_META: Record<string, { label: string; color: string; bg: string; short: string }> = {
  SUBWAY: { label: "地铁", color: "#1d4ed8", bg: "#eff6ff", short: "铁" },
  SCHOOL: { label: "学校", color: "#7c3aed", bg: "#f5f3ff", short: "学" },
  MALL: { label: "商业", color: "#d97706", bg: "#fffbeb", short: "商" },
  HOSPITAL: { label: "医疗", color: "#dc2626", bg: "#fef2f2", short: "医" },
  PARK: { label: "公园", color: "#059669", bg: "#ecfdf5", short: "园" },
  ADVERSE: { label: "不利因素", color: "#b91c1c", bg: "#fef2f2", short: "警" }
};

let loaderPromise: Promise<{ AMap: any; Loca: any }> | null = null;
let loadedKey = "";

function injectScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[data-amap-src="${src}"]`) as HTMLScriptElement | null;
    if (existing) {
      if (existing.getAttribute("data-loaded") === "1") {
        resolve();
        return;
      }
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => reject(new Error("高德地图脚本加载失败")), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.type = "text/javascript";
    script.async = true;
    script.src = src;
    script.setAttribute("data-amap-src", src);
    script.onload = () => {
      script.setAttribute("data-loaded", "1");
      resolve();
    };
    script.onerror = () => reject(new Error("高德地图脚本加载失败，请检查网络或 Key 配置"));
    document.head.appendChild(script);
  });
}

export function loadAmap3D(jsKey: string, securityCode?: string | null): Promise<{ AMap: any; Loca: any }> {
  const key = jsKey.trim();
  if (!key) return Promise.reject(new Error("未配置高德 Web 端 JS API Key"));
  if (typeof window === "undefined") return Promise.reject(new Error("非浏览器环境"));

  const w = window as any;
  if (w.AMap && w.Loca && loadedKey === key) {
    return Promise.resolve({ AMap: w.AMap, Loca: w.Loca });
  }
  if (loaderPromise && loadedKey === key) {
    return loaderPromise;
  }

  loadedKey = key;
  const host = window.location.hostname;
  const isLocal = host === "localhost" || host === "127.0.0.1";
  // Production uses Nginx /_AMapService proxy (secret stays server-side); local dev falls back to securityJsCode.
  if (!isLocal) {
    w._AMapSecurityConfig = {
      serviceHost: `${window.location.origin}/_AMapService`
    };
  } else if (securityCode && securityCode.trim()) {
    w._AMapSecurityConfig = {
      securityJsCode: securityCode.trim()
    };
  }

  const mapUrl = `https://webapi.amap.com/maps?v=2.0&key=${encodeURIComponent(key)}&plugin=AMap.ControlBar,AMap.Scale`;
  const locaUrl = `https://webapi.amap.com/loca?v=2.0.0&key=${encodeURIComponent(key)}`;

  loaderPromise = injectScript(mapUrl)
    .then(() => injectScript(locaUrl))
    .then(() => {
      if (!w.AMap) throw new Error("高德 AMap 2.0 初始化失败");
      return { AMap: w.AMap, Loca: w.Loca };
    })
    .catch((err) => {
      loaderPromise = null;
      loadedKey = "";
      throw err;
    });

  return loaderPromise;
}

function offsetMetersToGcj(center: [number, number], dxMeters: number, dyMeters: number): [number, number] {
  const [lng, lat] = center;
  const latRad = (lat * Math.PI) / 180;
  const dLat = dyMeters / 111320;
  const dLng = dxMeters / (111320 * Math.max(0.2, Math.cos(latRad)));
  return [Number((lng + dLng).toFixed(7)), Number((lat + dLat).toFixed(7))];
}

function rectPolygon(
  center: [number, number],
  cxMeters: number,
  cyMeters: number,
  widthMeters: number,
  depthMeters: number,
  angleDeg = 0
): Array<[number, number]> {
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const hw = widthMeters / 2;
  const hd = depthMeters / 2;
  const local: Array<[number, number]> = [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
    [-hw, -hd]
  ];
  return local.map(([lx, ly]) => {
    const rx = cxMeters + lx * cos - ly * sin;
    const ry = cyMeters + lx * sin + ly * cos;
    return offsetMetersToGcj(center, rx, ry);
  });
}

/**
 * 优先使用已标定的 GCJ-02 地块和楼栋，未标定时按原始节点或项目楼栋档案示意排布。
 * 未知层数置零，只显示示意基座，不计算该楼栋的阴影。
 */
export function buildEstateGeoFootprints(
  center: [number, number],
  sandtable?: Sandtable | null,
  buildings: BuildingProfile[] = [],
  profile?:TourProfile
): { plotPolygon: Array<[number, number]>; towers: Amap3DBuildingFootprint[] } {
  // Calibrated to realistic urban residential plot dimensions (~148m x 112m) matching satellite imagery scale
  const plotWidth = 148;
  const plotDepth = 112;
  const plotPolygon = profile && profile.outline.length>=3 ? profile.outline.map(xy) : rectPolygon(center, 0, 0, plotWidth, plotDepth, 0);

  const floorByCode = new Map<string, number>();
  for (const b of buildings) {
    if (b.code && b.floors && b.floors > 0) {
      floorByCode.set(b.code.trim(), b.floors);
    }
  }

  const towers: Amap3DBuildingFootprint[] = [];
  if (sandtable?.nodes?.some(n=>n.buildingCode?.trim())) {
    const spanX = plotWidth * 0.78;
    const spanY = plotDepth * 0.76;
    sandtable.nodes.forEach((n, idx) => {
      const cx = (n.x - 0.5) * spanX;
      const cy = (0.5 - n.z) * spanY;
      const w = Math.max(14, Math.min(38, n.width * spanX));
      const d = Math.max(10, Math.min(20, n.depth * spanY));
      const code = n.buildingCode?.trim();
      if (!code) return;
      const floors = floorByCode.get(code) || n.floors || 0;
      const poly = rectPolygon(center, cx, cy, w, d, n.angle || 0);
      towers.push({
        key: n.key || `node-${idx}`,
        code,
        floors,
        verified: Boolean(n.verified),
        heightMeters: Math.max(9, floors * 2.9),
        center: offsetMetersToGcj(center, cx, cy),
        polygon: poly
      });
    });
  } else {
    const sourceBuildings = buildings.filter(b=>b.code?.trim()).map(b=>({
      code:b.code.trim(),floors:b.floors || 0,verified:false
    }));

    const count = sourceBuildings.length;
    const cols = count <= 2 ? count : count <= 6 ? Math.min(3, count) : Math.ceil(Math.sqrt(count));
    const rows = Math.ceil(count / cols);
    sourceBuildings.forEach((b, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const cx = cols === 1 ? 0 : ((col / (cols - 1)) - 0.5) * (plotWidth * 0.56);
      const cy = rows === 1 ? 0 : (0.5 - row / (rows - 1)) * (plotDepth * 0.50);
      const w = count <= 4 ? 28 : 22;
      const d = 12;
      const poly = rectPolygon(center, cx, cy, w, d, 0);
      towers.push({
        key: `auto-${b.code}-${idx}`,
        code: b.code,
        floors: b.floors,
        verified: b.verified,
        heightMeters: Math.max(9, b.floors * 2.9),
        center: offsetMetersToGcj(center, cx, cy),
        polygon: poly
      });
    });
  }

  for (const t of towers) {
    const floorHeight = buildings.find(b=>b.code===t.code)?.floorHeight;
    if(t.floors && floorHeight && floorHeight>0)t.heightMeters=t.floors*floorHeight;
    t.verified=false;
  }
  if (profile) for (const t of activeTowers(profile,buildings)) {
    const position=xy(t.center), [east,north]=displacement(center,position);
    const feature={code:t.code,key:"site-"+t.code, floors:t.floors,verified:true,heightMeters:t.storey*t.floors,
      center:position, polygon:rectPolygon(center,east,north,t.width,t.depth,t.angle)};
    const idx=towers.findIndex(b=>b.code===t.code);
    if(idx<0)towers.push(feature);else towers[idx]=feature;
  }
  return { plotPolygon, towers };
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatDistance(meters?: number | null): string {
  if (meters == null || !Number.isFinite(meters)) return "";
  if (meters >= 1000) return `${(meters / 1000).toFixed(1)}km`;
  return `${Math.round(meters)}m`;
}

function formatHourText(hour: number): string {
  const h = Math.floor(hour);
  const m = Math.round((hour - h) * 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/**
 * 基于纬度和节气计算真实太阳 ENU 单位向量（东 E、北 N、天顶 U）、太阳高度角与投影倍率。
 */
export function computeSolarPhysics(latDeg: number, season: SolarSeason, hour: number) {
  const declDeg = season === "winter" ? -23.44 : season === "summer" ? 23.44 : 0;
  const phi = (latDeg * Math.PI) / 180;
  const delta = (declDeg * Math.PI) / 180;
  const hAngle = ((hour - 12) * 15 * Math.PI) / 180;

  const E = -Math.cos(delta) * Math.sin(hAngle);
  const N = Math.sin(delta) * Math.cos(phi) - Math.cos(delta) * Math.sin(phi) * Math.cos(hAngle);
  const U = Math.sin(delta) * Math.sin(phi) + Math.cos(delta) * Math.cos(phi) * Math.cos(hAngle);

  const clampedU = Math.max(0.11, Math.min(0.999, U)); // min ~6.3° altitude so shadows stay readable
  const altitudeDeg = Math.max(0, (Math.asin(Math.max(-1, Math.min(1, U))) * 180) / Math.PI);
  const horizLen = Math.hypot(E, N) || 1e-6;
  const shadowRatio = Math.min(4.8, horizLen / clampedU);

  // Unit vector pointing away from sun along ground (direction shadow stretches)
  const shadowUnitE = -E / horizLen;
  const shadowUnitN = -N / horizLen;

  let azimuthLabel = "正南";
  if (E > 0.35 && N < -0.2) azimuthLabel = "东南";
  else if (E > 0.35 && N >= -0.2) azimuthLabel = "偏东";
  else if (E < -0.35 && N < -0.2) azimuthLabel = "西南";
  else if (E < -0.35 && N >= -0.2) azimuthLabel = "偏西";
  else if (N > 0.2) azimuthLabel = "偏北";

  const seasonLabel = season === "winter" ? "冬至日" : season === "summer" ? "夏至日" : "春秋分";
  const telemetry: SolarTelemetry = {
    altitudeDeg: Math.round(altitudeDeg * 10) / 10,
    azimuthLabel,
    shadowRatio: Math.round(shadowRatio * 10) / 10,
    seasonLabel,
    timeText: formatHourText(hour)
  };
  return { E, N, U: clampedU, shadowUnitE, shadowUnitN, shadowRatio, telemetry };
}

function convexHull2D(points: Array<[number, number]>): Array<[number, number]> {
  if (points.length <= 3) return points;
  const pts = [...points].sort((a, b) => (a[0] === b[0] ? a[1] - b[1] : a[0] - b[0]));
  const cross = (o: [number, number], a: [number, number], b: [number, number]) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Array<[number, number]> = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper: Array<[number, number]> = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }
  upper.pop();
  lower.pop();
  return [...lower, ...upper];
}

export function createAmap3DSandtable(options: Amap3DSandtableOptions): Amap3DSandtableController {
  let destroyed = false;
  let map: any = null;
  let loca: any = null;
  let ownedDiv: HTMLDivElement | null = null;
  let polygonLayer: any = null;
  let plotOverlay: any = null;
  let projectBadge: any = null;
  let satelliteLayer: any = null;
  let roadNetLayer: any = null;
  let buildingMarkers: any[] = [];
  let shadowOverlays: any[] = [];
  let sunOverlays: any[] = [];
  let poiMarkers: any[] = [];
  let poiLines: any[] = [];
  const tourOverlays: any[]=[];
  let pointListener: ((point:XY)=>void)|undefined;
  let pitched = true;

  let currentSun: SolarSimulationState = {
    enabled: true,
    season: "winter",
    hour: 10.0
  };

  let currentState = {
    profile:undefined as TourProfile|undefined,
    recommended:[] as string[],
    sandtable: options.sandtable,
    buildings: options.buildings || [],
    pois: options.pois || [],
    selectedBuildingCode: options.selectedBuildingCode || "",
    selectedPoiId: options.selectedPoiId,
    poiCategory: options.poiCategory || "ALL",
    showPois: true,
    layerMode: options.layerMode || ("3d" as "3d" | "satellite")
  };
  let currentTowers: Amap3DBuildingFootprint[] = [];

  const clearOverlayList = (list: any[]) => {
    if (map && list.length > 0) {
      try {
        map.remove(list);
      } catch {
        // ignore cleanup race
      }
    }
    list.length = 0;
  };

  // While a route or comparison is in focus, avoid stacking unrelated labels on the start marker.
  let tourFocus=false;
  function focusTour(active:boolean){
    if(active===tourFocus)return;
    tourFocus=active;
    const overlays=[projectBadge,...buildingMarkers,...sunOverlays,...shadowOverlays,...poiMarkers,...poiLines];
    for(const layer of overlays) {
      if(active)layer?.hide?.();else layer?.show?.();
    }
  }
  function dismissTour(){
    clearOverlayList(tourOverlays);
    focusTour(false);
  }
  const renderBuildings = (AMap: any, Loca: any) => {
    if (!map || destroyed) return;
    const { plotPolygon, towers } = buildEstateGeoFootprints(
      options.center,
      currentState.sandtable,
      currentState.buildings,
      currentState.profile
    );
    currentTowers = towers;

    // 1. Estate redline ground pad
    if (plotOverlay) {
      map.remove(plotOverlay);
      plotOverlay = null;
    }
    plotOverlay = new AMap.Polygon({
      path: plotPolygon,
      strokeColor: "#2563eb",
      strokeWeight: 2.5,
      strokeOpacity: 0.92,
      strokeStyle: "solid",
      fillColor: "#dbeafe",
      fillOpacity: currentState.layerMode === "satellite" ? 0.28 : 0.45,
      zIndex: 40
    });
    map.add(plotOverlay);

    // 2. Project centerpiece badge
    if (projectBadge) {
      map.remove(projectBadge);
      projectBadge = null;
    }
    const badgePos = offsetMetersToGcj(options.center, 0, -64);
    projectBadge = new AMap.Marker({
      position: badgePos,
      anchor: "center",
      zIndex: 160,
      content: `<div style="display:inline-flex;align-items:center;gap:5px;padding:4px 10px;border-radius:999px;background:linear-gradient(135deg,#1d4ed8,#3370ff);color:#fff;font-size:11.5px;font-weight:700;white-space:nowrap;box-shadow:0 4px 14px rgba(37,99,235,0.42);border:1.5px solid rgba(255,255,255,0.92);">
        <span style="width:6px;height:6px;border-radius:999px;background:#fde047;display:inline-block;"></span>
        <span>${escapeHtml(options.projectName)} · 3D沙盘</span>
      </div>`
    });
    map.add(projectBadge);
    if(tourFocus)projectBadge.hide?.();

    // 3. 3D Extruded Building Towers via Loca.PolygonLayer
    // Compensate Web Mercator latitude scale factor (cos(lat)) so 3D extrusion matches real-world meters on satellite imagery
    const mercatorHeightScale = Math.max(0.55, Math.cos((options.center[1] * Math.PI) / 180));
    if (!towers.length && polygonLayer) {
      loca.remove(polygonLayer);
      polygonLayer.destroy?.();
      polygonLayer=null;
    }
    if (Loca && loca && towers.length) {
      const geojson = {
        type: "FeatureCollection",
        features: towers.map((t) => ({
          type: "Feature",
          properties: {
            key: t.key,
            code: t.code,
            floors: t.floors,
            verified: t.verified ? 1 : 0,
            selected: currentState.selectedBuildingCode === t.code || currentState.recommended.includes(t.code) ? 1 : 0,
            height: Math.round(t.heightMeters * mercatorHeightScale * 10) / 10
          },
          geometry: {
            type: "Polygon",
            coordinates: [t.polygon]
          }
        }))
      };

      const source = new Loca.GeoJSONSource({ data: geojson });
      if (!polygonLayer) {
        polygonLayer = new Loca.PolygonLayer({
          zIndex: 130,
          opacity: 0.94,
          shininess: 16,
          hasSide: true,
          cullface: "back",
          depth: true
        });
        loca.add(polygonLayer);
      }
      polygonLayer.setSource(source);
      polygonLayer.setStyle({
        topColor: (_i: number, f: any) =>
          f.properties.selected ? "#60a5fa" : f.properties.verified ? "#f8fafc" : "#cbd5e1",
        sideTopColor: (_i: number, f: any) =>
          f.properties.selected ? "#2563eb" : f.properties.verified ? "#2b7de9" : "#64748b",
        sideBottomColor: (_i: number, f: any) =>
          f.properties.selected ? "#1e3a8a" : f.properties.verified ? "#1d4ed8" : "#334155",
        height: (_i: number, f: any) => f.properties.height || 45,
        altitude: 0
      });
    }

    // 4. Clickable Floating Roof Labels above each building
    clearOverlayList(buildingMarkers);
    for (const t of towers) {
      const active = currentState.selectedBuildingCode === t.code;
      const recommended = currentState.recommended.includes(t.code);
      const marker = new AMap.Marker({
        position: t.center,
        anchor: "bottom-center",
        offset: new AMap.Pixel(0, -10),
        zIndex: active ? 185 : 150,
        content: `<div style="display:inline-flex;align-items:center;gap:4px;padding:2px 7px;border-radius:7px;background:${
          active ? "#1d4ed8" : recommended ? "#047857" : "rgba(255,255,255,0.95)"
        };color:${active || recommended ? "#ffffff" : "#1f2329"};border:1.5px solid ${
          active ? "#93c5fd" : "#3370ff"
        };font-size:11px;font-weight:700;white-space:nowrap;box-shadow:0 3px 10px rgba(15,23,42,0.18);cursor:pointer;">
          <span>${recommended?"推荐 · ":""}${escapeHtml(t.code)}</span>
          <span style="font-size:9.5px;font-weight:600;opacity:0.78;">${t.floors?t.floors+"F":"待核"}</span>
        </div>`
      });
      marker.on("click", () => {
        currentState.selectedBuildingCode = t.code;
        renderBuildings(AMap, Loca);
        options.onSelectBuilding?.(t);
      });
      buildingMarkers.push(marker);
    }
    if (buildingMarkers.length > 0) {
      map.add(buildingMarkers);
      if(tourFocus)buildingMarkers.forEach(m=>m.hide?.());
    }

    renderShadowsAndSun(AMap);
  };

  const renderShadowsAndSun = (AMap: any) => {
    if (!map || destroyed) return;
    clearOverlayList(shadowOverlays);
    clearOverlayList(sunOverlays);

    const phys = computeSolarPhysics(options.center[1], currentSun.season, currentSun.hour);

    // Update Loca 3D directional lighting to match real solar vector
    if (loca) {
      const warmTint =
        currentSun.hour <= 9.5 ? "#ffe9b8" : currentSun.hour >= 15.5 ? "#ffd7a8" : "#fffcf2";
      loca.ambLight = { intensity: currentSun.enabled ? 0.72 : 0.95, color: "#f8fafc" };
      loca.dirLight = {
        intensity: currentSun.enabled ? 1.15 : 0.85,
        color: warmTint,
        target: [0, 0, 0],
        position: [phys.E * 1.4, phys.N * 1.4, Math.max(0.45, phys.U * 1.6)]
      };
    }

    if (!currentSun.enabled) return;

    // 1. Cast astronomically accurate projected ground shadow polygon for every 3D tower
    const latRad = (options.center[1] * Math.PI) / 180;
    const mPerDegLat = 111320;
    const mPerDegLng = 111320 * Math.max(0.2, Math.cos(latRad));

    for (const t of currentTowers) {
      // Base footprint vertices (exclude closing duplicate)
      const baseRing = t.polygon.slice(0, Math.max(3, t.polygon.length - 1));
      const baseMeters: Array<[number, number]> = baseRing.map(([lng, lat]) => [
        (lng - options.center[0]) * mPerDegLng,
        (lat - options.center[1]) * mPerDegLat
      ]);
      // Cap projected shadow length at 155m so visual stays readable inside neighborhood
      if (!t.floors) continue;
      const shadowLen = Math.min(155, t.heightMeters * phys.shadowRatio);
      const shiftE = phys.shadowUnitE * shadowLen;
      const shiftN = phys.shadowUnitN * shadowLen;

      const allPts: Array<[number, number]> = [
        ...baseMeters,
        ...baseMeters.map(([x, y]): [number, number] => [x + shiftE, y + shiftN])
      ];
      const hull = convexHull2D(allPts);
      if (hull.length >= 3) {
        const gcjHull = [...hull, hull[0]].map(([x, y]) => offsetMetersToGcj(options.center, x, y));
        const shadowPoly = new AMap.Polygon({
          path: gcjHull,
          fillColor: currentState.layerMode === "satellite" ? "#020617" : "#0f172a",
          fillOpacity: currentState.layerMode === "satellite" ? 0.56 : 0.36,
          strokeColor: currentState.layerMode === "satellite" ? "#fbbf24" : "#1e293b",
          strokeWeight: currentState.layerMode === "satellite" ? 1.2 : 1,
          strokeOpacity: currentState.layerMode === "satellite" ? 0.48 : 0.3,
          zIndex: 62,
          bubble: true
        });
        shadowOverlays.push(shadowPoly);
      }
    }
    if (shadowOverlays.length > 0) {
      map.add(shadowOverlays);
    }

    // 2. Golden Sun Source Badge + Directional Sunlight Ray pointing into the estate
    const horiz = Math.hypot(phys.E, phys.N) || 1;
    const sunRadius = 132;
    const sunPos = offsetMetersToGcj(
      options.center,
      (phys.E / horiz) * sunRadius,
      (phys.N / horiz) * sunRadius
    );
    const estateEdgePos = offsetMetersToGcj(
      options.center,
      (phys.E / horiz) * 48,
      (phys.N / horiz) * 48
    );

    const sunRay = new AMap.Polyline({
      path: [sunPos, estateEdgePos],
      strokeColor: "#f59e0b",
      strokeWeight: 3,
      strokeOpacity: 0.9,
      strokeStyle: "dashed",
      strokeDasharray: [7, 5],
      showDir: true,
      zIndex: 155
    });

    const sunMarker = new AMap.Marker({
      position: sunPos,
      anchor: "center",
      zIndex: 175,
      content: `<div style="display:inline-flex;align-items:center;gap:5px;padding:4px 9px;border-radius:999px;background:linear-gradient(135deg,#f59e0b,#f97316);color:#ffffff;font-size:11px;font-weight:700;white-space:nowrap;box-shadow:0 4px 16px rgba(245,158,11,0.48);border:1.5px solid rgba(255,255,255,0.94);">
        <span style="font-size:13px;line-height:1;">☀</span>
        <span>${phys.telemetry.timeText} · ${phys.telemetry.azimuthLabel} ${phys.telemetry.altitudeDeg}°</span>
      </div>`
    });

    sunOverlays.push(sunRay, sunMarker);
    map.add(sunOverlays);
    if(tourFocus)[...sunOverlays,...shadowOverlays].forEach(m=>m.hide?.());
  };

  const renderPois = (AMap: any) => {
    if (!map || destroyed) return;
    clearOverlayList(poiMarkers);
    clearOverlayList(poiLines);
    if (!currentState.showPois) return;

    const cat = (currentState.poiCategory || "ALL").toUpperCase();
    const filtered = (currentState.pois || []).filter((p) => {
      if (p.gcj02Lng == null || p.gcj02Lat == null) return false;
      if (cat === "ALL") return true;
      if (cat === "ADVERSE") return Boolean(p.adverseFlag || p.poiType === "ADVERSE");
      return (p.poiType || "").toUpperCase() === cat;
    });

    // Spatial anti-clutter: deduplicate same-category POIs within ~65m unless explicitly selected
    const visiblePois: Amap3DPoiItem[] = [];
    for (const p of filtered) {
      const lng = Number(p.gcj02Lng);
      const lat = Number(p.gcj02Lat);
      if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;
      const isSelected = currentState.selectedPoiId === p.id;
      const tooCloseSameType =
        !isSelected &&
        visiblePois.some((kept) => {
          if ((kept.poiType || "").toUpperCase() !== (p.poiType || "").toUpperCase()) return false;
          const dLat = (Number(kept.gcj02Lat) - lat) * 111320;
          const dLng = (Number(kept.gcj02Lng) - lng) * 111320 * Math.cos((lat * Math.PI) / 180);
          return Math.hypot(dLat, dLng) < 65;
        });
      if (!tooCloseSameType) {
        visiblePois.push(p);
      }
    }

    for (const p of visiblePois) {
      const lng = Number(p.gcj02Lng);
      const lat = Number(p.gcj02Lat);
      if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;

      const isAdverse = Boolean(p.adverseFlag || p.poiType === "ADVERSE");
      const meta = POI_META[isAdverse ? "ADVERSE" : (p.poiType || "").toUpperCase()] || {
        label: "配套",
        color: "#334155",
        bg: "#f8fafc",
        short: "配"
      };
      const active = currentState.selectedPoiId === p.id;
      const distText = formatDistance(p.distanceMeters);

      const marker = new AMap.Marker({
        position: [lng, lat],
        anchor: "bottom-center",
        zIndex: active ? 190 : isAdverse ? 145 : 135,
        content: `<div style="display:inline-flex;align-items:center;gap:4px;padding:3px 8px;border-radius:999px;background:${
          active ? meta.color : "rgba(255,255,255,0.96)"
        };color:${active ? "#ffffff" : "#1f2329"};border:1.5px solid ${
          meta.color
        };font-size:11px;font-weight:600;white-space:nowrap;box-shadow:0 3px 10px rgba(15,23,42,0.16);cursor:pointer;">
          <span style="display:inline-flex;align-items:center;justify-content:center;width:15px;height:15px;border-radius:999px;background:${
            active ? "rgba(255,255,255,0.22)" : meta.bg
          };color:${active ? "#fff" : meta.color};font-size:9.5px;font-weight:700;">${meta.short}</span>
          <span>${escapeHtml(p.poiName)}</span>
          ${distText ? `<span style="font-size:10px;opacity:0.78;">${distText}</span>` : ""}
        </div>`
      });
      marker.on("click", () => {
        currentState.selectedPoiId = p.id;
        renderPois(AMap);
        options.onSelectPoi?.(p);
      });
      poiMarkers.push(marker);

      // Draw dashed connection ray for active POI, adverse POI, or close key amenities (<= 1.8km)
      if (active || isAdverse || (p.distanceMeters != null && p.distanceMeters <= 1800)) {
        const line = new AMap.Polyline({
          path: [options.center, [lng, lat]],
          strokeColor: meta.color,
          strokeWeight: active ? 3 : 1.5,
          strokeOpacity: active ? 0.92 : 0.45,
          strokeStyle: "dashed",
          strokeDasharray: [6, 5],
          zIndex: active ? 120 : 50
        });
        poiLines.push(line);
      }
    }

    if (poiLines.length > 0) map.add(poiLines);
    if (poiMarkers.length > 0) map.add(poiMarkers);
    if(tourFocus)[...poiMarkers,...poiLines].forEach(m=>m.hide?.());
  };

  const applyLayerMode = (AMap: any, mode: "3d" | "satellite") => {
    if (!map || destroyed) return;
    currentState.layerMode = mode;
    if (mode === "satellite") {
      if (!satelliteLayer) {
        satelliteLayer = new AMap.TileLayer.Satellite({ zIndex: 10 });
        roadNetLayer = new AMap.TileLayer.RoadNet({ zIndex: 15 });
      }
      map.add([satelliteLayer, roadNetLayer]);
    } else {
      if (satelliteLayer) {
        map.remove([satelliteLayer, roadNetLayer]);
      }
      map.setMapStyle("amap://styles/whitesmoke");
    }
    if (plotOverlay) {
      plotOverlay.setOptions({ fillOpacity: mode === "satellite" ? 0.28 : 0.45 });
    }
  };

  let amapRef: any = null;
  let locaSdkRef: any = null;

  void loadAmap3D(options.jsKey, options.securityCode)
    .then(({ AMap, Loca }) => {
      if (destroyed) return;
      amapRef = AMap;
      locaSdkRef = Loca;

      // AMap 2.0 strictly requires a native HTMLDivElement (Taro <View> renders <taro-view-core>)
      let targetContainer: HTMLElement = options.container;
      if (targetContainer.tagName !== "DIV") {
        ownedDiv = document.createElement("div");
        ownedDiv.style.cssText = "width:100%;height:100%;position:relative;";
        targetContainer.innerHTML = "";
        targetContainer.appendChild(ownedDiv);
        targetContainer = ownedDiv;
      }

      map = new AMap.Map(targetContainer, {
        viewMode: "3D",
        pitch: 56,
        rotation: -18,
        zoom: 17.2,
        center: options.center,
        mapStyle: "amap://styles/whitesmoke",
        showBuildingBlock: true,
        buildingAnimation: true,
        features: ["bg", "road", "building", "point"],
        skyColor: "#e8f1ff"
      });

      if (AMap.Scale) {
        map.addControl(new AMap.Scale({ position: { left: "10px", bottom: "10px" } }));
      }
      if (AMap.ControlBar) {
        map.addControl(
          new AMap.ControlBar({
            position: { right: "10px", top: "54px" },
            showZoomBar: false,
            showControlButton: true
          })
        );
      }

      if (Loca) {
        loca = new Loca.Container({ map });
        loca.ambLight = { intensity: 0.95, color: "#ffffff" };
        loca.dirLight = { intensity: 0.85, color: "#fff7e6", target: [0, 0, 0], position: [0.6, -0.7, 1.0] };
      }

      if (currentState.layerMode === "satellite") {
        applyLayerMode(AMap, "satellite");
      }

      renderBuildings(AMap, Loca);
      renderPois(AMap);

      // Clicking 3D building prism selects it
      map.on("click", (ev: any) => {
        if(pointListener && ev.lnglat){
          pointListener([Number(ev.lnglat.lng),Number(ev.lnglat.lat)]);
          return;
        }
        if (!polygonLayer || !ev?.pixel) return;
        const feat = polygonLayer.queryFeature([ev.pixel.x, ev.pixel.y]);
        const code = feat?.properties?.code;
        if (code) {
          const hit = currentTowers.find((t) => t.code === code);
          if (hit) {
            currentState.selectedBuildingCode = hit.code;
            renderBuildings(AMap, Loca);
            options.onSelectBuilding?.(hit);
          }
        }
      });

      options.onReady?.();
    })
    .catch((err) => {
      if (!destroyed) {
        options.onError?.(err instanceof Error ? err.message : "高德 3D 沙盘加载失败");
      }
    });

  return {
    pickPoint(listener) {
      pointListener=listener;
      map?.setDefaultCursor?.(listener?"crosshair":"grab");
      if(listener)map?.setPitch?.(0,false,200);
    },
    showTour(marks,route,fit=true) {
      if(!map || !amapRef || destroyed)return;
      clearOverlayList(tourOverlays);
      focusTour(Boolean(route || (fit && marks.length)));
      const AMap=amapRef;
      const labels=route?[...marks,{point:route.start,label:"起点"},{point:route.end,label:"终点"}]:marks;
      // Anchor the project below its pin so nearby competitors cannot cover the project label.
      for (const mark of labels) {
        const home = mark.tone === "success";
        const color = mark.tone === "danger" ? "#b91c1c" : home ? "#047857" : "#1d4ed8";
        const dot = `<div style="margin:0 auto;width:8px;height:8px;background:${color};border-radius:50%;border:1px solid white"></div>`;
        const label = `<div style="font:600 12px/1.6 system-ui;color:white;background:${color};border:1px solid white;border-radius:6px;padding:2px 8px;white-space:nowrap;box-shadow:0 2px 5px #10204030">${escapeHtml(mark.label)}</div>`;
        tourOverlays.push(new AMap.Marker({
          position: mark.point, anchor: home ? "top-center" : "bottom-center", zIndex: home ? 225 : 220,
          offset: new AMap.Pixel(0, home ? -4 : 4),
          content: `<div>${home ? dot+label : label+dot}</div>`
        }));
      }
      for(const path of route?.segments??[]){
        tourOverlays.push(new AMap.Polyline({path,strokeColor:"#1764f9",strokeWeight:6,showDir:true,isOutline:true,outlineColor:"#fff",zIndex:201}));
      }
      if(!tourOverlays.length)return;
      map.add(tourOverlays);
      if(fit){
        pitched=false;
        map.setPitch(0,true);
        const margin=options.container.clientWidth < 500 ? [50,36,54,36] : [70,90,70,90];
        map.setFitView(tourOverlays,true,margin,18);
      }
    },
    updateData(params) {
      if(params.profile)currentState.profile=params.profile;
      if(params.recommended)currentState.recommended=params.recommended;
      if (params.sandtable !== undefined) currentState.sandtable = params.sandtable;
      if (params.buildings !== undefined) currentState.buildings = params.buildings;
      if (params.pois !== undefined) currentState.pois = params.pois;
      if (params.selectedBuildingCode !== undefined) currentState.selectedBuildingCode = params.selectedBuildingCode;
      if ("selectedPoiId" in params) currentState.selectedPoiId = params.selectedPoiId;
      if (params.poiCategory !== undefined) currentState.poiCategory = params.poiCategory;
      if (params.showPois !== undefined) currentState.showPois = params.showPois;
      if (amapRef && map && !destroyed) {
        renderBuildings(amapRef, locaSdkRef);
        renderPois(amapRef);
      }
    },
    setLayerMode(mode) {
      if (amapRef && map && !destroyed) {
        applyLayerMode(amapRef, mode);
      } else {
        currentState.layerMode = mode;
      }
    },
    setSunSlot(slot) {
      const hour = slot === "morning" ? 9.0 : slot === "noon" ? 12.0 : 15.5;
      currentSun = { ...currentSun, enabled: true, hour };
      if (amapRef && map && !destroyed) {
        renderShadowsAndSun(amapRef);
        try {
          map.render?.();
        } catch {
          // ignore
        }
      }
    },
    setSunSimulation(sim) {
      currentSun = {
        enabled: sim.enabled,
        season: sim.season,
        hour: Math.max(7.5, Math.min(17.5, sim.hour))
      };
      const phys = computeSolarPhysics(options.center[1], currentSun.season, currentSun.hour);
      if (amapRef && map && !destroyed) {
        renderShadowsAndSun(amapRef);
        try {
          map.render?.();
        } catch {
          // ignore
        }
      }
      return phys.telemetry;
    },
    focusEstate() {
      if (!map || destroyed) return;
      dismissTour();
      pitched = true;
      map.setZoomAndCenter(17.4, options.center, false, 450);
      map.setPitch(56, false, 450);
    },
    focusSurroundings() {
      if (!map || destroyed) return;
      dismissTour();
      pitched=true;
      map.setZoomAndCenter(14.8, options.center, false, 450);
      map.setPitch(44, false, 450);
    },
    focusPoi(poi) {
      if (!map || destroyed || poi.gcj02Lng == null || poi.gcj02Lat == null) return;
      dismissTour();
      pitched=true;
      const midLng = (options.center[0] + Number(poi.gcj02Lng)) / 2;
      const midLat = (options.center[1] + Number(poi.gcj02Lat)) / 2;
      map.setZoomAndCenter(15.2, [midLng, midLat], false, 450);
      map.setPitch(46, false, 450);
    },
    rotateBy(deltaDeg) {
      if (!map || destroyed) return;
      const cur = typeof map.getRotation === "function" ? map.getRotation() : 0;
      map.setRotation(cur + deltaDeg, false, 300);
    },
    togglePitch() {
      if (!map || destroyed) return;
      pitched = !pitched;
      map.setPitch(pitched ? 56 : 0, false, 350);
    },
    resize() {
      if (!map || destroyed) return;
      try {
        map.resize();
      } catch {
        // ignore
      }
    },
    destroy() {
      destroyed = true;
      pointListener=undefined;
      clearOverlayList(tourOverlays);
      clearOverlayList(buildingMarkers);
      clearOverlayList(shadowOverlays);
      clearOverlayList(sunOverlays);
      clearOverlayList(poiMarkers);
      clearOverlayList(poiLines);
      try {
        if (loca) {
          loca.destroy();
          loca = null;
        }
        if (map) {
          map.destroy();
          map = null;
        }
        if (ownedDiv) {
          ownedDiv.remove();
          ownedDiv = null;
        }
      } catch {
        // ignore
      }
    }
  };
}
