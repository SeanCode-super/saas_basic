import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { toast } from "sonner";
import { X } from "lucide-react";
import { Button, Input, SegmentedTabs } from "@saas-basics/ui";
import {
  reDisplayCoordinate,
  reverseReGeocode,
  searchRePlaces,
  type ReCommunityPlaceItem,
  type RePlaceSearchResult,
  type ReTenantMapConfig
} from "../../api/real-estate";
import { DEFAULT_MAP_ZOOM, DEFAULT_PROJECT_CITY } from "../../../../../shared/real-estate/map-location";
import { cityViewportCenter } from "../../../../../shared/real-estate/city-viewports";
import { cityBasemap, initialBasemapStatus, type BasemapStatus } from "../../../../../shared/real-estate/city-basemap";
import "../../../../../shared/real-estate/reference-labels.css";
import "./real-estate-map.css";
import { cityBaseProvider, configureProjectBasemap } from "./project-map-tiles";
import { ReBaiduBaseMap, type BaiduMapPoint } from "./ReBaiduBaseMap";
import { ReMapLoadStatus } from "./ReMapLoadStatus";

export interface ProjectLocationValue {
  projectName?: string;
  city: string;
  district: string;
  address: string;
  salesOfficeAddress: string;
  longitude?: number;
  latitude?: number;
  coordSystem?: string;
  communityName?: string;
}

export interface ReProjectLocationPickerProps {
  value: ProjectLocationValue;
  config: ReTenantMapConfig;
  visible?: boolean;
  onChange: (value: ProjectLocationValue) => void;
  onAdoptCommunityName?: (name: string, replace?: boolean) => void;
}

const SOURCE_NAMES: Record<string, string> = {
  LOCAL_PROJECT: "已建项目",
  OSM_REGIONAL: "本地地名库",
  OSM: "OpenStreetMap",
  TIANDITU: "天地图",
  AMAP: "高德地图",
  BAIDU: "百度地图"
};

