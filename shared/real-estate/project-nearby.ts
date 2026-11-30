export type MapSystem = "WGS84" | "GCJ02" | "BD09";
export interface MapPick { projectId: number; lng: number; lat: number; coordSystem: MapSystem }
export interface MappedCoordinates {
  longitude?: number | null; latitude?: number | null; coordSystem?: string | null;
  wgs84Lng?: number | null; wgs84Lat?: number | null; gcj02Lng?: number | null; gcj02Lat?: number | null;
  bd09Lng?: number | null; bd09Lat?: number | null;
}
export const nearbyTypes: Record<string,string> = {
  SUBWAY:"轨道交通", SCHOOL:"学校", MALL:"商业", HOSPITAL:"医院", PARK:"公园", ADVERSE:"不利因素"
};

export function mapPosition(point: MappedCoordinates, system: MapSystem) {
  const derived = system === "BD09" ? [point.bd09Lng,point.bd09Lat] : system === "GCJ02"
    ? [point.gcj02Lng,point.gcj02Lat] : [point.wgs84Lng,point.wgs84Lat];
  const native = point.coordSystem === system || (system === "WGS84" && point.coordSystem === "CGCS2000");
  const [lng,lat] = derived[0] != null && derived[1] != null ? derived : native ? [point.longitude,point.latitude] : [];
  return lng != null && lat != null && Number.isFinite(lng) && Number.isFinite(lat) &&
    Math.abs(lng) <= 180 && Math.abs(lat) <= 90 && (lng !== 0 || lat !== 0) ? {lng,lat} : undefined;
}

export function nearbyDistance(meters?: number | null) {
  return meters != null && Number.isSafeInteger(meters) && meters >= 0 ? "直线 " + meters.toLocaleString("zh-CN") + " 米" : "距离待核对";
}
