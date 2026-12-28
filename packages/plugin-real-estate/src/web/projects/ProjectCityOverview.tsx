import { projectDetailPage } from "./_projectsHelpers";
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent
} from "react";
import { createPortal } from "react-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router-dom";
import {
  ChevronDown,
  ChevronRight,
  Crosshair,
  List,
  MapPin,
  Maximize2,
  Minimize2,
  Plus,
  RefreshCw,
  Search,
  X
} from "lucide-react";
import { Input, Select } from "@saas-basics/ui";
import {
  getReProject,
  listReCityProjects,
  listReProjectCities,
  type ReProjectPoiRow,
  type ReProjectRow,
  type ReTenantMapConfig
} from "../../api/real-estate";
import { DEFAULT_PROJECT_CITY } from "../../../../../shared/real-estate/map-location";
import { RE_QUERY_KEYS } from "../reQueryCache";
import {
  cityKey,
  displayProjectCity,
  projectHasMapPoint,
  type ProjectCity,
  type ProjectDirectoryItem
} from "../../../../../shared/real-estate/project-directory";
import type { ProjectInventoryPage } from "../../../../../shared/real-estate/project-inventory";
import type { MapPick } from "../../../../../shared/real-estate/project-nearby";
import { useProjectsAuth } from "./_projectsHelpers";
import { ProjectMapPanel, type ProjectMapPanelHandle } from "./ProjectMapPanel";
import { CityProjectNearby, type CityProjectNearbyHandle } from "./CityProjectNearby";
import { CityProjectDetails, type CityProjectDetailsHandle, type CityProjectTab } from "./CityProjectDetails";
import "./projects-workspace.css";

export interface ProjectCityOverviewProps {
  config: ReTenantMapConfig;
  configIssue: string;
  canCreate: boolean;
  onCreate: (city: string) => void;
  onIntake?: () => void;
  onEdit: (project: ReProjectRow) => void;
  onReloadConfig: () => void;
  onAddRoom: (project: ReProjectRow, building?: string) => void;
}

export interface ProjectCityOverviewHandle {
  reveal: (project: ReProjectRow) => Promise<void>;
  refreshInventory: (projectId: number) => Promise<void>;
}

function parseMapTab(value: unknown): CityProjectTab {
  return value === "nearby" || value === "model" || value === "inventory" || value === "floorplans"
    ? value
    : "facts";
}

