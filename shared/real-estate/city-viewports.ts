import data from "./city-centres.json";

/** Camera positions are independent of the coordinates on each project record. */
export const CITY_OVERVIEW_ZOOM = 12;
export const CITY_CENTER_ATTRIBUTION = "GeoNames · CC BY 4.0";
export const CITY_CENTER_LICENSE = "https://creativecommons.org/licenses/by/4.0/";

type CityRow = [number, string, string, number, number, number, number, number, number, string[]];
const rows = data.cities as CityRow[];
const names = new Map<string, CityRow[]>();
const provinceNames = new Map<string, Set<string>>();
const rank = ["PPLC", "PPLA", "PPLA2", "PPLA3", "PPL", "ADM2", "ADM3"];

const tidy = (name: string) => name.trim().replace(/\s+/g, "");
const cityName = (name: string) => name.replace(/市$/, "");
for (const row of rows) {
  const keys = new Set(row[9].map(tidy).map(cityName));
  for (const key of keys) {
    const matches = names.get(key) ?? [];
    matches.push(row);
    names.set(key, matches);
  }
}
for (const [code, aliases] of Object.entries(data.provinces)) {
  for (const alias of aliases) {
    const areas = provinceNames.get(alias) ?? new Set<string>();
    areas.add(code);
    provinceNames.set(alias, areas);
  }
}
const provinces = [...provinceNames.keys()].sort((a,b) => b.length-a.length);

export interface CityViewportCenter {
  lng: number;
  lat: number;
  geonameId: number;
  sourceUrl: string;
  featureCode: string;
}

interface ViewPoint { lng: number; lat: number }

/** Bounds for a city overview; keep the city centre between its furthest project anchors. */
export function cityOverviewBounds(center: ViewPoint | null, points: readonly ViewPoint[]): [ViewPoint,ViewPoint] | null {
  if (!points.length) return null;
  let west = points[0].lng, east = west, south = points[0].lat, north = south;
  for (const point of points) {
    west=Math.min(west,point.lng); east=Math.max(east,point.lng);
    south=Math.min(south,point.lat); north=Math.max(north,point.lat);
  }
  if (center) {
    const x=Math.max(Math.abs(west-center.lng),Math.abs(east-center.lng));
    const y=Math.max(Math.abs(south-center.lat),Math.abs(north-center.lat));
    west=Math.max(-180,center.lng-x); east=Math.min(180,center.lng+x);
    south=Math.max(-85,center.lat-y); north=Math.min(85,center.lat+y);
  }
  if (east===west && north===south) return null;
  return [{lng:west,lat:south},{lng:east,lat:north}];
}

export function cityViewportCenter(city: string, system = "WGS84"): CityViewportCenter | null {
  const text = tidy(city);
  let found = names.get(cityName(text));
  if (!found?.length) {
    const prefix = provinces.find(p => text.startsWith(p) && text.length > p.length);
    if (prefix) found = names.get(cityName(text.slice(prefix.length)))?.filter(row => provinceNames.get(prefix)?.has(row[1]));
  }
  if (!found?.length) return null;
  const exact = found.filter(row => row[9].includes(text));
  const candidates = exact.length ? exact : found;
  const row = [...candidates].sort((a,b) => rank.indexOf(a[2])-rank.indexOf(b[2]) || a[0]-b[0])[0];
  // Some places share the same name. A province qualifier can disambiguate them.
  // A city-seat and an administrative point within 15 km describe the same urban viewport.
  if (candidates.some(other => row[1] !== other[1] || Math.hypot(
    (other[3]-row[3]) * Math.cos(row[4]*Math.PI/180), other[4]-row[4]
  ) * 111.32 > 15)) return null;
  const axis = system.toUpperCase();
  if (!["WGS84","CGCS2000","GCJ02","BD09"].includes(axis)) return null;
  const offset = axis === "BD09" ? 7 : axis === "GCJ02" ? 5 : 3;
  return {
    lng: row[offset] as number, lat: row[offset+1] as number, geonameId: row[0],
    sourceUrl: "https://www.geonames.org/"+row[0]+"/", featureCode: row[2],
  };
}
