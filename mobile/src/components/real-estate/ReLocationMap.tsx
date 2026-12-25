import { useEffect, useId, useRef, useState } from "react";
import { Button, Map as TaroMap, Text, View } from "@tarojs/components";
import { DEFAULT_MAP_ZOOM } from "../../../../shared/real-estate/map-location";
import { initialBasemapStatus, type BasemapStatus } from "../../../../shared/real-estate/city-basemap";
import type { MapPoint } from "@/utils/re-project-location";
import "./mobile-maps.scss";

export interface ReLocationMapPoint extends MapPoint {
  id: number;
  label: string;
  available?: number;
  total?: number;
  price?: string;
}

export interface ReLocationNearbyPoint extends MapPoint {
  id: number;
  label: string;
  adverse: boolean;
}

export interface ReLocationViewport extends MapPoint {
  zoom: number;
  west: number;
  east: number;
  north: number;
  south: number;
}

export interface ReLocationMapProps {
  center: MapPoint;
  points?: ReLocationMapPoint[];
  nearby?: ReLocationNearbyPoint[];
  activePoi?: number;
  picking?: boolean;
  selectedPoint?: MapPoint | null;
  fitBounds?: [MapPoint, MapPoint] | null;
  zoom?: number;
  cameraRevision?: number;
  focusId?: number;
  fill?: boolean;
  city?: string;
  onPick?: (point: MapPoint) => void;
  onSelect?: (id: number) => void;
  onGroup?: (ids: number[]) => void;
  onViewport?: (view: ReLocationViewport) => void;
  onPoi?: (id: number) => void;
}

