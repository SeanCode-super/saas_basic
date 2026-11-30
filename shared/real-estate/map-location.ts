export const DEFAULT_PROJECT_CITY = "秦皇岛市";
export const DEFAULT_MAP_ZOOM = 13;

// City viewport only. A project acquires coordinates when the user selects a place or a point.
// WGS84: GeoNames, https://www.geonames.org/1797595/qinhuangdao.html (CC BY 4.0).
// The other two centres are the same point converted by the server's GeoCoordConverter.
export const DEFAULT_MAP_CENTER = { lng: 119.58936, lat: 39.94104 } as const;
const gcjCenter = { lng: 119.5951402, lat: 39.9421497 } as const;
const bdCenter = { lng: 119.601709, lat: 39.9478928 } as const;

export function defaultMapCenter(coordSystem = "WGS84") {
  if (coordSystem === "GCJ02") return gcjCenter;
  if (coordSystem === "BD09") return bdCenter;
  return DEFAULT_MAP_CENTER;
}
