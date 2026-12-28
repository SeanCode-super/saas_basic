import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ChevronDown, ChevronRight } from "lucide-react";
import {
  Button,
  ConfirmDialog,
  InlineAlert,
  Input,
  ModalDialog,
  SegmentedTabs,
  Select,
  StatusBadge,
  SurfaceCard,
  Textarea
} from "@saas-basics/ui";
import {
  adjudicateReFiling,
  approveReQuote,
  compareReQuotes,
  confirmReAgencyHold,
  confirmReSigning,
  createReQuote,
  decideReSwap,
  getReSaleBundle,
  handleReOrderBreach,
  initiateReSwap,
  listReFilings,
  listReHolds,
  listReOrders,
  listReQuotes,
  modifyReOrder,
  pendingReAmendment,
  requestReUnitHold,
  reviewReAmendment,
  submitReFiling,
  subscribeReBundle,
  subscribeReOrder,
  updateReMortgageStage,
  verifyReFiling,
  type ReOrderRow,
  type ReUnitHoldRow
} from "../../api";
import { localWorkDate } from "../../../../../shared/real-estate/calendar";
import { formatExactMoney } from "../../utils/re-money";
import { ReBuyerDocuments } from "./ReBuyerDocuments";
import { ReMoneyInput } from "./ReMoneyInput";
import { ReQuoteSheetDialog } from "./ReQuoteSheetDialog";
import { ReTradeQuotePicker } from "./ReTradeQuotePicker";
import { ReTradeRoomSelect } from "./ReTradeRoomSelect";
import { ReTradeSourceSelect } from "./ReTradeSourceSelect";
import {
  DataTableShell,
  PromptModal,
  ReTablePager,
  SENTINEL_NONE,
  TD_CLS,
  TH_CLS,
  errMsg,
  tradeId,
  useClientPagination,
  useCurrentAuth,
  useReTradeNavigation,
  useReWorkPage,
  useTradeGovernanceStore
} from "./_shared";

interface BuyerEntry {
  buyerRef?: string;
  name: string;
  idNo: string;
  phone: string;
  sharePct: number;
  role: "PRIMARY" | "CO_BUYER" | "AGENT";
}

const COMPLIANCE_CHECKLIST = [
  "身份证原件核验",
  "户口本与家庭关系证明",
  "婚姻状况证明",
  "购房资格核验",
  "个人征信报告",
  "首付资金来源凭证"
];

type TradeTab = "orders" | "filings" | "holds" | "quotes";
const LEAF_TABS: Record<string, TradeTab> = {
  filings: "filings",
  reception: "filings",
  disputes: "filings",
  holds: "holds",
  orders: "orders",
  buyers: "orders",
  changes: "orders",
  quotes: "quotes"
};

const ORDER_STATUS_MAP: Record<string, string> = {
  SUBSCRIBED: "已认购待签约",
  SIGN_PENDING: "待签约",
  SIGNED: "已签约",
  SWAP_PENDING: "换房审批中",
  SWAPPED: "已换房",
  CANCELLED: "已退房/解除",
  BREACH_HANDLING: "违约处置中"
};

const FILING_STATUS_MAP: Record<string, string> = {
  PENDING: "待到场",
  VERIFIED: "已核销",
  ARRIVED: "已到场",
  COLLISION_PENDING: "待裁决",
  PROTECTED: "保护中",
  REJECTED: "已退回"
};

const HOLD_STATUS_MAP: Record<string, string> = {
  PENDING_CONFIRMATION: "待案场确认",
  CONFIRMED: "已确认",
  REJECTED: "已驳回",
  EXPIRED: "已到期",
  RELEASED: "已释放"
};

const QUOTE_STATUS_MAP: Record<string, string> = {
  APPROVED: "已批准",
  REJECTED: "已退回",
  PENDING_APPROVAL: "待审批"
};

const methodName = (method?: string) =>
  ({ ALL_CASH: "一次性全款", FULL: "一次性全款", MORTGAGE: "按揭贷款", INSTALLMENT: "分期付款" }[method || ""] ||
    method ||
    "沿用原方案");

function moneyFmt(amount: number | undefined, currency?: string) {
  return !currency || currency === "CNY"
    ? formatExactMoney(amount)
    : amount == null
      ? "—"
      : `${Number(amount).toLocaleString("zh-CN", { maximumFractionDigits: 2 })} ${currency}`;
}

function parseBuyersDisplay(json?: string): string {
  if (!json) return "未登记";
  try {
    const arr = JSON.parse(json);
    if (Array.isArray(arr)) {
      return arr.map((b: any) => `${b.name || "-"}${b.sharePct ? `(${b.sharePct}%)` : ""}`).join("、");
    }
  } catch {
    // ignore
  }
  return json;
}

function parseBuyerRows(json?: string): BuyerEntry[] {
  if (json) {
    try {
      const arr = JSON.parse(json);
      if (Array.isArray(arr) && arr.length > 0) {
        return arr.map((b: any, idx: number) => ({
          buyerRef: b.buyerRef,
          name: b.name || "",
          idNo: b.idNo || "",
          phone: b.phone || "",
          sharePct: Number(b.sharePct) || (idx === 0 ? 100 : 0),
          role: b.role === "AGENT" ? "AGENT" : b.role === "CO_BUYER" ? "CO_BUYER" : "PRIMARY"
        }));
      }
    } catch {
      // ignore
    }
  }
  return [{ name: "", idNo: "", phone: "", sharePct: 100, role: "PRIMARY" }];
}

export interface TradeSectionProps {
  initialTab?: TradeTab;
  onGoFinanceReceipt?: (orderId: number, projectId?: number) => void;
  onGoAfterSales?: (orderId: number, projectId?: number) => void;
  onGoOpening?: () => void;
}

