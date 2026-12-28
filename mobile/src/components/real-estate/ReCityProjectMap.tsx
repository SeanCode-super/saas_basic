import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Taro from "@tarojs/taro";
import { Button, Input, ScrollView, Text, Textarea, View } from "@tarojs/components";
import {
  cityKey,
  displayProjectCity,
  parseSalesCityNames,
  projectHasMapPoint,
  projectInventoryLabel,
  projectMapPriceLabel,
  projectSaleModeLabel,
  readCityDirectory,
  type ProjectCity,
  type ProjectDirectoryItem
} from "../../../../shared/real-estate/project-directory";
import {
  CITY_OVERVIEW_ZOOM,
  cityOverviewBounds,
  cityViewportCenter
} from "../../../../shared/real-estate/city-viewports";
import { inventoryStamp, type ProjectInventory } from "../../../../shared/real-estate/project";
import type { ProjectPoi } from "@/utils/re-nearby";
import {
  apiDisplayCoordinate,
  apiGetReProject,
  apiReCityProjectPage,
  apiReProjectCities
} from "@/services/real-estate";
import { request } from "@/services/request";
import { hasReAction } from "@/utils/re-navigation";
import { isOfflineNetworkError } from "@/utils/re-offline-cache";
import { mapPoint, type MapPoint } from "@/utils/re-project-location";
import {
  freshProjectPreview,
  type MapProjectPreview,
  type MapReturnState
} from "@/utils/re-city-map";
import AppIcon from "@/components/AppIcon";
import ReMobileNav from "./ReMobileNav";
import { ReLocationMap, type ReLocationViewport } from "./ReLocationMap";
import { ReMapProjectPanel } from "./ReMapProjectPanel";
import "./mobile-maps.scss";

export interface ReCityProjectMapProps {
  initial: MapReturnState;
  visible: boolean;
  onDetail: (leaf: string, id: number, state: MapReturnState) => void;
  onArchive: (state: MapReturnState) => void;
  onIntake?: () => void;
  onCreate: (state: MapReturnState) => void;
}

const COUNTRY_VIEW: MapPoint = { lng: 104, lat: 35 };
type Bounds = [MapPoint, MapPoint];

function locationText(p: ProjectDirectoryItem) {
  const district = (p.district || "").trim();
  const address = (p.address || "").trim();
  if (district && address) {
    if (address.startsWith(district)) {
      const rest = address.slice(district.length).replace(/^[\s·\-—、,，]+/, "");
      return rest ? `${district} · ${rest}` : district;
    }
    return `${district} · ${address}`;
  }
  return district || address || displayProjectCity(p.city);
}

async function loadLinkedProject(id: number): Promise<ProjectDirectoryItem> {
  const detail = await apiGetReProject(id, false, true);
  const raw = mapPoint(detail.longitude, detail.latitude);
  const [w, g, b] = raw
    ? await Promise.all(["WGS84", "GCJ02", "BD09"].map((t) => apiDisplayCoordinate(raw, detail.coordSystem || "GCJ02", t)))
    : [];
  return {
    ...detail,
    projectId: detail.id,
    wgs84Lng: w?.lng,
    wgs84Lat: w?.lat,
    gcj02Lng: g?.lng,
    gcj02Lat: g?.lat,
    bd09Lng: b?.lng,
    bd09Lat: b?.lat,
    hasModel: !!detail.sandtable,
    availableUnitCount: detail.inventory?.availableUnits ?? 0,
    totalUnitCount: detail.inventory?.totalUnits ?? 0,
    minTotalPrice: detail.inventory?.minPrice,
    maxTotalPrice: detail.inventory?.maxPrice
  };
}