export function ReLocationMap({
  center,
  points = [],
  nearby = [],
  activePoi,
  picking = false,
  selectedPoint = null,
  fitBounds = null,
  zoom = DEFAULT_MAP_ZOOM,
  cameraRevision = 0,
  focusId,
  fill = false,
  city = "",
  onPick,
  onSelect,
  onGroup,
  onViewport,
  onPoi
}: ReLocationMapProps) {
  const uid = useId().replace(/:/g, "");
  const mapDomId = `estate-mobile-map-${uid}`;
  const [retry, setRetry] = useState(0);
  const [baseStatus, setBaseStatus] = useState<BasemapStatus>(initialBasemapStatus);

  const mapRef = useRef<any>(null);
  const basemapRef = useRef<any>(null);
  const dotsRef = useRef<any>(null);
  const selectionRef = useRef<any>(null);
  const poiLayerRef = useRef<any>(null);
  const leafletRef = useRef<any>(null);
  const centerKeyRef = useRef("");
  const propsRef = useRef({
    center,
    zoom,
    fitBounds,
    cameraRevision,
    points,
    nearby,
    activePoi,
    picking,
    selectedPoint,
    focusId,
    fill,
    city,
    onPick,
    onSelect,
    onGroup,
    onViewport,
    onPoi
  });
  propsRef.current = {
    center,
    zoom,
    fitBounds,
    cameraRevision,
    points,
    nearby,
    activePoi,
    picking,
    selectedPoint,
    focusId,
    fill,
    city,
    onPick,
    onSelect,
    onGroup,
    onViewport,
    onPoi
  };

  useEffect(() => {
    if (process.env.TARO_ENV !== "h5") return;
    let cancelled = false;
    let resizeObserver: ResizeObserver | null = null;

    const drawPins = () => {
      const L = leafletRef.current;
      const map = mapRef.current;
      const dots = dotsRef.current;
      if (!L || !map || !dots) return;
      const { points: pts, focusId: fId, fill: isFill, onGroup: emitGroup, onSelect: emitSelect } = propsRef.current;
      const groups: Array<{ x: number; y: number; rows: ReLocationMapPoint[] }> = [];
      const cells = new globalThis.Map<string, typeof groups>();
      const w = 120;
      const h = 49;
      for (const p of pts) {
        const px = map.project([p.lat, p.lng], map.getZoom());
        const x = Math.floor(px.x / w);
        const y = Math.floor(px.y / h);
        let near: (typeof groups)[number] | null = null;
        if (isFill) {
          for (let dx = -1; dx <= 1 && !near; dx++) {
            for (let dy = -1; dy <= 1 && !near; dy++) {
              near =
                (cells.get(`${x + dx}/${y + dy}`) || []).find(
                  (g) => Math.abs(g.x - px.x) < w && Math.abs(g.y - px.y) < h
                ) || null;
            }
          }
        }
        if (near) {
          near.rows.push(p);
          continue;
        }
        const group = { x: px.x, y: px.y, rows: [p] };
        const key = `${x}/${y}`;
        groups.push(group);
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key)!.push(group);
      }
      dots.clearLayers();
      for (const { rows } of groups) {
        const p = rows[0];
        const many = rows.length > 1;
        const active = !many && fId === p.id;
        const name = many ? `${rows.length} 个项目` : p.label;
        const title = document.createElement("span");
        title.textContent = name;
        if (!isFill) {
          L.circleMarker([p.lat, p.lng], {
            radius: 9,
            color: "white",
            weight: 2,
            fillColor: "var(--ios-primary, #2563eb)",
            fillOpacity: 1
          })
            .bindTooltip(title)
            .on("click", () => emitSelect?.(p.id))
            .addTo(dots);
          continue;
        }
        const box = document.createElement("span");
        const facts = document.createElement("span");
        box.className = `estate-pin-card${active ? " focused" : ""}${many ? " grouped" : ""}`;
        title.className = "estate-pin-title";
        facts.className = "estate-pin-facts";
        const totals = rows.reduce((sum, r) => sum + (r.total || 0), 0);
        const missing = rows.some((r) => (r.total || 0) > 0 && !Number.isSafeInteger(r.available));
        const available = rows.reduce((sum, r) => sum + (Number.isSafeInteger(r.available) ? r.available! : 0), 0);
        const inventory = totals ? (missing ? "可售数待核" : `可售 ${available} 套`) : "房源待录入";
        const price = !many && p.price && !p.price.includes("待核") ? p.price.replace(/^总价\s*/, "") : "";
        facts.textContent = [inventory, price].filter(Boolean).join(" · ");
        box.append(title, facts);
        const icon = L.divIcon({
          className: "estate-project-map-pin",
          html: box,
          iconSize: [130, 50],
          iconAnchor: [65, 50]
        });
        L.marker([p.lat, p.lng], { icon, keyboard: true, title: name, alt: name, zIndexOffset: active ? 900 : 0 })
          .on("click", () => {
            if (many) emitGroup?.(rows.map((v) => v.id));
            else emitSelect?.(p.id);
          })
          .addTo(dots);
      }
    };

    const boot = async () => {
      const [leafletMod, { cityBasemap }, { OSM_CREDIT }] = await Promise.all([
        import("leaflet"),
        import("../../../../shared/real-estate/city-basemap"),
        import("../../../../shared/real-estate/reference-regions")
      ]);
      // @ts-expect-error css side-effect dynamic import for H5
      await import("leaflet/dist/leaflet.css");
      if (cancelled) return;
      const L = (leafletMod as any).default || leafletMod;
      leafletRef.current = L;
      const host = document.getElementById(mapDomId);
      if (!host) return;
      const latest = propsRef.current;
      const map = L.map(host, {
        scrollWheelZoom: false,
        zoomAnimation: false,
        zoomControl: false,
        attributionControl: true,
        minZoom: 0,
        maxZoom: 19
      });
      L.control.zoom({ position: "bottomright" }).addTo(map);
      mapRef.current = map;
      dotsRef.current = L.layerGroup().addTo(map);
      selectionRef.current = L.layerGroup().addTo(map);
      poiLayerRef.current = L.layerGroup().addTo(map);

      if (latest.fitBounds) {
        map.fitBounds(
          [
            [latest.fitBounds[0].lat, latest.fitBounds[0].lng],
            [latest.fitBounds[1].lat, latest.fitBounds[1].lng]
          ],
          { padding: [36, 36], maxZoom: latest.zoom, animate: false }
        );
      } else {
        map.setView([latest.center.lat, latest.center.lng], latest.zoom, { animate: false });
      }
      centerKeyRef.current = JSON.stringify([
        latest.center.lng,
        latest.center.lat,
        latest.zoom,
        latest.fitBounds,
        latest.cameraRevision
      ]);

      const basemap = cityBasemap(
        L,
        map,
        new URL("./static/estate-map/", document.baseURI).href,
        (state: BasemapStatus) => {
          if (!cancelled) setBaseStatus(state);
        }
      );
      basemapRef.current = basemap;
      map.attributionControl.setPrefix(false);
      basemap.configure(
        () => [L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: OSM_CREDIT })],
        "provider-only",
        latest.city
      );
      map.on("moveend", () => {
        if (propsRef.current.fill) {
          const c = map.getCenter();
          const b = map.getBounds();
          propsRef.current.onViewport?.({
            lng: c.lng,
            lat: c.lat,
            zoom: map.getZoom(),
            west: b.getWest(),
            east: b.getEast(),
            south: b.getSouth(),
            north: b.getNorth()
          });
        }
        basemap.sync(propsRef.current.city);
      });
      map.on("zoomend", () => drawPins());
      map.on("click", (event: any) => {
        if (propsRef.current.picking) {
          propsRef.current.onPick?.({ lng: event.latlng.lng, lat: event.latlng.lat });
        }
      });
      if (typeof ResizeObserver === "function") {
        resizeObserver = new ResizeObserver(() => {
          if (cancelled || !mapRef.current || host.offsetWidth === 0 || host.offsetHeight === 0) return;
          try {
            map.invalidateSize();
            basemap.sync(propsRef.current.city);
          } catch {
            // Ignore transient Leaflet layout errors while page is transitioning or hidden
          }
        });
        resizeObserver.observe(host);
      }
      drawPins();
      if (latest.selectedPoint && selectionRef.current) {
        L.circleMarker([latest.selectedPoint.lat, latest.selectedPoint.lng], {
          radius: 8,
          color: "white",
          weight: 3,
          fillColor: "#3370ff",
          fillOpacity: 1,
          interactive: false
        }).addTo(selectionRef.current);
      }
      setTimeout(() => {
        if (!cancelled && mapRef.current && host.offsetWidth > 0 && host.offsetHeight > 0) {
          try {
            mapRef.current.invalidateSize();
            basemapRef.current?.sync(propsRef.current.city);
          } catch {
            // Ignore transient Leaflet layout errors
          }
        }
      }, 80);
    };

    void boot();

    return () => {
      cancelled = true;
      resizeObserver?.disconnect();
      basemapRef.current?.dispose();
      basemapRef.current = null;
      mapRef.current?.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapDomId]);

  useEffect(() => {
    if (process.env.TARO_ENV !== "h5" || !mapRef.current) return;
    const key = JSON.stringify([center.lng, center.lat, zoom, fitBounds, cameraRevision]);
    if (centerKeyRef.current === key) return;
    centerKeyRef.current = key;
    if (fitBounds) {
      mapRef.current.fitBounds(
        [
          [fitBounds[0].lat, fitBounds[0].lng],
          [fitBounds[1].lat, fitBounds[1].lng]
        ],
        { padding: [35, 35], maxZoom: zoom, animate: false }
      );
    } else {
      mapRef.current.setView([center.lat, center.lng], zoom, { animate: false });
    }
  }, [center, zoom, fitBounds, cameraRevision]);

  useEffect(() => {
    if (process.env.TARO_ENV !== "h5" || !basemapRef.current) return;
    basemapRef.current.sync(city, retry > 0);
  }, [city, retry]);

  useEffect(() => {
    if (process.env.TARO_ENV !== "h5" || !mapRef.current || !dotsRef.current || !leafletRef.current) return;
    const L = leafletRef.current;
    const map = mapRef.current;
    const dots = dotsRef.current;
    dots.clearLayers();
    for (const p of points) {
      const active = focusId === p.id;
      if (!fill) {
        L.circleMarker([p.lat, p.lng], {
          radius: 9,
          color: "white",
          weight: 2,
          fillColor: "#2563eb",
          fillOpacity: 1
        })
          .on("click", () => onSelect?.(p.id))
          .addTo(dots);
        continue;
      }
      const box = document.createElement("span");
      const title = document.createElement("span");
      const facts = document.createElement("span");
      box.className = `estate-pin-card${active ? " focused" : ""}`;
      title.className = "estate-pin-title";
      facts.className = "estate-pin-facts";
      title.textContent = p.label;
      const inventory = p.total ? `可售 ${p.available ?? 0} 套` : "房源待录入";
      const price = p.price && !p.price.includes("待核") ? p.price.replace(/^总价\s*/, "") : "";
      facts.textContent = [inventory, price].filter(Boolean).join(" · ");
      box.append(title, facts);
      const icon = L.divIcon({
        className: "estate-project-map-pin",
        html: box,
        iconSize: [130, 50],
        iconAnchor: [65, 50]
      });
      L.marker([p.lat, p.lng], { icon, keyboard: true, title: p.label, zIndexOffset: active ? 900 : 0 })
        .on("click", () => onSelect?.(p.id))
        .addTo(dots);
    }
    void map;
  }, [points, focusId, fill, onSelect]);

  useEffect(() => {
    if (process.env.TARO_ENV !== "h5" || !poiLayerRef.current || !leafletRef.current) return;
    const L = leafletRef.current;
    poiLayerRef.current.clearLayers();
    for (const p of nearby) {
      const content = document.createElement("span");
      content.className = `estate-poi-label${p.adverse ? " adverse" : ""}${activePoi === p.id ? " active" : ""}`;
      content.textContent = p.label;
      const icon = L.divIcon({ className: "estate-poi-marker", html: content, iconSize: null, iconAnchor: [8, 4] });
      L.marker([p.lat, p.lng], { icon, title: p.label, zIndexOffset: activePoi === p.id ? 1500 : 1000 })
        .on("click", () => onPoi?.(p.id))
        .addTo(poiLayerRef.current);
    }
  }, [nearby, activePoi, onPoi]);

  useEffect(() => {
    if (process.env.TARO_ENV !== "h5" || !selectionRef.current || !leafletRef.current) return;
    const L = leafletRef.current;
    selectionRef.current.clearLayers();
    if (selectedPoint) {
      L.circleMarker([selectedPoint.lat, selectedPoint.lng], {
        radius: 8,
        color: "white",
        weight: 3,
        fillColor: "#2563eb",
        fillOpacity: 1,
        interactive: false
      }).addTo(selectionRef.current);
    }
  }, [selectedPoint]);

  if (process.env.TARO_ENV !== "h5") {
    const markers = points.map((p) => ({
      id: p.id,
      latitude: p.lat,
      longitude: p.lng,
      title: p.label,
      width: 24,
      height: 24,
      iconPath: ""
    }));
    return (
      <View className={`re-location-map${fill ? " full" : ""}`}>
        <TaroMap
          className="map-surface"
          latitude={center.lat}
          longitude={center.lng}
          scale={Math.min(18, Math.max(3, Math.round(zoom)))}
          markers={markers}
          onTap={(e: any) => {
            if (picking && e?.detail?.longitude && e?.detail?.latitude) {
              onPick?.({ lng: Number(e.detail.longitude), lat: Number(e.detail.latitude) });
            }
          }}
          onMarkerTap={(e: any) => {
            const id = Number(e?.detail?.markerId);
            if (id) onSelect?.(id);
          }}
          onError={() => undefined}
        />
      </View>
    );
  }

  return (
    <View className={`re-location-map${fill ? " full" : ""}`}>
      <View id={mapDomId} className="map-surface" />
      {baseStatus.progress ? (
        <View className="estate-map-progress">
          <View className="estate-map-progress-label">
            <Text>{baseStatus.progress.label}</Text>
            {baseStatus.progress.percent != null && <Text>{baseStatus.progress.percent}%</Text>}
          </View>
          <View className="estate-map-progress-track">
            <View
              className={`estate-map-progress-fill${baseStatus.progress.percent == null ? " is-indeterminate" : ""}`}
              style={baseStatus.progress.percent == null ? undefined : { width: `${baseStatus.progress.percent}%` }}
            />
          </View>
        </View>
      ) : baseStatus.warning ? (
        <View className="map-issue">
          <Text>{baseStatus.warning}</Text>
          <Button size="mini" onClick={() => setRetry((r) => r + 1)}>
            重试底图
          </Button>
        </View>
      ) : null}
    </View>
  );
}

export default ReLocationMap;
