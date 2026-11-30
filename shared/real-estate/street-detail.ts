import type * as Leaflet from "leaflet";

export const placeStyles = {
  neighbourhood: { zoom: 13, rank: 1, color: "#71664e" },
  station:       { zoom: 14, rank: 2, color: "#426b9d" },
  school:        { zoom: 15, rank: 3, color: "#826444" },
  health:        { zoom: 15, rank: 3, color: "#a45456" },
  landmark:      { zoom: 15, rank: 3, color: "#4f795c" },
  stop:          { zoom: 16, rank: 4, color: "#54769c" },
  service:       { zoom: 17, rank: 5, color: "#926944" },
  building_name: { zoom: 18, rank: 3, color: "#6f6258" },
  address:       { zoom: 19, rank: 4, color: "#776a5f" },
};

export type PlaceKind = keyof typeof placeStyles;
type Place = [kind: PlaceKind, name: string, lng: number, lat: number];
type ShapeKind = "lane" | "building" | "path";
type Cell = Partial<Record<ShapeKind, string>> & { places?: Place[] };
export interface StreetDetail { tileZoom: number; extent: number; tiles: Record<string, Cell> }

export function placesInView(map: Leaflet.Map, data: StreetDetail) {
  const bounds = map.getBounds(), atZoom = data.tileZoom;
  const nw = map.project(bounds.getNorthWest(), atZoom).divideBy(256).floor();
  const se = map.project(bounds.getSouthEast(), atZoom).divideBy(256).floor();
  const places: Place[] = [];
  for (let x = nw.x; x <= se.x; x++) {
    for (let y = nw.y; y <= se.y; y++) {
      for (const place of data.tiles[x + "/" + y]?.places ?? []) {
        const [kind, , lng, lat] = place;
        if (placeStyles[kind]?.zoom <= map.getZoom() && bounds.contains([lat, lng])) places.push(place);
      }
    }
  }
  return places;
}

// Each subpath starts at a cell-relative coordinate, followed by signed X/Y deltas.
// The publishing script uses printable base-32 varints. Semicolons separate subpaths.
function unpackPath(packed: string, polygon: boolean) {
  const path = new Path2D();
  let index = 0;
  function readDelta() {
    let result = 0, shift = 0, byte: number;
    do {
      byte = packed.charCodeAt(index++) - 63;
      result |= (byte & 31) << shift;
      shift += 5;
    } while (byte >= 32);
    return (result >>> 1) ^ -(result & 1);
  }
  while (index < packed.length) {
    let x = readDelta(), y = readDelta();
    path.moveTo(x, y);
    while (index < packed.length && packed[index] !== ";") {
      x += readDelta(); y += readDelta();
      path.lineTo(x, y);
    }
    if (polygon) path.closePath();
    index++;
  }
  return path;
}

export function streetDetailLayer(L: typeof Leaflet, data: StreetDetail) {
  const paths = new Map<string, Partial<Record<ShapeKind, Path2D>>>();
  function createTile(coords: Leaflet.Coords) {
    const tile = document.createElement("canvas");
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    tile.width = tile.height = 256 * ratio;
    const factor = 2 ** (coords.z - data.tileZoom);
    const key = Math.floor(coords.x / factor) + "/" + Math.floor(coords.y / factor);
    const cell = data.tiles[key];
    const ctx = tile.getContext("2d");
    if (!cell || !ctx) return tile;

    // These paths are reused across all child tiles of one cell, including on zoom.
    const cached = paths.get(key) ?? {};
    paths.delete(key);
    paths.set(key, cached);
    if (paths.size > 96) paths.delete(paths.keys().next().value!);
    const scale = 256 * factor / data.extent;
    ctx.setTransform(scale * ratio, 0, 0, scale * ratio, -(coords.x % factor) * 256 * ratio, -(coords.y % factor) * 256 * ratio);
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    function shape(kind: ShapeKind) {
      if (!cell[kind]) return undefined;
      return cached[kind] ?? (cached[kind] = unpackPath(cell[kind]!, kind === "building"));
    }

    if (coords.z >= 17) {
      const buildings = shape("building");
      if (buildings) {
        ctx.fillStyle = "#ded8ce"; ctx.fill(buildings);
        ctx.lineWidth = 0.8 / scale; ctx.strokeStyle = "#b6aca0"; ctx.stroke(buildings);
      }
    }
    const lane = shape("lane");
    if (lane) {
      const width = Math.min(7, 1.4 + (coords.z - data.tileZoom) * 1.4);
      ctx.lineWidth = (width + 1.2) / scale; ctx.strokeStyle = "#d5cec3"; ctx.stroke(lane);
      ctx.lineWidth = width / scale; ctx.strokeStyle = "#fffdf9"; ctx.stroke(lane);
    }
    if (coords.z >= 18) {
      const footpath = shape("path");
      if (footpath) {
        ctx.lineWidth = 1.4 / scale; ctx.strokeStyle = "#b59c83";
        ctx.setLineDash([3 / scale, 2 / scale]); ctx.stroke(footpath);
      }
    }
    return tile;
  }
  class StreetGrid extends L.GridLayer {
    protected createTile(coords: Leaflet.Coords) { return createTile(coords); }
  }
  const layer = new StreetGrid({ pane: "referenceDetail", minZoom: data.tileZoom, maxZoom: 19, noWrap: true, keepBuffer: 1 });
  layer.on("remove", () => paths.clear());
  return layer;
}
