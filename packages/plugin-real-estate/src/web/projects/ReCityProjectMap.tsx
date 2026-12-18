import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState
} from "react";
import type * as Leaflet from "leaflet";
import type { ReProjectPoiRow, ReTenantMapConfig } from "../../api/real-estate";
import { cityKey, type ProjectDirectoryItem } from "../../../../../shared/real-estate/project-directory";
import { DEFAULT_PROJECT_CITY } from "../../../../../shared/real-estate/map-location";
import {
  CITY_CENTER_LICENSE,
  CITY_OVERVIEW_ZOOM,
  cityOverviewBounds,
  cityViewportCenter
} from "../../../../../shared/real-estate/city-viewports";
import { mapPosition, type MapPick, type MapSystem } from "../../../../../shared/real-estate/project-nearby";
import { cityBasemap, initialBasemapStatus, type BasemapStatus } from "../../../../../shared/real-estate/city-basemap";
import "../../../../../shared/real-estate/reference-labels.css";
import "./real-estate-map.css";
import { cityBaseProvider, configureProjectBasemap } from "./project-map-tiles";
import { ReNearbyMapPoints } from "./ReNearbyMapPoints";
import { ReCityProjectLabels, type ProjectPixel } from "./ReCityProjectLabels";
import { ReBaiduBaseMap, type BaiduMapPoint, type ReBaiduBaseMapHandle } from "./ReBaiduBaseMap";
import { ReMapLoadStatus } from "./ReMapLoadStatus";

export interface ReCityProjectMapProps {
  items: ProjectDirectoryItem[];
  city: string;
  config: ReTenantMapConfig;
  selectedId?: number | null;
  nearby?: boolean;
  pois?: ReProjectPoiRow[];
  poiId?: number;
  picking?: boolean;
  onSelect: (id: number) => void;
  onSelectPoi?: (id: number) => void;
  onPickNearby?: (value: MapPick) => void;
}

export interface ReCityProjectMapHandle {
  focusProject: (id: number) => boolean;
  resetView: () => void;
  focusNearby: () => boolean;
  focusPoi: (id: number) => void;
}

