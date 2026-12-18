import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, SegmentedTabs, StatusBadge, SurfaceCard } from "@saas-basics/ui";
import type { ReProjectMapMarker, ReTenantMapConfig } from "../../api/real-estate";
import { formatExactMoney } from "../../utils/re-money";
import { nearbyDistance } from "../../../../../shared/real-estate/project-nearby";
import { DEFAULT_MAP_ZOOM, defaultMapCenter } from "../../../../../shared/real-estate/map-location";
import { cityBasemap, initialBasemapStatus, type BasemapStatus } from "../../../../../shared/real-estate/city-basemap";
import { cityViewportCenter } from "../../../../../shared/real-estate/city-viewports";
import "../../../../../shared/real-estate/reference-labels.css";
import "./real-estate-map.css";
import { cityBaseProvider, configureProjectBasemap } from "./project-map-tiles";
import { ReBaiduBaseMap, type BaiduMapPoint } from "./ReBaiduBaseMap";
import { ReMapLoadStatus } from "./ReMapLoadStatus";

export interface ReProjectSurroundingsMapProps {
  markers: ReProjectMapMarker[];
  config: ReTenantMapConfig;
  selectedId?: number;
  pickingMode?: boolean;
  onSelect?: (project: ReProjectMapMarker) => void;
  onPickCoordinate?: (coords: { lng: number; lat: number }) => void;
  onRefresh?: () => void;
}

