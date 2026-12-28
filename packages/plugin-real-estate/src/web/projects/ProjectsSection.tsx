import { InventoryIntake } from "./InventoryIntake";
import { requestIntake } from "./requestIntake";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent
} from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ChevronDown, Upload } from "lucide-react";
import {
  Button,
  EmptyState,
  InlineAlert,
  Input,
  ModalDialog,
  SegmentedTabs,
  Select,
  StatusBadge,
  SurfaceCard,
  Textarea,
  WorkspaceDrawer
} from "@saas-basics/ui";
import {
  changeReUnitStatus,
  createOrUpdateReProject,
  createReVisitInvitation,
  getReMapConfig,
  getReProject,
  listReInfoLayers,
  listReProjects,
  listReProjectUnits,
  listReUnitsByModelNode,
  projectInventorySummaries,
  reportReUnitConflict,
  requestReUnitHold,
  resolveReEffectiveInfo,
  saveReModelBinding,
  upsertReInfoLayer,
  upsertReProjectUnits,
  verifyReUnit,
  type ReAiProjectMaterialResult,
  type ReProjectRow,
  type ReTenantMapConfig,
  type ReUnitRow
} from "../../api/real-estate";
import { formatExactMoney, formatExactMoneyRange } from "../../utils/re-money";
import {
  emptyDossier,
  inventoryStamp,
  measurementFields,
  roomDossierRows,
  roomVerificationChoices,
  saleableRoom,
  type OpeningRoom,
  type ProjectContact,
  type ProjectDossier,
  type Sandtable,
  type UnitEffectiveInfo
} from "../../../../../shared/real-estate/project";
import { DEFAULT_PROJECT_CITY } from "../../../../../shared/real-estate/map-location";
import { useRePaneRoute } from "../RePaneRouteContext";
import { RE_QUERY_KEYS, invalidateReDomain } from "../reQueryCache";
import { RePriceReviews } from "../trade-governance/RePriceReviews";
import { ReRoomFields } from "../trade-governance/ReRoomFields";
import { ReQuoteSheetDialog } from "../trade-governance/ReQuoteSheetDialog";
import { ReTablePager } from "../workbench/ReTablePager";
import { useClientPagination } from "../workbench/useTablePagination";
import {
  downloadCsvFile,
  extractErrorMessage,
  maskPhone,
  parseUnitsFromTableText,
  projectDetailPage,
  useProjectsAuth,
  useProjectsWorkspaceStore,
  type ParsedUnitImportRow
} from "./_projectsHelpers";
import { ProjectCityOverview, type ProjectCityOverviewHandle } from "./ProjectCityOverview";
import { ReProjectInventoryEntry } from "./ReProjectInventoryEntry";
import { ReBatchGenerateUnitsDialog } from "./ReBatchGenerateUnitsDialog";
import { ReProjectDossier } from "./ReProjectDossier";
import { ReSandtable } from "./ReSandtable";
import { ReAmap3DSandtable } from "./ReAmap3DSandtable";
import { normalizeToGcj02 } from "../../../../../shared/real-estate/amap-3d-sandtable";
import { ReAiProjectMaterialDialog } from "./ReAiProjectMaterialDialog";
import { RePublishedBuildingModels } from "./RePublishedBuildingModels";
import { ReProjectFloorPlans } from "./ReProjectFloorPlans";
import { ReProjectLocationPicker, type ProjectLocationValue } from "./ReProjectLocationPicker";
import { PublicCatalogImportDialog } from "./PublicCatalogImportDialog";
import "./projects-workspace.css";

export interface ProjectsSectionProps {
  onGoMatch?: (oppId?: number) => void;
  onScheduleVisit?: (oppId: number, projectCode?: string, unitLabel?: string) => void;
  onGoQuote?: (oppId?: number, projectId?: number, unitId?: number) => void;
}

interface MatrixFloorGroup {
  floorNo: number;
  items: ReUnitRow[];
}

interface MatrixBuildingGroup {
  buildingCode: string;
  floors: MatrixFloorGroup[];
}

interface InfoLayerRow {
  id?: number;
  scopeLevel?: string;
  scopeRefCode?: string;
  infoCategory?: string;
  deliveryStatus?: string;
  decorationType?: string;
  landUsage?: string;
  rightNature?: string;
  verifyStatus?: string;
  sourceRef?: string;
}

const EXTRA_FIELD_LABELS: Array<[keyof ExtraProjectFields, string]> = [
  ["registeredName", "备案名称"],
  ["developerName", "开发企业"],
  ["agencyName", "代理单位"],
  ["propertyCompany", "物业公司"],
  ["businessHours", "接待时间"]
];

interface ExtraProjectFields {
  registeredName: string;
  developerName: string;
  agencyName: string;
  filingContactName: string;
  filingContactPhone: string;
  propertyCompany: string;
  businessHours: string;
}

const SALE_STATUS_OPTIONS = [
  { value: "PRE_SALE", label: "待售" },
  { value: "ON_SALE", label: "在售" },
  { value: "PAUSED", label: "停售" },
  { value: "SOLD_OUT", label: "售罄" }
];

const EMPTY_LAYER = () => ({
  scopeLevel: "BUILDING",
  scopeRefCode: "",
  infoCategory: "DELIVERY",
  deliveryStatus: "",
  expectedDeliveryDate: "",
  contractDeliveryDate: "",
  actualDeliveryDate: "",
  decorationType: "",
  decorationChecklistJson: "",
  landUsage: "",
  rightNature: "",
  certNo: "",
  verifyStatus: "PENDING_VERIFY",
  sourceRef: ""
});

function saleModeLabel(mode?: string) {
  if (mode === "AGENCY" || mode === "AGENCY_SALE") return "代理/渠道";
  if (mode === "CO_SALE") return "联卖合作";
  return "自营新盘";
}

function unitStatusText(status: string) {
  const map: Record<string, string> = {
    AVAILABLE: "可售",
    CONFLICT: "外部冲突",
    TO_VERIFY: "待复核",
    HELD: "已锁房",
    FOR_SALE: "待复核",
    PENDING_VERIFY: "待复核",
    OFF_MARKET: "已停售",
    PAUSED: "已停售",
    HOLD_PENDING: "待代理确认锁房",
    LOCKED: "已锁房",
    SUBSCRIBED: "已认购",
    SIGNED: "已签约",
    OFF_SHELF: "已停售",
    SOLD: "已售"
  };
  return map[status] || status;
}

function unitStatusTone(status: string): "success" | "warning" | "neutral" | "danger" {
  if (status === "AVAILABLE" || status === "FOR_SALE") return "success";
  if (["HOLD_PENDING", "HELD", "LOCKED", "TO_VERIFY"].includes(status)) return "warning";
  if (status === "OFF_SHELF") return "neutral";
  return "danger";
}

function inventoryPrice(row: ReUnitRow) {
  if ("sourceType" in row && row.sourceType === "VERIFIED_INTAKE") {
    return "含费 " + formatExactMoney(row.totalPrice, false);
  }
  return formatExactMoney(row.totalPrice);
}