export function TradeSection({
  initialTab: initialTabProp,
  onGoFinanceReceipt,
  onGoAfterSales,
  onGoOpening
}: TradeSectionProps = {}) {
  const { hasPermission } = useCurrentAuth();
  const projects = useTradeGovernanceStore((s) => s.projects);
  const opportunities = useTradeGovernanceStore((s) => s.opportunities);
  const storeSelectedProjectId = useTradeGovernanceStore((s) => s.selectedProjectId);
  const storeSelectedOpportunityId = useTradeGovernanceStore((s) => s.selectedOpportunityId);
  const ensureProjects = useTradeGovernanceStore((s) => s.ensureProjects);
  const ensureOpportunities = useTradeGovernanceStore((s) => s.ensureOpportunities);
  const consumeIntent = useTradeGovernanceStore((s) => s.consumeIntent);

  const canTrade = hasPermission("biz_real_estate:trade");
  const canManage = hasPermission("biz_real_estate:team");
  const canSite = hasPermission("biz_real_estate:unit");

  const { handle, page, pageLabel, recordId, searchParams } = useReWorkPage();
  const { go, allowed, origin, back, savedRecord } = useReTradeNavigation();

  const resolvedTab: TradeTab = LEAF_TABS[page] || initialTabProp || "orders";
  const [activeSubTab, setActiveSubTab] = useState<TradeTab>(resolvedTab);
  useEffect(() => {
    if (LEAF_TABS[page]) setActiveSubTab(LEAF_TABS[page]);
  }, [page]);

  const showTab = (tab: TradeTab) => !handle || resolvedTab === tab;
  const showPage = (...pages: string[]) => !handle || pages.includes(page);

  const [selectedProjectId, setSelectedProjectId] = useState<number | undefined>(() =>
    tradeId(searchParams.get("projectId"))
  );
  const opportunityId = useMemo(() => tradeId(searchParams.get("opportunityId")), [searchParams]);

  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(false);

  const [orders, setOrders] = useState<ReOrderRow[]>([]);
  const [expandedOrderIds, setExpandedOrderIds] = useState<number[]>([]);
  const [hasEarlier, setHasEarlier] = useState(false);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [earlierError, setEarlierError] = useState("");
  const orderPageSize = 30;
  const [orderInput, setOrderInput] = useState(() => searchParams.get("orderNo") || "");
  const [orderFilter, setOrderFilter] = useState(() => (searchParams.get("orderNo") || "").trim());

  const [filings, setFilings] = useState<any[]>([]);
  const [holds, setHolds] = useState<ReUnitHoldRow[]>([]);
  const [quotes, setQuotes] = useState<any[]>([]);

  const ordersPager = useClientPagination(orders, 20);
  const holdsPager = useClientPagination(holds, 20);
  const quotesPager = useClientPagination(quotes, 20);

  const genRef = useRef(0);
  const aliveRef = useRef(true);
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      genRef.current++;
    };
  }, []);

  const oppLabel = useCallback(
    (oppId?: number) => {
      const o = opportunities.find((item) => item.id === oppId);
      return o ? `${o.title} (${o.opportunityCode})` : `#${oppId || "-"}`;
    },
    [opportunities]
  );

  const projectLabel = useCallback(
    (pid?: number) => projects.find((p) => p.id === pid)?.projectName || `#${pid || "-"}`,
    [projects]
  );

  const sourceRoute = (
    target: string,
    id?: number,
    row?: { projectId?: number; opportunityId?: number; unitId?: number },
    newQuote?: string
  ) => {
    go(target, id, {
      projectId: row?.projectId ?? selectedProjectId,
      opportunityId: row?.opportunityId ?? opportunityId,
      unitId: row?.unitId,
      newQuote
    });
  };

  const loadTradeData = useCallback(
    async (pidOverride?: number, filterOverride?: string) => {
      const ticket = ++genRef.current;
      setLoading(true);
      setLoadError("");
      setEarlierError("");
      setLoadingEarlier(false);
      setHasEarlier(false);
      try {
        const pid = pidOverride !== undefined ? pidOverride : selectedProjectId;
        const filterVal = filterOverride !== undefined ? filterOverride : orderFilter;
        const [orderRows, filingRows, holdRows, quoteRows] = await Promise.all([
          showTab("orders")
            ? listReOrders(pid, recordId, {
                opportunityId,
                orderNo: filterVal || undefined,
                size: orderPageSize + 1
              })
            : Promise.resolve([]),
          showTab("filings") ? listReFilings(pid, recordId) : Promise.resolve([]),
          showTab("holds") ? listReHolds(pid, recordId) : Promise.resolve([]),
          showTab("quotes") ? listReQuotes(pid, opportunityId, recordId) : Promise.resolve([])
        ]);
        if (ticket !== genRef.current || !aliveRef.current) return;
        const slicedOrders = orderRows.slice(0, orderPageSize);
        setOrders(slicedOrders);
        setHasEarlier(orderRows.length > orderPageSize);
        if (page === "buyers" && recordId) {
          setExpandedOrderIds(slicedOrders.map((o) => o.id));
        }
        setFilings(
          filingRows.filter((r) =>
            page === "reception"
              ? r.filingStatus === "PENDING"
              : page === "disputes"
                ? r.filingStatus === "COLLISION_PENDING"
                : true
          )
        );
        setHolds(holdRows);
        setQuotes(quoteRows);
      } catch (e) {
        if (ticket === genRef.current) {
          setLoadError(errMsg(e, "未能读取台账"));
          setOrders([]);
          setFilings([]);
          setHolds([]);
          setQuotes([]);
        }
      } finally {
        if (ticket === genRef.current) setLoading(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedProjectId, orderFilter, recordId, opportunityId, page, handle]
  );

  const loadEarlierOrders = async () => {
    if (!hasEarlier || loadingEarlier) return;
    const ticket = genRef.current;
    setLoadingEarlier(true);
    setEarlierError("");
    try {
      const result = await listReOrders(selectedProjectId, recordId, {
        opportunityId,
        beforeId: orders[orders.length - 1]?.id,
        orderNo: orderFilter || undefined,
        size: orderPageSize + 1
      });
      if (ticket !== genRef.current) return;
      setOrders((prev) => [...prev, ...result.slice(0, orderPageSize)]);
      setHasEarlier(result.length > orderPageSize);
    } catch (e) {
      if (ticket === genRef.current) setEarlierError(errMsg(e, "未能读取更早成交单"));
    } finally {
      if (ticket === genRef.current) setLoadingEarlier(false);
    }
  };

  // --- Dialog states ---
  const [quoteDialogVisible, setQuoteDialogVisible] = useState(false);
  const [savingQuote, setSavingQuote] = useState(false);
  const [quoteSheetVisible, setQuoteSheetVisible] = useState(false);
  const [quoteOppId, setQuoteOppId] = useState<number | undefined>(undefined);
  const [quoteUnitId, setQuoteUnitId] = useState<number | undefined>(undefined);
  const [quoteDiscount, setQuoteDiscount] = useState<number | undefined>(0);
  const [quoteParkingAllowance, setQuoteParkingAllowance] = useState<number | undefined>(0);
  const [quoteStoreSubsidy, setQuoteStoreSubsidy] = useState<number | undefined>(0);
  const [quoteCostBearer, setQuoteCostBearer] = useState("DEVELOPER");

  const [selectedQuoteIds, setSelectedQuoteIds] = useState<number[]>([]);
  const [compareResult, setCompareResult] = useState<any | null>(null);

  const [holdDialogVisible, setHoldDialogVisible] = useState(false);
  const [holdOppId, setHoldOppId] = useState<number | undefined>(undefined);
  const [holdUnitId, setHoldUnitId] = useState<number | undefined>(undefined);

  const currentTradeProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) || null,
    [projects, selectedProjectId]
  );

  const openQuoteModal = useCallback(
    (overrideOpp?: number, overrideUnit?: number) => {
      setQuoteOppId(overrideOpp ?? opportunityId ?? storeSelectedOpportunityId);
      setQuoteUnitId(overrideUnit ?? tradeId(searchParams.get("unitId")));
      setQuoteDiscount(0);
      setQuoteParkingAllowance(0);
      setQuoteStoreSubsidy(0);
      setQuoteCostBearer("DEVELOPER");
      setQuoteDialogVisible(true);
    },
    [opportunityId, searchParams, storeSelectedOpportunityId]
  );

  useEffect(() => {
    void (async () => {
      await Promise.all([ensureProjects(), ensureOpportunities()]);
      let pid = selectedProjectId;
      if (!searchParams.get("projectId") && !recordId && !pid && storeSelectedProjectId) {
        pid = storeSelectedProjectId;
        setSelectedProjectId(pid);
      }
      await loadTradeData(pid);
      if (!aliveRef.current) return;
      if (page === "quotes" && searchParams.get("newQuote") === "1" && canTrade) {
        openQuoteModal();
        return;
      }
      const intent = consumeIntent("CREATE_QUOTE");
      if (intent) {
        setActiveSubTab("quotes");
        if (intent.projectId) setSelectedProjectId(intent.projectId);
        openQuoteModal(intent.opportunityId, intent.unitId);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isFirstPidRef = useRef(true);
  useEffect(() => {
    if (isFirstPidRef.current) {
      isFirstPidRef.current = false;
      return;
    }
    setQuoteUnitId(undefined);
    setHoldUnitId(undefined);
    void loadTradeData(selectedProjectId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedProjectId, recordId, opportunityId]);

  // --- 1. Order workflow actions ---
  const [activeOrder, setActiveOrder] = useState<ReOrderRow | null>(null);
  const [signConfirmOrder, setSignConfirmOrder] = useState<ReOrderRow | null>(null);
  const [bundleModalText, setBundleModalText] = useState<string | null>(null);

  const [mortgageDialogVisible, setMortgageDialogVisible] = useState(false);
  const [mortgageStageValue, setMortgageStageValue] = useState("BANK_APPROVED");

  const [swapDialogVisible, setSwapDialogVisible] = useState(false);
  const [swapTargetUnitId, setSwapTargetUnitId] = useState<number | undefined>(undefined);
  const [swapOptions, setSwapOptions] = useState<any[]>([]);
  const [swapQuoteId, setSwapQuoteId] = useState<number | undefined>(undefined);
  const quotesForTarget = useMemo(
    () => swapOptions.filter((q) => q.unitId === swapTargetUnitId),
    [swapOptions, swapTargetUnitId]
  );

  const [modifyDialogVisible, setModifyDialogVisible] = useState(false);
  const [modifyPaymentMethod, setModifyPaymentMethod] = useState("MORTGAGE");
  const [modifyDownPaymentRatio, setModifyDownPaymentRatio] = useState(30);
  const [modifyReason, setModifyReason] = useState("");
  const [modifySignedAgreement, setModifySignedAgreement] = useState("");
  const [modifyCheckedMaterials, setModifyCheckedMaterials] = useState<string[]>([]);
  const [modifyBuyers, setModifyBuyers] = useState<BuyerEntry[]>([
    { name: "", idNo: "", phone: "", sharePct: 100, role: "PRIMARY" }
  ]);

  const [reviewDialog, setReviewDialog] = useState(false);
  const [reviewOrder, setReviewOrder] = useState<ReOrderRow | undefined>(undefined);
  const [reviewRequest, setReviewRequest] = useState<{ id: number; reason: string; requestedBy: number; proposalJson: string } | undefined>(undefined);
  const [reviewProposal, setReviewProposal] = useState<{
    buyerInfoJson?: string;
    paymentMethod?: string;
    downPaymentRatio?: number;
    signedAgreement?: string;
    disposition?: string;
  } | undefined>(undefined);
  const [reviewEvidence, setReviewEvidence] = useState("");

  // Breach / Swap / Adjudicate / Hold Decision prompt dialogs
  const [promptState, setPromptState] = useState<{
    title: string;
    description: string;
    placeholder?: string;
    danger?: boolean;
    onConfirm: (val: string) => Promise<void>;
  } | null>(null);

  const [breachModal, setBreachModal] = useState<{ order: ReOrderRow; action: string } | null>(null);
  const [breachReason, setBreachReason] = useState("");
  const [breachAgreement, setBreachAgreement] = useState("");

  const handleLinkedOrders = async (order: ReOrderRow) => {
    try {
      const bundle = await getReSaleBundle(order.id);
      setBundleModalText(
        bundle
          ? `组合单 ${bundle.id}，住宅成交单 ${bundle.mainOrderId}，车位成交单 ${bundle.parkingOrderId}。`
          : "此单独立认购。"
      );
    } catch (e) {
      toast.error(errMsg(e, "读取认购关系失败"));
    }
  };

  const [missingDocs, setMissingDocs] = useState<string[]>([]);
  const [verifiedDocs, setVerifiedDocs] = useState<number[]>([]);
  const [signing, setSigning] = useState(false);
  const reviewSigning = (row: ReOrderRow) => {
    try {
      const pending = JSON.parse(row.complianceMissingJson || "[]");
      if (!Array.isArray(pending) || pending.some((d) => typeof d !== "string")) throw new Error();
      setMissingDocs(pending);
      setVerifiedDocs([]);
      setSignConfirmOrder(row);
    } catch {
      toast.error("材料清单格式有误，请先核对买受人资料");
    }
  };

  const confirmSignOrder = async () => {
    if (!signConfirmOrder || signing || verifiedDocs.length !== missingDocs.length) return;
    setSigning(true);
    try {
      await confirmReSigning(signConfirmOrder.id, missingDocs);
      toast.success("成交单已确认正式签约");
      setSignConfirmOrder(null);
      await loadTradeData();
    } catch (e) {
      toast.error(errMsg(e, "确认签约失败"));
    } finally {
      setSigning(false);
    }
  };

  const openSwapModal = async (order: ReOrderRow) => {
    try {
      const opts = await listReQuotes(order.projectId, order.opportunityId, undefined, { subscribable: true });
      setSwapOptions(opts);
    } catch {
      setSwapOptions([]);
    }
    setSwapQuoteId(undefined);
    setActiveOrder(order);
    setSwapTargetUnitId(undefined);
    setSwapDialogVisible(true);
  };

  const submitSwap = async () => {
    if (!activeOrder || !swapTargetUnitId) {
      toast.warning("请选择换房目标房源");
      return;
    }
    try {
      await initiateReSwap(activeOrder.id, swapTargetUnitId, swapQuoteId);
      toast.success("已发起换房申请，待主管复核");
      setSwapDialogVisible(false);
      await loadTradeData();
    } catch (e) {
      toast.error(errMsg(e, "发起换房失败"));
    }
  };

  const handleDecideSwap = (order: ReOrderRow, approved: boolean) => {
    setPromptState({
      title: approved ? "审核通过换房" : "驳回换房申请",
      description: "请输入换房审核说明：",
      placeholder: "实际核对的合同或房号",
      danger: !approved,
      onConfirm: async (reason) => {
        await decideReSwap(order.id, approved, reason);
        toast.success(approved ? "换房审批已通过" : "已驳回换房");
        setPromptState(null);
        await loadTradeData();
      }
    });
  };

  const openModifyOrderModal = (order: ReOrderRow) => {
    setActiveOrder(order);
    setModifyPaymentMethod(order.paymentMethod || "MORTGAGE");
    setModifyDownPaymentRatio(30);
    setModifyReason("");
    setModifySignedAgreement("");
    setModifyCheckedMaterials([]);
    setModifyBuyers(parseBuyerRows(order.buyerInfoJson));
    setModifyDialogVisible(true);
  };

  const submitModifyOrder = async () => {
    if (!activeOrder) return;
    const cleanBuyers = modifyBuyers.filter((b) => b.name.trim());
    if (!cleanBuyers.length) {
      toast.warning("至少保留一位有效买受人");
      return;
    }
    if (!modifyReason.trim()) {
      toast.warning("请输入申请原因");
      return;
    }
    if (activeOrder.orderStatus === "SIGNED" && !modifySignedAgreement.trim()) {
      toast.warning("请输入签署的补充协议编号");
      return;
    }
    const oldBuyers = parseBuyerRows(activeOrder.buyerInfoJson);
    const different = JSON.stringify(oldBuyers) !== JSON.stringify(cleanBuyers);
    try {
      await modifyReOrder(activeOrder.id, {
        reason: modifyReason.trim(),
        signedAgreement: modifySignedAgreement.trim() || undefined,
        complianceMaterialsJson: different ? JSON.stringify({ verified: modifyCheckedMaterials }) : undefined,
        missingMaterials: different ? COMPLIANCE_CHECKLIST.filter((m) => !modifyCheckedMaterials.includes(m)) : undefined,
        paymentMethod: modifyPaymentMethod,
        downPaymentRatio: modifyDownPaymentRatio / 100,
        buyerInfoJson: different ? JSON.stringify(cleanBuyers) : undefined
      });
      toast.success("已提交变更，经理复核后更新买受人和付款计划");
      setModifyDialogVisible(false);
      await loadTradeData();
    } catch (e) {
      toast.error(errMsg(e, "提交变更失败"));
    }
  };

  const showReview = async (order: ReOrderRow) => {
    try {
      const req = await pendingReAmendment(order.id);
      setReviewOrder(order);
      setReviewRequest(req);
      setReviewProposal(JSON.parse(req.proposalJson));
      setReviewEvidence("");
      setReviewDialog(true);
    } catch (e) {
      toast.error(errMsg(e, "读取变更申请失败"));
    }
  };

  const decideModification = async (approved: boolean) => {
    if (!reviewOrder || !reviewRequest || !reviewEvidence.trim()) {
      toast.warning("请填写复核依据");
      return;
    }
    try {
      await reviewReAmendment(reviewOrder.id, reviewRequest.id, approved, reviewEvidence.trim());
      setReviewDialog(false);
      toast.success(approved ? "已核准，资料和付款计划已更新" : "已退回，原有合同和付款计划继续有效");
      await loadTradeData();
    } catch (e) {
      toast.error(errMsg(e, "复核失败"));
    }
  };

  const submitBreach = async () => {
    if (!breachModal) return;
    if (!breachReason.trim()) {
      toast.warning("请记录定金处置原因");
      return;
    }
    if (breachModal.order.orderStatus === "SIGNED" && !breachAgreement.trim()) {
      toast.warning("请填写双方已签的解除协议编号");
      return;
    }
    try {
      await handleReOrderBreach(
        breachModal.order.id,
        breachModal.action,
        breachReason.trim(),
        breachModal.order.orderStatus === "SIGNED" ? breachAgreement.trim() : undefined
      );
      toast.success("已提交处置申请，复核后更新房号和合同");
      setBreachModal(null);
      await loadTradeData();
    } catch (e) {
      toast.error(errMsg(e, "提交处置申请失败"));
    }
  };

  const openMortgageModal = (order: ReOrderRow) => {
    setActiveOrder(order);
    setMortgageStageValue(order.mortgageStage || "BANK_SUBMITTED");
    setMortgageDialogVisible(true);
  };

  const submitMortgageStage = async () => {
    if (!activeOrder) return;
    try {
      await updateReMortgageStage(activeOrder.id, mortgageStageValue);
      toast.success("按揭办理节点已推进");
      setMortgageDialogVisible(false);
      await loadTradeData();
    } catch (e) {
      toast.error(errMsg(e, "推进按揭状态失败"));
    }
  };

  // --- 2. Filings ---
  const [filingDialogVisible, setFilingDialogVisible] = useState(false);
  const [filingOppId, setFilingOppId] = useState<number | undefined>(undefined);
  const [filingProjectId, setFilingProjectId] = useState<number | undefined>(undefined);
  const [filingContactMode, setFilingContactMode] = useState<"phone" | "none">("phone");
  const [filingMaskedMobile, setFilingMaskedMobile] = useState("");
  const [filingExpectedVisitAt, setFilingExpectedVisitAt] = useState("");

  const [arrivalDialog, setArrivalDialog] = useState(false);
  const [arrival, setArrival] = useState<{ id: number; opportunityId: number } | undefined>(undefined);
  const [arrivalMode, setArrivalMode] = useState<"code" | "walkin">("code");
  const [arrivalCode, setArrivalCode] = useState("");
  const [arrivalEvidence, setArrivalEvidence] = useState("");
  const [verifying, setVerifying] = useState(false);

  const openFilingModal = () => {
    setFilingOppId(opportunityId || storeSelectedOpportunityId);
    setFilingProjectId(selectedProjectId);
    setFilingContactMode("phone");
    setFilingMaskedMobile("");
    setFilingExpectedVisitAt("");
    setFilingDialogVisible(true);
  };

  const submitFiling = async () => {
    if (!filingOppId || !filingProjectId || !filingExpectedVisitAt || (filingContactMode === "phone" && !filingMaskedMobile.trim())) {
      toast.warning("请选择客户、项目和预计到场时间，并确认电话情况");
      return;
    }
    try {
      await submitReFiling({
        opportunityId: filingOppId,
        projectId: filingProjectId,
        maskedMobile:
          filingContactMode === "none"
            ? "无手机号"
            : filingMaskedMobile.trim().replace(/^(1\d{2})\d{4}(\d{4})$/, "$1****$2"),
        expectedVisitAt: filingExpectedVisitAt.length === 16 ? `${filingExpectedVisitAt}:00` : filingExpectedVisitAt
      });
      toast.success("客户报备已提交");
      setFilingDialogVisible(false);
      await loadTradeData();
    } catch (e) {
      toast.error(errMsg(e, "报备提交失败"));
    }
  };

  const verifyArrival = async () => {
    if (!arrival || verifying) return;
    if (arrivalMode === "code" && !arrivalCode.trim()) {
      toast.warning("请填写客户出示的核销码");
      return;
    }
    setVerifying(true);
    try {
      await verifyReFiling(arrival.id, {
        verificationCode: arrivalMode === "code" ? arrivalCode.trim() : undefined,
        nonPhoneArrival: arrivalMode === "walkin",
        evidenceRef: arrivalEvidence.trim() || undefined
      });
      setArrivalDialog(false);
      toast.success("到场已核销");
      await loadTradeData();
    } catch (e) {
      toast.error(errMsg(e, "到场核销失败"));
    } finally {
      setVerifying(false);
    }
  };

  const handleAdjudicateFiling = (filing: any, status: string) => {
    setPromptState({
      title: "撞单仲裁裁决",
      description: "请输入判责仲裁依据：",
      placeholder: "已核验的报备或到访依据",
      danger: status === "REJECTED",
      onConfirm: async (basis) => {
        await adjudicateReFiling(filing.id, status, basis || "仲裁裁决");
        toast.success("仲裁结果已保存");
        setPromptState(null);
        await loadTradeData();
      }
    });
  };

  // --- 3. Holds ---
  const openHoldModal = () => {
    setHoldOppId(opportunityId || storeSelectedOpportunityId);
    setHoldUnitId(tradeId(searchParams.get("unitId")));
    setHoldDialogVisible(true);
  };

  const submitHold = async () => {
    if (!holdOppId || !holdUnitId) {
      toast.warning("请选择客户与锁定房号");
      return;
    }
    try {
      await requestReUnitHold({ unitId: holdUnitId, opportunityId: holdOppId });
      toast.success("已提交锁房申请");
      setHoldDialogVisible(false);
      await loadTradeData();
    } catch (e) {
      toast.error(errMsg(e, "提交锁房失败"));
    }
  };

  const handleHoldDecision = (hold: ReUnitHoldRow, approved: boolean) => {
    setPromptState({
      title: approved ? "确认代理锁房回执" : "驳回锁房申请",
      description: approved ? "请输入代理侧回执凭证号：" : "请输入驳回原因：",
      placeholder: approved ? "案场实际回执号" : "退回原因",
      danger: !approved,
      onConfirm: async (evidence) => {
        await confirmReAgencyHold(hold.id, approved, evidence);
        toast.success(approved ? "锁房回执已确认生效" : "已驳回该锁房申请");
        setPromptState(null);
        await loadTradeData();
      }
    });
  };

  const triggerQuoteFromHold = (hold: ReUnitHoldRow) => {
    if (handle) {
      sourceRoute("contracts/quotes", undefined, hold, "1");
      return;
    }
    setActiveSubTab("quotes");
    openQuoteModal(hold.opportunityId, hold.unitId);
  };

  // --- 4. Quotes & Subscribe ---
  const submitQuote = async () => {
    if (!quoteOppId || !quoteUnitId) {
      toast.warning("请选择客户与房号");
      return;
    }
    if (savingQuote) return;
    setSavingQuote(true);
    try {
      const saved = await createReQuote({
        opportunityId: quoteOppId,
        unitId: quoteUnitId,
        discountAmount: quoteDiscount ?? 0,
        benefitsJson:
          (quoteParkingAllowance ?? 0) > 0
            ? JSON.stringify({ publicParkingAllowance: quoteParkingAllowance })
            : undefined,
        storeSubsidyCost: quoteStoreSubsidy ?? 0,
        costBearer: quoteCostBearer
      });
      toast.success("报价单已生成");
      setQuoteDialogVisible(false);
      if (handle === "contracts/quotes") {
        setQuotes([saved]);
        savedRecord(saved.id, saved.projectId, saved.opportunityId);
        return;
      }
      await loadTradeData();
    } catch (e) {
      toast.error(errMsg(e, "生成报价单失败"));
    } finally {
      setSavingQuote(false);
    }
  };

  const handleApproveQuote = async (quote: any, approved: boolean) => {
    try {
      await approveReQuote(quote.id, approved);
      toast.success(approved ? "报价审批已通过，可直接转认购单" : "已驳回报价单");
      await loadTradeData();
    } catch (e) {
      toast.error(errMsg(e, "报价审批失败"));
    }
  };

  const runCompareQuotes = async () => {
    if (selectedQuoteIds.length !== 2) {
      toast.warning("请恰好勾选两份报价单进行比价");
      return;
    }
    try {
      setCompareResult(await compareReQuotes(selectedQuoteIds[0], selectedQuoteIds[1]));
    } catch (e) {
      toast.error(errMsg(e, "比价失败"));
    }
  };

  const [subscribeDialogVisible, setSubscribeDialogVisible] = useState(false);
  const [activeQuoteForOrder, setActiveQuoteForOrder] = useState<any | null>(null);
  const [parkingQuotes, setParkingQuotes] = useState<any[]>([]);
  const [parkingQuoteId, setParkingQuoteId] = useState<number | undefined>(undefined);
  const [bundleKey, setBundleKey] = useState("");
  const [subscribing, setSubscribing] = useState(false);
  const [subPaymentMethod, setSubPaymentMethod] = useState("MORTGAGE");
  const [subSignDeadline, setSubSignDeadline] = useState(localWorkDate(7));
  const [subBuyers, setSubBuyers] = useState<BuyerEntry[]>([
    { name: "", idNo: "", phone: "", sharePct: 100, role: "PRIMARY" }
  ]);
  const [subCollectedMaterials, setSubCollectedMaterials] = useState<string[]>([]);

  const openSubscribeFromQuote = async (quote: any) => {
    setParkingQuoteId(undefined);
    setParkingQuotes([]);
    setBundleKey(crypto.randomUUID());
    if (quote.productType === "RESIDENTIAL") {
      try {
        const rows = await listReQuotes(quote.projectId, quote.opportunityId, undefined, { subscribable: true });
        setParkingQuotes(rows.filter((q) => q.productType === "PARKING"));
      } catch {
        setParkingQuotes([]);
      }
    }
    setActiveQuoteForOrder(quote);
    setSubPaymentMethod("MORTGAGE");
    setSubSignDeadline(localWorkDate(7));
    setSubBuyers([{ name: "", idNo: "", phone: "", sharePct: 100, role: "PRIMARY" }]);
    setSubCollectedMaterials([]);
    setSubscribeDialogVisible(true);
  };

  const confirmSubscribeOrder = async () => {
    if (!activeQuoteForOrder) return;
    const cleanBuyers = subBuyers.filter((b) => b.name.trim());
    if (!cleanBuyers.length) {
      toast.warning("请至少填写一位买受人姓名");
      return;
    }
    const missing = COMPLIANCE_CHECKLIST.filter((m) => !subCollectedMaterials.includes(m));
    if (subscribing) return;
    const main = {
      opportunityId: activeQuoteForOrder.opportunityId,
      unitId: activeQuoteForOrder.unitId,
      quoteId: activeQuoteForOrder.id,
      paymentMethod: subPaymentMethod,
      buyerInfoJson: JSON.stringify(cleanBuyers),
      complianceMaterialsJson: JSON.stringify(subCollectedMaterials),
      missingMaterials: missing,
      signDeadline: subSignDeadline
    };
    const space = parkingQuotes.find((q) => q.id === parkingQuoteId);
    setSubscribing(true);
    try {
      let newOrder: number;
      if (space) {
        const bundle = await subscribeReBundle(bundleKey, main, {
          ...main,
          quoteId: space.id,
          unitId: space.unitId,
          paymentMethod: "ALL_CASH"
        });
        newOrder = bundle.mainOrderId;
        toast.success(`已生成住宅成交单 ${bundle.mainOrderId} 和车位成交单 ${bundle.parkingOrderId}`);
      } else {
        newOrder = (await subscribeReOrder(main)).id;
        toast.success("认购单和付款计划已生成");
      }
      setSubscribeDialogVisible(false);
      if (handle && allowed("contracts/orders")) {
        sourceRoute("contracts/orders", newOrder, {
          projectId: activeQuoteForOrder.projectId,
          opportunityId: main.opportunityId
        });
        return;
      }
      setActiveSubTab("orders");
      await loadTradeData();
    } catch (e) {
      toast.error(errMsg(e, "生成认购单失败"));
    } finally {
      setSubscribing(false);
    }
  };

  const toggleExpandOrder = (id: number) => {
    setExpandedOrderIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const isPersonalLightMode = !canManage && !hasPermission("biz_real_estate:pool");

  const tabOptions = [
    ...(showTab("orders") ? [{ value: "orders" as const, label: isPersonalLightMode ? "我的认购与签约" : "成交单进度", badge: orders.length }] : []),
    ...(showTab("filings") ? [{ value: "filings" as const, label: isPersonalLightMode ? "项目报备记录" : "报备与撞单", badge: filings.length }] : []),
    ...(!isPersonalLightMode && showTab("holds") ? [{ value: "holds" as const, label: "锁房与代理回执", badge: holds.length }] : []),
    ...(!isPersonalLightMode && showTab("quotes") ? [{ value: "quotes" as const, label: "报价与双方案比价", badge: quotes.length }] : [])
  ];

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-fg">{pageLabel || "交易进度"}</h2>
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-[290px]">
            <ReTradeSourceSelect
              kind="project"
              value={selectedProjectId}
              onChange={setSelectedProjectId}
              clearable
              placeholder="全部在售项目"
            />
          </div>
          {!isPersonalLightMode && !handle && onGoOpening && (
            <Button variant="outline" size="sm" onClick={onGoOpening}>
              开盘认筹与无主认领
            </Button>
          )}
          <Button variant="outline" size="sm" loading={loading} onClick={() => void loadTradeData()}>
            刷新台账
          </Button>
        </div>
      </div>

      {isPersonalLightMode && (
        <InlineAlert tone="info" title="个人版极简成交模式">
          免去大公司多层折扣与撞单审批：可直接登记项目报备与认购签约，成交记录将自动同步至「我的业绩与佣金」。
        </InlineAlert>
      )}

      {origin && (
        <div>
          <Button variant="link" size="xs" onClick={back}>
            返回来源台账
          </Button>
        </div>
      )}

      {loadError ? (
        <InlineAlert tone="danger" title={loadError}>
          <Button variant="link" size="xs" onClick={() => void loadTradeData()}>
            重新读取
          </Button>
        </InlineAlert>
      ) : (
        <div className="flex flex-col gap-3">
          {tabOptions.length > 1 && (
            <div>
              <SegmentedTabs value={activeSubTab} size="sm" onChange={setActiveSubTab} options={tabOptions} />
            </div>
          )}

          {/* Tab 1: 成交单全流程 */}
          {activeSubTab === "orders" && showTab("orders") && (
            <SurfaceCard>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                {!recordId && (
                  <>
                    <Input
                      className="h-8 w-[230px] text-xs"
                      value={orderInput}
                      onChange={(e) => setOrderInput(e.target.value)}
                      placeholder="按成交单号或开头查询"
                      aria-label="搜索成交单号"
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          const trimmed = orderInput.trim();
                          setOrderFilter(trimmed);
                          void loadTradeData(selectedProjectId, trimmed);
                        }
                      }}
                    />
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        const trimmed = orderInput.trim();
                        setOrderFilter(trimmed);
                        void loadTradeData(selectedProjectId, trimmed);
                      }}
                    >
                      查找成交单
                    </Button>
                  </>
                )}
                {showPage("orders") && canTrade && (
                  <Button variant="primary" size="sm" onClick={() => setSourcesOpen(true)}>
                    从报价发起认购
                  </Button>
                )}
              </div>

              <DataTableShell>
                <thead>
                  <tr>
                    <th className={TH_CLS} style={{ width: 34 }} />
                    <th className={TH_CLS}>成交单号</th>
                    <th className={TH_CLS}>客户 / 项目</th>
                    <th className={TH_CLS}>成交总价</th>
                    <th className={TH_CLS}>付款方式</th>
                    <th className={TH_CLS}>当前环节</th>
                    <th className={TH_CLS}>办理</th>
                  </tr>
                </thead>
                <tbody>
                  {!ordersPager.pagedRows.length ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-xs text-fg-muted">
                        <span>{recordId ? "未找到当前可查看的成交单" : "当前范围还没有成交单"}</span>
                        {!showPage("orders") && allowed("contracts/orders") && (
                          <Button variant="link" size="xs" onClick={() => sourceRoute("contracts/orders")}>
                            去认购与签约
                          </Button>
                        )}
                      </td>
                    </tr>
                  ) : (
                    ordersPager.pagedRows.map((row) => {
                      const expanded = expandedOrderIds.includes(row.id);
                      return (
                        <Fragment key={row.id}>
                          <tr className="hover:bg-surface-hover/50">
                            <td className={TD_CLS}>
                              <button
                                type="button"
                                onClick={() => toggleExpandOrder(row.id)}
                                className="rounded p-0.5 text-fg-muted hover:bg-surface-hover hover:text-fg cursor-pointer"
                                aria-label="展开成交单详情"
                              >
                                {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                              </button>
                            </td>
                            <td className={`${TD_CLS} font-mono font-medium`}>{row.orderNo}</td>
                            <td className={TD_CLS}>
                              <div>{oppLabel(row.opportunityId)}</div>
                              <div className="text-[11px] text-fg-muted">
                                {projectLabel(row.projectId)} · {row.unitLabel || `房号 #${row.unitId}`}
                              </div>
                            </td>
                            <td className={`${TD_CLS} tabular-nums`}>{moneyFmt(row.agreedTotalPrice, row.currency)}</td>
                            <td className={TD_CLS}>{methodName(row.paymentMethod)}</td>
                            <td className={TD_CLS}>
                              <StatusBadge
                                tone={
                                  row.orderStatus === "SIGNED"
                                    ? "success"
                                    : row.orderStatus === "CANCELLED"
                                      ? "danger"
                                      : "warning"
                                }
                              >
                                {ORDER_STATUS_MAP[row.orderStatus] || row.orderStatus}
                              </StatusBadge>
                              {row.mortgageStage && (
                                <div className="mt-0.5 text-[11px] text-fg-muted">按揭：{row.mortgageStage}</div>
                              )}
                            </td>
                            <td className={TD_CLS}>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {row.quoteId && allowed("contracts/quotes") && (
                                  <Button
                                    size="xs"
                                    variant="link"
                                    onClick={() => sourceRoute("contracts/quotes", row.quoteId, row)}
                                  >
                                    来源报价
                                  </Button>
                                )}
                                {handle && ["buyers", "changes"].includes(page) && allowed("contracts/orders") && (
                                  <Button
                                    size="xs"
                                    variant="link"
                                    onClick={() => sourceRoute("contracts/orders", row.id, row)}
                                  >
                                    来源成交单
                                  </Button>
                                )}
                                {handle && page === "orders" && allowed("contracts/buyers") && (
                                  <Button
                                    size="xs"
                                    variant="link"
                                    onClick={() => sourceRoute("contracts/buyers", row.id, row)}
                                  >
                                    买受人及付款计划
                                  </Button>
                                )}
                                {handle && page === "orders" && allowed("contracts/changes") && (
                                  <Button
                                    size="xs"
                                    variant="link"
                                    onClick={() => sourceRoute("contracts/changes", row.id, row)}
                                  >
                                    办理合同变更
                                  </Button>
                                )}
                                {handle && page === "buyers" && !recordId && (
                                  <Button
                                    size="xs"
                                    variant="link"
                                    onClick={() => sourceRoute("contracts/buyers", row.id, row)}
                                  >
                                    查看材料和付款计划
                                  </Button>
                                )}
                                {showPage("orders") && (
                                  <Button size="xs" variant="ghost" onClick={() => void handleLinkedOrders(row)}>
                                    认购关系
                                  </Button>
                                )}
                                {showPage("orders") &&
                                  canTrade &&
                                  (row.orderStatus === "SUBSCRIBED" || row.orderStatus === "SIGN_PENDING") && (
                                    <Button size="xs" variant="soft" onClick={() => reviewSigning(row)}>
                                      确认签约
                                    </Button>
                                  )}
                                {showPage("orders") &&
                                  hasPermission("biz_real_estate:cashier") &&
                                  row.orderStatus !== "CANCELLED" && (
                                    <Button
                                      size="xs"
                                      variant="link"
                                      onClick={() => onGoFinanceReceipt?.(row.id, row.projectId)}
                                    >
                                      去登记实收
                                    </Button>
                                  )}
                                {showPage("orders") &&
                                  hasPermission("biz_real_estate:service") &&
                                  row.orderStatus === "SIGNED" && (
                                    <Button
                                      size="xs"
                                      variant="link"
                                      onClick={() => onGoAfterSales?.(row.id, row.projectId)}
                                    >
                                      开办证工单
                                    </Button>
                                  )}
                                {showPage("changes") && canTrade && row.orderStatus === "SUBSCRIBED" && (
                                  <Button size="xs" variant="link" onClick={() => void openSwapModal(row)}>
                                    换房
                                  </Button>
                                )}
                                {showPage("changes") && canManage && row.orderStatus === "SWAP_PENDING" && (
                                  <>
                                    <Button size="xs" variant="soft" onClick={() => handleDecideSwap(row, true)}>
                                      审过换房
                                    </Button>
                                    <Button
                                      size="xs"
                                      variant="dangerOutline"
                                      onClick={() => handleDecideSwap(row, false)}
                                    >
                                      驳回换房
                                    </Button>
                                  </>
                                )}
                                {showPage("buyers", "changes") &&
                                  canTrade &&
                                  !row.pendingAmendmentId &&
                                  ["SUBSCRIBED", "SIGNED"].includes(row.orderStatus) && (
                                    <Button size="xs" variant="link" onClick={() => openModifyOrderModal(row)}>
                                      申请更名或改付款
                                    </Button>
                                  )}
                                {showPage("buyers", "changes") && row.pendingAmendmentId && (
                                  canManage ? (
                                    <Button size="xs" variant="primary" onClick={() => void showReview(row)}>
                                      复核变更
                                    </Button>
                                  ) : (
                                    <StatusBadge tone="warning">变更待复核</StatusBadge>
                                  )
                                )}
                                {showPage("orders") && canTrade && row.orderStatus === "SIGNED" && (
                                  <Button size="xs" variant="outline" onClick={() => openMortgageModal(row)}>
                                    按揭节点
                                  </Button>
                                )}
                                {showPage("changes") &&
                                  canTrade &&
                                  !row.pendingAmendmentId &&
                                  ["SUBSCRIBED", "SIGNED"].includes(row.orderStatus) && (
                                    <Button
                                      size="xs"
                                      variant="dangerOutline"
                                      onClick={() => {
                                        setBreachModal({ order: row, action: "MUTUAL_CANCEL" });
                                        setBreachReason("");
                                        setBreachAgreement("");
                                      }}
                                    >
                                      申请退房
                                    </Button>
                                  )}
                                {showPage("changes") &&
                                  canTrade &&
                                  !row.pendingAmendmentId &&
                                  row.orderStatus === "SUBSCRIBED" && (
                                    <Button
                                      size="xs"
                                      variant="ghost"
                                      onClick={() => {
                                        setBreachModal({ order: row, action: "FORFEIT_DEPOSIT" });
                                        setBreachReason("");
                                        setBreachAgreement("");
                                      }}
                                    >
                                      违约定金处置
                                    </Button>
                                  )}
                              </div>
                            </td>
                          </tr>

                          {expanded && (
                            <tr className="bg-surface-subtle/50">
                              <td colSpan={7} className="border-b border-line-subtle px-5 py-3">
                                <div className="mb-2 flex flex-wrap items-center gap-4 text-xs">
                                  <span>
                                    <strong>买受人：</strong>
                                    {parseBuyersDisplay(row.buyerInfoJson)}
                                  </span>
                                  {row.signDeadline && (
                                    <span>
                                      <strong>最迟签约日：</strong>
                                      {row.signDeadline}
                                    </span>
                                  )}
                                  <ReBuyerDocuments orderId={row.id} />
                                </div>
                                <strong className="mb-1.5 block text-xs text-fg">分期收款计划：</strong>
                                {row.paymentSchedules?.length ? (
                                  <DataTableShell>
                                    <thead>
                                      <tr>
                                        <th className={TH_CLS}>期次</th>
                                        <th className={TH_CLS}>款项类别</th>
                                        <th className={TH_CLS}>应付日期</th>
                                        <th className={TH_CLS}>应付金额</th>
                                        <th className={TH_CLS}>已实收</th>
                                        <th className={TH_CLS}>状态</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {row.paymentSchedules.map((ps, idx) => (
                                        <tr key={ps.id ?? idx}>
                                          <td className={TD_CLS}>{ps.phaseNo}</td>
                                          <td className={TD_CLS}>{ps.phaseKind}</td>
                                          <td className={TD_CLS}>{ps.dueDate || "-"}</td>
                                          <td className={`${TD_CLS} tabular-nums`}>
                                            {moneyFmt(ps.dueAmount, row.currency)}
                                          </td>
                                          <td className={`${TD_CLS} tabular-nums`}>
                                            {moneyFmt(ps.paidAmount, row.currency)}
                                          </td>
                                          <td className={TD_CLS}>{ps.status || "-"}</td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </DataTableShell>
                                ) : (
                                  <span className="text-xs text-fg-muted">暂无自动拆分的分期计划</span>
                                )}
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })
                  )}
                </tbody>
              </DataTableShell>

              <ReTablePager
                page={ordersPager.page}
                size={ordersPager.size}
                total={ordersPager.total}
                onPageChange={ordersPager.setPage}
                onSizeChange={ordersPager.setSize}
              />

              {hasEarlier && (
                <div className="mt-2 flex items-center gap-2">
                  <Button variant="outline" size="xs" loading={loadingEarlier} onClick={() => void loadEarlierOrders()}>
                    加载更早成交单
                  </Button>
                  {earlierError && (
                    <span role="alert" className="text-xs text-danger">
                      {earlierError}
                    </span>
                  )}
                </div>
              )}
            </SurfaceCard>
          )}

          {/* Tab 2: 报备与防撞单 */}
          {activeSubTab === "filings" && showTab("filings") && (
            <SurfaceCard>
              {showPage("filings") && canTrade && (
                <div className="mb-3">
                  <Button variant="primary" size="sm" onClick={openFilingModal}>
                    发起报备
                  </Button>
                </div>
              )}
              <DataTableShell>
                <thead>
                  <tr>
                    <th className={TH_CLS}>单号</th>
                    <th className={TH_CLS}>客户机会</th>
                    <th className={TH_CLS}>脱敏电话</th>
                    <th className={TH_CLS}>核销码</th>
                    <th className={TH_CLS}>状态</th>
                    <th className={TH_CLS}>保护规则</th>
                    <th className={TH_CLS}>保护截止</th>
                    <th className={TH_CLS}>裁决说明</th>
                    <th className={TH_CLS}>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {!filings.length ? (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-xs text-fg-muted">
                        <span>
                          {page === "reception"
                            ? "没有待核销报备"
                            : page === "disputes"
                              ? "没有待裁决的撞单"
                              : "当前范围没有报备"}
                        </span>
                        {page !== "filings" && allowed("onsite/filings") && (
                          <Button variant="link" size="xs" onClick={() => sourceRoute("onsite/filings")}>
                            查看项目报备
                          </Button>
                        )}
                      </td>
                    </tr>
                  ) : (
                    filings.map((row) => (
                      <tr key={row.id} className="hover:bg-surface-hover/50">
                        <td className={TD_CLS}>{row.id}</td>
                        <td className={TD_CLS}>{oppLabel(row.opportunityId)}</td>
                        <td className={TD_CLS}>{row.maskedMobile}</td>
                        <td className={`${TD_CLS} font-mono`}>{row.verificationCode || "-"}</td>
                        <td className={TD_CLS}>
                          <StatusBadge
                            tone={
                              row.filingStatus === "PROTECTED" || row.filingStatus === "VERIFIED"
                                ? "success"
                                : row.filingStatus === "COLLISION_PENDING"
                                  ? "warning"
                                  : row.filingStatus === "REJECTED"
                                    ? "danger"
                                    : "neutral"
                            }
                          >
                            {FILING_STATUS_MAP[row.filingStatus] || row.filingStatus}
                          </StatusBadge>
                        </td>
                        <td className={TD_CLS}>
                          {row.protectionDays ? `${row.protectionDays} 天` : "沿用原报备"}
                          {row.appliedPolicyId ? ` · 政策 #${row.appliedPolicyId}` : ""}
                        </td>
                        <td className={TD_CLS}>{row.protectUntil || "-"}</td>
                        <td className={TD_CLS}>{row.adjudicationBasis || "-"}</td>
                        <td className={TD_CLS}>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {page === "filings" && row.filingStatus === "PENDING" && allowed("onsite/reception") && (
                              <Button size="xs" variant="link" onClick={() => sourceRoute("onsite/reception", row.id, row)}>
                                查看待核销报备
                              </Button>
                            )}
                            {page === "filings" &&
                              row.filingStatus === "COLLISION_PENDING" &&
                              allowed("onsite/disputes") && (
                                <Button size="xs" variant="link" onClick={() => sourceRoute("onsite/disputes", row.id, row)}>
                                  进入撞单裁决
                                </Button>
                              )}
                            {["reception", "disputes"].includes(page) && allowed("onsite/filings") && (
                              <Button size="xs" variant="link" onClick={() => sourceRoute("onsite/filings", row.id, row)}>
                                来源报备
                              </Button>
                            )}
                            {hasPermission("biz_real_estate:visit") && row.filingStatus === "PENDING" && (
                              <Button
                                size="xs"
                                variant="soft"
                                onClick={() => {
                                  setArrival(row);
                                  setArrivalMode("code");
                                  setArrivalCode("");
                                  setArrivalEvidence("");
                                  setArrivalDialog(true);
                                }}
                              >
                                到场核销
                              </Button>
                            )}
                            {hasPermission("biz_real_estate:team") && row.filingStatus === "COLLISION_PENDING" && (
                              <>
                                <Button
                                  size="xs"
                                  variant="soft"
                                  onClick={() => handleAdjudicateFiling(row, "PROTECTED")}
                                >
                                  判归保护
                                </Button>
                                <Button
                                  size="xs"
                                  variant="dangerOutline"
                                  onClick={() => handleAdjudicateFiling(row, "REJECTED")}
                                >
                                  判无效
                                </Button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </DataTableShell>
            </SurfaceCard>
          )}

          {/* Tab 3: 锁房与代理回执 */}
          {activeSubTab === "holds" && showTab("holds") && (
            <SurfaceCard>
              {canTrade && (
                <div className="mb-3">
                  <Button variant="primary" size="sm" onClick={openHoldModal}>
                    发起锁房申请
                  </Button>
                </div>
              )}
              <DataTableShell>
                <thead>
                  <tr>
                    <th className={TH_CLS}>锁房单</th>
                    <th className={TH_CLS}>房源编号</th>
                    <th className={TH_CLS}>客户机会</th>
                    <th className={TH_CLS}>模式</th>
                    <th className={TH_CLS}>回执状态</th>
                    <th className={TH_CLS}>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {!holdsPager.pagedRows.length ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-xs text-fg-muted">
                        暂无锁房记录
                      </td>
                    </tr>
                  ) : (
                    holdsPager.pagedRows.map((row) => (
                      <tr key={row.id} className="hover:bg-surface-hover/50">
                        <td className={TD_CLS}>{row.id}</td>
                        <td className={TD_CLS}>{row.unitId}</td>
                        <td className={TD_CLS}>{oppLabel(row.opportunityId)}</td>
                        <td className={TD_CLS}>{row.requestMode === "AGENCY_APPLY" ? "代理回执" : "自营锁房"}</td>
                        <td className={TD_CLS}>
                          <StatusBadge
                            tone={
                              row.requestStatus === "CONFIRMED"
                                ? "success"
                                : row.requestStatus === "PENDING_CONFIRMATION"
                                  ? "warning"
                                  : row.requestStatus === "REJECTED"
                                    ? "danger"
                                    : "neutral"
                            }
                          >
                            {HOLD_STATUS_MAP[row.requestStatus] || row.requestStatus}
                          </StatusBadge>
                        </td>
                        <td className={TD_CLS}>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {canSite && row.requestStatus === "PENDING_CONFIRMATION" && (
                              <>
                                <Button size="xs" variant="soft" onClick={() => handleHoldDecision(row, true)}>
                                  确认回执
                                </Button>
                                <Button size="xs" variant="dangerOutline" onClick={() => handleHoldDecision(row, false)}>
                                  驳回
                                </Button>
                              </>
                            )}
                            {canTrade && row.requestStatus === "CONFIRMED" && (
                              <Button size="xs" variant="link" onClick={() => triggerQuoteFromHold(row)}>
                                据此房发起报价
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </DataTableShell>
              <ReTablePager
                page={holdsPager.page}
                size={holdsPager.size}
                total={holdsPager.total}
                onPageChange={holdsPager.setPage}
                onSizeChange={holdsPager.setSize}
              />
            </SurfaceCard>
          )}

          {/* Tab 4: 报价与双方案比价 */}
          {activeSubTab === "quotes" && showTab("quotes") && (
            <SurfaceCard>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                {canTrade && (
                  <Button variant="primary" size="sm" onClick={() => openQuoteModal()}>
                    生成报价单
                  </Button>
                )}
                <Button variant="soft" size="sm" onClick={() => setQuoteSheetVisible(true)}>
                  置业计划书
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={selectedQuoteIds.length !== 2}
                  onClick={() => void runCompareQuotes()}
                >
                  对比所选报价（{selectedQuoteIds.length}/2）
                </Button>
              </div>

              {compareResult && (
                <InlineAlert
                  tone="info"
                  closable
                  onClose={() => setCompareResult(null)}
                  className="mb-3"
                  title={`对比结论（#${compareResult.quoteIdA} vs #${compareResult.quoteIdB}）`}
                >
                  实付差额 {formatExactMoney(compareResult.payableDiff)} · 名义优惠{" "}
                  {formatExactMoney(compareResult.benefitValueA)} / {formatExactMoney(compareResult.benefitValueB)}，相差{" "}
                  {formatExactMoney(compareResult.benefitDifference)} · {compareResult.recommendation}
                </InlineAlert>
              )}

              <DataTableShell>
                <thead>
                  <tr>
                    <th className={TH_CLS} style={{ width: 36 }} />
                    <th className={TH_CLS}>单号</th>
                    <th className={TH_CLS}>客户</th>
                    <th className={TH_CLS}>表价</th>
                    <th className={TH_CLS}>优惠减免</th>
                    <th className={TH_CLS}>实付总价</th>
                    <th className={TH_CLS}>审批状态</th>
                    <th className={TH_CLS}>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {!quotesPager.pagedRows.length ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-xs text-fg-muted">
                        暂无报价单
                      </td>
                    </tr>
                  ) : (
                    quotesPager.pagedRows.map((row) => (
                      <tr key={row.id} className="hover:bg-surface-hover/50">
                        <td className={TD_CLS}>
                          <input
                            type="checkbox"
                            checked={selectedQuoteIds.includes(row.id)}
                            onChange={() =>
                              setSelectedQuoteIds((prev) =>
                                prev.includes(row.id) ? prev.filter((id) => id !== row.id) : [...prev, row.id]
                              )
                            }
                          />
                        </td>
                        <td className={TD_CLS}>{row.id}</td>
                        <td className={TD_CLS}>{oppLabel(row.opportunityId)}</td>
                        <td className={`${TD_CLS} tabular-nums`}>{moneyFmt(row.listTotalPrice, row.currency)}</td>
                        <td className={`${TD_CLS} tabular-nums`}>{moneyFmt(row.discountAmount, row.currency)}</td>
                        <td className={`${TD_CLS} tabular-nums font-medium`}>
                          {moneyFmt(row.payableTotalPrice, row.currency)}
                        </td>
                        <td className={TD_CLS}>
                          <StatusBadge
                            tone={
                              row.approvalStatus === "APPROVED"
                                ? "success"
                                : row.approvalStatus === "REJECTED"
                                  ? "danger"
                                  : "warning"
                            }
                          >
                            {QUOTE_STATUS_MAP[row.approvalStatus] || row.approvalStatus}
                          </StatusBadge>
                        </td>
                        <td className={TD_CLS}>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {canManage && row.approvalStatus === "PENDING_APPROVAL" && (
                              <>
                                <Button size="xs" variant="soft" onClick={() => void handleApproveQuote(row, true)}>
                                  通过
                                </Button>
                                <Button
                                  size="xs"
                                  variant="dangerOutline"
                                  onClick={() => void handleApproveQuote(row, false)}
                                >
                                  驳回
                                </Button>
                              </>
                            )}
                            {canTrade && row.subscribable && (
                              <Button size="xs" variant="link" onClick={() => void openSubscribeFromQuote(row)}>
                                转认购
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </DataTableShell>
              <ReTablePager
                page={quotesPager.page}
                size={quotesPager.size}
                total={quotesPager.total}
                onPageChange={quotesPager.setPage}
                onSizeChange={quotesPager.setSize}
              />
            </SurfaceCard>
          )}
        </div>
      )}

      {/* Pickers & Modals */}
      <ReTradeQuotePicker
        open={sourcesOpen}
        onOpenChange={setSourcesOpen}
        projectId={selectedProjectId}
        opportunityId={opportunityId}
        projectName={projectLabel}
        opportunityName={oppLabel}
        canQuote={allowed("contracts/quotes")}
        onSelect={(q) => void openSubscribeFromQuote(q)}
        onCreate={() => {
          setSourcesOpen(false);
          sourceRoute("contracts/quotes", undefined, undefined, "1");
        }}
      />

      <ReQuoteSheetDialog open={quoteSheetVisible} onOpenChange={setQuoteSheetVisible} project={currentTradeProject} />

      <ModalDialog
        open={Boolean(signConfirmOrder)}
        onOpenChange={(o) => { if (!o && !signing) setSignConfirmOrder(null); }}
        title="签约前核对"
        maxWidth="480px"
        footer={<>
          <Button variant="outline" disabled={signing} onClick={() => setSignConfirmOrder(null)}>稍后处理</Button>
          <Button variant="primary" loading={signing} disabled={verifiedDocs.length !== missingDocs.length}
            onClick={() => void confirmSignOrder()}>确认已完成网签</Button>
        </>}
      >
        <p className="mb-3 text-sm">成交单 {signConfirmOrder?.orderNo}</p>
        {missingDocs.length > 0 && <p className="mb-2 text-sm text-fg-secondary">认购时还有以下材料待补，请核验原件后逐项勾选。</p>}
        {missingDocs.map((doc, i) => <label key={i} className="flex items-center gap-2 py-2 text-sm">
          <input type="checkbox" checked={verifiedDocs.includes(i)}
            onChange={() => setVerifiedDocs((ids) => ids.includes(i) ? ids.filter((v) => v !== i) : [...ids, i])} />
          {doc}
        </label>)}
        <p className="mt-3 text-sm text-fg-secondary">确认后计入签约业绩，到账金额由财务另行登记。</p>
      </ModalDialog>

      <ModalDialog
        open={bundleModalText !== null}
        onOpenChange={(o) => {
          if (!o) setBundleModalText(null);
        }}
        title="认购关系"
        maxWidth="420px"
        footer={
          <Button variant="primary" size="sm" onClick={() => setBundleModalText(null)}>
            关闭
          </Button>
        }
      >
        <p className="text-xs text-fg-secondary">{bundleModalText}</p>
      </ModalDialog>

      {/* 换房弹窗 */}
      <ModalDialog
        open={swapDialogVisible}
        onOpenChange={setSwapDialogVisible}
        title="发起换房申请"
        maxWidth="500px"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setSwapDialogVisible(false)}>
              取消
            </Button>
            <Button variant="primary" size="sm" onClick={() => void submitSwap()}>
              确认提交换房
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-xs">
          <div className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">目标可售房</span>
            <ReTradeRoomSelect
              value={swapTargetUnitId}
              onChange={(id) => {
                setSwapTargetUnitId(id);
                setSwapQuoteId(undefined);
              }}
              projectId={activeOrder?.projectId}
            />
          </div>
          <div className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">目标报价</span>
            <Select
              size="sm"
              value={swapQuoteId ? String(swapQuoteId) : SENTINEL_NONE}
              onValueChange={(v) => setSwapQuoteId(v === SENTINEL_NONE ? undefined : Number(v))}
              options={[
                { value: SENTINEL_NONE, label: "按现行房价换入" },
                ...quotesForTarget.map((q) => ({
                  value: String(q.id),
                  label: `报价 ${q.id} · ${formatExactMoney(q.payableTotalPrice)}`
                }))
              ]}
            />
          </div>
        </div>
      </ModalDialog>

      {/* 复核合同变更弹窗 */}
      <ModalDialog
        open={reviewDialog}
        onOpenChange={setReviewDialog}
        title="复核合同变更"
        maxWidth="580px"
        footer={
          <>
            <Button variant="dangerOutline" size="sm" onClick={() => void decideModification(false)}>
              退回申请
            </Button>
            <Button variant="primary" size="sm" onClick={() => void decideModification(true)}>
              核准变更
            </Button>
          </>
        }
      >
        {reviewOrder && reviewProposal && (
          <div className="flex flex-col gap-3 text-xs">
            <div className="grid grid-cols-1 gap-2 rounded-lg border border-line-subtle bg-surface-subtle p-3">
              <div><strong>客户原署名：</strong>{parseBuyersDisplay(reviewOrder.buyerInfoJson)}</div>
              <div><strong>申请署名：</strong>{reviewProposal.buyerInfoJson ? parseBuyersDisplay(reviewProposal.buyerInfoJson) : "沿用原署名"}</div>
              <div><strong>付款方式：</strong>{methodName(reviewOrder.paymentMethod)} 改为 {methodName(reviewProposal.paymentMethod)}</div>
              {reviewProposal.downPaymentRatio ? <div><strong>申请首付比例：</strong>{reviewProposal.downPaymentRatio * 100}%</div> : null}
              {reviewProposal.disposition && (
                <div>
                  <strong>处置申请：</strong>
                  {reviewProposal.disposition === "FORFEIT_DEPOSIT"
                    ? "没收定金并退订"
                    : reviewProposal.disposition === "EXTEND"
                      ? "延长签约期限"
                      : "解除认购或合同"}
                </div>
              )}
              <div><strong>申请原因：</strong>{reviewRequest?.reason}</div>
              {reviewProposal.signedAgreement && <div><strong>补充协议：</strong>{reviewProposal.signedAgreement}</div>}
            </div>
            <Textarea
              rows={3}
              maxLength={300}
              value={reviewEvidence}
              onChange={(e) => setReviewEvidence(e.target.value)}
              placeholder="填写核验依据或退回原因"
            />
          </div>
        )}
      </ModalDialog>

      {/* 变更付款方式与共同买受人弹窗 */}
      <ModalDialog
        open={modifyDialogVisible}
        onOpenChange={setModifyDialogVisible}
        title="变更付款方式与共同买受人"
        maxWidth="760px"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setModifyDialogVisible(false)}>
              取消
            </Button>
            <Button variant="primary" size="sm" onClick={() => void submitModifyOrder()}>
              提交变更申请
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <span className="font-medium text-fg-secondary">付款方式</span>
              <Select
                size="sm"
                value={modifyPaymentMethod}
                onValueChange={setModifyPaymentMethod}
                options={[
                  { value: "MORTGAGE", label: "按揭贷款" },
                  { value: "ALL_CASH", label: "一次性全款" },
                  { value: "INSTALLMENT", label: "分期付款" }
                ]}
              />
            </div>
            <label className="flex flex-col gap-1">
              <span className="font-medium text-fg-secondary">首付比例(%)</span>
              <Input
                type="number"
                className="h-8 text-xs"
                min={15}
                max={100}
                value={modifyDownPaymentRatio}
                onChange={(e) => setModifyDownPaymentRatio(Number(e.target.value) || 30)}
              />
            </label>
          </div>
          <label className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">申请原因</span>
            <Input value={modifyReason} maxLength={300} onChange={(e) => setModifyReason(e.target.value)} />
          </label>
          {activeOrder?.orderStatus === "SIGNED" && (
            <label className="flex flex-col gap-1">
              <span className="font-medium text-fg-secondary">补充协议</span>
              <Input
                value={modifySignedAgreement}
                maxLength={200}
                placeholder="双方签署的补充协议编号"
                onChange={(e) => setModifySignedAgreement(e.target.value)}
              />
            </label>
          )}
          <div className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">新买方已核验</span>
            <div className="flex flex-wrap gap-3">
              {COMPLIANCE_CHECKLIST.map((m) => (
                <label key={m} className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={modifyCheckedMaterials.includes(m)}
                    onChange={() =>
                      setModifyCheckedMaterials((prev) =>
                        prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m]
                      )
                    }
                  />
                  <span>{m}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between">
            <strong className="text-fg">签约买受人清单</strong>
            <Button
              size="xs"
              variant="outline"
              onClick={() =>
                setModifyBuyers((prev) => [...prev, { name: "", idNo: "", phone: "", sharePct: 0, role: "CO_BUYER" }])
              }
            >
              + 添加共同买受人
            </Button>
          </div>
          <DataTableShell>
            <thead>
              <tr>
                <th className={TH_CLS}>姓名</th>
                <th className={TH_CLS}>主体身份</th>
                <th className={TH_CLS}>证件号</th>
                <th className={TH_CLS}>联系电话</th>
                <th className={TH_CLS}>份额(%)</th>
                <th className={TH_CLS}>删</th>
              </tr>
            </thead>
            <tbody>
              {modifyBuyers.map((b, idx) => (
                <tr key={idx}>
                  <td className={TD_CLS}>
                    <Input
                      className="h-7 text-xs"
                      value={b.name}
                      onChange={(e) =>
                        setModifyBuyers((prev) => prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)))
                      }
                    />
                  </td>
                  <td className={TD_CLS}>
                    <Select
                      size="sm"
                      value={b.role}
                      onValueChange={(v) =>
                        setModifyBuyers((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, role: v as BuyerEntry["role"] } : x))
                        )
                      }
                      options={[
                        { value: "PRIMARY", label: "主买受人" },
                        { value: "CO_BUYER", label: "共有人" },
                        { value: "AGENT", label: "委托代理人" }
                      ]}
                    />
                  </td>
                  <td className={TD_CLS}>
                    <Input
                      className="h-7 text-xs"
                      value={b.idNo}
                      onChange={(e) =>
                        setModifyBuyers((prev) => prev.map((x, i) => (i === idx ? { ...x, idNo: e.target.value } : x)))
                      }
                    />
                  </td>
                  <td className={TD_CLS}>
                    <Input
                      className="h-7 text-xs"
                      value={b.phone}
                      onChange={(e) =>
                        setModifyBuyers((prev) => prev.map((x, i) => (i === idx ? { ...x, phone: e.target.value } : x)))
                      }
                    />
                  </td>
                  <td className={TD_CLS}>
                    <Input
                      type="number"
                      className="h-7 w-[74px] text-xs"
                      min={0}
                      max={100}
                      value={b.sharePct}
                      onChange={(e) =>
                        setModifyBuyers((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, sharePct: Number(e.target.value) || 0 } : x))
                        )
                      }
                    />
                  </td>
                  <td className={TD_CLS}>
                    {modifyBuyers.length > 1 && (
                      <Button
                        size="xs"
                        variant="dangerOutline"
                        onClick={() => setModifyBuyers((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        删
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTableShell>
        </div>
      </ModalDialog>

      {/* 退房/违约处置弹窗 */}
      <ModalDialog
        open={Boolean(breachModal)}
        onOpenChange={(o) => {
          if (!o) setBreachModal(null);
        }}
        title="退房 / 违约处置"
        maxWidth="480px"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setBreachModal(null)}>
              取消
            </Button>
            <Button variant="danger" size="sm" onClick={() => void submitBreach()}>
              提交申请
            </Button>
          </>
        }
      >
        {breachModal && (
          <div className="flex flex-col gap-3 text-xs">
            <p className="text-fg-secondary">
              确认对成交单 <strong>{breachModal.order.orderNo}</strong> 执行「
              {breachModal.action === "FORFEIT_DEPOSIT" ? "没收定金退房" : "协议退房解约"}」？
            </p>
            <label className="flex flex-col gap-1">
              <span className="font-medium text-fg-secondary">处置原因 *</span>
              <Textarea rows={2} value={breachReason} onChange={(e) => setBreachReason(e.target.value)} />
            </label>
            {breachModal.order.orderStatus === "SIGNED" && (
              <label className="flex flex-col gap-1">
                <span className="font-medium text-fg-secondary">双方已签的解除协议编号 *</span>
                <Input value={breachAgreement} onChange={(e) => setBreachAgreement(e.target.value)} />
              </label>
            )}
          </div>
        )}
      </ModalDialog>

      {/* 推进按揭节点弹窗 */}
      <ModalDialog
        open={mortgageDialogVisible}
        onOpenChange={setMortgageDialogVisible}
        title="推进按揭节点"
        maxWidth="420px"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setMortgageDialogVisible(false)}>
              取消
            </Button>
            <Button variant="primary" size="sm" onClick={() => void submitMortgageStage()}>
              保存按揭状态
            </Button>
          </>
        }
      >
        <Select
          size="sm"
          value={mortgageStageValue}
          onValueChange={setMortgageStageValue}
          options={[
            { value: "SUBMITTED", label: "资料已送银行" },
            { value: "BANK_APPROVED", label: "银行已批贷" },
            { value: "MORTGAGE_REGISTERED", label: "已完成抵押登记" },
            { value: "BANK_DISBURSED", label: "银行已放款" },
            { value: "REJECTED", label: "银行拒贷" }
          ]}
        />
      </ModalDialog>

      {/* 发起新客户报备弹窗 */}
      <ModalDialog
        open={filingDialogVisible}
        onOpenChange={setFilingDialogVisible}
        title="发起新客户报备"
        maxWidth="520px"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setFilingDialogVisible(false)}>
              取消
            </Button>
            <Button variant="primary" size="sm" onClick={() => void submitFiling()}>
              确认报备
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-xs">
          <div className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">客户家庭</span>
            <ReTradeSourceSelect kind="opportunity" value={filingOppId} onChange={setFilingOppId} />
          </div>
          <div className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">报备项目</span>
            <ReTradeSourceSelect kind="project" value={filingProjectId} onChange={setFilingProjectId} />
          </div>
          <div className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">电话情况</span>
            <SegmentedTabs
              size="sm"
              value={filingContactMode}
              onChange={setFilingContactMode}
              options={[
                { value: "phone", label: "有联系电话" },
                { value: "none", label: "无手机号" }
              ]}
            />
          </div>
          {filingContactMode === "phone" && (
            <label className="flex flex-col gap-1">
              <span className="font-medium text-fg-secondary">脱敏电话 *</span>
              <Input
                value={filingMaskedMobile}
                maxLength={32}
                placeholder="如 138****1234"
                onChange={(e) => setFilingMaskedMobile(e.target.value)}
              />
            </label>
          )}
          <label className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">预计到场 *</span>
            <Input
              type="datetime-local"
              value={filingExpectedVisitAt}
              onChange={(e) => setFilingExpectedVisitAt(e.target.value)}
            />
          </label>
        </div>
      </ModalDialog>

      {/* 到场核销弹窗 */}
      <ModalDialog
        open={arrivalDialog}
        onOpenChange={setArrivalDialog}
        title="办理到场核销"
        maxWidth="440px"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setArrivalDialog(false)}>
              取消
            </Button>
            <Button variant="primary" size="sm" loading={verifying} onClick={() => void verifyArrival()}>
              确认到场
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-xs">
          <p className="font-medium text-fg">
            {oppLabel(arrival?.opportunityId)} · 报备 #{arrival?.id}
          </p>
          <SegmentedTabs
            size="sm"
            value={arrivalMode}
            onChange={setArrivalMode}
            options={[
              { value: "code", label: "客户出示核销码" },
              { value: "walkin", label: "无手机号，现场核对" }
            ]}
          />
          {arrivalMode === "code" ? (
            <label className="flex flex-col gap-1">
              <span className="font-medium text-fg-secondary">到场核销码</span>
              <Input value={arrivalCode} onChange={(e) => setArrivalCode(e.target.value)} placeholder="输入客户出示的核销码" />
            </label>
          ) : (
            <p className="text-fg-secondary">请与现场来访人核对称谓和报备信息后确认到场。</p>
          )}
          <label className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">现场登记编号（选填）</span>
            <Input value={arrivalEvidence} maxLength={256} onChange={(e) => setArrivalEvidence(e.target.value)} />
          </label>
        </div>
      </ModalDialog>

      {/* 申请锁定可售房源 */}
      <ModalDialog
        open={holdDialogVisible}
        onOpenChange={setHoldDialogVisible}
        title="申请锁定可售房源"
        maxWidth="500px"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setHoldDialogVisible(false)}>
              取消
            </Button>
            <Button variant="primary" size="sm" onClick={() => void submitHold()}>
              提交锁房
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-xs">
          <div className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">楼盘</span>
            <ReTradeSourceSelect kind="project" value={selectedProjectId} onChange={setSelectedProjectId} placeholder="选择房号所在项目" />
          </div>
          <div className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">客户</span>
            <ReTradeSourceSelect kind="opportunity" value={holdOppId} onChange={setHoldOppId} />
          </div>
          <div className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">房源</span>
            <ReTradeRoomSelect value={holdUnitId} onChange={setHoldUnitId} projectId={selectedProjectId} />
          </div>
        </div>
      </ModalDialog>

      {/* 创建成交报价单 */}
      <ModalDialog
        open={quoteDialogVisible}
        onOpenChange={setQuoteDialogVisible}
        title="创建成交报价单"
        maxWidth="520px"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setQuoteDialogVisible(false)}>
              取消
            </Button>
            <Button variant="primary" size="sm" loading={savingQuote} onClick={() => void submitQuote()}>
              提交报价单
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-xs">
          <div className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">楼盘</span>
            <ReTradeSourceSelect kind="project" value={selectedProjectId} onChange={setSelectedProjectId} placeholder="选择房号所在项目" />
          </div>
          <div className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">客户</span>
            <ReTradeSourceSelect kind="opportunity" value={quoteOppId} onChange={setQuoteOppId} />
          </div>
          <div className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">房源</span>
            <ReTradeRoomSelect value={quoteUnitId} onChange={setQuoteUnitId} projectId={selectedProjectId} linkedHold />
          </div>
          <div className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">优惠减免(元)</span>
            <ReMoneyInput value={quoteDiscount} onChange={setQuoteDiscount} />
          </div>
          <div className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">给客户的车位补贴（元）</span>
            <ReMoneyInput value={quoteParkingAllowance} onChange={setQuoteParkingAllowance} />
          </div>
          <div className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">内部成本承担方</span>
            <SegmentedTabs
              size="sm"
              value={quoteCostBearer}
              onChange={setQuoteCostBearer}
              options={[
                { value: "STORE", label: "门店" },
                { value: "DEVELOPER", label: "开发商" }
              ]}
            />
          </div>
          <div className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">门店承担成本（元）</span>
            <ReMoneyInput value={quoteStoreSubsidy} onChange={setQuoteStoreSubsidy} />
          </div>
        </div>
      </ModalDialog>

      {/* 报价单转正式认购签约 */}
      <ModalDialog
        open={subscribeDialogVisible}
        onOpenChange={setSubscribeDialogVisible}
        title="报价单转正式认购签约"
        maxWidth="780px"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setSubscribeDialogVisible(false)}>
              取消
            </Button>
            <Button variant="primary" size="sm" loading={subscribing} onClick={() => void confirmSubscribeOrder()}>
              生成认购单与分期计划
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-xs">
          {activeQuoteForOrder?.productType === "RESIDENTIAL" && (
            <div className="flex flex-col gap-1">
              <span className="font-medium text-fg-secondary">同时认购车位</span>
              <Select
                size="sm"
                value={parkingQuoteId ? String(parkingQuoteId) : SENTINEL_NONE}
                onValueChange={(v) => setParkingQuoteId(v === SENTINEL_NONE ? undefined : Number(v))}
                options={[
                  { value: SENTINEL_NONE, label: parkingQuotes.length ? "仅认购住宅" : "仅认购住宅（暂无有效车位报价）" },
                  ...parkingQuotes.map((q) => ({
                    value: String(q.id),
                    label: `${q.unitLabel} · ${formatExactMoney(q.payableTotalPrice)}`
                  }))
                ]}
              />
              {parkingQuoteId && (
                <p className="text-[11px] text-fg-muted">车位使用所选报价全款认购，单独生成合同、收款计划和佣金。</p>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <span className="font-medium text-fg-secondary">付款方式</span>
              <Select
                size="sm"
                value={subPaymentMethod}
                onValueChange={setSubPaymentMethod}
                options={[
                  { value: "MORTGAGE", label: "按揭贷款" },
                  { value: "ALL_CASH", label: "一次性全款" },
                  { value: "INSTALLMENT", label: "分期付款" }
                ]}
              />
            </div>
            <label className="flex flex-col gap-1">
              <span className="font-medium text-fg-secondary">最迟网签日</span>
              <Input type="date" value={subSignDeadline} onChange={(e) => setSubSignDeadline(e.target.value)} />
            </label>
          </div>

          <div className="flex items-center justify-between">
            <strong className="text-fg">签约买受人明细</strong>
            <Button
              size="xs"
              variant="outline"
              onClick={() =>
                setSubBuyers((prev) => [...prev, { name: "", idNo: "", phone: "", sharePct: 0, role: "CO_BUYER" }])
              }
            >
              + 添加共同买受人
            </Button>
          </div>

          <DataTableShell>
            <thead>
              <tr>
                <th className={TH_CLS}>买受人姓名</th>
                <th className={TH_CLS}>主体身份</th>
                <th className={TH_CLS}>身份证/证件号</th>
                <th className={TH_CLS}>联系电话</th>
                <th className={TH_CLS}>份额(%)</th>
                <th className={TH_CLS}>删</th>
              </tr>
            </thead>
            <tbody>
              {subBuyers.map((b, idx) => (
                <tr key={idx}>
                  <td className={TD_CLS}>
                    <Input
                      className="h-7 text-xs"
                      placeholder="姓名"
                      value={b.name}
                      onChange={(e) =>
                        setSubBuyers((prev) => prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)))
                      }
                    />
                  </td>
                  <td className={TD_CLS}>
                    <Select
                      size="sm"
                      value={b.role}
                      onValueChange={(v) =>
                        setSubBuyers((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, role: v as BuyerEntry["role"] } : x))
                        )
                      }
                      options={[
                        { value: "PRIMARY", label: "主买受人" },
                        { value: "CO_BUYER", label: "共有人" },
                        { value: "AGENT", label: "委托代理人" }
                      ]}
                    />
                  </td>
                  <td className={TD_CLS}>
                    <Input
                      className="h-7 text-xs"
                      placeholder="证件号"
                      value={b.idNo}
                      onChange={(e) =>
                        setSubBuyers((prev) => prev.map((x, i) => (i === idx ? { ...x, idNo: e.target.value } : x)))
                      }
                    />
                  </td>
                  <td className={TD_CLS}>
                    <Input
                      className="h-7 text-xs"
                      placeholder="手机号"
                      value={b.phone}
                      onChange={(e) =>
                        setSubBuyers((prev) => prev.map((x, i) => (i === idx ? { ...x, phone: e.target.value } : x)))
                      }
                    />
                  </td>
                  <td className={TD_CLS}>
                    <Input
                      type="number"
                      className="h-7 w-[74px] text-xs"
                      min={0}
                      max={100}
                      value={b.sharePct}
                      onChange={(e) =>
                        setSubBuyers((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, sharePct: Number(e.target.value) || 0 } : x))
                        )
                      }
                    />
                  </td>
                  <td className={TD_CLS}>
                    {subBuyers.length > 1 && (
                      <Button
                        size="xs"
                        variant="dangerOutline"
                        onClick={() => setSubBuyers((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        删
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTableShell>

          <div className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">已收签约材料</span>
            <div className="flex flex-wrap gap-3">
              {COMPLIANCE_CHECKLIST.map((doc) => (
                <label key={doc} className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={subCollectedMaterials.includes(doc)}
                    onChange={() =>
                      setSubCollectedMaterials((prev) =>
                        prev.includes(doc) ? prev.filter((x) => x !== doc) : [...prev, doc]
                      )
                    }
                  />
                  <span>{doc}</span>
                </label>
              ))}
            </div>
          </div>
        </div>
      </ModalDialog>

      <PromptModal
        open={Boolean(promptState)}
        onOpenChange={(o) => {
          if (!o) setPromptState(null);
        }}
        title={promptState?.title || ""}
        description={promptState?.description}
        placeholder={promptState?.placeholder}
        danger={promptState?.danger}
        onConfirm={async (val) => {
          try {
            await promptState?.onConfirm(val);
          } catch (e) {
            toast.error(errMsg(e, "提交失败"));
          }
        }}
      />
    </section>
  );
}
