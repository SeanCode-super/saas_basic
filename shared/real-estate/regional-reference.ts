import type * as Leaflet from "leaflet";
import type { FeatureCollection, LineString, MultiLineString, Point, Position } from "geojson";
import { OSM_CREDIT, referenceForView } from "./reference-regions";
import { placesInView, placeStyles, streetDetailLayer, type PlaceKind, type StreetDetail } from "./street-detail";

interface MapLabel {
  name: string; kind: string; points: Position[]; priority: number; minZoom: number;
  place?: PlaceKind;
  road?: { lines: Position[][]; bounds: Leaflet.LatLngBounds };
}
type Row = { kind: string; name?: string };

export type ReferenceLoad = { phase: "none" | "download" | "draw" | "ready" | "error"; name: string; percent?: number };
export const noReference: ReferenceLoad = { phase: "none", name: "" };

export function mapEntryProgress(reference: ReferenceLoad, onlineReady: boolean, onlineIssue: boolean) {
  if (reference.phase === "download") return {label:"正在下载" + reference.name + "底图", percent:reference.percent};
  if (reference.phase === "draw") return {label:"正在绘制" + reference.name + "地图", percent:undefined};
  if (reference.phase === "none" && !onlineReady && !onlineIssue) return {label:"正在加载地图", percent:undefined};
  return undefined;
}
type DownloadProgress = (percent?: number) => void;
interface GeographySource {
  data: Promise<FeatureCollection>;
  downloaded: boolean;
  percent?: number;
  listeners: Set<DownloadProgress>;
}
const sources = new Map<string, GeographySource>();

function readGeography(url: string) {
  const loaded = sources.get(url);
  if (loaded) return loaded;
  const listeners = new Set<DownloadProgress>();
  const data = new Promise<FeatureCollection>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let timeout: ReturnType<typeof setTimeout>;
    function armTimeout() {
      clearTimeout(timeout);
      timeout = setTimeout(() => xhr.abort(), 30000);
    }
    xhr.open("GET", url);
    xhr.onprogress = event => {
      armTimeout();
      if (xhr.status && xhr.status !== 200) return;
      const source = sources.get(url);
      if (!source) return;
      const percent = event.lengthComputable && event.total > 0
        ? Math.min(100, Math.floor(event.loaded * 100 / event.total)) : undefined;
      if (percent === source.percent) return;
      source.percent = percent;
      for (const notify of listeners) notify(percent);
    };
    xhr.onload = () => {
      try {
        if (xhr.status && xhr.status !== 200) throw new Error("城市参考图暂不可用");
        const geo = JSON.parse(xhr.responseText);
        if (geo.type !== "FeatureCollection" || geo.coordinateSystem !== "WGS84" || !geo.features?.length)
          throw new Error("城市参考图格式错误");
        resolve(geo);
      } catch (error) { reject(error); }
    };
    xhr.onerror = () => reject(new Error("城市参考图读取失败"));
    xhr.onabort = () => reject(new Error("城市参考图读取中断"));
    xhr.onloadend = () => clearTimeout(timeout);
    armTimeout();
    xhr.send();
  }).then(geo => {
    source.downloaded = true;
    return geo;
  }).catch(error => { sources.delete(url); throw error; });
  const source: GeographySource = {data, listeners, downloaded:false};
  sources.set(url, source);
  return source;
}

const style: Record<string, Leaflet.PathOptions> = {
  sea: {fillColor:"#c9e1e8",stroke:false}, water: {fillColor:"#bcdce4",stroke:false},
  park: {fillColor:"#cfdfc7",stroke:false}, coast: {color:"#9cbfc5",weight:1.25},
  river: {color:"#a8ccd7",weight:2.2}, rail: {color:"#adacaa",weight:1.2,dashArray:"4 3"},
  motorway: {color:"#d5ab77",weight:3.5}, trunk: {color:"#d5ae7c",weight:3},
  primary:{color:"#d7bc97",weight:2.5}, secondary:{color:"#c6bdb0",weight:1.5},
  street:{color:"#d7d2c9",weight:1.2}, tertiary:{color:"#d9d1c6",weight:1.0}, district:{color:"#c8bdb9",weight:1,dashArray:"5 5"},
};
const order = ["sea","water","park","district","coast","river","rail","street","tertiary","secondary","primary","trunk","motorway"];

