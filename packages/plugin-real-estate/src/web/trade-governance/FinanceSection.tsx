import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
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
  adjustReCommissionCrossPeriod,
  approveReDirectExpense,
  clawbackReCommissions,
  createReCommissionDispute,
  createReTierRule,
  exportReCommissionLedgers,
  getReFinanceOverview,
  listReCommissionDisputes,
  listReCommissionLedgers,
  listReDirectExpenses,
  listReOrders,
  listRePersonalDeficits,
  listReTierRules,
  recordReReceipt,
  resolveReCommissionDispute,
  saveReCommissionScheme,
  submitReDirectExpense,
  triggerReTierRollbackDeficit,
  workPageRows,
  type ReCommissionLedgerRow,
  type ReFinanceOverview,
  type ReOrderRow,
  type ReTierRule,
  type WorkplaceRow
} from "../../api";
import { formatExactMoney } from "../../utils/re-money";
import { ReFinanceOrderPicker } from "./ReFinanceOrderPicker";
import { ReMoneyInput } from "./ReMoneyInput";
import {
  DataTableShell,
  ReTablePager,
  SENTINEL_ALL,
  SENTINEL_NONE,
  SectionCardHeader,
  TD_CLS,
  TH_CLS,
  errMsg,
  localMonth,
  useClientPagination,
  useCurrentAuth,
  useRePageAccess,
  useReWorkPage,
  useTradeGovernanceStore
} from "./_shared";

const LEDGER_LABELS: Record<string, string> = {
  ACCRUAL: "实收计提",
  CLAWBACK: "退款冲回",
  ADJUSTMENT: "核准调账",
  PENALTY_SPLIT: "违约金分成",
  TIER_BONUS: "阶梯奖金",
  TIER_REVERSAL: "阶梯奖金冲回",
  CLOSER: "成交",
  VISIT_HOST: "带看",
  DEVELOPER: "拓客",
  ACCRUED: "待发放",
  PAID: "已发放",
  REVERSED: "已冲回",
  ADJUSTED: "已调账"
};

const DISPUTE_REASONS: Record<string, string> = {
  SPLIT_PCT_MISMATCH: "分佣比例与带看贡献不符",
  COOP_SHARE_MISSING: "跨店协作漏计份额",
  CLAWBACK_AMOUNT_ERROR: "退房扣减金额有误"
};

const DISPUTE_STATES: Record<string, string> = {
  OPEN: "待复核",
  UPHELD_ADJUSTED: "异议成立",
  REJECTED: "已驳回"
};

