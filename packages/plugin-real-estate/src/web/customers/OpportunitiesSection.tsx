import { advisorTextAvailable } from "../workbench/advisorMemoApi";
import { SalesBriefCard } from "./SalesBriefCard";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { ChevronDown, ChevronRight } from "lucide-react";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  EmptyState,
  InlineAlert,
  Input,
  ModalDialog,
  SegmentedTabs,
  Select,
  StatusBadge,
  SurfaceCard,
  Switch,
  Textarea,
  WorkspaceDrawer,
  gateOpen,
  cn
} from "@saas-basics/ui";
import {
  RE_QUERY_KEYS,
  invalidateReDomain,
  prefetchOpportunityDetail,
  type ReOpportunitiesPagedCache
} from "../reQueryCache";
import {
  acceptReAssignment,
  addReFamilyMember,
  addReFollowUp,
  addRePreference,
  anonymizeReMember,
  assignReOpportunity,
  claimRePoolOpportunity,
  confirmReAiRecapDraft,
  countPoolDemands,
  createDemandPool,
  createReOpportunity,
  dropReOpportunityToPool,
  findReDedupCandidates,
  generateReAiRecapDraft,
  getReOpportunityDetail,
  getReOpportunityTimeline,
  listDemandPools,
  listReAutoRecommendations,
  listReContributions,
  listReMergeHistories,
  listReOpportunities,
  listReOpportunitiesPaged,
  listRePendingAssignments,
  listRePoolOpportunities,
  listReProjects,
  listReTeamUsers,
  mergeReCustomers,
  rejectReAssignment,
  revealReMemberPhone,
  unmergeReHistory,
  updateReOpportunity,
  updateReVisibility,
  type ReAiLeadExtractResult,
  type ReAiRecapDraft,
  type ReDedupCandidate,
  type ReOpportunityCreateInput,
  type ReOpportunityDetail,
  type ReOpportunitySummary,
  type ReOpportunityTimelineEvent,
  type RePoolCard,
  type ReTeamUser
} from "../../api";
import { getEstatePage } from "../../navigation";
import { isOpportunityNotFoundError, useRePaneRoute } from "../RePaneRouteContext";
import { demandHandover, type PoolChoice } from "../../../../../shared/real-estate/crm";
import {
  entrySubmissionKey,
  originChannels,
  originLabel,
  type CandidateProject
} from "../../../../../shared/real-estate/opportunity-entry";
import { readRecapFields } from "../../../../../shared/real-estate/recap";
import {
  CustomerDealCopilotDrawer,
  CustomerProposalDialog,
  CustomerSituationPane,
  formatEnumLabel,
  PromptModal,
  ReMoneyInput,
  ReTablePager,
  StarRating,
  useCustomerAuth
} from "./_shared";
import { ReAiLeadExtractDialog } from "./ReAiLeadExtractDialog";
import { ReBatchHandoverDialog } from "./ReBatchHandoverDialog";
import { ReCustomerCommPanel } from "./ReCustomerCommPanel";
import { ReCustomerFullJourneyAiCard } from "./ReCustomerFullJourneyAiCard";
import { ReCustomerImportDialog } from "./ReCustomerImportDialog";
import { ReFollowUpHistory } from "./ReFollowUpHistory";
import { ReProjectFilingDialog } from "./ReProjectFilingDialog";
import { ReVisitRecordingPanel } from "./ReVisitRecordingPanel";
import { useTradeGovernanceStore } from "../trade-governance/_shared";
import { useWorkbenchDataStore } from "../workbench/_workbenchHelpers";

export interface OpportunitiesSectionProps {
  initialSubView?: "list" | "pool";
  workPageHandle?: string;
  onGoMatch?: (oppId: number) => void;
  onScheduleVisit?: (oppId: number) => void;
  onGoTrade?: (oppId: number) => void;
  onSelectOpportunity?: (oppId: number) => void;
}

type DetailTab = "deal" | "profile" | "timeline" | "workphone" | "members" | "followups" | "dedup" | "situation";
type ResourceTab = "ALL" | "COMPANY" | "SELF" | "OVERDUE";
type TimelineFilter = "ALL" | "VISIT" | "FOLLOWUP" | "DISPATCH" | "ORDER";

const STAGE_OPTIONS = [
  { label: "新建待联系", value: "NEW" },
  { label: "已建联沟通", value: "CONTACTED" },
  { label: "带看中", value: "VISITING" },
  { label: "锁房/认购意向", value: "INTENT" },
  { label: "已认购", value: "SUBSCRIBED" },
  { label: "已签约", value: "SIGNED" },
  { label: "暂缓", value: "PAUSED" }
];

const FOLLOWUP_STAGE_OPTIONS = [
  { label: "新建待联系", value: "NEW" },
  { label: "已联系", value: "CONTACTED" },
  { label: "带看中", value: "VISITING" },
  { label: "洽谈中", value: "NEGOTIATING" },
  { label: "暂缓", value: "DEFERRED" },
  { label: "已结束", value: "LOST" }
];

const MEMBER_ROLE_OPTIONS = [
  { label: "主出资人", value: "PAYER" },
  { label: "决策人", value: "DECIDER" },
  { label: "同住长辈", value: "RESIDENT" },
  { label: "共同买受人", value: "CO_BUYER" }
];

const DROP_REASON_PRESETS = ["客户暂缓购置", "预算/区域不符", "多次未接通", "主动释放公海"];
const PRODUCT_TYPES = ["住宅", "公寓", "别墅", "商铺", "写字楼", "车位", "储藏室"];
const STAGE_STEPS = ["新建客", "跟进中", "已带看", "锁房报价", "认购签约"];

function stageLabel(stage?: string): string {
  return (
    STAGE_OPTIONS.find((s) => s.value === stage)?.label ||
    FOLLOWUP_STAGE_OPTIONS.find((s) => s.value === stage)?.label ||
    stage ||
    "-"
  );
}

function stageTone(stage?: string): "primary" | "success" | "warning" | "neutral" | "danger" {
  switch (stage) {
    case "DEAL":
    case "SIGNED":
    case "SUBSCRIBED":
      return "success";
    case "NEGOTIATING":
    case "QUOTED":
      return "warning";
    case "LOST":
      return "neutral";
    default:
      return "primary";
  }
}

function timelineTone(t?: string): "primary" | "success" | "warning" | "danger" | "neutral" {
  if (t === "success" || t === "warning" || t === "danger") return t;
  if (t === "info") return "neutral";
  return "primary";
}

function requirementLevelLabel(level?: string): string {
  switch (level) {
    case "REQUIRED":
      return "必须满足";
    case "PREFERRED":
      return "优先考虑";
    case "EXCLUDED":
      return "明确排除";
    default:
      return level || "-";
  }
}

function isCompanyResource(row: ReOpportunitySummary): boolean {
  const st = (row.sourceType || "").toUpperCase();
  const ch = (row.originChannel || "").toUpperCase();
  const orig = row.originalSource || "";
  return (
    st === "COMPANY_ASSIGNED" ||
    st.startsWith("COMPANY") ||
    st === "MARKETING_LEAD" ||
    ch === "COMPANY_ASSIGNED" ||
    orig.includes("公司") ||
    orig.includes("派单")
  );
}

function isRowOverdue(row: ReOpportunitySummary): boolean {
  if (!row.nextActionDueAt) return false;
  if (["DEAL", "LOST"].includes(row.stage)) return false;
  const due = new Date(row.nextActionDueAt.replace(" ", "T")).getTime();
  return !Number.isNaN(due) && due < Date.now();
}

function formatCompactBudget(min?: number, max?: number): string {
  const fmt = (v: number) => {
    if (v >= 10000) {
      const wan = v / 10000;
      return `${Number.isInteger(wan) ? wan : wan.toFixed(1)}万`;
    }
    return `¥${v.toLocaleString("zh-CN")}`;
  };
  if (min != null && max != null) return `${fmt(min)} ~ ${fmt(max)}`;
  if (min != null) return `${fmt(min)}起`;
  if (max != null) return `${fmt(max)}以内`;
  return "待确认";
}

function formatShortTime(ts?: string): string {
  if (!ts) return "-";
  const cleaned = ts.replace("T", " ").trim();
  return cleaned.length >= 16 ? cleaned.slice(5, 16) : cleaned;
}

function displayOwnerName(name?: string): string {
  if (!name) return "-";
  return name.toLowerCase() === "admin" ? "平台管理员" : name;
}

function resourceChannelSubtext(row: ReOpportunitySummary): string {
  if (row.originalSource && row.originalSource !== "UNKNOWN" && row.originalSource !== row.originChannel) {
    return formatEnumLabel(row.originalSource);
  }
  return formatEnumLabel(originLabel(row.originChannel));
}

function acquisitionBadge(row: { sourceType?: string }): { label: string; tone: "warning" | "neutral" } | null {
  const st = (row.sourceType || "").toUpperCase();
  if (st === "POOL_CLAIMED") return { label: "公海抢入", tone: "warning" };
  if (st === "COLLEAGUE_TRANSFER") return { label: "同事转交", tone: "neutral" };
  return null;
}

function isPoolCardCompany(row: RePoolCard): boolean {
  const ch = (row.originChannel || "").toUpperCase();
  const orig = row.originalSource || "";
  return ch.startsWith("COMPANY") || orig.includes("公司") || orig.includes("派单");
}