const geometryZoom: Record<string, number> = {
  sea: 0, coast: 0, water: 0, district: 0, river: 8, motorway: 7, trunk: 9,
  park: 10, primary: 11, rail: 11, secondary: 12, tertiary: 14, street: 15,
};
const roadLabelZoom: Record<string, number> = {motorway:10, trunk:11, primary:12, secondary:13, tertiary:14, street:15};

function visibleRoadMidpoint(L: typeof Leaflet, lines: Position[][], box: Leaflet.Bounds) {
  let longest = 0, midpoint: Position | undefined;
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) {
      const [ax,ay] = line[i-1], [bx,by] = line[i];
      const clipped = L.LineUtil.clipSegment(L.point(ax,ay), L.point(bx,by), box);
      if (!clipped) continue;
      const [a,b] = clipped, length = a.distanceTo(b);
      if (length > longest) { longest = length; midpoint = [(a.x+b.x)/2, (a.y+b.y)/2]; }
    }
  }
  return midpoint;
}

function regionalReference(L: typeof Leaflet, map: Leaflet.Map, source: FeatureCollection & {streetDetail?: StreetDetail}) {
  const renderer = L.canvas({ pane:"referenceGeography", padding:0.1 });
  const bands = new Map<number, Leaflet.GeoJSON>();
  const labels: MapLabel[] = [];
  const features = [...source.features].sort((a,b) => order.indexOf(a.properties?.kind) - order.indexOf(b.properties?.kind));
  for (const feature of features) {
    const {kind, name} = feature.properties as Row;
    if (kind === "district_label") {
      if (name) labels.push({name, kind, points:[(feature.geometry as Point).coordinates], priority:0, minZoom:8});
      continue;
    }
    const minZoom = geometryZoom[kind];
    if (minZoom === undefined) continue;
    let band = bands.get(minZoom);
    if (!band) {
      band = L.geoJSON(undefined, {pane:"referenceGeography", interactive:false,
        style: row => ({fillOpacity:1, opacity:1, interactive:false, renderer, ...style[row?.properties?.kind]})});
      bands.set(minZoom, band);
    }
    band.addData(feature);
    if (name && roadLabelZoom[kind]) {
      const geom = feature.geometry as LineString | MultiLineString;
      const lines = geom.type === "LineString" ? [geom.coordinates] : geom.coordinates;
      const points = lines.flatMap(line => line.filter((_,i) => i % Math.max(1,Math.floor(line.length/20)) === 0));
      const priority = kind === "street" ? 5 : kind === "tertiary" ? 4 : 2;
      const bounds = L.latLngBounds([]);
      for (const line of lines) for (const [lng,lat] of line) bounds.extend([lat,lng]);
      labels.push({name, kind, points, road:{lines, bounds}, priority, minZoom:roadLabelZoom[kind]});
    }
  }

  const names = L.layerGroup();
  const layer = L.layerGroup([renderer, names]);
  layer.options.attribution = OSM_CREDIT;
  if (source.streetDetail) layer.addLayer(streetDetailLayer(L, source.streetDetail));
  const measure = document.createElement("canvas").getContext("2d");
  if (measure) measure.font = "12px system-ui, sans-serif";
  let lastViewport = "", lastZoom = -1;

  function redraw() {
    if (!map.hasLayer(layer)) return;
    const bounds = map.getBounds(), zoom = map.getZoom(), size = map.getSize();
    const viewport = bounds.toBBoxString() + "/" + zoom + "/" + size.toString();
    if (lastViewport === viewport) return;
    lastViewport = viewport;
    if (zoom !== lastZoom) {
      for (const [level, band] of bands) {
        if (zoom >= level && !layer.hasLayer(band)) layer.addLayer(band);
        if (zoom < level && layer.hasLayer(band)) layer.removeLayer(band);
        if (zoom >= level && (zoom >= 15 || lastZoom >= 15)) band.setStyle(feature => {
          const kind = feature?.properties?.kind;
          const base = style[kind];
          return roadLabelZoom[kind] ? {weight:(base.weight ?? 1) * (1 + Math.max(0,zoom-14) * 0.65)} : base;
        });
      }
      lastZoom = zoom;
    }
    names.clearLayers();
    const visible = labels.filter(label => label.minZoom <= zoom && (label.kind !== "district_label" || zoom < 15) &&
      (!label.road || bounds.intersects(label.road.bounds)));
    if (zoom >= 13 && source.streetDetail) {
      for (const [kind, name, lng, lat] of placesInView(map, source.streetDetail)) {
        visible.push({name, kind, place:kind, points:[[lng, lat]], priority:placeStyles[kind].rank, minZoom:placeStyles[kind].zoom});
      }
    }
    visible.sort((a,b) => a.priority - b.priority || b.minZoom - a.minZoom || a.name.localeCompare(b.name,"zh-CN"));
    const occupied: {left:number; top:number; right:number; bottom:number}[] = [];
    const displayed = new Set<string>();
    const gapX = zoom <= 12 ? 50 : zoom <= 14 ? 22 : 8;
    const gapY = zoom <= 12 ? 22 : zoom <= 14 ? 10 : 3;
    const box = L.bounds([bounds.getWest(),bounds.getSouth()], [bounds.getEast(),bounds.getNorth()]);
    for (const label of visible) {
      if (displayed.has(label.name)) continue;
      const width = Math.min(126, Math.ceil(measure?.measureText(label.name).width ?? label.name.length * 12)) + 6;
      function fits([lng,lat]: Position) {
        if (!bounds.contains([lat,lng])) return false;
        const px = map.latLngToContainerPoint([lat,lng]);
        const left = label.place ? px.x - 3 : px.x - width / 2;
        const right = left + width + (label.place ? 10 : 0);
        const top = px.y - 10, bottom = px.y + 10;
        if (left < 2 || right > size.x - 2 || top < 2 || bottom > size.y - 2 ||
          occupied.some(box => left < box.right + gapX && right > box.left - gapX && top < box.bottom + gapY && bottom > box.top - gapY)) return false;
        occupied.push({left, right, top, bottom});
        return true;
      }
      let candidate = label.points.find(fits);
      if (!candidate && label.road && zoom >= 15) {
        const midpoint = visibleRoadMidpoint(L, label.road.lines, box);
        if (midpoint && fits(midpoint)) candidate = midpoint;
      }
      if (!candidate) continue;
      const [lng,lat] = candidate;
      displayed.add(label.name);
      const text = document.createElement("span");
      text.textContent = label.name;
      const icon = L.divIcon({html:text, className:"reference-label reference-" + label.kind + (label.place ? " reference-place" : ""),
        iconSize:label.place ? [6,6] : [132,18], iconAnchor:label.place ? [3,3] : [66,9]});
      const marker = L.marker([lat,lng],{icon,interactive:false,keyboard:false,pane:"referenceNames"}).addTo(names);
      if (label.place) marker.getElement()?.style.setProperty("--reference-ink", placeStyles[label.place].color);
    }
  }
  layer.on("add",redraw);
  return {layer,redraw};
}