export function ReProjectSurroundingsMap({
  markers,
  config,
  selectedId,
  pickingMode,
  onSelect,
  onPickCoordinate,
  onRefresh
}: ReProjectSurroundingsMapProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const [layerStyle, setLayerStyle] = useState<"VECTOR" | "SATELLITE">("VECTOR");
  const [baseStatus, setBaseStatus] = useState<BasemapStatus>(initialBasemapStatus);

  const leafletModRef = useRef<typeof import("leaflet") | null>(null);
  const mapInstanceRef = useRef<import("leaflet").Map | null>(null);
  const basemapRef = useRef<ReturnType<typeof cityBasemap> | undefined>(undefined);
  const markerGroupRef = useRef<import("leaflet").LayerGroup | null>(null);
  const resizeObserverRef = useRef<ResizeObserver | undefined>(undefined);
  const lastViewRef = useRef("");

  const selectedProject = useMemo(
    () => (selectedId ? markers.find((m) => m.id === selectedId) || null : markers[0] || null),
    [selectedId, markers]
  );

  const baidu = config.mapProvider === "BAIDU";
  const osm = cityBaseProvider(config) === "OSM";
  const baseName = baidu
    ? "百度地图"
    : osm
      ? "OpenStreetMap"
      : config.mapProvider === "AMAP"
        ? "高德地图"
        : "天地图";

  const bdPoints = useMemo<BaiduMapPoint[]>(() => {
    const result: BaiduMapPoint[] = [];
    for (const m of markers) {
      if (m.bd09Lng == null || m.bd09Lat == null) continue;
      result.push({
        id: String(m.id),
        lng: m.bd09Lng,
        lat: m.bd09Lat,
        label: `${m.projectName} · ${m.availableUnitCount} 套可售`,
        focus: m.id === selectedId
      });
      if (m.id !== selectedId) continue;
      for (const poi of m.pois || []) {
        if (poi.bd09Lng != null && poi.bd09Lat != null) {
          result.push({
            id: `poi-${poi.id}`,
            lng: poi.bd09Lng,
            lat: poi.bd09Lat,
            label: `${poi.poiName} · ${nearbyDistance(poi.distanceMeters)}`,
            poi: true,
            adverse: poi.adverseFlag
          });
        }
      }
    }
    return result;
  }, [markers, selectedId]);

  const latestRef = useRef({
    markers,
    config,
    selectedId,
    selectedProject,
    pickingMode,
    baidu,
    osm,
    layerStyle,
    onSelect,
    onPickCoordinate
  });
  latestRef.current = {
    markers,
    config,
    selectedId,
    selectedProject,
    pickingMode,
    baidu,
    osm,
    layerStyle,
    onSelect,
    onPickCoordinate
  };

  const selectBaiduPoint = useCallback((id: string) => {
    const item = latestRef.current.markers.find((m) => m.id === Number(id));
    if (item) latestRef.current.onSelect?.(item);
  }, []);

  const resolveCenterCoords = useCallback((m: ReProjectMapMarker): [number, number] | null => {
    const system = latestRef.current.config.mapProvider === "AMAP" ? "GCJ02" : "WGS84";
    const native = m.coordSystem === system || (system === "WGS84" && m.coordSystem === "CGCS2000");
    const lat = (system === "GCJ02" ? m.gcj02Lat : m.wgs84Lat) ?? (native ? m.latitude : null);
    const lng = (system === "GCJ02" ? m.gcj02Lng : m.wgs84Lng) ?? (native ? m.longitude : null);
    return lat != null &&
      lng != null &&
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      Math.abs(lat) <= 90 &&
      Math.abs(lng) <= 180
      ? [lat, lng]
      : null;
  }, []);

  const buildAmapUri = (m: ReProjectMapMarker) =>
    `https://uri.amap.com/marker?position=${m.gcj02Lng},${m.gcj02Lat}&name=${encodeURIComponent(m.projectName)}`;

  const buildBaiduUri = (m: ReProjectMapMarker) =>
    `https://api.map.baidu.com/marker?location=${m.bd09Lat},${m.bd09Lng}&title=${encodeURIComponent(m.projectName)}&output=html`;

  const rebuildTileLayers = useCallback(() => {
    const L = leafletModRef.current;
    const mapInstance = mapInstanceRef.current;
    const basemap = basemapRef.current;
    if (!L || !mapInstance || !basemap) return;
    const cur = latestRef.current;
    mapInstance.setMaxZoom(cur.osm ? 19 : 18);
    configureProjectBasemap(
      basemap,
      L,
      cur.config,
      cur.layerStyle === "SATELLITE",
      cur.selectedProject?.city || ""
    );
  }, []);

  const renderMarkers = useCallback(() => {
    const cur = latestRef.current;
    const L = leafletModRef.current;
    const mapInstance = mapInstanceRef.current;
    const markerGroup = markerGroupRef.current;
    if (cur.baidu || !L || !mapInstance || !markerGroup) return;
    if (!mapInstance.getContainer().clientWidth || !mapInstance.getContainer().clientHeight) return;
    markerGroup.clearLayers();
    const bounds: [number, number][] = [];

    for (const m of cur.markers) {
      const coords = resolveCenterCoords(m);
      if (!coords) continue;
      bounds.push(coords);

      const iconHtml = document.createElement("div");
      iconHtml.className = "re-map-pin" + (m.id === cur.selectedId ? " is-active" : "");
      const name = document.createElement("span");
      const count = document.createElement("strong");
      name.textContent = m.projectName;
      count.textContent = `${m.availableUnitCount}套可售`;
      iconHtml.append(name, count);
      const icon = L.divIcon({
        html: iconHtml,
        className: "re-map-div-icon",
        iconSize: [130, 34],
        iconAnchor: [65, 17]
      });
      const marker = L.marker(coords, { icon, title: m.projectName, alt: m.projectName }).addTo(markerGroup);
      marker.on("click", () => latestRef.current.onSelect?.(m));

      if (m.id === cur.selectedId) {
        for (const poi of m.pois || []) {
          const pLat = cur.config.mapProvider === "AMAP" ? poi.gcj02Lat : poi.wgs84Lat;
          const pLng = cur.config.mapProvider === "AMAP" ? poi.gcj02Lng : poi.wgs84Lng;
          if (pLat != null && pLng != null && Number.isFinite(pLat) && Number.isFinite(pLng)) {
            const label = document.createElement("span");
            label.textContent = `${poi.poiName} · ${nearbyDistance(poi.distanceMeters)}`;
            L.circleMarker([pLat, pLng], {
              radius: 6,
              className: "re-map-poi",
              color: poi.adverseFlag ? "var(--sb-danger-color)" : "var(--sb-primary-color)",
              fillOpacity: 0.85
            })
              .bindTooltip(label)
              .addTo(markerGroup);
          }
        }
      }
    }

    if (cur.selectedId) {
      const active = cur.markers.find((m) => m.id === cur.selectedId);
      const activeCoords = active ? resolveCenterCoords(active) : null;
      if (activeCoords) {
        const viewKey = `${cur.selectedId}/${activeCoords.join("/")}`;
        if (viewKey !== lastViewRef.current) mapInstance.flyTo(activeCoords, 13, { duration: 0.5 });
        lastViewRef.current = viewKey;
        return;
      }
    }
    const viewKey = bounds.map((pair) => pair.join(",")).join("/");
    if (bounds.length > 0 && viewKey !== lastViewRef.current) {
      mapInstance.fitBounds(bounds, { padding: [40, 40], maxZoom: 13 });
      lastViewRef.current = viewKey;
    } else if (!bounds.length) {
      const system = cur.config.mapProvider === "AMAP" ? "GCJ02" : "WGS84";
      const center = cityViewportCenter(cur.selectedProject?.city || "", system) ?? defaultMapCenter(system);
      const fallbackView = [system, center.lng, center.lat].join("/");
      if (fallbackView !== lastViewRef.current) mapInstance.setView([center.lat, center.lng], DEFAULT_MAP_ZOOM);
      lastViewRef.current = fallbackView;
    }
  }, [resolveCenterCoords]);

  const stopLeaflet = useCallback(() => {
    resizeObserverRef.current?.disconnect();
    resizeObserverRef.current = undefined;
    basemapRef.current?.dispose();
    basemapRef.current = undefined;
    mapInstanceRef.current?.remove();
    mapInstanceRef.current = null;
    markerGroupRef.current = null;
    lastViewRef.current = "";
  }, []);

  const startLeaflet = useCallback(async () => {
    const container = mapContainerRef.current;
    if (typeof window === "undefined" || !container || latestRef.current.baidu || mapInstanceRef.current) return;
    await import("leaflet/dist/leaflet.css");
    const L = await import("leaflet");
    if (
      mapContainerRef.current !== container ||
      !container.isConnected ||
      latestRef.current.baidu ||
      mapInstanceRef.current
    ) {
      return;
    }
    leafletModRef.current = L;
    const system = latestRef.current.config.mapProvider === "AMAP" ? "GCJ02" : "WGS84";
    const center =
      cityViewportCenter(latestRef.current.selectedProject?.city || "", system) ?? defaultMapCenter(system);
    const mapInstance = L.map(container, {
      center: [center.lat, center.lng],
      zoom: DEFAULT_MAP_ZOOM,
      minZoom: 3,
      maxZoom: 19,
      zoomAnimation: false
    });
    mapInstanceRef.current = mapInstance;
    const basemap = cityBasemap(L, mapInstance, new URL("/maps/", document.baseURI).href, (status) => {
      setBaseStatus(status);
    });
    basemapRef.current = basemap;
    mapInstance.on("moveend zoomend resize", () =>
      basemapRef.current?.sync(latestRef.current.selectedProject?.city || "")
    );
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(() => {
        if (container.clientWidth && container.clientHeight) {
          mapInstanceRef.current?.invalidateSize({ animate: false });
          if (!lastViewRef.current) renderMarkers();
        }
      });
      ro.observe(container);
      resizeObserverRef.current = ro;
    }
    markerGroupRef.current = L.layerGroup().addTo(mapInstance);
    mapInstance.on("click", (evt: import("leaflet").LeafletMouseEvent) => {
      if (latestRef.current.pickingMode) {
        latestRef.current.onPickCoordinate?.({
          lng: Number(evt.latlng.lng.toFixed(6)),
          lat: Number(evt.latlng.lat.toFixed(6))
        });
      }
    });
    rebuildTileLayers();
    renderMarkers();
  }, [rebuildTileLayers, renderMarkers]);

  useEffect(() => {
    void startLeaflet();
    return stopLeaflet;
  }, [startLeaflet, stopLeaflet]);

  useEffect(() => {
    if (baidu) {
      stopLeaflet();
      return;
    }
    if (!mapInstanceRef.current) {
      void startLeaflet();
      return;
    }
    rebuildTileLayers();
    renderMarkers();
  }, [baidu, config.mapProvider, config.mapApiKey, layerStyle, stopLeaflet, startLeaflet, rebuildTileLayers, renderMarkers]);

  useEffect(() => {
    renderMarkers();
  }, [markers, selectedId, renderMarkers]);

  return (
    <div className="re-map-panel re-map-theme">
      <div className="re-map-controls">
        <SegmentedTabs
          size="sm"
          value={layerStyle}
          onChange={setLayerStyle}
          options={[
            { value: "VECTOR", label: "标准路网" },
            { value: "SATELLITE", label: "卫星影像", disabled: osm }
          ]}
        />
        <StatusBadge tone="neutral">
          {baseName} · {markers.length} 个已定位项目
        </StatusBadge>
        <Button variant="outline" size="xs" onClick={onRefresh}>
          刷新实时点位
        </Button>
      </div>

      <div className="re-map-layout">
        {baidu ? (
          <ReBaiduBaseMap
            apiKey={config.mapApiKey}
            city={selectedProject?.city}
            points={bdPoints}
            satellite={layerStyle === "SATELLITE"}
            picking={pickingMode}
            onPick={onPickCoordinate}
            onSelect={selectBaiduPoint}
          />
        ) : (
          <div className="re-surroundings-surface">
            <div ref={mapContainerRef} className="re-leaflet-canvas" />
            <ReMapLoadStatus
              status={baseStatus}
              onRetry={() => basemapRef.current?.sync(selectedProject?.city || "", true)}
            />
            {markers.length === 0 && (
              <div className="re-map-empty-hint">
                暂无带经纬度的在售项目，点击上方「新增/录入在售项目」保存后将实时显示于地图
              </div>
            )}
          </div>
        )}

        {selectedProject && (
          <SurfaceCard padding="md" className="re-map-sidebar">
            <div className="re-map-card-title">
              <strong className="text-sm font-semibold text-fg">{selectedProject.projectName}</strong>
              <StatusBadge tone="success">{selectedProject.saleStatus}</StatusBadge>
            </div>
            <p className="re-map-meta">
              城市区域：{selectedProject.city} · {selectedProject.district || "-"}
            </p>
            <p className="re-map-meta">
              售楼处：{selectedProject.salesOfficeAddress || selectedProject.address || "-"}
            </p>
            <p className="re-map-meta">
              可售房源：<strong>{selectedProject.availableUnitCount}</strong> 套
            </p>
            {selectedProject.minTotalPrice ? (
              <p className="re-map-meta">
                在售总价：{formatExactMoney(selectedProject.minTotalPrice)} ~{" "}
                {formatExactMoney(selectedProject.maxTotalPrice)}
              </p>
            ) : null}
            <div className="re-map-actions">
              {selectedProject.gcj02Lat != null && selectedProject.gcj02Lng != null && (
                <a href={buildAmapUri(selectedProject)} target="_blank" rel="noreferrer">
                  高德导航
                </a>
              )}
              {selectedProject.bd09Lat != null && selectedProject.bd09Lng != null && (
                <a href={buildBaiduUri(selectedProject)} target="_blank" rel="noreferrer">
                  在百度地图打开
                </a>
              )}
              {selectedProject.panoramaUrl && (
                <a href={selectedProject.panoramaUrl} target="_blank" rel="noreferrer">
                  720° 航拍全景
                </a>
              )}
            </div>
            <h5 className="re-poi-heading">已核验周边配套 &amp; 不利因素（直线测距）</h5>
            {!selectedProject.pois?.length && <div className="re-map-meta">暂未录入周边配套点位</div>}
            {(selectedProject.pois || []).map((poi) => (
              <div key={poi.id} className="re-poi-row">
                <StatusBadge tone={poi.adverseFlag ? "danger" : "primary"}>{poi.poiType}</StatusBadge>
                <span>{poi.poiName}</span>
                <span className="re-poi-dist">{nearbyDistance(poi.distanceMeters)}</span>
              </div>
            ))}
          </SurfaceCard>
        )}
      </div>
    </div>
  );
}

export default ReProjectSurroundingsMap;
