import ReProjectIntake from "@/components/real-estate/ReProjectIntake";
import { shareOrigin } from "@/utils/re-share";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ReMobileSelection from "@/components/real-estate/ReMobileSelection";
import Taro, { useDidHide, useLoad } from "@tarojs/taro";
import {
  Button,
  Input,
  Label,
  Picker,
  Radio,
  RadioGroup,
  ScrollView,
  Switch,
  Text,
  Textarea,
  View
} from "@tarojs/components";
import AppIcon from "@/components/AppIcon";
import ReAccessNotice from "@/components/real-estate/ReAccessNotice";
import ReCityProjectMap from "@/components/real-estate/ReCityProjectMap";
import ReLocationMap from "@/components/real-estate/ReLocationMap";
import ReMobileFloorPlans from "@/components/real-estate/ReMobileFloorPlans";
import ReMobileAmap3DSandtable from "@/components/real-estate/ReMobileAmap3DSandtable";
import { normalizeToGcj02 } from "../../../../shared/real-estate/amap-3d-sandtable";
import { PublicShareIssuer } from "../../../../shared/real-estate/public-share";
import ReMobileModelEditor from "@/components/real-estate/ReMobileModelEditor";
import ReMobileNav from "@/components/real-estate/ReMobileNav";
import ReMobileProjectDossier from "@/components/real-estate/ReMobileProjectDossier";
import { ReMobileProjectNearby } from "@/components/real-estate/ReMobileProjectNearby";
import ReMobileQuoteSheet from "@/components/real-estate/ReMobileQuoteSheet";
import ReProjectLedgerEntry from "@/components/real-estate/ReProjectLedgerEntry";
import {
  apiCreateOrUpdateReProject,
  apiCreateReShareGrant,
  apiDisplayCoordinate,
  apiGetReProject,
  apiImportRePublicCatalogProject,
  apiListRealEstateOpportunities,
  apiListReProjects,
  apiListReProjectUnits,
  apiListRePublicCatalogProjects,
  apiMatchReAiUnits,
  type MobileCatalogProjectItem,
  apiRequestReUnitHold,
  apiReverseReGeocode,
  apiSearchReCommunities,
  apiTriggerReAutoRecommend
} from "@/services/real-estate";
import { request } from "@/services/request";
import { operationId } from "@/utils/operation-id";
import {
  isCityMapEntry,
  mapReturnQuery,
  mapRouteText,
  readMapReturn,
  type MapReturnState
} from "@/utils/re-city-map";
import { estateAccessDenied, estateViewScope, hasReAction, mobileWorkUrl } from "@/utils/re-navigation";
import {
  isOfflineNetworkError,
  loadReOfflineSnapshot,
  resolveActiveReUserIdentity,
  saveOfflineRoomList
} from "@/utils/re-offline-cache";
import { useEstatePageAccess } from "@/utils/re-page-access";
import {
  applyCommunity,
  clearPickForChangedCity,
  createPlaceSearch,
  emptyPlaceSearch,
  mapPoint,
  type MapPoint,
  type PickedLocation,
  type Place
} from "@/utils/re-project-location";
import { formatField } from "@/utils/re-queues";
import { cityViewportCenter } from "../../../../shared/real-estate/city-viewports";
import { DEFAULT_MAP_ZOOM, DEFAULT_PROJECT_CITY } from "../../../../shared/real-estate/map-location";
import {
  emptyDossier,
  inventoryStamp,
  roomDossierRows,
  roomVerificationChoices,
  saleableRoom,
  type OpeningRoom,
  type ProjectContact,
  type ProjectInventory,
  type Sandtable,
  type UnitEffectiveInfo
} from "../../../../shared/real-estate/project";
import type { ProjectDirectoryItem } from "../../../../shared/real-estate/project-directory";
import "./projects.scss";

const OSM_CREDIT = "https://www.openstreetmap.org/copyright";

const DETAIL_MODES = [
  { key: "list", label: "项目资料" },
  { key: "inventory", label: "楼栋房号" },
  { key: "materials", label: "3D 沙盘" },
  { key: "nearby", label: "周边配套" }
];

const PROJECT_STAGES: Record<string, string> = {
  PRE_SALE: "待售",
  ON_SALE: "在售",
  PAUSED: "停售",
  SOLD_OUT: "售罄"
};

const OTHER_FIELDS: Array<{ key: keyof OtherFieldsState; label: string }> = [
  { key: "filingContactName", label: "报备人" },
  { key: "filingContactPhone", label: "报备人联系方式" },
  { key: "registeredName", label: "备案名称" },
  { key: "developerName", label: "开发商" },
  { key: "agencyName", label: "代理单位" },
  { key: "propertyCompany", label: "物业公司" },
  { key: "businessHours", label: "接待时间" },
  { key: "receivingLegalEntity", label: "收款主体" }
];

interface OtherFieldsState {
  filingContactName: string;
  filingContactPhone: string;
  registeredName: string;
  developerName: string;
  agencyName: string;
  propertyCompany: string;
  businessHours: string;
  receivingLegalEntity: string;
}

const EMPTY_OTHER: OtherFieldsState = {
  filingContactName: "",
  filingContactPhone: "",
  registeredName: "",
  developerName: "",
  agencyName: "",
  propertyCompany: "",
  businessHours: "",
  receivingLegalEntity: ""
};

interface NewProjState {
  saleMode: string;
  saleStatus: string;
  projectCode: string;
  projectName: string;
  city: string;
  district: string;
  address: string;
  salesOfficeAddress: string;
  longitude?: number;
  latitude?: number;
  coordSystem: string;
}

function makeEmptyProj(initialCity?: string): NewProjState {
  return {
    saleMode: "SELF_MANAGED",
    saleStatus: "ON_SALE",
    projectCode: `PRJ-${operationId().slice(0, 12).toUpperCase()}`,
    projectName: "",
    city: initialCity && initialCity.trim() ? initialCity : DEFAULT_PROJECT_CITY,
    district: "",
    address: "",
    salesOfficeAddress: "",
    longitude: undefined,
    latitude: undefined,
    coordSystem: "GCJ02"
  };
}

function osmSource(url?: string | null) {
  return !!url && /^https:\/\/www\.openstreetmap\.org\/(node|way|relation)\/\d+\/?$/.test(url);
}

function formatExactMoney(yuan?: number | null): string {
  if (yuan == null || !Number.isFinite(Number(yuan))) return "待核实";
  const num = Number(yuan);
  const [whole, fraction] = num.toFixed(2).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const exact = fraction === "00" ? grouped : `${grouped}.${fraction}`;
  if (Math.abs(num) >= 10000) {
    const wan = Number((num / 10000).toFixed(6));
    return `¥${exact}（${wan} 万元）`;
  }
  return `¥${exact}`;
}



function readInitialParams(): Record<string, string | undefined> {
  try {
    return (Taro.getCurrentInstance()?.router?.params || {}) as Record<string, string | undefined>;
  } catch {
    return {};
  }
}

export default function RealEstateProjectsPage() {
  const params = useMemo(() => readInitialParams(), []);
  if (params.page === "shares" && params.domain === "matching" && process.env.TARO_ENV === "h5" &&
      (!hasReAction("trade") || params.panel === "family")) {
    return <SelectionPage panel="family" id={Number(params.opportunityId || params.recordId) || undefined} />;
  }
  if (params.page === "selection" && params.domain === "matching") {
    return <SelectionPage panel={params.panel} opportunities={params.panel==="opportunities"} id={Number(params.opportunityId || params.recordId) || undefined} />;
  }
  return <ProjectsPage />;
}

function SelectionPage({ id,opportunities,panel }: { id?: number;panel?:string;opportunities?:boolean }) {
  const { state, check } = useEstatePageAccess("projects", () => {});
  if (state !== "allowed") return <ReAccessNotice state={state} onRetry={() => void check()} />;
  if (!hasReAction("ai") || !hasReAction("query")) return <View>当前岗位没有智能选盘权限</View>;
  return <ReMobileSelection panel={panel} id={id} opportunities={opportunities} />;
}