function formatLocalIsoDateTime(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function toApiDateTime(dt: string): string | undefined {
  if (!dt) return undefined;
  return dt.length === 16 ? `${dt}:00` : dt;
}

export function OpportunitiesSection({
  initialSubView,
  workPageHandle,
  onGoMatch,
  onScheduleVisit,
  onGoTrade,
  onSelectOpportunity
}: OpportunitiesSectionProps) {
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
  const auth = useCustomerAuth();

  // 解析工作页路由句柄（隔离 KeepAlive 隐藏页签，只接受属于客户机会域的 recordId，绝不误读项目/合同等其他页面 ID）
  const { domain, page, handle, recordId, pageLabel } = useMemo(() => {
    const pathname = paneRoute ? paneRoute.pathname : rawLocation.pathname;
    const match = /^\/apps\/real_estate\/([^/]+)\/([^/]+)(?:\/(\d+))?/.exec(pathname);
    const urlDomain = match?.[1] || (paneRoute ? paneRoute.domain : params.domain) || "";
    const urlPage = match?.[2] || (paneRoute ? paneRoute.page : params.page) || "";
    let d = urlDomain;
    let p = urlPage;
    if (workPageHandle) {
      const [wd, wp] = workPageHandle.split("/");
      d = wd || d;
      p = wp || p;
    }
    const h = d && p ? `${d}/${p}` : "";
    const urlHandle = urlDomain && urlPage ? `${urlDomain}/${urlPage}` : "";
    const isOppRecordRoute =
      (!workPageHandle || urlHandle === workPageHandle) &&
      (urlDomain === "customers" || urlHandle === "visits/followups") &&
      !["customers/assignments", "customers/dispatch", "customers/pool"].includes(urlHandle);
    const rawRec = isOppRecordRoute
      ? Number(paneRoute ? paneRoute.recordId : params.recordId || match?.[3])
      : 0;
    const rec = Number.isSafeInteger(rawRec) && rawRec > 0 ? rawRec : undefined;
    const lbl = d && p ? getEstatePage(d, p)?.label || "" : "";
    return { domain: d, page: p, handle: h, recordId: rec, pageLabel: lbl };
  }, [paneRoute, rawLocation.pathname, params.domain, params.page, params.recordId, workPageHandle]);

  const detailDefault: DetailTab = useMemo(() => {
    if (page === "families") return "members";
    if (page === "dedup") return "dedup";
    if (page === "needs") return "situation";
    if (handle.startsWith("visits/")) return "followups";
    return "deal";
  }, [page, handle]);

  const [subView, setSubView] = useState<"list" | "pool">(
    initialSubView ?? (page === "pool" ? "pool" : "list")
  );
  const [selectedOpportunityId, setSelectedOpportunityId] = useState<number | undefined>();

  useEffect(() => {
    if (initialSubView) {
      setSubView(initialSubView);
    } else if (handle) {
      setSubView(page === "pool" ? "pool" : "list");
    }
  }, [handle, page, initialSubView]);

  const qc = useQueryClient();
  const cachedOpps = qc.getQueryData<ReOpportunitiesPagedCache>(RE_QUERY_KEYS.opportunitiesDefault());

  // 列表与公海状态
  const [loading, setLoading] = useState(!cachedOpps);
  const [saving, setSaving] = useState(false);
  const [oppError, setOppError] = useState("");
  const [keyword, setKeyword] = useState("");
  const [stageFilter, setStageFilter] = useState("");
  const [resourceTab, setResourceTab] = useState<ResourceTab>("ALL");

  const [rows, setRows] = useState<ReOpportunitySummary[]>(() => cachedOpps?.items ?? []);
  const [oppPage, setOppPage] = useState(1);
  const [oppSize, setOppSize] = useState(20);
  const [oppTotal, setOppTotal] = useState(() => cachedOpps?.total ?? cachedOpps?.items?.length ?? 0);
  const [oppCounts, setOppCounts] = useState(() => ({
    all: cachedOpps?.allCount ?? cachedOpps?.items?.length ?? 0,
    company: cachedOpps?.companyCount ?? 0,
    self: cachedOpps?.selfCount ?? 0,
    overdue: cachedOpps?.overdueCount ?? 0
  }));

  const [poolRows, setPoolRows] = useState<RePoolCard[]>([]);
  const [poolPage, setPoolPage] = useState(1);
  const [poolSize, setPoolSize] = useState(20);
  const [poolTotal, setPoolTotal] = useState(0);
  const [claimingId, setClaimingId] = useState<number | null>(null);
  const [pendingAssignments, setPendingAssignments] = useState<any[]>([]);
  const [newPoolName, setNewPoolName] = useState("");

  // 团队成员
  const [teamChoices, setTeamChoices] = useState<ReTeamUser[]>([]);

  // 详情工作台抽屉状态
  const [detailVisible, setDetailVisible] = useState(false);
  const [detailTab, setDetailTab] = useState<DetailTab>("profile");
  const [detail, setDetail] = useState<ReOpportunityDetail | null>(null);
  const [detailRevision, setDetailRevision] = useState(0);
  const [detailContributions, setDetailContributions] = useState<any[]>([]);
  const [mergeHistories, setMergeHistories] = useState<any[]>([]);
  const [latestRecommendation, setLatestRecommendation] = useState<any>();
  const [revealedPhones, setRevealedPhones] = useState<Record<number, string>>({});
  const detailSequenceRef = useRef(0);

  // 时间轴
  const [timelineLoading, setTimelineLoading] = useState(false);
  const [timelineEvents, setTimelineEvents] = useState<ReOpportunityTimelineEvent[]>([]);
  const [timelineFilter, setTimelineFilter] = useState<TimelineFilter>("ALL");
  const [recordingExpanded, setRecordingExpanded] = useState(false);

  // 编辑档案表单
  const [editForm, setEditForm] = useState({
    title: "",
    purpose: "",
    paymentMethod: "",
    budgetMin: undefined as number | undefined,
    budgetMax: undefined as number | undefined,
    intentLevel: 3,
    stage: "NEW",
    oldHomeSaleDependent: false,
    oldHomeNotes: "",
    nextAction: ""
  });

  // 补充成员 & 诉求
  const [newMemberForm, setNewMemberForm] = useState({
    salutation: "",
    mobile: "",
    roles: [] as string[],
    preferredChannel: "",
    contactWindow: "",
    dndEnabled: false,
    contactConsent: false
  });
  const [newPrefForm, setNewPrefForm] = useState({
    proposerLabel: "全家共同",
    isJointRequirement: true,
    category: "LAYOUT",
    requirementLevel: "REQUIRED",
    sourceKind: "DIRECT_QUOTE",
    content: ""
  });

  // 查重与合并
  const [dedupMobileInput, setDedupMobileInput] = useState("");
  const [dedupSearchResults, setDedupSearchResults] = useState<ReDedupCandidate[]>([]);

  // AI 口述复盘
  const [aiTranscript, setAiTranscript] = useState("");
  const [modelPermission, setModelPermission] = useState<number>();
  const [approvedText, setApprovedText] = useState(false);
  const busyExtracting = useRef(false);
  const recapAttempt = useRef(entrySubmissionKey());
  const [extracting, setExtracting] = useState(false);
  const allowRecap = auth.hasPermission("biz_real_estate:followup") && auth.hasPermission("biz_real_estate:ai") && auth.hasPermission("biz_real_estate:query");
  useEffect(() => {
    setApprovedText(false);
    setModelPermission(undefined);
    if (!allowRecap || detailTab !== "followups" || !detail?.id || detail.summaryRestricted) return;
    let live = true;
    void advisorTextAvailable(detail.id).then(allowed => {
      if (live && allowed) setModelPermission(detail.id);
    }).catch(() => undefined);
    return () => { live = false; };
  }, [allowRecap,detail?.id,detail?.summaryRestricted,detailTab]);
  const [aiDraft, setAiDraft] = useState<ReAiRecapDraft | null>(null);
  const [aiEditedSummary, setAiEditedSummary] = useState("");
  const [selectedNeeds, setSelectedNeeds] = useState<string[]>([]);
  const [recapNextAction, setRecapNextAction] = useState("");
  const [recapDueAt, setRecapDueAt] = useState("");

  // 新建客户弹窗
  const [createVisible, setCreateVisible] = useState(false);
  const [createExtraOpen, setCreateExtraOpen] = useState(false);
  const [familyOptions, setFamilyOptions] = useState<ReOpportunitySummary[]>([]);
  const [existingFamilyId, setExistingFamilyId] = useState<number | undefined>();
  const [primaryContactConsent, setPrimaryContactConsent] = useState(false);
  const [projectChoices, setProjectChoices] = useState<CandidateProject[]>([]);
  const [projectSearchKw, setProjectSearchKw] = useState("");
  const [chosenProjects, setChosenProjects] = useState<CandidateProject[]>([]);
  const projectSearchRef = useRef(0);
  const nextEntryKeyRef = useRef(entrySubmissionKey());
  const [hardNeeds, setHardNeeds] = useState({ bedrooms: "", product: "", minArea: "", maxArea: "" });
  const [createMembers, setCreateMembers] = useState([{ salutation: "", preference: "" }]);
  const [createForm, setCreateForm] = useState<ReOpportunityCreateInput>({
    customerSalutation: "",
    customerFullName: "",
    customerMobile: "",
    preferredChannel: undefined,
    contactWindow: undefined,
    title: "",
    sourceType: "UNKNOWN",
    originalSource: "",
    visibilityScope: "PUBLIC",
    purpose: undefined,
    paymentMethod: undefined,
    budgetMin: undefined,
    budgetMax: undefined,
    oldHomeSaleDependent: false,
    oldHomeNotes: "",
    nextAction: "",
    familyMembers: [],
    candidateProjects: [],
    preferences: []
  });

  // 跟进弹窗
  const [followUpDialogVisible, setFollowUpDialogVisible] = useState(false);
  const [followUpExtraOpen, setFollowUpExtraOpen] = useState(false);
  const [quickFollowUpText, setQuickFollowUpText] = useState("");
  const [followUpForm, setFollowUpForm] = useState({
    channel: "PHONE",
    effectiveComm: true,
    intentLevel: 4,
    stageAfter: "",
    quoteOrSummary: "",
    interestsAndObjections: "",
    nextAction: "",
    nextDueAt: "",
    deferred: false,
    deferReason: ""
  });

  // 派单 / 退海弹窗
  const [assignDialogVisible, setAssignDialogVisible] = useState(false);
  const [assignForm, setAssignForm] = useState({
    toUserId: undefined as number | undefined,
    transferMode: "ASSIGN",
    reason: ""
  });

  const [dropDialogVisible, setDropDialogVisible] = useState(false);
  const [dropTargetOpp, setDropTargetOpp] = useState<{ id: number; title?: string; opportunityCode?: string } | null>(null);
  const [poolChoices, setPoolChoices] = useState<PoolChoice[]>([]);
  const [dropPool, setDropPool] = useState<number | undefined>();
  const [dropReason, setDropReason] = useState("");
  const [dropNotes, setDropNotes] = useState("");
  const [delegate, setDelegate] = useState<number | undefined>();
  const [dropError, setDropError] = useState("");

  // 子弹窗 / 抽屉
  const [filingDialogVisible, setFilingDialogVisible] = useState(false);
  const [aiLeadExtractVisible, setAiLeadExtractVisible] = useState(false);
  const [customerImportVisible, setCustomerImportVisible] = useState(false);
  const [batchHandoverVisible, setBatchHandoverVisible] = useState(false);
  const [aiCopilotVisible, setAiCopilotVisible] = useState(false);
  const [aiCopilotOppId, setAiCopilotOppId] = useState<number | null>(null);
  const [aiCopilotOppTitle, setAiCopilotOppTitle] = useState("");
  const [aiProposalVisible, setAiProposalVisible] = useState(false);
  const [aiProposalOppId, setAiProposalOppId] = useState<number | null>(null);
  const [aiProposalOppTitle, setAiProposalOppTitle] = useState("");

  // PromptModal 状态（替代 ElMessageBox.prompt）
  const [totpMemberId, setTotpMemberId] = useState<number | null>(null);
  const [anonymizeMemberId, setAnonymizeMemberId] = useState<number | null>(null);
  const [mergePrompt, setMergePrompt] = useState<{ customerId: number; relationChoice: string } | null>(null);

  const recapFields = useMemo(() => readRecapFields(aiDraft?.extractedJson), [aiDraft]);

  const filteredTimelineEvents = useMemo(() => {
    if (timelineFilter === "ALL") return timelineEvents;
    if (timelineFilter === "DISPATCH") {
      return timelineEvents.filter((e) => ["CREATE", "DISPATCH", "REASSIGN"].includes(e.eventType));
    }
    return timelineEvents.filter((e) => e.eventType === timelineFilter);
  }, [timelineEvents, timelineFilter]);

  const detailStageStep = useMemo(() => {
    const st = detail?.stage || "NEW";
    if (st === "SIGNED" || st === "DEAL") return 5;
    if (st === "SUBSCRIBED") return 4;
    if (st === "NEGOTIATING" || st === "HOLDING" || st === "QUOTED") return 3;
    if (st === "VISITED" || st === "VISIT_SCHEDULED" || st === "VISITING") return 2;
    if (st === "CONTACTED" || st === "FOLLOWING") return 1;
    return 0;
  }, [detail?.stage]);

  const emitGoMatch = (oppId: number) => {
    setDetailVisible(false);
    if (onGoMatch) onGoMatch(oppId);
    else navigate(`/apps/real_estate/matching/recommendations?opportunityId=${oppId}`);
  };
  const emitScheduleVisit = (oppId: number) => {
    setDetailVisible(false);
    if (onScheduleVisit) onScheduleVisit(oppId);
    else navigate(`/apps/real_estate/visits/schedule?opportunityId=${oppId}`);
  };
  const emitGoTrade = (oppId: number) => {
    setDetailVisible(false);
    if (onGoTrade) onGoTrade(oppId);
    else navigate(`/apps/real_estate/contracts/orders?opportunityId=${oppId}`);
  };

  const ensureTeamChoices = useCallback(async () => {
    if (teamChoices.length > 0) return;
    try {
      setTeamChoices(await listReTeamUsers());
    } catch {
      // ignore
    }
  }, [teamChoices.length]);

  const loadOpportunities = useCallback(
    async (override?: {
      page?: number;
      size?: number;
      poolPage?: number;
      poolSize?: number;
      resourceTab?: ResourceTab;
      keyword?: string;
      stage?: string;
    }) => {
      const nextOppPage = override?.page ?? oppPage;
      const nextOppSize = override?.size ?? oppSize;
      const nextPoolPage = override?.poolPage ?? poolPage;
      const nextPoolSize = override?.poolSize ?? poolSize;
      const nextResTab = override?.resourceTab ?? resourceTab;
      const nextKw = override?.keyword ?? keyword;
      const nextStage = override?.stage ?? stageFilter;
      const canPool = (!handle || page === "pool") && auth.hasPermission("biz_real_estate:pool");

      setLoading(true);
      setOppError("");
      try {
        const [pagedRes, poolRes, pendingRes] = await Promise.all([
          listReOpportunitiesPaged({
            keyword: nextKw.trim() || undefined,
            stage: nextStage || undefined,
            resourceType: nextResTab,
            page: nextOppPage,
            size: nextOppSize
          }),
          canPool ? listRePoolOpportunities(undefined, nextPoolPage, nextPoolSize) : Promise.resolve([]),
          canPool ? listRePendingAssignments() : Promise.resolve([])
        ]);

        const items = pagedRes.items || [];
        if (!nextKw.trim() && !nextStage && nextResTab === "ALL" && nextOppPage === 1) {
          qc.setQueryData(RE_QUERY_KEYS.opportunitiesDefault(), pagedRes);
        }
        setRows(items);
        setOppTotal(pagedRes.total ?? items.length);
        setOppCounts({
          all: pagedRes.allCount ?? items.length,
          company: pagedRes.companyCount ?? 0,
          self: pagedRes.selfCount ?? 0,
          overdue: pagedRes.overdueCount ?? 0
        });
        setPoolRows(poolRes);
        if (canPool) {
          try {
            const counted = await countPoolDemands();
            setPoolTotal(Math.max(counted, poolRes.length));
          } catch {
            setPoolTotal(poolRes.length);
          }
        }
        const query = new URLSearchParams(location.search);
        const assignIdParam = Number(query.get("assignmentId"));
        setPendingAssignments(
          assignIdParam ? pendingRes.filter((p) => Number(p.id) === assignIdParam) : pendingRes
        );
      } catch (err) {
        setOppError(extractApiErrorMessage(err, "加载客户列表失败"));
      } finally {
        setLoading(false);
      }
    },
    [oppPage, oppSize, poolPage, poolSize, resourceTab, keyword, stageFilter, handle, page, auth.currentUser, location.search]
  );

  const loadTimeline = async (oppId: number) => {
    setTimelineLoading(true);
    try {
      setTimelineEvents(await getReOpportunityTimeline(oppId));
    } catch {
      setTimelineEvents([]);
    } finally {
      setTimelineLoading(false);
    }
  };

  const syncEditForm = (d: ReOpportunityDetail) => {
    setEditForm({
      title: d.title || "",
      purpose: d.purpose || "",
      paymentMethod: d.paymentMethod || "",
      budgetMin: d.budgetMin,
      budgetMax: d.budgetMax,
      intentLevel: d.intentLevel ?? 0,
      stage: d.stage || "NEW",
      oldHomeSaleDependent: Boolean(d.oldHomeSaleDependent),
      oldHomeNotes: d.oldHomeNotes || "",
      nextAction: d.nextAction || ""
    });
  };

  const openDetail = useCallback(
    async (id: number, defaultTab: DetailTab = "profile") => {
      const sequence = ++detailSequenceRef.current;
      const cachedDetail = qc.getQueryData<ReOpportunityDetail>(RE_QUERY_KEYS.opportunityDetail(id));
      if (cachedDetail) {
        setDetail(cachedDetail);
        syncEditForm(cachedDetail);
      } else if (detail?.id !== id) {
        setDetail(null);
        setFollowUpDialogVisible(false);
        setAiDraft(null);
        setAiTranscript("");
        setApprovedText(false);
        setAiEditedSummary("");
        setTimelineEvents([]);
      }
      setDetailVisible(true);
      setDetailTab(defaultTab === "deal" && !auth.hasPermission("biz_real_estate:query") ? "profile" : defaultTab);
      setTimelineFilter("ALL");
      setRevealedPhones({});
      setLatestRecommendation(undefined);

      try {
        const [d, contrib, merges] = await Promise.all([
          getReOpportunityDetail(id),
          listReContributions(id).catch(() => []),
          listReMergeHistories().catch(() => [])
        ]);
        if (auth.hasPermission("biz_real_estate:assign")) {
          void ensureTeamChoices();
        }
        if (sequence !== detailSequenceRef.current) return;
        setSelectedOpportunityId(id);
        onSelectOpportunity?.(id);
        void loadTimeline(id);
        qc.setQueryData(RE_QUERY_KEYS.opportunityDetail(id), d);
        setDetail(d);
        if (d.summaryRestricted) setDetailTab("profile");
        syncEditForm(d);
        setDetailRevision((r) => r + 1);
        setDetailContributions(contrib);
        setMergeHistories(merges);
        if (!d.summaryRestricted) {
          const [latest] = await listReAutoRecommendations(id);
          if (sequence !== detailSequenceRef.current) return;
          setLatestRecommendation(latest);
        }
      } catch (err) {
        if (sequence === detailSequenceRef.current) {
          if (isOpportunityNotFoundError(err)) {
            setDetailVisible(false);
          }
          toast.error(extractApiErrorMessage(err, "读取客户详情失败"));
        }
      }
    },
    [detail?.id, auth.currentUser, ensureTeamChoices, onSelectOpportunity]
  );

  const openFromQueue = (id: number) => {
    if (!handle || recordId === id) {
      void openDetail(id, detailDefault);
      return;
    }
    navigate(`/apps/real_estate/${handle}/${id}${location.search}`);
  };

  const handleDetailOpenChange = (open: boolean) => {
    setDetailVisible(open);
    if (!open) {
      detailSequenceRef.current++;
      if (recordId && handle) {
        navigate(`/apps/real_estate/${handle}${location.search}`, { replace: true });
      }
    }
  };

  // 初始加载 & 路由深度联动
  useEffect(() => {
    if (!auth.loading) {
      void loadOpportunities();
    }
  }, [auth.loading]);

  useEffect(() => {
    if (recordId) {
      void openDetail(recordId, detailDefault);
    } else if (handle) {
      setDetailVisible(false);
    }
  }, [recordId]);

  // 处理来自 CRM 的建档跳转 query: ?customerId=...&intent=create&salutation=...
  useEffect(() => {
    const query = new URLSearchParams(location.search);
    const cid = Number(query.get("customerId"));
    if (cid && query.get("intent") === "create" && auth.hasPermission("biz_real_estate:create")) {
      void (async () => {
        try {
          const linked = await listReOpportunities({ customerId: cid, size: 200 });
          const uniqueFams = Array.from(
            new Map(linked.filter((r) => r.familyId).map((r) => [r.familyId, r])).values()
          );
          setFamilyOptions(uniqueFams);
          setExistingFamilyId(uniqueFams.length === 1 ? uniqueFams[0].familyId : undefined);
          setCreateForm((prev) => ({
            ...prev,
            customerSalutation: query.get("salutation") || ""
          }));
          setCreateVisible(true);
        } catch {
          // ignore
        }
      })();
    }
  }, [location.search, auth.currentUser]);

  // 意向楼盘搜索
  const findProjects = async (kw: string) => {
    const ticket = ++projectSearchRef.current;
    try {
      const res = await listReProjects(false, { keyword: kw, size: 50 });
      if (ticket === projectSearchRef.current) {
        setProjectChoices(res.map((p) => ({ projectCode: p.projectCode, projectName: p.projectName })));
      }
    } catch {
      if (ticket === projectSearchRef.current) {
        toast.error("无法读取意向楼盘，可稍后补录");
      }
    }
  };

  useEffect(() => {
    if (createVisible) void findProjects("");
  }, [createVisible]);

  const switchResourceTab = (tab: ResourceTab) => {
    if (resourceTab === tab) return;
    setResourceTab(tab);
    setOppPage(1);
    void loadOpportunities({ resourceTab: tab, page: 1 });
  };

  const searchFromFirstPage = (override?: { keyword?: string; stage?: string }) => {
    setOppPage(1);
    void loadOpportunities({ page: 1, ...override });
  };

  // ---------- 建档、AI 识客回填 ----------
  const handleApplyAiLead = (ext: ReAiLeadExtractResult) => {
    setCreateForm((prev) => ({
      ...prev,
      customerSalutation: ext.customerSalutation || "",
      customerMobile: ext.customerMobile || "",
      title: ext.suggestedTitle || "",
      sourceType: "SELF_DEVELOPED",
      originalSource: ext.originalSource || "微信私域自拓",
      purpose: ext.purpose || undefined,
      paymentMethod: ext.paymentMethod || undefined,
      budgetMin: ext.budgetMin || undefined,
      budgetMax: ext.budgetMax || undefined,
      nextAction: ext.suggestedNextAction || ""
    }));
    setHardNeeds({
      bedrooms: ext.bedrooms || "",
      product: "",
      minArea: ext.minArea ? String(ext.minArea) : "",
      maxArea: ext.maxArea ? String(ext.maxArea) : ""
    });
    if (ext.familyMembers?.length) {
      setCreateMembers(ext.familyMembers.map((m) => ({ salutation: m.salutation, preference: m.preference })));
    }
    if (ext.matchedProjects?.length) {
      setChosenProjects(
        ext.matchedProjects.map((p) => ({
          projectCode: p.projectCode,
          projectName: p.projectName
        }))
      );
    }
    setPrimaryContactConsent(Boolean(ext.customerMobile));
    setCreateExtraOpen(true);
    setCreateVisible(true);
    toast.success("AI 提取信息已自动填入登记表，核对无误即可保存！");
  };

  const submitCreate = async () => {
    if (!createForm.customerSalutation.trim()) {
      toast.warning("请填写客户称呼");
      return;
    }
    const familyRows = createMembers.filter((m) => m.salutation.trim());
    if (createMembers.some((m) => m.preference.trim() && !m.salutation.trim())) {
      toast.warning("请填写提出该需求的家庭成员称呼");
      return;
    }
    setSaving(true);
    try {
      const query = new URLSearchParams(location.search);
      const extraMembers = familyRows.map((m) => ({ salutation: m.salutation.trim(), isPrimaryContact: false }));
      const extraPrefs = familyRows.flatMap((m, index) =>
        m.preference.trim()
          ? [
              {
                proposerMemberIndex: index + 1,
                proposerLabel: m.salutation.trim(),
                category: "CUSTOM",
                requirementLevel: "PREFERRED",
                content: m.preference.trim()
              }
            ]
          : []
      );
      const payload: ReOpportunityCreateInput = {
        ...createForm,
        existingCustomerId: Number(query.get("customerId")) || undefined,
        existingFamilyId,
        customerSalutation: createForm.customerSalutation.trim(),
        customerMobile: createForm.customerMobile?.trim() || undefined,
        title: createForm.title.trim() || `${createForm.customerSalutation.trim()}购房计划`,
        familyMembers: [
          {
            salutation: createForm.customerSalutation.trim(),
            fullName: createForm.customerFullName?.trim() || undefined,
            mobile: createForm.customerMobile?.trim() || undefined,
            preferredChannel: createForm.preferredChannel,
            contactWindow: createForm.contactWindow,
            isPrimaryContact: true,
            contactConsentMethod: primaryContactConsent ? "ORAL_CONFIRMED" : undefined
          },
          ...extraMembers
        ],
        candidateProjects: chosenProjects.map(({ projectCode, projectName }) => ({ projectCode, projectName })),
        preferences: [
          ...extraPrefs,
          ...Object.entries({
            BEDROOMS: hardNeeds.bedrooms,
            PRODUCT_TYPE: hardNeeds.product,
            AREA_MIN: hardNeeds.minArea,
            AREA_MAX: hardNeeds.maxArea
          })
            .filter(([, text]) => String(text).trim())
            .map(([category, text]) => ({
              category,
              content: String(text).trim(),
              sourceKind: "CONFIRMED",
              requirementLevel: "REQUIRED",
              proposerLabel: "家庭",
              isJointRequirement: true,
              confirmedJoint: true
            }))
        ]
      };

      const created = await createReOpportunity(payload, nextEntryKeyRef.current(payload));
      nextEntryKeyRef.current = entrySubmissionKey();
      void invalidateReDomain(qc, ["opportunities", { opportunityDetail: created.id }]);
      toast.success("客户建档成功");
      setCreateVisible(false);
      setCreateForm({
        customerSalutation: "",
        customerFullName: "",
        customerMobile: "",
        preferredChannel: undefined,
        contactWindow: undefined,
        title: "",
        sourceType: "UNKNOWN",
        originalSource: "",
        visibilityScope: "PUBLIC",
        purpose: undefined,
        paymentMethod: undefined,
        budgetMin: undefined,
        budgetMax: undefined,
        oldHomeSaleDependent: false,
        oldHomeNotes: "",
        nextAction: "",
        familyMembers: [],
        candidateProjects: [],
        preferences: []
      });
      setPrimaryContactConsent(false);
      setHardNeeds({ bedrooms: "", product: "", minArea: "", maxArea: "" });
      setChosenProjects([]);
      setCreateMembers([{ salutation: "", preference: "" }]);

      if (payload.existingCustomerId) {
        const backParams = new URLSearchParams();
        for (const k of ["pool", "search", "level", "customerPage"]) {
          const val = query.get(k);
          if (val) backParams.set(k, val);
        }
        backParams.set("customerId", String(payload.existingCustomerId));
        backParams.set("opportunityId", String(created.id));
        navigate(`/crm/customer?${backParams.toString()}`, { replace: true });
        return;
      }

      await loadOpportunities();
      await openDetail(created.id, "profile");
    } catch (err) {
      toast.error(extractApiErrorMessage(err, "建档失败"));
    } finally {
      setSaving(false);
    }
  };

  // ---------- 详情操作 ----------
  const saveDetailEdits = async () => {
    if (!detail || !editForm.title.trim()) {
      toast.warning("客户计划标题不能为空");
      return;
    }
    setSaving(true);
    const generation = detailSequenceRef.current;
    try {
      const updated = await updateReOpportunity(detail.id, {
        title: editForm.title.trim(),
        purpose: editForm.purpose || undefined,
        paymentMethod: editForm.paymentMethod || undefined,
        budgetMin: editForm.budgetMin,
        budgetMax: editForm.budgetMax,
        intentLevel: editForm.intentLevel,
        stage: editForm.stage,
        oldHomeSaleDependent: editForm.oldHomeSaleDependent,
        oldHomeNotes: editForm.oldHomeNotes.trim() || undefined,
        nextAction: editForm.nextAction.trim() || undefined,
        expectedVersion: detail.version
      });
      if (generation !== detailSequenceRef.current) return;
      setDetail(updated);
      qc.setQueryData(RE_QUERY_KEYS.opportunityDetail(detail.id), updated);
      syncEditForm(updated);
      toast.success("客户需求与档案已更新保存");
      void invalidateReDomain(qc, ["opportunities", { opportunityDetail: detail.id }]);
      void useTradeGovernanceStore.getState().ensureOpportunities(true).catch(() => undefined);
      void useWorkbenchDataStore.getState().ensureOpportunities(true).catch(() => undefined);
      await loadOpportunities();
    } catch (err) {
      toast.error(extractApiErrorMessage(err, "保存失败"));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleVisibility = async (nextScope: "PUBLIC" | "SUMMARY_ONLY") => {
    if (!detail) return;
    const generation = detailSequenceRef.current;
    try {
      const updated = await updateReVisibility(detail.id, nextScope, detail.version);
      if (generation !== detailSequenceRef.current) return;
      setDetail(updated);
      qc.setQueryData(RE_QUERY_KEYS.opportunityDetail(detail.id), updated);
      toast.success(`已切换为${nextScope === "SUMMARY_ONLY" ? "仅摘要可见" : "公开详情"}`);
      void invalidateReDomain(qc, ["opportunities", { opportunityDetail: detail.id }]);
      await loadOpportunities();
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "切换可见性失败"));
    }
  };

  const handleRevealPhone = async (memberId: number) => {
    try {
      const res = await revealReMemberPhone(memberId);
      setRevealedPhones((prev) => ({ ...prev, [memberId]: res.mobile }));
    } catch (error: any) {
      const reason = error?.response?.data;
      if (
        reason?.code !== "PLAIN_PHONE_RATE_LIMIT_EXCEEDED" &&
        !String(reason?.message || error?.message).includes("身份验证器核验")
      ) {
        toast.error(extractApiErrorMessage(error, "查看明文手机号失败"));
        return;
      }
      setTotpMemberId(memberId);
    }
  };

  const submitNewMember = async () => {
    if (!detail || !newMemberForm.salutation.trim()) {
      toast.warning("请填写成员称谓");
      return;
    }
    const generation = detailSequenceRef.current;
    try {
      const updated = await addReFamilyMember(detail.id, {
        salutation: newMemberForm.salutation.trim(),
        mobile: newMemberForm.mobile.trim() || undefined,
        roles: newMemberForm.roles,
        preferredChannel: newMemberForm.preferredChannel || undefined,
        contactWindow: newMemberForm.contactWindow.trim() || undefined,
        contactConsentMethod: newMemberForm.contactConsent ? "ORAL_CONFIRMED" : undefined,
        dndEnabled: newMemberForm.dndEnabled
      });
      if (generation !== detailSequenceRef.current) return;
      setDetail(updated);
      qc.setQueryData(RE_QUERY_KEYS.opportunityDetail(detail.id), updated);
      void invalidateReDomain(qc, [{ opportunityDetail: detail.id }]);
      setNewMemberForm({
        salutation: "",
        mobile: "",
        roles: [],
        preferredChannel: "",
        contactWindow: "",
        dndEnabled: false,
        contactConsent: false
      });
      toast.success("家庭成员已补充");
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "添加家庭成员失败"));
    }
  };

  const submitNewPreference = async () => {
    if (!detail || !newPrefForm.content.trim()) {
      toast.warning("请填写诉求描述");
      return;
    }
    const generation = detailSequenceRef.current;
    try {
      const updated = await addRePreference(detail.id, {
        proposerLabel: newPrefForm.proposerLabel,
        isJointRequirement: newPrefForm.isJointRequirement,
        category: newPrefForm.category,
        requirementLevel: newPrefForm.requirementLevel,
        sourceKind: newPrefForm.sourceKind,
        content: newPrefForm.content.trim()
      });
      if (generation !== detailSequenceRef.current) return;
      setDetail(updated);
      qc.setQueryData(RE_QUERY_KEYS.opportunityDetail(detail.id), updated);
      void invalidateReDomain(qc, [{ opportunityDetail: detail.id }]);
      setNewPrefForm((prev) => ({ ...prev, content: "" }));
      toast.success("购房诉求已登记");
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "登记诉求失败"));
    }
  };

  // ---------- 记跟进 & 一句话速记 ----------
  const setQuickFollowUpDue = (kind: "tomorrow" | "3days" | "saturday" | "nextMonday") => {
    const now = new Date();
    const target = new Date(now);
    if (kind === "tomorrow") {
      target.setDate(now.getDate() + 1);
      target.setHours(10, 0, 0, 0);
    } else if (kind === "3days") {
      target.setDate(now.getDate() + 3);
      target.setHours(10, 0, 0, 0);
    } else if (kind === "saturday") {
      const diff = (6 - now.getDay() + 7) % 7 || 7;
      target.setDate(now.getDate() + diff);
      target.setHours(14, 0, 0, 0);
    } else {
      const diff = (1 - now.getDay() + 7) % 7 || 7;
      target.setDate(now.getDate() + diff);
      target.setHours(10, 0, 0, 0);
    }
    setFollowUpForm((prev) => ({ ...prev, nextDueAt: formatLocalIsoDateTime(target) }));
  };

  const applyQuickFollowUp = () => {
    const raw = quickFollowUpText.trim();
    if (!raw) return;
    let channel = "PHONE";
    if (/微信|发了|语音|朋友圈/.test(raw)) channel = "WECHAT";
    else if (/案场|到访|面谈|现场|看房|复看/.test(raw)) channel = "IN_PERSON";

    const effectiveComm = !/未接|挂断|关机|空号|拒接|没接/.test(raw);
    const objectionMatch = raw.match(/(嫌|顾虑|担心|纠结|预算|首付|总价|楼层|朝向|学区|价格)[^，。,.！!]{0,18}/);

    const now = new Date();
    const target = new Date(now);
    if (/明天/.test(raw)) {
      target.setDate(now.getDate() + 1);
      target.setHours(10, 0, 0, 0);
    } else if (/周六|周末/.test(raw)) {
      const diff = (6 - now.getDay() + 7) % 7 || 7;
      target.setDate(now.getDate() + diff);
      target.setHours(14, 0, 0, 0);
    } else if (/下周/.test(raw)) {
      const diff = (1 - now.getDay() + 7) % 7 || 7;
      target.setDate(now.getDate() + diff);
      target.setHours(10, 0, 0, 0);
    } else {
      target.setDate(now.getDate() + 3);
      target.setHours(10, 0, 0, 0);
    }

    setFollowUpForm((prev) => {
      let nextAction = prev.nextAction;
      if (!nextAction) {
        if (/复看|带看|看房/.test(raw)) nextAction = "安排客户复看并准备对比报价单";
        else if (/报价|价格|总价|首付|贷款/.test(raw)) nextAction = "发送置业报价单与月供测算方案";
        else nextAction = "按约定时间回访跟进客户决策进度";
      }
      return {
        ...prev,
        channel,
        effectiveComm,
        quoteOrSummary: raw,
        interestsAndObjections: objectionMatch ? objectionMatch[0] : prev.interestsAndObjections,
        nextDueAt:
          /明天|周六|周末|下周/.test(raw) || !prev.nextDueAt ? formatLocalIsoDateTime(target) : prev.nextDueAt,
        nextAction
      };
    });
    toast.success("已智能拆解并自动填充表单，核对后点击保存即可");
  };

  const openFollowUpModal = () => {
    setQuickFollowUpText("");
    setFollowUpExtraOpen(false);
    setFollowUpForm({
      channel: "PHONE",
      effectiveComm: true,
      intentLevel: detail?.intentLevel ?? 0,
      stageAfter: "",
      quoteOrSummary: "",
      interestsAndObjections: "",
      nextAction: "",
      nextDueAt: "",
      deferred: false,
      deferReason: ""
    });
    setFollowUpDialogVisible(true);
  };

  const submitFollowUp = async () => {
    if (!detail || !followUpForm.quoteOrSummary.trim()) {
      toast.warning("请填写本次沟通总结");
      return;
    }
    const opportunityId = detail.id;
    const generation = detailSequenceRef.current;
    try {
      await addReFollowUp({
        opportunityId,
        channel: followUpForm.channel,
        quoteOrSummary: followUpForm.quoteOrSummary.trim(),
        interestsAndObjections: followUpForm.interestsAndObjections.trim() || undefined,
        stageAfter: followUpForm.stageAfter || undefined,
        intentLevel: followUpForm.intentLevel,
        effectiveComm: followUpForm.effectiveComm,
        nextAction: followUpForm.deferred ? undefined : followUpForm.nextAction.trim() || undefined,
        nextDueAt: followUpForm.deferred ? undefined : toApiDateTime(followUpForm.nextDueAt),
        deferred: followUpForm.deferred,
        deferReason: followUpForm.deferred ? followUpForm.deferReason.trim() || "暂缓等待客户决定" : undefined
      });
      if (generation !== detailSequenceRef.current) return;
      toast.success("跟进记录已保存");
      setFollowUpDialogVisible(false);
      void invalidateReDomain(qc, ["opportunities", { opportunityDetail: opportunityId }]);
      await openDetail(opportunityId, "followups");
      await loadOpportunities();
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "保存跟进失败"));
    }
  };

  // ---------- AI 口述复盘 ----------
  const runAiRecap = async () => {
    if (!detail || !aiTranscript.trim()) {
      toast.warning("请先录入现场或通话复盘口述文本");
      return;
    }
    const generation = detailSequenceRef.current;
    if (busyExtracting.current) return;
    busyExtracting.current = true;
    setExtracting(true);
    const useModel = approvedText && modelPermission === detail.id;
    setApprovedText(false);
    try {
      const draft = await generateReAiRecapDraft({
        opportunityId: detail.id,
        requestId: recapAttempt.current([detail.id, aiTranscript.trim(), useModel]),
        transcript: aiTranscript.trim(),
        inputMode: useModel ? "DEIDENTIFIED_OPT_IN" : "TEXT"
      });
      if (generation !== detailSequenceRef.current) return;
      recapAttempt.current = entrySubmissionKey();
      setAiDraft(draft);
      setAiEditedSummary(draft.rawTranscript);
      setSelectedNeeds([]);
      setRecapNextAction(readRecapFields(draft.extractedJson).nextAction);
      setRecapDueAt("");
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "生成复盘草稿失败"));
    } finally {
      busyExtracting.current = false;
      setExtracting(false);
    }
  };

  const confirmAiRecap = async () => {
    if (!aiDraft || !detail) return;
    const generation = detailSequenceRef.current;
    try {
      await confirmReAiRecapDraft(
        aiDraft.id,
        {
          editedQuoteOrSummary: aiEditedSummary.trim(),
          editedPreferences: selectedNeeds,
          editedNextAction: recapNextAction.trim(),
          confirmedNextDueAt: toApiDateTime(recapDueAt)
        },
        `ai-confirm-${aiDraft.id}`
      );
      if (generation !== detailSequenceRef.current) return;
      toast.success("AI 摘要已核对并入档为跟进记录");
      setAiDraft(null);
      void invalidateReDomain(qc, ["opportunities", { opportunityDetail: detail.id }]);
      await openDetail(detail.id, "followups");
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "确认入档失败"));
    }
  };

  // ---------- 派单 / 退海 / 公海抢入 ----------
  const openDrop = async (target?: { id: number; title?: string; opportunityCode?: string }) => {
    const resolved =
      target || (detail ? { id: detail.id, title: detail.title, opportunityCode: detail.opportunityCode } : null);
    if (!resolved) return;
    setDropTargetOpp(resolved);
    setDropReason("");
    setDropNotes("");
    setDropError("");
    setDelegate(undefined);
    setDropPool(undefined);
    setPoolChoices([]);
    setDropDialogVisible(true);
    void ensureTeamChoices();
    try {
      const pools = await listDemandPools();
      setPoolChoices(pools);
      if (pools.length >= 1) setDropPool(pools[0].id);
      if (!pools.length) setDropError("当前岗位没有可投送的公海，请联系门店管理员");
    } catch (e) {
      setDropError(extractApiErrorMessage(e, "无法读取目标公海"));
    }
  };

  const submitDropToPool = async () => {
    const targetId = dropTargetOpp?.id ?? detail?.id;
    if (!targetId || saving) return;
    setSaving(true);
    setDropError("");
    try {
      await dropReOpportunityToPool(targetId, demandHandover(dropPool, dropReason, dropNotes, delegate));
    } catch (e) {
      setDropError(extractApiErrorMessage(e, "投入公海失败"));
      setSaving(false);
      return;
    } finally {
      setSaving(false);
    }
    toast.success("客户已投入公海，团队成员可在提醒中心直接抢入");
    setDropDialogVisible(false);
    setDropTargetOpp(null);
    setDetailVisible(false);
    window.dispatchEvent(new CustomEvent("re-refresh-reminders"));
    void invalidateReDomain(qc, ["opportunities", { opportunityDetail: targetId }]);
    await loadOpportunities();
  };

  // 公海认领（带过期卡片/抢占防重保护）
  const claimFromPool = async (oppId: number) => {
    if (claimingId !== null) return;
    setClaimingId(oppId);
    try {
      await claimRePoolOpportunity(oppId);
      toast.success("抢入成功！客户已划入您的「我的客户」");
      window.dispatchEvent(new CustomEvent("re-refresh-reminders"));
      setSubView("list");
      void invalidateReDomain(qc, ["opportunities", { opportunityDetail: oppId }]);
      await loadOpportunities();
      await openDetail(oppId, "profile");
    } catch (e) {
      await loadOpportunities();
      toast.error(extractApiErrorMessage(e, "抢入失败或已被同事抢先认领，已自动刷新公海列表"));
    } finally {
      setClaimingId(null);
    }
  };

  const handleAssignment = async (id: number, accept: boolean) => {
    try {
      if (accept) {
        await acceptReAssignment(id);
        toast.success("已接收分派客户");
      } else {
        await rejectReAssignment(id, "档期已满");
        toast.info("已退回派单");
      }
      void invalidateReDomain(qc, ["opportunities", "dispatch", { queue: "customers/assignments" }]);
      await loadOpportunities();
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "处理派单失败"));
    }
  };

  const addStorePool = async () => {
    if (!newPoolName.trim()) return;
    try {
      await createDemandPool(newPoolName.trim());
      setNewPoolName("");
      toast.success("已建立门店公海");
      await loadOpportunities();
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "建池失败"));
    }
  };

  const submitAssign = async () => {
    if (!detail || !assignForm.toUserId) {
      toast.warning("请选择接收同事");
      return;
    }
    try {
      await assignReOpportunity(detail.id, {
        toUserId: assignForm.toUserId,
        transferMode: assignForm.transferMode,
        reason: assignForm.reason
      });
      toast.success("分派/交接请求已发出");
      setAssignDialogVisible(false);
      void invalidateReDomain(qc, ["opportunities", "dispatch", { opportunityDetail: detail.id }, { queue: "customers/assignments" }]);
      await loadOpportunities();
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "分派失败"));
    }
  };

  // ---------- 查重与合拆 ----------
  const runDedupSearch = async () => {
    if (!dedupMobileInput.trim()) {
      toast.warning("请输入完整手机号或后四位进行检索");
      return;
    }
    try {
      setDedupSearchResults(await findReDedupCandidates(dedupMobileInput.trim()));
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "查重检索失败"));
    }
  };

  const requestQuickMerge = (candidateCustomerId?: number, relationChoice = "SAME_PERSON") => {
    if (!detail?.primaryCustomerId || !candidateCustomerId) {
      toast.warning("所选双方档案均需具备主客户 ID 才可执行身份合并");
      return;
    }
    if (detail.primaryCustomerId === candidateCustomerId) {
      toast.info("同一主客户档案无需重复合并");
      return;
    }
    setMergePrompt({ customerId: candidateCustomerId, relationChoice });
  };

  const handleUnmerge = async (mergeId: number) => {
    try {
      await unmergeReHistory(mergeId, "核查系独立购房需求，予以拆档");
      toast.success("已安全拆回独立档案");
      if (detail) {
        void invalidateReDomain(qc, ["opportunities", { opportunityDetail: detail.id }]);
        await openDetail(detail.id, "dedup");
      }
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "拆档失败"));
    }
  };

  const activeFollowupOppId = selectedOpportunityId || rows[0]?.id;

  return (
    <section className="flex flex-col gap-3">
      {/* 顶部栏 */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="m-0 text-xl font-bold text-fg">
            {page === "opportunities" ? "我的客户" : pageLabel || "我的客户"}
          </h2>
          {!handle && (
            <SegmentedTabs
              size="sm"
              value={subView}
              onChange={setSubView}
              options={[
                { value: "list", label: `我的客户（${oppCounts.all}）` },
                { value: "pool", label: `待接客户与公海（${poolTotal}）` }
              ]}
            />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="w-[190px]">
            <Input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") searchFromFirstPage();
              }}
              placeholder="搜索客户/需求/手机号"
              className="h-8 text-xs"
            />
          </div>
          <div className="w-[126px]">
            <Select
              size="sm"
              value={stageFilter || "__ALL__"}
              onValueChange={(v) => {
                const nextStage = v === "__ALL__" ? "" : v;
                setStageFilter(nextStage);
                searchFromFirstPage({ stage: nextStage });
              }}
              placeholder="全部阶段"
              options={[{ value: "__ALL__", label: "全部阶段" }, ...STAGE_OPTIONS]}
            />
          </div>
          <Button size="xs" variant="outline" onClick={() => searchFromFirstPage()}>
            查询
          </Button>
          {(!handle || ["opportunities", "families"].includes(page)) &&
            auth.hasPermission("biz_real_estate:create") && (
              <Button size="xs" variant="primary" onClick={() => setCreateVisible(true)}>
                登记客户
              </Button>
            )}
          {(!handle || ["opportunities", "families"].includes(page)) &&
            (auth.hasPermission("biz_real_estate:create") || auth.hasPermission("biz_real_estate:manage")) && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="xs" variant="outline">
                    更多
                    <ChevronDown className="h-3.5 w-3.5" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {auth.hasPermission("biz_real_estate:create") && (
                    <>
                      <DropdownMenuItem onSelect={() => setAiLeadExtractVisible(true)}>AI 聊天识客</DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => setCustomerImportVisible(true)}>批量导入客户</DropdownMenuItem>
                    </>
                  )}
                  {auth.hasPermission("biz_real_estate:manage") && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onSelect={() => {
                          void ensureTeamChoices();
                          setBatchHandoverVisible(true);
                        }}
                      >
                        离职一键交接
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
        </div>
      </div>

      {oppError && <InlineAlert tone="danger" title={oppError} />}

      {/* 跟进记录专项视图：当从「跟进记录」入口进入时 */}
      {handle === "visits/followups" && (
        <SurfaceCard padding="md">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5 border-b border-line-subtle pb-2.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <strong className="text-sm text-fg">客户跟进记录流</strong>
              <div className="w-[260px]">
                <Select
                  size="sm"
                  value={activeFollowupOppId ? String(activeFollowupOppId) : "__NONE__"}
                  onValueChange={(v) => setSelectedOpportunityId(v === "__NONE__" ? undefined : Number(v))}
                  placeholder="选择客户查看跟进"
                  options={[
                    { value: "__NONE__", label: "请选择客户" },
                    ...rows.map((o) => ({
                      value: String(o.id),
                      label: `${o.primaryCustomerName || o.title} · ${o.title}`
                    }))
                  ]}
                />
              </div>
            </div>
            {activeFollowupOppId && (
              <div className="flex items-center gap-2">
                <Button size="xs" variant="primary" onClick={() => void openDetail(activeFollowupOppId, "followups")}>
                  记跟进 / AI 复盘
                </Button>
                <Button size="xs" variant="outline" onClick={() => void openDetail(activeFollowupOppId, "timeline")}>
                  查看全流程时间轴
                </Button>
              </div>
            )}
          </div>
          {activeFollowupOppId ? (
            <ReFollowUpHistory
              key={activeFollowupOppId}
              opportunityId={activeFollowupOppId}
              revision={detailRevision}
            />
          ) : (
            <EmptyState title="暂无客户档案，请先新建客户后记录跟进" />
          )}
        </SurfaceCard>
      )}

      {/* 我的客户主列表 */}
      {subView === "list" ? (
        <SurfaceCard padding="md">
          {(() => {
            const showCompanySplit =
              auth.hasPermission("biz_real_estate:pool") ||
              auth.hasPermission("biz_real_estate:assign") ||
              auth.hasPermission("biz_real_estate:team");
            const pills = (
              [
                { key: "ALL", label: "全部客户", count: oppCounts.all, activeClass: "bg-brand-soft border-brand-border text-brand-text" },
                ...(showCompanySplit
                  ? [
                      { key: "COMPANY" as const, label: "公司资源", count: oppCounts.company, activeClass: "bg-brand-soft border-brand-border text-brand-text" },
                      { key: "SELF" as const, label: "自拓资源", count: oppCounts.self, activeClass: "bg-emerald-50 border-emerald-300 text-emerald-700" }
                    ]
                  : []),
                { key: "OVERDUE", label: "逾期未跟进", count: oppCounts.overdue, activeClass: "bg-red-50 border-red-300 text-red-700" }
              ] as const
            );
            return (
              <div className="mb-3 flex flex-wrap items-center gap-2">
                {pills.map((pill) => (
                  <button
                    key={pill.key}
                    type="button"
                    onClick={() => switchResourceTab(pill.key)}
                    className={cn(
                      "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                      resourceTab === pill.key
                        ? `${pill.activeClass} font-semibold`
                        : "border-line bg-surface-subtle text-fg-secondary hover:bg-surface-hover"
                    )}
                  >
                    <span>{pill.label}</span>
                    <span className="tabular-nums opacity-85">{pill.count}</span>
                  </button>
                ))}
              </div>
            );
          })()}

          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-line bg-surface-subtle text-fg-muted">
                  <th className="min-w-[235px] whitespace-nowrap px-3 py-2.5 font-medium">客户与购房需求</th>
                  <th className="w-[130px] whitespace-nowrap px-3 py-2.5 font-medium">资源归属</th>
                  <th className="w-[126px] whitespace-nowrap px-3 py-2.5 font-medium">预算区间</th>
                  <th className="w-[110px] whitespace-nowrap px-3 py-2.5 font-medium">进度与意向</th>
                  <th className="min-w-[165px] whitespace-nowrap px-3 py-2.5 font-medium">下一步跟进</th>
                  <th className="w-[180px] whitespace-nowrap px-3 py-2.5 font-medium">操作</th>
                </tr>
              </thead>
              <tbody>
                {loading && rows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="sb-delayed-loading py-10 text-center text-fg-muted">
                      正在加载我的客户列表…
                    </td>
                  </tr>
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-fg-muted">
                      暂无符合条件的客户档案
                    </td>
                  </tr>
                ) : (
                  rows.map((row) => {
                    const acq = acquisitionBadge(row);
                    const stars = Math.max(0, Math.min(5, row.intentLevel ?? 0));
                    return (
                      <tr
                        key={row.id}
                        onClick={() => {
                          setSelectedOpportunityId(row.id);
                          onSelectOpportunity?.(row.id);
                          if (handle) openFromQueue(row.id);
                        }}
                        className="cursor-pointer border-b border-line-subtle last:border-b-0 hover:bg-surface-hover/50"
                      >
                        <td className="px-3 py-2.5">
                          <div className="mb-1 flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-blue-50 text-xs font-bold text-blue-600">
                              {(row.primaryCustomerName || row.title || "客").slice(0, 1)}
                            </span>
                            <span className="text-[13.5px] font-bold text-fg">
                              {row.primaryCustomerName || "待补客户称呼"}
                            </span>
                            {row.primaryCustomerPhoneMasked && (
                              <span className="tabular-nums text-fg-muted">{row.primaryCustomerPhoneMasked}</span>
                            )}
                            {row.summaryRestricted && <StatusBadge tone="warning">仅摘要</StatusBadge>}
                          </div>
                          <div className="mb-0.5 text-[13.5px] font-semibold text-fg">{row.title}</div>
                          <div className="flex flex-wrap items-center gap-1.5 text-fg-muted">
                            <span>负责人：{displayOwnerName(row.ownerUserName)}</span>
                            <span>·</span>
                            <span className="tabular-nums">
                              {isCompanyResource(row) ? "下发" : "建档"} {formatShortTime(row.createdAt)}
                            </span>
                          </div>
                        </td>

                        <td className="px-3 py-2.5">
                          <div className="flex flex-col items-start gap-1">
                            <div className="flex flex-wrap gap-1">
                              <StatusBadge tone={isCompanyResource(row) ? "primary" : "success"}>
                                {isCompanyResource(row)
                                  ? "公司资源"
                                  : auth.hasPermission("biz_real_estate:pool") ||
                                      auth.hasPermission("biz_real_estate:team")
                                    ? "自拓资源"
                                    : "个人客户"}
                              </StatusBadge>
                              {acq && <StatusBadge tone={acq.tone}>{acq.label}</StatusBadge>}
                            </div>
                            <span className="max-w-[140px] truncate text-fg-muted">{resourceChannelSubtext(row)}</span>
                          </div>
                        </td>

                        <td className="px-3 py-2.5 font-medium tabular-nums text-fg whitespace-nowrap">
                          {formatCompactBudget(row.budgetMin, row.budgetMax)}
                        </td>

                        <td className="px-3 py-2.5">
                          <div className="flex flex-col items-start gap-1">
                            <StatusBadge tone={stageTone(row.stage)}>{stageLabel(row.stage)}</StatusBadge>
                            <span className="text-amber-400">
                              {"★".repeat(stars)}
                              <span className="text-slate-300">{"☆".repeat(5 - stars)}</span>
                            </span>
                          </div>
                        </td>

                        <td className="px-3 py-2.5">
                          <div className={cn("text-[13px]", row.nextAction ? "text-fg" : "text-fg-muted")}>
                            {row.nextAction || "待安排下一步跟进"}
                          </div>
                          {row.nextActionDueAt && (
                            <div className="mt-1 flex items-center gap-1.5 text-fg-muted">
                              {isRowOverdue(row) && <StatusBadge tone="danger">已逾期</StatusBadge>}
                              <span className="tabular-nums">截止 {formatShortTime(row.nextActionDueAt)}</span>
                            </div>
                          )}
                        </td>

                        <td className="px-3 py-2.5 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                          <div className="inline-flex items-center gap-2">
                            <Button
                              size="xs"
                              variant="link"
                              onMouseEnter={() => void prefetchOpportunityDetail(qc, row.id)}
                              onPointerDown={() => void prefetchOpportunityDetail(qc, row.id)}
                              onClick={() =>
                                void gateOpen(
                                  () => prefetchOpportunityDetail(qc, row.id),
                                  () => openFromQueue(row.id),
                                  140
                                )
                              }
                            >
                              详情
                            </Button>
                            <Button
                              size="xs"
                              variant="link"
                              onMouseEnter={() => void prefetchOpportunityDetail(qc, row.id)}
                              onPointerDown={() => void prefetchOpportunityDetail(qc, row.id)}
                              onClick={() =>
                                void gateOpen(
                                  () => prefetchOpportunityDetail(qc, row.id),
                                  () => void openDetail(row.id, "followups"),
                                  140
                                )
                              }
                            >
                              跟进
                            </Button>
                            <Button
                              size="xs"
                              variant="link"
                              className="text-emerald-600"
                              onClick={() => emitScheduleVisit(row.id)}
                            >
                              带看
                            </Button>
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button size="xs" variant="link" className="text-fg-muted">
                                  更多
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem onSelect={() => void openDetail(row.id, "timeline")}>
                                  全流程时间轴
                                </DropdownMenuItem>
                                <DropdownMenuItem onSelect={() => emitGoMatch(row.id)}>智能选房</DropdownMenuItem>
                                {!row.summaryRestricted && auth.hasPermission("biz_real_estate:pool") && (
                                  <>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem
                                      className="text-danger focus:text-danger"
                                      onSelect={() => void openDrop(row)}
                                    >
                                      投入公海
                                    </DropdownMenuItem>
                                  </>
                                )}
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <ReTablePager
            page={oppPage}
            size={oppSize}
            total={oppTotal}
            onPageChange={setOppPage}
            onSizeChange={setOppSize}
            onChange={({ page: p, size: s }) => void loadOpportunities({ page: p, size: s })}
          />
        </SurfaceCard>
      ) : (
        /* 待接派单 & 公海领取 */
        <div className="flex flex-col gap-3">
          {pendingAssignments.length > 0 && (
            <SurfaceCard padding="md">
              <strong className="mb-2.5 block text-sm text-fg">
                待接收派单与交接（{pendingAssignments.length}）
              </strong>
              <div className="flex flex-col gap-2">
                {pendingAssignments.map((pa) => (
                  <div
                    key={pa.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line px-3 py-2.5 text-xs"
                  >
                    <div>
                      <strong className="text-fg">客户机会 #{pa.opportunityId}</strong> ·{" "}
                      {formatEnumLabel(pa.transferMode)}
                      <div className="mt-0.5 text-fg-muted">{pa.reason || "公司派单转交"}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button size="xs" variant="primary" onClick={() => void handleAssignment(pa.id, true)}>
                        接收客户
                      </Button>
                      <Button size="xs" variant="outline" onClick={() => void handleAssignment(pa.id, false)}>
                        婉拒退回
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </SurfaceCard>
          )}

          <SurfaceCard padding="md">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle pb-2.5">
              <strong className="text-sm text-fg">公海待抢客户（{poolTotal} 位）</strong>
              {auth.isSuperAdmin && (
                <Button size="xs" variant="link" onClick={() => navigate("/crm/customer?pool=people")}>
                  公共客户池
                </Button>
              )}
            </div>

            {(auth.hasPermission("biz_real_estate:manage") || auth.hasPermission("biz_real_estate:governance")) && (
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <Input
                  value={newPoolName}
                  onChange={(e) => setNewPoolName(e.target.value)}
                  placeholder="新公海名称"
                  className="h-8 max-w-[220px] text-xs"
                />
                <Button size="xs" variant="outline" disabled={!newPoolName.trim()} onClick={() => void addStorePool()}>
                  建立门店公海
                </Button>
              </div>
            )}

            <div className="overflow-x-auto rounded-lg border border-line">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-line bg-surface-subtle text-fg-muted">
                    <th className="min-w-[195px] px-3 py-2 font-medium">客户与购房需求</th>
                    <th className="w-[100px] px-3 py-2 font-medium">来源</th>
                    <th className="w-[140px] px-3 py-2 font-medium">阶段 / 预算</th>
                    <th className="min-w-[220px] px-3 py-2 font-medium">落海原因与破冰建议</th>
                    <th className="w-[130px] px-3 py-2 font-medium">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {poolRows.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-fg-muted">
                        当前公海池暂无待抢客户
                      </td>
                    </tr>
                  ) : (
                    poolRows.map((row) => (
                      <tr key={row.opportunityId} className="border-b border-line-subtle last:border-b-0 hover:bg-surface-hover/40">
                        <td className="px-3 py-2.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-fg" title={row.opportunityCode}>
                              {row.title || "待跟进购房需求"}
                            </span>
                            {row.aiScore != null && (
                              <StatusBadge tone={row.aiScore >= 80 ? "danger" : "warning"}>
                                {row.aiTag || "潜力评估"} {row.aiScore}分
                              </StatusBadge>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <StatusBadge tone={isPoolCardCompany(row) ? "primary" : "success"}>
                            {isPoolCardCompany(row) ? "公司资源" : "自拓资源"}
                          </StatusBadge>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="text-fg">{stageLabel(row.stage)}</div>
                          <div className="text-fg-muted">{row.budgetBand || "预算面议"}</div>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="text-fg">{row.dropReason || "主动释放至公海"}</div>
                          {row.aiHook && (
                            <div className="mt-0.5 text-brand-text">
                              {row.aiHook.startsWith("建议") ? row.aiHook : `建议：${row.aiHook}`}
                            </div>
                          )}
                          <div className="mt-0.5 text-fg-muted">
                            原负责：{displayOwnerName(row.prevOwnerUserName)} · {formatShortTime(row.droppedAt)}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          {row.claimableByMe === false ? (
                            <span
                              title={
                                row.reclaimBlockReason ||
                                "您刚释放该客户，冷却期内暂不可回领，其他同事可直接抢入"
                              }
                            >
                              <StatusBadge tone="neutral">
                                冷却至 {formatShortTime(row.reclaimBlockedUntil)}
                              </StatusBadge>
                            </span>
                          ) : (
                            <Button
                              size="xs"
                              variant="primary"
                              loading={claimingId === row.opportunityId}
                              disabled={claimingId !== null && claimingId !== row.opportunityId}
                              onClick={() => void claimFromPool(row.opportunityId)}
                            >
                              立即抢入
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <ReTablePager
              page={poolPage}
              size={poolSize}
              total={poolTotal}
              onPageChange={setPoolPage}
              onSizeChange={setPoolSize}
              onChange={({ page: p, size: s }) => void loadOpportunities({ poolPage: p, poolSize: s })}
            />
          </SurfaceCard>
        </div>
      )}

      {/* 客户档案工作台抽屉 */}
      <WorkspaceDrawer
        open={detailVisible}
        onOpenChange={handleDetailOpenChange}
        width="820px"
        title={`客户档案工作台 · ${detail?.title || ""}`}
      >
        {!detail ? (
          <div className="sb-delayed-loading py-12 text-center text-xs text-fg-muted">正在加载客户档案详情…</div>
        ) : (
          <div className="flex flex-col gap-3">
            {detail.summaryRestricted && (
              <InlineAlert tone="warning" title="该档案启用了「仅摘要可见」，部分敏感明细已脱敏。" />
            )}

            {/* 客户推进全周期进度条 */}
            <div className="flex flex-wrap items-center justify-between gap-1 rounded-xl border border-line bg-surface-subtle px-3 py-2 text-xs">
              {STAGE_STEPS.map((label, idx) => {
                const done = idx < detailStageStep;
                const current = idx === detailStageStep;
                return (
                  <div key={label} className="flex items-center gap-1.5">
                    <span
                      className={cn(
                        "inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold",
                        done
                          ? "bg-emerald-600 text-white"
                          : current
                            ? "bg-blue-600 text-white"
                            : "bg-surface-hover text-fg-muted"
                      )}
                    >
                      {done ? "✓" : idx + 1}
                    </span>
                    <span className={cn("whitespace-nowrap", done || current ? "font-semibold text-fg" : "text-fg-muted")}>
                      {label}
                    </span>
                    {idx < STAGE_STEPS.length - 1 && <ChevronRight className="h-3.5 w-3.5 text-fg-muted" />}
                  </div>
                );
              })}
            </div>

            {/* 主操作区 */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {!detail.summaryRestricted && auth.hasPermission("biz_real_estate:followup") && (
                  <>
                    <Button size="xs" variant="primary" onClick={openFollowUpModal}>
                      记跟进
                    </Button>
                    {auth.hasPermission("biz_real_estate:trade") && (
                      <Button size="xs" variant="soft" onClick={() => setFilingDialogVisible(true)}>
                        一键报备
                      </Button>
                    )}
                  </>
                )}
                {!detail.summaryRestricted && auth.hasPermission("biz_real_estate:visit") && (
                  <Button size="xs" variant="outline" onClick={() => emitScheduleVisit(detail.id)}>
                    约带看
                  </Button>
                )}
                {!detail.summaryRestricted && auth.hasPermission("biz_real_estate:ai") && (
                  <Button size="xs" variant="outline" onClick={() => emitGoMatch(detail.id)}>
                    帮选房
                  </Button>
                )}
                {!detail.summaryRestricted && auth.hasPermission("biz_real_estate:trade") && (
                  <Button size="xs" variant="outline" onClick={() => emitGoTrade(detail.id)}>
                    报价/认购
                  </Button>
                )}
                <Button
                  size="xs"
                  variant="link"
                  onClick={() => {
                    setAiCopilotOppId(detail.id);
                    setAiCopilotOppTitle(detail.title);
                    setAiCopilotVisible(true);
                  }}
                >
                  AI 副驾驶
                </Button>
              </div>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="xs" variant="outline">
                    更多操作 ▾
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    onSelect={() => {
                      setAiProposalOppId(detail.id);
                      setAiProposalOppTitle(detail.title);
                      setAiProposalVisible(true);
                    }}
                  >
                    生成 AI 购房方案
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setDetailTab("workphone")}>微信与通话留痕</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setDetailTab("timeline")}>全流程时间轴</DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onSelect={() => {
                      void ensureTeamChoices();
                      setAssignDialogVisible(true);
                    }}
                  >
                    派单 / 转交同事
                  </DropdownMenuItem>
                  {detail.primaryCustomerId && !detail.summaryRestricted && (
                    <DropdownMenuItem
                      onSelect={() => navigate(`/crm/customer?customerId=${detail.primaryCustomerId}`)}
                    >
                      查看 CRM 客户档案
                    </DropdownMenuItem>
                  )}
                  {!detail.summaryRestricted && (
                    <DropdownMenuItem
                      onSelect={() =>
                        void handleToggleVisibility(
                          detail.visibilityScope === "SUMMARY_ONLY" ? "PUBLIC" : "SUMMARY_ONLY"
                        )
                      }
                    >
                      {detail.visibilityScope === "SUMMARY_ONLY" ? "改为公开详情" : "设为仅摘要可见"}
                    </DropdownMenuItem>
                  )}
                  {!detail.summaryRestricted && auth.hasPermission("biz_real_estate:pool") && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        className="text-danger focus:text-danger"
                        onSelect={() => void openDrop()}
                      >
                        投入公海
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>

            <SegmentedTabs<DetailTab>
              size="sm"
              value={detailTab === "deal" && detail.summaryRestricted ? "profile" : detailTab}
              onChange={setDetailTab}
              options={[
                ...(!detail.summaryRestricted && auth.hasPermission("biz_real_estate:query")
                  ? [{ value: "deal" as const, label: "成交作战" }] : []),
                { value: "profile", label: "档案" },
                { value: "timeline", label: `全流程 (${timelineEvents.length})` },
                { value: "members", label: "家庭诉求" },
                { value: "followups", label: "跟进复盘" },
                { value: "dedup", label: "查重合并" },
                { value: "situation", label: "购房汇总" },
                { value: "workphone", label: "微信录音" }
              ]}
            />

            {detailTab === "deal" && !detail.summaryRestricted && detailVisible && auth.hasPermission("biz_real_estate:query") && (
              <div className="space-y-2 text-xs">
                  <SalesBriefCard key={detail.id + "-" + detail.version} id={detail.id}
                    openAdvisor={()=>navigate("/apps/real_estate/matching/selection?opportunityId="+detail.id+"&panel=advisor")}
                    profile={detail} onSaved={() => {
                      toast.success("跟进和勾选项已保存");
                      void invalidateReDomain(qc, ["opportunities", { opportunityDetail: detail.id }]);
                      void openDetail(detail.id, "deal");
                      void loadOpportunities();
                    }}
                    can={(permission) => auth.hasPermission("biz_real_estate:" + permission)}
                    onAction={(action, view) => {
                      if (action === "MATCH") emitGoMatch(detail.id);
                      if (action === "VISIT") emitScheduleVisit(detail.id);
                      if (action === "TRADE") emitGoTrade(detail.id);
                      if (action === "FOLLOW") {
                        openFollowUpModal();
                        setFollowUpForm((f) => ({ ...f, nextAction: view.nextAction, nextDueAt: view.nextDueAt || "" }));
                      }
                    }} />
                <div className="flex flex-wrap gap-2">
                  <Button size="xs" variant="outline" onClick={() => setDetailTab("profile")}>核对档案</Button>
                  <Button size="xs" variant="outline" onClick={() => setDetailTab("members")}>家庭诉求</Button>
                  <Button size="xs" variant="outline" onClick={() => setDetailTab("timeline")}>查看完整时间轴</Button>
                </div>
              </div>
            )}
            {(detailTab === "profile" || (detailTab === "deal" && detail.summaryRestricted)) && (
              <div className="flex flex-col gap-3.5 text-xs">
                {latestRecommendation && !detail.summaryRestricted && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface-subtle px-3.5 py-3">
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-semibold text-fg">智能匹配房源概览</div>
                      {latestRecommendation.status !== "ACTIVE" ? (
                        <div className="mt-1 text-fg-muted">
                          {latestRecommendation.invalidReason || "房态或客户需求已更新，可重新匹配推荐房源。"}
                        </div>
                      ) : !latestRecommendation.topRecommendations?.length ? (
                        <div className="mt-1 text-fg-muted">
                          暂未命中匹配房源，可前往选房工作台调整条件或手动推荐。
                        </div>
                      ) : (
                        <div className="mt-1 flex flex-col gap-1">
                          {latestRecommendation.topRecommendations.slice(0, 2).map((item: any) => (
                            <div key={item.unit.id} className="flex flex-wrap items-center gap-2 text-fg-secondary">
                              <strong className="text-fg">
                                {item.projectName} · {item.unit.unitLabel}
                              </strong>
                              <span>
                                {item.unit.layoutText} ·{" "}
                                {formatCompactBudget(item.unit.totalPrice, undefined).replace("起", "")}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    <Button size="xs" variant="soft" onClick={() => emitGoMatch(detail.id)}>
                      打开选房工作台
                    </Button>
                  </div>
                )}

                <SurfaceCard padding="md">
                  <div className="flex flex-col gap-3">
                    <div>
                      <label className="mb-1 block font-medium text-fg-secondary">购房需求标题 *</label>
                      <Input
                        value={editForm.title}
                        onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                        placeholder="如：海淀区学区改善三居"
                      />
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block font-medium text-fg-secondary">当前所处阶段</label>
                        <Select
                          value={editForm.stage}
                          onValueChange={(v) => setEditForm({ ...editForm, stage: v })}
                          options={STAGE_OPTIONS}
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-medium text-fg-secondary">客户意向度</label>
                        <div className="flex h-9 items-center">
                          <StarRating
                            value={editForm.intentLevel}
                            onChange={(v) => setEditForm({ ...editForm, intentLevel: v })}
                          />
                        </div>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block font-medium text-fg-secondary">购房目的</label>
                        <Select
                          placeholder="待确认"
                          value={editForm.purpose}
                          onValueChange={(v) => setEditForm({ ...editForm, purpose: v })}
                          options={[
                            { value: "SELF_USE", label: "首次自住刚需" },
                            { value: "IMPROVE", label: "学区/改善置换" },
                            { value: "INVEST", label: "资产配置/投资" }
                          ]}
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-medium text-fg-secondary">付款意向</label>
                        <Select
                          placeholder="待确认"
                          value={editForm.paymentMethod}
                          onValueChange={(v) => setEditForm({ ...editForm, paymentMethod: v })}
                          options={[
                            { value: "MORTGAGE", label: "商业/组合按揭" },
                            { value: "FULL", label: "全款购置" },
                            { value: "INSTALLMENT", label: "首付分期" }
                          ]}
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block font-medium text-fg-secondary">最低预算（元）</label>
                        <ReMoneyInput
                          value={editForm.budgetMin}
                          onChange={(v) => setEditForm({ ...editForm, budgetMin: v })}
                          placeholder="最低预算"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-medium text-fg-secondary">最高预算（元）</label>
                        <ReMoneyInput
                          value={editForm.budgetMax}
                          onChange={(v) => setEditForm({ ...editForm, budgetMax: v })}
                          placeholder="最高预算"
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <Switch
                        checked={editForm.oldHomeSaleDependent}
                        onCheckedChange={(v) => setEditForm({ ...editForm, oldHomeSaleDependent: v })}
                        label="需先卖旧房筹款"
                      />
                      {editForm.oldHomeSaleDependent && (
                        <Input
                          className="min-w-[200px] flex-1"
                          value={editForm.oldHomeNotes}
                          onChange={(e) => setEditForm({ ...editForm, oldHomeNotes: e.target.value })}
                          placeholder="旧房小区/挂牌价及进展备注"
                        />
                      )}
                    </div>
                    <div>
                      <label className="mb-1 block font-medium text-fg-secondary">下一步跟进计划</label>
                      <Input
                        value={editForm.nextAction}
                        onChange={(e) => setEditForm({ ...editForm, nextAction: e.target.value })}
                        placeholder="如：周六安排全家二看 12# 样板间"
                      />
                    </div>
                    <div className="pt-1">
                      <Button variant="primary" size="sm" loading={saving} onClick={() => void saveDetailEdits()}>
                        保存客户需求修改
                      </Button>
                    </div>
                  </div>
                </SurfaceCard>

                {detailContributions.length > 0 && (
                  <SurfaceCard padding="md">
                    <strong className="mb-2.5 block text-sm text-fg">业绩贡献分拆链</strong>
                    <div className="overflow-x-auto rounded-lg border border-line">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-line bg-surface-subtle text-fg-muted">
                            <th className="w-[130px] px-2.5 py-1.5 font-medium">贡献角色</th>
                            <th className="w-[120px] px-2.5 py-1.5 font-medium">人员</th>
                            <th className="w-[100px] px-2.5 py-1.5 font-medium">参考权重%</th>
                            <th className="px-2.5 py-1.5 font-medium">依据</th>
                          </tr>
                        </thead>
                        <tbody>
                          {detailContributions.map((c, idx) => (
                            <tr key={idx} className="border-b border-line-subtle last:border-b-0">
                              <td className="px-2.5 py-1.5">{c.roleType}</td>
                              <td className="px-2.5 py-1.5">{c.userName}</td>
                              <td className="px-2.5 py-1.5 tabular-nums">{c.weightPct}</td>
                              <td className="px-2.5 py-1.5 text-fg-secondary">{c.note}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </SurfaceCard>
                )}
              </div>
            )}

            {/* Tab 2: 全流程时间轴 + 全周期 AI 研判 */}
            {detailTab === "timeline" && (
              <div className="flex flex-col gap-3">
                {!detail.summaryRestricted && <ReCustomerFullJourneyAiCard opportunityId={detail.id} />}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { key: "ALL", label: "全部", count: timelineEvents.length },
                        { key: "VISIT", label: "带看与到访", count: timelineEvents.filter((e) => e.eventType === "VISIT").length },
                        { key: "FOLLOWUP", label: "跟进记录", count: timelineEvents.filter((e) => e.eventType === "FOLLOWUP").length },
                        {
                          key: "DISPATCH",
                          label: "建档与下发",
                          count: timelineEvents.filter((e) => ["CREATE", "DISPATCH", "REASSIGN"].includes(e.eventType)).length
                        },
                        { key: "ORDER", label: "认购签约", count: timelineEvents.filter((e) => e.eventType === "ORDER").length }
                      ] as const
                    ).map((p) => (
                      <button
                        key={p.key}
                        type="button"
                        onClick={() => setTimelineFilter(p.key)}
                        className={cn(
                          "inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium",
                          timelineFilter === p.key
                            ? "border-brand-border bg-brand-soft text-brand-text"
                            : "border-line bg-surface-subtle text-fg-secondary"
                        )}
                      >
                        <span>{p.label}</span>
                        <span className="tabular-nums opacity-85">{p.count}</span>
                      </button>
                    ))}
                  </div>
                  <Button size="xs" variant="outline" loading={timelineLoading} onClick={() => void loadTimeline(detail.id)}>
                    刷新链路
                  </Button>
                </div>

                {!filteredTimelineEvents.length ? (
                  <EmptyState title="该分类下暂无流转记录" />
                ) : (
                  <div className="flex flex-col gap-3 border-l-2 border-line pl-4">
                    {filteredTimelineEvents.map((ev) => (
                      <div key={ev.eventId} className="relative">
                        <span
                          className={cn(
                            "absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-surface",
                            ev.status === "NO_SHOW" || ev.badgeType === "danger"
                              ? "bg-red-500"
                              : ev.badgeType === "success"
                                ? "bg-emerald-500"
                                : ev.badgeType === "warning"
                                  ? "bg-amber-500"
                                  : "bg-blue-600"
                          )}
                        />
                        <div className="mb-1 text-[11px] tabular-nums text-fg-muted">
                          {ev.occurredAt ? String(ev.occurredAt).replace("T", " ").slice(0, 16) : "-"}
                        </div>
                        <div
                          className={cn(
                            "rounded-xl border p-3",
                            ev.status === "NO_SHOW" ? "border-red-200 bg-red-50" : "border-line bg-surface"
                          )}
                        >
                          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <StatusBadge tone={timelineTone(ev.badgeType)}>{ev.statusLabel}</StatusBadge>
                              <strong className="text-[13.5px] text-fg">{ev.title}</strong>
                            </div>
                            <span className="text-xs text-fg-muted">经办：{ev.operatorName || "-"}</span>
                          </div>
                          <div className="text-[13px] leading-relaxed text-fg-secondary">{ev.summary}</div>
                          {ev.status === "NO_SHOW" && (
                            <div className="mt-2 flex items-center gap-2 border-t border-dashed border-red-300 pt-2">
                              <Button size="xs" variant="outline" onClick={() => emitScheduleVisit(detail.id)}>
                                再约一次带看
                              </Button>
                              <Button size="xs" variant="link" onClick={openFollowUpModal}>
                                补录未到原因跟进
                              </Button>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Tab 3: 家庭成员与共同诉求 */}
            {detailTab === "members" && (
              <div className="flex flex-col gap-3 text-xs">
                <div className="overflow-x-auto rounded-lg border border-line">
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr className="border-b border-line bg-surface-subtle text-fg-muted">
                        <th className="w-[110px] px-2.5 py-2 font-medium">成员称谓</th>
                        <th className="w-[140px] px-2.5 py-2 font-medium">角色</th>
                        <th className="min-w-[180px] px-2.5 py-2 font-medium">联系方式与时段</th>
                        <th className="w-[80px] px-2.5 py-2 font-medium">勿扰</th>
                        <th className="w-[145px] px-2.5 py-2 font-medium">操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(detail.familyMembers || []).map((row) => (
                        <tr key={row.id} className="border-b border-line-subtle last:border-b-0">
                          <td className="px-2.5 py-2 font-medium text-fg">{row.salutation}</td>
                          <td className="px-2.5 py-2 text-fg-secondary">
                            {(row.roles || []).map((r) => formatEnumLabel(r)).join(" / ") || "-"}
                          </td>
                          <td className="px-2.5 py-2">
                            <div className="tabular-nums text-fg">
                              {revealedPhones[row.id] || row.mobileMasked || "无电话成员"}
                            </div>
                            <div className="text-[11px] text-fg-muted">
                              {row.preferredChannel || "方式待确认"} · {row.contactWindow || "时段待确认"}
                            </div>
                          </td>
                          <td className="px-2.5 py-2">
                            <StatusBadge tone={row.dndEnabled ? "danger" : "success"}>
                              {row.dndEnabled ? "勿扰" : "可联系"}
                            </StatusBadge>
                          </td>
                          <td className="px-2.5 py-2 whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              {row.hasMobile && !revealedPhones[row.id] && (
                                <Button size="xs" variant="link" onClick={() => void handleRevealPhone(row.id)}>
                                  查看明文
                                </Button>
                              )}
                              {auth.hasPermission("biz_real_estate:governance") && row.salutation !== "已匿名成员" && (
                                <Button
                                  size="xs"
                                  variant="link"
                                  className="text-danger"
                                  onClick={() => setAnonymizeMemberId(row.id)}
                                >
                                  脱敏
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <SurfaceCard padding="sm">
                  <strong className="mb-2 block text-[13px] text-fg">添加家庭决策/同住成员</strong>
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      className="h-8 w-[110px]"
                      value={newMemberForm.salutation}
                      onChange={(e) => setNewMemberForm({ ...newMemberForm, salutation: e.target.value })}
                      placeholder="如：父母/配偶"
                    />
                    <Input
                      className="h-8 w-[130px]"
                      value={newMemberForm.mobile}
                      onChange={(e) => setNewMemberForm({ ...newMemberForm, mobile: e.target.value })}
                      placeholder="无须电话可留空"
                    />
                    <div className="w-[120px]">
                      <Select
                        size="sm"
                        value={newMemberForm.preferredChannel || "__NONE__"}
                        onValueChange={(v) =>
                          setNewMemberForm({ ...newMemberForm, preferredChannel: v === "__NONE__" ? "" : v })
                        }
                        placeholder="方式待确认"
                        options={[
                          { value: "__NONE__", label: "方式待确认" },
                          { value: "电话", label: "电话" },
                          { value: "微信", label: "微信" },
                          { value: "短信", label: "短信" }
                        ]}
                      />
                    </div>
                    <Input
                      className="h-8 w-[140px]"
                      value={newMemberForm.contactWindow}
                      onChange={(e) => setNewMemberForm({ ...newMemberForm, contactWindow: e.target.value })}
                      placeholder="方便联系时段"
                    />
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    <span className="text-fg-muted">角色：</span>
                    {MEMBER_ROLE_OPTIONS.map((r) => (
                      <label key={r.value} className="inline-flex cursor-pointer items-center gap-1">
                        <input
                          type="checkbox"
                          checked={newMemberForm.roles.includes(r.value)}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? [...newMemberForm.roles, r.value]
                              : newMemberForm.roles.filter((x) => x !== r.value);
                            setNewMemberForm({ ...newMemberForm, roles: next });
                          }}
                        />
                        <span>{r.label}</span>
                      </label>
                    ))}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="inline-flex cursor-pointer items-center gap-1">
                        <input
                          type="checkbox"
                          checked={newMemberForm.contactConsent}
                          onChange={(e) => setNewMemberForm({ ...newMemberForm, contactConsent: e.target.checked })}
                        />
                        <span>该成员本人已口头同意联系与选房</span>
                      </label>
                      <label className="inline-flex cursor-pointer items-center gap-1">
                        <input
                          type="checkbox"
                          checked={newMemberForm.dndEnabled}
                          onChange={(e) => setNewMemberForm({ ...newMemberForm, dndEnabled: e.target.checked })}
                        />
                        <span>设为勿扰</span>
                      </label>
                    </div>
                    <Button size="xs" variant="primary" onClick={() => void submitNewMember()}>
                      添加成员
                    </Button>
                  </div>
                </SurfaceCard>

                <div className="overflow-x-auto rounded-lg border border-line">
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr className="border-b border-line bg-surface-subtle text-fg-muted">
                        <th className="w-[110px] px-2.5 py-2 font-medium">提出人</th>
                        <th className="w-[95px] px-2.5 py-2 font-medium">分类</th>
                        <th className="w-[95px] px-2.5 py-2 font-medium">刚性度</th>
                        <th className="px-2.5 py-2 font-medium">诉求内容</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(detail.preferences || []).map((row) => (
                        <tr key={row.id} className="border-b border-line-subtle last:border-b-0">
                          <td className="px-2.5 py-2">{row.proposerLabel || "-"}</td>
                          <td className="px-2.5 py-2 text-fg-muted">{formatEnumLabel(row.category)}</td>
                          <td className="px-2.5 py-2">{requirementLevelLabel(row.requirementLevel)}</td>
                          <td className="px-2.5 py-2 text-fg">{row.content}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="w-[115px]">
                    <Select
                      size="sm"
                      value={newPrefForm.proposerLabel}
                      onValueChange={(v) => setNewPrefForm({ ...newPrefForm, proposerLabel: v })}
                      options={[
                        { value: "全家共同", label: "全家共同" },
                        ...(detail.familyMembers || []).map((m) => ({ value: m.salutation, label: m.salutation }))
                      ]}
                    />
                  </div>
                  <div className="w-[110px]">
                    <Select
                      size="sm"
                      value={newPrefForm.requirementLevel}
                      onValueChange={(v) => setNewPrefForm({ ...newPrefForm, requirementLevel: v })}
                      options={[
                        { value: "REQUIRED", label: "必须满足" },
                        { value: "PREFERRED", label: "优先考虑" },
                        { value: "EXCLUDED", label: "明确排除" }
                      ]}
                    />
                  </div>
                  <Input
                    className="h-8 min-w-[180px] flex-1"
                    value={newPrefForm.content}
                    onChange={(e) => setNewPrefForm({ ...newPrefForm, content: e.target.value })}
                    placeholder="录入新诉求（如：排除一楼和临街房）"
                  />
                  <Button size="xs" variant="primary" onClick={() => void submitNewPreference()}>
                    记录诉求
                  </Button>
                </div>
              </div>
            )}

            {/* Tab 4: 跟进历史 + AI 口述复盘 + 现场录音 */}
            {detailTab === "followups" && (
              <div className="flex flex-col gap-3">
                <SurfaceCard padding="md">
                  <div className="mb-2.5 flex items-center justify-between gap-2">
                    <strong className="text-sm text-fg">跟进记录</strong>
                    {!detail.summaryRestricted && auth.hasPermission("biz_real_estate:followup") && (
                      <Button size="xs" variant="primary" onClick={openFollowUpModal}>
                        记一次跟进
                      </Button>
                    )}
                  </div>
                  {detail.summaryRestricted ? (
                    <p className="text-xs text-fg-muted">当前只可查看客户摘要</p>
                  ) : (
                    <ReFollowUpHistory key={detail.id} opportunityId={detail.id} revision={detailRevision} />
                  )}
                </SurfaceCard>

                {!detail.summaryRestricted && (
                  <>
                    {allowRecap && <SurfaceCard padding="md">
                      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                        <strong className="text-sm text-fg">文字复盘</strong>
                        <span className="text-xs text-fg-muted">
                          默认在工作区内整理，经核对后写入正式跟进
                        </span>
                      </div>
                      <Textarea
                        rows={3}
                        value={aiTranscript}
                        disabled={extracting}
                        onChange={(e) => { setAiTranscript(e.target.value); setApprovedText(false); setAiDraft(null); }}
                        placeholder="输入顾问本人的带看手记，请去除姓名和联系方式"
                        className="mb-2.5"
                      />
                      {modelPermission === detail.id && <label className="mb-2 flex items-center gap-2 text-xs text-fg-secondary">
                        <input type="checkbox" disabled={extracting} checked={approvedText} onChange={e => setApprovedText(e.target.checked)} />
                        已去除个人识别信息，仅本次允许将上述文字发给获准模型整理，占用一次文字额度
                      </label>}
                      <Button size="xs" variant="primary" disabled={extracting} onClick={() => void runAiRecap()}>
                        {approvedText && modelPermission === detail.id ? "用模型整理" : "本地整理草稿"}
                      </Button>

                      {aiDraft && (
                        <div className="mt-3 flex flex-col gap-2.5 rounded-lg border border-line bg-surface-subtle p-3 text-xs">
                          <p className="m-0 text-fg-muted">
                            {["rule-fallback", "manual-review"].includes(aiDraft.modelId || "")
                              ? "口述摘录，待人工核对"
                              : "AI 模型整理，待人工核对"}
                          </p>
                          <div>
                            <label className="mb-1 block font-medium text-fg-secondary">写入本次跟进的内容</label>
                            <Textarea
                              rows={2}
                              value={aiEditedSummary}
                              onChange={(e) => setAiEditedSummary(e.target.value)}
                            />
                          </div>
                          {recapFields.preferences.length > 0 && (
                            <div>
                              <label className="mb-1 block font-medium text-fg-secondary">勾选已核实的客户需求</label>
                              <div className="flex flex-wrap gap-2.5">
                                {recapFields.preferences.map((q) => (
                                  <label key={q} className="inline-flex cursor-pointer items-center gap-1">
                                    <input
                                      type="checkbox"
                                      checked={selectedNeeds.includes(q)}
                                      onChange={(e) =>
                                        setSelectedNeeds((prev) =>
                                          e.target.checked ? [...prev, q] : prev.filter((x) => x !== q)
                                        )
                                      }
                                    />
                                    <span>{q}</span>
                                  </label>
                                ))}
                              </div>
                            </div>
                          )}
                          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                            <div>
                              <label className="mb-1 block font-medium text-fg-secondary">已约定的下一步</label>
                              <Input
                                value={recapNextAction}
                                onChange={(e) => setRecapNextAction(e.target.value)}
                                placeholder="没有约定可留空"
                              />
                            </div>
                            <div>
                              <label className="mb-1 block font-medium text-fg-secondary">下次联系时间</label>
                              <Input
                                type="datetime-local"
                                value={recapDueAt}
                                onChange={(e) => setRecapDueAt(e.target.value)}
                              />
                            </div>
                          </div>
                          <div>
                            <Button size="xs" variant="primary" onClick={() => void confirmAiRecap()}>
                              核对写入正式跟进
                            </Button>
                          </div>
                        </div>
                      )}
                    </SurfaceCard>}

                    <div className="overflow-hidden rounded-xl border border-line bg-surface">
                      <button
                        type="button"
                        onClick={() => setRecordingExpanded((v) => !v)}
                        className="flex w-full cursor-pointer items-center justify-between px-4 py-3 text-left text-xs font-semibold text-fg hover:bg-surface-subtle"
                      >
                        <span>现场录音与带看手记（点击展开）</span>
                        <ChevronDown className={cn("h-4 w-4 transition-transform", recordingExpanded && "rotate-180")} />
                      </button>
                      {recordingExpanded && (
                        <div className="border-t border-line-subtle p-4">
                          <ReVisitRecordingPanel
                            key={detail.id}
                            opportunityId={detail.id}
                            onConfirmed={() => void openDetail(detail.id, "followups")}
                          />
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Tab 5: 查重与合并 */}
            {detailTab === "dedup" && (
              <div className="flex flex-col gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    className="h-8 w-[240px]"
                    value={dedupMobileInput}
                    onChange={(e) => setDedupMobileInput(e.target.value)}
                    placeholder="输入手机号核验撞单/重号档案"
                  />
                  <Button size="xs" variant="primary" onClick={() => void runDedupSearch()}>
                    查询重号档案
                  </Button>
                </div>

                {dedupSearchResults.length > 0 && (
                  <div className="overflow-x-auto rounded-lg border border-line">
                    <table className="w-full border-collapse text-left">
                      <thead>
                        <tr className="border-b border-line bg-surface-subtle text-fg-muted">
                          <th className="w-[120px] px-2.5 py-2 font-medium">称呼</th>
                          <th className="w-[130px] px-2.5 py-2 font-medium">脱敏电话</th>
                          <th className="w-[120px] px-2.5 py-2 font-medium">原负责人</th>
                          <th className="px-2.5 py-2 font-medium">一键关联</th>
                        </tr>
                      </thead>
                      <tbody>
                        {dedupSearchResults.map((row) => {
                          const canMerge = Boolean(
                            (row.accessibleToViewer ?? (row as any).accessible) && row.customerId
                          );
                          return (
                            <tr key={row.memberId} className="border-b border-line-subtle last:border-b-0">
                              <td className="px-2.5 py-2 font-medium">{row.salutation}</td>
                              <td className="px-2.5 py-2 tabular-nums">{row.mobileMasked || "-"}</td>
                              <td className="px-2.5 py-2 text-fg-secondary">{row.ownerHint || "-"}</td>
                              <td className="px-2.5 py-2">
                                {canMerge && (
                                  <div className="inline-flex gap-2">
                                    <Button
                                      size="xs"
                                      variant="link"
                                      onClick={() => requestQuickMerge(row.customerId, "SAME_PERSON")}
                                    >
                                      合并为同一客户
                                    </Button>
                                    <Button
                                      size="xs"
                                      variant="link"
                                      className="text-emerald-600"
                                      onClick={() => requestQuickMerge(row.customerId, "SAME_FAMILY")}
                                    >
                                      关联同家庭
                                    </Button>
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                <div className="overflow-x-auto rounded-lg border border-line">
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr className="border-b border-line bg-surface-subtle text-fg-muted">
                        <th className="w-[75px] px-2.5 py-2 font-medium">记录ID</th>
                        <th className="w-[120px] px-2.5 py-2 font-medium">关系</th>
                        <th className="w-[100px] px-2.5 py-2 font-medium">状态</th>
                        <th className="px-2.5 py-2 font-medium">依据</th>
                        <th className="w-[110px] px-2.5 py-2 font-medium">操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {mergeHistories.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-6 text-center text-fg-muted">
                            暂无历史合并记录
                          </td>
                        </tr>
                      ) : (
                        mergeHistories.map((row) => (
                          <tr key={row.id} className="border-b border-line-subtle last:border-b-0">
                            <td className="px-2.5 py-2 tabular-nums">{row.id}</td>
                            <td className="px-2.5 py-2">{formatEnumLabel(row.relationChoice)}</td>
                            <td className="px-2.5 py-2">{formatEnumLabel(row.status)}</td>
                            <td className="px-2.5 py-2 text-fg-secondary">{row.reason}</td>
                            <td className="px-2.5 py-2">
                              {row.status === "MERGED" && (
                                <Button
                                  size="xs"
                                  variant="link"
                                  className="text-amber-600"
                                  onClick={() => void handleUnmerge(row.id)}
                                >
                                  拆回独立
                                </Button>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Tab 6: 一页购房情况汇总 */}
            {detailTab === "situation" && (
              <CustomerSituationPane defaultOpportunityId={detail.id} opportunities={rows} />
            )}

            {/* Tab 7: 微信与工作机通话留痕 */}
            {detailTab === "workphone" && (
              <ReCustomerCommPanel
                opportunityId={detail.id}
                customerName={detail.title}
                onSynced={() => void loadTimeline(detail.id)}
              />
            )}
          </div>
        )}
      </WorkspaceDrawer>

      {/* 新建客户弹窗 */}
      <ModalDialog
        open={createVisible}
        onOpenChange={setCreateVisible}
        title="极速登记新客户（填核心 4 项即可，细节随时可补）"
        maxWidth="600px"
        footer={
          <>
            <Button variant="outline" onClick={() => setCreateVisible(false)}>
              取消
            </Button>
            <Button variant="primary" loading={saving} onClick={() => void submitCreate()}>
              确认建档
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-xs">
          {familyOptions.length > 1 && (
            <div>
              <label className="mb-1 block font-medium text-fg-secondary">购房家庭 *</label>
              <Select
                value={existingFamilyId ? String(existingFamilyId) : "__NONE__"}
                onValueChange={(v) => setExistingFamilyId(v === "__NONE__" ? undefined : Number(v))}
                placeholder="根据已有需求选择家庭"
                options={[
                  { value: "__NONE__", label: "新建家庭档案" },
                  ...familyOptions.map((f) => ({
                    value: String(f.familyId!),
                    label: `${f.title} · 家庭 ${f.familyId}`
                  }))
                ]}
              />
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-fg-secondary">客户称呼 *</label>
              <Input
                value={createForm.customerSalutation}
                onChange={(e) => setCreateForm({ ...createForm, customerSalutation: e.target.value })}
                placeholder="如：陈女士"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-fg-secondary">联系电话</label>
              <Input
                value={createForm.customerMobile || ""}
                onChange={(e) => setCreateForm({ ...createForm, customerMobile: e.target.value })}
                placeholder="输入自动加密查重"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-fg-secondary">获客渠道</label>
              <Select
                value={createForm.sourceType || "UNKNOWN"}
                onValueChange={(v) => setCreateForm({ ...createForm, sourceType: v })}
                options={originChannels}
              />
            </div>
            <div className="flex items-end pb-2">
              <label className="inline-flex cursor-pointer items-center gap-2 select-none">
                <input
                  type="checkbox"
                  checked={primaryContactConsent}
                  onChange={(e) => setPrimaryContactConsent(e.target.checked)}
                />
                <span>客户已同意联系选房</span>
              </label>
            </div>
          </div>

          <div>
            <label className="mb-1 block font-medium text-fg-secondary">预算区间</label>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <ReMoneyInput
                value={createForm.budgetMin}
                onChange={(v) => setCreateForm({ ...createForm, budgetMin: v })}
                placeholder="最低(元)"
              />
              <ReMoneyInput
                value={createForm.budgetMax}
                onChange={(v) => setCreateForm({ ...createForm, budgetMax: v })}
                placeholder="最高(元)"
              />
            </div>
          </div>

          <div className="overflow-hidden rounded-lg border border-line">
            <button
              type="button"
              onClick={() => setCreateExtraOpen((v) => !v)}
              className="flex w-full cursor-pointer items-center justify-between bg-surface-subtle px-3 py-2 text-left font-medium text-fg-secondary"
            >
              <span>购房需求与家庭成员（选填）</span>
              <ChevronDown className={cn("h-4 w-4 transition-transform", createExtraOpen && "rotate-180")} />
            </button>
            {createExtraOpen && (
              <div className="flex flex-col gap-2.5 p-3">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-fg-muted">计划标题</label>
                    <Input
                      value={createForm.title}
                      onChange={(e) => setCreateForm({ ...createForm, title: e.target.value })}
                      placeholder="选填，默认按客户称呼命名"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-fg-muted">来源说明</label>
                    <Input
                      value={createForm.originalSource || ""}
                      onChange={(e) => setCreateForm({ ...createForm, originalSource: e.target.value })}
                      placeholder="选填，如春季展会名单"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-fg-muted">意向户型</label>
                    <Select
                      size="sm"
                      value={hardNeeds.bedrooms || "__ANY__"}
                      onValueChange={(v) => setHardNeeds({ ...hardNeeds, bedrooms: v === "__ANY__" ? "" : v })}
                      options={[
                        { value: "__ANY__", label: "室数不限" },
                        ...Array.from({ length: 9 }, (_, i) => ({ value: `${i + 1}室`, label: `${i + 1}室` }))
                      ]}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-fg-muted">产品类型</label>
                    <Select
                      size="sm"
                      value={hardNeeds.product || "__ANY__"}
                      onValueChange={(v) => setHardNeeds({ ...hardNeeds, product: v === "__ANY__" ? "" : v })}
                      options={[
                        { value: "__ANY__", label: "类型不限" },
                        ...PRODUCT_TYPES.map((t) => ({ value: t, label: t }))
                      ]}
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-fg-muted">面积(㎡)</label>
                  <div className="flex items-center gap-2">
                    <Input
                      type="number"
                      min={1}
                      value={hardNeeds.minArea}
                      onChange={(e) => setHardNeeds({ ...hardNeeds, minArea: e.target.value })}
                      placeholder="至少"
                      className="w-28"
                    />
                    <span>~</span>
                    <Input
                      type="number"
                      min={1}
                      value={hardNeeds.maxArea}
                      onChange={(e) => setHardNeeds({ ...hardNeeds, maxArea: e.target.value })}
                      placeholder="至多"
                      className="w-28"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-fg-muted">意向楼盘（支持多选）</label>
                  <div className="mb-1.5 flex gap-2">
                    <Input
                      className="h-8"
                      value={projectSearchKw}
                      onChange={(e) => {
                        setProjectSearchKw(e.target.value);
                        void findProjects(e.target.value);
                      }}
                      placeholder="输入案名或编码搜索"
                    />
                  </div>
                  {chosenProjects.length > 0 && (
                    <div className="mb-1.5 flex flex-wrap gap-1.5">
                      {chosenProjects.map((p) => (
                        <StatusBadge key={p.projectCode} tone="primary" className="gap-1">
                          {p.projectName}
                          <button
                            type="button"
                            className="ml-0.5 cursor-pointer hover:text-danger"
                            onClick={() =>
                              setChosenProjects((prev) => prev.filter((x) => x.projectCode !== p.projectCode))
                            }
                          >
                            ×
                          </button>
                        </StatusBadge>
                      ))}
                    </div>
                  )}
                  <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto rounded-md border border-line bg-surface-subtle p-2">
                    {projectChoices.map((p) => {
                      const picked = chosenProjects.some((x) => x.projectCode === p.projectCode);
                      return (
                        <button
                          key={p.projectCode}
                          type="button"
                          onClick={() =>
                            setChosenProjects((prev) =>
                              picked ? prev.filter((x) => x.projectCode !== p.projectCode) : [...prev, p]
                            )
                          }
                          className={cn(
                            "cursor-pointer rounded border px-2 py-0.5 text-[11px]",
                            picked
                              ? "border-brand bg-brand-soft text-brand-text"
                              : "border-line bg-surface text-fg-secondary"
                          )}
                        >
                          {p.projectName} · {p.projectCode}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {createMembers.map((member, index) => (
                  <div key={index} className="grid grid-cols-1 gap-2 rounded-md border border-line-subtle p-2 sm:grid-cols-[120px_1fr_auto]">
                    <Input
                      className="h-8"
                      value={member.salutation}
                      onChange={(e) => {
                        const next = [...createMembers];
                        next[index] = { ...member, salutation: e.target.value };
                        setCreateMembers(next);
                      }}
                      placeholder="配偶 / 母亲"
                    />
                    <Input
                      className="h-8"
                      value={member.preference}
                      onChange={(e) => {
                        const next = [...createMembers];
                        next[index] = { ...member, preference: e.target.value };
                        setCreateMembers(next);
                      }}
                      placeholder="成员诉求，如：不希望西晒"
                    />
                    {createMembers.length > 1 && (
                      <Button
                        size="xs"
                        variant="link"
                        className="text-danger"
                        onClick={() => setCreateMembers((prev) => prev.filter((_, i) => i !== index))}
                      >
                        移除
                      </Button>
                    )}
                  </div>
                ))}
                <div>
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => setCreateMembers((prev) => [...prev, { salutation: "", preference: "" }])}
                  >
                    + 再添一位家庭成员
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </ModalDialog>

      {/* 记跟进弹窗 */}
      <ModalDialog
        open={followUpDialogVisible}
        onOpenChange={setFollowUpDialogVisible}
        title="记一次跟进（支持一句话速记）"
        maxWidth="580px"
        footer={
          <>
            <Button variant="outline" onClick={() => setFollowUpDialogVisible(false)}>
              取消
            </Button>
            <Button variant="primary" onClick={() => void submitFollowUp()}>
              保存跟进
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-xs">
          <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2.5">
            <div className="mb-1.5 font-semibold text-sky-700">一句话速记</div>
            <div className="flex gap-2">
              <Input
                className="h-8 flex-1"
                value={quickFollowUpText}
                onChange={(e) => setQuickFollowUpText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") applyQuickFollowUp();
                }}
                placeholder="例：刚微信聊完，客户觉得1704总价略高，约周六带家人复看"
              />
              <Button size="xs" variant="soft" onClick={applyQuickFollowUp}>
                智能填表
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-fg-secondary">联系渠道</label>
              <SegmentedTabs
                size="sm"
                value={followUpForm.channel}
                onChange={(v) => setFollowUpForm({ ...followUpForm, channel: v })}
                options={[
                  { value: "PHONE", label: "电话" },
                  { value: "WECHAT", label: "微信" },
                  { value: "IN_PERSON", label: "面谈" }
                ]}
              />
            </div>
            <div className="flex items-end pb-1">
              <Switch
                checked={followUpForm.effectiveComm}
                onCheckedChange={(v) => setFollowUpForm({ ...followUpForm, effectiveComm: v })}
                label={followUpForm.effectiveComm ? "有效触达" : "未接/无效"}
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-medium text-fg-secondary">跟进摘要 *</label>
            <Textarea
              rows={3}
              value={followUpForm.quoteOrSummary}
              onChange={(e) => setFollowUpForm({ ...followUpForm, quoteOrSummary: e.target.value })}
              placeholder="记录客户核心反馈或下一步意向"
            />
          </div>

          {!followUpForm.deferred && (
            <>
              <div>
                <label className="mb-1 block font-medium text-fg-secondary">下次计划</label>
                <Input
                  value={followUpForm.nextAction}
                  onChange={(e) => setFollowUpForm({ ...followUpForm, nextAction: e.target.value })}
                  placeholder="如：周六发对比报价单并约复看"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-fg-secondary">提醒时间</label>
                <div className="mb-1.5 flex flex-wrap gap-1.5">
                  <Button size="xs" variant="outline" onClick={() => setQuickFollowUpDue("tomorrow")}>
                    明天上午
                  </Button>
                  <Button size="xs" variant="outline" onClick={() => setQuickFollowUpDue("3days")}>
                    3天后
                  </Button>
                  <Button size="xs" variant="outline" onClick={() => setQuickFollowUpDue("saturday")}>
                    本周六
                  </Button>
                  <Button size="xs" variant="outline" onClick={() => setQuickFollowUpDue("nextMonday")}>
                    下周一
                  </Button>
                </div>
                <Input
                  type="datetime-local"
                  value={followUpForm.nextDueAt}
                  onChange={(e) => setFollowUpForm({ ...followUpForm, nextDueAt: e.target.value })}
                />
              </div>
            </>
          )}

          <div className="overflow-hidden rounded-lg border border-line">
            <button
              type="button"
              onClick={() => setFollowUpExtraOpen((v) => !v)}
              className="flex w-full cursor-pointer items-center justify-between bg-surface-subtle px-3 py-2 text-left font-medium text-fg-secondary"
            >
              <span>阶段、星级与异议（选填）</span>
              <ChevronDown className={cn("h-4 w-4 transition-transform", followUpExtraOpen && "rotate-180")} />
            </button>
            {followUpExtraOpen && (
              <div className="flex flex-col gap-2.5 p-3">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-fg-muted">推进阶段</label>
                    <Select
                      size="sm"
                      disabled={["SUBSCRIBED", "SIGNED"].includes(detail?.stage || "")}
                      value={followUpForm.stageAfter || "__KEEP__"}
                      onValueChange={(v) =>
                        setFollowUpForm({ ...followUpForm, stageAfter: v === "__KEEP__" ? "" : v })
                      }
                      options={[
                        { value: "__KEEP__", label: `维持 ${stageLabel(detail?.stage)}` },
                        ...FOLLOWUP_STAGE_OPTIONS
                      ]}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-fg-muted">意向星级</label>
                    <div className="flex h-8 items-center">
                      <StarRating
                        value={followUpForm.intentLevel}
                        onChange={(v) => setFollowUpForm({ ...followUpForm, intentLevel: v })}
                      />
                    </div>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-fg-muted">异议/关注</label>
                  <Input
                    value={followUpForm.interestsAndObjections}
                    onChange={(e) => setFollowUpForm({ ...followUpForm, interestsAndObjections: e.target.value })}
                    placeholder="如：认可户型但顾虑首付时间"
                  />
                </div>
                <Switch
                  checked={followUpForm.deferred}
                  onCheckedChange={(v) => setFollowUpForm({ ...followUpForm, deferred: v })}
                  label="暂缓跟进"
                />
                {followUpForm.deferred && (
                  <Input
                    value={followUpForm.deferReason}
                    onChange={(e) => setFollowUpForm({ ...followUpForm, deferReason: e.target.value })}
                    placeholder="填写暂缓原因"
                  />
                )}
              </div>
            )}
          </div>
        </div>
      </ModalDialog>

      {/* 派单 / 转交弹窗 */}
      <ModalDialog
        open={assignDialogVisible}
        onOpenChange={setAssignDialogVisible}
        title="派单或指定交接同事"
        maxWidth="460px"
        footer={
          <>
            <Button variant="outline" onClick={() => setAssignDialogVisible(false)}>
              取消
            </Button>
            <Button variant="primary" onClick={() => void submitAssign()}>
              发送请求
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-xs">
          <div>
            <label className="mb-1 block font-medium text-fg-secondary">接收人</label>
            <Select
              value={assignForm.toUserId ? String(assignForm.toUserId) : "__NONE__"}
              onValueChange={(v) => setAssignForm({ ...assignForm, toUserId: v === "__NONE__" ? undefined : Number(v) })}
              options={[
                { value: "__NONE__", label: "请选择接收同事" },
                ...teamChoices.map((u) => ({ value: String(u.id), label: u.nickname || u.username }))
              ]}
            />
          </div>
          <div>
            <label className="mb-1 block font-medium text-fg-secondary">模式</label>
            <div className="flex gap-4">
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="radio"
                  name="opp-assign-mode"
                  checked={assignForm.transferMode === "ASSIGN"}
                  onChange={() => setAssignForm({ ...assignForm, transferMode: "ASSIGN" })}
                />
                <span>公司派单</span>
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="radio"
                  name="opp-assign-mode"
                  checked={assignForm.transferMode === "TRANSFER"}
                  onChange={() => setAssignForm({ ...assignForm, transferMode: "TRANSFER" })}
                />
                <span>离职/协作交接</span>
              </label>
            </div>
          </div>
          <div>
            <label className="mb-1 block font-medium text-fg-secondary">说明</label>
            <Input
              value={assignForm.reason}
              onChange={(e) => setAssignForm({ ...assignForm, reason: e.target.value })}
            />
          </div>
        </div>
      </ModalDialog>

      {/* 投入公海弹窗 */}
      <ModalDialog
        open={dropDialogVisible}
        onOpenChange={setDropDialogVisible}
        title="将客户投入公海"
        maxWidth="460px"
        footer={
          <>
            <Button variant="outline" onClick={() => setDropDialogVisible(false)}>
              取消
            </Button>
            <Button
              variant="danger"
              loading={saving}
              disabled={!dropPool || !dropReason.trim()}
              onClick={() => void submitDropToPool()}
            >
              确认投入公海
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-xs">
          <p className="m-0 text-[13px] font-semibold text-fg">
            {dropTargetOpp?.title || detail?.title} · {dropTargetOpp?.opportunityCode || detail?.opportunityCode}
          </p>
          <div>
            <label className="mb-1 block font-medium text-fg-secondary">目标公海 *</label>
            <Select
              value={dropPool ? String(dropPool) : "__NONE__"}
              onValueChange={(v) => setDropPool(v === "__NONE__" ? undefined : Number(v))}
              options={[
                { value: "__NONE__", label: "请选择目标公海" },
                ...poolChoices.map((p) => ({ value: String(p.id), label: p.poolName }))
              ]}
            />
          </div>
          <div>
            <label className="mb-1 block font-medium text-fg-secondary">投入公海原因 *</label>
            <div className="mb-1.5 flex flex-wrap gap-1.5">
              {DROP_REASON_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setDropReason(preset)}
                  className={cn(
                    "cursor-pointer rounded-full border px-2.5 py-0.5 text-[11px]",
                    dropReason === preset
                      ? "border-brand bg-brand text-brand-fg"
                      : "border-line bg-surface-subtle text-fg-secondary"
                  )}
                >
                  {preset}
                </button>
              ))}
            </div>
            <Textarea
              rows={2}
              value={dropReason}
              onChange={(e) => setDropReason(e.target.value)}
              placeholder="请选择或输入释放原因（如：客户预算暂不匹配、长期未接通）"
            />
          </div>
          <div>
            <label className="mb-1 block font-medium text-fg-secondary">交接待办（选填，每行一项）</label>
            <Textarea rows={2} value={dropNotes} onChange={(e) => setDropNotes(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block font-medium text-fg-secondary">预约接办人（有未履约带看时需选）</label>
            <Select
              value={delegate ? String(delegate) : "__NONE__"}
              onValueChange={(v) => setDelegate(v === "__NONE__" ? undefined : Number(v))}
              options={[
                { value: "__NONE__", label: "无未履约预约可留空" },
                ...teamChoices.map((u) => ({ value: String(u.id), label: u.nickname || u.username }))
              ]}
            />
          </div>
          {dropError && <InlineAlert tone="warning" title={dropError} />}
        </div>
      </ModalDialog>

      {/* 核验明文查号 MFA Prompt */}
      <PromptModal
        open={totpMemberId !== null}
        onOpenChange={(o) => !o && setTotpMemberId(null)}
        title="核验本次查号"
        description="请输入身份验证器当前显示的六位验证码"
        inputType="password"
        pattern={/^\d{6}$/}
        patternError="请输入六位数字"
        onConfirm={async (code) => {
          if (totpMemberId == null) return;
          try {
            const res = await revealReMemberPhone(totpMemberId, code);
            setRevealedPhones((prev) => ({ ...prev, [totpMemberId]: res.mobile }));
            setTotpMemberId(null);
          } catch (e) {
            toast.error(extractApiErrorMessage(e, "验证码核验失败"));
          }
        }}
      />

      {/* 撤回同意并脱敏 Prompt */}
      <PromptModal
        open={anonymizeMemberId !== null}
        onOpenChange={(o) => !o && setAnonymizeMemberId(null)}
        title="撤回同意并脱敏"
        description="请输入隐私脱敏依据："
        defaultValue="客户要求取消联系并做匿名化处理"
        onConfirm={async (reason) => {
          if (anonymizeMemberId == null) return;
          try {
            await anonymizeReMember(anonymizeMemberId, reason || "客户要求脱敏");
            toast.success("该成员联系方式已匿名化脱敏");
            setAnonymizeMemberId(null);
            if (detail) await openDetail(detail.id, "members");
          } catch (e) {
            toast.error(extractApiErrorMessage(e, "隐私脱敏失败"));
          }
        }}
      />

      {/* 查重合并 Prompt */}
      <PromptModal
        open={mergePrompt !== null}
        onOpenChange={(o) => !o && setMergePrompt(null)}
        title="合并重复客户档案"
        description="请确认合并说明："
        defaultValue="同一购房家庭实勘撞车查重合并"
        onConfirm={async (reason) => {
          if (!mergePrompt || !detail?.primaryCustomerId) return;
          try {
            await mergeReCustomers({
              sourceCustomerId: mergePrompt.customerId,
              targetCustomerId: detail.primaryCustomerId,
              relationChoice: mergePrompt.relationChoice,
              reason: reason || "查重合并"
            });
            toast.success("合并完成");
            setMergePrompt(null);
            void invalidateReDomain(qc, ["opportunities", { opportunityDetail: detail.id }]);
            await openDetail(detail.id, "dedup");
          } catch (e) {
            toast.error(extractApiErrorMessage(e, "合并客户档案失败"));
          }
        }}
      />

      {/* 所有关联业务弹窗/抽屉 */}
      <CustomerDealCopilotDrawer
        open={aiCopilotVisible}
        onOpenChange={setAiCopilotVisible}
        opportunityId={aiCopilotOppId}
        opportunityTitle={aiCopilotOppTitle}
      />
      <CustomerProposalDialog
        open={aiProposalVisible}
        onOpenChange={setAiProposalVisible}
        opportunityId={aiProposalOppId}
        opportunityTitle={aiProposalOppTitle}
      />
      <ReAiLeadExtractDialog
        open={aiLeadExtractVisible}
        onOpenChange={setAiLeadExtractVisible}
        onApply={handleApplyAiLead}
      />
      <ReProjectFilingDialog
        open={filingDialogVisible}
        onOpenChange={setFilingDialogVisible}
        opportunityId={detail?.id}
        customerName={detail?.familyMembers?.[0]?.salutation || detail?.title}
        customerPhoneMasked={detail?.familyMembers?.[0]?.mobileMasked || ""}
        advisorName={detail?.ownerUserName}
        onUpdated={() => detail && void loadTimeline(detail.id)}
      />
      <ReCustomerImportDialog
        open={customerImportVisible}
        onOpenChange={setCustomerImportVisible}
        onImported={() => void loadOpportunities()}
      />
      <ReBatchHandoverDialog
        open={batchHandoverVisible}
        onOpenChange={setBatchHandoverVisible}
        teamUsers={teamChoices}
        onDone={() => void loadOpportunities()}
      />
    </section>
  );
}

export default OpportunitiesSection;
