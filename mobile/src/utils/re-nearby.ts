import Taro from "@tarojs/taro";
import { request } from "@/services/request";
import { mapPoint, type MapPoint } from "./re-project-location";

export const poiKinds: Record<string, string> = {
  SUBWAY: "地铁交通",
  SCHOOL: "学校",
  MALL: "商业",
  HOSPITAL: "医疗",
  PARK: "公园",
  ADVERSE: "不利因素"
};

export interface ProjectPoi {
  revision: string;
  id: number;
  projectId: number;
  poiType: string;
  poiName: string;
  longitude: number;
  latitude: number;
  coordSystem: string;
  distanceMeters?: number | null;
  adverseFlag: boolean;
  note?: string;
  wgs84Lng?: number;
  wgs84Lat?: number;
  gcj02Lng?: number;
  gcj02Lat?: number;
  bd09Lng?: number;
  bd09Lat?: number;
}

export interface PoiDraft {
  poiType: string;
  poiName: string;
  longitude: number;
  latitude: number;
  coordSystem: string;
  adverseFlag: boolean;
  note?: string;
}

const poiPath = (project: number) => "/api/real-estate/projects/" + project + "/pois";

export const readPois = (project: number) => request<ProjectPoi[]>({ url: poiPath(project), silent: true });

export const savePoi = (project: number, draft: PoiDraft, id?: number, revision?: string) =>
  request<ProjectPoi>({
    url: poiPath(project) + (id ? "/" + id : ""),
    method: id ? "PUT" : "POST",
    params: id ? { revision } : undefined,
    data: draft,
    silent: true
  });

export const removePoi = (project: number, id: number, revision: string) =>
  request({ url: poiPath(project) + "/" + id, method: "DELETE", params: { revision }, silent: true });

export function distanceLabel(meters?: number | null): string {
  if (meters == null || !Number.isFinite(meters) || meters < 0) return "距离待补";
  return "直线 " + (meters < 1000 ? Math.round(meters) + " 米" : Number((meters / 1000).toFixed(2)) + " 公里");
}

export function panoramaAddress(value: unknown): string {
  const raw = typeof value === "string" ? value.trim() : "";
  const parsed = /^https?:\/\/([^/?#]+)(?:[/?#]|$)/i.exec(raw);
  if (!parsed || /[\s\\\x00-\x1f]/.test(raw) || /[@%]/.test(parsed[1])) return "";
  return raw;
}

export function navigationAddress(kind: "amap" | "baidu", name: string, point: MapPoint | null): string {
  if (!point || !mapPoint(point.lng, point.lat)) return "";
  return kind === "amap"
    ? "https://uri.amap.com/navigation?to=" +
        point.lng +
        "," +
        point.lat +
        "," +
        encodeURIComponent(name) +
        "&coordinate=gaode&callnative=1"
    : "https://api.map.baidu.com/marker?location=" +
        point.lat +
        "," +
        point.lng +
        "&title=" +
        encodeURIComponent(name) +
        "&content=" +
        encodeURIComponent(name) +
        "&coord_type=bd09ll&output=html";
}

export function openMapLink(url: string): void {
  if (!panoramaAddress(url)) return;
  if (process.env.TARO_ENV !== "weapp" && typeof window !== "undefined") {
    window.open(url, "_blank", "noopener,noreferrer");
  } else {
    void Taro.setClipboardData({ data: url });
  }
}
