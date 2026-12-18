import { DEFAULT_PROJECT_CITY } from "../../../shared/real-estate/map-location";
import type { MapPoint } from "./re-project-location";
import { mapPoint } from "./re-project-location";

export interface MapReturnState {
  city: string;
  keyword: string;
  focusId?: number;
  view?: MapPoint & { zoom: number };
  listOpen: boolean;
  preview?: MapProjectPreview;
}

export type MapProjectTab = "list" | "inventory" | "materials" | "nearby";

export interface MapProjectPreview {
  tab: MapProjectTab;
  building: string;
  roomKeyword: string;
  saleableOnly: boolean;
  roomId?: number;
  poiId?: number;
}

export function freshProjectPreview(): MapProjectPreview {
  return { tab: "list", building: "", roomKeyword: "", saleableOnly: true };
}

export function mapRouteText(value: unknown, encoded = false): string {
  const text = value == null ? "" : String(value);
  if (!encoded) return text;
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

export function readMapReturn(params?: Record<string, unknown>, encoded = false): MapReturnState {
  const city = mapRouteText(params?.mapCity ?? params?.city, encoded).trim().slice(0, 64) || DEFAULT_PROJECT_CITY;
  const legacyMap = params?.page === "map";
  const focus = Number(params?.mapFocus ?? params?.pin ?? (legacyMap ? params?.recordId : undefined));
  const zoom = Number(params?.mapZoom);
  const point = mapPoint(params?.mapLng, params?.mapLat);
  const tab = params?.mapTab || (legacyMap && focus > 0 ? "nearby" : undefined);
  const room = Number(params?.mapRoom);
  const poi = Number(params?.mapPoi);
  const preview =
    tab === "list" || tab === "inventory" || tab === "materials" || tab === "nearby"
      ? ({
          tab,
          building: mapRouteText(params?.mapBuilding, encoded).trim().slice(0, 100),
          roomKeyword: mapRouteText(params?.mapRoomSearch, encoded).trim().slice(0, 120),
          saleableOnly: params?.mapSales !== "all",
          ...(Number.isSafeInteger(poi) && poi > 0 ? { poiId: poi } : {}),
          ...(Number.isSafeInteger(room) && room > 0 ? { roomId: room } : {})
        } as MapProjectPreview)
      : undefined;
  return {
    city,
    keyword: mapRouteText(params?.mapSearch, encoded).trim().slice(0, 120),
    focusId: Number.isSafeInteger(focus) && focus > 0 ? focus : undefined,
    view: point && Number.isInteger(zoom) && zoom >= 2 && zoom <= 19 ? { ...point, zoom } : undefined,
    listOpen: params?.mapPanel !== "closed",
    ...(preview ? { preview } : {})
  };
}

export function mapReturnQuery(state: MapReturnState): string {
  const values: Record<string, string | number> = {
    mapCity: state.city,
    mapPanel: state.listOpen ? "open" : "closed"
  };
  if (state.keyword) values.mapSearch = state.keyword;
  if (state.focusId) values.mapFocus = state.focusId;
  if (state.preview) {
    const p = state.preview;
    values.mapTab = p.tab;
    if (p.building) values.mapBuilding = p.building;
    if (p.roomKeyword) values.mapRoomSearch = p.roomKeyword;
    if (!p.saleableOnly) values.mapSales = "all";
    if (p.roomId) values.mapRoom = p.roomId;
    if (p.poiId) values.mapPoi = p.poiId;
  }
  if (state.view) {
    values.mapLat = state.view.lat;
    values.mapLng = state.view.lng;
    values.mapZoom = state.view.zoom;
  }
  return Object.entries(values)
    .map(([key, value]) => key + "=" + encodeURIComponent(value))
    .join("&");
}

export function isCityMapEntry(params?: Record<string, unknown>): boolean {
  const page = String(params?.page || "map");
  return (
    (!params?.domain || params.domain === "projects") &&
    (page === "map" || (page === "list" && !params?.recordId && params?.view !== "archive" && params?.intent !== "create"))
  );
}