function ProjectsPage() {
  const initP = useMemo(() => readInitialParams(), []);
  const initMapEntry = isCityMapEntry(initP);
  const initLeaf = initMapEntry ? "list" : String(initP?.page || "list");
  const initRouteProject =
    Number(initP?.recordId) > 0 && initP?.domain === "projects" ? Number(initP.recordId) : undefined;
  const initLinkedRoom =
    initLeaf === "inventory" && Number.isSafeInteger(Number(initP?.unitId)) && Number(initP?.unitId) > 0
      ? Number(initP?.unitId)
      : undefined;

  const [projects, setProjects] = useState<any[]>([]);
  const [snapshotOnly, setSnapshotOnly] = useState(false);
  const [snapshotAt, setSnapshotAt] = useState("");
  const [archiveView, setArchiveView] = useState(initP?.view === "archive");
  const [legacyMap, setLegacyMap] = useState(initP?.page === "map");
  const [mapEntry, setMapEntry] = useState(initMapEntry);
  const [mapVisible, setMapVisible] = useState(false);
  const [fromCityMap, setFromCityMap] = useState(initP?.fromMap === "1");
  const [mapContext, setMapContext] = useState<MapReturnState>(() => readMapReturn(initP, true));
  const [routeIntent, setRouteIntent] = useState(String(initP?.intent || ""));
  const [selectedProjectId, setSelectedProjectId] = useState<number | undefined>(undefined);
  const [units, setUnits] = useState<any[]>([]);
  const [roomSearch, setRoomSearch] = useState("");
  const [roomLimit, setRoomLimit] = useState(50);
  const [syncIssue, setSyncIssue] = useState("");
  const [loadIssue, setLoadIssue] = useState("");
  const [dataIssue, setDataIssue] = useState("");
  const [projectListReady, setProjectListReady] = useState(false);
  const [inspectedRoomId, setInspectedRoomId] = useState<number | undefined>(undefined);
  const [roomDetails, setRoomDetails] = useState<UnitEffectiveInfo | undefined>(undefined);
  const [roomDetailsIssue, setRoomDetailsIssue] = useState("");
  const [quoteSheetVisible, setQuoteSheetVisible] = useState(false);
  const [quoteSheetUnit, setQuoteSheetUnit] = useState<any>(null);

  const [verificationRoom, setVerificationRoom] = useState<
    { id: number; projectId: number; version: number; unitStatus: string } | undefined
  >(undefined);
  const [verificationEvidence, setVerificationEvidence] = useState("");
  const [verificationStatus, setVerificationStatus] = useState("");
  const [verifying, setVerifying] = useState(false);

  const [aiResult, setAiResult] = useState<any>(null);
  const [autoRecQuestions, setAutoRecQuestions] = useState<string[]>([]);
  const [shareToken, setShareToken] = useState("");
  const [shareId, setShareId] = useState<number | undefined>(undefined);
  const [issuer] = useState(() => new PublicShareIssuer());
  const [selectedRoomIds, setSelectedRoomIds] = useState<number[]>([]);
  const [includeTour,setIncludeTour] = useState(false);
  const [recipientLast4, setRecipientLast4] = useState("");
  const [matchBusy, setMatchBusy] = useState(false);
  const [defaultOppId, setDefaultOppId] = useState<number | undefined>(undefined);
  const [opportunities, setOpportunities] = useState<any[]>([]);

  const [showCreateSheet, setShowCreateSheet] = useState(false);
  const [intakeOpen, setIntakeOpen] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogImportingId, setCatalogImportingId] = useState<number | null>(null);
  const [catalogItems, setCatalogItems] = useState<MobileCatalogProjectItem[]>([]);

  const openCatalog = async () => {
    setCatalogOpen(true);
    setCatalogLoading(true);
    try {
      const list = await apiListRePublicCatalogProjects();
      setCatalogItems(list ?? []);
    } catch (err) {
      void Taro.showToast({ title: err instanceof Error ? err.message : "加载公共盘库失败", icon: "none" });
    } finally {
      setCatalogLoading(false);
    }
  };

  const handleCatalogImport = async (item: MobileCatalogProjectItem) => {
    if (catalogImportingId !== null) return;
    setCatalogImportingId(item.sourceProjectId);
    try {
      const res = await apiImportRePublicCatalogProject(item.sourceProjectId);
      setCatalogItems((prev) =>
        prev.map((row) =>
          row.sourceProjectId === item.sourceProjectId
            ? { ...row, imported: true, localProjectId: res.localProjectId }
            : row
        )
      );
      void Taro.showToast({
        title: res.alreadyImported ? "该楼盘已在库中" : `已引用「${res.projectName}」`,
        icon: "success"
      });
      void loadInitial();
    } catch (err) {
      void Taro.showToast({ title: err instanceof Error ? err.message : "引用失败", icon: "none" });
    } finally {
      setCatalogImportingId(null);
    }
  };
  const [intakeEpoch, setIntakeEpoch] = useState(0);
  const [editing, setEditing] = useState<any>(undefined);
  const [projectLeaf, setProjectLeaf] = useState(initLeaf);
  const [projectSearch, setProjectSearch] = useState("");
  const [moreProjects, setMoreProjects] = useState(false);

  const [communityKeyword, setCommunityKeyword] = useState("");
  const [placeSearch, setPlaceSearch] = useState(emptyPlaceSearch);
  const [locationNotice, setLocationNotice] = useState("");
  const [mapPreparing, setMapPreparing] = useState(false);
  const [pickerStart, setPickerStart] = useState<MapPoint | null>(null);
  const [pendingPoint, setPendingPoint] = useState<MapPoint | null>(null);
  const [pickerZoom, setPickerZoom] = useState(DEFAULT_MAP_ZOOM);
  const [newProj, setNewProj] = useState<NewProjState>(() => makeEmptyProj(DEFAULT_PROJECT_CITY));
  const [draftDossier, setDraftDossier] = useState(emptyDossier);
  const [draftModel, setDraftModel] = useState<Sandtable | null>(null);
  const [draftRooms, setDraftRooms] = useState<OpeningRoom[]>([]);
  const [draftContacts, setDraftContacts] = useState<ProjectContact[]>([]);
  const [other, setOther] = useState<OtherFieldsState>(EMPTY_OTHER);
  const [savingProject, setSavingProject] = useState(false);

  const [onlySale, setOnlySale] = useState(initLeaf === "inventory" && initP?.saleable === "1");
  const [building, setBuilding] = useState(initLeaf === "inventory" ? mapRouteText(initP?.building, true) : "");
  const [routeProject, setRouteProject] = useState<number | undefined>(initRouteProject);
  const [linkedRoom, setLinkedRoom] = useState<number | undefined>(initLinkedRoom);
  const [linkedRoomIssue, setLinkedRoomIssue] = useState("");

  const projectsRef = useRef(projects);
  const selectedProjectIdRef = useRef(selectedProjectId);
  const fromCityMapRef = useRef(fromCityMap);
  const archiveViewRef = useRef(archiveView);
  const routeProjectRef = useRef(routeProject);
  const linkedRoomRef = useRef(linkedRoom);
  const routeIntentRef = useRef(routeIntent);
  const requestedBuyer = useRef<number>();
  const projectLeafRef = useRef(projectLeaf);
  const mapEntryRef = useRef(mapEntry);
  const legacyMapRef = useRef(legacyMap);
  const mapContextRef = useRef(mapContext);
  const showCreateSheetRef = useRef(showCreateSheet);
  const snapshotOnlyRef = useRef(snapshotOnly);
  const newProjRef = useRef(newProj);
  const estateAccessRef = useRef<string>("checking");

  projectsRef.current = projects;
  selectedProjectIdRef.current = selectedProjectId;
  fromCityMapRef.current = fromCityMap;
  archiveViewRef.current = archiveView;
  routeProjectRef.current = routeProject;
  linkedRoomRef.current = linkedRoom;
  routeIntentRef.current = routeIntent;
  projectLeafRef.current = projectLeaf;
  mapEntryRef.current = mapEntry;
  legacyMapRef.current = legacyMap;
  mapContextRef.current = mapContext;
  showCreateSheetRef.current = showCreateSheet;
  snapshotOnlyRef.current = snapshotOnly;
  newProjRef.current = newProj;

  const listGenerationRef = useRef(0);
  const supplementaryGenerationRef = useRef(0);
  const roomSeqRef = useRef(0);
  const roomReadRef = useRef(0);
  const matchGenerationRef = useRef(0);
  const draftGenerationRef = useRef(0);
  const locationGenerationRef = useRef(0);
  const pickedLocationRef = useRef<PickedLocation | undefined>(undefined);
  const focusedOpenedForRef = useRef<number | undefined>(undefined);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pageVisibleRef = useRef(false);
  const refreshingRef = useRef(false);
  const lastProjectScopeRef = useRef("");

  const communityLookup = useMemo(
    () => createPlaceSearch(apiSearchReCommunities, (s) => setPlaceSearch(s)),
    []
  );

  const detailView = fromCityMap && !archiveView && !!routeProject;
  const matchMode = ["recommendations", "shares"].includes(projectLeaf);
  const mobileModes = useMemo(
    () => [
      { key: "list", label: "楼盘资料" },
      { key: "inventory", label: "查房号" },
      { key: "nearby", label: "地图周边" },
      { key: "materials", label: "三维沙盘" },
      ...(hasReAction("ai") ? [{ key: "recommendations", label: "智能选房" }] : [])
    ],
    []
  );
  const detailTitle = useMemo(
    () => DETAIL_MODES.find((s) => s.key === projectLeaf)?.label || "项目资料",
    [projectLeaf]
  );
  const hasOsmResults = useMemo(
    () => placeSearch.items.some((p) => p.source?.startsWith("OSM")),
    [placeSearch.items]
  );
  const activeProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId),
    [projects, selectedProjectId]
  );
  const nearbyProject = useMemo<ProjectDirectoryItem | undefined>(() => {
    if (!activeProject) return undefined;
    const raw = mapPoint(activeProject.longitude, activeProject.latitude);
    const coordSystem = activeProject.coordSystem || "GCJ02";
    return {
      ...activeProject,
      projectId: activeProject.projectId ?? activeProject.id,
      wgs84Lng: activeProject.wgs84Lng ?? (coordSystem === "WGS84" || coordSystem === "CGCS2000" ? raw?.lng : undefined),
      wgs84Lat: activeProject.wgs84Lat ?? (coordSystem === "WGS84" || coordSystem === "CGCS2000" ? raw?.lat : undefined),
      gcj02Lng: activeProject.gcj02Lng ?? (coordSystem === "GCJ02" ? raw?.lng : undefined),
      gcj02Lat: activeProject.gcj02Lat ?? (coordSystem === "GCJ02" ? raw?.lat : undefined),
      bd09Lng: activeProject.bd09Lng ?? (coordSystem === "BD09" ? raw?.lng : undefined),
      bd09Lat: activeProject.bd09Lat ?? (coordSystem === "BD09" ? raw?.lat : undefined),
      hasModel: !!activeProject.sandtable,
      availableUnitCount: activeProject.inventory?.availableUnits ?? 0,
      totalUnitCount: activeProject.inventory?.totalUnits ?? 0,
      minTotalPrice: activeProject.inventory?.minPrice,
      maxTotalPrice: activeProject.inventory?.maxPrice
    };
  }, [activeProject]);
  const availableRooms = useMemo(
    () => units.filter((u) => saleableRoom(u, activeProject)),
    [units, activeProject]
  );
  const displayedRooms = useMemo(
    () =>
      (onlySale ? availableRooms : units).filter(
        (u) =>
          (!building || u.buildingCode === building) &&
          (!roomSearch.trim() ||
            [u.unitLabel, u.roomNo, u.layoutText, u.buildingCode].some((v) => v?.includes(roomSearch.trim()))) &&
          (projectLeaf !== "checks" ||
            u.externalConflictFlag ||
            (u.unitStatus === "AVAILABLE" && !saleableRoom(u, activeProject)))
      ),
    [onlySale, availableRooms, units, building, roomSearch, projectLeaf, activeProject]
  );
  const opportunityLabels = useMemo(
    () => opportunities.map((o) => `${o.opportunityCode} · ${o.title}`),
    [opportunities]
  );
  const selectedOpportunityLabel = useMemo(() => {
    const o = opportunities.find((x) => x.id === defaultOppId);
    return o ? `${o.opportunityCode} · ${o.title}` : "";
  }, [opportunities, defaultOppId]);

  useEffect(() => {
    setRoomLimit(50);
  }, [roomSearch, selectedProjectId]);

  useEffect(() => {
    matchGenerationRef.current++;
    setAiResult(null);
    setMatchBusy(false);
    setSelectedRoomIds([]);
    setRecipientLast4("");
    setIncludeTour(false);
    setAutoRecQuestions([]);
  }, [defaultOppId, selectedProjectId]);

  const showOfflineRooms = useCallback(async (id?: number) => {
    if (linkedRoomRef.current && (!id || id === routeProjectRef.current)) return false;
    const who = resolveActiveReUserIdentity();
    if (!who) return false;
    const snapshot = await loadReOfflineSnapshot(who.tenantId, who.userId);
    if (!snapshot?.projects?.length) return false;
    const selected = id || routeProjectRef.current || snapshot.projects[0].id;
    const found = snapshot.projects.some((p) => p.id === selected);
    if (!found) return false;
    setProjects(snapshot.projects);
    selectedProjectIdRef.current = selected;
    setSelectedProjectId(selected);
    setUnits(snapshot.units.filter((r: any) => r.projectId === selected));
    setSnapshotOnly(true);
    setProjectListReady(true);
    setSnapshotAt((snapshot.projectSavedAt?.[String(selected)] || snapshot.savedAt).slice(0, 16).replace("T", " "));
    return true;
  }, []);

  const readRoom = useCallback(
    async (unit: { id: number; projectId: number; phaseCode?: string; buildingCode: string; unitLabel: string }) => {
      const generation = ++roomReadRef.current;
      let opening = false;
      setInspectedRoomId((prev) => {
        if (prev === unit.id) {
          opening = false;
          return undefined;
        }
        opening = true;
        return unit.id;
      });
      setRoomDetails(undefined);
      setRoomDetailsIssue("");
      if (!opening) return;
      try {
        const details = await request<UnitEffectiveInfo>({
          url: "/api/real-estate/projects/" + unit.projectId + "/effective-info",
          params: {
            phaseCode: unit.phaseCode,
            buildingCode: unit.buildingCode,
            unitLabel: unit.unitLabel
          }
        });
        if (generation === roomReadRef.current) setRoomDetails(details);
      } catch (error: any) {
        if (generation === roomReadRef.current) setRoomDetailsIssue(error?.message || "交付资料读取失败");
      }
    },
    []
  );

  const selectProject = useCallback(
    async (projectId: number) => {
      const round = ++roomSeqRef.current;
      if (selectedProjectIdRef.current !== projectId) {
        setUnits([]);
        if (selectedProjectIdRef.current) setBuilding("");
      }
      selectedProjectIdRef.current = projectId;
      setSelectedProjectId(projectId);
      const who = resolveActiveReUserIdentity();
      try {
        const target = projectId === routeProjectRef.current ? linkedRoomRef.current : undefined;
        const result = await apiListReProjectUnits(projectId, target);
        if (round !== roomSeqRef.current) return;
        const safeUnits = result || [];
        setUnits(safeUnits);
        setSnapshotOnly(false);
        if (target) {
          const row = safeUnits.find((u: any) => u.id === target && u.projectId === projectId);
          setLinkedRoomIssue(row ? "" : "这条提醒关联的房号已无法查看");
          if (row && focusedOpenedForRef.current !== target) {
            focusedOpenedForRef.current = target;
            void readRoom(row);
          }
          return;
        }
        const now = resolveActiveReUserIdentity();
        const project = projectsRef.current.find((p) => p.id === projectId);
        if (project && who && now?.userId === who.userId && now.tenantId === who.tenantId) {
          await saveOfflineRoomList(who.tenantId, who.userId, project, safeUnits).catch(() => setLoadIssue("本机未能保存离线房源，联网查看不受影响。"));
        }
      } catch (error) {
        if (round === roomSeqRef.current && isOfflineNetworkError(error) && await showOfflineRooms(projectId)) return;
        throw error;
      }
    },
    [readRoom, showOfflineRooms]
  );

  const cancelMapPoint = useCallback(() => {
    ++locationGenerationRef.current;
    setMapPreparing(false);
    setPickerStart(null);
    setPendingPoint(null);
  }, []);

  const resetDraftLocation = useCallback(() => {
    pickedLocationRef.current = undefined;
    setCommunityKeyword("");
    communityLookup.clear();
    cancelMapPoint();
    setLocationNotice("");
    return ++draftGenerationRef.current;
  }, [cancelMapPoint, communityLookup]);

  const openNewProjectSheet = useCallback(
    (initialCity?: unknown) => {
      resetDraftLocation();
      setEditing(undefined);
      setDraftDossier(emptyDossier());
      setDraftModel(null);
      setDraftRooms([]);
      setDraftContacts([]);
      setOther(EMPTY_OTHER);
      setNewProj(makeEmptyProj(typeof initialCity === "string" ? initialCity : DEFAULT_PROJECT_CITY));
      setShowCreateSheet(true);
    },
    [resetDraftLocation]
  );

  const loadInitial = useCallback(async () => {
    setLoadIssue("");
    setDataIssue("");
    const generation = ++listGenerationRef.current;
    const supplementaryRequest = ++supplementaryGenerationRef.current;
    const isFromCity = fromCityMapRef.current;
    const isDetailView = isFromCity && !archiveViewRef.current && !!routeProjectRef.current;
    const isMatch = ["recommendations", "shares"].includes(projectLeafRef.current);

    try {
      const supplemental = isFromCity
        ? Promise.resolve()
        : apiListRealEstateOpportunities()
            .then((buyers) => {
              if (supplementaryRequest !== supplementaryGenerationRef.current) return;
              setOpportunities(buyers || []);
              if (isMatch && requestedBuyer.current) {
                const buyer = buyers?.find((item) => item.id === requestedBuyer.current);
                if (buyer && !buyer.summaryRestricted) setDefaultOppId(buyer.id);
                else setLoadIssue("该客户不在当前可选名单，请核实客户后再匹配。");
                requestedBuyer.current = undefined;
              }
            })
            .catch(() => {
              if (supplementaryRequest === supplementaryGenerationRef.current && isMatch) {
                setLoadIssue("客户名单暂未同步。");
              }
            });
      const detail = isDetailView ? routeProjectRef.current : undefined;
      if (isFromCity && routeIntentRef.current === "create" && !hasReAction("unit")) {
        throw new Error("当前岗位没有新建楼盘权限。");
      }
      const projRes = detail
        ? [await apiGetReProject(detail, hasReAction("unit"))]
        : await apiListReProjects({ includeInternalContacts: hasReAction("unit"), size: 50 });
      if (generation !== listGenerationRef.current) return;
      setSnapshotOnly(false);
      setMoreProjects(!detail && projRes.length === 50);
      const listCopy = [...projRes];
      if (routeProjectRef.current && !listCopy.some((p) => p.id === routeProjectRef.current)) {
        listCopy.push(await apiGetReProject(routeProjectRef.current, hasReAction("unit")));
      }
      projectsRef.current = listCopy;
      setProjects(listCopy);
      if (isFromCity && routeIntentRef.current === "create") {
        if (!showCreateSheetRef.current) openNewProjectSheet(mapContextRef.current.city);
      } else if (listCopy.length) {
        const id = routeProjectRef.current || selectedProjectIdRef.current || listCopy[0].id;
        if (detail && projectLeafRef.current !== "inventory") {
          selectedProjectIdRef.current = id;
          setSelectedProjectId(id);
        } else {
          await selectProject(id);
        }
      }
      setProjectListReady(true);
      await supplemental;
    } catch (err: any) {
      if (generation !== listGenerationRef.current) return;
      if (isOfflineNetworkError(err) && await showOfflineRooms(selectedProjectIdRef.current)) {
        setLoadIssue("");
        return;
      }
      if (err?.statusCode === 401 || err?.statusCode === 403) {
        setProjects([]);
        setUnits([]);
        setSnapshotOnly(false);
      }
      setDataIssue(err?.message || "项目读取失败");
    }
  }, [openNewProjectSheet, selectProject, showOfflineRooms]);

  const refreshCurrent = useCallback(async () => {
    if (!pageVisibleRef.current || estateAccessRef.current !== "allowed" || refreshingRef.current) return;
    if (timerRef.current) clearTimeout(timerRef.current);
    refreshingRef.current = true;
    let hadIssue = false;
    try {
      const id = selectedProjectIdRef.current;
      const ids = id ? [id] : [];
      for (let i = 0; i < ids.length; i += 200) {
        const summaries = await request<ProjectInventory[]>({
          url: "/api/real-estate/inventory-summaries",
          params: { projectIds: ids.slice(i, i + 200).join(",") },
          silent: true
        });
        const counts = new Map((summaries || []).map((row) => [row.projectId, row]));
        const project = projectsRef.current.find((p) => p.id === id);
        const current = counts.get(id || 0);
        if (
          project &&
          current &&
          selectedProjectIdRef.current === id &&
          inventoryStamp(project.inventory) !== inventoryStamp(current)
        ) {
          if (project.inventory?.projectVersion !== current.projectVersion) {
            const refreshed = await apiGetReProject(project.id, hasReAction("unit"));
            setProjects((prev) => prev.map((p) => (p.id === project.id ? { ...p, ...refreshed, inventory: current } : p)));
          } else {
            setProjects((prev) => prev.map((p) => (p.id === project.id ? { ...p, inventory: current } : p)));
          }
          if (selectedProjectIdRef.current !== id) return;
          await selectProject(project.id);
        }
      }
      setSyncIssue("");
    } catch (error: any) {
      if (estateAccessDenied(error)) {
        setUnits([]);
        setProjects([]);
        setSnapshotOnly(false);
        setProjectListReady(false);
        setDataIssue("当前账号无法查看房态，请重新读取。");
        return;
      }
      if (isOfflineNetworkError(error)) await showOfflineRooms(selectedProjectIdRef.current);
      hadIssue = true;
      setSyncIssue("房态同步中断，当前显示上次读取的房源。");
    } finally {
      refreshingRef.current = false;
      if (pageVisibleRef.current) {
        timerRef.current = setTimeout(() => void refreshCurrent(), hadIssue ? 8000 : 4000);
      }
    }
  }, [selectProject, showOfflineRooms]);

  const stopRefresh = useCallback(() => {
    pageVisibleRef.current = false;
    setMapVisible(false);
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  useLoad((params) => {
    requestedBuyer.current = Number(params?.opportunityId) || undefined;
    const nextLegacy = params?.page === "map";
    const nextArchive = params?.view === "archive";
    const nextMapEntry = isCityMapEntry(params);
    const nextCtx = readMapReturn(params, true);
    const nextFromMap = params?.fromMap === "1";
    const nextIntent = String(params?.intent || "");
    const nextLeaf = nextMapEntry ? "list" : String(params?.page || "list");

    legacyMapRef.current = nextLegacy;
    archiveViewRef.current = nextArchive;
    mapEntryRef.current = nextMapEntry;
    mapContextRef.current = nextCtx;
    fromCityMapRef.current = nextFromMap;
    routeIntentRef.current = nextIntent;
    projectLeafRef.current = nextLeaf;

    setLegacyMap(nextLegacy);
    setArchiveView(nextArchive);
    setMapEntry(nextMapEntry);
    setMapContext(nextCtx);
    setFromCityMap(nextFromMap);
    setRouteIntent(nextIntent);
    setProjectLeaf(nextLeaf);

    if (Number(params?.recordId) > 0 && params?.domain === "projects") {
      const rp = Number(params.recordId);
      routeProjectRef.current = rp;
      setRouteProject(rp);
    }
    if (nextLeaf === "inventory") {
      if (Number.isSafeInteger(Number(params?.unitId)) && Number(params?.unitId) > 0) {
        const lr = Number(params?.unitId);
        linkedRoomRef.current = lr;
        setLinkedRoom(lr);
      }
      setOnlySale(params?.saleable === "1");
      setBuilding(mapRouteText(params?.building, true));
    }
  });

  const { state: estateAccess, check: retryAccess } = useEstatePageAccess(
    "projects",
    (firstOpen) => {
      const scope = estateViewScope();
      if (lastProjectScopeRef.current && scope !== lastProjectScopeRef.current) {
        ++listGenerationRef.current;
        ++roomSeqRef.current;
        ++roomReadRef.current;
        ++supplementaryGenerationRef.current;
        setProjects([]);
        setUnits([]);
        setOpportunities([]);
        selectedProjectIdRef.current = undefined;
        setSelectedProjectId(undefined);
        setInspectedRoomId(undefined);
        setRoomDetails(undefined);
        setVerificationRoom(undefined);
        setDefaultOppId(undefined);
        setProjectListReady(false);
        setSnapshotOnly(false);
        setShowCreateSheet(false);
      }
      lastProjectScopeRef.current = scope;
      pageVisibleRef.current = true;
      setMapVisible(true);
      if (legacyMapRef.current) {
        legacyMapRef.current = false;
        setLegacyMap(false);
        void Taro.redirectTo({ url: mobileWorkUrl("projects", "list") + "&" + mapReturnQuery(mapContextRef.current) });
        return;
      }
      if (mapEntryRef.current) return;
      if (firstOpen) void loadInitial();
      void refreshCurrent();
    },
    true
  );
  estateAccessRef.current = estateAccess;

  const shareScope = estateViewScope();
  const canShare = estateAccess === "allowed" && matchMode && !snapshotOnly && hasReAction("query")
    && (hasReAction("trade") || hasReAction("share"));
  useEffect(() => {
    setShareToken("");
    setShareId(undefined);
    return () => issuer.reset();
  }, [issuer, shareScope, canShare, selectedProjectId, defaultOppId, selectedRoomIds, recipientLast4, includeTour]);

  useDidHide(stopRefresh);
  useDidHide(() => setIntakeOpen(false));

  useEffect(() => {
    const reconnected = (event: { isConnected: boolean }) => {
      if (event.isConnected && pageVisibleRef.current && !mapEntryRef.current && estateAccessRef.current === "allowed") {
        if (snapshotOnlyRef.current) void loadInitial();
        else void refreshCurrent();
      }
    };
    try {
      Taro.onNetworkStatusChange(reconnected);
    } catch {
      // ignore
    }
    return () => {
      ++supplementaryGenerationRef.current;
      resetDraftLocation();
      stopRefresh();
      try {
        Taro.offNetworkStatusChange(reconnected);
      } catch {
        // ignore
      }
    };
  }, [loadInitial, refreshCurrent, resetDraftLocation, stopRefresh]);

  const openMapSubpage = (url: string) => {
    void Taro.navigateTo({ url });
  };

  const openFromCityMap = (leaf: string, id: number, state: MapReturnState) => {
    const targetLeaf = ["list", "inventory", "materials", "nearby"].includes(leaf) ? leaf : "list";
    let url = mobileWorkUrl("projects", targetLeaf, id) + "&fromMap=1&" + mapReturnQuery(state);
    if (targetLeaf === "inventory" && state.preview) {
      if (state.preview.roomId) url += "&unitId=" + state.preview.roomId;
      if (state.preview.building) url += "&building=" + encodeURIComponent(mapRouteText(state.preview.building, true));
      if (state.preview.saleableOnly) url += "&saleable=1";
    }
    openMapSubpage(url);
  };

  const openCityArchive = (state: MapReturnState) => {
    openMapSubpage(mobileWorkUrl("projects", "list") + "&view=archive&fromMap=1&" + mapReturnQuery(state));
  };

  const startCityProject = (state: MapReturnState) => {
    openMapSubpage(mobileWorkUrl("projects", "list") + "&intent=create&fromMap=1&" + mapReturnQuery(state));
  };

  const readPageRouteParams = (page: any): Record<string, unknown> => {
    if (page?.options && Object.keys(page.options).length > 0) return page.options;
    if (page?.$taroParams && Object.keys(page.$taroParams).length > 0) return page.$taroParams;
    if (page?.$page?.options && Object.keys(page.$page.options).length > 0) return page.$page.options;
    const taroPath = String(page?.$taroPath || page?.path || "");
    const qIdx = taroPath.indexOf("?");
    if (qIdx >= 0) {
      const out: Record<string, string> = {};
      for (const pair of taroPath.slice(qIdx + 1).split("&")) {
        const [k, v = ""] = pair.split("=");
        if (k) out[k] = v;
      }
      return out;
    }
    return {};
  };

  const backToCityMap = (state = mapContext) => {
    const pages = Taro.getCurrentPages();
    const previous = pages[pages.length - 2] as any;
    const prevRoute = String(previous?.route || previous?.path || previous?.$taroPath || "")
      .split("?")[0]
      .replace(/^\/+/, "");
    if (prevRoute === "pages/real-estate/projects" && isCityMapEntry(readPageRouteParams(previous))) {
      void Taro.navigateBack().catch(() => {
        void Taro.redirectTo({ url: mobileWorkUrl("projects", "list") + "&" + mapReturnQuery(state) });
      });
      return;
    }
    void Taro.redirectTo({ url: mobileWorkUrl("projects", "list") + "&" + mapReturnQuery(state) });
  };

  const openMode = (leaf: string) => {
    projectLeafRef.current = leaf;
    setProjectLeaf(leaf);
    if (leaf === "inventory" && selectedProjectIdRef.current && units.length === 0) {
      void selectProject(selectedProjectIdRef.current);
    }
  };

  const searchProjects = async (kwOverride?: string) => {
    const kw = (kwOverride ?? projectSearch).trim();
    const generation = ++listGenerationRef.current;
    try {
      const found = await apiListReProjects({ keyword: kw, size: 50, includeInternalContacts: hasReAction("unit") });
      if (generation !== listGenerationRef.current) return;
      projectsRef.current = found;
      setProjects(found);
      setMoreProjects(found.length === 50);
      if (found.length) await selectProject(found[0].id);
      else {
        selectedProjectIdRef.current = undefined;
        setSelectedProjectId(undefined);
        setUnits([]);
      }
    } catch (e: any) {
      void Taro.showToast({ title: e?.message || "项目搜索失败", icon: "none" });
    }
  };

  const loadMore = async () => {
    const last = projects[projects.length - 1];
    if (!last) return;
    const generation = listGenerationRef.current;
    const next = await apiListReProjects({
      keyword: projectSearch.trim(),
      beforeId: last.id,
      size: 50,
      includeInternalContacts: hasReAction("unit")
    });
    if (generation === listGenerationRef.current) {
      setProjects((prev) => [...prev, ...next.filter((r: any) => !prev.some((p) => p.id === r.id))]);
      setMoreProjects(next.length === 50);
    }
  };

  const openMapSource = (url?: string | null) => {
    if (!url || (url !== OSM_CREDIT && !osmSource(url))) return;
    if (process.env.TARO_ENV === "h5" && typeof window !== "undefined") {
      window.open(url, "_blank", "noopener,noreferrer");
    } else {
      void Taro.setClipboardData({ data: url });
    }
  };

  const handleCityInput = (nextCity: string) => {
    communityLookup.clear();
    cancelMapPoint();
    setLocationNotice("");
    const cloned = { ...newProj, city: nextCity };
    if (clearPickForChangedCity(cloned, pickedLocationRef.current)) {
      pickedLocationRef.current = undefined;
      setLocationNotice("已切换项目城市，请重新确认楼盘位置。");
    }
    setNewProj(cloned);
  };

  const handleCommunityInput = (nextKw: string) => {
    setCommunityKeyword(nextKw);
    communityLookup.clear();
    cancelMapPoint();
    setLocationNotice("");
  };

  const searchCommunities = () => {
    cancelMapPoint();
    setLocationNotice("");
    return communityLookup.search(communityKeyword, newProj.city);
  };

  const pickCommunity = (item: Place) => {
    if (!placeSearch.items.includes(item)) return;
    cancelMapPoint();
    communityLookup.clear();
    const cloned = { ...newProj };
    pickedLocationRef.current = applyCommunity(cloned, item, !!editing);
    setNewProj(cloned);
    const hasPoint = !!item.coordSystem && !!mapPoint(item.longitude, item.latitude);
    let hint = "请核对楼盘地址和位置。";
    if (!hasPoint) hint = "该结果未提供位置，可在地图上选点。";
    else if (!item.address) hint = "地图未提供街道门牌，请核对或填写楼盘地址。";
    setLocationNotice(`已选“${item.name}”${item.positionPrecision ? `（${item.positionPrecision}）` : ""}。${hint}`);
  };

  const pickerCenter = async (target: string) => {
    const cur = newProjRef.current;
    const existing = mapPoint(cur.longitude, cur.latitude);
    if (!existing) {
      const center = cityViewportCenter(cur.city, target);
      setPickerZoom(center ? DEFAULT_MAP_ZOOM : 4);
      return center ?? { lng: 104, lat: 35 };
    }
    setPickerZoom(DEFAULT_MAP_ZOOM);
    const source = cur.coordSystem || "GCJ02";
    if (source === target || (source === "CGCS2000" && target === "WGS84")) return existing;
    const point = await apiDisplayCoordinate(existing, source, target);
    const displayed = mapPoint(point?.lng, point?.lat);
    if (!displayed) throw new Error("无法读取原有楼盘坐标");
    return displayed;
  };

  const setMapLocation = async (point: MapPoint, system: string, address?: string, name?: string) => {
    cancelMapPoint();
    const current = locationGenerationRef.current;
    const cur = newProjRef.current;
    const previousAddress = cur.address;
    const selected: PickedLocation = {
      city: cur.city,
      point,
      address: address && address !== previousAddress ? address : undefined
    };
    pickedLocationRef.current = selected;
    const updated: NewProjState = {
      ...cur,
      longitude: point.lng,
      latitude: point.lat,
      coordSystem: system,
      address: address || cur.address,
      projectName: !cur.projectName && name ? name : cur.projectName
    };
    newProjRef.current = updated;
    setNewProj(updated);
    const prior = { address: updated.address, district: updated.district, projectName: updated.projectName };
    setLocationNotice("位置已选，正在查找对应地址…");
    try {
      const rev = await apiReverseReGeocode(point.lng, point.lat, system);
      if (current !== locationGenerationRef.current) return;
      setNewProj((latest) => {
        const next = { ...latest };
        if (rev?.address && !address && prior.address === latest.address && rev.address !== latest.address) {
          next.address = rev.address;
          selected.address = rev.address;
        }
        if (rev?.district && prior.district === latest.district && rev.district !== latest.district) {
          next.district = rev.district;
          selected.district = rev.district;
        }
        if (rev?.communityName && !prior.projectName && !latest.projectName) {
          next.projectName = rev.communityName;
        }
        if (rev?.city) {
          selected.city = rev.city;
          next.city = rev.city;
        }
        return next;
      });
      setLocationNotice(
        rev?.address || address
          ? "位置已选，请核对楼盘地址。"
          : "位置已选，暂未找到对应地址，请核对或手动填写楼盘地址。"
      );
    } catch {
      if (current === locationGenerationRef.current) {
        setLocationNotice("位置已选，地址查询未完成。可以直接填写楼盘地址。");
      }
    }
  };

  const chooseMapLocation = async () => {
    cancelMapPoint();
    communityLookup.clear();
    setLocationNotice("");
    const current = locationGenerationRef.current;
    setMapPreparing(true);
    try {
      if (process.env.TARO_ENV === "weapp") {
        const nativeStart = await pickerCenter("GCJ02");
        if (current !== locationGenerationRef.current) return;
        Taro.chooseLocation({
          longitude: nativeStart.lng,
          latitude: nativeStart.lat,
          success: (res) => {
            const point = mapPoint(res.longitude, res.latitude);
            if (current === locationGenerationRef.current && point) {
              void setMapLocation(point, "GCJ02", res.address, res.name);
            }
          },
          fail: (err) => {
            if (current === locationGenerationRef.current && !/cancel/i.test(err.errMsg || "")) {
              setLocationNotice("地图暂时无法打开，可以重新选点或搜索小区。");
            }
          }
        });
      } else {
        const start = await pickerCenter("WGS84");
        if (current === locationGenerationRef.current) setPickerStart(start);
      }
    } catch {
      if (current === locationGenerationRef.current) {
        setLocationNotice("未能读取当前楼盘的地图位置。请检查网络后重试。");
      }
    } finally {
      if (current === locationGenerationRef.current) setMapPreparing(false);
    }
  };

  const confirmMapPoint = () => {
    if (pickerStart && pendingPoint) void setMapLocation(pendingPoint, "WGS84");
  };

  const closeProjectSheet = (saved = false) => {
    resetDraftLocation();
    setShowCreateSheet(false);
    if (fromCityMap && routeIntent === "create" && !saved) backToCityMap();
  };

  const editProject = async () => {
    if (!activeProject) return;
    const projectId = activeProject.id;
    const current = resetDraftLocation();
    try {
      const p = await apiGetReProject(projectId, true);
      if (current !== draftGenerationRef.current || selectedProjectIdRef.current !== projectId) return;
      setEditing(p);
      setNewProj({
        saleMode: p.saleMode || "SELF_MANAGED",
        saleStatus: p.saleStatus || "ON_SALE",
        projectCode: p.projectCode || "",
        projectName: p.projectName || "",
        city: p.city || DEFAULT_PROJECT_CITY,
        district: p.district || "",
        address: p.address || "",
        salesOfficeAddress: p.salesOfficeAddress || "",
        longitude: p.longitude ?? undefined,
        latitude: p.latitude ?? undefined,
        coordSystem: p.coordSystem || "GCJ02"
      });
      setOther({
        filingContactName: p.filingContactName || "",
        filingContactPhone: p.filingContactPhone || "",
        registeredName: p.registeredName || "",
        developerName: p.developerName || "",
        agencyName: p.agencyName || "",
        propertyCompany: p.propertyCompany || "",
        businessHours: p.businessHours || "",
        receivingLegalEntity: p.receivingLegalEntity || ""
      });
      setDraftDossier(p.dossier || emptyDossier());
      setDraftModel(p.sandtable || null);
      setDraftContacts(p.contacts || []);
      setDraftRooms([]);
      setShowCreateSheet(true);
    } catch (e: any) {
      if (current === draftGenerationRef.current) {
        void Taro.showToast({ title: e?.message || "未能读取楼盘", icon: "none" });
      }
    }
  };

  const submitNewProject = async () => {
    if (!newProj.projectName.trim() || !newProj.city.trim()) {
      void Taro.showToast({ title: "请填写项目名称和城市", icon: "none" });
      return;
    }
    if (savingProject) return;
    if (draftRooms.some((r) => !r.buildingCode || !r.roomNo || !(Number(r.totalPrice) > 0))) {
      void Taro.showToast({ title: "请补齐首批房号、楼栋和总价", icon: "none" });
      return;
    }
    setSavingProject(true);
    const draft = draftGenerationRef.current;
    try {
      const saved = await apiCreateOrUpdateReProject({
        ...(editing || {}),
        ...newProj,
        ...other,
        contacts: draftContacts,
        registration: {
          createOnly: !editing,
          expectedVersion: editing?.version,
          dossier: draftDossier,
          model: draftModel || undefined,
          openingUnits: editing ? undefined : draftRooms
        }
      });
      if (draft === draftGenerationRef.current) {
        selectedProjectIdRef.current = saved.id;
        setSelectedProjectId(saved.id);
        if (!archiveView) {
          routeProjectRef.current = saved.id;
          setRouteProject(saved.id);
        } else {
          setProjectSearch("");
        }
        closeProjectSheet(true);
      }
      void Taro.showToast({ title: "项目已保存", icon: "success" });
      if (fromCityMap && routeIntent === "create") {
        const state: MapReturnState = { city: newProj.city, keyword: "", focusId: saved.id, listOpen: true };
        Taro.eventCenter.trigger("re-city-project-saved", state);
        backToCityMap(state);
        return;
      }
      await loadInitial();
    } catch (e: any) {
      void Taro.showToast({ title: e?.message || "保存失败", icon: "none" });
    } finally {
      setSavingProject(false);
    }
  };

  const refreshLedgerEntry = async () => {
    const id = selectedProjectIdRef.current;
    if (!id) return;
    try {
      const updated = await apiGetReProject(id, hasReAction("unit"), true);
      if (selectedProjectIdRef.current !== id) return;
      setProjects((prev) => prev.map((p) => (p.id === id ? updated : p)));
      await selectProject(id);
    } catch (e: any) {
      setSyncIssue(e?.message || "已保存，重新读取楼盘时网络中断");
    }
  };

  const showBuildingRooms = (code: string) => {
    projectLeafRef.current = "inventory";
    setProjectLeaf("inventory");
    setBuilding(code);
    setOnlySale(true);
    if (selectedProjectIdRef.current && units.length === 0) {
      void selectProject(selectedProjectIdRef.current);
    }
  };

  const openAllProjectRooms = () => {
    if (selectedProjectId) {
      void Taro.redirectTo({ url: mobileWorkUrl("projects", "inventory", selectedProjectId) });
    }
  };

  const startVerification = (unit: { id: number; projectId: number; version: number; unitStatus: string }) => {
    setVerificationRoom(unit);
    const choices = roomVerificationChoices(unit.unitStatus);
    setVerificationStatus(choices.length === 1 ? choices[0] : "");
    setVerificationEvidence("");
  };

  const submitVerification = async () => {
    if (!verificationRoom || !verificationStatus || !verificationEvidence.trim() || verifying) return;
    setVerifying(true);
    try {
      await request({
        url: "/api/real-estate/units/" + verificationRoom.id + "/resolve-conflict",
        method: "POST",
        data: {
          expectedVersion: verificationRoom.version,
          verifiedStatus: verificationStatus,
          evidence: verificationEvidence.trim()
        }
      });
      const pid = verificationRoom.projectId;
      setVerificationRoom(undefined);
      if (selectedProjectId === pid) await selectProject(pid);
      void Taro.showToast({ title: "房态已核验", icon: "success" });
    } catch (error: any) {
      void Taro.showToast({ title: error?.message || "提交失败，请刷新房态核对", icon: "none" });
    } finally {
      setVerifying(false);
    }
  };

  const handleHold = async (unitId: number) => {
    if (!defaultOppId) {
      void Taro.showToast({ title: "请先建立购房机会再锁房", icon: "none" });
      return;
    }
    try {
      const res = await apiRequestReUnitHold(unitId, defaultOppId);
      void Taro.showToast({
        title: res.requestStatus === "CONFIRMED" ? "锁房成功" : "已提交代理案场回执确认",
        icon: "success"
      });
      if (selectedProjectId) await selectProject(selectedProjectId);
    } catch (err: any) {
      void Taro.showToast({ title: err?.message || "锁房失败", icon: "none" });
    }
  };

  const openQuote = (unitId: number) => {
    const url =
      mobileWorkUrl("contracts", "quotes") +
      "&intent=quote&unitId=" +
      unitId +
      "&projectId=" +
      selectedProjectId +
      (defaultOppId ? "&opportunityId=" + defaultOppId : "");
    void Taro.navigateTo({ url });
  };

  const runAiMatch = async () => {
    if (!defaultOppId) {
      void Taro.showToast({ title: "缺少购房机会", icon: "none" });
      return;
    }
    const sequence = ++matchGenerationRef.current;
    setSelectedRoomIds([]);
    setAiResult(null);
    setMatchBusy(true);
    try {
      const data = await apiMatchReAiUnits(defaultOppId, selectedProjectId);
      if (sequence === matchGenerationRef.current) setAiResult(data);
    } catch (e: any) {
      if (sequence === matchGenerationRef.current) void Taro.showToast({ title: e?.message || "推荐失败", icon: "none" });
    } finally {
      if (sequence === matchGenerationRef.current) setMatchBusy(false);
    }
  };

  const runAutoRecommend = async () => {
    if (!defaultOppId) {
      void Taro.showToast({ title: "缺少购房机会", icon: "none" });
      return;
    }
    const sequence = ++matchGenerationRef.current;
    setMatchBusy(true);
    setSelectedRoomIds([]);
    setAiResult(null);
    try {
      const rec = await apiTriggerReAutoRecommend(defaultOppId, "MOBILE_PROJECTS");
      if (sequence !== matchGenerationRef.current) return;
      setAutoRecQuestions(rec.followUpQuestions || []);
      setAiResult({ summary: "按家庭需求推荐 · 全部在售项目", candidates: rec.topRecommendations || [] });
    } catch (e: any) {
      if (sequence === matchGenerationRef.current) void Taro.showToast({ title: e?.message || "推荐失败", icon: "none" });
    } finally {
      if (sequence === matchGenerationRef.current) setMatchBusy(false);
    }
  };

  const toggleRoom = (id: number) => {
    setSelectedRoomIds((prev) => (prev.includes(id) ? prev.filter((v) => v !== id) : [...prev, id]));
  };

  const createShare = async () => {
    if (!canShare || shareScope !== estateViewScope() || issuer.busy || matchBusy || shareId) return;
    setShareToken("");
    if (!defaultOppId || !selectedRoomIds.length || !/^\d{4}$/.test(recipientLast4)) {
      void Taro.showToast({ title: "请勾选房源并填写受邀客户手机号后四位", icon: "none" });
      return;
    }
    const origin = shareOrigin();
    if (!origin) {
      void Taro.showToast({ title: "请管理员设置对外选房页网址", icon: "none" });
      return;
    }
    const generation = matchGenerationRef.current;
    setMatchBusy(true);
    try {
      const share = await issuer.submit(shareScope, {
        opportunityId: defaultOppId, unitIds: [...selectedRoomIds], recipientPhoneLast4: recipientLast4, includeTour
      }, (body) => {
        if (shareScope !== estateViewScope()) throw new Error("当前空间已切换，请重新选房");
        return apiCreateReShareGrant(body);
      });
      if (!share || generation !== matchGenerationRef.current || shareScope !== estateViewScope()) return;
      setShareToken(origin + "/public/re-share/" + encodeURIComponent(share.shareToken));
      setShareId(share.id);
    } catch (e: any) {
      void Taro.showToast({ title: e?.message || "分享生成失败", icon: "none" });
    } finally {
      if (generation === matchGenerationRef.current) setMatchBusy(false);
    }
  };

  const copyShare = () => {
    if (canShare && shareToken && shareScope === estateViewScope()) void Taro.setClipboardData({ data: shareToken });
  };

  const revokeShare = () => {
    if (!canShare || !shareId || matchBusy || shareScope !== estateViewScope()) return;
    const target = shareId;
    const generation = matchGenerationRef.current;
    void Taro.showModal({
      title: "撤回外客分享",
      content: "撤回后此链接将无法打开。",
      success: async (r) => {
        if (!r.confirm || shareScope !== estateViewScope() || generation !== matchGenerationRef.current) return;
        setMatchBusy(true);
        setShareToken("");
        try {
          const result = await request<{ revoked: boolean }>({ url: "/api/real-estate/shares/" + target + "/revoke", method: "POST" });
          if (!result?.revoked) throw new Error("未确认撤回，请重试");
          if (shareScope === estateViewScope()) setShareId((curr) => curr === target ? undefined : curr);
        } catch (e: any) {
          void Taro.showToast({ title: e?.message || "撤回失败", icon: "none" });
        } finally {
          if (generation === matchGenerationRef.current) setMatchBusy(false);
        }
      }
    });
  };

  if (estateAccess !== "allowed") {
    return <ReAccessNotice state={estateAccess} onRetry={() => void retryAccess()} />;
  }

  const canIntake = !snapshotOnly && hasReAction("unit") && hasReAction("query");
  const intake = canIntake && intakeOpen ? (
    <ReProjectIntake
      key={estateViewScope()}
      close={() => setIntakeOpen(false)}
      refresh={() => {
        if (mapEntry) setIntakeEpoch(n => n + 1);
        else void loadInitial();
      }}
    />
  ) : null;
  if (mapEntry) {
    return (
      <>
      <ReCityProjectMap
        key={intakeEpoch}
        onIntake={canIntake ? () => setIntakeOpen(true) : undefined}
        initial={mapContext}
        visible={mapVisible}
        onDetail={openFromCityMap}
        onArchive={openCityArchive}
        onCreate={startCityProject}
      />
      {intake}
      </>
    );
  }

  return (
    <View className="estate-page re-projects-page">
      <ReMobileNav
        active="projects"
        title={
          fromCityMap && routeIntent === "create"
            ? "新建项目"
            : fromCityMap && detailView
              ? detailTitle
              : "项目台账"
        }
        backLabel={fromCityMap ? "返回地图" : undefined}
        onReturn={fromCityMap ? () => backToCityMap() : undefined}
      />

      {intake}
      {snapshotOnly && (
        <View className="sync-issue">离线房源资料 · {snapshotAt} 保存 · 每盘最多 200 套，联网后核对现价与房态</View>
      )}
      {syncIssue ? (
        <View className="sync-issue">
          <Text>{syncIssue}</Text>
          <Button size="mini" onClick={() => void refreshCurrent()}>
            重新同步
          </Button>
        </View>
      ) : null}
      {(loadIssue || dataIssue) ? (
        <View className="sync-issue">
          <Text>{dataIssue || loadIssue}</Text>
          <Button size="mini" onClick={() => void loadInitial()}>
            重新加载
          </Button>
        </View>
      ) : null}

      {(!fromCityMap || (!detailView && routeIntent !== "create")) && (
        <View className="header-bar">
          <View style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            <Text className="title" style={{ whiteSpace: "nowrap" }}>
              {fromCityMap ? "全部项目台账" : "在售项目与 AI 选房"}
            </Text>
            <View style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "nowrap" }}>
              {projectListReady && !dataIssue && canIntake && (
                <Button size="mini" style={{ flexShrink: 0, whiteSpace: "nowrap", margin: 0 }} onClick={() => setIntakeOpen(true)}>
                  资料建盘
                </Button>
              )}
              {projectListReady && !dataIssue && !snapshotOnly && hasReAction("unit") && (
                <Button size="mini" style={{ flexShrink: 0, whiteSpace: "nowrap", margin: 0 }} onClick={() => void openCatalog()}>
                  公共盘库
                </Button>
              )}
              {projectListReady && !dataIssue && !snapshotOnly && hasReAction("unit") && (
                <Button
                  size="mini"
                  className="project-primary"
                  type="primary"
                  style={{ flexShrink: 0, whiteSpace: "nowrap", margin: 0 }}
                  onClick={() => openNewProjectSheet()}
                >
                  新建项目
                </Button>
              )}
            </View>
          </View>
        </View>
      )}

      {catalogOpen && (
        <View className="section-card" style={{ marginBottom: "12px" }}>
          <View style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
            <Text style={{ fontWeight: 600, fontSize: "14px" }}>平台公共标准楼盘库 · 一键引用</Text>
            <Button size="mini" onClick={() => setCatalogOpen(false)}>关闭</Button>
          </View>
          {catalogLoading ? (
            <Text className="estate-load-hint">正在加载公共楼盘…</Text>
          ) : catalogItems.length === 0 ? (
            <Text className="estate-load-hint">暂无可引用的公共楼盘</Text>
          ) : (
            catalogItems.map((item) => (
              <View
                key={item.sourceProjectId}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "8px 0",
                  borderBottom: "1px solid #eef2f7",
                  gap: "8px"
                }}
              >
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ display: "block", fontWeight: 600, fontSize: "13px" }}>{item.projectName}</Text>
                  <Text style={{ display: "block", fontSize: "11px", color: "#64748b" }}>
                    {[
                      item.city,
                      item.district,
                      `可售 ${item.unitCount} 套`,
                      item.minTotalPrice ? `${Math.round(item.minTotalPrice / 10000)}万起` : ""
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </Text>
                </View>
                <Button
                  size="mini"
                  type={item.imported ? "default" : "primary"}
                  disabled={item.imported || catalogImportingId !== null}
                  onClick={() => void handleCatalogImport(item)}
                >
                  {item.imported ? "已引用" : catalogImportingId === item.sourceProjectId ? "引用中" : "一键引用"}
                </Button>
              </View>
            ))
          )}
        </View>
      )}

      {!dataIssue && !projectListReady && !snapshotOnly && (
        <Text className="estate-load-hint">正在读取项目…</Text>
      )}

      {!dataIssue && (projectListReady || snapshotOnly) && (
        <>
          {!showCreateSheet && routeIntent !== "create" && (
            <View className="proj-sections">
              {(detailView ? DETAIL_MODES : mobileModes).map((s) => (
                <Button
                  key={s.key}
                  size="mini"
                  className={s.key === projectLeaf ? "chosen" : ""}
                  onClick={() => openMode(s.key)}
                >
                  {s.label}
                </Button>
              ))}
            </View>
          )}

          {showCreateSheet && (
            <View className="re-ios-form">
              {/* 分组 1：位置与地图定位 */}
              <Text className="re-ios-sec-title">位置与地图定位</Text>
              <View className="re-ios-group">
                <View className="re-ios-row">
                  <Text className="re-ios-label">项目城市</Text>
                  <Input
                    value={newProj.city}
                    className="re-ios-input"
                    placeholder="如：北京市"
                    onInput={(e) => handleCityInput(e.detail.value)}
                  />
                </View>

                <View className="re-ios-row">
                  <Text className="re-ios-label">小区名称</Text>
                  <View className="re-ios-search-ctrl">
                    <Input
                      value={communityKeyword}
                      className="re-ios-input"
                      confirmType="search"
                      placeholder="输入小区名检索"
                      onInput={(e) => handleCommunityInput(e.detail.value)}
                      onConfirm={() => void searchCommunities()}
                    />
                    <Button
                      className="re-ios-mini-btn"
                      disabled={placeSearch.state === "loading"}
                      loading={placeSearch.state === "loading"}
                      onClick={() => void searchCommunities()}
                    >
                      搜索
                    </Button>
                  </View>
                </View>

                <View
                  className="re-ios-row is-clickable"
                  onClick={() => {
                    if (mapPreparing) return;
                    if (pickerStart) cancelMapPoint();
                    else void chooseMapLocation();
                  }}
                >
                  <View className="re-ios-label-with-icon">
                    <View className="re-ios-pin-badge">
                      <AppIcon name="locate" size={13} />
                    </View>
                    <Text className="re-ios-label">地图选点</Text>
                  </View>
                  <View className="re-ios-row-right">
                    <Text className={`re-ios-row-val${mapPoint(newProj.longitude, newProj.latitude) ? " is-done" : " is-link"}`}>
                      {mapPreparing
                        ? "定位中…"
                        : pickerStart
                          ? "收起地图"
                          : mapPoint(newProj.longitude, newProj.latitude)
                            ? `${Number(newProj.longitude).toFixed(3)}, ${Number(newProj.latitude).toFixed(3)}`
                            : "去地图标点"}
                    </Text>
                    <View style={pickerStart ? { transform: "rotate(180deg)", display: "flex", color: "#c2c6ce" } : { display: "flex", color: "#c2c6ce" }}>
                      <AppIcon name={pickerStart ? "chevron-down" : "chevron-right"} size={13} />
                    </View>
                  </View>
                </View>

                {placeSearch.message ? (
                  <View className="re-ios-inline-pad">
                    <Text className="location-message">{placeSearch.message}</Text>
                  </View>
                ) : null}

                {placeSearch.items.length > 0 && (
                  <View className="re-ios-inline-pad">
                    <View className="re-comm-list">
                      {placeSearch.items.map((c, idx) => (
                        <View
                          key={`${[c.source, c.name, c.longitude, c.latitude].join("/")}-${idx}`}
                          className="re-comm-item"
                        >
                          <View className="community-choice" onClick={() => pickCommunity(c)}>
                            <Text className="unit-name">{c.name}</Text>
                            <Text className="reason">{[c.city, c.district, c.address].filter(Boolean).join(" · ")}</Text>
                            {(c.placeType || c.positionPrecision) && (
                              <Text className="reason">
                                {[c.placeType, c.positionPrecision].filter(Boolean).join(" · ")}
                              </Text>
                            )}
                          </View>
                          {osmSource(c.sourceUrl) && (
                            <Text className="map-credit" onClick={() => openMapSource(c.sourceUrl)}>
                              来源
                            </Text>
                          )}
                        </View>
                      ))}
                      {hasOsmResults && (
                        <Text className="map-credit" onClick={() => openMapSource(OSM_CREDIT)}>
                          © OpenStreetMap contributors
                        </Text>
                      )}
                    </View>
                  </View>
                )}

                {process.env.TARO_ENV !== "weapp" && pickerStart && (
                  <View className="re-ios-map-panel">
                    <Text className="pin-picker-tip">
                      {pendingPoint
                        ? `已标点：${pendingPoint.lng.toFixed(5)}, ${pendingPoint.lat.toFixed(5)}`
                        : "轻点地图标定楼盘精确位置"}
                    </Text>
                    <ReLocationMap
                      center={pickerStart}
                      zoom={pickerZoom}
                      city={newProj.city}
                      selectedPoint={pendingPoint}
                      picking
                      onPick={(pt) => setPendingPoint(pt)}
                    />
                    <View className="pin-picker-actions">
                      <Button className="pin-btn cancel" onClick={cancelMapPoint}>
                        取消
                      </Button>
                      <Button
                        className="pin-btn confirm"
                        disabled={!pendingPoint}
                        onClick={confirmMapPoint}
                      >
                        确认使用此位置
                      </Button>
                    </View>
                  </View>
                )}

                {locationNotice ? (
                  <View className="re-ios-inline-pad">
                    <Text className="location-message">{locationNotice}</Text>
                  </View>
                ) : null}
              </View>

              {/* 分组 2：项目基本信息 */}
              <Text className="re-ios-sec-title">基本信息</Text>
              <View className="re-ios-group">
                <View className="re-ios-row">
                  <Text className="re-ios-label">
                    项目名称<Text className="re-ios-req">*</Text>
                  </Text>
                  <Input
                    value={newProj.projectName}
                    className="re-ios-input"
                    placeholder="选小区自动带入或手填"
                    onInput={(e) => setNewProj((p) => ({ ...p, projectName: e.detail.value }))}
                  />
                </View>

                <View className="re-ios-row">
                  <Text className="re-ios-label">区县板块</Text>
                  <Input
                    value={newProj.district}
                    className="re-ios-input"
                    placeholder="如：朝阳区"
                    onInput={(e) => setNewProj((p) => ({ ...p, district: e.detail.value }))}
                  />
                </View>

                <View className="re-ios-row">
                  <Text className="re-ios-label">楼盘地址</Text>
                  <Input
                    value={newProj.address}
                    className="re-ios-input"
                    placeholder="街道及门牌号"
                    onInput={(e) => setNewProj((p) => ({ ...p, address: e.detail.value }))}
                  />
                </View>

                <View className="re-ios-row">
                  <Text className="re-ios-label">售楼处</Text>
                  <Input
                    value={newProj.salesOfficeAddress}
                    className="re-ios-input"
                    placeholder="选填"
                    onInput={(e) => setNewProj((p) => ({ ...p, salesOfficeAddress: e.detail.value }))}
                  />
                </View>

                <View className="re-ios-row">
                  <Text className="re-ios-label">项目编码</Text>
                  <Input
                    value={newProj.projectCode}
                    disabled={!!editing}
                    className="re-ios-input is-mono"
                    onInput={(e) => setNewProj((p) => ({ ...p, projectCode: e.detail.value }))}
                  />
                </View>
              </View>

              {/* 分组 3：合作方式与销售状态 */}
              <Text className="re-ios-sec-title">合作与销售状态</Text>
              <View className="re-ios-group">
                <Picker
                  mode="selector"
                  range={["自营项目", "代理项目"]}
                  value={newProj.saleMode === "AGENCY" ? 1 : 0}
                  onChange={(e) =>
                    setNewProj((p) => ({ ...p, saleMode: Number(e.detail.value) ? "AGENCY" : "SELF_MANAGED" }))
                  }
                >
                  <View className="re-ios-row is-clickable">
                    <Text className="re-ios-label">合作方式</Text>
                    <View className="re-ios-row-right">
                      <Text className="re-ios-row-val">
                        {newProj.saleMode === "AGENCY" ? "代理项目" : "自营项目"}
                      </Text>
                      <AppIcon name="chevron-right" size={13} color="#c2c6ce" />
                    </View>
                  </View>
                </Picker>

                <Picker
                  mode="selector"
                  range={Object.values(PROJECT_STAGES)}
                  value={Math.max(0, Object.keys(PROJECT_STAGES).indexOf(newProj.saleStatus))}
                  onChange={(e) =>
                    setNewProj((p) => ({ ...p, saleStatus: Object.keys(PROJECT_STAGES)[Number(e.detail.value)] }))
                  }
                >
                  <View className="re-ios-row is-clickable">
                    <Text className="re-ios-label">销售状态</Text>
                    <View className="re-ios-row-right">
                      <Text className="re-ios-row-val">{PROJECT_STAGES[newProj.saleStatus]}</Text>
                      <AppIcon name="chevron-right" size={13} color="#c2c6ce" />
                    </View>
                  </View>
                </Picker>
              </View>

              {/* 分组 4：补充资料 */}
              <Text className="re-ios-sec-title">补充信息（选填）</Text>
              <View className="re-ios-group">
                {OTHER_FIELDS.map(({ key, label }) => (
                  <View key={key} className="re-ios-row">
                    <Text className="re-ios-label">{label}</Text>
                    <Input
                      value={other[key]}
                      className="re-ios-input"
                      placeholder="选填"
                      onInput={(e) => setOther((prev) => ({ ...prev, [key]: e.detail.value }))}
                    />
                  </View>
                ))}
              </View>

              {/* 分组 5：项目联系人与楼盘档案 */}
              <Text className="re-ios-sec-title">联系人与楼盘档案</Text>
              <View className="re-ios-group re-ios-group-padded">
                {draftContacts.map((c, i) => (
                  <View key={i} className="contact-draft-card">
                    <View className="contact-draft-grid">
                      <Input
                        value={c.name || ""}
                        className="buyer-input"
                        placeholder="联系人姓名"
                        onInput={(e) =>
                          setDraftContacts((prev) =>
                            prev.map((x, idx) => (idx === i ? { ...x, name: e.detail.value } : x))
                          )
                        }
                      />
                      <Input
                        value={c.role || ""}
                        className="buyer-input"
                        placeholder="职责"
                        onInput={(e) =>
                          setDraftContacts((prev) =>
                            prev.map((x, idx) => (idx === i ? { ...x, role: e.detail.value } : x))
                          )
                        }
                      />
                    </View>
                    <Input
                      value={c.phone || ""}
                      className="buyer-input"
                      placeholder="联系方式"
                      onInput={(e) =>
                        setDraftContacts((prev) =>
                          prev.map((x, idx) => (idx === i ? { ...x, phone: e.detail.value } : x))
                        )
                      }
                    />
                    <View className="contact-draft-foot">
                      <Label className="contact-switch">
                        <Switch
                          checked={c.internalOnly !== false}
                          onChange={(e) =>
                            setDraftContacts((prev) =>
                              prev.map((x, idx) => (idx === i ? { ...x, internalOnly: Boolean(e.detail.value) } : x))
                            )
                          }
                        />
                        <Text>仅内部可见</Text>
                      </Label>
                      <Button
                        className="contact-del-btn"
                        onClick={() => setDraftContacts((prev) => prev.filter((_, idx) => idx !== i))}
                      >
                        移除
                      </Button>
                    </View>
                  </View>
                ))}
                <Button
                  className="sheet-add-btn"
                  onClick={() => setDraftContacts((prev) => [...prev, { name: "", role: "", phone: "", internalOnly: true }])}
                >
                  + 添加内部联系人
                </Button>

                <ReMobileProjectDossier
                  value={draftDossier}
                  rooms={editing ? undefined : draftRooms}
                  editable
                  onChange={setDraftDossier}
                  onRoomsChange={setDraftRooms}
                />
                <ReMobileModelEditor value={draftModel} buildings={draftDossier.buildings} onChange={setDraftModel} />
              </View>

              <View className="re-ios-sticky-footer">
                <Button className="u-btn outline" onClick={() => closeProjectSheet(false)}>
                  取消
                </Button>
                <Button
                  className="u-btn primary"
                  loading={savingProject}
                  disabled={savingProject}
                  onClick={() => void submitNewProject()}
                >
                  保存项目
                </Button>
              </View>
            </View>
          )}

          {matchMode && (
            <View className="opp-bar">
              <Picker
                mode="selector"
                range={opportunityLabels}
                value={Math.max(0, opportunities.findIndex((o) => o.id === defaultOppId))}
                onChange={(e) => {
                  const idx = Number(e?.detail?.value);
                  if (opportunities[idx]) setDefaultOppId(opportunities[idx].id);
                }}
              >
                <View
                  className="opp-picker"
                  style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}
                >
                  <Text style={{ color: "#4e5969", fontSize: "13px", flexShrink: 0 }}>当前服务客户</Text>
                  <View
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "4px",
                      minWidth: 0,
                      color: "#1f2329",
                      fontSize: "13.5px",
                      fontWeight: 600
                    }}
                  >
                    <Text style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {selectedOpportunityLabel || "点击选择客户"}
                    </Text>
                    <AppIcon name="chevron-right" size={14} />
                  </View>
                </View>
              </Picker>
            </View>
          )}

          {!showCreateSheet && routeIntent !== "create" && (
            <>
              {projectLeaf === "list" && !detailView && (
                <View className="project-search">
                  <Input
                    value={projectSearch}
                    confirmType="search"
                    placeholder="按项目、城市或区域搜索"
                    onInput={(e) => setProjectSearch(e.detail.value)}
                    onConfirm={() => void searchProjects()}
                  />
                  <Button size="mini" onClick={() => void searchProjects()}>
                    搜索
                  </Button>
                </View>
              )}

              {!detailView && (
                <ScrollView scrollX showScrollbar={false} className="proj-tabs">
                  {projects.map((p, idx) => (
                    <View
                      key={`proj-${p.id}-${idx}`}
                      className={`proj-pill ${selectedProjectId === p.id ? "active" : ""}`}
                      onClick={() => void selectProject(p.id)}
                    >
                      <Text>{p.projectName}</Text>
                      <Text className="mode-tag">{p.saleMode === "AGENCY" ? "代理" : "自营"}</Text>
                    </View>
                  ))}
                </ScrollView>
              )}

              {moreProjects && projectLeaf === "list" && (
                <Button size="mini" onClick={() => void loadMore()}>
                  更多项目
                </Button>
              )}
              {!activeProject && !projects.length && (
                <Text className="unit-meta">
                  {projectSearch ? "没有符合当前筛选条件的项目" : "当前可查看范围内尚未登记项目"}
                </Text>
              )}
              {!projects.length && projectSearch && (
                <Button
                  size="mini"
                  onClick={() => {
                    setProjectSearch("");
                    void searchProjects("");
                  }}
                >
                  清除筛选
                </Button>
              )}

              {activeProject && (
                <View className="proj-hero-card">
                  <View className="proj-hero-head">
                    <View className="proj-hero-title-wrap">
                      <Text className="proj-hero-name">{activeProject.projectName}</Text>
                      <Text className="proj-status-pill">
                        {activeProject.saleMode === "AGENCY" ? "代理在售" : "自营在售"}
                      </Text>
                    </View>
                    {!snapshotOnly && hasReAction("unit") && (
                      <Button className="proj-edit-btn" onClick={() => void editProject()}>
                        编辑资料
                      </Button>
                    )}
                  </View>

                  <View className="proj-meta-box">
                    {(activeProject.filingContactName || activeProject.filingContactPhone) && (
                      <View className="proj-meta-row">
                        <Text className="proj-meta-key">报备对接</Text>
                        <Text className="proj-meta-val strong">
                          {activeProject.filingContactName || "-"}
                          {activeProject.filingContactPhone ? ` · ${activeProject.filingContactPhone}` : ""}
                        </Text>
                      </View>
                    )}
                    <View className="proj-meta-row">
                      <Text className="proj-meta-key">物业接待</Text>
                      <Text className="proj-meta-val">
                        {activeProject.propertyCompany || "物业公司待补"} ·{" "}
                        {activeProject.businessHours || "接待时间待补"}
                      </Text>
                    </View>
                    {(activeProject.contacts || []).map((c: any, idx: number) => (
                      <View key={`contact-${c.name || ""}-${idx}`} className="proj-meta-row">
                        <Text className="proj-meta-key">{c.role}</Text>
                        <Text className="proj-meta-val">
                          {c.name} · {c.phone}
                        </Text>
                      </View>
                    ))}
                    {fromCityMap && projectLeaf === "list" && (
                      <>
                        {(activeProject.address || activeProject.district) && (
                          <View className="proj-meta-row">
                            <Text className="proj-meta-key">项目位置</Text>
                            <Text className="proj-meta-val">
                              {[activeProject.city, activeProject.district, activeProject.address]
                                .filter(Boolean)
                                .join(" · ")}
                            </Text>
                          </View>
                        )}
                        {activeProject.developerName && (
                          <View className="proj-meta-row">
                            <Text className="proj-meta-key">开发企业</Text>
                            <Text className="proj-meta-val">{activeProject.developerName}</Text>
                          </View>
                        )}
                        {activeProject.salesOfficeAddress && (
                          <View className="proj-meta-row">
                            <Text className="proj-meta-key">售楼处址</Text>
                            <Text className="proj-meta-val">{activeProject.salesOfficeAddress}</Text>
                          </View>
                        )}
                      </>
                    )}
                  </View>

                  {!snapshotOnly && !matchMode && (
                    <ReProjectLedgerEntry
                      key={`ledger-${activeProject.id}`}
                      project={activeProject}
                      onSaved={() => void refreshLedgerEntry()}
                    />
                  )}
                  {activeProject.dossier && projectLeaf === "list" && (
                    <ReMobileProjectDossier value={activeProject.dossier} />
                  )}
                  {projectLeaf === "materials" && (
                    <ReMobileAmap3DSandtable
                      key={`amap3d-${activeProject.id}`}
                      city={activeProject.city}
                      onMatch={snapshotOnly ? undefined : buyer=>{
                        setOpportunities(prev=>[buyer,...prev.filter(o=>o.id!==buyer.id)]);
                        setDefaultOppId(buyer.id);
                        openMode("recommendations");
                      }}
                      projectId={activeProject.id}
                      projectName={activeProject.projectName}
                      centerGcj02={
                        nearbyProject?.gcj02Lng != null && nearbyProject?.gcj02Lat != null
                          ? [Number(nearbyProject.gcj02Lng), Number(nearbyProject.gcj02Lat)]
                          : normalizeToGcj02(
                              activeProject.longitude,
                              activeProject.latitude,
                              activeProject.coordSystem
                            )
                      }
                      sandtable={activeProject.sandtable}
                      buildings={activeProject.dossier?.buildings}
                      canSyncPoi={!snapshotOnly && hasReAction("unit")}
                      onBuilding={showBuildingRooms}
                    />
                  )}
                  {nearbyProject && projectLeaf === "nearby" && (
                    <View style={{ marginTop: "10px" }}>
                      <ReMobileProjectNearby
                        key={`nearby-${nearbyProject.projectId}`}
                        project={nearbyProject}
                        panorama={activeProject.panoramaUrl}
                      />
                    </View>
                  )}
                  {building && (
                    <Button
                      className="proj-filter-chip"
                      style={{ marginTop: "10px" }}
                      onClick={() => setBuilding("")}
                    >
                      当前楼栋：{building} · 点击显示全部
                    </Button>
                  )}
                </View>
              )}

              {matchMode && !snapshotOnly && (
                <View className="ai-box">
                  <Button size="mini" className="project-primary" type="primary" onClick={() => void runAiMatch()}>
                    AI 智能选房推荐
                  </Button>
                  <Button
                    size="mini"
                    type="default"
                    style={{ marginLeft: "6px" }}
                    onClick={() => void runAutoRecommend()}
                  >
                    触发 Top-3 补问
                  </Button>
                  {selectedRoomIds.length > 0 && canShare && (
                    <>
                      <Input
                        value={recipientLast4}
                        type="number"
                        maxlength={4}
                        className="buyer-input"
                        style={{ marginTop: "8px" }}
                        placeholder="受邀客户手机号后四位"
                        onInput={(e) => setRecipientLast4(e.detail.value)}
                      />
                      <View style={{fontSize:"13px",padding:"10px 0",color:"#215ad3"}} onClick={()=>setIncludeTour(!includeTour)}>
                        {includeTour?"☑":"☐"} 附上已核验的楼栋与配套
                      </View>
                      <Button size="mini" disabled={matchBusy || !!shareId} onClick={() => void createShare()}>
                        分享已选 {selectedRoomIds.length} 套
                      </Button>
                    </>
                  )}
                  {canShare && !!shareId && (
                    <View className="share-tip">
                      {shareToken && (
                        <>
                          <Text selectable>{shareToken}</Text>
                          <Button size="mini" onClick={copyShare}>复制链接</Button>
                        </>
                      )}
                      <Button size="mini" disabled={matchBusy} onClick={revokeShare}>
                        {shareToken ? "撤回此分享" : "重新确认撤回"}
                      </Button>
                    </View>
                  )}
                  {autoRecQuestions.length > 0 && (
                    <View className="ai-summary">
                      <Text className="ai-title">建议先追问补齐：{autoRecQuestions.join("；")}</Text>
                    </View>
                  )}
                  {aiResult && (
                    <View className="ai-summary">
                      <Text className="ai-title">{aiResult.summary}</Text>
                      {(aiResult.candidates || []).map((item: any, idx: number) => (
                        <View key={`ai-unit-${item.unit?.id ?? "x"}-${idx}`} className="ai-item">
                          <Text className="unit-name">
                            {item.projectName} · {item.unit.unitLabel} · {formatExactMoney(item.unit.totalPrice)}
                          </Text>
                          <Text className="reason">{item.matchReason}</Text>
                          <Text className="reason">
                            房态核验 · {(item.unit.lastVerifiedAt || "").replace("T", " ")}
                          </Text>
                          {canShare && <Button size="mini" onClick={() => toggleRoom(item.unit.id)}>
                            {selectedRoomIds.includes(item.unit.id) ? "移出分享" : "加入分享"}
                          </Button>}
                        </View>
                      ))}
                    </View>
                  )}
                </View>
              )}

              {activeProject && !matchMode && projectLeaf !== "materials" && projectLeaf !== "nearby" && !snapshotOnly && (
                <ReMobileFloorPlans
                  projectId={activeProject.id}
                  projectName={activeProject.projectName}
                  onFilterLayout={(layout) => {
                    setRoomSearch(layout);
                    setOnlySale(true);
                    if (detailView && projectLeaf === "list") openMode("inventory");
                  }}
                />
              )}

              {!matchMode && projectLeaf !== "materials" && projectLeaf !== "nearby" && !(detailView && projectLeaf === "list") && (
                <View className="unit-list">
                  {fromCityMap && projectLeaf === "inventory" && projectListReady && !units.length && (
                    <Text className="unit-meta">本项目尚未登记房号。</Text>
                  )}
                  {linkedRoom && selectedProjectId === routeProject ? (
                    <View>
                      <Text className="unit-meta">{linkedRoomIssue || "当前显示提醒关联的房号"}</Text>
                      <Button size="mini" onClick={openAllProjectRooms}>
                        查看本项目全部房号
                      </Button>
                    </View>
                  ) : units.length > 0 ? (
                    <View className="room-toolbar">
                      <Input
                        value={roomSearch}
                        className="room-search-input"
                        placeholder="查房号、楼栋或户型"
                        onInput={(e) => setRoomSearch(e.detail.value)}
                      />
                      {(projectLeaf === "inventory" || !fromCityMap) && (
                        <Button
                          className={`room-sale-toggle ${onlySale ? "active" : ""}`}
                          onClick={() => setOnlySale((v) => !v)}
                        >
                          {onlySale ? `仅看可售(${availableRooms.length})` : `全部房源(${units.length})`}
                        </Button>
                      )}
                    </View>
                  ) : null}

                  {displayedRooms.slice(0, roomLimit).map((u, idx) => (
                    <View key={`unit-${u.id}-${idx}`} className="unit-card">
                      <View className="unit-top">
                        <View className="unit-title-group">
                          <Text className="unit-code">{u.unitLabel}</Text>
                          <Text className="unit-layout-pill">{u.layoutText || "住宅"}</Text>
                        </View>
                        {u.externalConflictFlag ? (
                          <Text className="unit-status-pill conflict">外部冲突</Text>
                        ) : u.unitStatus === "AVAILABLE" && !saleableRoom(u, activeProject) ? (
                          <Text className="unit-status-pill stale">待复核</Text>
                        ) : (
                          <Text className={`unit-status-pill ${u.unitStatus === "AVAILABLE" ? "saleable" : ""}`}>
                            {formatField(u.unitStatus)}
                          </Text>
                        )}
                      </View>

                      <View className="unit-price-row" style={{ flexWrap: "wrap" }}>
                        <View className="unit-price-main" style={{ flexShrink: 0, whiteSpace: "nowrap" }}>
                          <Text className="unit-price-num">
                            {u.totalPrice ? Number((Number(u.totalPrice) / 10000).toFixed(6)) : "-"}
                          </Text>
                          {u.totalPrice ? <Text className="unit-price-unit">{u.sourceType === "VERIFIED_INTAKE" ? "万（含费）" : "万"}</Text> : null}
                        </View>
                        <View className="unit-specs-pills" style={{ flex: "1 1 112px" }}>
                          <Text className="unit-spec-chip">
                            {u.areaSqm == null ? "面积待补" : `建面 ${u.areaSqm}㎡`}
                          </Text>
                          {u.totalPrice && u.areaSqm && (
                            <Text className="unit-spec-chip">
                              约 {Math.round(Number(u.totalPrice) / Number(u.areaSqm)).toLocaleString()}元/㎡
                            </Text>
                          )}
                        </View>
                      </View>

                      {(u.measurements?.interiorArea != null ||
                        u.measurements?.clearHeight ||
                        u.measurements?.registryNo ||
                        u.measurements?.titleRestriction) && (
                        <View className="unit-extra-meta">
                          {u.measurements?.interiorArea != null && (
                            <Text className="unit-sub-meta">
                              套内 {u.measurements.interiorArea} ㎡ · 公摊 {u.measurements.sharedArea ?? "待核"} ㎡
                            </Text>
                          )}
                          {u.measurements?.clearHeight && (
                            <Text className="unit-sub-meta">层高 {u.measurements.clearHeight} 米</Text>
                          )}
                          {(u.measurements?.registryNo || u.measurements?.titleRestriction) && (
                            <Text className="unit-sub-meta">
                              {u.measurements.registryNo} {u.measurements.titleRestriction}
                            </Text>
                          )}
                        </View>
                      )}
                      {u.externalConflictFlag && (
                        <Text className="conflict-warn">外联冲突：{u.conflictNote || "暂停认购"}</Text>
                      )}

                      <View className="unit-dossier-toggle" onClick={() => void readRoom(u)}>
                        <Text className="unit-dossier-link">
                          {inspectedRoomId === u.id ? "收起交付与产权详情 ▴" : "查看交付与产权详情 ▾"}
                        </Text>
                      </View>
                      {inspectedRoomId === u.id && (
                        <View className="unit-dossier-box">
                          {roomDetailsIssue ? (
                            <Text className="conflict-warn">{roomDetailsIssue}</Text>
                          ) : roomDetails ? (
                            roomDossierRows(activeProject?.dossier, roomDetails).map((item, idx) => (
                              <View key={`dossier-${item.label}-${idx}`} className="unit-dossier-row">
                                <Text className="ud-key">{item.label}</Text>
                                <Text className="ud-val">{item.value}</Text>
                              </View>
                            ))
                          ) : (
                            <Text className="unit-sub-meta">正在读取交付资料…</Text>
                          )}
                        </View>
                      )}

                      {!snapshotOnly &&
                        hasReAction("unit") &&
                        (u.externalConflictFlag || (u.unitStatus === "AVAILABLE" && !saleableRoom(u, activeProject))) && (
                          <Button className="unit-verify-btn" onClick={() => startVerification(u)}>
                            核验房态
                          </Button>
                        )}

                      {!snapshotOnly && verificationRoom && verificationRoom.id === u.id && (
                        <View className="verification-form">
                          <Text>案场核实的房态</Text>
                          <RadioGroup onChange={(e) => setVerificationStatus(e.detail.value)}>
                            {roomVerificationChoices(verificationRoom.unitStatus).map((status) => (
                              <Label key={status}>
                                <Radio value={status} checked={verificationStatus === status} />
                                {formatField(status)}
                              </Label>
                            ))}
                          </RadioGroup>
                          <Textarea
                            value={verificationEvidence}
                            maxlength={500}
                            placeholder="填写销控单号、接收时间及确认内容"
                            onInput={(e) => setVerificationEvidence(e.detail.value)}
                          />
                          <Button size="mini" onClick={() => setVerificationRoom(undefined)}>
                            取消
                          </Button>
                          <Button
                            size="mini"
                            className="project-primary"
                            type="primary"
                            disabled={verifying || !verificationStatus || !verificationEvidence.trim()}
                            onClick={() => void submitVerification()}
                          >
                            提交核验
                          </Button>
                        </View>
                      )}

                      <View className="unit-action-bar">
                        <Button
                          className="u-btn outline"
                          onClick={() => {
                            setQuoteSheetUnit(u);
                            setQuoteSheetVisible(true);
                          }}
                        >
                          算价报价单
                        </Button>
                        {!snapshotOnly && hasReAction("trade") && saleableRoom(u, activeProject) && (
                          <>
                            <Button className="u-btn soft" onClick={() => void handleHold(u.id)}>
                              发起锁房
                            </Button>
                            <Button className="u-btn primary" onClick={() => openQuote(u.id)}>
                              为此房报价
                            </Button>
                          </>
                        )}
                      </View>
                    </View>
                  ))}

                  {displayedRooms.length > roomLimit && (
                    <Button className="more-rooms-btn" onClick={() => setRoomLimit((l) => l + 50)}>
                      加载更多房号（已显示 {roomLimit} / {displayedRooms.length} 套）
                    </Button>
                  )}
                </View>
              )}
            </>
          )}
        </>
      )}

      <ReMobileQuoteSheet
        visible={quoteSheetVisible}
        projectName={activeProject?.projectName}
        unitLabel={quoteSheetUnit?.unitLabel}
        areaSqm={quoteSheetUnit?.areaSqm}
        totalPrice={quoteSheetUnit?.totalPrice}
        onClose={() => setQuoteSheetVisible(false)}
      />
    </View>
  );
}