export function ProjectsSection({ onGoMatch, onScheduleVisit, onGoQuote }: ProjectsSectionProps) {
  const paneRoute = useRePaneRoute();
  const rawLocation = useLocation();
  const location = useMemo(
    () =>
      paneRoute
        ? { ...rawLocation, pathname: paneRoute.pathname, search: paneRoute.search }
        : rawLocation,
    [paneRoute, rawLocation]
  );
  const navigate = useNavigate();
  const params = useParams<{ domain?: string; page?: string; recordId?: string }>();
  const qc = useQueryClient();
  const { hasPermission, identity: intakeOwner } = useProjectsAuth();

  const {
    selectedProjectId,
    selectedOpportunityId,
    opportunities,
    projectViewMode,
    unitViewMode,
    setSelectedProjectId,
    setProjects: setStoreProjects,
    setProjectViewMode,
    setUnitViewMode,
    ensureOpportunities
  } = useProjectsWorkspaceStore();

  const queryParams = useMemo(() => new URLSearchParams(location.search), [location.search]);

  // Resolve domain / page / recordId from frozen pane route snapshot (prevents hidden cache reading another page's recordId)
  const routeInfo = useMemo(() => {
    if (paneRoute) {
      const d = paneRoute.domain || "projects";
      const p = paneRoute.page || "list";
      return {
        domain: d,
        page: p,
        recordId: d === "projects" ? paneRoute.recordId : undefined
      };
    }
    const m = /^\/apps\/real_estate\/([^/]+)(?:\/([^/]+))?(?:\/(\d+))?/.exec(rawLocation.pathname);
    const domain = params.domain || m?.[1] || "projects";
    const page = params.page || m?.[2] || "list";
    const rawId = domain === "projects" ? params.recordId || m?.[3] : undefined;
    const recordId = rawId && Number.isSafeInteger(Number(rawId)) && Number(rawId) > 0 ? Number(rawId) : undefined;
    return { domain, page, recordId };
  }, [paneRoute, rawLocation.pathname, params.domain, params.page, params.recordId]);

  const { domain, page, recordId } = routeInfo;
  const roomRoute = projectDetailPage("inventory");
  const isCityHome = domain === "projects" && page === "list" && !recordId && queryParams.get("view") !== "ledger";
  const ledgerView = page === "list" && !recordId && queryParams.get("view") === "ledger";

  const canEditUnit = hasPermission("biz_real_estate:unit");
  const canIntake = canEditUnit && hasPermission("biz_real_estate:query");
  const [intakeOpen, setIntakeOpen] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [intakeRefresh, setIntakeRefresh] = useState(0);
  const canTrade = hasPermission("biz_real_estate:trade");

  const cityOverviewRef = useRef<ProjectCityOverviewHandle>(null);
  const scopeChoiceListId = useId();
  const csvFileInputRef = useRef<HTMLInputElement>(null);

  const [saleOnly, setSaleOnly] = useState(false);
  const [checkOnly, setCheckOnly] = useState(false);
  const [activeSubTab, setActiveSubTab] = useState<"units" | "floorplans" | "layers" | "model3d">("units");
  const [savedOutsideFilter, setSavedOutsideFilter] = useState<ReProjectRow | undefined>(undefined);
  const [searchKeyword, setSearchKeyword] = useState(() =>
    ledgerView ? String(queryParams.get("ledgerKeyword") || "") : ""
  );
  const [saleModeFilter, setSaleModeFilter] = useState(() =>
    ledgerView ? String(queryParams.get("ledgerMode") || "") : ""
  );
  const includeInternalContacts = true;

  const cachedProjects = qc.getQueryData<ReProjectRow[]>(RE_QUERY_KEYS.projectsList());
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [poiRefreshKey, setPoiRefreshKey] = useState(0);
  const [hasMoreProjects, setHasMoreProjects] = useState(false);
  const [listCursor, setListCursor] = useState<number | undefined>(undefined);
  const [projectLoadIssue, setProjectLoadIssue] = useState("");
  const [projectListReady, setProjectListReady] = useState(() => Boolean(cachedProjects?.length));
  const [mapLoadIssue, setMapLoadIssue] = useState("");
  const [loadingUnits, setLoadingUnits] = useState(false);
  const [unitLoadIssue, setUnitLoadIssue] = useState("");
  const [projects, setProjects] = useState<ReProjectRow[]>(() => cachedProjects ?? []);
  const [mapConfig, setMapConfig] = useState<ReTenantMapConfig>({ mapProvider: "TIANDITU", mapApiKey: "" });
  const [units, setUnits] = useState<ReUnitRow[]>([]);
  const [buildingFilter, setBuildingFilter] = useState("");
  const [roomSearch, setRoomSearch] = useState("");
  const [roomPage, setRoomPage] = useState(1);
  const [roomPageSize, setRoomPageSize] = useState(20);
  const [infoLayers, setInfoLayers] = useState<InfoLayerRow[]>([]);
  const [effectiveInfo, setEffectiveInfo] = useState<UnitEffectiveInfo | null>(null);
  const [boundNodeUnits, setBoundNodeUnits] = useState<ReUnitRow[]>([]);
  const [selectedNodeId, setSelectedNodeId] = useState("");
  const [inventoryNotice, setInventoryNotice] = useState("");
  const [linkedRoomIssue, setLinkedRoomIssue] = useState("");

  const [effectiveQuery, setEffectiveQuery] = useState({ phaseCode: "", buildingCode: "", unitLabel: "" });

  // AI material dialog
  const [aiMaterialVisible, setAiMaterialVisible] = useState(false);
  const [aiMaterialProjectId, setAiMaterialProjectId] = useState<number | null>(null);
  const [aiMaterialProjectName, setAiMaterialProjectName] = useState("");

  // Edit single unit / Batch gen / Quote sheet
  const [editUnitVisible, setEditUnitVisible] = useState(false);
  const [batchGenVisible, setBatchGenVisible] = useState(false);
  const [quoteSheetVisible, setQuoteSheetVisible] = useState(false);
  const [quoteSheetUnit, setQuoteSheetUnit] = useState<ReUnitRow | null>(null);
  const [editUnitSaving, setEditUnitSaving] = useState(false);
  const [editUnitTarget, setEditUnitTarget] = useState<ReUnitRow | null>(null);
  const [editUnitForm, setEditUnitForm] = useState<OpeningRoom & { filedPrice?: number }>({
    buildingCode: "",
    unitNo: "1",
    roomNo: ""
  });

  // Unit inspector
  const [inspectedUnit, setInspectedUnit] = useState<ReUnitRow | null>(null);
  const [unitInspectorVisible, setUnitInspectorVisible] = useState(false);
  const [inspectorExtraOpen, setInspectorExtraOpen] = useState(false);
  const [roomInfo, setRoomInfo] = useState<UnitEffectiveInfo | undefined>(undefined);
  const [roomInfoError, setRoomInfoError] = useState("");

  // Create / Edit Project Modal
  const [projectDialogVisible, setProjectDialogVisible] = useState(false);
  const [editing, setEditing] = useState<ReProjectRow | null>(null);
  const [editTab, setEditTab] = useState<"address" | "facts" | "buildings" | "floorplans" | "sandtable">("address");
  const [saving, setSaving] = useState(false);
  const [dossier, setDossier] = useState<ProjectDossier>(() => emptyDossier());
  const [model, setModel] = useState<Sandtable | null>(null);
  const [rooms, setRooms] = useState<OpeningRoom[]>([]);
  const [contacts, setContacts] = useState<ProjectContact[]>([]);
  const [extra, setExtra] = useState<ExtraProjectFields>({
    registeredName: "",
    developerName: "",
    agencyName: "",
    filingContactName: "",
    filingContactPhone: "",
    propertyCompany: "",
    businessHours: ""
  });
  const [projectForm, setProjectForm] = useState({
    projectCode: "",
    projectName: "",
    city: DEFAULT_PROJECT_CITY,
    district: "",
    address: "",
    salesOfficeAddress: "",
    longitude: undefined as number | undefined,
    latitude: undefined as number | undefined,
    coordSystem: "GCJ02",
    communityName: "",
    saleMode: "SELF_MANAGED",
    saleStatus: "ON_SALE",
    receivingLegalEntity: "",
    panoramaUrl: ""
  });

  // Customer Action Modal (VISIT / HOLD)
  const [actionOppDialogVisible, setActionOppDialogVisible] = useState(false);
  const [actionMode, setActionMode] = useState<"VISIT" | "HOLD">("HOLD");
  const [actionTargetUnit, setActionTargetUnit] = useState<ReUnitRow | null>(null);
  const [actionOppId, setActionOppId] = useState<number | undefined>(undefined);
  const [actionVisitTime, setActionVisitTime] = useState(() =>
    new Date(Date.now() + 3600 * 1000 * 24).toISOString().slice(0, 16)
  );

  // Prompt Modal for off-shelf / conflict (replaces ElMessageBox.prompt)
  const [promptState, setPromptState] = useState<{
    kind: "offShelf" | "conflict";
    unit: ReUnitRow;
    title: string;
    message: string;
    placeholder: string;
    value: string;
    nextStatus?: string;
    label?: string;
  } | null>(null);
  const [promptBusy, setPromptBusy] = useState(false);

  // Room Verification Modal
  const [verificationUnit, setVerificationUnit] = useState<ReUnitRow | null>(null);
  const [verificationOpen, setVerificationOpen] = useState(false);
  const [verificationStatus, setVerificationStatus] = useState("");
  const [verificationEvidence, setVerificationEvidence] = useState("");
  const [verifying, setVerifying] = useState(false);

  // Excel / CSV Import Drawer
  const [importDrawerVisible, setImportDrawerVisible] = useState(false);
  const [rawTableText, setRawTableText] = useState("");
  const [parsedImportRows, setParsedImportRows] = useState<ParsedUnitImportRow[]>([]);
  const [importParseErrors, setImportParseErrors] = useState<string[]>([]);
  const [previewSummary, setPreviewSummary] = useState<{
    addedCount?: number;
    updatedCount?: number;
    unchangedCount?: number;
  } | null>(null);
  const [importingUnits, setImportingUnits] = useState(false);

  // Info Layer Dialog
  const [layerDialogVisible, setLayerDialogVisible] = useState(false);
  const [layerForm, setLayerForm] = useState(EMPTY_LAYER);

  // 3D Model Binding Form
  const [bindingForm, setBindingForm] = useState({
    assetVersion: "v1.0",
    modelUrl: "",
    buildingCode: "",
    nodeId: "",
    verifyStatus: "PENDING_VERIFY",
    published: false,
    precisionNote: ""
  });

  // Inventory Entry Dialog (building / room)
  const [entry, setEntry] = useState<{ kind: "room" | "building"; project: ReProjectRow; building?: string } | undefined>(
    undefined
  );

  const projectsRequestRef = useRef(0);
  const loadSequenceRef = useRef(0);
  const roomReadRef = useRef(0);
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const inventoryTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const activeRef = useRef(true);

  const selectedProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) || null,
    [projects, selectedProjectId]
  );

  const filteredProjects = useMemo(() => {
    const kw = searchKeyword.trim().toLowerCase();
    return projects.filter((p) => {
      if (saleModeFilter && p.saleMode !== saleModeFilter) return false;
      if (!kw) return true;
      return [p.projectName, p.projectCode, p.city, p.district].some((v) =>
        String(v || "").toLowerCase().includes(kw)
      );
    });
  }, [projects, searchKeyword, saleModeFilter]);

  const {
    page: projectPage,
    setPage: setProjectPage,
    size: projectPageSize,
    setSize: setProjectPageSize,
    total: projectTotal,
    pagedRows: pagedProjects
  } = useClientPagination(filteredProjects, 12);

  const {
    page: layerPage,
    setPage: setLayerPage,
    size: layerSize,
    setSize: setLayerSize,
    total: layerTotal,
    pagedRows: pagedInfoLayers
  } = useClientPagination(infoLayers, 20);

  const buildingOptions = useMemo(() => {
    const set = new Set<string>();
    units.forEach((u) => {
      if (u.buildingCode) set.add(u.buildingCode);
    });
    return Array.from(set);
  }, [units]);

  const saleable = useMemo(
    () => units.filter((u) => saleableRoom(u, selectedProject || undefined)),
    [units, selectedProject]
  );

  const filteredUnits = useMemo(
    () =>
      units.filter(
        (u) =>
          (!buildingFilter || u.buildingCode === buildingFilter) &&
          (!roomSearch.trim() ||
            [u.unitLabel, u.roomNo, u.layoutText].some((s) => s?.includes(roomSearch.trim()))) &&
          (!saleOnly || saleableRoom(u, selectedProject || undefined)) &&
          (!checkOnly ||
            u.externalConflictFlag ||
            (u.unitStatus === "AVAILABLE" && !saleableRoom(u, selectedProject || undefined)))
      ),
    [units, buildingFilter, roomSearch, saleOnly, checkOnly, selectedProject]
  );

  const roomPageItems = useMemo(
    () => filteredUnits.slice((roomPage - 1) * roomPageSize, roomPage * roomPageSize),
    [filteredUnits, roomPage, roomPageSize]
  );

  useEffect(() => {
    setRoomPage(1);
  }, [roomSearch, buildingFilter, saleOnly, checkOnly, selectedProject?.id]);

  useEffect(() => {
    const maxPage = Math.max(1, Math.ceil(filteredUnits.length / Math.max(1, roomPageSize)));
    if (roomPage > maxPage) setRoomPage(maxPage);
  }, [filteredUnits.length, roomPageSize, roomPage]);

  const visibleStatus = useCallback(
    (unit: ReUnitRow) => {
      if (unit.externalConflictFlag) return "CONFLICT";
      if (unit.unitStatus === "AVAILABLE" && !saleableRoom(unit, selectedProject || undefined)) {
        return "TO_VERIFY";
      }
      return unit.unitStatus;
    },
    [selectedProject]
  );

  const unitMatrixGroups = useMemo<MatrixBuildingGroup[]>(() => {
    const bMap = new Map<string, Map<number, ReUnitRow[]>>();
    for (const u of roomPageItems) {
      const bCode = u.buildingCode || "楼栋待核";
      const matchFloor = String(u.unitLabel || "").match(/(\d{1,2})\d{2}$/);
      const floor = u.floorNo ?? (matchFloor ? Number(matchFloor[1]) : 0);
      if (!bMap.has(bCode)) bMap.set(bCode, new Map());
      const fMap = bMap.get(bCode)!;
      if (!fMap.has(floor)) fMap.set(floor, []);
      fMap.get(floor)!.push(u);
    }
    return Array.from(bMap.entries()).map(([buildingCode, fMap]) => ({
      buildingCode,
      floors: Array.from(fMap.entries())
        .sort((a, b) => b[0] - a[0])
        .map(([floorNo, items]) => ({
          floorNo,
          items: items.sort((a, b) => String(a.unitLabel).localeCompare(String(b.unitLabel)))
        }))
    }));
  }, [roomPageItems]);

  const inspectedUnitPrice = useMemo(() => {
    if (!inspectedUnit || !inspectedUnit.totalPrice || !inspectedUnit.areaSqm || Number(inspectedUnit.areaSqm) <= 0) {
      return null;
    }
    return Math.round(Number(inspectedUnit.totalPrice) / Number(inspectedUnit.areaSqm));
  }, [inspectedUnit]);

  const inspectedUnitStatusTone = useMemo(() => {
    if (!inspectedUnit) return "neutral" as const;
    return unitStatusTone(visibleStatus(inspectedUnit));
  }, [inspectedUnit, visibleStatus]);

  const linkedRoom = useMemo(() => {
    const id = Number(queryParams.get("unitId"));
    return (page === "inventory" || (page === "list" && !!recordId)) && Number.isSafeInteger(id) && id > 0 ? id : undefined;
  }, [page, queryParams, recordId]);

  const scopeChoices = useMemo(() => {
    if (layerForm.scopeLevel === "UNIT") return units.map((r) => r.unitLabel);
    if (layerForm.scopeLevel === "BUILDING") return buildingOptions;
    return [...new Set(units.map((r) => r.phaseCode).filter((v): v is string => Boolean(v)))];
  }, [layerForm.scopeLevel, units, buildingOptions]);

  const mapReturnContext = useCallback((): Record<string, string> => {
    if (ledgerView || queryParams.get("fromLedger") === "1") {
      const ledger: Record<string, string> = { fromLedger: "1" };
      for (const key of ["mapCity", "pin", "mapTab", "mapBuilding", "mapSaleable", "ledgerKeyword", "ledgerMode"]) {
        const val = queryParams.get(key);
        if (val != null) ledger[key] = val;
      }
      if (ledgerView) {
        ledger.ledgerKeyword = searchKeyword;
        ledger.ledgerMode = saleModeFilter;
      }
      return ledger;
    }
    if (queryParams.get("fromMap") !== "1") return {};
    const q: Record<string, string> = {
      fromMap: "1",
      mapCity: String(queryParams.get("mapCity") || DEFAULT_PROJECT_CITY)
    };
    const mt = queryParams.get("mapTab");
    if (mt && ["model", "inventory", "nearby"].includes(mt)) q.mapTab = mt;
    const mb = queryParams.get("mapBuilding");
    if (mb) q.mapBuilding = mb;
    if (queryParams.get("mapSaleable") === "1") q.mapSaleable = "1";
    return q;
  }, [ledgerView, queryParams, searchKeyword, saleModeFilter]);

  const buildUrl = (path: string, query: Record<string, string | undefined>) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== "") sp.set(k, v);
    }
    const qs = sp.toString();
    return qs ? `${path}?${qs}` : path;
  };

  const loadCityConfig = useCallback(async () => {
    try {
      const cfg = await getReMapConfig();
      setMapConfig(cfg);
      setMapLoadIssue("");
    } catch {
      setMapLoadIssue("地图配置读取失败");
    }
  }, []);

  const searchKeywordRef = useRef(searchKeyword);
  searchKeywordRef.current = searchKeyword;
  const recordIdRef = useRef(recordId);
  recordIdRef.current = recordId;
  const selectedProjectIdRef = useRef(selectedProjectId);
  selectedProjectIdRef.current = selectedProjectId;

  const loadProjects = useCallback(async () => {
    const sequence = ++projectsRequestRef.current;
    setLoadingProjects(true);
    setProjectLoadIssue("");
    try {
      const projList = await listReProjects(includeInternalContacts, {
        keyword: searchKeywordRef.current.trim(),
        size: 50
      });
      if (sequence !== projectsRequestRef.current) return;
      setHasMoreProjects(projList.length === 50);
      setListCursor(projList.at(-1)?.id);
      const linkedId = recordIdRef.current;
      if (linkedId && linkedId > 0 && !projList.some((p) => p.id === linkedId)) {
        const fetched = await getReProject(linkedId);
        if (fetched) projList.push(fetched);
      }
      if (sequence !== projectsRequestRef.current) return;
      if (!searchKeywordRef.current.trim()) {
        qc.setQueryData(RE_QUERY_KEYS.projectsList(), projList);
      }
      setProjects(projList);
      setPoiRefreshKey(sequence);
      setProjectListReady(true);
      setStoreProjects(projList);
      if (!linkedId && !projList.some((p) => p.id === selectedProjectIdRef.current) && projList.length) {
        setSelectedProjectId(projList[0].id);
      }
    } catch (err) {
      if (sequence === projectsRequestRef.current) {
        setProjectLoadIssue(extractErrorMessage(err, "加载在售项目失败"));
      }
    } finally {
      if (sequence === projectsRequestRef.current) setLoadingProjects(false);
    }
  }, [setStoreProjects, setSelectedProjectId]);

  const loadMoreProjects = async () => {
    if (!listCursor || loadingProjects) return;
    const sequence = projectsRequestRef.current;
    setLoadingProjects(true);
    try {
      const next = await listReProjects(includeInternalContacts, {
        beforeId: listCursor,
        keyword: searchKeyword.trim(),
        size: 50
      });
      if (sequence === projectsRequestRef.current) {
        setProjects((prev) => [...prev, ...next.filter((p) => !prev.some((existing) => existing.id === p.id))]);
        setHasMoreProjects(next.length === 50);
        setListCursor(next.at(-1)?.id);
      }
    } finally {
      if (sequence === projectsRequestRef.current) setLoadingProjects(false);
    }
  };

  const openUnitInspector = useCallback(async (unit: ReUnitRow) => {
    const generation = ++roomReadRef.current;
    setInspectedUnit(unit);
    setUnitInspectorVisible(true);
    setRoomInfo(undefined);
    setRoomInfoError("");
    try {
      const details = await resolveReEffectiveInfo(unit.projectId, {
        phaseCode: unit.phaseCode,
        buildingCode: unit.buildingCode,
        unitLabel: unit.unitLabel
      });
      if (generation === roomReadRef.current) setRoomInfo(details);
    } catch (error) {
      if (generation === roomReadRef.current) {
        setRoomInfoError(extractErrorMessage(error, "交付与产权资料读取失败"));
      }
    }
  }, []);

  const effectiveQueryRef = useRef(effectiveQuery);
  effectiveQueryRef.current = effectiveQuery;

  const loadSelectedProjectDetails = useCallback(
    async (quiet = false) => {
      const generation = ++loadSequenceRef.current;
      const pid = selectedProjectIdRef.current;
      if (!pid) {
        setUnits([]);
        setInfoLayers([]);
        return;
      }
      if (!quiet) {
        setLoadingUnits(true);
        setUnitLoadIssue("");
      }
      try {
        if (quiet) {
          const fresh = await listReProjectUnits(pid, undefined, linkedRoom);
          if (generation === loadSequenceRef.current && selectedProjectIdRef.current === pid) setUnits(fresh);
          return;
        }
        const [unitRows, layerRows] = await Promise.all([
          listReProjectUnits(pid, undefined, linkedRoom),
          listReInfoLayers(pid).catch(() => [])
        ]);
        if (generation !== loadSequenceRef.current || selectedProjectIdRef.current !== pid) return;
        setUnits(unitRows);
        setInfoLayers(layerRows as InfoLayerRow[]);
        if (linkedRoom) {
          const exact = unitRows.find((unit) => unit.id === linkedRoom && unit.projectId === pid);
          if (exact) void openUnitInspector(exact);
          else setLinkedRoomIssue("这条提醒关联的房号已无法查看");
        }
        const eq = effectiveQueryRef.current;
        const info = await resolveReEffectiveInfo(pid, {
          phaseCode: eq.phaseCode || undefined,
          buildingCode: eq.buildingCode || undefined,
          unitLabel: eq.unitLabel || undefined
        }).catch(() => null);
        if (generation === loadSequenceRef.current) setEffectiveInfo(info);
      } catch (err) {
        if (quiet) throw err;
        if (generation === loadSequenceRef.current) {
          setUnitLoadIssue(extractErrorMessage(err, "房源读取失败"));
        }
      } finally {
        if (generation === loadSequenceRef.current) setLoadingUnits(false);
      }
    },
    [linkedRoom, openUnitInspector]
  );

  // Route sync
  useEffect(() => {
    if (domain !== "projects") return;
    if (recordId && recordId > 0) setSelectedProjectId(recordId);
    setProjectViewMode(page === "list" && !recordId ? "LIST" : "WORKSPACE");
    setActiveSubTab(
      page === "materials" || (page === "list" && queryParams.get("tab") === "model")
        ? "model3d"
        : queryParams.get("tab") === "facts"
          ? "layers"
          : queryParams.get("tab") === "floorplans"
            ? "floorplans"
            : "units"
    );
    setCheckOnly(page === "checks");
    setSaleOnly(queryParams.get("saleable") === "1");
    setBuildingFilter(String(queryParams.get("building") || ""));

    if (!isCityHome) {
      if (!projectListReady && !loadingProjects) {
        void loadProjects();
      } else if (recordId && recordId > 0 && !projects.some((p) => p.id === recordId)) {
        void getReProject(recordId)
          .then((proj) => {
            if (proj) {
              setProjects((prev) => (prev.some((p) => p.id === proj.id) ? prev : [...prev, proj]));
            }
          })
          .catch(() => {});
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname, location.search]);

  // Search debounce
  const firstSearchMountRef = useRef(true);
  useEffect(() => {
    if (firstSearchMountRef.current) {
      firstSearchMountRef.current = false;
      return;
    }
    clearTimeout(searchTimerRef.current);
    searchTimerRef.current = setTimeout(() => {
      if (!isCityHome) void loadProjects();
    }, 300);
    return () => clearTimeout(searchTimerRef.current);
  }, [searchKeyword, isCityHome, loadProjects]);

  // Reload project details when selected project or linkedRoom changes
  useEffect(() => {
    setLinkedRoomIssue("");
    setUnitInspectorVisible(false);
    setInspectedUnit(null);
    roomReadRef.current++;
    setUnits([]);
    setInfoLayers([]);
    setEffectiveInfo(null);
    setBuildingFilter(String(queryParams.get("building") || ""));
    setBoundNodeUnits([]);
    setSelectedNodeId("");
    if (selectedProject?.id && !isCityHome) {
      void loadSelectedProjectDetails();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedProject?.id, linkedRoom, isCityHome]);

  // Background inventory polling
  const pollStateRef = useRef({
    isCityHome,
    loadingProjects,
    loadingUnits,
    projectViewMode,
    selectedProject,
    filteredProjects,
    inventoryNotice
  });
  pollStateRef.current = {
    isCityHome,
    loadingProjects,
    loadingUnits,
    projectViewMode,
    selectedProject,
    filteredProjects,
    inventoryNotice
  };

  useEffect(() => {
    activeRef.current = true;
    void loadCityConfig();

    const stopPoll = () => {
      clearTimeout(inventoryTimerRef.current);
      inventoryTimerRef.current = undefined;
    };

    const pollInventory = async () => {
      if (!activeRef.current || pollStateRef.current.isCityHome) return;
      let hadNotice = false;
      try {
        const ps = pollStateRef.current;
        if (document.visibilityState === "visible" && !ps.loadingProjects) {
          if (ps.projectViewMode === "WORKSPACE") {
            const project = ps.selectedProject;
            if (project && !ps.loadingUnits) {
              const [current] = await projectInventorySummaries([project.id]);
              if (
                current &&
                pollStateRef.current.selectedProject?.id === project.id &&
                inventoryStamp(current) !== inventoryStamp(project.inventory)
              ) {
                if (project.inventory?.projectVersion !== current.projectVersion) {
                  const revised = await getReProject(project.id);
                  if (pollStateRef.current.selectedProject?.id !== project.id) return;
                  setProjects((prev) => prev.map((p) => (p.id === project.id ? { ...p, ...revised, inventory: current } : p)));
                } else {
                  setProjects((prev) => prev.map((p) => (p.id === project.id ? { ...p, inventory: current } : p)));
                }
                await loadSelectedProjectDetails(true);
              }
            }
          } else {
            const ids = ps.filteredProjects.map((p) => p.id);
            const counts = new Map<number, NonNullable<ReProjectRow["inventory"]>>();
            for (let i = 0; i < ids.length; i += 200) {
              const summaries = await projectInventorySummaries(ids.slice(i, i + 200));
              summaries.forEach((s) => counts.set(s.projectId, s));
            }
            if (counts.size > 0) {
              setProjects((prev) =>
                prev.map((p) => (counts.has(p.id) ? { ...p, inventory: counts.get(p.id) } : p))
              );
            }
          }
          setInventoryNotice("");
        }
      } catch {
        hadNotice = true;
        setInventoryNotice("房态同步中断，当前显示上次读取的记录。请刷新核对后办理。");
      } finally {
        if (activeRef.current && !pollStateRef.current.isCityHome) {
          inventoryTimerRef.current = setTimeout(() => void pollInventory(), hadNotice ? 15000 : 4000);
        }
      }
    };

    if (!isCityHome) {
      if (!projectListReady && !loadingProjects) void loadProjects();
      inventoryTimerRef.current = setTimeout(() => void pollInventory(), 4000);
    }

    return () => {
      activeRef.current = false;
      stopPoll();
      loadSequenceRef.current++;
      projectsRequestRef.current++;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isCityHome]);

  // Navigation helpers
  const enterProjectWorkspace = (projectId: number) => {
    navigate(buildUrl(`/apps/real_estate/projects/${roomRoute}/${projectId}`, mapReturnContext()));
  };

  const openNearby = (project: ReProjectRow) => {
    navigate(
      buildUrl("/apps/real_estate/projects/list", {
        city: project.city,
        pin: String(project.id),
        mapTab: "nearby"
      })
    );
  };

  const openBuildingRooms = (code: string) => {
    if (selectedProject) {
      navigate(
        buildUrl(`/apps/real_estate/projects/${roomRoute}/${selectedProject.id}`, {
          ...mapReturnContext(),
          building: code,
          saleable: "1"
        })
      );
    }
  };

  const switchProject = (id: number) => {
    const leaf = page || "inventory";
    const query = mapReturnContext();
    const target = projects.find((p) => p.id === id);
    if (query.fromMap && target?.city) query.mapCity = target.city;
    if (id !== selectedProject?.id) {
      delete query.mapBuilding;
      delete query.mapSaleable;
    }
    navigate(buildUrl(`/apps/real_estate/projects/${leaf === "list" ? roomRoute : leaf}/${id}`, query));
  };

  const switchTab = (tab: "units" | "floorplans" | "layers" | "model3d" | "map") => {
    if (tab === "map" && selectedProject) {
      openNearby(selectedProject);
      return;
    }
    if (tab === "floorplans" || tab === "model3d" || tab === "layers") {
      setActiveSubTab(tab);
      return;
    }
    if (tab === activeSubTab) return;
    if (!selectedProject) return;
    if (tab === "units" && page === roomRoute) {
      setActiveSubTab("units");
      return;
    }
    if (tab === "units") {
      navigate(buildUrl(`/apps/real_estate/projects/${roomRoute}/${selectedProject.id}`, mapReturnContext()));
    }
  };

  const backToProjectList = () => {
    if (queryParams.get("fromLedger") === "1") {
      const q = mapReturnContext();
      delete q.fromLedger;
      navigate(buildUrl("/apps/real_estate/projects/list", { ...q, view: "ledger" }));
      return;
    }
    const fromMap = queryParams.get("fromMap") === "1";
    const q: Record<string, string | undefined> = fromMap
      ? {
          city: String(queryParams.get("mapCity") || DEFAULT_PROJECT_CITY),
          pin: recordId ? String(recordId) : undefined,
          mapTab: queryParams.get("mapTab") || undefined,
          mapBuilding: queryParams.get("mapBuilding") || undefined,
          mapSaleable: queryParams.get("mapSaleable") || undefined
        }
      : ledgerView
        ? {
            city: queryParams.get("mapCity") || undefined,
            pin: queryParams.get("pin") || undefined,
            mapTab: queryParams.get("mapTab") || undefined,
            mapBuilding: queryParams.get("mapBuilding") || undefined,
            mapSaleable: queryParams.get("mapSaleable") || undefined
          }
        : {};
    navigate(buildUrl("/apps/real_estate/projects/list", q));
  };

  const changeProjectView = (mode: "LIST" | "WORKSPACE") => {
    if (mode === "LIST") backToProjectList();
    else if (selectedProject) enterProjectWorkspace(selectedProject.id);
  };

  const allProjectRooms = () => {
    if (!linkedRoom) return;
    const sp = new URLSearchParams(location.search);
    sp.delete("unitId");
    const qs = sp.toString();
    navigate(qs ? `${location.pathname}?${qs}` : location.pathname, { replace: true });
  };

  const handleFloorPlanJumpUnits = (roomStructure: string, buildingCode?: string) => {
    setRoomSearch(roomStructure || "");
    setBuildingFilter(buildingCode || "");
    setSaleOnly(true);
    setActiveSubTab("units");
  };

  // --- Project create / edit ---
  const resetRegistration = (p?: ReProjectRow) => {
    setEditing(p || null);
    setEditTab("address");
    setRooms([]);
    setDossier(p?.dossier ? JSON.parse(JSON.stringify(p.dossier)) : emptyDossier());
    setModel(p?.sandtable ? JSON.parse(JSON.stringify(p.sandtable)) : null);
    setContacts((p?.contacts || []).map((c) => ({ ...c })));
    setExtra({
      registeredName: p?.registeredName || "",
      developerName: p?.developerName || "",
      agencyName: p?.agencyName || "",
      filingContactName: p?.filingContactName || "",
      filingContactPhone: p?.filingContactPhone || "",
      propertyCompany: p?.propertyCompany || "",
      businessHours: p?.businessHours || ""
    });
  };

  const openNewProjectModal = (city = DEFAULT_PROJECT_CITY) => {
    resetRegistration();
    const randomPart =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID().slice(0, 8).toUpperCase()
        : Math.random().toString(36).slice(2, 10).toUpperCase();
    setProjectForm({
      projectCode: `PRJ-${randomPart}`,
      projectName: "",
      city,
      district: "",
      address: "",
      salesOfficeAddress: "",
      longitude: undefined,
      latitude: undefined,
      coordSystem: mapConfig.mapProvider === "AMAP" ? "GCJ02" : "WGS84",
      communityName: "",
      saleMode: "SELF_MANAGED",
      saleStatus: "ON_SALE",
      receivingLegalEntity: "",
      panoramaUrl: ""
    });
    setProjectDialogVisible(true);
  };

  const openEditProjectModal = (
    proj: ReProjectRow,
    initialTab: "address" | "facts" | "buildings" | "floorplans" | "sandtable" = "address"
  ) => {
    resetRegistration(proj);
    setEditTab(initialTab);
    setProjectForm({
      projectCode: proj.projectCode,
      projectName: proj.projectName,
      city: proj.city || "",
      district: proj.district || "",
      address: proj.address || "",
      salesOfficeAddress: proj.salesOfficeAddress || "",
      longitude: proj.longitude,
      latitude: proj.latitude,
      coordSystem: proj.coordSystem || (mapConfig.mapProvider === "AMAP" ? "GCJ02" : "WGS84"),
      communityName: "",
      saleMode: proj.saleMode === "AGENCY" ? "AGENCY" : "SELF_MANAGED",
      saleStatus: proj.saleStatus || "ON_SALE",
      receivingLegalEntity: proj.receivingLegalEntity || "",
      panoramaUrl: proj.panoramaUrl || ""
    });
    setProjectDialogVisible(true);
  };

  const handleLocationUpdate = (val: ProjectLocationValue) => {
    setProjectForm((prev) => ({
      ...prev,
      city: val.city,
      district: val.district,
      address: val.address,
      salesOfficeAddress: val.salesOfficeAddress,
      longitude: val.longitude,
      latitude: val.latitude,
      coordSystem: val.coordSystem || "GCJ02",
      communityName: val.communityName || ""
    }));
  };

  const adoptPickedCommunityName = (name: string, replace = false) => {
    setProjectForm((prev) => {
      if (name && (replace || !prev.projectName.trim() || prev.projectName === prev.communityName)) {
        return { ...prev, projectName: name };
      }
      return prev;
    });
  };

  const openEntry = (kind: "room" | "building", project: ReProjectRow, building?: string) => {
    if (canEditUnit) setEntry({ kind, project, building });
  };

  const submitProject = async (startRooms = false) => {
    if (!projectForm.projectCode.trim() || !projectForm.projectName.trim() || !projectForm.city.trim()) {
      toast.warning("请填写项目编码、项目名称及所在城市");
      return;
    }
    if (saving) return;
    if (
      dossier.buildings.some((b) => !b.code.trim()) ||
      rooms.some((r) => !r.buildingCode.trim() || !r.roomNo.trim() || !(Number(r.totalPrice) > 0))
    ) {
      setEditTab("buildings");
      toast.warning("请填写楼栋编号，首批房号还需房号和总价");
      return;
    }
    setSaving(true);
    let persisted = false;
    try {
      const saved = await createOrUpdateReProject({
        ...extra,
        contacts,
        inventoryFreshnessHours: editing?.inventoryFreshnessHours,
        registration: {
          createOnly: !editing,
          expectedVersion: editing?.version,
          dossier,
          model: model ? { assetId: model.assetId, nodes: model.nodes } : undefined,
          openingUnits: rooms
        },
        projectCode: projectForm.projectCode,
        projectName: projectForm.projectName,
        city: projectForm.city,
        district: projectForm.district || undefined,
        address: projectForm.address || undefined,
        salesOfficeAddress: projectForm.salesOfficeAddress || undefined,
        longitude: projectForm.longitude,
        latitude: projectForm.latitude,
        coordSystem: projectForm.coordSystem,
        panoramaUrl: projectForm.panoramaUrl || undefined,
        saleMode: projectForm.saleMode,
        saleStatus: projectForm.saleStatus,
        receivingLegalEntity: projectForm.receivingLegalEntity || undefined
      });
      persisted = true;
      void invalidateReDomain(qc, ["projects"]);
      toast.success(
        isCityHome && saved.saleStatus !== "ON_SALE" ? "项目资料已保存，可在项目台账查看" : "项目资料已保存"
      );
      setProjectDialogVisible(false);
      setSelectedProjectId(saved.id);
      if (cityOverviewRef.current) {
        await cityOverviewRef.current.reveal(saved);
        return;
      }
      await loadProjects();
      if (ledgerView || editing) {
        setSavedOutsideFilter(
          ledgerView && !filteredProjects.some((row) => row.id === saved.id) ? saved : undefined
        );
        if (startRooms && canEditUnit) openEntry("room", saved);
        return;
      }
      await loadSelectedProjectDetails();
      const leaf = projectDetailPage(model ? "materials" : "inventory");
      navigate(buildUrl(`/apps/real_estate/projects/${leaf}/${saved.id}`, { tab: model && leaf === "list" ? "model" : undefined }));
    } catch (err) {
      if (persisted) toast.warning("项目已保存，暂未刷新显示，可从项目台账重新打开。");
      else toast.error(extractErrorMessage(err, "项目保存失败，请核对后重试"));
    } finally {
      setSaving(false);
    }
  };

  // --- AI Material Dialog ---
  const openAiMaterialDialog = (proj?: ReProjectRow | null) => {
    setAiMaterialProjectId(proj?.id ?? null);
    setAiMaterialProjectName(proj?.projectName ?? "");
    setAiMaterialVisible(true);
  };

  const handleAiMaterialApplied = async (res: ReAiProjectMaterialResult) => {
    if (res.extractedFacts && Object.keys(res.extractedFacts).length) {
      setDossier((prev) => ({
        ...prev,
        facts: { ...prev.facts, ...res.extractedFacts }
      }));
    }
    if (res.extractedBuildings?.length) {
      setDossier((prev) => {
        const map = new Map(prev.buildings.map((b) => [b.code.toLowerCase(), b]));
        for (const b of res.extractedBuildings!) {
          if (!map.has(b.code.toLowerCase())) {
            map.set(b.code.toLowerCase(), b);
          }
        }
        return { ...prev, buildings: Array.from(map.values()) };
      });
    }
    if (res.sandtable) setModel(res.sandtable);
    if (res.appliedToProject) {
      void invalidateReDomain(qc, ["projects"]);
      await loadProjects();
      if (selectedProject) await loadSelectedProjectDetails();
    }
  };

  // --- Unit actions ---
  const openQuoteSheet = (unit: ReUnitRow) => {
    setQuoteSheetUnit(unit);
    setUnitInspectorVisible(false);
    setQuoteSheetVisible(true);
  };

  const openEditUnitDialog = (unit: ReUnitRow) => {
    setEditUnitTarget(unit);
    setEditUnitForm({
      buildingCode: unit.buildingCode || "",
      unitNo: unit.unitNo || "1",
      roomNo: unit.roomNo || "",
      floorNo: unit.floorNo,
      totalPrice: unit.totalPrice != null ? Number(unit.totalPrice) : undefined,
      filedPrice: unit.filedPrice != null ? Number(unit.filedPrice) : undefined,
      layoutText: unit.layoutText || "",
      areaSqm: unit.areaSqm != null ? Number(unit.areaSqm) : undefined,
      unitStatus: unit.unitStatus || "AVAILABLE",
      batchCode: unit.batchCode || "",
      phaseCode: unit.phaseCode || "",
      productType: unit.productType || "RESIDENTIAL",
      orientation: unit.orientation || "",
      measurements: unit.measurements ? { ...unit.measurements } : {}
    });
    setUnitInspectorVisible(false);
    setEditUnitVisible(true);
  };

  const submitEditUnit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!selectedProject || !editUnitTarget) return;
    if (!(Number(editUnitForm.totalPrice) > 0)) {
      toast.warning("在售总价必须大于 0");
      return;
    }
    setEditUnitSaving(true);
    try {
      await upsertReProjectUnits(selectedProject.id, {
        previewOnly: false,
        units: [
          {
            buildingCode: editUnitTarget.buildingCode,
            unitNo: editUnitTarget.unitNo || "1",
            roomNo: editUnitTarget.roomNo || editUnitTarget.unitLabel,
            floorNo: editUnitForm.floorNo,
            layoutText: editUnitForm.layoutText || undefined,
            areaSqm: editUnitForm.areaSqm,
            totalPrice: Number(editUnitForm.totalPrice),
            filedPrice:
              editUnitForm.filedPrice != null && Number(editUnitForm.filedPrice) > 0
                ? Number(editUnitForm.filedPrice)
                : undefined,
            unitStatus: editUnitForm.unitStatus || editUnitTarget.unitStatus || "AVAILABLE",
            batchCode: editUnitForm.batchCode || undefined,
            phaseCode: editUnitForm.phaseCode || undefined,
            productType: editUnitForm.productType || "RESIDENTIAL",
            orientation: editUnitForm.orientation || undefined,
            measurements: editUnitForm.measurements as Record<string, string | number | undefined> | undefined
          }
        ]
      });
      toast.success(`房源 ${editUnitTarget.unitLabel} 已更新`);
      setEditUnitVisible(false);
      void invalidateReDomain(qc, ["projects"]);
      await loadSelectedProjectDetails();
    } catch (err) {
      toast.error(extractErrorMessage(err, "保存房源修改失败"));
    } finally {
      setEditUnitSaving(false);
    }
  };

  const triggerUnitCustomerAction = async (unit: ReUnitRow, mode: "VISIT" | "HOLD") => {
    await ensureOpportunities();
    setActionMode(mode);
    setActionTargetUnit(unit);
    setActionOppId(selectedOpportunityId);
    setActionOppDialogVisible(true);
  };

  const triggerUnitQuote = (unit: ReUnitRow) => {
    setUnitInspectorVisible(false);
    if (!selectedOpportunityId) {
      toast.warning("请先在顶部或「客户与公海」选定一位服务客户再发起报价");
      return;
    }
    onGoQuote?.(selectedOpportunityId, selectedProject?.id, unit.id);
  };

  const triggerUnitVisitDirect = (unit: ReUnitRow) => {
    setUnitInspectorVisible(false);
    if (selectedOpportunityId && selectedProject && onScheduleVisit) {
      onScheduleVisit(selectedOpportunityId, selectedProject.projectCode, unit.unitLabel);
      return;
    }
    void triggerUnitCustomerAction(unit, "VISIT");
  };

  const confirmUnitCustomerAction = async () => {
    if (!actionTargetUnit || !actionOppId || !selectedProject) {
      toast.warning("请选择对应客户家庭");
      return;
    }
    try {
      if (actionMode === "HOLD") {
        await requestReUnitHold({ unitId: actionTargetUnit.id, opportunityId: actionOppId });
        toast.success(`已为 ${actionTargetUnit.unitLabel} 提交锁房申请`);
        void invalidateReDomain(qc, ["projects"]);
        await loadSelectedProjectDetails();
      } else {
        const candidateTime =
          actionVisitTime.length === 16 ? `${actionVisitTime}:00` : actionVisitTime;
        await createReVisitInvitation({
          opportunityId: actionOppId,
          visitKind: "FIRST_VISIT",
          channel: "IN_PERSON",
          purpose: "案场实勘",
          candidateTime,
          projectCode: selectedProject.projectCode,
          unitLabels: [actionTargetUnit.unitLabel],
          location: selectedProject.salesOfficeAddress || selectedProject.projectName
        });
        toast.success("已发起带看邀约");
      }
      setActionOppDialogVisible(false);
    } catch (e) {
      toast.error(extractErrorMessage(e, "提交失败"));
    }
  };

  const handleToggleOffShelf = (unit: ReUnitRow) => {
    const nextStatus = unit.unitStatus === "OFF_SHELF" ? "AVAILABLE" : "OFF_SHELF";
    const label = nextStatus === "OFF_SHELF" ? "停售" : "恢复可售";
    setPromptState({
      kind: "offShelf",
      unit,
      title: "房态变更确认",
      message: `确认对 ${unit.unitLabel} 执行「${label}」？请填写原因：`,
      placeholder: "如：案场最新价表调整 / 已重新核验可售",
      value: label,
      nextStatus,
      label
    });
  };

  const handleMarkConflict = (unit: ReUnitRow) => {
    setPromptState({
      kind: "conflict",
      unit,
      title: "标记外部销控冲突",
      message: `请输入 ${unit.unitLabel} 的外部渠道冲突说明：`,
      placeholder: "如：外部渠道反馈该房已草签，请案场核实",
      value: ""
    });
  };

  const submitPromptAction = async () => {
    if (!promptState || promptBusy) return;
    setPromptBusy(true);
    try {
      if (promptState.kind === "offShelf") {
        await changeReUnitStatus(
          promptState.unit.id,
          promptState.nextStatus || "AVAILABLE",
          promptState.value.trim() || promptState.label
        );
        toast.success(`已更新为${promptState.label}`);
      } else {
        await reportReUnitConflict(
          promptState.unit.id,
          "EXTERNAL_CLAIMED",
          promptState.value.trim() || "外部状态冲突"
        );
        toast.warning("已标记销控冲突并推送复核提醒");
      }
      setPromptState(null);
      void invalidateReDomain(qc, ["projects"]);
      await loadSelectedProjectDetails();
    } catch (e) {
      toast.error(extractErrorMessage(e, "操作失败"));
    } finally {
      setPromptBusy(false);
    }
  };

  const openVerification = (unit: ReUnitRow) => {
    setVerificationUnit(unit);
    const choices = roomVerificationChoices(unit.unitStatus);
    setVerificationStatus(choices.length === 1 ? choices[0] : "");
    setVerificationEvidence("");
    setUnitInspectorVisible(false);
    setVerificationOpen(true);
  };

  const submitVerification = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!verificationUnit || !verificationStatus || !verificationEvidence.trim() || verifying) return;
    setVerifying(true);
    try {
      await verifyReUnit(verificationUnit, verificationStatus, verificationEvidence.trim());
      setVerificationOpen(false);
      toast.success("房态已核验");
      void invalidateReDomain(qc, ["projects"]);
      await loadSelectedProjectDetails();
    } catch (error) {
      toast.error(extractErrorMessage(error, "提交失败，请刷新房态核对"));
    } finally {
      setVerifying(false);
    }
  };

  // --- Excel / CSV Import ---
  const openImportDrawer = () => {
    setRawTableText("");
    setParsedImportRows([]);
    setImportParseErrors([]);
    setPreviewSummary(null);
    setImportDrawerVisible(true);
  };

  const downloadImportTemplate = () => {
    downloadCsvFile(
      `unit-import-template-${selectedProject?.projectCode || "project"}.csv`,
      [
        "楼栋",
        "单元",
        "楼层",
        "房号",
        "户型",
        "面积",
        "总价(元)",
        "备案价(元)",
        "最大折扣(%)",
        "状态",
        "套内建筑面积(㎡)",
        "分摊面积(㎡)",
        "净高(米)",
        "备案房号",
        "权利限制"
      ],
      [
        ["1#", "1", "12", "1201", "三室两厅两卫", "118.50", "4580000", "4680000", "3.0", "AVAILABLE"],
        ["1#", "1", "12", "1202", "四室两厅两卫", "139.00", "5620000", "5750000", "3.0", "AVAILABLE"]
      ]
    );
  };

  const parseImportText = (text: string) => {
    const res = parseUnitsFromTableText(text);
    setParsedImportRows(res.rows);
    setImportParseErrors(res.errors);
    setPreviewSummary(null);
  };

  const handleCsvFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || "");
      setRawTableText(content);
      parseImportText(content);
    };
    reader.readAsText(file, "utf-8");
  };

  const runImportPreview = async () => {
    if (!selectedProject || !parsedImportRows.length) {
      toast.warning("请先上传或粘贴有效房源数据");
      return;
    }
    setImportingUnits(true);
    try {
      const res = await upsertReProjectUnits(selectedProject.id, {
        previewOnly: true,
        units: parsedImportRows.map((u) => ({
          ...u,
          measurements: u.measurements as Record<string, string | number | undefined> | undefined
        }))
      });
      setPreviewSummary(res as { addedCount?: number; updatedCount?: number; unchangedCount?: number });
    } catch (e) {
      toast.error(extractErrorMessage(e, "服务端差异预检失败"));
    } finally {
      setImportingUnits(false);
    }
  };

  const commitImportPublish = async () => {
    if (!selectedProject || !parsedImportRows.length) return;
    setImportingUnits(true);
    try {
      await upsertReProjectUnits(selectedProject.id, {
        previewOnly: false,
        units: parsedImportRows.map((u) => ({
          ...u,
          measurements: u.measurements as Record<string, string | number | undefined> | undefined
        }))
      });
      toast.success(`已处理 ${parsedImportRows.length} 套房源，已有房号的新价格可在价格维护中复核`);
      setImportDrawerVisible(false);
      void invalidateReDomain(qc, ["projects"]);
      await loadProjects();
      await loadSelectedProjectDetails();
    } catch (e) {
      toast.error(extractErrorMessage(e, "批量发布入库失败"));
    } finally {
      setImportingUnits(false);
    }
  };

  // --- Info Layers ---
  const openNewLayer = () => {
    setLayerForm(EMPTY_LAYER());
    setLayerDialogVisible(true);
  };

  const submitInfoLayer = async () => {
    if (!selectedProject) return;
    if (layerForm.scopeLevel !== "PROJECT" && !layerForm.scopeRefCode.trim()) {
      toast.warning("请选择这份资料适用的分期、楼栋或房号");
      return;
    }
    if (layerForm.verifyStatus === "VERIFIED" && !layerForm.sourceRef.trim()) {
      toast.warning("请填写用于核对的文件或单号");
      return;
    }
    try {
      await upsertReInfoLayer(selectedProject.id, {
        ...layerForm,
        scopeRefCode: layerForm.scopeLevel === "PROJECT" ? undefined : layerForm.scopeRefCode.trim(),
        contractDeliveryDate: layerForm.contractDeliveryDate || undefined,
        actualDeliveryDate: layerForm.actualDeliveryDate || undefined,
        expectedDeliveryDate: layerForm.expectedDeliveryDate || undefined
      });
      toast.success("分层口径已保存");
      setLayerDialogVisible(false);
      await loadSelectedProjectDetails();
    } catch (e) {
      toast.error(extractErrorMessage(e, "保存分层口径失败"));
    }
  };

  const refreshEffectiveInfo = async () => {
    if (!selectedProject) return;
    try {
      const info = await resolveReEffectiveInfo(selectedProject.id, {
        phaseCode: effectiveQuery.phaseCode || undefined,
        buildingCode: effectiveQuery.buildingCode || undefined,
        unitLabel: effectiveQuery.unitLabel || undefined
      });
      setEffectiveInfo(info);
    } catch (e) {
      toast.error(extractErrorMessage(e, "试算生效口径失败"));
    }
  };

  // --- 3D Model Bindings ---
  const submitModelBinding = async () => {
    if (!selectedProject) return;
    try {
      await saveReModelBinding(selectedProject.id, { ...bindingForm });
      toast.success("3D 沙盘节点绑定已保存");
      void invalidateReDomain(qc, ["projects"]);
      await loadProjects();
    } catch (e) {
      toast.error(extractErrorMessage(e, "保存节点绑定失败"));
    }
  };

  const inspectBoundNodeUnits = async (nodeId: string) => {
    if (!selectedProject) return;
    setSelectedNodeId(nodeId);
    try {
      const rows = await listReUnitsByModelNode(selectedProject.id, nodeId);
      setBoundNodeUnits(rows);
    } catch (e) {
      toast.error(extractErrorMessage(e, "读取绑定房源失败"));
    }
  };

  // --- Inventory entry callbacks ---
  const buildingSaved = (project: ReProjectRow) => {
    void invalidateReDomain(qc, ["projects"]);
    setProjects((prev) =>
      prev.map((item) => (item.id === project.id ? { ...item, dossier: project.dossier, version: project.version } : item))
    );
  };

  const roomSaved = async (room: ReUnitRow) => {
    void invalidateReDomain(qc, ["projects"]);
    if (isCityHome) {
      try {
        await cityOverviewRef.current?.refreshInventory(room.projectId);
      } catch {
        toast.warning("房号已保存，可刷新地图查看最新房源。");
      }
      return;
    }
    if (selectedProject?.id === room.projectId && projectViewMode === "WORKSPACE") {
      setBuildingFilter(room.buildingCode);
      setRoomSearch("");
      setSaleOnly(false);
      setRoomPage(1);
      await loadSelectedProjectDetails();
    }
    try {
      const [summary] = await projectInventorySummaries([room.projectId]);
      if (summary) {
        setProjects((prev) => prev.map((p) => (p.id === room.projectId ? { ...p, inventory: summary } : p)));
      }
    } catch {
      toast.warning("房号已保存，暂未取到最新库存，可刷新项目重试。");
    }
  };

  const hideTopBar = Boolean(
    selectedProject && projectViewMode === "WORKSPACE" && ["pricing", "inventory", "checks", "materials"].includes(page)
  );
  const singleTabMode = ["pricing", "checks"].includes(page);

  return (
    <section className={`re-projects-page re-projects-root${isCityHome ? " re-projects-page--atlas" : ""}`}>
      {isCityHome ? (
        <ProjectCityOverview
          ref={cityOverviewRef}
          key={intakeRefresh}
          onIntake={canIntake ? () => setIntakeOpen(true) : undefined}
          config={mapConfig}
          configIssue={mapLoadIssue}
          canCreate={canEditUnit}
          onCreate={(c) => openNewProjectModal(c)}
          onEdit={(p) => openEditProjectModal(p)}
          onAddRoom={(p, b) => openEntry("room", p, b)}
          onReloadConfig={() => void loadCityConfig()}
        />
      ) : (
        <div className="flex flex-col gap-3">
          {(!projectListReady || projectLoadIssue) && (
            <h2 className="m-0 text-base font-semibold text-fg">在售项目与销控</h2>
          )}
          {projectLoadIssue ? (
            <InlineAlert
              tone="danger"
              title={
                <span>
                  {projectLoadIssue}{" "}
                  <Button variant="link" size="xs" onClick={() => void loadProjects()}>
                    重试
                  </Button>
                </span>
              }
            />
          ) : !projectListReady ? (
            <p role="status" className="sb-delayed-loading text-xs text-fg-muted">
              正在读取项目…
            </p>
          ) : (
            <>
              {inventoryNotice && <InlineAlert tone="warning" title={inventoryNotice} />}
              {linkedRoom && (
                <p role="status" className="m-0 text-xs text-fg-secondary">
                  {linkedRoomIssue || "当前显示提醒关联的房号"}{" "}
                  <Button variant="link" size="xs" onClick={allProjectRooms}>
                    查看本项目全部房号
                  </Button>
                </p>
              )}

              {!hideTopBar && (
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="m-0 text-base font-semibold text-fg">
                      {ledgerView ? "项目台账" : "在售项目与销控"}
                    </h2>
                    {ledgerView && (
                      <Button variant="outline" size="xs" onClick={backToProjectList}>
                        返回城市地图
                      </Button>
                    )}
                    {!ledgerView && (
                      <SegmentedTabs
                        size="sm"
                        value={projectViewMode}
                        onChange={changeProjectView}
                        options={[
                          { value: "LIST", label: `项目总览 (${filteredProjects.length})` },
                          ...(selectedProject
                            ? [{ value: "WORKSPACE" as const, label: `${selectedProject.projectName} 销控工作台` }]
                            : [])
                        ]}
                      />
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="w-[210px]">
                      <Input
                        className="h-8 text-xs"
                        value={searchKeyword}
                        placeholder="搜项目名称/城市/区域"
                        onChange={(e) => setSearchKeyword(e.target.value)}
                      />
                    </div>
                    <div className="w-[130px]">
                      <Select
                        size="sm"
                        value={saleModeFilter || "__ALL__"}
                        onValueChange={(v) => setSaleModeFilter(v === "__ALL__" ? "" : v)}
                        options={[
                          { value: "__ALL__", label: "全部方式" },
                          { value: "SELF_MANAGED", label: "自营新盘" },
                          { value: "AGENCY", label: "代理/渠道" }
                        ]}
                      />
                    </div>
                    {canIntake && (ledgerView || !selectedProject) && (
                      <Button variant="outline" size="sm" onClick={() => setIntakeOpen(true)}>资料建盘</Button>
                    )}
                    {canEditUnit && (ledgerView || !selectedProject) && (
                      <Button variant="soft" size="sm" onClick={() => setCatalogOpen(true)}>公共盘库引用</Button>
                    )}
                    {canEditUnit && (ledgerView || !selectedProject) && (
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => openNewProjectModal(String(queryParams.get("mapCity") || DEFAULT_PROJECT_CITY))}
                      >
                        新建项目
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={loadingProjects}
                      onClick={() => {
                        void loadProjects();
                        if (activeSubTab === "model3d") void loadCityConfig();
                      }}
                    >
                      刷新项目
                    </Button>
                  </div>
                </div>
              )}

              {ledgerView &&
                savedOutsideFilter &&
                !filteredProjects.some((row) => row.id === savedOutsideFilter.id) && (
                  <InlineAlert
                    tone="info"
                    closable
                    onClose={() => setSavedOutsideFilter(undefined)}
                    title={
                      <span>
                        已保存「{savedOutsideFilter.projectName}」，当前筛选未显示这个项目。{" "}
                        <Button
                          variant="link"
                          size="xs"
                          onClick={() => enterProjectWorkspace(savedOutsideFilter.id)}
                        >
                          查看房源
                        </Button>
                      </span>
                    }
                  />
                )}

              {/* 项目总览列表 */}
              {projectViewMode === "LIST" || !selectedProject ? (
                <>
                  {loadingProjects && filteredProjects.length === 0 ? (
                    <div className="sb-delayed-loading py-10 text-center text-xs text-fg-muted">正在加载项目列表…</div>
                  ) : filteredProjects.length === 0 ? (
                    <EmptyState
                      title={searchKeyword || saleModeFilter ? "没有符合当前筛选条件的项目" : "项目台账暂无楼盘"}
                      action={
                        searchKeyword || saleModeFilter ? (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setSearchKeyword("");
                              setSaleModeFilter("");
                            }}
                          >
                            清除筛选
                          </Button>
                        ) : canEditUnit ? (
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() =>
                              openNewProjectModal(String(queryParams.get("mapCity") || DEFAULT_PROJECT_CITY))
                            }
                          >
                            登记第一个项目
                          </Button>
                        ) : undefined
                      }
                    />
                  ) : (
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                      {pagedProjects.map((proj) => {
                        const isActive = selectedProject?.id === proj.id;
                        return (
                          <SurfaceCard
                            key={proj.id}
                            padding="md"
                            onClick={() => enterProjectWorkspace(proj.id)}
                            className={`cursor-pointer transition-colors hover:border-brand-border ${
                              isActive ? "border-brand bg-brand-soft/40" : ""
                            }`}
                          >
                            <div className="mb-2 flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <strong className="block truncate text-sm font-semibold text-fg">
                                  {proj.projectName}
                                </strong>
                                <div className="truncate text-xs text-fg-muted">
                                  {proj.city} {proj.district || ""} ·{" "}
                                  <span className="font-mono text-[11.5px]">{proj.projectCode}</span>
                                </div>
                              </div>
                              <StatusBadge tone={proj.inventoryStale ? "warning" : "success"}>
                                {proj.inventoryStale ? "待核实销控" : "已核实"}
                              </StatusBadge>
                            </div>

                            <div className="mb-1.5 flex flex-col gap-1 text-[13px] text-fg">
                              <span>
                                可售总价{" "}
                                {proj.inventory?.minPrice != null && proj.inventory?.maxPrice != null
                                  ? formatExactMoneyRange(proj.inventory.minPrice, proj.inventory.maxPrice)
                                  : proj.inventory?.availableUnits
                                    ? "按房号查看报价"
                                    : "暂无报价"}
                              </span>
                              <span>
                                在售 {proj.inventory?.availableUnits ?? "待核"} 套 · {saleModeLabel(proj.saleMode)}
                              </span>
                            </div>

                            <div className="truncate text-xs text-fg-muted">
                              案场：{proj.salesOfficeAddress || "-"}
                            </div>
                            {(proj.filingContactName || proj.filingContactPhone) && (
                              <div className="truncate text-xs text-fg-muted">
                                报备人：{proj.filingContactName || "-"}
                                {proj.filingContactPhone ? `（${maskPhone(proj.filingContactPhone)}）` : ""}
                              </div>
                            )}

                            <div
                              className="mt-2.5 flex items-center gap-3 overflow-x-auto border-t border-line-subtle pt-2"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <Button variant="link" size="xs" onClick={() => enterProjectWorkspace(proj.id)}>
                                查看房源
                              </Button>
                              {canEditUnit && (
                                <>
                                  <Button variant="link" size="xs" onClick={() => openEntry("building", proj)}>
                                    新增楼栋
                                  </Button>
                                  <Button variant="link" size="xs" onClick={() => openEntry("room", proj)}>
                                    录入房号
                                  </Button>
                                  <Button variant="link" size="xs" onClick={() => openEditProjectModal(proj)}>
                                    编辑资料
                                  </Button>
                                </>
                              )}
                            </div>
                          </SurfaceCard>
                        );
                      })}
                    </div>
                  )}

                  <ReTablePager
                    page={projectPage}
                    size={projectPageSize}
                    total={projectTotal}
                    pageSizes={[12, 24, 48, 96]}
                    onPageChange={setProjectPage}
                    onSizeChange={setProjectPageSize}
                  />

                  {hasMoreProjects && projectViewMode === "LIST" && (
                    <div>
                      <Button variant="outline" size="sm" loading={loadingProjects} onClick={() => void loadMoreProjects()}>
                        加载更多楼盘
                      </Button>
                    </div>
                  )}
                </>
              ) : (
                /* 单个项目销控工作台 */
                <SurfaceCard padding="md" className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-line-subtle pb-3">
                    <div className="flex flex-wrap items-center gap-2">
                      {!["pricing", "checks"].includes(page) && (
                        <Button variant="outline" size="xs" onClick={backToProjectList}>
                          {queryParams.get("fromLedger") === "1" ? "返回项目台账" : "返回城市地图"}
                        </Button>
                      )}
                      <div className="w-[190px]">
                        <Select
                          size="sm"
                          value={String(selectedProject.id)}
                          onValueChange={(v) => switchProject(Number(v))}
                          options={projects.map((p) => ({ value: String(p.id), label: p.projectName }))}
                        />
                      </div>
                      {!["pricing", "checks"].includes(page) &&
                        (selectedProject.filingContactName || selectedProject.filingContactPhone) && (
                          <span className="text-xs text-fg-muted">
                            报备人：{selectedProject.filingContactName || "-"}
                            {selectedProject.filingContactPhone
                              ? `（${maskPhone(selectedProject.filingContactPhone)}）`
                              : ""}
                          </span>
                        )}
                      {!["pricing", "checks"].includes(page) && Boolean(selectedProject.contacts?.length) && (
                        <span className="text-xs text-fg-muted">
                          案场联系：
                          {selectedProject.contacts!
                            .map(
                              (c) =>
                                `${c.name || c.contactName || ""}(${maskPhone(String(c.phone || c.role || ""))})`
                            )
                            .join(" / ")}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {canEditUnit && !["inventory", "pricing", "checks"].includes(page) && (
                        <>
                          <Button variant="soft" size="xs" onClick={() => openAiMaterialDialog(selectedProject)}>
                            AI 资料整理与 3D 沙盘
                          </Button>
                          <Button variant="outline" size="xs" onClick={() => openEditProjectModal(selectedProject)}>
                            编辑位置与资料
                          </Button>
                        </>
                      )}
                      {hasPermission("biz_real_estate:ai") && (
                        <Button size="xs" variant="soft" onClick={() => navigate("/apps/real_estate/matching/selection" +
                          (selectedOpportunityId ? "?opportunityId=" + selectedOpportunityId : ""))}>
                          智能选盘
                        </Button>
                      )}
                      {(page === roomRoute || !page) && (
                        <Button variant="soft" size="xs" onClick={() => onGoMatch?.(selectedOpportunityId)}>
                          去帮客户选房
                        </Button>
                      )}
                      {canTrade && (page === "inventory" || !page) && (
                        <Button
                          variant="outline"
                          size="xs"
                          onClick={() => onGoQuote?.(selectedOpportunityId, selectedProject.id)}
                        >
                          发起报价
                        </Button>
                      )}
                    </div>
                  </div>

                  {!singleTabMode && (
                    <SegmentedTabs
                      value={activeSubTab}
                      onChange={switchTab}
                      options={[
                        { value: "units", label: "房源销控" },
                        { value: "floorplans", label: "户型图库与讲盘" },
                        { value: "layers", label: "项目档案与交付" },
                        { value: "model3d", label: "项目 3D 沙盘" },
                        { value: "map" as unknown as typeof activeSubTab, label: "周边配套" }
                      ]}
                    />
                  )}

                  {/* Tab 1: 房源销控与 Excel 批量导入 */}
                  {activeSubTab === "units" && (
                    <div className="flex flex-col gap-3">
                      {canEditUnit && page === "pricing" && (
                        <RePriceReviews
                          projectId={selectedProject.id}
                          onChanged={() => void loadSelectedProjectDetails()}
                        />
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          {page !== "pricing" ? (
                            <SegmentedTabs
                              size="sm"
                              value={unitViewMode}
                              onChange={setUnitViewMode}
                              options={[
                                { value: "MATRIX", label: "销控矩阵图" },
                                { value: "TABLE", label: "明细表格" }
                              ]}
                            />
                          ) : (
                            <strong className="text-sm text-fg">一房一价台账与调价维护</strong>
                          )}
                          <div className="w-[130px]">
                            <Select
                              size="sm"
                              value={buildingFilter || "__ALL__"}
                              onValueChange={(v) => setBuildingFilter(v === "__ALL__" ? "" : v)}
                              options={[
                                { value: "__ALL__", label: "全部楼栋" },
                                ...buildingOptions.map((b) => ({ value: b, label: b }))
                              ]}
                            />
                          </div>
                          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-fg-secondary select-none">
                            <input
                              type="checkbox"
                              checked={saleOnly}
                              onChange={(e) => setSaleOnly(e.target.checked)}
                              className="h-4 w-4 accent-brand"
                            />
                            <span>仅看当前可售</span>
                          </label>
                          <span className="text-xs text-fg-muted">
                            显示 {filteredUnits.length} 套 · 本项目可售 {saleable.length} 套
                          </span>
                          <div className="w-[160px]">
                            <Input
                              type="search"
                              className="h-8 text-xs"
                              value={roomSearch}
                              placeholder="查房号或户型"
                              onChange={(e) => setRoomSearch(e.target.value)}
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {canEditUnit && !checkOnly && !linkedRoom && (
                            <>
                              {page !== "pricing" && (
                                <>
                                  <Button
                                    variant="primary"
                                    size="xs"
                                    onClick={() => openEntry("room", selectedProject, buildingFilter || undefined)}
                                  >
                                    录入房号
                                  </Button>
                                  <Button variant="soft" size="xs" onClick={() => setBatchGenVisible(true)}>
                                    整栋批量生成
                                  </Button>
                                  <Button
                                    variant="outline"
                                    size="xs"
                                    onClick={() => openEntry("building", selectedProject)}
                                  >
                                    新增楼栋
                                  </Button>
                                </>
                              )}
                              <Button
                                variant={page === "pricing" ? "primary" : "outline"}
                                size="xs"
                                onClick={openImportDrawer}
                              >
                                {page === "pricing" ? "Excel/CSV 批量调价导入" : "Excel/CSV 批量导入"}
                              </Button>
                            </>
                          )}
                          <Button variant="outline" size="xs" onClick={() => void loadSelectedProjectDetails()}>
                            刷新房源
                          </Button>
                        </div>
                      </div>

                      {unitLoadIssue ? (
                        <InlineAlert
                          tone="danger"
                          title={
                            <span>
                              {unitLoadIssue}{" "}
                              <Button variant="link" size="xs" onClick={() => void loadSelectedProjectDetails()}>
                                重试
                              </Button>
                            </span>
                          }
                        />
                      ) : loadingUnits ? (
                        <div className="sb-delayed-loading py-10 text-center text-xs text-fg-muted">正在读取房源销控…</div>
                      ) : !filteredUnits.length ? (
                        <EmptyState
                          title={
                            checkOnly
                              ? "当前没有待核验的房号"
                              : linkedRoom
                                ? "未找到关联房号"
                                : units.length
                                  ? "没有符合筛选条件的房号"
                                  : "本项目还没有录入房号"
                          }
                          action={
                            !checkOnly && !linkedRoom && (buildingFilter || roomSearch || saleOnly) ? (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setBuildingFilter("");
                                  setRoomSearch("");
                                  setSaleOnly(false);
                                }}
                              >
                                清除房源筛选
                              </Button>
                            ) : canEditUnit && !checkOnly && !linkedRoom && !units.length ? (
                              <Button
                                variant="primary"
                                size="sm"
                                onClick={() => openEntry("room", selectedProject)}
                              >
                                录入第一套房
                              </Button>
                            ) : undefined
                          }
                        />
                      ) : page !== "pricing" && unitViewMode === "MATRIX" ? (
                        <div>
                          <div className="re-matrix-legend">
                            <span>
                              <i className="dot dot-avail" /> 可售
                            </span>
                            <span>
                              <i className="dot dot-lock" /> 已锁或待确认
                            </span>
                            <span>
                              <i className="dot dot-sub" /> 已认购
                            </span>
                            <span>
                              <i className="dot dot-sold" /> 已签约/售
                            </span>
                            <span>
                              <i className="dot dot-off" /> 停售
                            </span>
                            <span>
                              <i className="dot dot-check" /> 待复核或有冲突
                            </span>
                          </div>
                          {unitMatrixGroups.map((bld) => (
                            <div key={bld.buildingCode} className="re-building-block">
                              <div className="re-bld-header">{bld.buildingCode} 楼栋销控矩阵</div>
                              {bld.floors.map((fl) => (
                                <div key={fl.floorNo} className="re-floor-row">
                                  <div className="re-floor-badge">{fl.floorNo || "待核"}F</div>
                                  <div className="re-floor-cells">
                                    {fl.items.map((unit) => {
                                      const st = visibleStatus(unit);
                                      return (
                                        <button
                                          key={unit.id}
                                          type="button"
                                          className={`re-unit-cell st-${st.toLowerCase()}`}
                                          onClick={() => void openUnitInspector(unit)}
                                        >
                                          <div className="u-num">{unit.unitLabel}</div>
                                          <div className="u-status">{unitStatusText(st)}</div>
                                          <div className="u-meta">
                                            {unit.layoutText || "-"} · {unit.areaSqm || "-"}㎡
                                          </div>
                                          <div className="u-price">{inventoryPrice(unit)}</div>
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              ))}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="overflow-x-auto rounded-lg border border-line">
                          <table className="w-full border-collapse text-xs">
                            <thead>
                              <tr className="border-b border-line bg-surface-subtle text-left text-fg-secondary">
                                <th className="px-2.5 py-2 font-medium">楼栋</th>
                                <th className="px-2.5 py-2 font-medium">房号</th>
                                <th className="px-2.5 py-2 font-medium">户型</th>
                                <th className="px-2.5 py-2 font-medium">面积(㎡)</th>
                                <th className="px-2.5 py-2 font-medium">表价（精确到元）</th>
                                {page === "pricing" && <th className="px-2.5 py-2 font-medium">备案价</th>}
                                <th className="px-2.5 py-2 font-medium">状态</th>
                                <th className="px-2.5 py-2 font-medium">操作</th>
                              </tr>
                            </thead>
                            <tbody>
                              {roomPageItems.map((row) => {
                                const st = visibleStatus(row);
                                const isSale = saleableRoom(row, selectedProject);
                                return (
                                  <tr key={row.id} className="border-t border-line-subtle hover:bg-surface-hover">
                                    <td className="px-2.5 py-2">{row.buildingCode}</td>
                                    <td className="px-2.5 py-2 font-medium text-fg">{row.unitLabel}</td>
                                    <td className="px-2.5 py-2">{row.layoutText || "-"}</td>
                                    <td className="px-2.5 py-2 tabular-nums">{row.areaSqm ?? "-"}</td>
                                    <td className="px-2.5 py-2 tabular-nums font-medium">
                                      {inventoryPrice(row)}
                                    </td>
                                    {page === "pricing" && (
                                      <td className="px-2.5 py-2 tabular-nums">
                                        {row.filedPrice ? formatExactMoney(row.filedPrice) : "未填"}
                                      </td>
                                    )}
                                    <td className="px-2.5 py-2">
                                      <StatusBadge tone={unitStatusTone(st)}>{unitStatusText(st)}</StatusBadge>
                                    </td>
                                    <td className="px-2.5 py-2">
                                      <div className="flex flex-wrap items-center gap-2">
                                        {canEditUnit && (
                                          <Button
                                            variant="link"
                                            size="xs"
                                            onClick={() => openEditUnitDialog(row)}
                                          >
                                            编辑
                                          </Button>
                                        )}
                                        <Button
                                          variant="link"
                                          size="xs"
                                          className="text-success"
                                          onClick={() => openQuoteSheet(row)}
                                        >
                                          报价单
                                        </Button>
                                        {isSale && (
                                          <Button
                                            variant="link"
                                            size="xs"
                                            onClick={() => void triggerUnitCustomerAction(row, "VISIT")}
                                          >
                                            约带看
                                          </Button>
                                        )}
                                        {canTrade && isSale && (
                                          <Button
                                            variant="link"
                                            size="xs"
                                            className="text-success"
                                            onClick={() => void triggerUnitCustomerAction(row, "HOLD")}
                                          >
                                            申请锁房
                                          </Button>
                                        )}
                                        {canEditUnit &&
                                          (row.unitStatus === "AVAILABLE" ||
                                            row.unitStatus === "FOR_SALE" ||
                                            row.unitStatus === "OFF_SHELF") && (
                                            <Button
                                              variant="link"
                                              size="xs"
                                              className="text-warning"
                                              onClick={() => handleToggleOffShelf(row)}
                                            >
                                              {row.unitStatus === "OFF_SHELF" ? "恢复开售" : "停售"}
                                            </Button>
                                          )}
                                        {canEditUnit && ["CONFLICT", "TO_VERIFY"].includes(st) && (
                                          <Button
                                            variant="link"
                                            size="xs"
                                            onClick={() => openVerification(row)}
                                          >
                                            核验房态
                                          </Button>
                                        )}
                                        {canEditUnit && !row.externalConflictFlag && (
                                          <Button
                                            variant="link"
                                            size="xs"
                                            className="text-danger"
                                            onClick={() => handleMarkConflict(row)}
                                          >
                                            报冲突
                                          </Button>
                                        )}
                                      </div>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}

                      <ReTablePager
                        page={roomPage}
                        size={roomPageSize}
                        total={filteredUnits.length}
                        onPageChange={setRoomPage}
                        onSizeChange={setRoomPageSize}
                      />
                    </div>
                  )}

                  {/* Tab 1.5: 户型图库与讲盘 */}
                  {activeSubTab === "floorplans" && (
                    <ReProjectFloorPlans
                      projectId={selectedProject.id}
                      projectName={selectedProject.projectName}
                      canEdit={canEditUnit}
                      onViewUnits={handleFloorPlanJumpUnits}
                    />
                  )}

                  {/* Tab 2: 项目档案与交付分层口径 */}
                  {activeSubTab === "layers" && (
                    <div className="flex flex-col gap-3">
                      {canEditUnit && (
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => openEditProjectModal(selectedProject, "facts")}
                          >
                            维护楼盘资料
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => openEntry("building", selectedProject)}
                          >
                            新增楼栋
                          </Button>
                        </div>
                      )}

                      <div className="grid grid-cols-1 gap-2 rounded-lg border border-line bg-surface-subtle p-3 text-xs sm:grid-cols-3">
                        <div>
                          <span className="text-fg-muted">报备人：</span>
                          <strong className="text-fg">{selectedProject.filingContactName || "-"}</strong>
                        </div>
                        <div>
                          <span className="text-fg-muted">报备人联系方式：</span>
                          <strong className="text-fg">
                            {selectedProject.filingContactPhone ? maskPhone(selectedProject.filingContactPhone) : "-"}
                          </strong>
                        </div>
                        <div>
                          <span className="text-fg-muted">合作方式：</span>
                          <strong className="text-fg">{saleModeLabel(selectedProject.saleMode)}</strong>
                        </div>
                        <div>
                          <span className="text-fg-muted">项目地址：</span>
                          <strong className="text-fg">{selectedProject.address || "-"}</strong>
                        </div>
                        <div>
                          <span className="text-fg-muted">售楼处地址：</span>
                          <strong className="text-fg">{selectedProject.salesOfficeAddress || "-"}</strong>
                        </div>
                        <div>
                          <span className="text-fg-muted">开发企业：</span>
                          <strong className="text-fg">{selectedProject.developerName || "-"}</strong>
                        </div>
                      </div>

                      {selectedProject.dossier && (
                        <>
                          <ReProjectDossier value={selectedProject.dossier} mode="facts" />
                          <ReProjectDossier value={selectedProject.dossier} mode="buildings" />
                        </>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Input
                            className="h-8 w-[110px] text-xs"
                            value={effectiveQuery.phaseCode}
                            placeholder="期区(可选)"
                            onChange={(e) => setEffectiveQuery({ ...effectiveQuery, phaseCode: e.target.value })}
                          />
                          <Input
                            className="h-8 w-[110px] text-xs"
                            value={effectiveQuery.buildingCode}
                            placeholder="楼栋如 1#"
                            onChange={(e) => setEffectiveQuery({ ...effectiveQuery, buildingCode: e.target.value })}
                          />
                          <Input
                            className="h-8 w-[120px] text-xs"
                            value={effectiveQuery.unitLabel}
                            placeholder="房号(可选)"
                            onChange={(e) => setEffectiveQuery({ ...effectiveQuery, unitLabel: e.target.value })}
                          />
                          <Button variant="outline" size="xs" onClick={() => void refreshEffectiveInfo()}>
                            试算生效口径
                          </Button>
                        </div>
                        {canEditUnit && (
                          <Button variant="outline" size="xs" onClick={openNewLayer}>
                            新增交付或产权说明
                          </Button>
                        )}
                      </div>

                      {effectiveInfo && (
                        <div className="grid grid-cols-1 gap-2 rounded-lg border border-line bg-surface-subtle p-3 text-xs sm:grid-cols-3">
                          <div>
                            <span className="text-fg-muted">交付状态：</span>
                            <strong className="text-fg">
                              {effectiveInfo.delivery?.deliveryStatus || "-"}（
                              {effectiveInfo.delivery?.scopeLevel || "未配"}）
                            </strong>
                          </div>
                          <div>
                            <span className="text-fg-muted">装修标准：</span>
                            <strong className="text-fg">
                              {effectiveInfo.decoration?.decorationType || "-"}（
                              {effectiveInfo.decoration?.verifyStatus || "-"}）
                            </strong>
                          </div>
                          <div>
                            <span className="text-fg-muted">产权土地：</span>
                            <strong className="text-fg">
                              {(effectiveInfo.propertyRight as { landUsage?: string } | undefined)?.landUsage ||
                                effectiveInfo.propertyRight?.certNo ||
                                "-"}{" "}
                              /{" "}
                              {effectiveInfo.propertyRight?.rightNature || "-"}
                            </strong>
                          </div>
                        </div>
                      )}

                      <div className="overflow-x-auto rounded-lg border border-line">
                        <table className="w-full border-collapse text-xs">
                          <thead>
                            <tr className="border-b border-line bg-surface-subtle text-left text-fg-secondary">
                              <th className="px-2.5 py-2 font-medium">层级</th>
                              <th className="px-2.5 py-2 font-medium">对象编码</th>
                              <th className="px-2.5 py-2 font-medium">类别</th>
                              <th className="px-2.5 py-2 font-medium">核心内容</th>
                              <th className="px-2.5 py-2 font-medium">核验状态</th>
                              <th className="px-2.5 py-2 font-medium">来源</th>
                            </tr>
                          </thead>
                          <tbody>
                            {pagedInfoLayers.length === 0 ? (
                              <tr>
                                <td colSpan={6} className="px-3 py-6 text-center text-fg-muted">
                                  暂无分层交付或产权口径记录
                                </td>
                              </tr>
                            ) : (
                              pagedInfoLayers.map((row, idx) => (
                                <tr key={row.id ?? idx} className="border-t border-line-subtle">
                                  <td className="px-2.5 py-2">{row.scopeLevel || "-"}</td>
                                  <td className="px-2.5 py-2">{row.scopeRefCode || "-"}</td>
                                  <td className="px-2.5 py-2">{row.infoCategory || "-"}</td>
                                  <td className="px-2.5 py-2">
                                    {row.deliveryStatus ||
                                      row.decorationType ||
                                      `${row.landUsage || ""} ${row.rightNature || ""}`.trim() ||
                                      "-"}
                                  </td>
                                  <td className="px-2.5 py-2">{row.verifyStatus || "-"}</td>
                                  <td className="px-2.5 py-2">{row.sourceRef || "-"}</td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>

                      <ReTablePager
                        page={layerPage}
                        size={layerSize}
                        total={layerTotal}
                        onPageChange={setLayerPage}
                        onSizeChange={setLayerSize}
                      />
                    </div>
                  )}

                  {/* Tab 3: 项目 3D 沙盘与节点绑定 */}
                  {activeSubTab === "model3d" && (
                    <div className="flex flex-col gap-3">
                      <ReAmap3DSandtable
                        key={`${selectedProject.id}-${mapConfig.mapJsKey || "local"}`}
                        projectId={selectedProject.id}
                        projectName={selectedProject.projectName}
                        poiRefreshKey={poiRefreshKey}
                        tour={{
                          project:selectedProject, units:units.filter(u=>u.projectId===selectedProject.id),
                          opportunityId:selectedOpportunityId, canEdit:canEditUnit, canTrade,
                          canManage:hasPermission("biz_real_estate:team")||hasPermission("biz_real_estate:manage"),
                          canMatch:hasPermission("biz_real_estate:ai"),canVisit:hasPermission("biz_real_estate:visit"),
                          canRecord:hasPermission("biz_real_estate:followup"),
                          inspect:openUnitInspector,visit:onScheduleVisit,quote:onGoQuote,goMatch:onGoMatch
                        }}
                        centerGcj02={normalizeToGcj02(
                          selectedProject.longitude,
                          selectedProject.latitude,
                          selectedProject.coordSystem
                        )}
                        sandtable={selectedProject.sandtable}
                        buildings={selectedProject.dossier?.buildings}
                        mapConfig={mapConfig}
                        canSyncPoi={canEditUnit}
                        onBuilding={openBuildingRooms}
                      />
                      {canEditUnit && (
                        <div>
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => openEditProjectModal(selectedProject, "sandtable")}
                          >
                            {selectedProject.sandtable ? "维护本项目沙盘" : "上传楼盘图片建沙盘"}
                          </Button>
                        </div>
                      )}
                      <RePublishedBuildingModels bindings={selectedProject.modelBindings} />

                      {canEditUnit && (
                        <div className="flex flex-wrap items-end gap-2.5 rounded-lg border border-line bg-surface-subtle p-3 text-xs">
                          <label className="flex flex-col gap-1 text-fg-secondary">
                            <span>模型地址</span>
                            <Input
                              className="h-8 w-[220px] text-xs"
                              value={bindingForm.modelUrl}
                              placeholder="已有专业模型的展示地址"
                              onChange={(e) => setBindingForm({ ...bindingForm, modelUrl: e.target.value })}
                            />
                          </label>
                          <label className="flex flex-col gap-1 text-fg-secondary">
                            <span>楼栋</span>
                            <Input
                              className="h-8 w-[90px] text-xs"
                              value={bindingForm.buildingCode}
                              onChange={(e) => setBindingForm({ ...bindingForm, buildingCode: e.target.value })}
                            />
                          </label>
                          <label className="flex flex-col gap-1 text-fg-secondary">
                            <span>模型节点ID</span>
                            <Input
                              className="h-8 w-[120px] text-xs"
                              value={bindingForm.nodeId}
                              onChange={(e) => setBindingForm({ ...bindingForm, nodeId: e.target.value })}
                            />
                          </label>
                          <label className="flex flex-col gap-1 text-fg-secondary">
                            <span>核验</span>
                            <div className="w-[110px]">
                              <Select
                                size="sm"
                                value={bindingForm.verifyStatus}
                                onValueChange={(v) => setBindingForm({ ...bindingForm, verifyStatus: v })}
                                options={[
                                  { value: "VERIFIED", label: "已核验" },
                                  { value: "PENDING_VERIFY", label: "待核验" },
                                  { value: "DRAFT", label: "草稿" }
                                ]}
                              />
                            </div>
                          </label>
                          <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 text-fg-secondary select-none">
                            <input
                              type="checkbox"
                              checked={bindingForm.published}
                              onChange={(e) => setBindingForm({ ...bindingForm, published: e.target.checked })}
                              className="h-4 w-4 accent-brand"
                            />
                            <span>发布对外可见</span>
                          </label>
                          <Button variant="primary" size="sm" onClick={() => void submitModelBinding()}>
                            保存节点绑定
                          </Button>
                        </div>
                      )}

                      <div className="overflow-x-auto rounded-lg border border-line">
                        <table className="w-full border-collapse text-xs">
                          <thead>
                            <tr className="border-b border-line bg-surface-subtle text-left text-fg-secondary">
                              <th className="px-2.5 py-2 font-medium">楼栋</th>
                              <th className="px-2.5 py-2 font-medium">节点 ID</th>
                              <th className="px-2.5 py-2 font-medium">资产版本</th>
                              <th className="px-2.5 py-2 font-medium">核验状态</th>
                              <th className="px-2.5 py-2 font-medium">已发布</th>
                              <th className="px-2.5 py-2 font-medium">联动测试</th>
                            </tr>
                          </thead>
                          <tbody>
                            {(selectedProject.modelBindings || []).length === 0 ? (
                              <tr>
                                <td colSpan={6} className="px-3 py-5 text-center text-fg-muted">
                                  暂无模型节点绑定
                                </td>
                              </tr>
                            ) : (
                              (selectedProject.modelBindings || []).map((row) => (
                                <tr key={row.id} className="border-t border-line-subtle">
                                  <td className="px-2.5 py-2">{row.buildingCode}</td>
                                  <td className="px-2.5 py-2 font-mono">{row.nodeId}</td>
                                  <td className="px-2.5 py-2">{row.assetVersion || "-"}</td>
                                  <td className="px-2.5 py-2">{row.verifyStatus}</td>
                                  <td className="px-2.5 py-2">{row.published ? "是" : "否"}</td>
                                  <td className="px-2.5 py-2">
                                    <Button
                                      variant="link"
                                      size="xs"
                                      onClick={() => void inspectBoundNodeUnits(row.nodeId)}
                                    >
                                      查看绑定房源
                                    </Button>
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>

                      {selectedNodeId && (
                        <div className="text-xs text-fg-muted">
                          节点 {selectedNodeId} 联动房源（{boundNodeUnits.length} 套）：
                          {boundNodeUnits
                            .map((u) => `${u.unitLabel}(${formatExactMoney(u.totalPrice)})`)
                            .join("、") || "暂无关联可售房源"}
                        </div>
                      )}
                    </div>
                  )}
                </SurfaceCard>
              )}
            </>
          )}
        </div>
      )}

      {/* 新建/更新项目弹窗（带地图定位与小区选择器） */}
      <ModalDialog
        open={projectDialogVisible}
        onOpenChange={setProjectDialogVisible}
        maxWidth="940px"
        title={editing ? `编辑项目 · ${editing.projectName}` : "新建在售项目"}
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <Button
              variant="soft"
              size="sm"
              onClick={() => openAiMaterialDialog(editing ? selectedProject || editing : null)}
            >
              AI 资料整理与 3D 沙盘
            </Button>
            <div className="flex items-center gap-2">
              <Button variant="outline" onClick={() => setProjectDialogVisible(false)}>
                取消
              </Button>
              {ledgerView && !editing && (
                <Button variant="outline" disabled={saving} onClick={() => void submitProject(true)}>
                  保存并录房号
                </Button>
              )}
              <Button variant="primary" loading={saving} onClick={() => void submitProject(false)}>
                保存项目
              </Button>
            </div>
          </div>
        }
      >
        <div className="flex flex-col gap-4">
          <SegmentedTabs
            size="sm"
            value={editTab}
            onChange={setEditTab}
            options={[
              { value: "address", label: "基本信息与地址" },
              { value: "facts", label: "楼盘资料" },
              { value: "buildings", label: "楼栋与在售房号" },
              ...(editing ? [{ value: "floorplans" as const, label: "户型图维护" }] : []),
              { value: "sandtable", label: "图片建沙盘" }
            ]}
          />

          {editTab === "address" && (
            <div className="grid gap-3 text-xs">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-fg-secondary">
                  <span>
                    项目编码 <span className="text-danger">*</span>
                  </span>
                  <Input
                    className="h-8 text-xs"
                    value={projectForm.projectCode}
                    disabled={Boolean(editing)}
                    onChange={(e) => setProjectForm({ ...projectForm, projectCode: e.target.value })}
                  />
                </label>
                <label className="flex flex-col gap-1 text-fg-secondary">
                  <span>
                    项目名称 <span className="text-danger">*</span>
                  </span>
                  <Input
                    className="h-8 text-xs"
                    value={projectForm.projectName}
                    placeholder="选择小区后可自动带入或手改"
                    onChange={(e) => setProjectForm({ ...projectForm, projectName: e.target.value })}
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-fg-secondary">
                  <span>
                    城市 <span className="text-danger">*</span>
                  </span>
                  <Input
                    className="h-8 text-xs"
                    value={projectForm.city}
                    placeholder="城市"
                    onChange={(e) => setProjectForm({ ...projectForm, city: e.target.value })}
                  />
                </label>
                <label className="flex flex-col gap-1 text-fg-secondary">
                  <span>区域 / 板块</span>
                  <Input
                    className="h-8 text-xs"
                    value={projectForm.district}
                    placeholder="区域板块"
                    onChange={(e) => setProjectForm({ ...projectForm, district: e.target.value })}
                  />
                </label>
              </div>

              <div className="flex flex-col gap-1 text-fg-secondary">
                <span>地图定位</span>
                <ReProjectLocationPicker
                  value={projectForm}
                  config={mapConfig}
                  visible={projectDialogVisible && editTab === "address"}
                  onChange={handleLocationUpdate}
                  onAdoptCommunityName={adoptPickedCommunityName}
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-fg-secondary">
                  <span>项目地址</span>
                  <Input
                    className="h-8 text-xs"
                    value={projectForm.address}
                    onChange={(e) => setProjectForm({ ...projectForm, address: e.target.value })}
                  />
                </label>
                <label className="flex flex-col gap-1 text-fg-secondary">
                  <span>售楼处地址</span>
                  <Input
                    className="h-8 text-xs"
                    value={projectForm.salesOfficeAddress}
                    placeholder="可单独填写售楼处地址"
                    onChange={(e) => setProjectForm({ ...projectForm, salesOfficeAddress: e.target.value })}
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-fg-secondary">
                  <span>合作方式</span>
                  <Select
                    size="sm"
                    value={projectForm.saleMode}
                    onValueChange={(v) => setProjectForm({ ...projectForm, saleMode: v })}
                    options={[
                      { value: "SELF_MANAGED", label: "自营新盘" },
                      { value: "AGENCY", label: "代理/渠道" }
                    ]}
                  />
                </label>
                <label className="flex flex-col gap-1 text-fg-secondary">
                  <span>收款法人主体</span>
                  <Input
                    className="h-8 text-xs"
                    value={projectForm.receivingLegalEntity}
                    placeholder="多法人并账归集主体"
                    onChange={(e) => setProjectForm({ ...projectForm, receivingLegalEntity: e.target.value })}
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-fg-secondary">
                  <span>报备人</span>
                  <Input
                    className="h-8 text-xs"
                    value={extra.filingContactName}
                    placeholder="请输入项目报备对接人姓名"
                    onChange={(e) => setExtra({ ...extra, filingContactName: e.target.value })}
                  />
                </label>
                <label className="flex flex-col gap-1 text-fg-secondary">
                  <span>报备人联系方式</span>
                  <Input
                    className="h-8 text-xs"
                    value={extra.filingContactPhone}
                    placeholder="请输入报备人手机号或电话"
                    onChange={(e) => setExtra({ ...extra, filingContactPhone: e.target.value })}
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {EXTRA_FIELD_LABELS.map(([key, label]) => (
                  <label key={key} className="flex flex-col gap-1 text-fg-secondary">
                    <span>{label}</span>
                    <Input
                      className="h-8 text-xs"
                      value={extra[key]}
                      onChange={(e) => setExtra({ ...extra, [key]: e.target.value })}
                    />
                  </label>
                ))}
                <label className="flex flex-col gap-1 text-fg-secondary">
                  <span>项目销售状态</span>
                  <Select
                    size="sm"
                    value={projectForm.saleStatus}
                    onValueChange={(v) => setProjectForm({ ...projectForm, saleStatus: v })}
                    options={SALE_STATUS_OPTIONS}
                  />
                </label>
              </div>

              <div className="flex flex-col gap-2 text-fg-secondary">
                <span>项目联系人</span>
                {contacts.map((c, i) => (
                  <div key={i} className="flex flex-wrap items-center gap-2">
                    <Input
                      className="h-8 w-[105px] text-xs"
                      value={c.name || ""}
                      placeholder="姓名"
                      onChange={(e) =>
                        setContacts((prev) => prev.map((row, idx) => (idx === i ? { ...row, name: e.target.value } : row)))
                      }
                    />
                    <Input
                      className="h-8 w-[135px] text-xs"
                      value={c.role || ""}
                      placeholder="案场经理等职责"
                      onChange={(e) =>
                        setContacts((prev) => prev.map((row, idx) => (idx === i ? { ...row, role: e.target.value } : row)))
                      }
                    />
                    <Input
                      className="h-8 w-[150px] text-xs"
                      value={c.phone || ""}
                      placeholder="联系方式"
                      onChange={(e) =>
                        setContacts((prev) => prev.map((row, idx) => (idx === i ? { ...row, phone: e.target.value } : row)))
                      }
                    />
                    <label className="inline-flex cursor-pointer items-center gap-1.5 select-none">
                      <input
                        type="checkbox"
                        checked={Boolean(c.internalOnly)}
                        onChange={(e) =>
                          setContacts((prev) =>
                            prev.map((row, idx) => (idx === i ? { ...row, internalOnly: e.target.checked } : row))
                          )
                        }
                        className="h-4 w-4 accent-brand"
                      />
                      <span>仅内部可见</span>
                    </label>
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() => setContacts((prev) => prev.filter((_, idx) => idx !== i))}
                    >
                      移除
                    </Button>
                  </div>
                ))}
                <div>
                  <Button
                    variant="outline"
                    size="xs"
                    onClick={() => setContacts((prev) => [...prev, { name: "", role: "", phone: "", internalOnly: true }])}
                  >
                    添加联系人
                  </Button>
                </div>
              </div>
            </div>
          )}

          {editTab === "facts" && <ReProjectDossier value={dossier} onChange={setDossier} editable mode="facts" />}

          {editTab === "buildings" && (
            <ReProjectDossier
              value={dossier}
              onChange={setDossier}
              rooms={rooms}
              onRoomsChange={setRooms}
              editable
              creating={!editing}
              mode="buildings"
            />
          )}

          {editTab === "floorplans" && editing && (
            <ReProjectFloorPlans projectId={editing.id} projectName={editing.projectName} canEdit={canEditUnit} />
          )}

          {editTab === "sandtable" && (
            <ReSandtable value={model} onChange={setModel} editable buildings={dossier.buildings} />
          )}
        </div>
      </ModalDialog>

      {canIntake && intakeOpen && (
        <InventoryIntake
          key={intakeOwner}
          call={requestIntake}
          canOcr={hasPermission("biz_real_estate:ai")}
          close={() => setIntakeOpen(false)}
          refresh={() => {
            void invalidateReDomain(qc, ["projects"]);
            if (isCityHome) setIntakeRefresh(n => n + 1);
            else void loadProjects();
          }}
          openProject={id => {
            setIntakeOpen(false);
            enterProjectWorkspace(Number(id));
          }}
        />
      )}

      <ReAiProjectMaterialDialog
        open={aiMaterialVisible}
        onOpenChange={setAiMaterialVisible}
        projectId={aiMaterialProjectId}
        projectName={aiMaterialProjectName}
        onApplied={(res) => void handleAiMaterialApplied(res)}
      />

      {/* 选定客户约带看 / 锁房弹窗 */}
      <ModalDialog
        open={actionOppDialogVisible}
        onOpenChange={setActionOppDialogVisible}
        title={actionMode === "HOLD" ? "申请锁房" : "为选定客户约带看"}
        maxWidth="480px"
        footer={
          <>
            <Button variant="outline" onClick={() => setActionOppDialogVisible(false)}>
              取消
            </Button>
            <Button variant="primary" onClick={() => void confirmUnitCustomerAction()}>
              确认提交
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-xs">
          <div>
            <span className="text-fg-muted">房源：</span>
            <strong className="text-fg">
              {selectedProject?.projectName} {actionTargetUnit?.unitLabel}
            </strong>
            （{formatExactMoney(actionTargetUnit?.totalPrice)}）
          </div>
          <label className="flex flex-col gap-1 text-fg-secondary">
            <span>
              客户家庭 <span className="text-danger">*</span>
            </span>
            <Select
              size="sm"
              value={actionOppId ? String(actionOppId) : "__NONE__"}
              placeholder="选择购房家庭"
              onValueChange={(v) => setActionOppId(v === "__NONE__" ? undefined : Number(v))}
              options={[
                { value: "__NONE__", label: "请选择购房家庭", disabled: true },
                ...opportunities.map((o) => ({
                  value: String(o.id),
                  label: `${o.title} (${o.opportunityCode})`
                }))
              ]}
            />
          </label>
          {actionMode === "VISIT" && (
            <label className="flex flex-col gap-1 text-fg-secondary">
              <span>带看时间</span>
              <Input
                type="datetime-local"
                className="h-8 text-xs"
                value={actionVisitTime}
                onChange={(e) => setActionVisitTime(e.target.value)}
              />
            </label>
          )}
        </div>
      </ModalDialog>

      {/* Excel / CSV 批量导入销控抽屉 */}
      <WorkspaceDrawer
        open={importDrawerVisible}
        onOpenChange={setImportDrawerVisible}
        title="Excel / CSV 批量导入房源销控（两段式差异预检）"
        width="760px"
      >
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="xs" onClick={downloadImportTemplate}>
                下载标准 CSV 模板
              </Button>
              <input
                ref={csvFileInputRef}
                type="file"
                accept=".csv,.tsv,.txt"
                hidden
                onChange={handleCsvFileChange}
              />
              <Button variant="soft" size="xs" onClick={() => csvFileInputRef.current?.click()}>
                <Upload className="h-3.5 w-3.5" />
                上传 CSV 文件
              </Button>
            </div>
            <span className="text-xs text-fg-muted">也可直接从 Excel 选中多行复制粘贴到下方文本框</span>
          </div>

          <Textarea
            rows={7}
            value={rawTableText}
            placeholder="粘贴 Excel 表格或 CSV：楼栋,单元,楼层,房号,户型,面积,总价(元),备案价(元),状态"
            onChange={(e) => {
              setRawTableText(e.target.value);
              parseImportText(e.target.value);
            }}
          />

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => parseImportText(rawTableText)}>
              解析表格
            </Button>
            <Button
              variant="soft"
              size="sm"
              disabled={!parsedImportRows.length}
              loading={importingUnits}
              onClick={() => void runImportPreview()}
            >
              执行服务端差异预检（{parsedImportRows.length} 套）
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={!previewSummary}
              loading={importingUnits}
              onClick={() => void commitImportPublish()}
            >
              确认发布入库
            </Button>
          </div>

          {importParseErrors.length > 0 && (
            <InlineAlert tone="danger" title="解析错误">
              {importParseErrors.map((err, idx) => (
                <div key={idx}>{err}</div>
              ))}
            </InlineAlert>
          )}

          {previewSummary && (
            <InlineAlert
              tone="success"
              title={`差异预检完成：新增 ${previewSummary.addedCount ?? 0} 套，更新 ${
                previewSummary.updatedCount ?? 0
              } 套，无变化 ${previewSummary.unchangedCount ?? 0} 套`}
            />
          )}

          {parsedImportRows.length > 0 && (
            <div className="max-h-[280px] overflow-auto rounded-lg border border-line">
              <table className="w-full border-collapse text-xs">
                <thead className="sticky top-0 bg-surface-subtle">
                  <tr className="border-b border-line text-left text-fg-secondary">
                    <th className="px-2 py-1.5 font-medium">楼栋</th>
                    <th className="px-2 py-1.5 font-medium">房号</th>
                    <th className="px-2 py-1.5 font-medium">户型</th>
                    <th className="px-2 py-1.5 font-medium">面积</th>
                    <th className="px-2 py-1.5 font-medium">总价(元)</th>
                    <th className="px-2 py-1.5 font-medium">状态</th>
                  </tr>
                </thead>
                <tbody>
                  {parsedImportRows.map((row, idx) => (
                    <tr key={idx} className="border-t border-line-subtle">
                      <td className="px-2 py-1.5">{row.buildingCode}</td>
                      <td className="px-2 py-1.5">{row.roomNo}</td>
                      <td className="px-2 py-1.5">{row.layoutText || "-"}</td>
                      <td className="px-2 py-1.5">{row.areaSqm ?? "-"}</td>
                      <td className="px-2 py-1.5 tabular-nums">{formatExactMoney(row.totalPrice)}</td>
                      <td className="px-2 py-1.5">{row.unitStatus ? unitStatusText(row.unitStatus) : "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </WorkspaceDrawer>

      {/* 分层口径新增弹窗 */}
      <ModalDialog
        open={layerDialogVisible}
        onOpenChange={setLayerDialogVisible}
        title="新增交付 / 装修 / 产权分层口径"
        maxWidth="540px"
        footer={
          <>
            <Button variant="outline" onClick={() => setLayerDialogVisible(false)}>
              取消
            </Button>
            <Button variant="primary" onClick={() => void submitInfoLayer()}>
              保存口径
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-xs">
          <label className="flex flex-col gap-1 text-fg-secondary">
            <span>适用层级</span>
            <Select
              size="sm"
              value={layerForm.scopeLevel}
              onValueChange={(v) => setLayerForm({ ...layerForm, scopeLevel: v })}
              options={[
                { value: "PROJECT", label: "项目级" },
                { value: "PHASE", label: "期区级" },
                { value: "BUILDING", label: "楼栋级" },
                { value: "UNIT", label: "房号级" }
              ]}
            />
          </label>
          {layerForm.scopeLevel !== "PROJECT" && (
            <label className="flex flex-col gap-1 text-fg-secondary">
              <span>适用对象</span>
              <input
                list={scopeChoiceListId}
                value={layerForm.scopeRefCode}
                placeholder="选择已录入对象，或填写分期或楼栋编号"
                onChange={(e) => setLayerForm({ ...layerForm, scopeRefCode: e.target.value })}
                className="h-8 rounded-lg border border-line bg-surface px-2.5 text-xs text-fg focus:border-brand focus:outline-none"
              />
              <datalist id={scopeChoiceListId}>
                {scopeChoices.map((code) => (
                  <option key={code} value={code} />
                ))}
              </datalist>
            </label>
          )}
          <label className="flex flex-col gap-1 text-fg-secondary">
            <span>口径类别</span>
            <Select
              size="sm"
              value={layerForm.infoCategory}
              onValueChange={(v) => setLayerForm({ ...layerForm, infoCategory: v })}
              options={[
                { value: "DELIVERY", label: "交付周期与状态" },
                { value: "DECORATION", label: "装修标准" },
                { value: "PROPERTY_RIGHT", label: "产权与土地性质" }
              ]}
            />
          </label>
          {layerForm.infoCategory === "DELIVERY" && (
            <>
              <label className="flex flex-col gap-1 text-fg-secondary">
                <span>交付状态</span>
                <Input
                  className="h-8 text-xs"
                  value={layerForm.deliveryStatus}
                  onChange={(e) => setLayerForm({ ...layerForm, deliveryStatus: e.target.value })}
                />
              </label>
              <div className="grid grid-cols-3 gap-2">
                <label className="flex flex-col gap-1 text-fg-secondary">
                  <span>预计交付日</span>
                  <Input
                    type="date"
                    className="h-8 text-xs"
                    value={layerForm.expectedDeliveryDate}
                    onChange={(e) => setLayerForm({ ...layerForm, expectedDeliveryDate: e.target.value })}
                  />
                </label>
                <label className="flex flex-col gap-1 text-fg-secondary">
                  <span>合同交付日</span>
                  <Input
                    type="date"
                    className="h-8 text-xs"
                    value={layerForm.contractDeliveryDate}
                    onChange={(e) => setLayerForm({ ...layerForm, contractDeliveryDate: e.target.value })}
                  />
                </label>
                <label className="flex flex-col gap-1 text-fg-secondary">
                  <span>实际交付日</span>
                  <Input
                    type="date"
                    className="h-8 text-xs"
                    value={layerForm.actualDeliveryDate}
                    onChange={(e) => setLayerForm({ ...layerForm, actualDeliveryDate: e.target.value })}
                  />
                </label>
              </div>
            </>
          )}
          {layerForm.infoCategory === "DECORATION" && (
            <>
              <label className="flex flex-col gap-1 text-fg-secondary">
                <span>装修类型</span>
                <Input
                  className="h-8 text-xs"
                  value={layerForm.decorationType}
                  onChange={(e) => setLayerForm({ ...layerForm, decorationType: e.target.value })}
                />
              </label>
              <label className="flex flex-col gap-1 text-fg-secondary">
                <span>交付清单</span>
                <Textarea
                  rows={3}
                  value={layerForm.decorationChecklistJson}
                  onChange={(e) => setLayerForm({ ...layerForm, decorationChecklistJson: e.target.value })}
                />
              </label>
            </>
          )}
          {layerForm.infoCategory === "PROPERTY_RIGHT" && (
            <>
              <label className="flex flex-col gap-1 text-fg-secondary">
                <span>产权性质</span>
                <Input
                  className="h-8 text-xs"
                  value={layerForm.rightNature}
                  onChange={(e) => setLayerForm({ ...layerForm, rightNature: e.target.value })}
                />
              </label>
              <label className="flex flex-col gap-1 text-fg-secondary">
                <span>产权凭证</span>
                <Input
                  className="h-8 text-xs"
                  value={layerForm.certNo}
                  onChange={(e) => setLayerForm({ ...layerForm, certNo: e.target.value })}
                />
              </label>
            </>
          )}
          <div className="flex items-center gap-4 text-fg-secondary">
            <span>核对情况：</span>
            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="radio"
                name="layerVerify"
                checked={layerForm.verifyStatus === "PENDING_VERIFY"}
                onChange={() => setLayerForm({ ...layerForm, verifyStatus: "PENDING_VERIFY" })}
              />
              <span>待核</span>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="radio"
                name="layerVerify"
                checked={layerForm.verifyStatus === "VERIFIED"}
                onChange={() => setLayerForm({ ...layerForm, verifyStatus: "VERIFIED" })}
              />
              <span>已核对文件</span>
            </label>
          </div>
          <label className="flex flex-col gap-1 text-fg-secondary">
            <span>来源说明</span>
            <Input
              className="h-8 text-xs"
              value={layerForm.sourceRef}
              placeholder="如：预售证公示文件"
              onChange={(e) => setLayerForm({ ...layerForm, sourceRef: e.target.value })}
            />
          </label>
        </div>
      </ModalDialog>

      {entry && (
        <ReProjectInventoryEntry
          key={`${entry.project.id}-${entry.kind}`}
          project={entry.project}
          kind={entry.kind}
          building={entry.building}
          roomBuildings={entry.project.id === selectedProject?.id ? buildingOptions : []}
          onClose={() => setEntry(undefined)}
          onBuildingSaved={buildingSaved}
          onRoomSaved={(room) => void roomSaved(room)}
        />
      )}

      {/* 核验房态弹窗 */}
      <ModalDialog
        open={verificationOpen}
        onOpenChange={setVerificationOpen}
        title="核验房态"
        maxWidth="460px"
        footer={
          <>
            <Button variant="outline" onClick={() => setVerificationOpen(false)}>
              取消
            </Button>
            <Button
              variant="primary"
              loading={verifying}
              disabled={!verificationStatus || !verificationEvidence.trim()}
              onClick={() => void submitVerification()}
            >
              提交核验
            </Button>
          </>
        }
      >
        {verificationUnit && (
          <form onSubmit={(e) => void submitVerification(e)} className="flex flex-col gap-3 text-xs">
            <p className="m-0 font-semibold text-fg">
              {selectedProject?.projectName} · {verificationUnit.unitLabel}
            </p>
            {verificationUnit.externalConflictFlag && (
              <p className="m-0 text-danger">{verificationUnit.conflictNote}</p>
            )}
            <div className="flex flex-col gap-1.5">
              <span className="font-medium text-fg-secondary">案场核实的房态</span>
              <div className="flex flex-wrap gap-3">
                {roomVerificationChoices(verificationUnit.unitStatus).map((st) => (
                  <label key={st} className="inline-flex cursor-pointer items-center gap-1.5">
                    <input
                      type="radio"
                      name="verifyStatus"
                      checked={verificationStatus === st}
                      onChange={() => setVerificationStatus(st)}
                    />
                    <span>{unitStatusText(st)}</span>
                  </label>
                ))}
              </div>
            </div>
            <label className="flex flex-col gap-1 text-fg-secondary">
              <span>书面回执或核验依据</span>
              <Textarea
                rows={3}
                maxLength={500}
                value={verificationEvidence}
                placeholder="填写销控单号、接收时间及确认内容"
                onChange={(e) => setVerificationEvidence(e.target.value)}
              />
            </label>
          </form>
        )}
      </ModalDialog>

      {/* 房源销控卡片（Unit Inspector） */}
      <ModalDialog
        open={unitInspectorVisible}
        onOpenChange={setUnitInspectorVisible}
        title={`房源销控卡片 · ${inspectedUnit?.unitLabel || ""}`}
        maxWidth="620px"
      >
        {inspectedUnit && (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-border bg-brand-soft/60 px-4 py-3.5">
              <div>
                <div className="mb-1.5 flex items-center gap-2 text-[15px] font-semibold text-fg">
                  <strong>
                    {selectedProject?.projectName} · {inspectedUnit.buildingCode}栋 {inspectedUnit.unitLabel}
                  </strong>
                  <StatusBadge tone={inspectedUnitStatusTone}>
                    {unitStatusText(visibleStatus(inspectedUnit))}
                  </StatusBadge>
                </div>
                <div className="flex flex-wrap gap-1.5 text-xs text-fg-secondary">
                  <span>户型：{inspectedUnit.layoutText || "未填"}</span>
                  <span>·</span>
                  <span>建面：{inspectedUnit.areaSqm ? `${inspectedUnit.areaSqm}㎡` : "未填"}</span>
                  {inspectedUnit.floorNo ? (
                    <>
                      <span>·</span>
                      <span>{inspectedUnit.floorNo}层</span>
                    </>
                  ) : null}
                  {inspectedUnit.orientation ? (
                    <>
                      <span>·</span>
                      <span>{inspectedUnit.orientation}</span>
                    </>
                  ) : null}
                </div>
              </div>
              <div className="text-right">
                <div className="text-lg font-bold text-brand-text">
                  {inventoryPrice(inspectedUnit)}
                </div>
                <div className="text-xs text-fg-muted">
                  {inspectedUnitPrice && <span>约 ¥{inspectedUnitPrice.toLocaleString()}/㎡</span>}
                  {inspectedUnit.filedPrice && (
                    <span> · 备案价 {formatExactMoney(inspectedUnit.filedPrice)}</span>
                  )}
                </div>
              </div>
            </div>

            <div className="overflow-hidden rounded-lg border border-line">
              <button
                type="button"
                onClick={() => setInspectorExtraOpen((v) => !v)}
                className="flex w-full items-center justify-between bg-surface-subtle px-3.5 py-2.5 text-left text-[13px] font-semibold text-fg-secondary hover:bg-surface-hover cursor-pointer"
              >
                <span>更多建筑实测、交付约定与产权档案（按需展开）</span>
                <ChevronDown
                  className={`h-4 w-4 transition-transform ${inspectorExtraOpen ? "rotate-180" : ""}`}
                />
              </button>
              {inspectorExtraOpen && (
                <div className="border-t border-line-subtle p-3 text-xs">
                  <div className="mb-2.5 grid grid-cols-2 gap-2 rounded-md bg-surface-subtle p-2.5">
                    {measurementFields.map((f) => (
                      <div key={f.key}>
                        <span className="text-fg-muted">{f.label}：</span>
                        <strong className="text-fg">{inspectedUnit.measurements?.[f.key] ?? "待核"}</strong>
                      </div>
                    ))}
                  </div>
                  {roomInfoError ? (
                    <p role="alert" className="my-1.5 text-danger">
                      {roomInfoError}{" "}
                      <Button variant="link" size="xs" onClick={() => void openUnitInspector(inspectedUnit)}>
                        重试
                      </Button>
                    </p>
                  ) : roomInfo ? (
                    <div className="grid grid-cols-2 gap-2 rounded-md bg-surface-subtle p-2.5">
                      {roomDossierRows(selectedProject?.dossier, roomInfo).map((item) => (
                        <div key={item.label}>
                          <span className="text-fg-muted">{item.label}：</span>
                          <strong className="text-fg">{item.value}</strong>
                          {item.source && <small className="ml-1 text-fg-muted">{item.source}</small>}
                        </div>
                      ))}
                      {(selectedProject?.contacts || []).map((c, idx) => (
                        <div key={`${c.role}-${c.name}-${idx}`}>
                          <span className="text-fg-muted">{c.role || "项目联系"}：</span>
                          <strong className="text-fg">
                            {c.name} {c.phone}
                          </strong>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="sb-delayed-loading my-1.5 text-fg-muted">正在读取交付资料…</p>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-line-subtle pt-3">
              <div className="flex flex-wrap items-center gap-2">
                {canEditUnit && (
                  <Button variant="outline" size="xs" onClick={() => openEditUnitDialog(inspectedUnit)}>
                    编辑房源
                  </Button>
                )}
                {canEditUnit && ["CONFLICT", "TO_VERIFY"].includes(visibleStatus(inspectedUnit)) && (
                  <Button variant="soft" size="xs" onClick={() => openVerification(inspectedUnit)}>
                    核验房态
                  </Button>
                )}
                {canEditUnit &&
                  (saleableRoom(inspectedUnit, selectedProject || undefined) ||
                    inspectedUnit.unitStatus === "OFF_SHELF") && (
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() => {
                        setUnitInspectorVisible(false);
                        handleToggleOffShelf(inspectedUnit);
                      }}
                    >
                      {inspectedUnit.unitStatus === "OFF_SHELF" ? "恢复开售" : "停售下架"}
                    </Button>
                  )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="soft" size="xs" onClick={() => openQuoteSheet(inspectedUnit)}>
                  算价报价单
                </Button>
                {saleableRoom(inspectedUnit, selectedProject || undefined) && (
                  <Button variant="outline" size="xs" onClick={() => triggerUnitVisitDirect(inspectedUnit)}>
                    约带看
                  </Button>
                )}
                {canTrade && saleableRoom(inspectedUnit, selectedProject || undefined) && (
                  <>
                    <Button
                      variant="outline"
                      size="xs"
                      onClick={() => {
                        setUnitInspectorVisible(false);
                        void triggerUnitCustomerAction(inspectedUnit, "HOLD");
                      }}
                    >
                      申请锁房
                    </Button>
                    <Button variant="primary" size="xs" onClick={() => triggerUnitQuote(inspectedUnit)}>
                      发起认购
                    </Button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </ModalDialog>

      {/* 编辑单套房源弹窗 */}
      <ModalDialog
        open={editUnitVisible}
        onOpenChange={setEditUnitVisible}
        title={`编辑房源 · ${editUnitTarget?.unitLabel || ""}`}
        maxWidth="720px"
        footer={
          <>
            <Button variant="outline" disabled={editUnitSaving} onClick={() => setEditUnitVisible(false)}>
              取消
            </Button>
            <Button variant="primary" loading={editUnitSaving} onClick={() => void submitEditUnit()}>
              保存房源修改
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3.5">
          <InlineAlert
            tone="info"
            title={`所属项目：${selectedProject?.projectName || ""} · 房源 ${
              editUnitTarget?.unitLabel || ""
            }（楼栋/单元/房号为唯一键保持不变，其余全部参数与实测面积均可编辑）`}
          />
          <form onSubmit={(e) => void submitEditUnit(e)}>
            <ReRoomFields
              value={editUnitForm}
              onChange={(next) => setEditUnitForm((prev) => ({ ...prev, ...next }))}
              buildings={buildingOptions}
              lockIdentity
            />
            <div className="mt-3.5 grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
              <label className="flex flex-col gap-1 text-fg-secondary">
                <span>备案价（元，可选）</span>
                <Input
                  type="number"
                  min={0.01}
                  step="0.01"
                  className="h-8 text-xs"
                  placeholder="填写政府备案价"
                  value={editUnitForm.filedPrice ?? ""}
                  onChange={(e) =>
                    setEditUnitForm((prev) => ({
                      ...prev,
                      filedPrice: e.target.value === "" ? undefined : Number(e.target.value)
                    }))
                  }
                />
              </label>
            </div>
            <button type="submit" hidden />
          </form>
        </div>
      </ModalDialog>

      {/* 原因输入弹窗（停售恢复 / 标记冲突） */}
      <ModalDialog
        open={Boolean(promptState)}
        onOpenChange={(v) => {
          if (!v && !promptBusy) setPromptState(null);
        }}
        title={promptState?.title || ""}
        maxWidth="440px"
        footer={
          <>
            <Button variant="outline" disabled={promptBusy} onClick={() => setPromptState(null)}>
              取消
            </Button>
            <Button variant="primary" loading={promptBusy} onClick={() => void submitPromptAction()}>
              确认
            </Button>
          </>
        }
      >
        {promptState && (
          <div className="flex flex-col gap-2.5 text-xs">
            <p className="m-0 text-fg-secondary">{promptState.message}</p>
            <Input
              value={promptState.value}
              placeholder={promptState.placeholder}
              onChange={(e) => setPromptState({ ...promptState, value: e.target.value })}
            />
          </div>
        )}
      </ModalDialog>

      {selectedProject && (
        <ReBatchGenerateUnitsDialog
          open={batchGenVisible}
          onOpenChange={setBatchGenVisible}
          projectId={selectedProject.id}
          projectName={selectedProject.projectName}
          buildings={buildingOptions}
          defaultBuilding={buildingFilter}
          onGenerated={() => void loadSelectedProjectDetails()}
        />
      )}

      <ReQuoteSheetDialog
        open={quoteSheetVisible}
        onOpenChange={setQuoteSheetVisible}
        project={selectedProject}
        unit={quoteSheetUnit}
      />

      <PublicCatalogImportDialog
        open={catalogOpen}
        onClose={() => setCatalogOpen(false)}
        onImported={() => {
          void loadProjects();
        }}
      />
    </section>
  );
}

export default ProjectsSection;