const ledgerLabel = (v: string) => LEDGER_LABELS[v] || v;
const ledgerMoney = (amount: number, currency = "CNY") =>
  `${Number(amount).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;

type FinanceTab = "receipt" | "expenses" | "disputes" | "adjust" | "scheme";
const PAGE_TO_TAB: Record<string, FinanceTab> = {
  receipts: "receipt",
  expenses: "expenses",
  disputes: "disputes",
  adjustments: "adjust",
  schemes: "scheme"
};

interface EmbeddedQueueHandle {
  reload: () => Promise<void>;
}

const EmbeddedFinanceQueue = forwardRef<
  EmbeddedQueueHandle,
  { source: string; heading: string; projectId?: number }
>(function EmbeddedFinanceQueue({ source, heading, projectId }, ref) {
  const [rows, setRows] = useState<WorkplaceRow[]>([]);
  const [loading, setLoading] = useState(false);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const res = await workPageRows(source, { projectId, pageNo: 1, size: 30 });
      setRows(res?.rows || []);
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [source, projectId]);

  useImperativeHandle(ref, () => ({ reload }), [reload]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const cols = useMemo(() => {
    if (!rows.length) return [];
    if (source === "funds/receipts") return ["receivedAt", "amount", "kind", "payer", "voucher", "orderNo", "legalEntity"];
    const ignored = new Set(["ownerId", "opportunityId", "orderId", "projectId"]);
    return Object.keys(rows[0]).filter((k) => !ignored.has(k)).slice(0, 7);
  }, [rows, source]);

  return (
    <div className="mb-3">
      <div className="mb-2 flex items-center justify-between">
        <strong className="text-xs text-fg">{heading}</strong>
        <Button variant="ghost" size="xs" loading={loading} onClick={() => void reload()}>
          刷新列表
        </Button>
      </div>
      <DataTableShell>
        <thead>
          <tr>
            {cols.length ? (
              cols.map((c) => (
                <th key={c} className={TH_CLS}>
                  {({ receivedAt: "到账时间", amount: "到账金额", kind: "收款性质", payer: "付款人", voucher: "凭证号", orderNo: "成交单号", legalEntity: "收款主体" } as Record<string, string>)[c] ?? c}
                </th>
              ))
            ) : (
              <th className={TH_CLS}>{heading}</th>
            )}
          </tr>
        </thead>
        <tbody>
          {!rows.length ? (
            <tr>
              <td colSpan={Math.max(1, cols.length)} className="py-6 text-center text-xs text-fg-muted">
                暂无记录
              </td>
            </tr>
          ) : (
            rows.map((r, idx) => (
              <tr key={r.id ?? idx} className="hover:bg-surface-hover/50">
                {cols.map((c) => (
                  <td key={c} className={TD_CLS}>
                    {r[c] == null ? "-" : c === "amount" ? ledgerMoney(Number(r[c]), String(r.currency || "CNY"))
                      : c === "receivedAt" ? String(r[c]).replace("T", " ").slice(0, 16)
                      : c === "kind" ? ({ HOUSING_CASH: "自销房款", COMPANY_HOUSING_CASH: "自销房款", AGENCY_SERVICE_FEE: "代理服务费", DEVELOPER_ESCROW: "开发商收款备案" } as Record<string,string>)[String(r[c])] ?? String(r[c])
                      : typeof r[c] === "object" ? JSON.stringify(r[c]) : String(r[c])}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </DataTableShell>
    </div>
  );
});

export interface FinanceSectionProps {
  initialTab?: FinanceTab;
  initialMode?: "MY_COMMISSIONS" | "FINANCE_SETTLEMENT";
}

export function FinanceSection({ initialTab, initialMode }: FinanceSectionProps = {}) {
  const navigate = useNavigate();
  const { user, hasPermission } = useCurrentAuth();
  const canVisit = useRePageAccess();
  const { page, handle, pageLabel, recordId, searchParams } = useReWorkPage();

  const projects = useTradeGovernanceStore((s) => s.projects);
  const teamUsers = useTradeGovernanceStore((s) => s.teamUsers);
  const ensureProjects = useTradeGovernanceStore((s) => s.ensureProjects);
  const ensureTeamUsers = useTradeGovernanceStore((s) => s.ensureTeamUsers);
  const consumeIntent = useTradeGovernanceStore((s) => s.consumeIntent);

  const receiptQueueRef = useRef<EmbeddedQueueHandle | null>(null);
  const schemeQueueRef = useRef<EmbeddedQueueHandle | null>(null);
  const budgetQueueRef = useRef<EmbeddedQueueHandle | null>(null);

  const permit = useCallback((p: string) => hasPermission("biz_real_estate:" + p), [hasPermission]);
  const homeTab = PAGE_TO_TAB[page];
  const [financeTab, setFinanceTab] = useState<FinanceTab>(homeTab || initialTab || "receipt");
  useEffect(() => {
    if (homeTab) setFinanceTab(homeTab);
  }, [homeTab]);

  const isCashier = permit("cashier");
  const isPersonal = page === "mine" || (page === "disputes" && !permit("commission_review"));
  const canManage =
    permit("cashier") ||
    permit("commission_review") ||
    permit("commission_rules") ||
    permit("commission_adjust") ||
    permit("cash_review");

  const [viewMode, setViewMode] = useState<"MY_COMMISSIONS" | "FINANCE_SETTLEMENT">(
    initialMode || (isPersonal || (!handle && !canManage) ? "MY_COMMISSIONS" : "FINANCE_SETTLEMENT")
  );

  const showTab = useCallback(
    (tab: FinanceTab, ...caps: string[]) => (!handle || homeTab === tab) && caps.some(permit),
    [handle, homeTab, permit]
  );

  const [selectedProjectId, setSelectedProjectId] = useState<number | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [dataIssue, setDataIssue] = useState("");
  const [overview, setOverview] = useState<ReFinanceOverview | null>(null);
  const [overviewCurrency, setOverviewCurrency] = useState("CNY");

  const [ledgers, setLedgers] = useState<ReCommissionLedgerRow[]>([]);
  const [disputes, setDisputes] = useState<any[]>([]);
  const [deficits, setDeficits] = useState<any[]>([]);
  const [expenses, setExpenses] = useState<any[]>([]);
  const [orders, setOrders] = useState<ReOrderRow[]>([]);
  const [adjustments, setAdjustments] = useState<ReCommissionLedgerRow[]>([]);

  const ledgerPager = useClientPagination(ledgers, 20);
  const adjustPager = useClientPagination(adjustments, 20);
  const disputePager = useClientPagination(disputes, 20);
  const deficitPager = useClientPagination(deficits, 20);
  const expensePager = useClientPagination(expenses, 20);

  const ledgerPageSize = 200;
  const [ledgerCursors, setLedgerCursors] = useState<Array<number | undefined>>([undefined]);
  const [hasNextLedgerPage, setHasNextLedgerPage] = useState(false);
  const exportRows = page === "adjustments" ? adjustments : ledgers;

  const myCommissionTotals = useMemo(() => {
    const sums = new Map<string, number>();
    for (const row of ledgers) {
      const currency = row.currency || "CNY";
      sums.set(currency, (sums.get(currency) || 0) + Math.round(Number(row.commissionAmount) * 100));
    }
    return [...sums].map(([currency, cents]) => ledgerMoney(cents / 100, currency));
  }, [ledgers]);

  const pendingDisputeCount = useMemo(() => disputes.filter((d) => d.disputeStatus === "OPEN").length, [disputes]);

  const dataReqRef = useRef(0);
  const loadFinanceData = useCallback(
    async (opts?: {
      pid?: number;
      mode?: "MY_COMMISSIONS" | "FINANCE_SETTLEMENT";
      currency?: string;
      cursor?: number | undefined;
    }) => {
      const request = ++dataReqRef.current;
      setDataIssue("");
      setLoading(true);
      try {
        const pid = opts && "pid" in opts ? opts.pid : selectedProjectId;
        const activeMode = opts?.mode ?? viewMode;
        const curr = opts?.currency ?? overviewCurrency;
        const beforeId = opts && "cursor" in opts ? opts.cursor : ledgerCursors.at(-1);
        const mine = isPersonal || activeMode === "MY_COMMISSIONS";
        const viewer = mine ? user?.userId : undefined;
        const history = { projectId: pid, beforeId, size: ledgerPageSize + 1 };

        const [ov, ledgerRows, disputeRows, deficitRows, expenseRows, orderRows, adjustmentRows] = await Promise.all([
          !handle && isCashier ? getReFinanceOverview(pid, curr) : Promise.resolve(null),
          (permit("commission_self") || permit("commission_review") || permit("commission_adjust")) &&
          (!handle || ["mine", "adjustments"].includes(page) || (mine && page === "disputes"))
            ? listReCommissionLedgers(
                undefined,
                page === "mine" ? recordId : undefined,
                mine ? { ...history, beneficiaryUserId: viewer } : { projectId: pid }
              )
            : Promise.resolve([]),
          (permit("commission_self") || permit("commission_review") || permit("commission_adjust")) &&
          (!handle || ["mine", "disputes"].includes(page))
            ? listReCommissionDisputes()
            : Promise.resolve([]),
          (permit("commission_self") || permit("commission_review") || permit("commission_adjust")) &&
          (!handle || ["mine", "disputes"].includes(page))
            ? listRePersonalDeficits(viewer)
            : Promise.resolve([]),
          showTab("expenses", "oa", "cash_review") ? listReDirectExpenses(pid) : Promise.resolve([]),
          (showTab("receipt", "cashier") || showTab("adjust", "commission_adjust")) && permit("query")
            ? listReOrders(pid)
            : Promise.resolve([]),
          !mine && showTab("adjust", "commission_adjust")
            ? listReCommissionLedgers(undefined, undefined, { ...history, adjustmentsOnly: true })
            : Promise.resolve([])
        ]);

        if (request !== dataReqRef.current) return;
        setOverview(ov);
        setHasNextLedgerPage((mine ? ledgerRows : adjustmentRows).length > ledgerPageSize);
        setAdjustments(adjustmentRows.slice(0, ledgerPageSize));
        setLedgers(
          mine ? ledgerRows.filter((r) => !viewer || r.beneficiaryUserId === viewer).slice(0, ledgerPageSize) : ledgerRows
        );
        setDisputes(
          disputeRows.filter(
            (r) =>
              (!mine || r.appellantUserId === user?.userId || r.beneficiaryUserId === user?.userId) &&
              (!recordId || page !== "disputes" || r.id === recordId)
          )
        );
        setDeficits(deficitRows.filter((r) => !mine || !user?.userId || r.beneficiaryUserId === user?.userId));
        setExpenses(expenseRows);
        setOrders(orderRows);
      } catch (e) {
        if (request === dataReqRef.current) setDataIssue(errMsg(e, "加载财务与佣金数据失败"));
      } finally {
        if (request === dataReqRef.current) setLoading(false);
      }
    },
    [selectedProjectId, viewMode, overviewCurrency, ledgerCursors, isPersonal, user?.userId, handle, isCashier, permit, page, recordId, showTab]
  );

  // --- Receipt modal state ---
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [receiptSaving, setReceiptSaving] = useState(false);
  const [receiptIssue, setReceiptIssue] = useState("");
  const [rcptOrderId, setRcptOrderId] = useState<number | undefined>(undefined);
  const [rcptKind, setRcptKind] = useState("HOUSING_CASH");
  const [rcptChannel, setRcptChannel] = useState("BANK_TRANSFER");
  const [rcptAmount, setRcptAmount] = useState(0);
  const [rcptVoucherNo, setRcptVoucherNo] = useState("");
  const [rcptPayerName, setRcptPayerName] = useState("");
  const [rcptPayerAccount, setRcptPayerAccount] = useState("");
  const [rcptScheduleId, setRcptScheduleId] = useState<number | undefined>(undefined);

  const selectedOrder = useMemo(() => orders.find((o) => o.id === rcptOrderId), [orders, rcptOrderId]);
  const paymentPhases = useMemo(
    () => selectedOrder?.paymentSchedules?.filter((p) => !["PAID", "SUPERSEDED"].includes(String(p.status))) || [],
    [selectedOrder]
  );
  const selectedPhase = useMemo(() => paymentPhases.find((p) => p.id === rcptScheduleId), [paymentPhases, rcptScheduleId]);
  const remainingDue = useMemo(() => {
    if (!selectedPhase || rcptKind === "AGENCY_SERVICE_FEE") return undefined;
    const collected = selectedOrder?.saleMode === "AGENCY" ? selectedPhase.externalReportedAmount : selectedPhase.paidAmount;
    return Math.max(
      0,
      (Math.round(Number(selectedPhase.dueAmount || 0) * 100) - Math.round(Number(collected || 0) * 100)) / 100
    );
  }, [selectedPhase, rcptKind, selectedOrder]);

  const rememberOrder = (row: ReOrderRow) => {
    setOrders((prev) => (prev.some((o) => o.id === row.id) ? prev : [...prev, row]));
  };

  const openReceipt = useCallback(
    async (orderId?: number, scheduleId?: number) => {
      setReceiptIssue("");
      setRcptOrderId(undefined);
      setRcptScheduleId(undefined);
      setRcptKind("HOUSING_CASH");
      setRcptChannel("BANK_TRANSFER");
      setRcptAmount(0);
      setRcptVoucherNo("");
      setRcptPayerName("");
      setRcptPayerAccount("");
      setReceiptOpen(true);
      try {
        if (!orderId) {
          setOrders(await listReOrders(selectedProjectId));
          return;
        }
        let localOrders = orders;
        if (!localOrders.some((o) => o.id === orderId)) {
          const linked = await listReOrders(selectedProjectId, orderId);
          localOrders = [...localOrders, ...linked.filter((o) => o.id === orderId && !localOrders.some((x) => x.id === o.id))];
          setOrders(localOrders);
        }
        const matched = localOrders.find((o) => o.id === orderId && o.orderStatus !== "CANCELLED");
        if (!matched) {
          setReceiptIssue("这张成交单已失效或超出当前范围。");
          return;
        }
        setRcptOrderId(orderId);
        setRcptKind(matched.saleMode === "AGENCY" ? "DEVELOPER_ESCROW" : "HOUSING_CASH");
        const phases = matched.paymentSchedules?.filter((p) => !["PAID", "SUPERSEDED"].includes(String(p.status))) || [];
        if (scheduleId && phases.some((p) => p.id === scheduleId)) {
          setRcptScheduleId(scheduleId);
        } else if (scheduleId) {
          setReceiptIssue("原期次已结清或变更，请核对当前付款计划。");
        }
      } catch (e) {
        setReceiptIssue(errMsg(e, "未能读取这张成交单，请重试。"));
      }
    },
    [orders, selectedProjectId]
  );

  // --- Cross period form ---
  const [crossLedgerId, setCrossLedgerId] = useState<number | undefined>(undefined);
  const [crossDelta, setCrossDelta] = useState(0);
  const [crossMonth, setCrossMonth] = useState(() => localMonth());
  const [crossReason, setCrossReason] = useState("跨期调整");

  // Init effect
  useEffect(() => {
    void (async () => {
      if (permit("query") && viewMode !== "MY_COMMISSIONS") {
        void ensureProjects().catch(() => toast.error("项目加载失败，请刷新重试"));
        if (page !== "receipts") void ensureTeamUsers().catch(() => toast.error("人员加载失败，请刷新重试"));
      }
      const intent = (!handle || page === "receipts") && isCashier ? consumeIntent("RECORD_RECEIPT") : undefined;
      const pid = intent?.projectId ?? selectedProjectId;
      if (intent?.projectId) setSelectedProjectId(intent.projectId);
      await loadFinanceData({ pid });
      const orderId = intent?.orderId || Number(searchParams.get("orderId"));
      if ((!handle || page === "receipts") && isCashier && orderId > 0) {
        setFinanceTab("receipt");
        setViewMode("FINANCE_SETTLEMENT");
        await openReceipt(orderId, Number(searchParams.get("scheduleId")) || undefined);
      }
      const linkedLedger = Number(searchParams.get("ledgerId"));
      if (page === "adjustments" && Number.isSafeInteger(linkedLedger) && linkedLedger > 0) {
        const target = await listReCommissionLedgers(undefined, linkedLedger).catch(() => []);
        if (target.some((t) => t.id === linkedLedger)) {
          setLedgers((prev) => (prev.some((x) => x.id === linkedLedger) ? prev : [...prev, ...target]));
          setCrossLedgerId(linkedLedger);
        } else {
          setDataIssue("当前岗位查不到这条原佣金明细。");
        }
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const changeLedgerPage = async (next: boolean) => {
    if (loading) return;
    let nextCursors = [...ledgerCursors];
    if (next) {
      const last = exportRows.at(-1);
      if (!last || !hasNextLedgerPage) return;
      nextCursors.push(last.id);
    } else if (nextCursors.length > 1) {
      nextCursors.pop();
    }
    setLedgerCursors(nextCursors);
    await loadFinanceData({ cursor: nextCursors.at(-1) });
  };

  const exportLedgersCsv = async () => {
    try {
      const file = await exportReCommissionLedgers(exportRows.map((row) => row.id));
      const anchor = document.createElement("a");
      anchor.href = URL.createObjectURL(file);
      anchor.download = `佣金台账-${new Date().toISOString().slice(0, 10)}.csv`;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(anchor.href), 1000);
    } catch (e) {
      toast.error(errMsg(e, "导出失败"));
    }
  };

  const refreshFinance = async () => {
    await Promise.all([
      loadFinanceData(),
      receiptQueueRef.current?.reload(),
      schemeQueueRef.current?.reload(),
      budgetQueueRef.current?.reload()
    ]);
  };

  const submitReceipt = async () => {
    if (receiptSaving) return;
    if (!rcptOrderId || !rcptVoucherNo.trim() || !(rcptAmount > 0)) {
      setReceiptIssue("请选成交单，填写大于零的实际到账金额和凭证号。");
      return;
    }
    if (remainingDue !== undefined && rcptAmount > remainingDue) {
      setReceiptIssue("金额超过本期未收余额，请核对回单和所选期次。");
      return;
    }
    setReceiptSaving(true);
    setReceiptIssue("");
    try {
      await recordReReceipt(
        {
          orderId: rcptOrderId,
          receiptKind: rcptKind,
          settlementChannel: rcptChannel,
          amount: rcptAmount,
          voucherNo: rcptVoucherNo.trim(),
          payerName: rcptPayerName.trim() || undefined,
          payerAccountRef: rcptPayerAccount.trim() || undefined,
          scheduleId: rcptKind === "AGENCY_SERVICE_FEE" ? undefined : rcptScheduleId
        },
        `rcpt-${rcptOrderId}-${rcptVoucherNo.trim()}`
      );
      setReceiptOpen(false);
      toast.success(rcptKind === "DEVELOPER_ESCROW" ? "已登记开发商收款备案" : "收款已登记");
      await Promise.all([loadFinanceData(), receiptQueueRef.current?.reload()]);
    } catch (e) {
      setReceiptIssue(errMsg(e, "登记失败，请核对后重试。"));
    } finally {
      setReceiptSaving(false);
    }
  };

  // --- Dispute modals ---
  const [disputeDialogVisible, setDisputeDialogVisible] = useState(false);
  const [disputeSaving, setDisputeSaving] = useState(false);
  const [targetLedger, setTargetLedger] = useState<ReCommissionLedgerRow | null>(null);
  const [disputeReasonCode, setDisputeReasonCode] = useState("SPLIT_PCT_MISMATCH");
  const [disputeDetailText, setDisputeDetailText] = useState("");

  const openDisputeFromLedger = (row: ReCommissionLedgerRow) => {
    setTargetLedger(row);
    setDisputeReasonCode("SPLIT_PCT_MISMATCH");
    setDisputeDetailText("");
    setDisputeDialogVisible(true);
  };

  const submitDispute = async () => {
    if (disputeSaving) return;
    if (!targetLedger || !disputeDetailText.trim()) {
      toast.warning("请填写异议说明与核对依据");
      return;
    }
    setDisputeSaving(true);
    try {
      await createReCommissionDispute({
        ledgerId: targetLedger.id,
        reasonCode: disputeReasonCode,
        detailText: disputeDetailText.trim()
      });
      toast.success("异议已提交，可在复核记录中查看进度");
      setDisputeDialogVisible(false);
      await loadFinanceData();
    } catch (e) {
      toast.error(errMsg(e, "异议未能提交，请重试"));
    } finally {
      setDisputeSaving(false);
    }
  };

  const [resolveDisputeDialogVisible, setResolveDisputeDialogVisible] = useState(false);
  const [activeDispute, setActiveDispute] = useState<any | null>(null);
  const [resolveUpheld, setResolveUpheld] = useState(true);
  const [resolveFinanceReply, setResolveFinanceReply] = useState("");
  const [resolveAdjustmentDelta, setResolveAdjustmentDelta] = useState(0);
  const [activeDisputeLedger, setActiveDisputeLedger] = useState<ReCommissionLedgerRow | undefined>(undefined);
  const [disputeSourceIssue, setDisputeSourceIssue] = useState("");
  const [readingDisputeSource, setReadingDisputeSource] = useState(false);
  const disputeReadRef = useRef(0);

  const loadDisputeSource = async (ledgerIdOverride?: number) => {
    const id = ledgerIdOverride ?? activeDispute?.ledgerId;
    if (!id) return;
    const req = ++disputeReadRef.current;
    setActiveDisputeLedger(undefined);
    setDisputeSourceIssue("");
    setReadingDisputeSource(true);
    try {
      const source = await listReCommissionLedgers(undefined, id);
      if (req !== disputeReadRef.current) return;
      const found = source.find((item) => item.id === id);
      setActiveDisputeLedger(found);
      if (!found) setDisputeSourceIssue("当前岗位查不到这条原佣金明细。");
    } catch (e) {
      if (req === disputeReadRef.current) setDisputeSourceIssue(errMsg(e, "原佣金明细读取失败，请重试。"));
    } finally {
      if (req === disputeReadRef.current) setReadingDisputeSource(false);
    }
  };

  const openResolveDisputeModal = (row: any) => {
    setActiveDispute(row);
    setResolveUpheld(true);
    setResolveFinanceReply("");
    setResolveAdjustmentDelta(0);
    setResolveDisputeDialogVisible(true);
    void loadDisputeSource(row.ledgerId);
  };

  const submitResolveDispute = async () => {
    if (disputeSaving || !activeDisputeLedger || !activeDispute) return;
    if (!resolveFinanceReply.trim()) {
      toast.warning("请填写财务明确复核结论");
      return;
    }
    setDisputeSaving(true);
    try {
      await resolveReCommissionDispute(activeDispute.id, {
        upheld: resolveUpheld,
        financeReply: resolveFinanceReply.trim(),
        adjustmentDelta: resolveUpheld ? resolveAdjustmentDelta : 0
      });
      toast.success("佣金异议复核完成");
      setResolveDisputeDialogVisible(false);
      await loadFinanceData();
    } catch (e) {
      toast.error(errMsg(e, "复核未能保存，请重试"));
    } finally {
      setDisputeSaving(false);
    }
  };

  // --- Clawback, Cross-Period, Tier Rollback ---
  const [clawbackOrderId, setClawbackOrderId] = useState<number | undefined>(undefined);
  const [clawbackMonth, setClawbackMonth] = useState(() => localMonth());
  const [clawbackPenalty, setClawbackPenalty] = useState<number | undefined>(0);
  const [clawbackReason, setClawbackReason] = useState("客户退房冲回已提佣金");
  const [clawbackConfirmOpen, setClawbackConfirmOpen] = useState(false);

  const confirmClawback = async () => {
    if (!clawbackOrderId) return;
    try {
      await clawbackReCommissions({
        orderId: clawbackOrderId,
        reason: clawbackReason,
        settlementMonth: clawbackMonth,
        forfeitedPenaltyAmount: clawbackPenalty ?? 0
      });
      toast.success("退房佣金冲回已完成");
      setClawbackConfirmOpen(false);
      setLedgerCursors([undefined]);
      await loadFinanceData({ cursor: undefined });
    } catch (e) {
      toast.error(errMsg(e, "冲回失败"));
    }
  };

  const submitCrossPeriodAdjust = async () => {
    if (!crossLedgerId || !crossDelta) {
      toast.warning("请选择原佣金明细，并填写非零调整差额");
      return;
    }
    try {
      await adjustReCommissionCrossPeriod({
        originalLedgerId: crossLedgerId,
        deltaAmount: crossDelta,
        settlementMonth: crossMonth,
        reason: crossReason
      });
      toast.success("跨期调整记录已生成");
      setLedgerCursors([undefined]);
      await loadFinanceData({ cursor: undefined });
    } catch (e) {
      toast.error(errMsg(e, "跨期调整失败"));
    }
  };

  const [tierRbProjectId, setTierRbProjectId] = useState<number | undefined>(undefined);
  const [tierRbOrderId, setTierRbOrderId] = useState<number | undefined>(undefined);
  const [tierRbUserId, setTierRbUserId] = useState<number | undefined>(undefined);
  const [tierRbMonth] = useState(() => localMonth());

  const rollbackOrders = useMemo(
    () => orders.filter((o) => o.projectId === tierRbProjectId && o.orderStatus === "CANCELLED"),
    [orders, tierRbProjectId]
  );
  const rollbackBeneficiaries = useMemo(
    () => [...new Set(ledgers.filter((l) => l.projectId === tierRbProjectId && l.ledgerType === "TIER_BONUS").map((l) => l.beneficiaryUserId))],
    [ledgers, tierRbProjectId]
  );

  const submitTierRollback = async () => {
    if (!tierRbProjectId || !tierRbOrderId || !tierRbUserId) {
      toast.warning("请填写项目、取消订单及受益人");
      return;
    }
    try {
      await triggerReTierRollbackDeficit({
        projectId: tierRbProjectId,
        cancelledOrderId: tierRbOrderId,
        beneficiaryUserId: tierRbUserId,
        settlementMonth: tierRbMonth
      });
      toast.success("已回算阶梯差额并记入个人欠款账簿");
      await loadFinanceData();
    } catch (e) {
      toast.error(errMsg(e, "回算失败"));
    }
  };

  // --- Expenses ---
  const [expCategory, setExpCategory] = useState("AD_PROMOTION");
  const [expAmount, setExpAmount] = useState<number | undefined>(0);
  const [expDesc, setExpDesc] = useState("");

  const submitExpense = async () => {
    if (!expDesc.trim() || !((expAmount ?? 0) > 0)) {
      toast.warning("请填写费用事由和大于零的实际金额");
      return;
    }
    try {
      await submitReDirectExpense({
        projectId: selectedProjectId,
        expenseCategory: expCategory,
        amount: expAmount!,
        description: expDesc.trim()
      });
      toast.success("门店直接费用已提交审批");
      setExpDesc("");
      setExpAmount(0);
      await loadFinanceData();
    } catch (e) {
      toast.error(errMsg(e, "费用申报失败"));
    }
  };

  const handleApproveExpense = async (expense: any, approved: boolean) => {
    try {
      await approveReDirectExpense(expense.id, approved);
      toast.success(approved ? "直接费用已审批计入损益" : "已驳回该直接费用");
      await Promise.all([loadFinanceData(), budgetQueueRef.current?.reload()]);
    } catch (e) {
      toast.error(errMsg(e, "审批失败"));
    }
  };

  // --- Commission Scheme & Tier Rules ---
  const [schemeProjectId, setSchemeProjectId] = useState<number | undefined>(undefined);
  const [schemeProductType, setSchemeProductType] = useState("ANY");
  const [schemeName, setSchemeName] = useState("");
  const [schemeRatePct, setSchemeRatePct] = useState(1.8);
  const [schemeDevSplit, setSchemeDevSplit] = useState(25);
  const [schemeVisitSplit, setSchemeVisitSplit] = useState(25);
  const [schemeCloserSplit, setSchemeCloserSplit] = useState(50);

  const [tierRules, setTierRules] = useState<ReTierRule[]>([]);
  const [tierMonth, setTierMonth] = useState(() => localMonth());
  const [tierUnits, setTierUnits] = useState(3);
  const [tierBonusPct, setTierBonusPct] = useState(20);
  const [tierAwardMode, setTierAwardMode] = useState<ReTierRule["awardMode"]>("RETROACTIVE_MONTH");

  const tierProject = schemeProjectId || selectedProjectId;

  const loadTiers = useCallback(async () => {
    setTierRules([]);
    if (showTab("scheme", "commission_rules") && tierProject) {
      try {
        setTierRules(await listReTierRules(tierProject));
      } catch {
        setTierRules([]);
      }
    }
  }, [showTab, tierProject]);

  useEffect(() => {
    void loadTiers();
  }, [loadTiers]);

  const submitScheme = async () => {
    const pid = schemeProjectId || selectedProjectId;
    if (!pid) {
      toast.warning("请选择适用项目");
      return;
    }
    try {
      await saveReCommissionScheme({
        projectId: pid,
        schemeName: schemeName || `${schemeProductType} 佣金方案`,
        commissionRatePct: schemeRatePct,
        developerSplitPct: schemeDevSplit,
        visitSplitPct: schemeVisitSplit,
        closerSplitPct: schemeCloserSplit,
        penaltySplitPct: 10
      });
      toast.success("佣金方案已生效");
      await schemeQueueRef.current?.reload();
    } catch (e) {
      toast.error(errMsg(e, "保存方案失败"));
    }
  };

  const publishTier = async () => {
    if (!tierProject) {
      toast.warning("请选择适用项目");
      return;
    }
    try {
      await createReTierRule({
        projectId: tierProject,
        effectiveMonth: tierMonth,
        qualifyingUnits: tierUnits,
        bonusPct: tierBonusPct,
        awardMode: tierAwardMode
      });
      await loadTiers();
      toast.success("阶梯规则已发布");
    } catch (e) {
      toast.error(errMsg(e, "发布阶梯规则失败"));
    }
  };

  const financeTabOptions = [
    ...(showTab("receipt", "cashier") ? [{ value: "receipt" as const, label: "实收登记与自动分佣" }] : []),
    ...(showTab("disputes", "commission_review")
      ? [{ value: "disputes" as const, label: "待复核佣金异议", badge: pendingDisputeCount }]
      : []),
    ...(showTab("adjust", "commission_adjust") ? [{ value: "adjust" as const, label: "退房冲回与跨期调账" }] : []),
    ...(showTab("expenses", "oa", "cash_review") ? [{ value: "expenses" as const, label: "门店直接费用" }] : []),
    ...(showTab("scheme", "commission_rules") ? [{ value: "scheme" as const, label: "佣金规则配置" }] : [])
  ];

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-base font-semibold text-fg">
            {pageLabel || (viewMode === "MY_COMMISSIONS" ? "我的佣金" : "财务结算台")}
          </h2>
          {canManage && !handle && (
            <SegmentedTabs
              size="sm"
              value={viewMode}
              onChange={(v) => {
                setViewMode(v);
                setLedgerCursors([undefined]);
                void loadFinanceData({ mode: v, cursor: undefined });
              }}
              options={[
                { value: "MY_COMMISSIONS", label: "我的佣金" },
                { value: "FINANCE_SETTLEMENT", label: "财务结算台" }
              ]}
            />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(!handle || ["receipts", "expenses", "adjustments", "schemes"].includes(page)) && (
            <Select
              size="sm"
              className="w-[190px]"
              value={selectedProjectId ? String(selectedProjectId) : SENTINEL_ALL}
              onValueChange={(v) => {
                const pid = v === SENTINEL_ALL ? undefined : Number(v);
                setSelectedProjectId(pid);
                setLedgerCursors([undefined]);
                void loadFinanceData({ pid, cursor: undefined });
              }}
              options={[
                { value: SENTINEL_ALL, label: "全部项目口径" },
                ...projects.map((p) => ({ value: String(p.id), label: p.projectName }))
              ]}
            />
          )}
          {overview && (
            <Select
              size="sm"
              className="w-[125px]"
              value={overviewCurrency}
              onValueChange={(v) => {
                setOverviewCurrency(v);
                void loadFinanceData({ currency: v });
              }}
              options={[
                { value: "CNY", label: "人民币 CNY" },
                { value: "HKD", label: "港币 HKD" },
                { value: "USD", label: "美元 USD" }
              ]}
            />
          )}
          {page === "receipts" && recordId ? (
            <Button variant="outline" size="sm" onClick={() => navigate("/apps/real_estate/funds/receipts")}>
              查看全部收款
            </Button>
          ) : viewMode === "FINANCE_SETTLEMENT" && showTab("receipt", "cashier") && financeTab === "receipt" ? (
            <Button variant="primary" size="sm" onClick={() => void openReceipt()}>
              登记收款
            </Button>
          ) : null}
          {exportRows.length > 0 && (
            <Button variant="outline" size="sm" onClick={() => void exportLedgersCsv()}>
              导出当前明细
            </Button>
          )}
          <Button variant="outline" size="sm" loading={loading} onClick={() => void refreshFinance()}>
            刷新
          </Button>
        </div>
      </div>

      {dataIssue && <InlineAlert tone="danger" title={dataIssue} />}

      {/* 视角 1: 我的佣金 */}
      {viewMode === "MY_COMMISSIONS" ? (
        <div className="flex flex-col gap-3.5">
          <SurfaceCard>
            <SectionCardHeader
              title="我的佣金明细"
              extra={
                (myCommissionTotals.length > 0 ||
                  pendingDisputeCount > 0 ||
                  deficits.some((d) => Number(d.remainingDeficitAmount) > 0)) && (
                  <div className="flex flex-wrap gap-3 text-xs text-fg-secondary">
                    {myCommissionTotals.length > 0 && (
                      <span>
                        本页净额：<strong className="text-fg">{myCommissionTotals.join(" / ")}</strong>
                      </span>
                    )}
                    {deficits.some((d) => Number(d.remainingDeficitAmount) > 0) && (
                      <span>
                        待处理退佣/欠款：
                        <strong className="text-danger">
                          {deficits.filter((d) => Number(d.remainingDeficitAmount) > 0).length} 笔
                        </strong>
                      </span>
                    )}
                    {pendingDisputeCount > 0 && (
                      <span>
                        处理中异议：<strong className="text-warning">{pendingDisputeCount} 条</strong>
                      </span>
                    )}
                  </div>
                )
              }
            />
            <DataTableShell>
              <thead>
                <tr>
                  <th className={TH_CLS}>编号</th>
                  <th className={TH_CLS}>成交单</th>
                  <th className={TH_CLS}>贡献角色</th>
                  <th className={TH_CLS}>类型</th>
                  <th className={TH_CLS}>佣金金额</th>
                  <th className={TH_CLS}>账期</th>
                  <th className={TH_CLS}>状态</th>
                  <th className={TH_CLS}>说明</th>
                  <th className={TH_CLS}>操作</th>
                </tr>
              </thead>
              <tbody>
                {!ledgerPager.pagedRows.length ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-xs text-fg-muted">
                      实收按方案计提后，这里会列出你的贡献角色、金额和账期。
                    </td>
                  </tr>
                ) : (
                  ledgerPager.pagedRows.map((row) => (
                    <tr key={row.id} className="hover:bg-surface-hover/50">
                      <td className={TD_CLS}>{row.id}</td>
                      <td className={TD_CLS}>
                        {canVisit("contracts/orders") ? (
                          <Button
                            variant="link"
                            size="xs"
                            onClick={() => navigate(`/apps/real_estate/contracts/orders/${row.orderId}`)}
                          >
                            #{row.orderId}
                          </Button>
                        ) : (
                          `#${row.orderId}`
                        )}
                      </td>
                      <td className={TD_CLS}>{ledgerLabel(row.contributionRole)}</td>
                      <td className={TD_CLS}>{ledgerLabel(row.ledgerType)}</td>
                      <td className={`${TD_CLS} tabular-nums font-medium`}>
                        {ledgerMoney(row.commissionAmount, row.currency)}
                      </td>
                      <td className={TD_CLS}>{row.settlementMonth}</td>
                      <td className={TD_CLS}>{ledgerLabel(row.settlementStatus)}</td>
                      <td className={TD_CLS}>{row.note || "-"}</td>
                      <td className={TD_CLS}>
                        {permit("commission_self") && (
                          <Button variant="link" size="xs" onClick={() => openDisputeFromLedger(row)}>
                            异议
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </DataTableShell>
            <ReTablePager
              page={ledgerPager.page}
              size={ledgerPager.size}
              total={ledgerPager.total}
              onPageChange={ledgerPager.setPage}
              onSizeChange={ledgerPager.setSize}
            />
            {(ledgerCursors.length > 1 || hasNextLedgerPage) && (
              <div className="mt-2.5 flex items-center justify-end gap-3 text-xs">
                <Button
                  variant="outline"
                  size="xs"
                  disabled={loading || ledgerCursors.length === 1}
                  onClick={() => void changeLedgerPage(false)}
                >
                  上一批历史
                </Button>
                <span className="text-fg-secondary">第 {ledgerCursors.length} 批</span>
                <Button
                  variant="outline"
                  size="xs"
                  disabled={loading || !hasNextLedgerPage}
                  onClick={() => void changeLedgerPage(true)}
                >
                  加载更早批次
                </Button>
              </div>
            )}
          </SurfaceCard>

          <SurfaceCard>
            <SectionCardHeader title="我提交的异议复核记录" />
            <DataTableShell>
              <thead>
                <tr>
                  <th className={TH_CLS}>明细编号</th>
                  <th className={TH_CLS}>异议原因</th>
                  <th className={TH_CLS}>异议说明</th>
                  <th className={TH_CLS}>处理状态</th>
                  <th className={TH_CLS}>财务复核意见</th>
                </tr>
              </thead>
              <tbody>
                {!disputePager.pagedRows.length ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-xs text-fg-muted">
                      还没有佣金异议。顾问可以在自己的佣金明细上提出异议。
                    </td>
                  </tr>
                ) : (
                  disputePager.pagedRows.map((row) => (
                    <tr key={row.id} className="hover:bg-surface-hover/50">
                      <td className={TD_CLS}>{row.ledgerId}</td>
                      <td className={TD_CLS}>{DISPUTE_REASONS[row.reasonCode] || row.reasonCode}</td>
                      <td className={TD_CLS}>{row.detailText}</td>
                      <td className={TD_CLS}>{DISPUTE_STATES[row.disputeStatus] || row.disputeStatus}</td>
                      <td className={TD_CLS}>{row.financeReply || "-"}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </DataTableShell>
            <ReTablePager
              page={disputePager.page}
              size={disputePager.size}
              total={disputePager.total}
              onPageChange={disputePager.setPage}
              onSizeChange={disputePager.setSize}
            />
          </SurfaceCard>
        </div>
      ) : (
        /* 视角 2: 财务结算台 */
        <div className="flex flex-col gap-3.5">
          {overview && (
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <SurfaceCard padding="sm">
                <div className="text-xs text-fg-muted">签约额 / 认购额</div>
                <div className="my-1 text-lg font-bold tabular-nums text-fg">{formatExactMoney(overview.signedGmv)}</div>
                <div className="text-xs text-fg-muted">认购：{formatExactMoney(overview.subscribedGmv)}</div>
              </SurfaceCard>
              <SurfaceCard padding="sm">
                <div className="text-xs text-fg-muted">已核实收（房款 / 服务费）</div>
                <div className="my-1 text-lg font-bold tabular-nums text-fg">
                  {formatExactMoney(overview.companyHousingCashReceived)}
                </div>
                <div className="text-xs text-fg-muted">渠道费：{formatExactMoney(overview.agencyServiceFeeReceived)}</div>
              </SurfaceCard>
              <SurfaceCard padding="sm">
                <div className="text-xs text-fg-muted">累计计提 / 退房冲回</div>
                <div className="my-1 text-lg font-bold tabular-nums text-fg">
                  {formatExactMoney(overview.accruedCommission)}
                </div>
                <div className="text-xs text-fg-muted">冲回：{formatExactMoney(overview.clawbackCommission)}</div>
              </SurfaceCard>
              <SurfaceCard padding="sm">
                <div className="text-xs text-fg-muted">核准直接费 / 经营净贡献</div>
                <div className="my-1 text-lg font-bold tabular-nums text-fg">
                  {formatExactMoney(overview.netOperatingContribution)}
                </div>
                <div className="text-xs text-fg-muted">费用：{formatExactMoney(overview.approvedDirectExpense)}</div>
              </SurfaceCard>
            </div>
          )}

          {financeTabOptions.length > 1 && (
            <div>
              <SegmentedTabs value={financeTab} size="sm" onChange={setFinanceTab} options={financeTabOptions} />
            </div>
          )}

          {financeTab === "receipt" && showTab("receipt", "cashier") && (
            <SurfaceCard>
              <EmbeddedFinanceQueue
                ref={receiptQueueRef}
                projectId={selectedProjectId}
                source="funds/receipts"
                heading="已登记回单"
              />
            </SurfaceCard>
          )}

          {financeTab === "disputes" && showTab("disputes", "commission_review") && (
            <SurfaceCard>
              <DataTableShell>
                <thead>
                  <tr>
                    <th className={TH_CLS}>异议编号</th>
                    <th className={TH_CLS}>原明细编号</th>
                    <th className={TH_CLS}>异议原因</th>
                    <th className={TH_CLS}>异议诉求</th>
                    <th className={TH_CLS}>状态</th>
                    <th className={TH_CLS}>财务复核结论</th>
                    <th className={TH_CLS}>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {!disputePager.pagedRows.length ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-xs text-fg-muted">
                        还没有佣金异议。顾问可以在自己的佣金明细上提出异议。
                      </td>
                    </tr>
                  ) : (
                    disputePager.pagedRows.map((row) => (
                      <tr key={row.id} className="hover:bg-surface-hover/50">
                        <td className={TD_CLS}>{row.id}</td>
                        <td className={TD_CLS}>{row.ledgerId}</td>
                        <td className={TD_CLS}>{DISPUTE_REASONS[row.reasonCode] || row.reasonCode}</td>
                        <td className={TD_CLS}>{row.detailText}</td>
                        <td className={TD_CLS}>
                          <StatusBadge
                            tone={
                              row.disputeStatus === "UPHELD_ADJUSTED"
                                ? "success"
                                : row.disputeStatus === "REJECTED"
                                  ? "danger"
                                  : "warning"
                            }
                          >
                            {DISPUTE_STATES[row.disputeStatus] || row.disputeStatus}
                          </StatusBadge>
                        </td>
                        <td className={TD_CLS}>{row.financeReply || "-"}</td>
                        <td className={TD_CLS}>
                          {row.disputeStatus === "OPEN" &&
                          row.appellantUserId !== user?.userId &&
                          permit("commission_review") ? (
                            <Button variant="link" size="xs" onClick={() => openResolveDisputeModal(row)}>
                              复核裁决
                            </Button>
                          ) : row.disputeStatus === "OPEN" && row.appellantUserId === user?.userId ? (
                            <span className="text-fg-muted">待其他同事复核</span>
                          ) : null}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </DataTableShell>
              <ReTablePager
                page={disputePager.page}
                size={disputePager.size}
                total={disputePager.total}
                onPageChange={disputePager.setPage}
                onSizeChange={disputePager.setSize}
              />
            </SurfaceCard>
          )}

          {financeTab === "adjust" && showTab("adjust", "commission_adjust") && (
            <div className="flex flex-col gap-3.5">
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
                <SurfaceCard className="flex flex-col justify-between gap-2.5 text-xs">
                  <div className="flex flex-col gap-2.5">
                    <SectionCardHeader title="退房佣金全链冲回" />
                    <div className="flex flex-col gap-1">
                      <span className="text-fg-secondary">成交单</span>
                      <ReFinanceOrderPicker
                        value={clawbackOrderId}
                        onChange={setClawbackOrderId}
                        options={orders}
                        projectId={selectedProjectId}
                        onSelect={rememberOrder}
                      />
                    </div>
                    <label className="flex flex-col gap-1">
                      <span className="text-fg-secondary">冲回账期</span>
                      <Input type="month" className="h-8 text-xs" value={clawbackMonth} onChange={(e) => setClawbackMonth(e.target.value)} />
                    </label>
                    <div className="flex flex-col gap-1">
                      <span className="text-fg-secondary">没收定金</span>
                      <ReMoneyInput value={clawbackPenalty} onChange={setClawbackPenalty} />
                    </div>
                    <label className="flex flex-col gap-1">
                      <span className="text-fg-secondary">原因</span>
                      <Input className="h-8 text-xs" value={clawbackReason} onChange={(e) => setClawbackReason(e.target.value)} />
                    </label>
                  </div>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => {
                      if (!clawbackOrderId) {
                        toast.warning("请选择需要冲回的成交单");
                        return;
                      }
                      setClawbackConfirmOpen(true);
                    }}
                  >
                    执行冲回
                  </Button>
                </SurfaceCard>

                <SurfaceCard className="flex flex-col justify-between gap-2.5 text-xs">
                  <div className="flex flex-col gap-2.5">
                    <SectionCardHeader title="跨期调佣冲正" />
                    <div className="flex flex-col gap-1">
                      <span className="text-fg-secondary">原佣金明细</span>
                      <Select
                        size="sm"
                        value={crossLedgerId ? String(crossLedgerId) : SENTINEL_NONE}
                        onValueChange={(v) => setCrossLedgerId(v === SENTINEL_NONE ? undefined : Number(v))}
                        options={[
                          {
                            value: SENTINEL_NONE,
                            label: ledgers.length ? "按明细号、账期或金额查找" : "当前范围内还没有已计提的佣金"
                          },
                          ...ledgers.map((l) => ({
                            value: String(l.id),
                            label: `#${l.id} · ${l.settlementMonth} · ${ledgerLabel(l.contributionRole)} · ${ledgerMoney(l.commissionAmount, l.currency)}`
                          }))
                        ]}
                      />
                    </div>
                    <label className="flex flex-col gap-1">
                      <span className="text-fg-secondary">调整差额(元)</span>
                      <Input
                        type="number"
                        className="h-8 text-xs"
                        step={0.01}
                        placeholder="调增填正数，调减填负数"
                        value={crossDelta}
                        onChange={(e) => setCrossDelta(Number(e.target.value) || 0)}
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-fg-secondary">入账月份</span>
                      <Input type="month" className="h-8 text-xs" value={crossMonth} onChange={(e) => setCrossMonth(e.target.value)} />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-fg-secondary">调账原因</span>
                      <Input className="h-8 text-xs" value={crossReason} onChange={(e) => setCrossReason(e.target.value)} />
                    </label>
                  </div>
                  <Button variant="primary" size="sm" onClick={() => void submitCrossPeriodAdjust()}>
                    生成跨期调整单
                  </Button>
                </SurfaceCard>

                <SurfaceCard className="flex flex-col justify-between gap-2.5 text-xs">
                  <div className="flex flex-col gap-2.5">
                    <SectionCardHeader title="阶梯跳档退回转欠款" />
                    <div className="flex flex-col gap-1">
                      <span className="text-fg-secondary">项目</span>
                      <Select
                        size="sm"
                        value={tierRbProjectId ? String(tierRbProjectId) : SENTINEL_NONE}
                        onValueChange={(v) => {
                          setTierRbProjectId(v === SENTINEL_NONE ? undefined : Number(v));
                          setTierRbOrderId(undefined);
                          setTierRbUserId(undefined);
                        }}
                        options={[
                          { value: SENTINEL_NONE, label: "请选择项目" },
                          ...projects.map((p) => ({ value: String(p.id), label: p.projectName }))
                        ]}
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <span className="text-fg-secondary">退房单</span>
                      <ReFinanceOrderPicker
                        value={tierRbOrderId}
                        onChange={setTierRbOrderId}
                        options={rollbackOrders}
                        projectId={tierRbProjectId}
                        scope="cancelled"
                        disabled={!tierRbProjectId}
                        onSelect={rememberOrder}
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <span className="text-fg-secondary">受益人</span>
                      <Select
                        size="sm"
                        value={tierRbUserId ? String(tierRbUserId) : SENTINEL_NONE}
                        onValueChange={(v) => setTierRbUserId(v === SENTINEL_NONE ? undefined : Number(v))}
                        options={[
                          {
                            value: SENTINEL_NONE,
                            label: rollbackBeneficiaries.length ? "请选择受益人" : "所选项目还没有阶梯奖金受益人"
                          },
                          ...rollbackBeneficiaries.map((id) => ({
                            value: String(id),
                            label: teamUsers.find((u) => u.id === id)?.nickname || `员工 ${id}`
                          }))
                        ]}
                      />
                    </div>
                  </div>
                  <Button variant="soft" size="sm" onClick={() => void submitTierRollback()}>
                    回算阶梯差额欠款
                  </Button>
                </SurfaceCard>
              </div>

              <SurfaceCard>
                <SectionCardHeader title="冲回与调账记录" />
                <DataTableShell>
                  <thead>
                    <tr>
                      <th className={TH_CLS}>成交单编号</th>
                      <th className={TH_CLS}>类型</th>
                      <th className={TH_CLS}>调整金额</th>
                      <th className={TH_CLS}>入账月份</th>
                      <th className={TH_CLS}>依据</th>
                      {canVisit("commissions/payments") && <th className={TH_CLS}>来源</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {!adjustPager.pagedRows.length ? (
                      <tr>
                        <td colSpan={canVisit("commissions/payments") ? 6 : 5} className="py-8 text-center text-xs text-fg-muted">
                          退房冲回或跨期调整入账后，原单、金额和依据会列在这里。
                        </td>
                      </tr>
                    ) : (
                      adjustPager.pagedRows.map((row) => (
                        <tr key={row.id} className="hover:bg-surface-hover/50">
                          <td className={TD_CLS}>{row.orderId}</td>
                          <td className={TD_CLS}>{ledgerLabel(row.ledgerType)}</td>
                          <td className={`${TD_CLS} tabular-nums`}>{ledgerMoney(row.commissionAmount, row.currency)}</td>
                          <td className={TD_CLS}>{row.settlementMonth}</td>
                          <td className={TD_CLS}>{row.note || "-"}</td>
                          {canVisit("commissions/payments") && (
                            <td className={TD_CLS}>
                              <Button
                                variant="link"
                                size="xs"
                                onClick={() => navigate(`/apps/real_estate/commissions/payments/${row.id}`)}
                              >
                                查看明细
                              </Button>
                            </td>
                          )}
                        </tr>
                      ))
                    )}
                  </tbody>
                </DataTableShell>
                <ReTablePager
                  page={adjustPager.page}
                  size={adjustPager.size}
                  total={adjustPager.total}
                  onPageChange={adjustPager.setPage}
                  onSizeChange={adjustPager.setSize}
                />
                {(ledgerCursors.length > 1 || hasNextLedgerPage) && (
                  <div className="mt-2.5 flex items-center justify-end gap-3 text-xs">
                    <Button
                      variant="outline"
                      size="xs"
                      disabled={loading || ledgerCursors.length === 1}
                      onClick={() => void changeLedgerPage(false)}
                    >
                      上一批历史
                    </Button>
                    <span>第 {ledgerCursors.length} 批</span>
                    <Button
                      variant="outline"
                      size="xs"
                      disabled={loading || !hasNextLedgerPage}
                      onClick={() => void changeLedgerPage(true)}
                    >
                      加载更早批次
                    </Button>
                  </div>
                )}
              </SurfaceCard>
            </div>
          )}

          {financeTab === "expenses" && showTab("expenses", "oa", "cash_review") && (
            <SurfaceCard>
              {permit("oa") && (
                <div className="mb-3 flex flex-wrap items-end gap-2.5 text-xs">
                  <div className="flex flex-col gap-1">
                    <span className="text-fg-secondary">费用类别</span>
                    <Select
                      size="sm"
                      className="w-[155px]"
                      value={expCategory}
                      onValueChange={setExpCategory}
                      options={[
                        { value: "AD_PROMOTION", label: "投放获客广告费" },
                        { value: "CUSTOMER_GIFT", label: "老带新礼品/礼品费" },
                        { value: "CHANNEL_FEE", label: "垫资/过桥费" }
                      ]}
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="text-fg-secondary">金额(元)</span>
                    <div className="w-[210px]">
                      <ReMoneyInput value={expAmount} onChange={setExpAmount} />
                    </div>
                  </div>
                  <label className="flex min-w-[200px] flex-1 flex-col gap-1">
                    <span className="text-fg-secondary">事由说明</span>
                    <Input className="h-8 text-xs" value={expDesc} onChange={(e) => setExpDesc(e.target.value)} />
                  </label>
                  <Button variant="primary" size="sm" onClick={() => void submitExpense()}>
                    申报直接费用
                  </Button>
                </div>
              )}

              {permit("cash_review") && (
                <EmbeddedFinanceQueue
                  ref={budgetQueueRef}
                  projectId={selectedProjectId}
                  source="funds/expenses"
                  heading="项目预算执行情况"
                />
              )}

              <DataTableShell>
                <thead>
                  <tr>
                    <th className={TH_CLS}>类别</th>
                    <th className={TH_CLS}>金额(元)</th>
                    <th className={TH_CLS}>事由说明</th>
                    <th className={TH_CLS}>审核状态</th>
                    <th className={TH_CLS}>审核</th>
                  </tr>
                </thead>
                <tbody>
                  {!expensePager.pagedRows.length ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-xs text-fg-muted">
                        暂无费用单。门店申报后，财务可以在这里核准入账。
                      </td>
                    </tr>
                  ) : (
                    expensePager.pagedRows.map((row) => (
                      <tr key={row.id} className="hover:bg-surface-hover/50">
                        <td className={TD_CLS}>{row.expenseCategory}</td>
                        <td className={`${TD_CLS} tabular-nums`}>{formatExactMoney(row.amount)}</td>
                        <td className={TD_CLS}>{row.description}</td>
                        <td className={TD_CLS}>{row.approvalStatus}</td>
                        <td className={TD_CLS}>
                          {permit("cash_review") &&
                          row.approvalStatus === "PENDING" &&
                          row.applicantUserId !== user?.userId ? (
                            <div className="flex gap-1.5">
                              <Button size="xs" variant="soft" onClick={() => void handleApproveExpense(row, true)}>
                                核准入账
                              </Button>
                              <Button
                                size="xs"
                                variant="dangerOutline"
                                onClick={() => void handleApproveExpense(row, false)}
                              >
                                驳回
                              </Button>
                            </div>
                          ) : row.approvalStatus === "PENDING" && row.applicantUserId === user?.userId ? (
                            <span className="text-fg-muted">待其他同事复核</span>
                          ) : null}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </DataTableShell>
              <ReTablePager
                page={expensePager.page}
                size={expensePager.size}
                total={expensePager.total}
                onPageChange={expensePager.setPage}
                onSizeChange={expensePager.setSize}
              />
            </SurfaceCard>
          )}

          {financeTab === "scheme" && showTab("scheme", "commission_rules") && (
            <div className="flex flex-col gap-3.5">
              <SurfaceCard>
                <SectionCardHeader title="佣金规则配置" />
                <div className="mb-4 grid max-w-xl grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                  <div className="flex flex-col gap-1">
                    <span className="text-fg-secondary">项目</span>
                    <Select
                      size="sm"
                      value={schemeProjectId ? String(schemeProjectId) : SENTINEL_NONE}
                      onValueChange={(v) => setSchemeProjectId(v === SENTINEL_NONE ? undefined : Number(v))}
                      options={[
                        { value: SENTINEL_NONE, label: "请选择项目" },
                        ...projects.map((p) => ({ value: String(p.id), label: p.projectName }))
                      ]}
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="text-fg-secondary">适用业态</span>
                    <Select
                      size="sm"
                      value={schemeProductType}
                      onValueChange={setSchemeProductType}
                      options={[
                        { value: "ANY", label: "全部业态" },
                        { value: "RESIDENTIAL", label: "住宅" },
                        { value: "PARKING", label: "车位" },
                        { value: "SHOP", label: "商铺" },
                        { value: "OFFICE", label: "办公" }
                      ]}
                    />
                  </div>
                  <label className="flex flex-col gap-1">
                    <span className="text-fg-secondary">方案名称</span>
                    <Input className="h-8 text-xs" value={schemeName} onChange={(e) => setSchemeName(e.target.value)} />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-fg-secondary">总佣金率(%)</span>
                    <Input
                      type="number"
                      className="h-8 text-xs"
                      step={0.1}
                      value={schemeRatePct}
                      onChange={(e) => setSchemeRatePct(Number(e.target.value) || 0)}
                    />
                  </label>
                  <div className="sm:col-span-2">
                    <span className="mb-1 block text-fg-secondary">拓客 / 带看 / 成交 (%)</span>
                    <div className="grid grid-cols-3 gap-2">
                      <Input
                        type="number"
                        className="h-8 text-xs"
                        min={0}
                        max={100}
                        placeholder="拓客%"
                        value={schemeDevSplit}
                        onChange={(e) => setSchemeDevSplit(Number(e.target.value) || 0)}
                      />
                      <Input
                        type="number"
                        className="h-8 text-xs"
                        min={0}
                        max={100}
                        placeholder="带看%"
                        value={schemeVisitSplit}
                        onChange={(e) => setSchemeVisitSplit(Number(e.target.value) || 0)}
                      />
                      <Input
                        type="number"
                        className="h-8 text-xs"
                        min={0}
                        max={100}
                        placeholder="成交%"
                        value={schemeCloserSplit}
                        onChange={(e) => setSchemeCloserSplit(Number(e.target.value) || 0)}
                      />
                    </div>
                  </div>
                  <div className="sm:col-span-2">
                    <Button variant="primary" size="sm" onClick={() => void submitScheme()}>
                      保存佣金方案
                    </Button>
                  </div>
                </div>

                <EmbeddedFinanceQueue
                  ref={schemeQueueRef}
                  projectId={selectedProjectId}
                  source="commissions/schemes"
                  heading="已登记方案"
                />

                <div className="mt-4 border-t border-line-subtle pt-4">
                  <h3 className="mb-3 text-sm font-semibold text-fg">月度签约阶梯奖金</h3>
                  <div className="mb-3 grid max-w-xl grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                    <label className="flex flex-col gap-1">
                      <span className="text-fg-secondary">生效月份</span>
                      <Input type="month" className="h-8 text-xs" value={tierMonth} onChange={(e) => setTierMonth(e.target.value)} />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-fg-secondary">签约门槛（套）</span>
                      <Input
                        type="number"
                        className="h-8 text-xs"
                        min={2}
                        value={tierUnits}
                        onChange={(e) => setTierUnits(Number(e.target.value) || 2)}
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-fg-secondary">实得佣金加奖（%）</span>
                      <Input
                        type="number"
                        className="h-8 text-xs"
                        min={0.01}
                        max={100}
                        step={0.1}
                        value={tierBonusPct}
                        onChange={(e) => setTierBonusPct(Number(e.target.value) || 0)}
                      />
                    </label>
                    <div className="flex flex-col gap-1">
                      <span className="text-fg-secondary">适用订单</span>
                      <Select
                        size="sm"
                        value={tierAwardMode}
                        onValueChange={(v) => setTierAwardMode(v as ReTierRule["awardMode"])}
                        options={[
                          { value: "RETROACTIVE_MONTH", label: "追溯当月全部住宅及公寓签约" },
                          { value: "NEW_ONLY", label: "仅门槛及以后的住宅及公寓签约" }
                        ]}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <Button variant="outline" size="sm" onClick={() => void publishTier()}>
                        发布阶梯规则
                      </Button>
                    </div>
                  </div>

                  <DataTableShell>
                    <thead>
                      <tr>
                        <th className={TH_CLS}>生效月</th>
                        <th className={TH_CLS}>签约套数</th>
                        <th className={TH_CLS}>加奖比例（%）</th>
                        <th className={TH_CLS}>适用订单</th>
                      </tr>
                    </thead>
                    <tbody>
                      {!tierRules.length ? (
                        <tr>
                          <td colSpan={4} className="py-6 text-center text-xs text-fg-muted">
                            该项目还未配置阶梯奖金
                          </td>
                        </tr>
                      ) : (
                        tierRules.map((row, idx) => (
                          <tr key={row.id ?? idx}>
                            <td className={TD_CLS}>{row.effectiveMonth}</td>
                            <td className={TD_CLS}>{row.qualifyingUnits}</td>
                            <td className={TD_CLS}>{row.bonusPct}%</td>
                            <td className={TD_CLS}>
                              {row.awardMode === "NEW_ONLY" ? "仅门槛及以后的订单" : "追溯当月全部订单"}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </DataTableShell>
                </div>
              </SurfaceCard>
            </div>
          )}
        </div>
      )}

      {/* 退佣待抵扣明细 */}
      {(page === "disputes" || (viewMode === "MY_COMMISSIONS" && deficits.length > 0)) && (
        <SurfaceCard>
          <SectionCardHeader title="退佣待抵扣明细" />
          <DataTableShell>
            <thead>
              <tr>
                {viewMode !== "MY_COMMISSIONS" && <th className={TH_CLS}>受益人编号</th>}
                <th className={TH_CLS}>原成交单编号</th>
                <th className={TH_CLS}>账期</th>
                <th className={TH_CLS}>产生原因</th>
                <th className={TH_CLS}>退佣金额</th>
                <th className={TH_CLS}>待抵扣金额</th>
              </tr>
            </thead>
            <tbody>
              {!deficitPager.pagedRows.length ? (
                <tr>
                  <td colSpan={viewMode !== "MY_COMMISSIONS" ? 6 : 5} className="py-6 text-center text-xs text-fg-muted">
                    当前范围内暂无退佣待抵扣记录
                  </td>
                </tr>
              ) : (
                deficitPager.pagedRows.map((row, idx) => (
                  <tr key={row.id ?? idx}>
                    {viewMode !== "MY_COMMISSIONS" && <td className={TD_CLS}>{row.beneficiaryUserId}</td>}
                    <td className={TD_CLS}>{row.orderId}</td>
                    <td className={TD_CLS}>{row.settlementMonth}</td>
                    <td className={TD_CLS}>{row.triggerReason}</td>
                    <td className={`${TD_CLS} tabular-nums`}>{row.deficitAmount}</td>
                    <td className={`${TD_CLS} tabular-nums font-medium text-danger`}>{row.remainingDeficitAmount}</td>
                  </tr>
                ))
              )}
            </tbody>
          </DataTableShell>
          <ReTablePager
            page={deficitPager.page}
            size={deficitPager.size}
            total={deficitPager.total}
            onPageChange={deficitPager.setPage}
            onSizeChange={deficitPager.setSize}
          />
        </SurfaceCard>
      )}

      {/* 登记收款弹窗 */}
      <ModalDialog
        open={receiptOpen}
        onOpenChange={(o) => {
          if (!receiptSaving) setReceiptOpen(o);
        }}
        title="登记收款"
        maxWidth="590px"
        footer={
          <>
            <Button variant="outline" size="sm" disabled={receiptSaving} onClick={() => setReceiptOpen(false)}>
              关闭
            </Button>
            {orders.length > 0 && (
              <Button variant="primary" size="sm" loading={receiptSaving} onClick={() => void submitReceipt()}>
                确认登记收款
              </Button>
            )}
          </>
        }
      >
        <div className="flex flex-col gap-3 text-xs">
          {(receiptIssue || dataIssue) && <InlineAlert tone="warning" title={receiptIssue || dataIssue} />}
          {!orders.length && !loading && !dataIssue ? (
            <div className="space-y-2 text-fg-secondary">
              <p>当前范围内还没有可收款的成交单。完成认购后，出纳就可以凭回单登记。</p>
              {canVisit("contracts/orders") && (
                <Button variant="outline" size="sm" onClick={() => navigate("/apps/real_estate/contracts/orders")}>
                  前往认购与签约
                </Button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1 sm:col-span-2">
                <span className="font-medium text-fg-secondary">成交单</span>
                <ReFinanceOrderPicker
                  value={rcptOrderId}
                  onChange={(id) => {
                    setRcptOrderId(id);
                    setRcptScheduleId(undefined);
                    const ord = orders.find((o) => o.id === id);
                    setRcptKind(ord?.saleMode === "AGENCY" ? "DEVELOPER_ESCROW" : "HOUSING_CASH");
                  }}
                  options={orders}
                  projectId={selectedProjectId}
                  scope="active"
                  onSelect={(row) => {
                    rememberOrder(row);
                    setRcptKind(row.saleMode === "AGENCY" ? "DEVELOPER_ESCROW" : "HOUSING_CASH");
                  }}
                />
              </div>

              <div className="flex flex-col gap-1">
                <span className="font-medium text-fg-secondary">收款性质</span>
                <Select
                  size="sm"
                  value={rcptKind}
                  onValueChange={setRcptKind}
                  options={[
                    ...(selectedOrder?.saleMode === "AGENCY"
                      ? [{ value: "DEVELOPER_ESCROW", label: "客户已向开发商付款（备案）" }]
                      : [{ value: "HOUSING_CASH", label: "自销房款或定金" }]),
                    { value: "AGENCY_SERVICE_FEE", label: "开发商/渠道服务费" }
                  ]}
                />
              </div>

              <div className="flex flex-col gap-1">
                <span className="font-medium text-fg-secondary">收款方式</span>
                <Select
                  size="sm"
                  value={rcptChannel}
                  onValueChange={setRcptChannel}
                  options={[
                    { value: "BANK_TRANSFER", label: "银行转账" },
                    { value: "CASH", label: "现金" },
                    { value: "OFFSET", label: "非现金抵扣" }
                  ]}
                />
              </div>

              <label className="flex flex-col gap-1">
                <span className="font-medium text-fg-secondary">实际付款人</span>
                <Input
                  value={rcptPayerName}
                  maxLength={120}
                  placeholder="个人姓名或付款单位"
                  onChange={(e) => setRcptPayerName(e.target.value)}
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-medium text-fg-secondary">付款账户标识</span>
                <Input
                  value={rcptPayerAccount}
                  maxLength={128}
                  placeholder="银行或渠道账户代号"
                  onChange={(e) => setRcptPayerAccount(e.target.value)}
                />
              </label>

              {rcptKind !== "AGENCY_SERVICE_FEE" && paymentPhases.length > 0 && (
                <div className="flex flex-col gap-1 sm:col-span-2">
                  <span className="font-medium text-fg-secondary">对应期次</span>
                  <Select
                    size="sm"
                    value={rcptScheduleId ? String(rcptScheduleId) : SENTINEL_NONE}
                    onValueChange={(v) => setRcptScheduleId(v === SENTINEL_NONE ? undefined : Number(v))}
                    options={[
                      { value: SENTINEL_NONE, label: "自动按顺序冲抵" },
                      ...paymentPhases.map((p) => ({
                        value: String(p.id!),
                        label: `第 ${p.phaseNo} 期，${ledgerMoney(p.dueAmount ?? 0, selectedOrder?.currency)}`
                      }))
                    ]}
                  />
                </div>
              )}

              <label className="flex flex-col gap-1">
                <span className="font-medium text-fg-secondary">
                  实际到账金额 {selectedOrder?.currency ? `(${selectedOrder.currency})` : ""}
                </span>
                <Input
                  type="number"
                  min={0}
                  step={0.01}
                  value={rcptAmount}
                  onChange={(e) => setRcptAmount(Number(e.target.value) || 0)}
                />
                {remainingDue !== undefined && (
                  <small className="text-[11px] text-fg-muted">
                    本期未收 {ledgerMoney(remainingDue, selectedOrder?.currency)}
                  </small>
                )}
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-medium text-fg-secondary">凭证号</span>
                <Input value={rcptVoucherNo} onChange={(e) => setRcptVoucherNo(e.target.value)} />
              </label>
            </div>
          )}
        </div>
      </ModalDialog>

      {/* 顾问提出佣金异议弹窗 */}
      <ModalDialog
        open={disputeDialogVisible}
        onOpenChange={(o) => {
          if (!disputeSaving) setDisputeDialogVisible(o);
        }}
        title="提出佣金明细异议"
        maxWidth="480px"
        footer={
          <>
            <Button variant="outline" size="sm" disabled={disputeSaving} onClick={() => setDisputeDialogVisible(false)}>
              取消
            </Button>
            <Button variant="primary" size="sm" loading={disputeSaving} onClick={() => void submitDispute()}>
              确认提交异议
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-xs">
          {targetLedger && (
            <div className="rounded-lg bg-surface-subtle p-2.5 text-fg">
              #{targetLedger.id}（成交单 #{targetLedger.orderId} · 实计{" "}
              {ledgerMoney(targetLedger.commissionAmount, targetLedger.currency)}）
            </div>
          )}
          <div className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">异议类别</span>
            <Select
              size="sm"
              value={disputeReasonCode}
              onValueChange={setDisputeReasonCode}
              options={Object.entries(DISPUTE_REASONS).map(([code, label]) => ({ value: code, label }))}
            />
          </div>
          <label className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">异议依据 *</span>
            <Textarea
              rows={3}
              value={disputeDetailText}
              onChange={(e) => setDisputeDetailText(e.target.value)}
              placeholder="请写明带看时间/签约凭证或应调整份额"
            />
          </label>
        </div>
      </ModalDialog>

      {/* 财务复核佣金异议弹窗 */}
      <ModalDialog
        open={resolveDisputeDialogVisible}
        onOpenChange={(o) => {
          if (!disputeSaving) setResolveDisputeDialogVisible(o);
        }}
        title="财务复核佣金异议"
        maxWidth="520px"
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              disabled={disputeSaving}
              onClick={() => setResolveDisputeDialogVisible(false)}
            >
              取消
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={!activeDisputeLedger}
              loading={disputeSaving}
              onClick={() => void submitResolveDispute()}
            >
              确认裁决归档
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-xs">
          {readingDisputeSource ? (
            <p role="status" className="sb-delayed-loading text-fg-muted">
              正在读取原佣金明细…
            </p>
          ) : disputeSourceIssue ? (
            <InlineAlert tone="danger" title={disputeSourceIssue}>
              <Button variant="link" size="xs" onClick={() => void loadDisputeSource()}>
                重试
              </Button>
            </InlineAlert>
          ) : activeDispute && activeDisputeLedger ? (
            <div className="grid grid-cols-2 gap-2 rounded-lg border border-line-subtle bg-surface-subtle p-3">
              <div>
                <span className="text-fg-muted">异议提交人：</span>
                {teamUsers.find((u) => u.id === activeDispute.appellantUserId)?.nickname ||
                  `员工 #${activeDispute.appellantUserId}`}
              </div>
              <div>
                <span className="text-fg-muted">关联成交单：</span>#{activeDisputeLedger.orderId}
              </div>
              <div>
                <span className="text-fg-muted">原结算账期：</span>
                {activeDisputeLedger.settlementMonth}
              </div>
              <div>
                <span className="text-fg-muted">原明细金额：</span>
                {ledgerMoney(activeDisputeLedger.commissionAmount, activeDisputeLedger.currency)}
              </div>
              <div className="col-span-2">
                <span className="text-fg-muted">申请依据：</span>
                {activeDispute.detailText}
              </div>
            </div>
          ) : null}

          <div className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">裁决结果</span>
            <SegmentedTabs
              size="sm"
              value={resolveUpheld ? "UPHELD" : "REJECTED"}
              onChange={(v) => setResolveUpheld(v === "UPHELD")}
              options={[
                { value: "UPHELD", label: "异议成立并调差" },
                { value: "REJECTED", label: "驳回异议维持原账" }
              ]}
            />
          </div>

          {resolveUpheld && permit("commission_adjust") && (
            <label className="flex flex-col gap-1">
              <span className="font-medium text-fg-secondary">
                调整差额{activeDisputeLedger?.currency ? `（${activeDisputeLedger.currency}）` : ""}
              </span>
              <Input
                type="number"
                step={0.01}
                placeholder="调增填正数，调减填负数"
                value={resolveAdjustmentDelta}
                onChange={(e) => setResolveAdjustmentDelta(Number(e.target.value) || 0)}
              />
            </label>
          )}

          <label className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">财务复核依据 *</span>
            <Textarea rows={2} value={resolveFinanceReply} onChange={(e) => setResolveFinanceReply(e.target.value)} />
          </label>
        </div>
      </ModalDialog>

      <ConfirmDialog
        open={clawbackConfirmOpen}
        onOpenChange={setClawbackConfirmOpen}
        title="确认退房冲回"
        description="冲回将按贡献链生成负向冲回台账，确认执行？"
        danger
        onConfirm={confirmClawback}
      />
    </section>
  );
}
