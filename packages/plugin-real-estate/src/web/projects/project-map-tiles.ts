import type * as Leaflet from "leaflet";
import type { ReTenantMapConfig } from "../../api/real-estate";
import type { cityBasemap } from "../../../../../shared/real-estate/city-basemap";
import { OSM_CREDIT } from "../../../../../shared/real-estate/reference-regions";

export { OSM_CREDIT };

export function cityBaseProvider(config: ReTenantMapConfig) {
  if (config.mapProvider === "TIANDITU" && !config.mapApiKey?.trim()) return "OSM";
  return config.mapProvider;
}

export function projectTileLayers(L: typeof Leaflet, config: ReTenantMapConfig, satellite: boolean) {
  const provider = cityBaseProvider(config);
  const tk = encodeURIComponent(config.mapApiKey?.trim() ?? "");
  if (provider === "TIANDITU") {
    const options = { subdomains: ["0", "1", "2", "3", "4", "5", "6", "7"], maxZoom: 18 };
    const layer = (code: string, credit: string) =>
      L.tileLayer("https://t{s}.tianditu.gov.cn/DataServer?T=" + code + "&x={x}&y={y}&l={z}&tk=" + tk, {
        ...options,
        attribution: credit
      });
    return [layer(satellite ? "img_w" : "vec_w", "国家天地图"), layer(satellite ? "cia_w" : "cva_w", "")];
  }
  if (provider === "AMAP") {
    return [
      L.tileLayer(
        "https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=" +
          (satellite ? "6" : "7") +
          "&x={x}&y={y}&z={z}",
        { subdomains: ["1", "2", "3", "4"], maxZoom: 18, attribution: "高德地图" }
      )
    ];
  }
  if (provider === "BAIDU") return [];
  return [
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: OSM_CREDIT
    })
  ];
}

export function configureProjectBasemap(
  basemap: ReturnType<typeof cityBasemap>,
  L: typeof Leaflet,
  config: ReTenantMapConfig,
  satellite: boolean,
  city: string
) {
  const provider = cityBaseProvider(config);
  const policy =
    provider === "OSM"
      ? "prefer-city"
      : provider === "TIANDITU" && !satellite
        ? "prefer-provider"
        : "provider-only";
  basemap.configure(provider === "BAIDU" ? undefined : () => projectTileLayers(L, config, satellite), policy, city);
}
