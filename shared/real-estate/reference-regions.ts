export const OSM_CREDIT = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>';

// WGS84 bounds from the published GeoJSON files, west/south/east/north.
export const referenceRegions = [
  { name: "秦皇岛", file: "qinhuangdao-base.json", bbox: [118.52810,39.32797,119.98655,40.65050] },
  { name: "北京", file: "beijing-base.json", bbox: [115.41550,39.44083,117.50951,41.06382] }
] as const;

export type ReferenceRegion = (typeof referenceRegions)[number];

export function coversView(region: ReferenceRegion, west: number, south: number, east: number, north: number) {
  const [left, bottom, right, top] = region.bbox;
  return west >= left && south >= bottom && east <= right && north <= top;
}

export function referenceForView(west: number, south: number, east: number, north: number, city: string) {
  const overlaps = referenceRegions.filter(({bbox}) =>
    west <= bbox[2] && east >= bbox[0] && south <= bbox[3] && north >= bbox[1]);
  return overlaps.find(region => city.replace(/市$/, "") === region.name) ??
    overlaps.find(({bbox}) => {
      const x=(west+east)/2, y=(south+north)/2;
      return x >= bbox[0] && x <= bbox[2] && y >= bbox[1] && y <= bbox[3];
    });
}