export function ReCityProjectMap({
  initial,
  visible,
  onDetail,
  onArchive,
  onIntake,
  onCreate
}: ReCityProjectMapProps) {
  const [city, setCity] = useState(() => displayProjectCity(initial.city));
  const [keyword, setKeyword] = useState(initial.keyword);
  const [draftKeyword, setDraftKeyword] = useState(initial.keyword);
  const [rows, setRows] = useState<ProjectDirectoryItem[]>([]);
  const [cities, setCities] = useState<ProjectCity[]>([]);
  const [citiesReady, setCitiesReady] = useState(false);
  const [selectedId, setSelectedId] = useState<number | undefined>(initial.focusId);
  const [groupIds, setGroupIds] = useState<number[]>([]);
  const [listOpen, setListOpen] = useState(initial.listOpen);
  const [listLimit, setListLimit] = useState(30);
  const [preview, setPreview] = useState<MapProjectPreview>(initial.preview || freshProjectPreview());
  const [stockRevision, setStockRevision] = useState("");
  const [choosingCity, setChoosingCity] = useState(false);
  const [cityKeyword, setCityKeyword] = useState("");
  const [cityIssue, setCityIssue] = useState("");
  const [issue, setIssue] = useState("");
  const [inventoryIssue, setInventoryIssue] = useState("");
  const [editingCities, setEditingCities] = useState(false);
  const [savingCities, setSavingCities] = useState(false);
  const [cityDraft, setCityDraft] = useState("");
  const [editorIssue, setEditorIssue] = useState("");
  const [cityBaseline, setCityBaseline] = useState<string[] | undefined>(undefined);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [linkedProject, setLinkedProject] = useState<ProjectDirectoryItem | undefined>(undefined);
  const [linkIssue, setLinkIssue] = useState("");
  const [poiRows, setPoiRows] = useState<ProjectPoi[]>([]);

  const cityCenter = useMemo(() => cityViewportCenter(city), [city]);
  const [camera, setCamera] = useState<{ center: MapPoint; zoom: number; bounds: Bounds | null; revision: number }>(() => ({
    center: initial.view || cityViewportCenter(displayProjectCity(initial.city)) || COUNTRY_VIEW,
    zoom: initial.view?.zoom || (cityViewportCenter(displayProjectCity(initial.city)) ? CITY_OVERVIEW_ZOOM : 4),
    bounds: null,
    revision: 0
  }));

  const viewportRef = useRef<ReLocationViewport | undefined>(undefined);
  const requestIdRef = useRef(0);
  const cityRequestRef = useRef(0);
  const editorRequestRef = useRef(0);
  const inventoryTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const rotationRef = useRef(0);
  const openedRef = useRef(false);
  const lastDirectoryReadRef = useRef(0);
  const cityCamerasRef = useRef(new Map<string, { center: MapPoint; zoom: number; bounds: Bounds | null }>());

  const selected = useMemo(
    () =>
      rows.find((p) => p.projectId === selectedId) ||
      (linkedProject?.projectId === selectedId ? linkedProject : undefined),
    [rows, selectedId, linkedProject]
  );

  const poiPins = useMemo(
    () =>
      preview.tab === "nearby" && selected
        ? poiRows
            .filter((p) => p.projectId === selectedId)
            .flatMap((p) => {
              const pos = mapPoint(p.wgs84Lng, p.wgs84Lat);
              return pos ? [{ id: p.id, ...pos, label: p.poiName, adverse: p.adverseFlag }] : [];
            })
        : [],
    [preview.tab, selected, poiRows, selectedId]
  );

  const listed = useMemo(
    () => (groupIds.length ? rows.filter((p) => groupIds.includes(p.projectId)) : rows),
    [rows, groupIds]
  );
  const plotted = useMemo(
    () => (selected && !rows.some((r) => r.projectId === selectedId) ? [...rows, selected] : rows),
    [rows, selected, selectedId]
  );
  const points = useMemo(
    () =>
      plotted.filter(projectHasMapPoint).map((p) => ({
        id: p.projectId,
        lng: p.wgs84Lng!,
        lat: p.wgs84Lat!,
        label: p.projectName,
        available: p.availableUnitCount,
        total: p.totalUnitCount,
        price: projectMapPriceLabel(p)
      })),
    [plotted]
  );

  const canCreate = status === "ready" && hasReAction("unit");
  const nationalView =
    !cityCenter &&
    status === "ready" &&
    !points.length &&
    camera.zoom === 4 &&
    camera.center.lng === COUNTRY_VIEW.lng &&
    camera.center.lat === COUNTRY_VIEW.lat;

  const availableCities = useMemo(
    () => cities.filter((row) => row.city.includes(cityKeyword.trim())),
    [cities, cityKeyword]
  );

  const setCameraState = useCallback((center: MapPoint, zoom: number, bounds: Bounds | null = null) => {
    viewportRef.current = undefined;
    setCamera((prev) => ({ center, zoom, bounds, revision: prev.revision + 1 }));
  }, []);

  const fitProjects = useCallback(
    (ptsOverride?: typeof points, cityOverride?: string, kwOverride?: string) => {
      const pts = ptsOverride ?? points;
      const curCity = cityOverride ?? city;
      const curKw = kwOverride ?? keyword;
      const cc = cityViewportCenter(curCity);
      if (!pts.length) {
        const previous = curKw ? cityCamerasRef.current.get(cityKey(curCity)) : undefined;
        if (previous) setCameraState(previous.center, previous.zoom, previous.bounds);
        else setCameraState(cc || COUNTRY_VIEW, cc ? CITY_OVERVIEW_ZOOM : 4);
        return;
      }
      const bounds = cityOverviewBounds(cc, pts);
      const center =
        cc ||
        (bounds
          ? { lng: (bounds[0].lng + bounds[1].lng) / 2, lat: (bounds[0].lat + bounds[1].lat) / 2 }
          : pts[0]);
      setCameraState(center, CITY_OVERVIEW_ZOOM, bounds);
      if (!curKw) cityCamerasRef.current.set(cityKey(curCity), { center, zoom: CITY_OVERVIEW_ZOOM, bounds });
    },
    [points, city, keyword, setCameraState]
  );

  const patchPreview = useCallback((patch: Partial<MapProjectPreview>) => {
    setPreview((prev) => ({ ...prev, ...patch }));
  }, []);

  const currentState = useCallback((): MapReturnState => {
    const vp = viewportRef.current;
    return {
      city,
      keyword,
      focusId: selectedId,
      listOpen,
      preview: selectedId ? { ...preview } : undefined,
      view: vp ? { lng: vp.lng, lat: vp.lat, zoom: vp.zoom } : { ...camera.center, zoom: camera.zoom }
    };
  }, [city, keyword, selectedId, listOpen, preview, camera]);

  const showList = useCallback(() => {
    setLinkIssue("");
    setLinkedProject(undefined);
    setPoiRows([]);
    setPreview(freshProjectPreview());
    setStockRevision("");
    setSelectedId(undefined);
    setGroupIds([]);
    setListLimit(30);
  }, []);

  const selectProject = useCallback(
    (id: number, focus: boolean, listOverride?: ProjectDirectoryItem[]) => {
      const sourceList = listOverride ?? plotted;
      const p = sourceList.find((row) => row.projectId === id);
      if (!p) return;
      if (selectedId !== id) {
        setPreview(freshProjectPreview());
        setStockRevision("");
      }
      setSelectedId(id);
      setListOpen(true);
      setGroupIds([]);
      if (focus && projectHasMapPoint(p)) {
        setCameraState({ lng: p.wgs84Lng!, lat: p.wgs84Lat! }, Math.max(15, viewportRef.current?.zoom || 0));
      } else if (focus) {
        fitProjects();
      }
    },
    [plotted, selectedId, setCameraState, fitProjects]
  );

  const loadRef = useRef<(keepView: boolean, cityOverride?: string, kwOverride?: string) => Promise<void>>(
    async () => {}
  );

  const syncInventory = useCallback(async () => {
    if (Date.now() - lastDirectoryReadRef.current >= 30000) {
      void loadRef.current(true);
      return;
    }
    const generation = requestIdRef.current;
    try {
      const vp = viewportRef.current;
      const vis = points.filter(
        (p) => !vp || (p.lng >= vp.west && p.lng <= vp.east && p.lat >= vp.south && p.lat <= vp.north)
      );
      const ids = new Set<number>();
      if (selectedId) ids.add(selectedId);
      if (listOpen) {
        for (const row of listed.slice(0, Math.min(listLimit, 80))) ids.add(row.projectId);
      }
      for (let i = 0; i < vis.length && ids.size < 200; i++) {
        ids.add(vis[(rotationRef.current + i) % vis.length].id);
      }
      if (vis.length) rotationRef.current = (rotationRef.current + 120) % vis.length;
      if (!ids.size) return;
      const data = await request<ProjectInventory[]>({
        url: "/api/real-estate/inventory-summaries",
        params: { projectIds: [...ids].join(",") },
        silent: true
      });
      if (generation !== requestIdRef.current || !visible) return;
      const byId = new Map(data.map((r) => [r.projectId, r]));
      const cur = selectedId ? byId.get(selectedId) : undefined;
      if (cur) setStockRevision(inventoryStamp(cur));
      setRows((prev) =>
        prev.map((p) => {
          const count = byId.get(p.projectId);
          return count
            ? {
                ...p,
                availableUnitCount: count.availableUnits,
                totalUnitCount: count.totalUnits,
                minTotalPrice: count.minPrice,
                maxTotalPrice: count.maxPrice
              }
            : p;
        })
      );
      setInventoryIssue("");
    } catch (error: any) {
      if (generation !== requestIdRef.current || !visible) return;
      if (error?.statusCode === 401 || error?.statusCode === 403) {
        setRows([]);
        setSelectedId(undefined);
        setStatus("error");
        setIssue("当前账号已无法查看项目，请重新加载。");
      } else {
        setInventoryIssue("房态同步中断，当前显示上次读取的套数。");
      }
    } finally {
      if (generation === requestIdRef.current && visible) {
        clearTimeout(inventoryTimerRef.current);
        inventoryTimerRef.current = setTimeout(() => void syncInventory(), rows.length ? 6000 : 30000);
      }
    }
  }, [points, selectedId, listOpen, listed, listLimit, visible, rows.length]);

  const load = useCallback(
    async (keepView: boolean, cityOverride?: string, kwOverride?: string) => {
      const generation = ++requestIdRef.current;
      const scope = cityOverride ?? city;
      const q = kwOverride ?? keyword;
      clearTimeout(inventoryTimerRef.current);
      setIssue("");
      setInventoryIssue("");
      if (!keepView || status !== "ready") setStatus("loading");
      if (!scope) {
        setRows([]);
        setStatus("ready");
        return;
      }
      try {
        const result = await readCityDirectory(async (before) => {
          if (generation !== requestIdRef.current || !visible) throw new Error("旧查询");
          return apiReCityProjectPage(scope, q, before);
        });
        if (generation !== requestIdRef.current || !visible) return;
        setRows(result);
        setStatus("ready");
        lastDirectoryReadRef.current = Date.now();

        let nextSelected = result.find((p) => p.projectId === selectedId);
        if (selectedId && !nextSelected) {
          try {
            const record = await loadLinkedProject(selectedId);
            if (generation !== requestIdRef.current) return;
            setLinkedProject(record);
            nextSelected = record;
            if (cityKey(record.city) !== cityKey(scope)) {
              const nextCity = displayProjectCity(record.city);
              setCity(nextCity);
              void loadRef.current(false, nextCity, q);
              return;
            }
          } catch (e: any) {
            if (generation !== requestIdRef.current) return;
            setLinkedProject(undefined);
            setSelectedId(undefined);
            setLinkIssue(
              e?.statusCode === 403 || e?.statusCode === 404
                ? "该楼盘已移除或当前岗位无法查看。"
                : "关联楼盘暂未能读取，请重试。"
            );
          }
        } else {
          setLinkedProject(undefined);
        }

        if (!keepView) {
          if (nextSelected && projectHasMapPoint(nextSelected)) {
            setCameraState(
              { lng: nextSelected.wgs84Lng!, lat: nextSelected.wgs84Lat! },
              Math.max(15, viewportRef.current?.zoom || 0)
            );
          } else {
            const pts = result.filter(projectHasMapPoint).map((p) => ({
              id: p.projectId,
              lng: p.wgs84Lng!,
              lat: p.wgs84Lat!,
              label: p.projectName,
              available: p.availableUnitCount,
              total: p.totalUnitCount,
              price: projectMapPriceLabel(p)
            }));
            fitProjects(pts, scope, q);
          }
        }
        clearTimeout(inventoryTimerRef.current);
        inventoryTimerRef.current = setTimeout(() => void syncInventory(), result.length ? 6000 : 30000);
      } catch (error: any) {
        if (generation !== requestIdRef.current || !visible) return;
        if (keepView && status === "ready" && (isOfflineNetworkError(error) || error?.statusCode >= 500)) {
          setInventoryIssue("楼盘和房态暂未更新，当前为上次读取的数据。");
          return;
        }
        setRows([]);
        setSelectedId(undefined);
        setStatus("error");
        setIssue(
          error?.statusCode === 404
            ? "当前房产服务尚未提供城市项目地图，请联系管理员更新。"
            : error?.message || "楼盘目录读取失败。"
        );
      }
    },
    [city, keyword, status, visible, selectedId, setCameraState, fitProjects, syncInventory]
  );
  loadRef.current = load;

  const chooseCity = useCallback(
    (value: string) => {
      setChoosingCity(false);
      if (cityKey(value) === cityKey(city)) return;
      const nextCity = displayProjectCity(value);
      setCity(nextCity);
      const known = cityCamerasRef.current.get(cityKey(nextCity));
      const cc = cityViewportCenter(nextCity);
      if (known) setCameraState(known.center, known.zoom, known.bounds);
      else setCameraState(cc || COUNTRY_VIEW, cc ? CITY_OVERVIEW_ZOOM : 4);
      showList();
      setListOpen(true);
      setRows([]);
      viewportRef.current = undefined;
      void loadRef.current(false, nextCity, keyword);
    },
    [city, keyword, setCameraState, showList]
  );

  const loadCities = useCallback(async () => {
    const generation = ++cityRequestRef.current;
    try {
      const result = await apiReProjectCities();
      if (generation !== cityRequestRef.current) return;
      setCities(result);
      setCitiesReady(true);
      setCityIssue("");
      if (!selectedId && !result.some((row) => cityKey(row.city) === cityKey(city))) {
        const nextCity = displayProjectCity(result[0]?.city || "");
        if (nextCity) {
          setCity(nextCity);
          void loadRef.current(false, nextCity, keyword);
        }
      }
    } catch {
      if (generation === cityRequestRef.current) setCityIssue("城市目录暂未读取。");
    }
  }, [selectedId, city, keyword]);

  useEffect(() => {
    if (!visible) {
      requestIdRef.current++;
      cityRequestRef.current++;
      clearTimeout(inventoryTimerRef.current);
      return;
    }
    const keep = openedRef.current || Boolean(initial.view);
    openedRef.current = true;
    void loadCities();
    void loadRef.current(keep);
    return () => {
      clearTimeout(inventoryTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  useEffect(() => {
    const onProjectSaved = (state: MapReturnState) => {
      setPreview(freshProjectPreview());
      setStockRevision("");
      setCity(state.city);
      setKeyword("");
      setDraftKeyword("");
      setRows([]);
      setSelectedId(state.focusId);
      setGroupIds([]);
      setListOpen(true);
      openedRef.current = false;
      viewportRef.current = undefined;
      void loadRef.current(false, state.city, "");
    };
    Taro.eventCenter.on("re-city-project-saved", onProjectSaved);
    return () => {
      Taro.eventCenter.off("re-city-project-saved", onProjectSaved);
    };
  }, []);

  const submitSearch = () => {
    const kw = draftKeyword.trim();
    setKeyword(kw);
    showList();
    setListOpen(true);
    setRows([]);
    viewportRef.current = undefined;
    void loadRef.current(false, city, kw);
  };

  const clearSearch = () => {
    setDraftKeyword("");
    setKeyword("");
    showList();
    setListOpen(true);
    setRows([]);
    viewportRef.current = undefined;
    void loadRef.current(false, city, "");
  };

  const showWholeCity = () => {
    showList();
    if (keyword) clearSearch();
    else fitProjects();
  };

  const editCities = async () => {
    const ticket = ++editorRequestRef.current;
    setEditingCities(true);
    setEditorIssue("");
    setCityBaseline(undefined);
    try {
      const names = await request<string[]>({ url: "/api/real-estate/map/sales-cities", silent: true });
      if (ticket === editorRequestRef.current) {
        setCityDraft(names.join("\n"));
        setCityBaseline(names);
      }
    } catch (error: any) {
      if (ticket === editorRequestRef.current) setEditorIssue(error?.message || "城市设置读取失败");
    }
  };

  const saveCities = async () => {
    if (!cityBaseline || savingCities) return;
    setSavingCities(true);
    setEditorIssue("");
    try {
      await request({
        url: "/api/real-estate/map/sales-cities",
        method: "PUT",
        silent: true,
        data: { previous: cityBaseline, cities: parseSalesCityNames(cityDraft) }
      });
      setEditingCities(false);
      await loadCities();
      void Taro.showToast({ title: "已保存在售城市", icon: "success" });
    } catch (error: any) {
      setEditorIssue(error?.message || "城市设置保存失败");
    } finally {
      setSavingCities(false);
    }
  };

  const handleExitMap = useCallback(() => {
    const pages = Taro.getCurrentPages();
    for (let i = pages.length - 2; i >= 0; i--) {
      const p = pages[i] as any;
      const route = String(p?.route || p?.path || p?.$taroPath || "")
        .split("?")[0]
        .replace(/^\/+/, "");
      if (route && route !== "pages/real-estate/projects") {
        const delta = pages.length - 1 - i;
        void Taro.navigateBack({ delta }).catch(() => {
          void Taro.switchTab({ url: "/pages/index/index" });
        });
        return;
      }
    }
    void Taro.switchTab({ url: "/pages/index/index" });
  }, []);

  return (
    <View className={`project-atlas${visible ? " atlas-visible" : ""}`}>
      <ReMobileNav active="projects" title="在售项目" onReturn={handleExitMap} />

      <View className="atlas-stage">
        <View className="atlas-canvas">
          <ReLocationMap
            center={camera.center}
            zoom={camera.zoom}
            fitBounds={camera.bounds}
            cameraRevision={camera.revision}
            points={points}
            nearby={poiPins}
            activePoi={preview.poiId}
            focusId={selected?.projectId}
            city={city}
            fill
            onPoi={(id) => {
              const p = poiRows.find((r) => r.id === id);
              if (p) {
                setListOpen(true);
                const pt = mapPoint(p.wgs84Lng, p.wgs84Lat);
                patchPreview({ poiId: p.id });
                if (pt) setCameraState(pt, 16);
              }
            }}
            onSelect={(id) => selectProject(id, true)}
            onGroup={(ids) => {
              setSelectedId(undefined);
              setGroupIds(ids);
              setListOpen(true);
              setListLimit(30);
            }}
            onViewport={(view) => {
              viewportRef.current = view;
            }}
          />

          <View className="atlas-search-float">
            <View className="atlas-search">
              <Button
                className="city-control"
                onClick={() => {
                  setCityKeyword("");
                  setEditingCities(false);
                  setChoosingCity(true);
                  void loadCities();
                }}
              >
                <Text className="city-control-text">{city || "选择城市"}</Text>
                <AppIcon name="chevron-down" size={12} />
              </Button>
              <View className="atlas-search-sep" />
              <View className="search-field">
                <Input
                  value={draftKeyword}
                  onInput={(e) => setDraftKeyword(e.detail.value)}
                  maxlength={120}
                  placeholder="搜楼盘名、板块或地址"
                  confirmType="search"
                  onConfirm={submitSearch}
                />
                {(draftKeyword || keyword) && (
                  <Button className="atlas-clear" onClick={clearSearch}>
                    <AppIcon name="close" size={13} />
                  </Button>
                )}
              </View>
              <Button className="search-submit" onClick={submitSearch}>
                搜索
              </Button>
            </View>
          </View>

          <Button className="city-reset" onClick={showWholeCity}>
            <AppIcon name="locate" size={13} />
            <Text>全市视图</Text>
          </Button>
          {nationalView && <Text className="viewport-note">该城市暂无楼盘位置，地图显示全国范围。</Text>}
        </View>
      </View>

      <View className={`project-sheet${!listOpen ? " closed" : ""}${selected ? " viewing" : ""}`}>
        <View className="sheet-grabber-wrap" onClick={() => setListOpen((v) => !v)}>
          <View className="sheet-grabber" />
        </View>
        <View className="sheet-heading">
          {selected && (
            <Button className="back-list" onClick={showList}>
              <AppIcon name="chevron-left" size={15} />
              <Text>列表</Text>
            </Button>
          )}
          <Button className="sheet-toggle" onClick={() => setListOpen((v) => !v)}>
            <Text className="sheet-title">
              {selected ? selected.projectName : groupIds.length ? "该位置的楼盘" : "在售楼盘"}
            </Text>
            {!selected && status === "ready" && <Text className="sheet-count">{listed.length}</Text>}
            <View className={`sheet-chevron${listOpen ? " expanded" : ""}`}>
              <AppIcon name="chevron-down" size={13} />
            </View>
          </Button>
          {selected ? (
            <Button
              className="open-project-details"
              onClick={() => onDetail(preview.tab, selected.projectId, currentState())}
            >
              <Text>详情</Text>
              <AppIcon name="chevron-right" size={12} />
            </Button>
          ) : (
            <View className="sheet-head-actions">
              <Button className="atlas-link archive-link" onClick={() => onArchive(currentState())}>
                台账
              </Button>
              {canCreate && onIntake && (
                <Button className="atlas-link archive-link" onClick={onIntake}>资料建盘</Button>
              )}
              {canCreate && (
                <Button className="create-project" onClick={() => onCreate(currentState())}>
                  <AppIcon name="plus" size={12} />
                  <Text>新建</Text>
                </Button>
              )}
            </View>
          )}
        </View>

        {linkIssue && <Text className="atlas-note">{linkIssue}</Text>}
        {inventoryIssue && <Text className="atlas-note">{inventoryIssue}</Text>}

        {selected && listOpen && status === "ready" ? (
          <ReMapProjectPanel
            key={`panel-${selected.projectId}`}
            project={selected}
            state={preview}
            visible={visible}
            stockRevision={stockRevision}
            onState={patchPreview}
            onPois={(nextPois) => setPoiRows(nextPois.filter((p) => p.projectId === selectedId))}
            onFocusPoi={(row) => {
              if (row.projectId !== selectedId) return;
              const point = mapPoint(row.wgs84Lng, row.wgs84Lat);
              patchPreview({ poiId: row.id });
              if (point) setCameraState(point, 16);
            }}
          />
        ) : listOpen ? (
          <View className="sheet-scroll">
            {status === "loading" ? (
              <View className="sheet-message">正在读取{city}的在售楼盘…</View>
            ) : status === "error" ? (
              <View className="sheet-message">
                <Text>{issue}</Text>
                <Button className="atlas-link" onClick={() => void load(false)}>
                  重新加载
                </Button>
              </View>
            ) : !listed.length ? (
              <View className="sheet-message">
                <Text>
                  {keyword ? `本市没有符合“${keyword}”的在售楼盘。` : `${city}暂无已登记的在售楼盘。`}
                </Text>
                {keyword && (
                  <Button className="atlas-link" onClick={clearSearch}>
                    查看全市楼盘
                  </Button>
                )}
              </View>
            ) : (
              <View>
                {groupIds.length > 0 && (
                  <Button className="back-list" onClick={showList}>
                    ‹ 全部搜索结果
                  </Button>
                )}
                {!points.length && <Text className="atlas-note">本市这些楼盘的位置待补，可在下方打开资料。</Text>}
                {listed.slice(0, listLimit).map((row, idx) => (
                  <View
                    key={`city-proj-${row.projectId}-${idx}`}
                    className="project-choice"
                    onClick={() => selectProject(row.projectId, true)}
                  >
                    <View className="choice-icon">
                      <AppIcon name="building" size={18} />
                    </View>
                    <View className="choice-main">
                      <View className="choice-title-row">
                        <Text className="project-name">{row.projectName}</Text>
                        <View className="choice-badges">
                          <Text className="choice-stock-badge">{projectInventoryLabel(row)}</Text>
                          {!projectHasMapPoint(row) ? (
                            <Text className="choice-tag warn">待定位</Text>
                          ) : (
                            <Text className="choice-tag">{projectSaleModeLabel(row.saleMode)}</Text>
                          )}
                        </View>
                      </View>
                      <Text className="project-location">{locationText(row)}</Text>
                      {projectMapPriceLabel(row) && (
                        <Text className="choice-price">{projectMapPriceLabel(row)}</Text>
                      )}
                    </View>
                    <View className="row-chevron">
                      <AppIcon name="chevron-right" size={14} />
                    </View>
                  </View>
                ))}
                {listed.length > listLimit && (
                  <Button className="atlas-link more" onClick={() => setListLimit((l) => l + 30)}>
                    显示更多楼盘
                  </Button>
                )}
              </View>
            )}
          </View>
        ) : null}
      </View>

      {choosingCity && (
        <View className="city-overlay" onClick={() => setChoosingCity(false)}>
          <View className="city-dialog" onClick={(e) => e.stopPropagation()}>
            <View className="dialog-heading">
              <Text>{editingCities ? "管理在售城市" : "切换项目城市"}</Text>
              <Button className="atlas-link" onClick={() => setChoosingCity(false)}>
                关闭
              </Button>
            </View>
            {editingCities ? (
              <>
                <Text className="atlas-note">每行一个城市。已有在售楼盘的城市会自动显示。</Text>
                {cityBaseline ? (
                  <Textarea
                    value={cityDraft}
                    onInput={(e) => setCityDraft(e.detail.value)}
                    className="city-editor"
                    maxlength={-1}
                    disabled={savingCities}
                    placeholder="每行一个城市"
                  />
                ) : !editorIssue ? (
                  <Text className="atlas-note">正在读取城市设置…</Text>
                ) : null}
                {editorIssue && <Text className="atlas-note">{editorIssue}</Text>}
                <View className="city-edit-actions">
                  <Button className="atlas-link" disabled={savingCities} onClick={() => void editCities()}>
                    重新读取
                  </Button>
                  <Button
                    className="create-project"
                    disabled={!cityBaseline || savingCities}
                    onClick={() => void saveCities()}
                  >
                    保存在售城市
                  </Button>
                </View>
              </>
            ) : (
              <>
                {cities.length > 5 && (
                  <Input
                    value={cityKeyword}
                    onInput={(e) => setCityKeyword(e.detail.value)}
                    placeholder="搜索在售城市"
                  />
                )}
                {cityIssue && (
                  <Text className="atlas-note">
                    {cityIssue}
                    <Button className="atlas-link" onClick={() => void loadCities()}>
                      重新读取城市
                    </Button>
                  </Text>
                )}
                <ScrollView scrollY className="city-options">
                  {availableCities.map((row, idx) => (
                    <Button
                      key={`city-${row.city}-${idx}`}
                      className={`city-option${cityKey(row.city) === cityKey(city) ? " is-active" : ""}`}
                      onClick={() => chooseCity(row.city)}
                    >
                      <Text>{row.city}</Text>
                      {cityKey(row.city) === cityKey(city) ? (
                        <AppIcon name="check" size={18} />
                      ) : (
                        <Text className="city-quantity">{row.projectCount} 个在售项目</Text>
                      )}
                    </Button>
                  ))}
                  {!availableCities.length && !cityIssue && (
                    <Text className="atlas-note">
                      {!citiesReady ? "正在读取城市…" : cityKeyword ? "没有匹配的城市。" : "暂无在售城市。"}
                    </Text>
                  )}
                </ScrollView>
                {hasReAction("governance") && (
                  <Button className="atlas-link" onClick={() => void editCities()}>
                    管理在售城市
                  </Button>
                )}
              </>
            )}
          </View>
        </View>
      )}
    </View>
  );
}

export default ReCityProjectMap;