export const ProjectCityOverview = forwardRef<ProjectCityOverviewHandle, ProjectCityOverviewProps>(
  function ProjectCityOverview(props, ref) {
    const { config, configIssue, canCreate, onCreate, onEdit, onReloadConfig, onAddRoom } = props;
    const { identity: owner, hasPermission } = useProjectsAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const searchParams = useMemo(() => new URLSearchParams(location.search), [location.search]);
    const fullPath = `${location.pathname}${location.search}`;

    const initialSaved = useMemo(() => {
      if (typeof window === "undefined") return undefined;
      const past = window.history.state?.reCityProjects;
      return past?.owner === owner && past?.entry === fullPath ? past : undefined;
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const qc = useQueryClient();
    const initialCity = String(initialSaved?.city || searchParams.get("city") || DEFAULT_PROJECT_CITY);
    const cachedCities = qc.getQueryData<ProjectCity[]>(RE_QUERY_KEYS.projectCities());
    const cachedCityRows = qc.getQueryData<ProjectDirectoryItem[]>(RE_QUERY_KEYS.cityProjects(initialCity));
    const [city, setCity] = useState<string>(() => initialCity);
    const [keyword, setKeyword] = useState<string>(() => initialSaved?.keyword || "");
    const [mode, setMode] = useState<string>(() => initialSaved?.mode || "");
    const [pickedId, setPickedId] = useState<number | undefined>(() => {
      const val = Number(initialSaved ? initialSaved.id : searchParams.get("pin"));
      return Number.isSafeInteger(val) && val > 0 ? val : undefined;
    });
    const [pickedTab, setPickedTab] = useState<CityProjectTab>(() =>
      parseMapTab(initialSaved?.tab || searchParams.get("mapTab"))
    );
    const [pickedBuilding, setPickedBuilding] = useState<string>(() =>
      String(initialSaved?.building || searchParams.get("mapBuilding") || "")
    );
    const [pickedSaleable, setPickedSaleable] = useState<boolean>(() =>
      initialSaved ? initialSaved.saleable === true : searchParams.get("mapSaleable") === "1"
    );
    const [listOpen, setListOpen] = useState<boolean>(() => Boolean(initialSaved?.listOpen));
    const [compactSearchOpen, setCompactSearchOpen] = useState(false);
    const [listLimit, setListLimit] = useState(40);
    const [cities, setCities] = useState<ProjectCity[]>(() => cachedCities ?? []);
    const [citiesReady, setCitiesReady] = useState(() => Boolean(cachedCities?.length));
    const [rows, setRows] = useState<ProjectDirectoryItem[]>(() => cachedCityRows ?? []);
    const [ready, setReady] = useState(() => Boolean(cachedCityRows));
    const [busy, setBusy] = useState(false);
    const [dataIssue, setDataIssue] = useState("");
    const [citiesIssue, setCitiesIssue] = useState("");

    const [nearbyRows, setNearbyRows] = useState<ReProjectPoiRow[]>([]);
    const [activePoi, setActivePoi] = useState<number | undefined>(undefined);
    const [pickingPoi, setPickingPoi] = useState(false);
    const [full, setFull] = useState(false);
    const [expandedInPage, setExpandedInPage] = useState(false);

    const rootRef = useRef<HTMLElement>(null);
    const mapRef = useRef<ProjectMapPanelHandle>(null);
    const detailsRef = useRef<CityProjectDetailsHandle>(null);
    const nearbyRef = useRef<CityProjectNearbyHandle>(null);

    const activeRef = useRef(true);
    const requestRef = useRef<AbortController | undefined>(undefined);
    const citiesRequestRef = useRef<AbortController | undefined>(undefined);
    const pollRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const selectionTriggerRef = useRef<HTMLElement | undefined>(undefined);
    const writingRef = useRef(new Set<string>());
    const applyingRef = useRef(false);
    const routeEpochRef = useRef(0);

    const stateRef = useRef({
      city,
      keyword,
      mode,
      pickedId,
      pickedTab,
      pickedBuilding,
      pickedSaleable,
      listOpen,
      ready,
      rows,
      cities,
      citiesReady,
      owner,
      fullPath,
      pathname: location.pathname,
      search: location.search,
      hash: location.hash
    });
    stateRef.current = {
      city,
      keyword,
      mode,
      pickedId,
      pickedTab,
      pickedBuilding,
      pickedSaleable,
      listOpen,
      ready,
      rows,
      cities,
      citiesReady,
      owner,
      fullPath,
      pathname: location.pathname,
      search: location.search,
      hash: location.hash
    };

    const cityOptions = useMemo(() => {
      const found = new Map<string, string>();
      for (const row of cities) {
        if (row.city?.trim()) found.set(cityKey(row.city), displayProjectCity(row.city));
      }
      if (city && !found.has(cityKey(city))) found.set(cityKey(city), city);
      return [...found.values()];
    }, [cities, city]);

    const scopeName = useMemo(
      () => cityOptions.find((c) => cityKey(c) === cityKey(city)) || city,
      [cityOptions, city]
    );

    const shown = useMemo(() => {
      const term = keyword.trim().toLocaleLowerCase();
      return rows.filter(
        (p) =>
          (!mode || p.saleMode === mode || (mode === "AGENCY" && p.saleMode === "AGENCY_SALE")) &&
          (!term ||
            [p.projectCode, p.projectName, p.district, p.address, p.salesOfficeAddress].some((v) =>
              v?.toLocaleLowerCase().includes(term)
            ))
      );
    }, [rows, mode, keyword]);

    const mapped = useMemo(() => shown.filter(projectHasMapPoint), [shown]);
    const unlocated = shown.length - mapped.length;
    const selected = useMemo(() => shown.find((p) => p.projectId === pickedId), [shown, pickedId]);
    const filtered = Boolean(keyword.trim() || mode);

    const remember = useCallback(() => {
      const st = stateRef.current;
      if (typeof window !== "undefined" && st.pathname === "/apps/real_estate/projects/list") {
        const value = {
          owner: st.owner,
          entry: st.fullPath,
          city: st.city,
          keyword: st.keyword,
          mode: st.mode,
          id: st.pickedId,
          tab: st.pickedTab,
          building: st.pickedBuilding,
          saleable: st.pickedSaleable,
          listOpen: st.listOpen
        };
        window.history.replaceState({ ...window.history.state, reCityProjects: value }, "");
      }
    }, []);

    useEffect(() => {
      remember();
    }, [city, keyword, mode, pickedId, pickedTab, pickedBuilding, pickedSaleable, listOpen, remember]);

    const clearSelection = useCallback(() => {
      setPickedId(undefined);
      setPickedTab("facts");
      setPickedBuilding("");
      setPickedSaleable(false);
      setCompactSearchOpen(false);
    }, []);

    // Clear nearby state on project/tab switch
    useEffect(() => {
      setNearbyRows([]);
      setActivePoi(undefined);
      setPickingPoi(false);
    }, [pickedId, pickedTab]);

    // Update list limit & open state on filter changes
    const prevFilterRef = useRef({ keyword, mode });
    useEffect(() => {
      if (prevFilterRef.current.keyword !== keyword || prevFilterRef.current.mode !== mode) {
        prevFilterRef.current = { keyword, mode };
        setListLimit(40);
        if (keyword.trim() || mode) setListOpen(true);
      }
    }, [keyword, mode]);

    useEffect(() => {
      if (pickedId && rows.length > 0 && !shown.some((p) => p.projectId === pickedId)) {
        clearSelection();
      }
    }, [shown, pickedId, rows.length, clearSelection]);

    const schedulePollRef = useRef<() => void>(() => {});

    const loadCity = useCallback(
      async (quiet = false, scopeOverride?: string) => {
        requestRef.current?.abort();
        const current = new AbortController();
        requestRef.current = current;
        const scope = scopeOverride !== undefined ? scopeOverride : stateRef.current.city;
        if (!scope) {
          setRows([]);
          setReady(true);
          setBusy(false);
          setDataIssue("");
          clearTimeout(pollRef.current);
          return;
        }
        const existingCached = qc.getQueryData<ProjectDirectoryItem[]>(RE_QUERY_KEYS.cityProjects(scope));
        if (!quiet) {
          if (existingCached) {
            setRows(existingCached);
            setReady(true);
            setBusy(false);
          } else {
            setReady(false);
            setRows([]);
            setBusy(true);
          }
          setDataIssue("");
        }
        clearTimeout(pollRef.current);
        try {
          const projects = await listReCityProjects(scope, current.signal);
          if (!activeRef.current || current.signal.aborted || stateRef.current.city !== scope) return;
          qc.setQueryData(RE_QUERY_KEYS.cityProjects(scope), projects);
          setRows(projects);
          if (!quiet && projects.length && !projects.some(projectHasMapPoint)) setListOpen(true);
          setReady(true);
          setDataIssue("");
          if (stateRef.current.pickedId && !projects.some((p) => p.projectId === stateRef.current.pickedId)) {
            clearSelection();
          }
        } catch (error) {
          if (activeRef.current && !current.signal.aborted) {
            setDataIssue(
              quiet && stateRef.current.ready
                ? "楼盘更新失败，当前显示上次读取的数据。"
                : error instanceof Error
                  ? error.message
                  : "楼盘目录暂时无法读取"
            );
          }
        } finally {
          if (activeRef.current && !current.signal.aborted) {
            setBusy(false);
            schedulePollRef.current();
          }
        }
      },
      [clearSelection]
    );

    schedulePollRef.current = () => {
      clearTimeout(pollRef.current);
      if (activeRef.current) {
        pollRef.current = setTimeout(
          () => {
            if (document.visibilityState === "visible") void loadCity(true);
            else schedulePollRef.current();
          },
          stateRef.current.rows.length > 1500 ? 60000 : 15000
        );
      }
    };

    const resetFilters = useCallback(() => {
      setKeyword("");
      setMode("");
    }, []);

    const chooseCity = useCallback(
      (value: string) => {
        if (cityKey(value) === cityKey(stateRef.current.city)) return;
        clearSelection();
        resetFilters();
        setListOpen(false);
        setListLimit(40);
        setCity(value);
        stateRef.current.city = value;
        void loadCity(false, value);
      },
      [clearSelection, resetFilters, loadCity]
    );

    const loadCities = useCallback(async () => {
      citiesRequestRef.current?.abort();
      const current = new AbortController();
      citiesRequestRef.current = current;
      try {
        const result = await listReProjectCities(current.signal);
        if (!activeRef.current || current.signal.aborted) return;
        qc.setQueryData(RE_QUERY_KEYS.projectCities(), result);
        setCities(result);
        setCitiesReady(true);
        const curParams = new URLSearchParams(stateRef.current.search);
        if (
          !stateRef.current.pickedId &&
          !curParams.get("pin") &&
          !result.some((row) => cityKey(row.city) === cityKey(stateRef.current.city))
        ) {
          chooseCity(result[0]?.city || "");
        }
        setCitiesIssue("");
      } catch {
        if (activeRef.current && !current.signal.aborted) setCitiesIssue("城市列表暂时无法更新");
      }
    }, [chooseCity]);

    const refresh = useCallback(() => {
      void loadCities();
      void loadCity(stateRef.current.ready);
      onReloadConfig();
    }, [loadCities, loadCity, onReloadConfig]);

    const select = useCallback(
      (id: number, focus = false) => {
        const project = shown.find((p) => p.projectId === id);
        if (!project) return;
        const trigger = document.activeElement;
        const fromMap =
          trigger instanceof HTMLElement && rootRef.current?.querySelector(".atlas-stage")?.contains(trigger);
        if (fromMap) selectionTriggerRef.current = trigger;
        if (id !== pickedId) {
          setPickedTab("facts");
          setPickedBuilding("");
          setPickedSaleable(false);
        }
        setPickedId(id);
        setCompactSearchOpen(false);
        if (focus && projectHasMapPoint(project)) {
          requestAnimationFrame(() => mapRef.current?.focusProject(id));
        }
        if (fromMap && trigger instanceof HTMLElement && trigger.matches(":focus-visible")) {
          requestAnimationFrame(() =>
            rootRef.current?.querySelector<HTMLElement>(".atlas-peek h2")?.focus({ preventScroll: true })
          );
        }
      },
      [shown, pickedId]
    );

    const closePanel = useCallback(() => {
      const id = pickedId;
      clearSelection();
      requestAnimationFrame(() => {
        if (selectionTriggerRef.current?.isConnected) {
          selectionTriggerRef.current.focus({ preventScroll: true });
        } else if (id) {
          rootRef.current
            ?.querySelector<HTMLButtonElement>(`.map-card[data-anchor="${id}"]`)
            ?.focus({ preventScroll: true });
        }
      });
    }, [pickedId, clearSelection]);

    const readPois = useCallback((projectId: number, nextRows: ReProjectPoiRow[], fit: boolean) => {
      if (stateRef.current.pickedId !== projectId || stateRef.current.pickedTab !== "nearby") return;
      setNearbyRows(nextRows);
      setActivePoi((prev) => (nextRows.some((p) => p.id === prev) ? prev : undefined));
      if (fit) {
        requestAnimationFrame(() => {
          if (stateRef.current.pickedId === projectId && stateRef.current.pickedTab === "nearby") {
            mapRef.current?.focusNearby();
          }
        });
      }
    }, []);

    const selectPoi = useCallback(
      (id: number, fromMap = false) => {
        if (!nearbyRows.some((p) => p.id === id && p.projectId === pickedId)) return;
        setActivePoi(id);
        if (fromMap) nearbyRef.current?.reveal(id);
        else mapRef.current?.focusPoi(id);
      },
      [nearbyRows, pickedId]
    );

    const receivePoint = useCallback(
      (point: MapPick) => {
        if (pickingPoi && point.projectId === pickedId) {
          nearbyRef.current?.acceptPoint(point);
        }
      },
      [pickingPoi, pickedId]
    );

    const refreshInventory = useCallback(
      async (projectId: number) => {
        if (projectId === stateRef.current.pickedId) {
          await Promise.all([detailsRef.current?.refreshInventory(), loadCity(true)]);
        }
      },
      [loadCity]
    );

    const reveal = useCallback(
      async (project: ReProjectRow) => {
        clearSelection();
        resetFilters();
        const nextCity = displayProjectCity(project.city || DEFAULT_PROJECT_CITY);
        setCity(nextCity);
        stateRef.current.city = nextCity;
        await Promise.all([loadCities(), loadCity(false, nextCity)]);
        const item = stateRef.current.rows.find((p) => p.projectId === project.id);
        if (item) {
          setPickedId(item.projectId);
          if (projectHasMapPoint(item)) requestAnimationFrame(() => mapRef.current?.focusProject(item.projectId));
          else setListOpen(true);
        }
      },
      [clearSelection, resetFilters, loadCities, loadCity]
    );

    useImperativeHandle(ref, () => ({ reveal, refreshInventory }), [reveal, refreshInventory]);

    const inventoryUpdated = useCallback(
      (snapshot: Pick<ProjectInventoryPage, "projectId" | "availableUnits" | "totalUnits">) => {
        if (
          selected?.projectId === snapshot.projectId &&
          (selected.availableUnitCount !== snapshot.availableUnits || selected.totalUnitCount !== snapshot.totalUnits)
        ) {
          void loadCity(true);
        }
      },
      [selected, loadCity]
    );

    const openPage = (page: "facts" | "inventory" | "materials", building?: string) => {
      if (!selected) return;
      remember();
      const id = selected.projectId;
      const params = new URLSearchParams({ fromMap: "1", mapCity: city, mapTab: pickedTab });
      if (pickedBuilding) params.set("mapBuilding", pickedBuilding);
      if (pickedSaleable) params.set("mapSaleable", "1");
      if (page === "facts") params.set("tab", "facts");
      if (building) params.set("building", building);
      if (page === "inventory" && pickedSaleable) params.set("saleable", "1");
      const leaf = page === "facts" ? "list" : projectDetailPage(page);
      if (page === "materials" && leaf === "list") params.set("tab", "model");
      navigate(`/apps/real_estate/projects/${leaf}/${id}?${params.toString()}`);
    };

    const openLedger = () => {
      remember();
      const params = new URLSearchParams({ view: "ledger", mapCity: city });
      if (pickedId) {
        params.set("pin", String(pickedId));
        params.set("mapTab", pickedTab);
      }
      if (pickedBuilding) params.set("mapBuilding", pickedBuilding);
      if (pickedSaleable) params.set("mapSaleable", "1");
      navigate(`/apps/real_estate/projects/list?${params.toString()}`);
    };

    const syncFullState = useCallback((expandedVal: boolean) => {
      setFull(expandedVal || Boolean(rootRef.current && document.fullscreenElement === rootRef.current));
    }, []);

    const toggleFull = async () => {
      if (!rootRef.current) return;
      if (expandedInPage) {
        setExpandedInPage(false);
        syncFullState(false);
        return;
      }
      if (document.fullscreenElement === rootRef.current) {
        await document.exitFullscreen();
        return;
      }
      try {
        if (document.fullscreenEnabled) {
          await rootRef.current.requestFullscreen();
          return;
        }
      } catch {
        // Embedded workspaces may disallow browser fullscreen.
      }
      setExpandedInPage(true);
      syncFullState(true);
    };

    const leaveFullscreen = async () => {
      if (expandedInPage) {
        setExpandedInPage(false);
        syncFullState(false);
      }
      if (document.fullscreenElement === rootRef.current) {
        await document.exitFullscreen();
      }
    };

    const handleKeyDown = (e: KeyboardEvent<HTMLElement>) => {
      if (e.key !== "Escape") return;
      if (pickingPoi) {
        setPickingPoi(false);
        return;
      }
      if (expandedInPage) {
        setExpandedInPage(false);
        syncFullState(false);
      } else if (selected) {
        closePanel();
      }
    };

    const handleCreate = async () => {
      await leaveFullscreen();
      onCreate(city);
    };

    const handleEdit = async (project: ReProjectRow) => {
      await leaveFullscreen();
      onEdit(project);
    };

    // URL synchronization for /apps/real_estate/projects/list
    const onCityPage = useCallback(() => {
      const p = new URLSearchParams(stateRef.current.search);
      return stateRef.current.pathname === "/apps/real_estate/projects/list" && p.get("view") !== "ledger";
    }, []);

    useEffect(() => {
      if (!activeRef.current || applyingRef.current || !onCityPage()) return;
      const params = new URLSearchParams(location.search);
      if (pickedId || cityKey(city) !== cityKey(DEFAULT_PROJECT_CITY)) params.set("city", city);
      else params.delete("city");
      if (pickedId) {
        params.set("pin", String(pickedId));
        params.set("mapTab", pickedTab);
      } else {
        params.delete("pin");
        params.delete("mapTab");
      }
      if (pickedId && pickedBuilding) params.set("mapBuilding", pickedBuilding);
      else params.delete("mapBuilding");
      if (pickedId && pickedSaleable) params.set("mapSaleable", "1");
      else params.delete("mapSaleable");

      const qs = params.toString();
      const target = `${location.pathname}${qs ? `?${qs}` : ""}${location.hash}`;
      const currentFull = `${location.pathname}${location.search}${location.hash}`;
      if (target === currentFull || writingRef.current.has(target)) return;
      writingRef.current.add(target);
      navigate(target, { replace: true });
      requestAnimationFrame(() => {
        remember();
        writingRef.current.delete(target);
      });
    }, [city, pickedId, pickedTab, pickedBuilding, pickedSaleable, location.pathname, location.search, location.hash, navigate, onCityPage, remember]);

    const restoreRoute = useCallback(
      async (initial = false) => {
        if (!onCityPage() || writingRef.current.has(stateRef.current.fullPath)) return;
        const epoch = ++routeEpochRef.current;
        applyingRef.current = true;
        const params = new URLSearchParams(stateRef.current.search);
        const readPin = Number(params.get("pin"));
        const id =
          Number.isSafeInteger(readPin) && readPin > 0 ? readPin : initial ? stateRef.current.pickedId : undefined;
        try {
          let scope = String(params.get("city") || "");
          if (!scope && id && (!initial || !initialSaved?.city)) {
            try {
              scope = (await getReProject(id)).city;
            } catch {
              scope = DEFAULT_PROJECT_CITY;
            }
          }
          if (!activeRef.current || epoch !== routeEpochRef.current) return;
          scope =
            scope ||
            (initial
              ? stateRef.current.city
              : stateRef.current.citiesReady
                ? stateRef.current.cities[0]?.city || ""
                : DEFAULT_PROJECT_CITY);
          if (!initial) {
            resetFilters();
            setCompactSearchOpen(false);
          }
          const changed = cityKey(stateRef.current.city) !== cityKey(scope);
          const nextCity = displayProjectCity(scope);
          setCity(nextCity);
          stateRef.current.city = nextCity;
          setPickedId(id);
          setPickedTab(parseMapTab(params.get("mapTab") || (initial ? initialSaved?.tab : undefined)));
          setPickedBuilding(String(params.get("mapBuilding") || (initial ? initialSaved?.building : "") || ""));
          setPickedSaleable(
            params.get("mapSaleable") === "1" || Boolean(initial && !params.get("mapSaleable") && initialSaved?.saleable)
          );
          if (initial || changed) await loadCity(false, nextCity);
          if (!activeRef.current || epoch !== routeEpochRef.current) return;
          if (id && stateRef.current.pickedTab !== "nearby") {
            requestAnimationFrame(() => mapRef.current?.focusProject(id));
          }
        } finally {
          if (epoch === routeEpochRef.current) applyingRef.current = false;
        }
      },
      [onCityPage, initialSaved, resetFilters, loadCity]
    );

    // Mount & lifecycle
    useEffect(() => {
      activeRef.current = true;
      const onFullscreen = () => syncFullState(expandedInPage);
      const onVis = () => {
        if (document.visibilityState === "visible") refresh();
      };
      document.addEventListener("fullscreenchange", onFullscreen);
      document.addEventListener("visibilitychange", onVis);
      void loadCities();
      void restoreRoute(true);
      return () => {
        activeRef.current = false;
        requestRef.current?.abort();
        citiesRequestRef.current?.abort();
        clearTimeout(pollRef.current);
        document.removeEventListener("fullscreenchange", onFullscreen);
        document.removeEventListener("visibilitychange", onVis);
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Route change sync
    const prevPathRef = useRef(fullPath);
    useEffect(() => {
      if (prevPathRef.current !== fullPath) {
        prevPathRef.current = fullPath;
        void restoreRoute(false);
      }
    }, [fullPath, restoreRoute]);

    const atlasContent = (
      <section
        ref={rootRef}
        className={`re-city-atlas re-projects-page${selected ? " has-picked" : ""}${
          expandedInPage ? " expanded-in-page" : ""
        }`}
        aria-label="城市在售项目地图"
        onKeyDown={handleKeyDown}
      >
        <div className="atlas-stage">
          <div className="atlas-canvas">
            <ProjectMapPanel
              ref={mapRef}
              mode="city"
              city={city}
              cityMarkers={mapped}
              config={config}
              selectedId={pickedId}
              nearby={pickedTab === "nearby"}
              pois={nearbyRows}
              poiId={activePoi}
              pickingMode={pickingPoi}
              onSelectProject={(id) => select(id)}
              onPickNearby={receivePoint}
              onSelectPoi={(id) => selectPoi(id, true)}
            />
          </div>

          <div className="atlas-actions">
            <button type="button" onClick={openLedger}>
              <List className="h-4 w-4" />
              项目台账
            </button>
            {canCreate && props.onIntake && <button type="button" onClick={props.onIntake}>资料建盘</button>}
            {canCreate && (
              <button type="button" className="action-primary" onClick={() => void handleCreate()}>
                <Plus className="h-4 w-4" />
                新建项目
              </button>
            )}
            <button
              type="button"
              className="square"
              aria-label={full ? "退出全屏地图" : "全屏地图"}
              title={full ? "退出全屏地图" : "全屏地图"}
              onClick={() => void toggleFull()}
            >
              {full ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>
          </div>

          <div className={`atlas-finder${compactSearchOpen ? " finder-expanded" : ""}`}>
            <header className="finder-head">
              <h1>在售项目</h1>
              <div className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5 text-fg-muted" />
                <div className="w-[100px]">
                  <Select
                    size="sm"
                    value={scopeName || "__EMPTY__"}
                    placeholder="暂无在售城市"
                    onValueChange={(val) => {
                      if (val !== "__EMPTY__") chooseCity(val);
                    }}
                    options={
                      cityOptions.length
                        ? cityOptions.map((c) => ({ value: c, label: c }))
                        : [{ value: "__EMPTY__", label: "暂无城市", disabled: true }]
                    }
                  />
                </div>
              </div>
              {selected && (
                <button
                  className="finder-toggle"
                  type="button"
                  aria-expanded={compactSearchOpen}
                  onClick={() => setCompactSearchOpen((v) => !v)}
                >
                  {compactSearchOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <Search className="h-3.5 w-3.5" />}
                  {compactSearchOpen ? "收起" : "搜楼盘"}
                </button>
              )}
            </header>

            <div className="finder-field">
              <div className="min-w-0 flex-1">
                <Input
                  className="h-8 text-xs"
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  aria-label="搜索本市在售项目"
                  placeholder="搜楼盘名称、区域或地址"
                  leadingIcon={<Search className="h-3.5 w-3.5" />}
                  trailingNode={
                    keyword ? (
                      <button
                        type="button"
                        aria-label="清空"
                        onClick={() => setKeyword("")}
                        className="text-fg-muted hover:text-fg cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    ) : undefined
                  }
                />
              </div>
              <div className="w-[96px] shrink-0">
                <Select
                  size="sm"
                  value={mode || "__ALL__"}
                  placeholder="合作方式"
                  onValueChange={(v) => setMode(v === "__ALL__" ? "" : v)}
                  options={[
                    { value: "__ALL__", label: "全部方式" },
                    { value: "SELF_MANAGED", label: "自营" },
                    { value: "AGENCY", label: "代理" },
                    { value: "CO_SALE", label: "联卖" }
                  ]}
                />
              </div>
            </div>

            <div className="finder-status">
              {busy ? (
                <span className="sb-delayed-loading" role="status">正在读取楼盘…</span>
              ) : ready && shown.length > 0 ? (
                <button type="button" aria-expanded={listOpen} onClick={() => setListOpen((v) => !v)}>
                  <span>
                    {filtered ? "匹配" : "在售"} {shown.length} 个项目
                    {unlocated > 0 ? ` · ${unlocated} 个待定位` : ""}
                  </span>
                  <ChevronDown className="h-3.5 w-3.5" />
                </button>
              ) : ready && filtered ? (
                <span>
                  没有匹配的在售项目{" "}
                  <button type="button" onClick={resetFilters} className="underline">
                    清除筛选
                  </button>
                </span>
              ) : ready ? (
                <span>本市尚未登记在售项目</span>
              ) : null}

              {hasPermission("biz_real_estate:governance") && (
                <button type="button" onClick={() => navigate("/apps/real_estate/settings/policies")}>
                  渠道治理规则
                </button>
              )}
              <button
                type="button"
                className="finder-refresh"
                aria-label="刷新项目"
                title="刷新项目"
                onClick={refresh}
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
            </div>

            {(dataIssue || citiesIssue || configIssue) && (
              <div className="finder-issue" role="alert">
                {[dataIssue, citiesIssue, configIssue].filter(Boolean).join(" · ")}{" "}
                <button type="button" onClick={refresh}>
                  重试
                </button>
              </div>
            )}

            {listOpen && shown.length > 0 && (
              <div className="finder-results" aria-label="项目清单">
                {shown.slice(0, listLimit).map((p) => (
                  <button
                    key={p.projectId}
                    type="button"
                    aria-pressed={pickedId === p.projectId}
                    onClick={() => select(p.projectId, true)}
                  >
                    <span>
                      <b>{p.projectName}</b>
                      <small>
                        {[p.district, projectHasMapPoint(p) ? p.address : "待补地图位置"].filter(Boolean).join(" · ")}
                      </small>
                    </span>
                    <span className="stock">
                      {p.totalUnitCount ? `可售 ${p.availableUnitCount}` : "房源待录"}
                      <ChevronRight className="h-3.5 w-3.5" />
                    </span>
                  </button>
                ))}
                {shown.length > listLimit && (
                  <button type="button" className="more" onClick={() => setListLimit((n) => n + 40)}>
                    再看 {Math.min(shown.length - listLimit, 40)} 个项目
                  </button>
                )}
              </div>
            )}
          </div>

          <button type="button" className="atlas-home" onClick={() => mapRef.current?.resetView()}>
            <Crosshair className="h-4 w-4" />
            查看全城
          </button>
        </div>

        {selected && (
          <CityProjectDetails
            ref={detailsRef}
            key={selected.projectId}
            className="atlas-peek"
            project={selected}
            canEdit={canCreate}
            tab={pickedTab}
            building={pickedBuilding}
            saleable={pickedSaleable}
            onClose={closePanel}
            onOpen={openPage}
            onEdit={(p) => void handleEdit(p)}
            onTabChange={setPickedTab}
            onBuildingChange={setPickedBuilding}
            onSaleableChange={setPickedSaleable}
            onInventory={inventoryUpdated}
            onAddRoom={onAddRoom}
            renderNearby={(detail) => (
              <CityProjectNearby
                ref={nearbyRef}
                project={selected}
                panorama={detail?.panoramaUrl}
                canEdit={canCreate}
                picking={pickingPoi}
                selectedId={activePoi}
                onRows={readPois}
                onSelect={(id) => selectPoi(id)}
                onPick={setPickingPoi}
                onFit={() => mapRef.current?.focusNearby()}
              />
            )}
          />
        )}
      </section>
    );

    if (expandedInPage && typeof document !== "undefined") {
      return createPortal(atlasContent, document.body);
    }

    return atlasContent;
  }
);

export default ProjectCityOverview;