export const ReCityProjectMap = forwardRef<ReCityProjectMapHandle, ReCityProjectMapProps>(function ReCityProjectMap(
  props,
  ref
) {
  const { items, city: rawCity, config: rawConfig, selectedId, nearby, pois, poiId, picking, onSelect, onSelectPoi, onPickNearby } = props;

  const rootRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const baiduRef = useRef<ReBaiduBaseMapHandle>(null);

  const [positions, setPositions] = useState<ProjectPixel[]>([]);
  const [poiPixels, setPoiPixels] = useState<{ id: number; x: number; y: number }[]>([]);
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
  const [useOpenMap, setUseOpenMap] = useState(false);
  const [satellite, setSatellite] = useState(false);
  const [baiduIssue, setBaiduIssue] = useState("");
  const [baseStatus, setBaseStatus] = useState<BasemapStatus>(initialBasemapStatus);
  const [zoomLevel, setZoomLevel] = useState(CITY_OVERVIEW_ZOOM);
  const [baiduReady, setBaiduReady] = useState(false);

  const effectiveConfig = useMemo<ReTenantMapConfig>(
    () => (useOpenMap ? { mapProvider: "OSM" } : rawConfig),
    [useOpenMap, rawConfig]
  );
  const provider = useMemo(() => cityBaseProvider(effectiveConfig), [effectiveConfig]);
  const system = useMemo<MapSystem>(
    () => (provider === "AMAP" ? "GCJ02" : provider === "BAIDU" ? "BD09" : "WGS84"),
    [provider]
  );
  const city = useMemo(() => cityKey(rawCity || ""), [rawCity]);
  const cityCenter = useMemo(
    () => cityViewportCenter(rawCity || DEFAULT_PROJECT_CITY, system),
    [rawCity, system]
  );
  const local = useMemo(
    () => items.filter((p) => !city || city === "全部" || cityKey(p.city || "") === city),
    [items, city]
  );

  const points = useMemo(
    () =>
      local.flatMap((item) => {
        const p = mapPosition(item, system);
        return p ? [{ id: String(item.projectId), projectId: item.projectId, label: item.projectName, ...p }] : [];
      }),
    [local, system]
  );

  const nearbyRows = useMemo(
    () => (nearby ? (pois || []).filter((p) => p.projectId === selectedId) : []),
    [nearby, pois, selectedId]
  );

  const poiPoints = useMemo(
    () =>
      nearbyRows.flatMap((row) => {
        const position = mapPosition(row, system);
        return position ? [{ id: `poi-${row.id}`, poiId: row.id, label: row.poiName, ...position }] : [];
      }),
    [nearbyRows, system]
  );

  const visibleProjects = useMemo(
    () => (nearby ? positions.filter((point) => point.projectId === selectedId) : positions),
    [nearby, positions, selectedId]
  );
  const originPixel = useMemo(
    () => positions.find((point) => point.projectId === selectedId),
    [positions, selectedId]
  );
  const bdPoints = useMemo<BaiduMapPoint[]>(() => [...points, ...poiPoints], [points, poiPoints]);

  const progress =
    provider === "BAIDU"
      ? !baiduReady && !baiduIssue
        ? initialBasemapStatus.progress
        : undefined
      : baseStatus.progress;
  const warning = provider === "BAIDU" ? baiduIssue : baseStatus.warning;
  const maxZoom = provider === "OSM" || provider === "BAIDU" ? 19 : 18;
  const controlsReady = provider !== "BAIDU" || baiduReady;
  const canZoomIn = controlsReady && zoomLevel < maxZoom;
  const canZoomOut = controlsReady && zoomLevel > 3;

  // Mutable runtime refs to keep Leaflet callbacks & imperative methods always up to date
  const leafletRef = useRef<typeof Leaflet | undefined>(undefined);
  const mapRef = useRef<Leaflet.Map | undefined>(undefined);
  const basemapRef = useRef<ReturnType<typeof cityBasemap> | undefined>(undefined);
  const repaintRef = useRef(0);
  const aliveRef = useRef(true);
  const expectInitialFitRef = useRef(true);
  const touchedRef = useRef(false);
  const creditRef = useRef("");
  const sizeRef = useRef({ width: 0, height: 0 });

  const stateRef = useRef({
    provider,
    system,
    city,
    cityCenter,
    points,
    poiPoints,
    effectiveConfig,
    rawConfig,
    satellite,
    maxZoom,
    zoomLevel,
    selectedId,
    nearby,
    picking,
    onSelect,
    onPickNearby
  });
  stateRef.current = {
    provider,
    system,
    city,
    cityCenter,
    points,
    poiPoints,
    effectiveConfig,
    rawConfig,
    satellite,
    maxZoom,
    zoomLevel,
    selectedId,
    nearby,
    picking,
    onSelect,
    onPickNearby
  };

  const project = useCallback(() => {
    if (!aliveRef.current || !mapRef.current || stateRef.current.provider === "BAIDU" || repaintRef.current) return;
    repaintRef.current = requestAnimationFrame(() => {
      repaintRef.current = 0;
      const map = mapRef.current;
      if (!map || !aliveRef.current) return;
      setZoomLevel(map.getZoom());
      const visible: ProjectPixel[] = [];
      const viewport = map.getBounds();
      for (const p of stateRef.current.points) {
        if (!viewport.contains([p.lat, p.lng])) continue;
        const q = map.latLngToContainerPoint([p.lat, p.lng]);
        visible.push({ projectId: p.projectId, x: q.x, y: q.y });
      }
      setPositions(visible);
      setPoiPixels(
        stateRef.current.poiPoints.flatMap((p) => {
          if (!viewport.contains([p.lat, p.lng])) return [];
          const pixel = map.latLngToContainerPoint([p.lat, p.lng]);
          return [{ id: p.poiId, x: pixel.x, y: pixel.y }];
        })
      );
    });
  }, []);

  const syncViewportSize = useCallback(() => {
    const root = rootRef.current;
    if (!root) return;
    const w = root.clientWidth;
    const h = root.clientHeight;
    sizeRef.current = { width: w, height: h };
    setViewportSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
    if (!w || !h) return;
    if (stateRef.current.provider === "BAIDU") baiduRef.current?.sync();
    else mapRef.current?.invalidateSize({ pan: true, animate: false });
  }, []);

  const view = useCallback((lng: number, lat: number, zoomVal: number) => {
    if (stateRef.current.provider === "BAIDU") {
      baiduRef.current?.move({ type: "view", center: { lng, lat }, zoom: zoomVal });
    } else {
      mapRef.current?.setView([lat, lng], zoomVal, { animate: false });
    }
  }, []);

  const resetView = useCallback(() => {
    syncViewportSize();
    touchedRef.current = false;
    const st = stateRef.current;
    expectInitialFitRef.current = st.points.length === 0;
    const center = st.cityCenter;
    const bounds = cityOverviewBounds(center, st.points);
    const { width: w, height: h } = sizeRef.current;
    if (!bounds) {
      const anchor = center ?? st.points[0];
      if (anchor) view(anchor.lng, anchor.lat, CITY_OVERVIEW_ZOOM);
      else view(104, 35, 4);
    } else if (st.provider === "BAIDU") {
      baiduRef.current?.move({ type: "bounds", points: bounds, maxZoom: CITY_OVERVIEW_ZOOM });
    } else if (mapRef.current && w && h) {
      const paddingX = Math.min(84, Math.round(w / 5));
      const paddingY = Math.min(78, Math.round(h / 5));
      const topLeftX = w > 760 ? Math.min(370, Math.round(w * 0.34)) : paddingX;
      const topLeftY = Math.max(paddingY, 136);
      mapRef.current.fitBounds(
        bounds.map((p) => [p.lat, p.lng] as [number, number]),
        {
          paddingTopLeft: [topLeftX, topLeftY],
          paddingBottomRight: [paddingX, paddingY],
          maxZoom: CITY_OVERVIEW_ZOOM,
          animate: false
        }
      );
    }
    project();
  }, [syncViewportSize, view, project]);

  const focusNearby = useCallback(() => {
    const st = stateRef.current;
    const { width: w, height: h } = sizeRef.current;
    if (!st.nearby || !w || !h || (st.provider !== "BAIDU" && !mapRef.current)) return false;
    const origin = st.points.find((p) => p.projectId === st.selectedId);
    const locations = origin ? [origin, ...st.poiPoints] : st.poiPoints;
    if (!locations.length) return false;
    if (locations.length === 1) {
      view(locations[0].lng, locations[0].lat, 15);
    } else if (st.provider === "BAIDU") {
      baiduRef.current?.move({ type: "bounds", points: locations, maxZoom: 16 });
    } else if (mapRef.current && w && h) {
      const px = Math.min(95, Math.floor(w / 5));
      const py = Math.min(95, Math.floor(h / 5));
      mapRef.current.fitBounds(
        locations.map((p) => [p.lat, p.lng] as [number, number]),
        { padding: [px, py], maxZoom: 16, animate: false }
      );
    }
    touchedRef.current = true;
    expectInitialFitRef.current = false;
    project();
    return true;
  }, [view, project]);

  const restoreModeView = useCallback(() => {
    if (!focusNearby()) resetView();
  }, [focusNearby, resetView]);

  const focusProject = useCallback(
    (id: number) => {
      const point = stateRef.current.points.find((p) => p.projectId === id);
      if (!point) return false;
      touchedRef.current = true;
      expectInitialFitRef.current = false;
      view(point.lng, point.lat, 15);
      project();
      return true;
    },
    [view, project]
  );

  const focusPoi = useCallback(
    (id: number) => {
      const p = stateRef.current.poiPoints.find((item) => item.poiId === id);
      if (p) {
        touchedRef.current = true;
        expectInitialFitRef.current = false;
        view(p.lng, p.lat, Math.max(15, stateRef.current.zoomLevel));
        project();
      }
    },
    [view, project]
  );

  const retryTiles = useCallback(() => {
    if (stateRef.current.provider === "BAIDU") {
      setBaiduReady(false);
      setBaiduIssue("");
      baiduRef.current?.retry();
    } else {
      basemapRef.current?.sync(stateRef.current.city, true);
    }
  }, []);

  const configureBasemap = useCallback(() => {
    const map = mapRef.current;
    const L = leafletRef.current;
    const basemap = basemapRef.current;
    if (!map || !L || !basemap) return;
    const st = stateRef.current;
    if (st.provider === "BAIDU") {
      basemap.configure(undefined, "provider-only", st.city);
      retryTiles();
      return;
    }
    map.setMaxZoom(st.maxZoom);
    configureProjectBasemap(basemap, L, st.effectiveConfig, st.satellite, st.city);
  }, [retryTiles]);

  const sizeChanged = useCallback(() => {
    const wasHidden = !sizeRef.current.width || !sizeRef.current.height;
    syncViewportSize();
    if (wasHidden && sizeRef.current.width && sizeRef.current.height && !touchedRef.current) {
      restoreModeView();
    }
    project();
  }, [syncViewportSize, restoreModeView, project]);

  const updateCityCredit = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    if (creditRef.current) map.attributionControl.removeAttribution(creditRef.current);
    const cc = stateRef.current.cityCenter;
    creditRef.current = cc
      ? `<a href="${cc.sourceUrl}" target="_blank" rel="noopener" title="市区视野参考点">GeoNames</a> <a href="${CITY_CENTER_LICENSE}" target="_blank" rel="noopener">CC BY 4.0</a>`
      : "";
    if (creditRef.current) map.attributionControl.addAttribution(creditRef.current);
  }, []);

  useImperativeHandle(ref, () => ({ focusProject, resetView, focusNearby, focusPoi }), [
    focusProject,
    resetView,
    focusNearby,
    focusPoi
  ]);

  const chooseProject = useCallback(
    (id: number) => {
      stateRef.current.onSelect(id);
      requestAnimationFrame(() => {
        if (aliveRef.current && (stateRef.current.selectedId == null || stateRef.current.selectedId === id)) {
          sizeChanged();
          focusProject(id);
        }
      });
    },
    [sizeChanged, focusProject]
  );

  const interaction = useCallback(() => {
    touchedRef.current = true;
  }, []);

  const zoom = useCallback(
    (amount: number) => {
      interaction();
      if (stateRef.current.provider === "BAIDU") {
        baiduRef.current?.move({ type: "zoom", amount });
      } else if (mapRef.current) {
        mapRef.current.setZoom(mapRef.current.getZoom() + amount, { animate: false });
      }
    },
    [interaction]
  );

  const pickNearby = useCallback((point: { lng: number; lat: number }) => {
    const st = stateRef.current;
    if (st.picking && st.nearby && st.selectedId) {
      st.onPickNearby?.({
        projectId: st.selectedId,
        lng: Number(point.lng.toFixed(7)),
        lat: Number(point.lat.toFixed(7)),
        coordSystem: st.system
      });
    }
  }, []);

  const baiduPositions = useCallback((values: { id: string; x: number; y: number }[]) => {
    setPositions(values.filter((p) => !p.id.startsWith("poi-")).map((p) => ({ projectId: Number(p.id), x: p.x, y: p.y })));
    setPoiPixels(
      values.filter((p) => p.id.startsWith("poi-")).map((p) => ({ id: Number(p.id.slice(4)), x: p.x, y: p.y }))
    );
  }, []);

  const baiduState = useCallback(
    (state: "ready" | "error") => {
      const ready = state === "ready";
      setBaiduReady(ready);
      if (ready) restoreModeView();
      setBaiduIssue(
        state === "error" ? (stateRef.current.rawConfig.mapApiKey ? "百度底图未加载" : "百度地图缺少浏览器密钥") : ""
      );
    },
    [restoreModeView]
  );

  // Reset OSM fallback when tenant config changes
  useEffect(() => {
    setUseOpenMap(false);
  }, [rawConfig.mapProvider, rawConfig.mapApiKey]);

  // Provider switch
  const prevProviderRef = useRef(provider);
  useEffect(() => {
    if (prevProviderRef.current === provider) return;
    prevProviderRef.current = provider;
    setSatellite(false);
    setPositions([]);
    requestAnimationFrame(() => {
      if (!aliveRef.current) return;
      configureBasemap();
      sizeChanged();
      restoreModeView();
    });
  }, [provider, configureBasemap, sizeChanged, restoreModeView]);

  // Satellite / API key changes
  useEffect(() => {
    if (provider !== "BAIDU") configureBasemap();
  }, [satellite, rawConfig.mapApiKey, provider, configureBasemap]);

  // City changes
  const prevCityRef = useRef(city);
  useEffect(() => {
    if (prevCityRef.current === city) return;
    prevCityRef.current = city;
    touchedRef.current = false;
    expectInitialFitRef.current = true;
    requestAnimationFrame(() => {
      if (aliveRef.current) {
        restoreModeView();
        basemapRef.current?.sync(stateRef.current.city);
      }
    });
  }, [city, restoreModeView]);

  // City attribution credit
  useEffect(() => {
    updateCityCredit();
  }, [cityCenter, updateCityCredit]);

  // Points & POI points changes
  useEffect(() => {
    if (!mapRef.current) return;
    if (expectInitialFitRef.current && !touchedRef.current && points.length > 0) {
      restoreModeView();
    }
    project();
  }, [points, restoreModeView, project]);

  useEffect(() => {
    project();
  }, [poiPoints, project]);

  // Mount Leaflet map once
  useEffect(() => {
    let cancelled = false;
    aliveRef.current = true;
    let observer: ResizeObserver | undefined;

    void (async () => {
      await import("leaflet/dist/leaflet.css");
      const L = await import("leaflet");
      if (cancelled || !aliveRef.current || mapRef.current || !canvasRef.current || !rootRef.current) return;
      const container = canvasRef.current as HTMLDivElement & { _leaflet_id?: number };
      if (container._leaflet_id) {
        delete container._leaflet_id;
      }
      leafletRef.current = L;
      const map = L.map(container, {
        zoomControl: false,
        attributionControl: true,
        minZoom: 3,
        maxZoom: 19,
        zoomAnimation: false,
        preferCanvas: true
      });
      mapRef.current = map;
      map.attributionControl.setPrefix(false);
      const basemap = cityBasemap(L, map, new URL("/maps/", document.baseURI).href, (state) => {
        if (aliveRef.current) setBaseStatus(state);
      });
      basemapRef.current = basemap;
      map.on("click", (event: Leaflet.LeafletMouseEvent) => pickNearby(event.latlng));
      map.on("move zoom resize", project);
      map.on("moveend zoomend", () => {
        project();
        basemapRef.current?.sync(stateRef.current.city);
      });
      const initial = stateRef.current.cityCenter ?? stateRef.current.points[0];
      map.setView(initial ? [initial.lat, initial.lng] : [35, 104], initial ? CITY_OVERVIEW_ZOOM : 4);
      updateCityCredit();
      sizeChanged();
      configureBasemap();
      restoreModeView();
      observer = new ResizeObserver(sizeChanged);
      observer.observe(rootRef.current);
    })();

    return () => {
      cancelled = true;
      aliveRef.current = false;
      if (repaintRef.current) {
        cancelAnimationFrame(repaintRef.current);
        repaintRef.current = 0;
      }
      basemapRef.current?.dispose();
      basemapRef.current = undefined;
      observer?.disconnect();
      if (mapRef.current) {
        mapRef.current.off();
        mapRef.current.remove();
        mapRef.current = undefined;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <section
      ref={rootRef}
      className={`re-city-map re-map-theme${picking ? " picking-point" : ""}`}
      aria-label={`${city || "城市"}在售楼盘地图`}
    >
      <div
        ref={canvasRef}
        className="re-city-map-surface"
        style={{ display: provider !== "BAIDU" ? undefined : "none" }}
        onPointerDown={interaction}
        onWheel={interaction}
        onKeyDown={interaction}
      />
      {provider === "BAIDU" && (
        <ReBaiduBaseMap
          ref={baiduRef}
          className="re-city-baidu"
          apiKey={effectiveConfig.mapApiKey}
          points={bdPoints}
          satellite={satellite}
          cityMode
          city={rawCity}
          picking={Boolean(picking && nearby)}
          onPick={pickNearby}
          onPositions={baiduPositions}
          onState={baiduState}
          onZoomLevel={setZoomLevel}
          onGesture={interaction}
        />
      )}
      <div className={picking ? "picking-layer" : undefined}>
        <ReCityProjectLabels
          items={local}
          positions={visibleProjects}
          width={viewportSize.width}
          height={viewportSize.height}
          selectedId={selectedId}
          onSelect={chooseProject}
        />
      </div>
      {nearby && (
        <ReNearbyMapPoints
          rows={nearbyRows}
          positions={poiPixels}
          selectedId={poiId}
          origin={originPixel}
          picking={Boolean(picking)}
          onSelect={(id) => onSelectPoi?.(id)}
        />
      )}
      <div className="map-tools" role="group" aria-label="地图显示">
        {provider !== "OSM" && (
          <div className="map-tool-group">
            <button
              type="button"
              aria-pressed={satellite}
              disabled={!controlsReady}
              title={satellite ? "切换为标准路网" : "切换为卫星影像"}
              onClick={() => setSatellite((s) => !s)}
            >
              {satellite ? "标准" : "卫星"}
            </button>
          </div>
        )}
        <div className="map-tool-group">
          <button type="button" disabled={!canZoomIn} aria-label="放大地图" title="放大地图" onClick={() => zoom(1)}>
            +
          </button>
          <button type="button" disabled={!canZoomOut} aria-label="缩小地图" title="缩小地图" onClick={() => zoom(-1)}>
            −
          </button>
        </div>
      </div>
      <ReMapLoadStatus status={{ progress, warning }} onRetry={retryTiles}>
        {provider !== "OSM" && (
          <button type="button" onClick={() => setUseOpenMap(true)}>
            使用开放地图
          </button>
        )}
      </ReMapLoadStatus>
      {!cityCenter && !points.length && (
        <span className="no-city-coordinates">暂无市区参考点或已定位楼盘，当前显示全国视图</span>
      )}
      {provider === "BAIDU" && cityCenter && (
        <span className="baidu-city-credit">
          <a href={cityCenter.sourceUrl} title="市区视野参考点" target="_blank" rel="noopener noreferrer">
            GeoNames
          </a>
          <a href={CITY_CENTER_LICENSE} target="_blank" rel="noopener noreferrer">
            CC BY 4.0
          </a>
        </span>
      )}
    </section>
  );
});

export default ReCityProjectMap;
