export interface MapPoint {
  lng: number;
  lat: number;
}

export interface Place {
  name: string;
  city?: string | null;
  district?: string | null;
  address?: string | null;
  longitude?: number | null;
  latitude?: number | null;
  coordSystem?: string | null;
  source?: string;
  sourceUrl?: string | null;
  placeType?: string | null;
  positionPrecision?: string | null;
}

export interface PlaceSearch {
  items: Place[];
  status: "COMPLETE" | "PARTIAL" | "UNAVAILABLE";
  message: string;
  sources: { source: string; status: "OK" | "UNAVAILABLE" }[];
}

export function mapPoint(lng: unknown, lat: unknown): MapPoint | null {
  const coordinate = (v: unknown) => (typeof v === "number" || (typeof v === "string" && v.trim()) ? Number(v) : NaN);
  const x = coordinate(lng);
  const y = coordinate(lat);
  return Number.isFinite(x) && Math.abs(x) <= 180 && Number.isFinite(y) && Math.abs(y) <= 90 ? { lng: x, lat: y } : null;
}

export interface PlaceSearchState {
  state: "idle" | "loading" | "complete" | "partial" | "unavailable" | "error";
  items: Place[];
  message: string;
}

export const emptyPlaceSearch = (): PlaceSearchState => ({ state: "idle", items: [], message: "" });

export function createPlaceSearch(
  fetcher: (keyword: string, city: string) => Promise<PlaceSearch>,
  publish: (s: PlaceSearchState) => void
) {
  let generation = 0;
  return {
    clear() {
      ++generation;
      publish(emptyPlaceSearch());
    },
    async search(query: string, scope: string) {
      const keyword = query.trim();
      const city = scope.trim();
      const current = ++generation;
      if (!keyword || !city) {
        publish({ state: "error", items: [], message: city ? "请先输入小区名称。" : "请先填写搜索城市。" });
        return;
      }
      publish({ state: "loading", items: [], message: `正在搜索${city}的“${keyword}”…` });
      try {
        const result = await fetcher(keyword, city);
        if (current !== generation) return;
        const items = result.items || [];
        if (result.status === "COMPLETE") {
          publish({
            state: "complete",
            items,
            message: items.length ? "" : `在${city}未找到“${keyword}”。可以换个名称，也可以在地图上选点。`
          });
        } else {
          publish({
            state: result.status === "PARTIAL" ? "partial" : "unavailable",
            items,
            message: result.message || "部分地点来源暂时无法读取，请稍后重试。"
          });
        }
      } catch (error) {
        if (current !== generation) return;
        const reason = error instanceof Error ? error.message : "";
        publish({
          state: "error",
          items: [],
          message:
            reason && /[\u3400-\u9fff]/.test(reason) ? `小区搜索未完成。${reason}` : "小区搜索未完成。请检查网络后重试。"
        });
      }
    }
  };
}

export interface ProjectLocationDraft {
  projectName: string;
  city: string;
  district: string;
  address: string;
  salesOfficeAddress: string;
  latitude?: number;
  longitude?: number;
  coordSystem: string;
}

export interface PickedLocation {
  city: string;
  district?: string | null;
  address?: string | null;
  point?: MapPoint | null;
}

export function clearPickForChangedCity(draft: ProjectLocationDraft, picked?: PickedLocation): boolean {
  const cityName = (name: string) => name.trim().replace(/市$/, "");
  if (!picked || !draft.city.trim() || cityName(draft.city) === cityName(picked.city)) return false;
  if (picked.point && draft.longitude === picked.point.lng && draft.latitude === picked.point.lat) {
    draft.longitude = undefined;
    draft.latitude = undefined;
  }
  if (picked.district && draft.district === picked.district) draft.district = "";
  if (picked.address && draft.address === picked.address) draft.address = "";
  return true;
}

export function applyCommunity(draft: ProjectLocationDraft, place: Place, editing: boolean) {
  const previousDistrict = draft.district;
  const previousAddress = draft.address;
  if (place.name && (!editing || !draft.projectName)) draft.projectName = place.name;
  if (place.city) draft.city = place.city;
  if (place.district) draft.district = place.district;
  if (place.address) draft.address = place.address;
  const point = mapPoint(place.longitude, place.latitude);
  if (point && place.coordSystem) {
    draft.longitude = point.lng;
    draft.latitude = point.lat;
    draft.coordSystem = place.coordSystem;
  }
  return {
    city: draft.city,
    point: place.coordSystem ? point : null,
    district: previousDistrict === draft.district ? null : place.district,
    address: previousAddress === draft.address ? null : place.address
  };
}
