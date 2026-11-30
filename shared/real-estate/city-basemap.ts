import type * as Leaflet from "leaflet";
import { cityReferenceLayer, mapEntryProgress, noReference, type ReferenceLoad } from "./regional-reference";
import { coversView, referenceForView } from "./reference-regions";

type Policy = "prefer-city" | "prefer-provider" | "provider-only";
export interface BasemapStatus {
  progress?: {label: string; percent?: number};
  warning?: string;
}
export const initialBasemapStatus: BasemapStatus = {progress:{label:"正在加载地图"}};

export function cityBasemap(L: typeof Leaflet, map: Leaflet.Map, url: string, display: (status: BasemapStatus) => void) {
  let policy: Policy = "provider-only", city = "", covers = false;
  let local = noReference, onlineReady = false, onlineIssue = "", disposed = false;
  let makeLayers: (() => Leaflet.TileLayer[]) | undefined;
  let layers: Leaflet.TileLayer[] = [], attached = false;
  let retryOnlineAfter = 0;
  let slow: ReturnType<typeof setTimeout> | undefined;
  const reference = cityReferenceLayer(L, map, url, (state: ReferenceLoad) => {
    local = state;
    updateRaster();
    publish();
  });

  function publish() {
    if (disposed) return;
    if (policy === "prefer-city" && covers && local.phase === "ready") {
      display({});
    } else if (policy === "prefer-city" && covers && (local.phase === "download" || local.phase === "draw")) {
      display({progress:mapEntryProgress(local, onlineReady, !!onlineIssue)});
    } else if (attached && onlineIssue && !["download", "draw"].includes(local.phase)) {
      const warning = local.phase === "error" ? local.name + "城市底图读取失败，" + onlineIssue : onlineIssue;
      display({warning});
    } else if (attached && onlineReady) {
      display({});
    } else if (attached && local.phase === "error") {
      display({progress:{label:"正在加载在线底图"}});
    } else {
      display({progress:mapEntryProgress(local, onlineReady, !!onlineIssue)});
    }
  }

  function detachRaster() {
    clearTimeout(slow);
    attached = false;
    for (const layer of layers) { layer.remove(); layer.off(); }
    layers = [];
    onlineReady = false;
    onlineIssue = "";
  }

  function updateRaster() {
    if (disposed || !makeLayers) return;
    const useRaster = policy !== "prefer-city" || !covers || local.phase !== "ready" || Date.now() >= retryOnlineAfter;
    if (useRaster === attached) return;
    if (useRaster) {
      attached = true;
      layers = makeLayers();
      watchRaster(layers[0]);
      for (const layer of layers) layer.addTo(map);
    } else {
      detachRaster();
    }
  }

  function sync(selectedCity = city, retry = false) {
    if (retry || city !== selectedCity) retryOnlineAfter = 0;
    city = selectedCity;
    if (disposed || !makeLayers || map.getZoom() === undefined) return;
    const bounds = map.getBounds();
    const args = [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()] as const;
    const region = policy === "provider-only" ? undefined : referenceForView(...args, city);
    covers = !!region && coversView(region, ...args);
    if (retry) detachRaster();
    void reference.sync(city, policy !== "provider-only", retry);
    updateRaster();
    publish();
  }

  function watchRaster(base: Leaflet.TileLayer) {
    let successes = 0, failures = 0;
    function unavailable() {
      if (policy !== "prefer-city" || successes) return;
      retryOnlineAfter = Date.now() + 60000;
      // Leaflet finishes its load callback before a failed optional layer is removed.
      queueMicrotask(() => { if (layers[0] === base) { updateRaster(); publish(); } });
    }
    base.on("loading", () => {
      if (!attached) return;
      successes = 0; failures = 0; onlineIssue = "";
      clearTimeout(slow);
      slow = setTimeout(() => { onlineIssue = "在线底图响应较慢"; publish(); }, 15000);
      publish();
    });
    base.on("tileload", () => { if (attached) successes++; });
    base.on("tileerror", () => { if (attached) failures++; });
    base.on("load", () => {
      if (!attached) return;
      clearTimeout(slow);
      onlineReady = successes > 0;
      onlineIssue = failures ? (successes ? "部分在线底图未加载" : "在线底图未加载") : "";
      if (onlineReady) retryOnlineAfter = 0;
      else if (failures) unavailable();
      publish();
    });
  }

  function configure(create: typeof makeLayers, nextPolicy: Policy, selectedCity: string) {
    detachRaster();
    retryOnlineAfter = 0;
    makeLayers = create;
    policy = nextPolicy;
    if (create) sync(selectedCity);
    else reference.clear();
  }

  function dispose() {
    disposed = true;
    detachRaster();
    reference.clear();
  }
  return {configure, sync, dispose};
}