const nextPaint = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));

export function cityReferenceLayer(L: typeof Leaflet, map: Leaflet.Map, base: string, display: (state: ReferenceLoad) => void) {
  for (const [index, pane] of ["referenceGeography", "referenceDetail", "referenceNames"].entries()) {
    const element = map.getPane(pane) ?? map.createPane(pane);
    element.style.zIndex = String(170 + index * 5);
    element.style.pointerEvents = "none";
  }
  let current: ReturnType<typeof regionalReference> | undefined;
  let requested = "", epoch = 0, failed = false;
  let unsubscribe: (() => void) | undefined;
  function clear() {
    epoch++;
    unsubscribe?.();
    unsubscribe = undefined;
    if (current) map.removeLayer(current.layer);
    current = undefined; requested = ""; failed = false;
    display(noReference);
  }
  async function sync(city = "", enabled = true, retry = false) {
    const bounds = map.getBounds();
    const region = enabled && referenceForView(bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth(), city);
    if (!region) { if (requested) clear(); return; }
    if (region.file === requested && !(retry && failed)) { current?.redraw(); return; }
    clear();
    requested = region.file;
    const token = epoch;
    const source = readGeography(new URL(region.file, base).href);
    const progress: DownloadProgress = percent => {
      if (epoch === token) display({phase:"download", name:region.name, percent});
    };
    if (!source.downloaded) {
      source.listeners.add(progress);
      unsubscribe = () => source.listeners.delete(progress);
      progress(source.percent);
    }
    try {
      const data = await source.data;
      if (epoch !== token) return;
      display({phase:"draw", name:region.name});
      await nextPaint();
      if (epoch !== token) return;
      current = regionalReference(L, map, data);
      current.layer.addTo(map);
      await nextPaint();
      if (epoch === token) display({phase:"ready", name:region.name});
    } catch {
      if (epoch === token) {
        current?.layer.remove();
        current = undefined;
        failed = true;
        display({phase:"error", name:region.name});
      }
    } finally {
      source.listeners.delete(progress);
    }
  }
  return { sync, clear };
}