export function ReProjectLocationPicker({
  value,
  config,
  visible = true,
  onChange,
  onAdoptCommunityName
}: ReProjectLocationPickerProps) {
  const [searchKeyword, setSearchKeyword] = useState("");
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [resolvingPoint, setResolvingPoint] = useState(false);
  const [result, setResult] = useState<RePlaceSearchResult | undefined>(undefined);
  const [searchIssue, setSearchIssue] = useState("");
  const [selectedPlace, setSelectedPlace] = useState<ReCommunityPlaceItem | undefined>(undefined);
  const [layerStyle, setLayerStyle] = useState<"VECTOR" | "SATELLITE">("VECTOR");
  const [baseStatus, setBaseStatus] = useState<BasemapStatus>(initialBasemapStatus);
  const [bdPoints, setBdPoints] = useState<BaiduMapPoint[]>([]);

  const searchCity = useMemo(() => value.city.trim() || DEFAULT_PROJECT_CITY, [value.city]);
  const baidu = config.mapProvider === "BAIDU";
  const displayCoordSystem = useCallback((): "GCJ02" | "WGS84" | "BD09" => {
    return config.mapProvider === "BAIDU" ? "BD09" : config.mapProvider === "AMAP" ? "GCJ02" : "WGS84";
  }, [config.mapProvider]);

  const cityCenter = useMemo(
    () => cityViewportCenter(searchCity, displayCoordSystem()),
    [searchCity, displayCoordSystem]
  );

  const usesOsm = useMemo(
    () => Boolean(result?.items.some((p) => p.source.startsWith("OSM")) || selectedPlace?.source.startsWith("OSM")),
    [result, selectedPlace]
  );

  const sourceLink = useMemo(() => {
    const url = selectedPlace?.sourceUrl;
    return url && /^https:\/\/www\.openstreetmap\.org\/(?:way|node|relation)\/\d+\/?$/.test(url) ? url : "";
  }, [selectedPlace]);

  const mapElRef = useRef<HTMLDivElement>(null);
  const leafletModRef = useRef<typeof import("leaflet") | null>(null);
  const mapInstanceRef = useRef<import("leaflet").Map | null>(null);
  const basemapRef = useRef<ReturnType<typeof cityBasemap> | undefined>(undefined);
  const pinMarkerRef = useRef<import("leaflet").Marker | null>(null);
  const resizeObserverRef = useRef<ResizeObserver | undefined>(undefined);
  const searchGenerationRef = useRef(0);
  const coordGenerationRef = useRef(0);
  const pickedGenerationRef = useRef(0);

  const latestRef = useRef({
    value,
    config,
    searchCity,
    cityCenter,
    baidu,
    layerStyle,
    onChange,
    onAdoptCommunityName,
    displayCoordSystem
  });
  latestRef.current = {
    value,
    config,
    searchCity,
    cityCenter,
    baidu,
    layerStyle,
    onChange,
    onAdoptCommunityName,
    displayCoordSystem
  };

  const handlePickedCoordinateRef = useRef<(lng: number, lat: number, coordSys: string) => Promise<void>>(
    async () => {}
  );

  const updatePinOnMap = useCallback((lng: number, lat: number, fly = true) => {
    const L = leafletModRef.current;
    const mapInstance = mapInstanceRef.current;
    if (!L || !mapInstance) return;
    if (pinMarkerRef.current) {
      pinMarkerRef.current.setLatLng([lat, lng]);
    } else {
      const icon = L.divIcon({
        html: `<div class="re-picker-pin">项目定位</div>`,
        className: "re-picker-pin-wrap",
        iconSize: [74, 28],
        iconAnchor: [37, 28]
      });
      const marker = L.marker([lat, lng], { draggable: true, icon }).addTo(mapInstance);
      marker.on("dragend", () => {
        const pos = marker.getLatLng();
        if (pos) {
          void handlePickedCoordinateRef.current(
            Number(pos.lng.toFixed(6)),
            Number(pos.lat.toFixed(6)),
            latestRef.current.displayCoordSystem()
          );
        }
      });
      pinMarkerRef.current = marker;
    }
    if (fly && mapInstance.getContainer().clientWidth && mapInstance.getContainer().clientHeight) {
      mapInstance.flyTo([lat, lng], Math.max(mapInstance.getZoom(), 15), { duration: 0.4 });
    }
  }, []);

  const handlePickedCoordinate = useCallback(
    async (lng: number, lat: number, coordSys: string) => {
      const generation = ++pickedGenerationRef.current;
      setSelectedPlace(undefined);
      const cur = latestRef.current;
      if (!cur.baidu && coordSys === cur.displayCoordSystem()) updatePinOnMap(lng, lat, true);
      setResolvingPoint(true);
      try {
        const rev = await reverseReGeocode(lng, lat, coordSys);
        if (generation !== pickedGenerationRef.current) return;
        const latestVal = latestRef.current.value;
        const address = rev.source === "COORDINATE_ONLY" ? "" : rev.address;
        const currentOffice = latestVal.salesOfficeAddress;
        const nextVal: ProjectLocationValue = {
          ...latestVal,
          city: rev.city || latestVal.city,
          district: rev.district || latestVal.district,
          address: address || latestVal.address,
          salesOfficeAddress:
            currentOffice && currentOffice !== latestVal.address ? currentOffice : address || currentOffice,
          longitude: lng,
          latitude: lat,
          coordSystem: coordSys,
          communityName: rev.communityName || latestVal.communityName
        };
        latestRef.current.onChange(nextVal);
      } catch {
        if (generation !== pickedGenerationRef.current) return;
        const latestVal = latestRef.current.value;
        latestRef.current.onChange({
          ...latestVal,
          longitude: lng,
          latitude: lat,
          coordSystem: coordSys
        });
      } finally {
        if (generation === pickedGenerationRef.current) setResolvingPoint(false);
      }
    },
    [updatePinOnMap]
  );

  handlePickedCoordinateRef.current = handlePickedCoordinate;

  const displayPosition = useCallback(async () => {
    const generation = ++coordGenerationRef.current;
    const cur = latestRef.current;
    const { longitude, latitude, coordSystem } = cur.value;
    if (longitude == null || latitude == null) {
      setBdPoints([]);
      pinMarkerRef.current?.remove();
      pinMarkerRef.current = null;
      if (mapInstanceRef.current) {
        const center = cur.cityCenter;
        mapInstanceRef.current.setView(
          center ? [center.lat, center.lng] : [35, 104],
          center ? DEFAULT_MAP_ZOOM : 4,
          { animate: false }
        );
      }
      return;
    }
    try {
      const sourceSystem = coordSystem || "WGS84";
      const mapSystem = cur.displayCoordSystem();
      const res =
        sourceSystem === mapSystem
          ? { lng: longitude, lat: latitude }
          : await reDisplayCoordinate(longitude, latitude, sourceSystem, mapSystem);
      if (generation !== coordGenerationRef.current) return;
      if (cur.baidu) {
        setBdPoints([{ id: "project", lng: res.lng, lat: res.lat, label: "项目位置", focus: true }]);
      } else {
        updatePinOnMap(res.lng, res.lat);
      }
    } catch {
      if (generation === coordGenerationRef.current) {
        toast.warning("地图坐标换算失败，请核对坐标系后重试");
      }
    }
  }, [updatePinOnMap]);

  const rebuildTileLayers = useCallback(() => {
    const L = leafletModRef.current;
    const mapInstance = mapInstanceRef.current;
    const basemap = basemapRef.current;
    if (!L || !mapInstance || !basemap) return;
    const cur = latestRef.current;
    mapInstance.setMaxZoom(cityBaseProvider(cur.config) === "OSM" ? 19 : 18);
    configureProjectBasemap(basemap, L, cur.config, cur.layerStyle === "SATELLITE", cur.searchCity);
  }, []);

  const stopLeaflet = useCallback(() => {
    resizeObserverRef.current?.disconnect();
    resizeObserverRef.current = undefined;
    basemapRef.current?.dispose();
    basemapRef.current = undefined;
    mapInstanceRef.current?.remove();
    mapInstanceRef.current = null;
    pinMarkerRef.current = null;
  }, []);

  const ensureMapInitialized = useCallback(async () => {
    const container = mapElRef.current;
    if (typeof window === "undefined" || !container) return;
    if (latestRef.current.baidu) {
      await displayPosition();
      return;
    }
    if (!mapInstanceRef.current) {
      await import("leaflet/dist/leaflet.css");
      const L = await import("leaflet");
      if (mapElRef.current !== container || !container.isConnected || latestRef.current.baidu || mapInstanceRef.current) {
        return;
      }
      leafletModRef.current = L;
      const center = latestRef.current.cityCenter;
      const mapInstance = L.map(container, {
        center: center ? [center.lat, center.lng] : [35, 104],
        zoom: center ? DEFAULT_MAP_ZOOM : 4,
        minZoom: 3,
        maxZoom: 19,
        zoomAnimation: false
      });
      mapInstanceRef.current = mapInstance;
      const basemap = cityBasemap(L, mapInstance, new URL("/maps/", document.baseURI).href, (status) => {
        setBaseStatus(status);
      });
      basemapRef.current = basemap;
      mapInstance.on("moveend zoomend resize", () => basemapRef.current?.sync(latestRef.current.searchCity));
      if (typeof ResizeObserver !== "undefined") {
        const ro = new ResizeObserver(() => {
          if (container.clientWidth && container.clientHeight) {
            mapInstanceRef.current?.invalidateSize({ animate: false });
          }
        });
        ro.observe(container);
        resizeObserverRef.current = ro;
      }
      mapInstance.on("click", (evt: import("leaflet").LeafletMouseEvent) => {
        void handlePickedCoordinateRef.current(
          Number(evt.latlng.lng.toFixed(6)),
          Number(evt.latlng.lat.toFixed(6)),
          latestRef.current.displayCoordSystem()
        );
      });
      rebuildTileLayers();
      void displayPosition();
    } else {
      requestAnimationFrame(() => {
        mapInstanceRef.current?.invalidateSize();
        void displayPosition();
      });
    }
  }, [displayPosition, rebuildTileLayers]);

  // Reset search when keyword or searchCity changes
  const prevSearchKeyRef = useRef({ searchKeyword, searchCity });
  useEffect(() => {
    if (
      prevSearchKeyRef.current.searchKeyword !== searchKeyword ||
      prevSearchKeyRef.current.searchCity !== searchCity
    ) {
      prevSearchKeyRef.current = { searchKeyword, searchCity };
      searchGenerationRef.current += 1;
      setSearching(false);
      setResult(undefined);
      setSearchIssue("");
    }
  }, [searchKeyword, searchCity]);

  // Clear stale selection if searchCity diverges from selectedPlace.city
  const prevCityRef = useRef(searchCity);
  useEffect(() => {
    if (prevCityRef.current === searchCity) return;
    prevCityRef.current = searchCity;
    if (!selectedPlace?.city || searchCity.replace(/市$/, "") === selectedPlace.city.replace(/市$/, "")) return;
    const previous = selectedPlace;
    const current = latestRef.current.value;
    setSelectedPlace(undefined);
    latestRef.current.onChange({
      ...current,
      district: current.district === previous.district ? "" : current.district,
      address: current.address === previous.address ? "" : current.address,
      salesOfficeAddress: current.salesOfficeAddress === previous.address ? "" : current.salesOfficeAddress,
      longitude: undefined,
      latitude: undefined,
      communityName: ""
    });
  }, [searchCity, selectedPlace]);

  // Init when visible
  useEffect(() => {
    if (visible !== false) {
      const id = requestAnimationFrame(() => {
        void ensureMapInitialized();
      });
      return () => cancelAnimationFrame(id);
    }
  }, [visible, ensureMapInitialized]);

  // Provider / key / layerStyle changes
  useEffect(() => {
    if (baidu) {
      stopLeaflet();
      return;
    }
    if (!mapInstanceRef.current && visible !== false) {
      void ensureMapInitialized();
    } else {
      rebuildTileLayers();
    }
  }, [baidu, config.mapProvider, config.mapApiKey, layerStyle, visible, stopLeaflet, ensureMapInitialized, rebuildTileLayers]);

  // Coordinate / city changes
  useEffect(() => {
    void displayPosition();
  }, [value.longitude, value.latitude, value.coordSystem, config.mapProvider, searchCity, displayPosition]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      searchGenerationRef.current += 1;
      coordGenerationRef.current += 1;
      pickedGenerationRef.current += 1;
      stopLeaflet();
    };
  }, [stopLeaflet]);

  const doSearchCommunities = async () => {
    const kw = searchKeyword.trim();
    if (!kw) {
      setSearchIssue("请输入小区、街道或地标名称。");
      return;
    }
    if (searching) return;
    const generation = ++searchGenerationRef.current;
    setSearching(true);
    setResult(undefined);
    setSearchIssue("");
    try {
      const response = await searchRePlaces(kw, searchCity);
      if (generation === searchGenerationRef.current) setResult(response);
    } catch (err: unknown) {
      if (generation === searchGenerationRef.current) {
        const msg =
          (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
          "暂时无法查询地点，请重试。";
        setSearchIssue(msg);
      }
    } finally {
      if (generation === searchGenerationRef.current) setSearching(false);
    }
  };

  const searchOnEnter = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter") return;
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    void doSearchCommunities();
  };

  const placeAddress = (item: ReCommunityPlaceItem) => {
    const area = [item.city, item.district].filter(Boolean).join("");
    if (area && item.address?.includes(area)) return item.address;
    return [area, item.address].filter(Boolean).join(" · ");
  };

  const selectCommunity = (item: ReCommunityPlaceItem) => {
    pickedGenerationRef.current += 1;
    setResolvingPoint(false);
    const current = value;
    const previousAddress = selectedPlace?.address;
    const address = item.address || (current.address !== previousAddress ? current.address : "");
    const alreadyPinned =
      current.longitude === item.longitude &&
      current.latitude === item.latitude &&
      current.coordSystem === item.coordSystem;
    setSelectedPlace(item);
    onAdoptCommunityName?.(item.name);
    onChange({
      ...current,
      city: item.city || searchCity,
      district: item.district || "",
      address,
      salesOfficeAddress:
        current.salesOfficeAddress && current.salesOfficeAddress !== previousAddress
          ? current.salesOfficeAddress
          : item.address || "",
      longitude: Number(item.longitude),
      latitude: Number(item.latitude),
      coordSystem: item.coordSystem,
      communityName: item.name
    });
    // A second click on the same result should recenter even if the user has panned away.
    if (alreadyPinned) void displayPosition();
  };

  const locateBrowserCurrent = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      toast.warning("当前浏览器不支持地理定位，请直接搜索小区或点击地图");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        setLocating(false);
        const lng = Number(pos.coords.longitude.toFixed(6));
        const lat = Number(pos.coords.latitude.toFixed(6));
        await handlePickedCoordinate(lng, lat, "WGS84");
      },
      (err) => {
        setLocating(false);
        toast.warning(`定位未授权或超时（${err.message}），请用小区搜索或地图点选`);
      },
      { enableHighAccuracy: true, timeout: 6000 }
    );
  };

  const satelliteDisabled = config.mapProvider === "OSM" || (config.mapProvider === "TIANDITU" && !config.mapApiKey);

  return (
    <div className="re-loc-picker re-map-theme">
      <div className="re-loc-bar">
        <div style={{ flex: 1, minWidth: "220px" }}>
          <Input
            value={searchKeyword}
            onChange={(e) => setSearchKeyword(e.target.value)}
            aria-label="地点关键词"
            placeholder={`在${searchCity}搜小区、街道或地标`}
            onKeyDown={searchOnEnter}
            trailingNode={
              searchKeyword ? (
                <button
                  type="button"
                  aria-label="清空搜索"
                  onClick={() => setSearchKeyword("")}
                  className="text-fg-muted hover:text-fg cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : undefined
            }
          />
        </div>
        <Button variant="primary" size="sm" loading={searching} onClick={() => void doSearchCommunities()}>
          搜索地点
        </Button>
        <Button variant="outline" size="sm" loading={locating} onClick={locateBrowserCurrent}>
          当前位置
        </Button>
        <SegmentedTabs
          size="sm"
          value={layerStyle}
          onChange={setLayerStyle}
          options={[
            { value: "VECTOR", label: "路网" },
            { value: "SATELLITE", label: "影像", disabled: satelliteDisabled }
          ]}
        />
      </div>

      <div className="re-search-feedback" role="status" aria-live="polite">
        {searching ? (
          <span>正在查询{searchCity}的地点…</span>
        ) : searchIssue ? (
          <span className="re-search-issue">{searchIssue}</span>
        ) : result ? (
          <>
            {selectedPlace && result.items.includes(selectedPlace) ? (
              <span>已定位到{selectedPlace.name}。</span>
            ) : result.items.length ? (
              <span>找到 {result.items.length} 个地点，选择一项定位。</span>
            ) : result.status === "COMPLETE" ? (
              <span>
                在{searchCity}未找到「{searchKeyword.trim()}」。可以换个名称，或在地图上点击位置。
              </span>
            ) : null}
            {result.status !== "COMPLETE" && (
              <span className="re-search-issue">{result.message || "部分地图数据暂时无法查询，请稍后重试。"}</span>
            )}
          </>
        ) : null}
      </div>

      {Boolean(result?.items.length) && (
        <div className="re-candidate-list" role="group" aria-label="地点搜索结果">
          {result!.items.map((item) => (
            <button
              key={item.sourceUrl || `${item.source}/${item.name}/${item.longitude}/${item.latitude}`}
              type="button"
              className="re-candidate-item"
              aria-pressed={selectedPlace === item}
              onClick={() => selectCommunity(item)}
            >
              <span className="re-cand-head">
                <strong>{item.name}</strong>
                <span className="re-cand-source">{SOURCE_NAMES[item.source] || item.source}</span>
              </span>
              <span className="re-cand-sub">{[item.placeType, placeAddress(item)].filter(Boolean).join(" · ")}</span>
            </button>
          ))}
        </div>
      )}

      {baidu ? (
        <ReBaiduBaseMap
          apiKey={config.mapApiKey}
          city={searchCity}
          points={bdPoints}
          satellite={layerStyle === "SATELLITE"}
          picking
          onPick={(pt) => void handlePickedCoordinate(pt.lng, pt.lat, "BD09")}
        />
      ) : (
        <div className="re-picker-map-wrap">
          <div ref={mapElRef} className="re-picker-map" />
          <ReMapLoadStatus status={baseStatus} onRetry={() => basemapRef.current?.sync(searchCity, true)} />
        </div>
      )}

      <div className="re-coord-footer">
        {resolvingPoint ? (
          <span className="re-muted">正在识别选中位置的城市、区县与小区名称...</span>
        ) : value.longitude != null && value.latitude != null ? (
          <span className="re-muted">
            {value.communityName && (
              <>
                已选 <strong>{value.communityName}</strong>{" "}
                {value.projectName !== value.communityName && (
                  <Button
                    variant="link"
                    size="xs"
                    onClick={() => onAdoptCommunityName?.(value.communityName!, true)}
                  >
                    填入项目名称
                  </Button>
                )}{" "}
              </>
            )}
            {selectedPlace?.positionPrecision && <span>{selectedPlace.positionPrecision}，可拖动标记微调。 </span>}
            {sourceLink && (
              <a href={sourceLink} target="_blank" rel="noopener noreferrer">
                查看地点来源
              </a>
            )}
            {selectedPlace && !selectedPlace.address && !value.address && (
              <span className="re-missing-address">该地点没有登记街道门牌，可在下方补填项目地址。</span>
            )}
            <small className="re-coordinates">
              {value.longitude}, {value.latitude}（{value.coordSystem || "GCJ02"}）
            </small>
          </span>
        ) : (
          <span className="re-muted">可搜索地点，也可点击地图设置项目位置。</span>
        )}
        {usesOsm && (
          <a
            className="re-data-credit"
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noopener noreferrer"
          >
            地点数据 © OpenStreetMap 贡献者
          </a>
        )}
      </div>
    </div>
  );
}

export default ReProjectLocationPicker;
