import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState
} from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowUpDown, RefreshCw } from "lucide-react";
import {
  Button,
  InlineAlert,
  Input,
  ModalDialog,
  Select,
  Textarea,
  WorkspaceDrawer
} from "@saas-basics/ui";
import { getEstatePage } from "../../navigation";
import { RE_QUERY_KEYS, invalidateReDomain, type ReQueuePageCache } from "../reQueryCache";
import {
  acceptReAssignment,
  estateTeamMembers,
  listReOrders,
  recordOperation,
  rejectReAssignment,
  replacementHolds,
  respondReVisitInvitation,
  updateOperation,
  updateReMortgageStage,
  workPageRows,
  type ReOrderRow,
  type TeamMember,
  type WorkplaceRow
} from "../../api";
import {
  dispatchReBadgesUpdate,
  extractErrMsg,
  formatDisplayDateTime,
  formatEnumLabel,
  formatUserDisplay,
  useReWorkPage,
  useWorkbenchAuth,
  useWorkbenchDataStore
} from "./_workbenchHelpers";
import {
  ReFinanceOrderPicker,
  ReGovernanceSettings,
  ReMoneyInput
} from "./_ReBusinessQueueHelpers";
import { ReTablePager } from "./ReTablePager";
import "./workbench.css";

export interface ReBusinessQueueProps {
  source?: string;
  embedded?: boolean;
  projectId?: number;
  heading?: string;
}

export interface ReBusinessQueueRef {
  reload: () => Promise<void>;
}

const COL_LABELS: Record<string, string> = {
  productType: "适用业态",
  fundsDate: "旧房款预计到账",
  deadline: "锁房到期",
  gapDays: "到账晚于到期（天）",
  paymentVoucher: "实际收付款凭证",
  refunded: "已退金额",
  netReceived: "净实收",
  netContribution: "扣除实退、费用及佣金后贡献",
  budget: "预算金额",
  spent: "已核准费用",
  remaining: "可用预算",
  rate: "总佣率（%）",
  developerPct: "拓客（%）",
  visitPct: "带看（%）",
  closerPct: "成交（%）",
  organization: "组织",
  policyKey: "政策",
  policyValue: "生效内容",
  commission: "佣金汇总",
  employee: "员工",
  department: "门店",
  opportunities: "在手机会",
  tomorrowVisits: "明日接待",
  opportunity: "购房机会",
  stage: "阶段",
  due: "日期／到期时间",
  blocker: "当前卡点",
  updated: "更新时间",
  previousOwner: "转出人",
  nextOwner: "接收人",
  kind: "类型",
  created: "登记时间",
  arrived: "到场时间",
  people: "实到人数",
  orderNo: "成交单",
  project: "项目",
  amount: "金额",
  received: "已收",
  developerReceived: "开发商已收",
  currency: "币种",
  legalEntity: "收款法人",
  refundRoute: "退款方式",
  authorization: "授权凭据",
  payer: "实际付款人",
  paidAmount: "实际发放",
  voucher: "凭证号",
  channel: "结算方式",
  receivedAt: "入账时间",
  counterparty: "往来单位",
  evidence: "依据",
  role: "角色",
  period: "期间",
  paidAt: "发放时间",
  total: "总数",
  available: "可售",
  signed: "已签约",
  saleableValue: "可售货值",
  absorption: "去化率（%）",
  invited: "发出邀约",
  accepted: "接受邀约",
  attended: "到访",
  targetUnits: "目标套数",
  targetAmount: "目标金额",
  actualAmount: "实际签约金额",
  saleMode: "销售模式",
  signedAmount: "签约额",
  housingCash: "自销实收",
  agencyFee: "代理费已收",
  target: "业务对象",
  targetId: "对象编号",
  retries: "重试次数",
  completed: "成功数",
  reason: "原因",
  clientVersion: "草稿版本",
  serverVersion: "当前版本",
  permission: "所需岗位权限",
  signedAt: "签约时间",
  recipients: "应签人数",
  acknowledged: "已签收",
  body: "正文",
  status: "状态",
  title: "事项",
  result: "办理结果",
  nextContact: "下次联系",
  ledgerType: "佣金来源",
  splitPct: "贡献占比（%）",
  baseAmount: "计提基数",
  sourceReceiptId: "原收款凭证编号",
  sourceLedgerId: "原佣金明细号",
  payableAmount: "扣除冲回后金额",
  phaseNo: "付款期次",
  refundable: "可退余额"
};

const STATUS_LABELS: Record<string, string> = {
  DECLINED: "已婉拒",
  ONSITE: "到售楼处",
  ONLINE_TOUR: "线上带看",
  ANY: "全部业态",
  RESIDENTIAL: "住宅",
  PARKING: "车位",
  SHOP: "商铺",
  OFFICE: "办公",
  TIER_BONUS: "阶梯奖金",
  TIER_REVERSAL: "阶梯冲回",
  WITHDRAWN: "已撤回",
  PENDING_ACCEPT: "待签收",
  KEPT_SERVER: "已保留服务器版本",
  SETTLED: "已结算",
  ACTIVE: "生效",
  INACTIVE: "已停用",
  PENDING_PUSH: "待对接",
  ENABLED: "在职",
  DISABLED: "停用",
  TODO: "待办",
  OPEN: "进行中",
  CONFIRMED: "已确认",
  PENDING: "待处理",
  REJECTED: "已驳回",
  ACKNOWLEDGED: "已签收",
  UNREAD: "待签收",
  PUBLISHED: "已发布",
  ACCRUED: "已计提",
  PAID: "已发放",
  ADJUSTED: "已调整",
  SIGNED: "已签约",
  ACCEPTED: "已接受",
  COMPLETED: "已完成",
  WAITLIST: "候补",
  REPLACEMENT: "置换",
  REFUND: "退款",
  INVOICE: "发票",
  PARTNER_PAYABLE: "合作方应付",
  AGENCY_RECEIVABLE: "代理费应收",
  OFFSET: "非现金抵扣",
  HOUSING_CASH: "自销房款",
  AGENCY_SERVICE_FEE: "代理服务费",
  ORIGINAL: "原路退回",
  ORIGINAL_VOUCHER: "按原回单退回",
  AUTHORIZED: "按书面授权退回",
  DEVELOPER_ESCROW: "开发商收款备案",
  BANK_TRANSFER: "银行转账",
  CASH: "现金",
  BARTER: "非现金置换",
  ACCRUAL: "实收计提",
  ADJUSTMENT: "跨期调账",
  CLAWBACK: "退款冲回",
  DEVELOPER: "拓客",
  VISIT_HOST: "带看",
  CLOSER: "成交",
  DEPOSIT: "定金",
  DOWN_PAYMENT: "首付",
  BALANCE: "尾款",
  SUPERSEDED: "已被新计划替代"
};

const PAGE_COLUMNS: Record<string, string[]> = {
  "team/roster": ["employee", "department", "opportunities", "tomorrowVisits", "status"],
  "team/pipeline": ["opportunity", "employee", "stage", "blocker", "due"],
  "team/coaching": ["title", "employee", "due", "status", "result"],
  "team/transfers": ["opportunity", "previousOwner", "nextOwner", "kind", "status", "created"],
  "customers/assignments": ["opportunity", "previousOwner", "nextOwner", "kind", "status", "created"],
  "visits/invitations": ["opportunity", "kind", "due", "status", "reason", "nextContact"],
  "visits/records": ["opportunity", "project", "due", "arrived", "people", "status"],
  "matching/waitlist": ["opportunity", "kind", "title", "due", "fundsDate", "deadline", "gapDays", "evidence", "status"],
  "funds/accounts": ["orderNo", "project", "kind", "due", "amount", "received", "developerReceived", "currency", "status"],
  "funds/receipts": ["orderNo", "kind", "legalEntity", "voucher", "amount", "channel", "receivedAt", "status"],
  "funds/invoices": ["voucher", "orderNo", "kind", "refundRoute", "counterparty", "authorization", "amount", "currency", "due", "status", "paymentVoucher", "paidAt"],
  "funds/partners": ["voucher", "orderNo", "kind", "counterparty", "amount", "currency", "due", "status", "paymentVoucher", "paidAt"],
  "funds/expenses": ["project", "period", "legalEntity", "budget", "spent", "remaining", "currency"],
  "funds/reconciliation": ["legalEntity", "period", "voucher", "received", "commission", "status"],
  "commissions/schemes": ["title", "project", "productType", "rate", "developerPct", "visitPct", "closerPct", "status"],
  "commissions/contributions": ["opportunity", "employee", "role", "kind", "created", "evidence"],
  "commissions/payments": ["employee", "orderNo", "role", "period", "amount", "currency", "status", "paidAt", "voucher"],
  "aftersales/mortgages": ["orderNo", "project", "kind", "stage", "amount", "signedAt"],
  "analytics/ownership": ["orderNo", "legalEntity", "amount", "currency", "signedAt"],
  "analytics/inventory": ["project", "total", "available", "signed", "saleableValue", "absorption"],
  "analytics/conversion": ["employee", "opportunities", "invited", "accepted", "attended", "signed"],
  "analytics/targets": ["employee", "period", "targetUnits", "targetAmount", "actualAmount"],
  "analytics/revenue": ["project", "saleMode", "signedAmount", "housingCash", "agencyFee", "refunded", "netReceived", "spent", "commission", "netContribution"],
  "oa/notices": ["title", "body", "due", "recipients", "acknowledged", "status"],
  "oa/training": ["title", "body", "due", "recipients", "acknowledged", "status"],
  "settings/privacy": ["employee", "kind", "target", "targetId", "created"],
  "settings/integrations": ["legalEntity", "voucher", "period", "status", "retries", "updated"],
  "settings/imports": ["kind", "total", "completed", "reason", "status", "created"],
  "settings/offline": ["kind", "targetId", "clientVersion", "serverVersion", "reason", "status", "created"],
  "settings/access": ["role", "title", "permission", "status"],
  "settings/policies": ["kind", "organization", "policyKey", "policyValue", "updated"]
};

const EMPTY_REASONS: Record<string, string> = {
  "funds/accounts": "成交单登记付款计划后，每一期应收都会列在这里。",
  "funds/receipts": "还没有收款记录。出纳可凭实际到款回单登记收款。",
  "funds/invoices": "还没有发票或退款申请。申请退款时需要选择原收款凭证。",
  "funds/partners": "还没有合作结算单。登记应收、应付或非现金抵扣后，可在这里跟进复核和收付款。",
  "funds/expenses": "尚未设置项目预算。设置预算后可跟踪已批准费用和剩余额度。",
  "commissions/schemes": "尚未配置佣金方案。按项目和业态保存方案后在这里查看。",
  "commissions/contributions": "客户归属、带看、成交等业务产生贡献后，会在这里记录经办人和依据。",
  "commissions/payments": "实收按生效的佣金方案计提后，财务可以逐笔登记发放。"
};

const SOURCE_FIELDS = [
  "orderNo", "opportunity", "project", "phaseNo", "ledgerType", "kind", "employee", "role",
  "period", "voucher", "sourceReceiptId", "sourceLedgerId", "baseAmount", "splitPct",
  "amount", "payableAmount", "refundable", "currency", "channel", "payer", "created", "evidence"
];

const FINANCE_TITLES: Record<string, string> = {
  INVOICE: "登记发票",
  REFUND: "申请退款",
  PARTNER_PAYABLE: "登记合作应付",
  AGENCY_RECEIVABLE: "登记代理应收",
  OFFSET: "登记非现金抵扣"
};

const ACTION_TITLES: Record<string, string> = {
  settlement: "登记实际收付款",
  budget: "设置项目费用预算",
  mortgage: "登记按揭进度",
  coach: "指派陪访或辅导",
  target: "设置销售目标",
  notice: "发布通知",
  family: "登记购房计划",
  finance: "登记业务凭证",
  pay: "登记佣金发放",
  assignStore: "核实成交门店"
};

const SORTABLE_COLUMNS = new Set([
  "total", "available", "signed", "saleableValue", "absorption", "opportunities",
  "invited", "accepted", "attended", "targetUnits", "targetAmount", "actualAmount", "amount"
]);

const ACTION_PAGES = new Set([
  "matching/waitlist", "aftersales/mortgages", "team/roster", "team/pipeline",
  "commissions/contributions", "commissions/payments", "analytics/ownership",
  "oa/notices", "oa/training", "funds/accounts", "funds/receipts", "funds/invoices",
  "funds/partners", "visits/invitations", "visits/records", "customers/assignments",
  "settings/offline"
]);

const MORTGAGE_OPTIONS = [
  { value: "SUBMITTED", label: "已递交银行" },
  { value: "BANK_APPROVED", label: "银行已批贷" },
  { value: "MORTGAGE_REGISTERED", label: "已办抵押登记" },
  { value: "BANK_DISBURSED", label: "已放款" },
  { value: "REJECTED", label: "银行已退回" }
];

interface QueueFormState {
  fundsDate: string;
  hold?: number;
  userId?: number;
  opportunityId?: number;
  orderId?: number;
  relatedId?: number;
  deptId?: number;
  kind: string;
  reference: string;
  counterparty: string;
  refundRoute: "ORIGINAL" | "AUTHORIZED";
  refundAccount: string;
  authorization: string;
  amount: number;
  count: number;
  title: string;
  body: string;
  date: string;
  month: string;
  voucher: string;
  recipients: number[];
  projectId?: number;
  receiptId?: number;
}

const INITIAL_FORM: QueueFormState = {
  fundsDate: "",
  hold: undefined,
  userId: undefined,
  opportunityId: undefined,
  orderId: undefined,
  relatedId: undefined,
  deptId: undefined,
  kind: "",
  reference: "",
  counterparty: "",
  refundRoute: "ORIGINAL",
  refundAccount: "",
  authorization: "",
  amount: 0,
  count: 0,
  title: "",
  body: "",
  date: "",
  month: "",
  voucher: "",
  recipients: [],
  projectId: undefined,
  receiptId: undefined
};

interface PromptConfirmState {
  mode: "prompt" | "confirm";
  title: string;
  message: string;
  required?: boolean;
  requiredMsg?: string;
  row: WorkplaceRow;
  action: string;
}

function formatCurrencyWan(value: unknown): string {
  if (value == null || value === "") return "—";
  const num = Number(value);
  if (Number.isNaN(num)) return String(value);
  if (Math.abs(num) >= 10000) {
    const wan = (num / 10000).toLocaleString("zh-CN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
    return `¥${wan}万`;
  }
  return `¥${num.toLocaleString("zh-CN", {
    minimumFractionDigits: Number.isInteger(num) ? 0 : 2,
    maximumFractionDigits: 2
  })}`;
}

function displayValue(value: unknown): string {
  if (value == null || value === "") return "待补充";
  const raw = String(value).trim();
  if (STATUS_LABELS[raw]) return STATUS_LABELS[raw];
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(raw)) return formatDisplayDateTime(raw);
  if (/^[A-Z][A-Z0-9_]{1,}$/.test(raw)) return formatEnumLabel(raw);
  return raw;
}

function canCollect(row: WorkplaceRow): boolean {
  const collected = row.saleMode === "AGENCY" ? row.developerReceived : row.received;
  return !["SUPERSEDED", "PAID"].includes(String(row.status)) && Number(row.amount) > Number(collected ?? 0);
}

function canRefund(row: WorkplaceRow): boolean {
  return (
    row.status === "CONFIRMED" &&
    row.kind !== "DEVELOPER_ESCROW" &&
    !["OFFSET", "BARTER"].includes(String(row.channel)) &&
    Number(row.refundable) > 0
  );
}

export const ReBusinessQueue = forwardRef<ReBusinessQueueRef, ReBusinessQueueProps>(
  function ReBusinessQueue({ source, embedded = false, projectId, heading }, ref) {
    const navigate = useNavigate();
    const { handle, recordId, searchParams, canVisit } = useReWorkPage();
    const { currentUser, hasPermission } = useWorkbenchAuth();
    const { opportunities, projects, ensureOpportunities, ensureProjects } = useWorkbenchDataStore();

    const key = source ?? handle;
    const ownerQuery = Number(searchParams.get("owner")) || undefined;
    const intentQuery = searchParams.get("intent") || "";
    const orderIdQuery = Number(searchParams.get("orderId")) || undefined;
    const receiptIdQuery = Number(searchParams.get("receiptId")) || undefined;

    const title = useMemo(() => {
      const [domain, page] = key.split("/");
      return heading || getEstatePage(domain, page)?.label || (page === "ownership" ? "待核实的成交门店" : "");
    }, [heading, key]);

    const permitted = useCallback((p: string) => hasPermission("biz_real_estate:" + p), [hasPermission]);
    const columns = useMemo(() => PAGE_COLUMNS[key] || [], [key]);
    const emptyText = useMemo(
      () => (!embedded && recordId ? "当前范围内查不到这条记录。" : EMPTY_REASONS[key] || "当前范围内没有记录"),
      [embedded, key, recordId]
    );

    const qc = useQueryClient();
    const cachedQueue = key ? qc.getQueryData<ReQueuePageCache>(RE_QUERY_KEYS.queue(key)) : undefined;
    const [rows, setRows] = useState<WorkplaceRow[]>(() => cachedQueue?.rows ?? []);
    const [staff, setStaff] = useState<TeamMember[]>([]);
    const [staffKeyword, setStaffKeyword] = useState("");
    const [orders, setOrders] = useState<ReOrderRow[]>([]);
    const [pageNo, setPageNo] = useState(1);
    const [pageSize, setPageSize] = useState(20);
    const [totalCount, setTotalCount] = useState(() => cachedQueue?.total ?? cachedQueue?.rows?.length ?? 0);
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(!cachedQueue);
    const [saving, setSaving] = useState(false);
    const [sortState, setSortState] = useState<{ col: string; dir: "asc" | "desc" } | null>(null);

    // Modals & Drawers
    const [openInvitation, setOpenInvitation] = useState<WorkplaceRow | null>(null);
    const [invitationReply, setInvitationReply] = useState({ status: "ACCEPTED", reason: "", next: "" });
    const [sourceRow, setSourceRow] = useState<WorkplaceRow | undefined>(undefined);
    const [modal, setModal] = useState("");
    const [selectedRow, setSelectedRow] = useState<WorkplaceRow | null>(null);
    const [form, setForm] = useState<QueueFormState>(INITIAL_FORM);
    const [activeHolds, setActiveHolds] = useState<Array<{ id: number; room: string; deadline: string }>>([]);
    const [receiptsForOrder, setReceiptsForOrder] = useState<WorkplaceRow[]>([]);
    const [requestedReceipt, setRequestedReceipt] = useState<number | undefined>(undefined);
    const [receiptIssue, setReceiptIssue] = useState("");
    const [loadingReceipts, setLoadingReceipts] = useState(false);
    const [receiptPage, setReceiptPage] = useState(0);
    const [moreReceipts, setMoreReceipts] = useState(false);

    // Prompt/Confirm dialog state (replacing ElMessageBox)
    const [promptState, setPromptState] = useState<PromptConfirmState | null>(null);
    const [promptInput, setPromptInput] = useState("");

    const revisionRef = useRef(0);
    const receiptRequestRef = useRef(0);

    const load = useCallback(
      async (overridePage?: number, overrideSize?: number) => {
        if (!key) return;
        const p = overridePage ?? pageNo;
        const s = overrideSize ?? pageSize;
        const request = ++revisionRef.current;
        setLoading(true);
        setError("");
        try {
          const detailId = !embedded || handle === key ? recordId : undefined;
          const data = await workPageRows(key, {
            pageNo: p,
            size: s,
            recordId: detailId,
            projectId,
            owner: ownerQuery
          });
          if (request === revisionRef.current) {
            const list = data.rows || [];
            if (p === 1 && !detailId && !projectId && !ownerQuery) {
              qc.setQueryData(RE_QUERY_KEYS.queue(key), data);
            }
            setRows(list);
            setTotalCount(
              typeof data.total === "number"
                ? data.total
                : data.hasMore
                  ? p * s + 1
                  : (p - 1) * s + list.length
            );
          }
        } catch (e: unknown) {
          if (request === revisionRef.current) {
            setError(extractErrMsg(e, "未能读取，请重试"));
          }
        } finally {
          if (request === revisionRef.current) setLoading(false);
        }
      },
      [embedded, handle, key, ownerQuery, pageNo, pageSize, projectId, recordId]
    );

    useImperativeHandle(ref, () => ({ reload: () => load() }), [load]);

    const lastKeyRef = useRef(key);
    useEffect(() => {
      if (lastKeyRef.current !== key) {
        lastKeyRef.current = key;
        const cached = key ? qc.getQueryData<ReQueuePageCache>(RE_QUERY_KEYS.queue(key)) : undefined;
        setRows(cached?.rows ?? []);
        setTotalCount(cached?.total ?? cached?.rows?.length ?? 0);
      }
      setPageNo(1);
      setSortState(null);
      void load(1, pageSize);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key, recordId, projectId, ownerQuery]);

    const sortedRows = useMemo(() => {
      if (!sortState) return rows;
      const { col, dir } = sortState;
      return [...rows].sort((a, b) => {
        const av = Number(a[col] ?? 0);
        const bv = Number(b[col] ?? 0);
        if (!Number.isNaN(av) && !Number.isNaN(bv)) {
          return dir === "asc" ? av - bv : bv - av;
        }
        return dir === "asc"
          ? String(a[col] ?? "").localeCompare(String(b[col] ?? ""))
          : String(b[col] ?? "").localeCompare(String(a[col] ?? ""));
      });
    }, [rows, sortState]);

    const toggleSort = (col: string) => {
      if (!SORTABLE_COLUMNS.has(col)) return;
      setSortState((prev) => {
        if (!prev || prev.col !== col) return { col, dir: "desc" };
        if (prev.dir === "desc") return { col, dir: "asc" };
        return null;
      });
    };

    const go = useCallback(
      (destination: string, query: Record<string, string> = {}) => {
        const qs = Object.keys(query).length ? "?" + new URLSearchParams(query).toString() : "";
        navigate("/apps/real_estate/" + destination + qs);
      },
      [navigate]
    );

    const cellValue = (row: WorkplaceRow, column: string): string => {
      if (key === "funds/accounts" && column === "status") {
        if (row.status === "PAID") return "已收齐";
        if (row.status === "PENDING") {
          return Number(row.received) > 0 || Number(row.developerReceived) > 0 ? "部分已收" : "待收款";
        }
      }
      if (key.startsWith("funds/") && !row[column] && ["paidAt", "paymentVoucher", "refundRoute", "authorization"].includes(column)) {
        return "—";
      }
      if (column === "employee") return formatUserDisplay(row[column] as string);
      if (column === "saleableValue") return formatCurrencyWan(row[column]);
      return displayValue(row[column]);
    };

    const columnTitle = (column: string) =>
      column === "paidAt" && key.startsWith("funds/") ? "实际收付款时间" : COL_LABELS[column] || column;

    // Fetch holds when REPLACEMENT plan opportunity changes
    useEffect(() => {
      setForm((f) => ({ ...f, hold: undefined }));
      setActiveHolds([]);
      const id = form.opportunityId;
      if (modal === "family" && id && form.kind === "REPLACEMENT") {
        let cancelled = false;
        replacementHolds(id)
          .then((holds) => {
            if (!cancelled) setActiveHolds(holds || []);
          })
          .catch(() => toast.warning("锁房记录暂时无法读取"));
        return () => {
          cancelled = true;
        };
      }
    }, [form.opportunityId, form.kind, modal]);

    const loadReceiptChoices = useCallback(
      async (reset: boolean, orderIdOverride?: number, targetReceiptOverride?: number) => {
        const request = ++receiptRequestRef.current;
        const id = orderIdOverride ?? form.orderId;
        if (reset) {
          setReceiptsForOrder([]);
          setForm((f) => ({ ...f, receiptId: undefined }));
          setReceiptPage(0);
          setMoreReceipts(false);
        }
        setReceiptIssue("");
        setLoadingReceipts(false);
        if (modal !== "finance" || form.kind !== "REFUND" || !id) return;
        setLoadingReceipts(true);
        try {
          const nextPage = reset ? 1 : receiptPage + 1;
          const target = targetReceiptOverride ?? requestedReceipt;
          const [data, linked] = await Promise.all([
            workPageRows("funds/receipts", { pageNo: nextPage, owner: id }),
            reset && target ? workPageRows("funds/receipts", { pageNo: 1, owner: id, recordId: target }) : Promise.resolve(undefined)
          ]);
          if (request !== receiptRequestRef.current) return;
          const merged = [...(reset ? [] : receiptsForOrder), ...(linked?.rows || []), ...(data.rows || [])].filter(canRefund);
          const unique = [...new Map(merged.map((r) => [r.id, r])).values()];
          setReceiptsForOrder(unique);
          setReceiptPage(nextPage);
          setMoreReceipts(Boolean(data.hasMore));
          if (target && reset) {
            const matched = unique.find((r) => r.id === target);
            setForm((f) => ({ ...f, receiptId: matched?.id }));
            if (!matched) setReceiptIssue("这张回单没有可退余额，或已超出当前可见范围。");
            setRequestedReceipt(undefined);
          }
        } catch (e: unknown) {
          if (request === receiptRequestRef.current) {
            setReceiptIssue(extractErrMsg(e, "原收款凭证读取失败，请重试。"));
          }
        } finally {
          if (request === receiptRequestRef.current) setLoadingReceipts(false);
        }
      },
      [form.kind, form.orderId, modal, receiptPage, receiptsForOrder, requestedReceipt]
    );

    useEffect(() => {
      if (modal === "finance" && form.kind === "REFUND" && form.orderId) {
        void loadReceiptChoices(true, form.orderId, requestedReceipt);
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [modal, form.orderId, form.kind]);

    // Auto-fill counterparty for original refund route
    useEffect(() => {
      if (form.kind === "REFUND" && form.refundRoute === "ORIGINAL" && form.receiptId) {
        const original = receiptsForOrder.find((item) => item.id === form.receiptId);
        if (original?.payer) {
          setForm((f) => ({ ...f, counterparty: String(original.payer) }));
        }
      }
    }, [form.kind, form.receiptId, form.refundRoute, receiptsForOrder]);

    // Clear orderId when switching to agency-only finance kinds on non-agency order
    useEffect(() => {
      if (
        modal === "finance" &&
        ["AGENCY_RECEIVABLE", "OFFSET"].includes(form.kind) &&
        orders.some((o) => o.id === form.orderId && o.saleMode !== "AGENCY")
      ) {
        setForm((f) => ({ ...f, orderId: undefined }));
      }
    }, [form.kind, form.orderId, modal, orders]);

    const openModal = useCallback(
      async (kind: string, row?: WorkplaceRow, documentKind?: string, fromReceipt = false) => {
        setSelectedRow(row || null);
        setRequestedReceipt(undefined);
        const defaultKind =
          kind === "mortgage"
            ? String(row?.stage || "SUBMITTED")
            : documentKind ||
              (key === "funds/partners" ? "AGENCY_RECEIVABLE" : key === "matching/waitlist" ? "WAITLIST" : "INVOICE");
        setForm({
          ...INITIAL_FORM,
          userId: row?.ownerId,
          opportunityId: row?.opportunityId,
          relatedId: row?.id,
          kind: defaultKind
        });
        setModal(kind);
        try {
          if (["coach", "target", "notice", "assignStore"].includes(kind)) {
            setStaff(await estateTeamMembers());
          }
          if (kind === "coach" || kind === "family") await ensureOpportunities();
          if (kind === "budget") await ensureProjects();
          if (kind === "finance") {
            const linked = fromReceipt && orderIdQuery && Number.isSafeInteger(orderIdQuery) && orderIdQuery > 0;
            const [available, target] = await Promise.all([
              listReOrders(),
              linked ? listReOrders(undefined, orderIdQuery) : Promise.resolve(undefined)
            ]);
            const merged = [...new Map([...(target || []), ...available].map((o) => [o.id, o])).values()];
            setOrders(merged);
            if (linked && target?.some((o) => o.id === orderIdQuery)) {
              setRequestedReceipt(receiptIdQuery);
              setForm((f) => ({ ...f, orderId: orderIdQuery }));
            }
          }
        } catch (e: unknown) {
          toast.error(extractErrMsg(e, "读取可选资料失败"));
        }
      },
      [ensureOpportunities, ensureProjects, key, orderIdQuery, receiptIdQuery]
    );

    useEffect(() => {
      if (key === "funds/invoices" && intentQuery === "refund" && permitted("cashier")) {
        void openModal("finance", undefined, "REFUND", true);
      }
    }, [intentQuery, key, openModal, permitted]);

    const searchStaff = async (keyword: string) => {
      setStaffKeyword(keyword);
      try {
        const result = await estateTeamMembers(keyword);
        const selection = new Set([form.userId, ...form.recipients].filter(Boolean) as number[]);
        setStaff((prev) => [
          ...prev.filter((m) => selection.has(m.id) && !result.some((x) => x.id === m.id)),
          ...result
        ]);
      } catch {
        // ignore
      }
    };

    const rememberOrder = (row: ReOrderRow) => {
      setOrders((prev) => (prev.some((o) => o.id === row.id) ? prev : [...prev, row]));
    };

    const submitForm = async () => {
      if (saving) return;
      const f = form;
      if (
        modal === "finance" &&
        (!f.orderId || !f.counterparty.trim() || !f.reference.trim() || !f.body.trim() || !f.date || !(f.amount > 0))
      ) {
        toast.warning("请选成交单，填写往来方、凭证号、金额、日期及原始依据");
        return;
      }
      if (modal === "finance" && f.kind === "REFUND") {
        const receipt = receiptsForOrder.find((item) => item.id === f.receiptId);
        if (!receipt || f.amount > Number(receipt.refundable)) {
          toast.warning("请选择原收款凭证，并核对可退余额");
          return;
        }
      }
      if (["pay", "settlement"].includes(modal) && !f.voucher.trim()) {
        toast.warning("请填写实际收付款凭证号");
        return;
      }
      setSaving(true);
      try {
        switch (modal) {
          case "settlement":
            await recordOperation("finance/documents/" + f.relatedId + "/settlement", { voucher: f.voucher });
            break;
          case "budget":
            await updateOperation("finance/budgets", { projectId: f.projectId, month: f.month, amount: f.amount });
            break;
          case "mortgage":
            if (!f.relatedId) return;
            await updateReMortgageStage(f.relatedId, f.kind);
            break;
          case "coach":
            await recordOperation("team/coaching", {
              ownerUserId: f.userId,
              opportunityId: f.opportunityId,
              title: f.title,
              dueDate: f.date
            });
            break;
          case "target":
            await updateOperation("team/targets", {
              ownerUserId: f.userId,
              month: f.month,
              signedUnits: f.count,
              signedAmount: f.amount
            });
            break;
          case "notice":
            await recordOperation("staff-notices", {
              kind: key === "oa/training" ? "TRAINING" : "NOTICE",
              title: f.title,
              body: f.body,
              dueDate: f.date,
              recipients: f.recipients
            });
            break;
          case "family":
            await recordOperation("home-plans", {
              opportunityId: f.opportunityId,
              kind: f.kind,
              title: f.title,
              dueDate: f.date,
              oldHomeFundsDate: f.fundsDate || undefined,
              holdRequestId: f.hold,
              timelineEvidence: f.body
            });
            break;
          case "finance":
            await recordOperation("finance/documents", {
              orderId: f.orderId,
              kind: f.kind,
              reference: f.reference,
              counterparty: f.counterparty,
              amount: f.amount,
              date: f.date,
              sourceReceiptId: f.receiptId,
              evidence: f.body,
              refundRoute: f.kind === "REFUND" ? f.refundRoute : undefined,
              recipientAccountRef: f.refundAccount || undefined,
              authorizationRef: f.authorization || undefined
            });
            break;
          case "pay":
            await recordOperation("commissions/" + f.relatedId + "/payment", { voucher: f.voucher });
            break;
          case "assignStore":
            await updateOperation("orders/" + f.relatedId + "/attribution", { deptId: f.deptId, evidence: f.body });
            break;
          default:
            return;
        }
        setModal("");
        toast.success("已保存");
        if (key) void invalidateReDomain(qc, [{ queue: key }]);
        await load();
        void dispatchReBadgesUpdate();
      } catch (e: unknown) {
        toast.error(extractErrMsg(e, "保存失败，请核对必填信息"));
      } finally {
        setSaving(false);
      }
    };

    const recordReply = (row: WorkplaceRow) => {
      setOpenInvitation(row);
      setInvitationReply({ status: "ACCEPTED", reason: "", next: "" });
    };

    const saveInvitationReply = async () => {
      const row = openInvitation;
      if (!row || saving) return;
      const declined = invitationReply.status === "DECLINED";
      if (declined && !invitationReply.reason.trim()) {
        toast.warning("请记录客户婉拒的原因，原因未知可写“未说明”");
        return;
      }
      setSaving(true);
      try {
        await respondReVisitInvitation(
          row.id,
          {
            status: invitationReply.status,
            decisionReason: invitationReply.reason.trim(),
            nextContactAt: declined && invitationReply.next ? invitationReply.next : undefined
          },
          "invite-" + row.id + "-" + invitationReply.status
        );
        setOpenInvitation(null);
        toast.success(declined ? "已记录婉拒" : "已加入带看日程");
        if (key) void invalidateReDomain(qc, [{ queue: key }]);
        await load();
        void dispatchReBadgesUpdate();
      } catch (e: unknown) {
        toast.error(extractErrMsg(e, "客户回复未保存"));
      } finally {
        setSaving(false);
      }
    };

    const triggerRowAction = async (row: WorkplaceRow, action: string) => {
      if (action === "planComplete" || action === "planWithdraw") {
        setPromptInput("");
        setPromptState({
          mode: "prompt",
          title: "结束此计划",
          message: "请记录购房计划的处理结果",
          required: true,
          requiredMsg: "请记录处理原因",
          row,
          action
        });
        return;
      }
      if (action === "approve" || action === "reject") {
        setPromptState({
          mode: "confirm",
          title: "复核业务凭证",
          message: `确认处理凭证 ${row.voucher}（${displayValue(row.amount)} ${displayValue(row.currency)}）？`,
          row,
          action
        });
        return;
      }
      if (action === "decline") {
        setPromptInput("");
        setPromptState({
          mode: "prompt",
          title: "拒绝派单",
          message: "请填写拒绝原因",
          row,
          action
        });
        return;
      }
      if (action === "discard") {
        setPromptState({
          mode: "confirm",
          title: "处理离线冲突",
          message: "保留服务器记录并结束这条冲突？",
          row,
          action
        });
        return;
      }
      try {
        if (action === "ack") await recordOperation("staff-notices/" + row.id + "/acknowledge");
        if (action === "accept") await acceptReAssignment(row.id);
        toast.success("操作成功");
        if (action === "accept") {
          void invalidateReDomain(qc, [
            ...(key ? ([{ queue: key }] as const) : []),
            "opportunities",
            "dispatch"
          ]);
        } else if (key) {
          void invalidateReDomain(qc, [{ queue: key }]);
        }
        await load();
        void dispatchReBadgesUpdate();
      } catch (e: unknown) {
        toast.error(extractErrMsg(e, "本次操作未完成"));
      }
    };

    const confirmPromptAction = async () => {
      if (!promptState || saving) return;
      const { mode, required, requiredMsg, row, action } = promptState;
      if (mode === "prompt" && required && !promptInput.trim()) {
        toast.warning(requiredMsg || "请填写内容");
        return;
      }
      setSaving(true);
      try {
        if (action === "planComplete" || action === "planWithdraw") {
          await recordOperation(
            "home-plans/" + row.id + "/close",
            { note: promptInput.trim() },
            { result: action === "planComplete" ? "COMPLETED" : "WITHDRAWN" }
          );
        } else if (action === "approve" || action === "reject") {
          await recordOperation("finance/documents/" + row.id + "/review", undefined, {
            approved: action === "approve"
          });
        } else if (action === "decline") {
          await rejectReAssignment(row.id, promptInput.trim() || undefined);
        } else if (action === "discard") {
          await recordOperation("settings/offline/" + row.id + "/keep-server");
        }
        setPromptState(null);
        toast.success("操作已完成");
        if (action === "decline") {
          void invalidateReDomain(qc, [
            ...(key ? ([{ queue: key }] as const) : []),
            "opportunities",
            "dispatch"
          ]);
        } else if (key) {
          void invalidateReDomain(qc, [{ queue: key }]);
        }
        await load();
        void dispatchReBadgesUpdate();
      } catch (e: unknown) {
        toast.error(extractErrMsg(e, "本次操作未完成"));
      } finally {
        setSaving(false);
      }
    };

    const deptOptions = useMemo(
      () => [...new Map(staff.map((s) => [s.deptId, s])).values()],
      [staff]
    );

    const modalTitle =
      modal === "finance" ? FINANCE_TITLES[form.kind] || ACTION_TITLES.finance : ACTION_TITLES[modal] || "";

    const financeKindList =
      modal === "family"
        ? ["WAITLIST", "REPLACEMENT"]
        : key === "funds/partners"
          ? ["PARTNER_PAYABLE", "AGENCY_RECEIVABLE", "OFFSET"]
          : ["INVOICE", "REFUND"];

    return (
      <section className="re-queue">
        {(!embedded || heading) && (
          <header className="re-queue-header">
            {!embedded ? <h2>{title}</h2> : <h3>{title}</h3>}
            <div className="re-queue-actions">
              {key === "team/coaching" && permitted("team") && (
                <Button variant="primary" size="sm" onClick={() => void openModal("coach")}>
                  指派辅导
                </Button>
              )}
              {["team/roster", "analytics/targets"].includes(key) && permitted("team") && (
                <Button variant="outline" size="sm" onClick={() => void openModal("target")}>
                  设置目标
                </Button>
              )}
              {["oa/notices", "oa/training"].includes(key) && permitted("oa_review") && (
                <Button variant="primary" size="sm" onClick={() => void openModal("notice")}>
                  {key === "oa/training" ? "安排培训" : "发布公告"}
                </Button>
              )}
              {key === "matching/waitlist" && permitted("followup") && (
                <Button variant="primary" size="sm" onClick={() => void openModal("family")}>
                  登记计划
                </Button>
              )}
              {key === "funds/accounts" && canVisit("contracts/orders") && (
                <Button variant="outline" size="sm" onClick={() => go("contracts/orders")}>
                  查看成交单与付款计划
                </Button>
              )}
              {key === "funds/accounts" && canVisit("funds/partners") && (
                <Button variant="outline" size="sm" onClick={() => go("funds/partners")}>
                  查看合作应付
                </Button>
              )}
              {key === "funds/invoices" && permitted("cashier") && (
                <>
                  <Button variant="primary" size="sm" onClick={() => void openModal("finance", undefined, "INVOICE")}>
                    登记发票
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => void openModal("finance", undefined, "REFUND")}>
                    申请退款
                  </Button>
                </>
              )}
              {key === "funds/partners" && permitted("cashier") && (
                <>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => void openModal("finance", undefined, "AGENCY_RECEIVABLE")}
                  >
                    登记代理应收
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void openModal("finance", undefined, "PARTNER_PAYABLE")}
                  >
                    登记合作应付
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => void openModal("finance", undefined, "OFFSET")}>
                    登记非现金抵扣
                  </Button>
                </>
              )}
              {key === "funds/expenses" && permitted("cash_review") && (
                <Button variant="primary" size="sm" onClick={() => void openModal("budget")}>
                  设置项目预算
                </Button>
              )}
              {!embedded && !heading && (
                <Button variant="outline" size="sm" loading={loading} onClick={() => void load()}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  刷新
                </Button>
              )}
            </div>
          </header>
        )}

        {["settings/privacy", "settings/integrations"].includes(key) && (
          <ReGovernanceSettings section={key.split("/")[1]} />
        )}

        {error ? (
          <InlineAlert tone="danger" title={error}>
            <Button variant="link" size="xs" onClick={() => void load()}>
              重新加载
            </Button>
          </InlineAlert>
        ) : (
          <>
            <div className="re-data-table-wrap">
              <table className="re-data-table">
                <thead>
                  <tr>
                    {columns.map((col) => {
                      const sortable = SORTABLE_COLUMNS.has(col);
                      return (
                        <th
                          key={col}
                          className={sortable ? "is-sortable" : undefined}
                          onClick={() => toggleSort(col)}
                        >
                          <span className="inline-flex items-center gap-1">
                            {columnTitle(col)}
                            {sortable && <ArrowUpDown className="h-3 w-3 opacity-50" />}
                          </span>
                        </th>
                      );
                    })}
                    {ACTION_PAGES.has(key) && <th style={{ minWidth: 155 }}>办理</th>}
                  </tr>
                </thead>
                <tbody>
                  {loading && sortedRows.length === 0 ? (
                    <tr>
                      <td colSpan={columns.length + (ACTION_PAGES.has(key) ? 1 : 0)} className="sb-delayed-loading py-10 text-center text-fg-muted">
                        正在读取台账…
                      </td>
                    </tr>
                  ) : sortedRows.length === 0 ? (
                    <tr>
                      <td colSpan={columns.length + (ACTION_PAGES.has(key) ? 1 : 0)} className="py-10 text-center text-fg-muted">
                        {emptyText}
                      </td>
                    </tr>
                  ) : (
                    sortedRows.map((row) => (
                      <tr key={row.id}>
                        {columns.map((col) => (
                          <td key={col} title={cellValue(row, col)}>
                            {key === "analytics/inventory" && col === "project" && (row.projectId || row.id) ? (
                              <Button
                                variant="link"
                                size="xs"
                                onClick={() => go("projects/inventory/" + String(row.projectId || row.id))}
                              >
                                {cellValue(row, col)}
                              </Button>
                            ) : (
                              <span>{cellValue(row, col)}</span>
                            )}
                          </td>
                        ))}
                        {ACTION_PAGES.has(key) && (
                          <td>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {key === "matching/waitlist" && row.status === "OPEN" && (
                                <>
                                  <Button variant="link" size="xs" onClick={() => void triggerRowAction(row, "planComplete")}>
                                    已完成
                                  </Button>
                                  <Button variant="ghost" size="xs" onClick={() => void triggerRowAction(row, "planWithdraw")}>
                                    撤回计划
                                  </Button>
                                </>
                              )}
                              {key === "aftersales/mortgages" && (
                                <Button variant="link" size="xs" onClick={() => void openModal("mortgage", row)}>
                                  更新按揭节点
                                </Button>
                              )}
                              {key === "team/roster" && (
                                <>
                                  <Button variant="link" size="xs" onClick={() => go("team/pipeline", { owner: String(row.id) })}>
                                    名下客户
                                  </Button>
                                  <Button variant="ghost" size="xs" onClick={() => void openModal("coach", row)}>
                                    安排辅导
                                  </Button>
                                </>
                              )}
                              {key === "team/pipeline" && (
                                <Button
                                  variant="ghost"
                                  size="xs"
                                  onClick={() => void openModal("coach", { ...row, opportunityId: row.id })}
                                >
                                  安排帮谈
                                </Button>
                              )}
                              {key === "funds/accounts" && canCollect(row) && canVisit("funds/receipts") && permitted("cashier") && (
                                <Button
                                  variant="link"
                                  size="xs"
                                  onClick={() =>
                                    go("funds/receipts", { orderId: String(row.orderId), scheduleId: String(row.id) })
                                  }
                                >
                                  {row.saleMode === "AGENCY" ? "登记开发商已收" : "登记收款"}
                                </Button>
                              )}
                              {key === "funds/receipts" && canRefund(row) && canVisit("funds/invoices") && permitted("cashier") && (
                                <Button
                                  variant="ghost"
                                  size="xs"
                                  onClick={() =>
                                    go("funds/invoices", {
                                      intent: "refund",
                                      orderId: String(row.orderId),
                                      receiptId: String(row.id)
                                    })
                                  }
                                >
                                  凭此回单退款
                                </Button>
                              )}
                              {key === "commissions/payments" &&
                                Number(row.eligible) === 1 &&
                                Number(row.payableAmount) > 0 &&
                                permitted("commission_review") && (
                                  <Button variant="link" size="xs" onClick={() => void openModal("pay", row)}>
                                    登记发放
                                  </Button>
                                )}
                              {key === "commissions/payments" &&
                                canVisit("commissions/adjustments") &&
                                permitted("commission_adjust") && (
                                  <Button
                                    variant="ghost"
                                    size="xs"
                                    onClick={() => go("commissions/adjustments", { ledgerId: String(row.id) })}
                                  >
                                    调账
                                  </Button>
                                )}
                              {[
                                "commissions/contributions",
                                "commissions/payments",
                                "funds/accounts",
                                "funds/receipts",
                                "funds/invoices",
                                "funds/partners"
                              ].includes(key) && (
                                <Button variant="ghost" size="xs" onClick={() => setSourceRow(row)}>
                                  查看来源
                                </Button>
                              )}
                              {key === "analytics/ownership" && permitted("governance") && (
                                <Button variant="link" size="xs" onClick={() => void openModal("assignStore", row)}>
                                  核实归属
                                </Button>
                              )}
                              {["oa/notices", "oa/training"].includes(key) && row.status === "UNREAD" && (
                                <Button variant="link" size="xs" onClick={() => void triggerRowAction(row, "ack")}>
                                  本人签收
                                </Button>
                              )}
                              {["funds/invoices", "funds/partners"].includes(key) &&
                                row.status === "CONFIRMED" &&
                                row.kind !== "INVOICE" &&
                                permitted("cashier") && (
                                  <Button variant="link" size="xs" onClick={() => void openModal("settlement", row)}>
                                    登记实际收付款
                                  </Button>
                                )}
                              {["funds/invoices", "funds/partners"].includes(key) &&
                                row.status === "PENDING" &&
                                Number(row.createdBy) !== currentUser?.userId &&
                                permitted("cash_review") && (
                                  <>
                                    <Button variant="link" size="xs" onClick={() => void triggerRowAction(row, "approve")}>
                                      复核通过
                                    </Button>
                                    <Button variant="ghost" size="xs" onClick={() => void triggerRowAction(row, "reject")}>
                                      驳回
                                    </Button>
                                  </>
                                )}
                              {key === "visits/invitations" &&
                                row.status === "PENDING" &&
                                Boolean(row.canRespond) &&
                                permitted("visit") && (
                                  <Button variant="link" size="xs" onClick={() => recordReply(row)}>
                                    登记客户回复
                                  </Button>
                                )}
                              {key === "visits/records" && (
                                <Button
                                  variant="link"
                                  size="xs"
                                  onClick={() =>
                                    go("visits/recordings/" + String(row.opportunityId), { visitId: String(row.id) })
                                  }
                                >
                                  带看复盘
                                </Button>
                              )}
                              {key === "customers/assignments" &&
                                Number(row.toUserId) === currentUser?.userId &&
                                row.status === "PENDING_ACCEPT" && (
                                  <>
                                    <Button variant="link" size="xs" onClick={() => void triggerRowAction(row, "accept")}>
                                      签收
                                    </Button>
                                    <Button variant="ghost" size="xs" onClick={() => void triggerRowAction(row, "decline")}>
                                      拒绝
                                    </Button>
                                  </>
                                )}
                              {key === "settings/offline" && row.status === "CONFLICT_PENDING" && (
                                <Button variant="link" size="xs" onClick={() => void triggerRowAction(row, "discard")}>
                                  保留服务器版本
                                </Button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <ReTablePager
              page={pageNo}
              size={pageSize}
              total={totalCount}
              hideWhenEmpty
              onPageChange={setPageNo}
              onSizeChange={setPageSize}
              onChange={({ page, size }) => void load(page, size)}
            />
          </>
        )}

        {/* 1. 登记客户回复弹窗 */}
        <ModalDialog
          open={!!openInvitation}
          onOpenChange={(open) => !open && setOpenInvitation(null)}
          title="登记客户回复"
          maxWidth="470px"
          footer={
            <>
              <Button variant="outline" onClick={() => setOpenInvitation(null)}>
                取消
              </Button>
              <Button variant="primary" loading={saving} onClick={() => void saveInvitationReply()}>
                保存回复
              </Button>
            </>
          }
        >
          <div className="space-y-3">
            <p className="text-xs text-fg-secondary">
              {String(openInvitation?.opportunity || "")} · {displayValue(openInvitation?.due)}
            </p>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-fg-secondary">客户回复</label>
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={invitationReply.status === "ACCEPTED" ? "primary" : "outline"}
                  onClick={() => setInvitationReply((r) => ({ ...r, status: "ACCEPTED" }))}
                >
                  接受邀约
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={invitationReply.status === "DECLINED" ? "danger" : "outline"}
                  onClick={() => setInvitationReply((r) => ({ ...r, status: "DECLINED" }))}
                >
                  婉拒邀约
                </Button>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-fg-secondary">
                {invitationReply.status === "DECLINED" ? "婉拒原因 *" : "客户怎么说（选填）"}
              </label>
              <Textarea
                rows={2}
                maxLength={450}
                value={invitationReply.reason}
                onChange={(e) => setInvitationReply((r) => ({ ...r, reason: e.target.value }))}
              />
            </div>
            {invitationReply.status === "DECLINED" && (
              <div>
                <label className="mb-1 block text-xs font-medium text-fg-secondary">下次联系时间</label>
                <Input
                  type="datetime-local"
                  value={invitationReply.next}
                  onChange={(e) => setInvitationReply((r) => ({ ...r, next: e.target.value }))}
                />
              </div>
            )}
          </div>
        </ModalDialog>

        {/* 2. 台账来源抽屉 */}
        <WorkspaceDrawer
          open={!!sourceRow}
          onOpenChange={(open) => !open && setSourceRow(undefined)}
          title="台账来源"
          width="420px"
        >
          {sourceRow && (
            <div className="space-y-4">
              <dl className="divide-y divide-line-subtle rounded-lg border border-line text-xs">
                {SOURCE_FIELDS.filter((f) => sourceRow[f] != null).map((field) => (
                  <div key={field} className="grid grid-cols-[120px_1fr] gap-2 px-3 py-2">
                    <dt className="font-medium text-fg-muted">{COL_LABELS[field] || field}</dt>
                    <dd className="text-fg break-all">{displayValue(sourceRow[field])}</dd>
                  </div>
                ))}
              </dl>
              <div className="flex flex-wrap gap-2">
                {Boolean(sourceRow.orderId) && canVisit("contracts/orders") && (
                  <Button variant="outline" size="xs" onClick={() => go("contracts/orders/" + String(sourceRow.orderId))}>
                    查看成交单
                  </Button>
                )}
                {Boolean(sourceRow.sourceReceiptId) && canVisit("funds/receipts") && (
                  <Button
                    variant="outline"
                    size="xs"
                    onClick={() => go("funds/receipts/" + String(sourceRow.sourceReceiptId))}
                  >
                    查看原收款凭证
                  </Button>
                )}
                {Boolean(sourceRow.sourceLedgerId) && canVisit("commissions/payments") && (
                  <Button
                    variant="outline"
                    size="xs"
                    onClick={() => go("commissions/payments/" + String(sourceRow.sourceLedgerId))}
                  >
                    查看原佣金明细
                  </Button>
                )}
                {Boolean(sourceRow.opportunityId) && canVisit("customers/opportunities") && (
                  <Button
                    variant="outline"
                    size="xs"
                    onClick={() => go("customers/opportunities/" + String(sourceRow.opportunityId))}
                  >
                    查看购房机会
                  </Button>
                )}
              </div>
            </div>
          )}
        </WorkspaceDrawer>

        {/* 3. Prompt / Confirm 弹窗 */}
        <ModalDialog
          open={!!promptState}
          onOpenChange={(open) => !open && setPromptState(null)}
          title={promptState?.title || "确认操作"}
          maxWidth="440px"
          footer={
            <>
              <Button variant="outline" onClick={() => setPromptState(null)}>
                取消
              </Button>
              <Button variant="primary" loading={saving} onClick={() => void confirmPromptAction()}>
                确认
              </Button>
            </>
          }
        >
          <div className="space-y-3">
            <p className="text-sm text-fg-secondary">{promptState?.message}</p>
            {promptState?.mode === "prompt" && (
              <Textarea
                rows={3}
                value={promptInput}
                placeholder="请输入说明"
                onChange={(e) => setPromptInput(e.target.value)}
              />
            )}
          </div>
        </ModalDialog>

        {/* 4. 10-Mode 综合办理弹窗 */}
        <ModalDialog
          open={!!modal}
          onOpenChange={(open) => !open && setModal("")}
          title={modalTitle}
          maxWidth="540px"
          footer={
            <>
              <Button variant="outline" onClick={() => setModal("")}>
                取消
              </Button>
              <Button variant="primary" loading={saving} onClick={() => void submitForm()}>
                确认保存
              </Button>
            </>
          }
        >
          <div className="space-y-3">
            {modal === "pay" && selectedRow && (
              <p className="rounded-lg bg-surface-subtle p-2.5 text-xs text-fg-secondary">
                本笔佣金归属 {displayValue(selectedRow.employee)}，成交单 {String(selectedRow.orderNo || "")}，本次可发{" "}
                {String(selectedRow.payableAmount || "")} {String(selectedRow.currency || "")}。
              </p>
            )}

            {modal === "budget" && (
              <div>
                <label className="mb-1 block text-xs font-medium text-fg-secondary">适用项目 *</label>
                <Select
                  value={form.projectId ? String(form.projectId) : undefined}
                  onValueChange={(v) => setForm((f) => ({ ...f, projectId: Number(v) }))}
                  options={projects.map((p) => ({ value: String(p.id), label: p.projectName }))}
                />
              </div>
            )}

            {modal === "mortgage" && (
              <div>
                <label className="mb-1 block text-xs font-medium text-fg-secondary">办理节点 *</label>
                <Select
                  value={form.kind}
                  onValueChange={(v) => setForm((f) => ({ ...f, kind: v }))}
                  options={MORTGAGE_OPTIONS}
                />
              </div>
            )}

            {["coach", "target"].includes(modal) && (
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-fg-secondary">负责员工 *</label>
                <Input
                  value={staffKeyword}
                  placeholder="按姓名或门店搜索员工"
                  className="h-8 text-xs"
                  onChange={(e) => void searchStaff(e.target.value)}
                />
                <Select
                  value={form.userId ? String(form.userId) : undefined}
                  onValueChange={(v) => setForm((f) => ({ ...f, userId: Number(v) }))}
                  placeholder="选择负责员工"
                  options={staff.map((m) => ({ value: String(m.id), label: `${m.label} · ${m.deptName}` }))}
                />
              </div>
            )}

            {modal === "notice" && (
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-fg-secondary">签收员工 *（已选 {form.recipients.length} 人）</label>
                <Input
                  value={staffKeyword}
                  placeholder="按姓名或门店搜索员工"
                  className="h-8 text-xs"
                  onChange={(e) => void searchStaff(e.target.value)}
                />
                <div className="max-h-36 overflow-y-auto rounded-lg border border-line p-2 space-y-1">
                  {staff.map((m) => {
                    const checked = form.recipients.includes(m.id);
                    return (
                      <label key={m.id} className="flex items-center gap-2 text-xs text-fg cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setForm((f) => ({
                              ...f,
                              recipients: e.target.checked
                                ? [...f.recipients, m.id]
                                : f.recipients.filter((id) => id !== m.id)
                            }))
                          }
                        />
                        <span>
                          {m.label} · {m.deptName}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {modal === "assignStore" && (
              <div>
                <label className="mb-1 block text-xs font-medium text-fg-secondary">实际成交门店 *</label>
                <Select
                  value={form.deptId ? String(form.deptId) : undefined}
                  onValueChange={(v) => setForm((f) => ({ ...f, deptId: Number(v) }))}
                  options={deptOptions.map((m) => ({ value: String(m.deptId), label: m.deptName }))}
                />
              </div>
            )}

            {["coach", "family"].includes(modal) && (
              <div>
                <label className="mb-1 block text-xs font-medium text-fg-secondary">
                  关联购房计划 {modal === "family" ? "*" : ""}
                </label>
                <Select
                  value={form.opportunityId ? String(form.opportunityId) : "__NONE__"}
                  onValueChange={(v) =>
                    setForm((f) => ({ ...f, opportunityId: v === "__NONE__" ? undefined : Number(v) }))
                  }
                  options={[
                    { value: "__NONE__", label: "不关联" },
                    ...opportunities.map((o) => ({ value: String(o.id), label: o.title }))
                  ]}
                />
              </div>
            )}

            {modal === "finance" && (
              <div>
                <label className="mb-1 block text-xs font-medium text-fg-secondary">成交单 *</label>
                <ReFinanceOrderPicker
                  value={form.orderId}
                  options={orders}
                  scope={["AGENCY_RECEIVABLE", "OFFSET"].includes(form.kind) ? "agency" : undefined}
                  onChange={(id) => setForm((f) => ({ ...f, orderId: id }))}
                  onSelect={rememberOrder}
                />
              </div>
            )}

            {(modal === "finance" || modal === "family") && (
              <div>
                <label className="mb-1 block text-xs font-medium text-fg-secondary">类型</label>
                <Select
                  value={form.kind}
                  onValueChange={(v) => setForm((f) => ({ ...f, kind: v }))}
                  options={financeKindList.map((item) => ({ value: item, label: displayValue(item) }))}
                />
              </div>
            )}

            {modal === "family" && form.kind === "REPLACEMENT" && (
              <>
                <div>
                  <label className="mb-1 block text-xs font-medium text-fg-secondary">旧房款预计到账 *</label>
                  <Input
                    type="date"
                    value={form.fundsDate}
                    onChange={(e) => setForm((f) => ({ ...f, fundsDate: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-fg-secondary">要核对的有效锁房</label>
                  <Select
                    value={form.hold ? String(form.hold) : "__NONE__"}
                    onValueChange={(v) => setForm((f) => ({ ...f, hold: v === "__NONE__" ? undefined : Number(v) }))}
                    options={[
                      { value: "__NONE__", label: "客户尚未锁房可留空" },
                      ...activeHolds.map((h) => ({ value: String(h.id), label: `${h.room} · ${h.deadline} 到期` }))
                    ]}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-fg-secondary">预计到账日期的依据 *</label>
                  <Input
                    maxLength={450}
                    placeholder="如买方银行回单上的放款安排"
                    value={form.body}
                    onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))}
                  />
                </div>
              </>
            )}

            {modal === "finance" && form.kind === "REFUND" && (
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-fg-secondary">原收款凭证 *</label>
                <Select
                  value={form.receiptId ? String(form.receiptId) : undefined}
                  onValueChange={(v) => setForm((f) => ({ ...f, receiptId: Number(v) }))}
                  placeholder={loadingReceipts ? "读取回单中…" : receiptsForOrder.length ? "选择仍有可退余额的回单" : "当前页没有可退的回单"}
                  options={receiptsForOrder.map((r) => ({
                    value: String(r.id),
                    label: `${String(r.voucher || "")} · 可退 ${String(r.refundable || "")} ${String(r.currency || "")}`
                  }))}
                />
                {moreReceipts && (
                  <Button
                    type="button"
                    variant="link"
                    size="xs"
                    disabled={loadingReceipts}
                    onClick={() => void loadReceiptChoices(false)}
                  >
                    更多回单
                  </Button>
                )}
                {receiptIssue && (
                  <div role="alert" className="text-xs text-danger">
                    {receiptIssue}{" "}
                    <Button type="button" variant="link" size="xs" onClick={() => void loadReceiptChoices(true)}>
                      重新读取
                    </Button>
                  </div>
                )}
              </div>
            )}

            {modal === "finance" && (
              <div>
                <label className="mb-1 block text-xs font-medium text-fg-secondary">往来单位或收款人 *</label>
                <Input
                  value={form.counterparty}
                  onChange={(e) => setForm((f) => ({ ...f, counterparty: e.target.value }))}
                />
              </div>
            )}

            {modal === "finance" && form.kind === "REFUND" && (
              <>
                <div>
                  <label className="mb-1 block text-xs font-medium text-fg-secondary">退款方式</label>
                  <div className="flex items-center gap-4 text-xs">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="refundRoute"
                        checked={form.refundRoute === "ORIGINAL"}
                        onChange={() => setForm((f) => ({ ...f, refundRoute: "ORIGINAL" }))}
                      />
                      退给原付款方
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="refundRoute"
                        checked={form.refundRoute === "AUTHORIZED"}
                        onChange={() => setForm((f) => ({ ...f, refundRoute: "AUTHORIZED" }))}
                      />
                      按书面授权改账户
                    </label>
                  </div>
                </div>
                {form.refundRoute === "AUTHORIZED" && (
                  <>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-fg-secondary">收款账户代号 *</label>
                      <Input
                        placeholder="银行或渠道账户标识"
                        value={form.refundAccount}
                        onChange={(e) => setForm((f) => ({ ...f, refundAccount: e.target.value }))}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-fg-secondary">授权凭据编号 *</label>
                      <Input
                        value={form.authorization}
                        onChange={(e) => setForm((f) => ({ ...f, authorization: e.target.value }))}
                      />
                    </div>
                  </>
                )}
              </>
            )}

            {modal === "finance" && (
              <div>
                <label className="mb-1 block text-xs font-medium text-fg-secondary">业务凭证号 *</label>
                <Input
                  value={form.reference}
                  onChange={(e) => setForm((f) => ({ ...f, reference: e.target.value }))}
                />
              </div>
            )}

            {["pay", "settlement"].includes(modal) && (
              <div>
                <label className="mb-1 block text-xs font-medium text-fg-secondary">实际收付款凭证号 *</label>
                <Input
                  value={form.voucher}
                  onChange={(e) => setForm((f) => ({ ...f, voucher: e.target.value }))}
                />
              </div>
            )}

            {["notice", "coach", "family"].includes(modal) && (
              <div>
                <label className="mb-1 block text-xs font-medium text-fg-secondary">事项 *</label>
                <Input
                  maxLength={150}
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                />
              </div>
            )}

            {["finance", "notice", "assignStore"].includes(modal) && (
              <div>
                <label className="mb-1 block text-xs font-medium text-fg-secondary">
                  {modal === "notice" ? "正文 *" : "原始依据 *"}
                </label>
                <Textarea
                  rows={3}
                  value={form.body}
                  onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))}
                />
              </div>
            )}

            {["target", "budget"].includes(modal) && (
              <div>
                <label className="mb-1 block text-xs font-medium text-fg-secondary">适用月份 *</label>
                <Input
                  type="month"
                  value={form.month}
                  onChange={(e) => setForm((f) => ({ ...f, month: e.target.value }))}
                />
              </div>
            )}

            {modal === "target" && (
              <div>
                <label className="mb-1 block text-xs font-medium text-fg-secondary">签约目标套数</label>
                <Input
                  type="number"
                  min={0}
                  step={1}
                  value={form.count}
                  onChange={(e) => setForm((f) => ({ ...f, count: Math.max(0, Math.floor(Number(e.target.value) || 0)) }))}
                />
              </div>
            )}

            {["budget", "target", "finance"].includes(modal) && (
              <div>
                <label className="mb-1 block text-xs font-medium text-fg-secondary">
                  {modal === "budget" ? "项目预算" : modal === "target" ? "签约目标金额" : "凭证金额"}
                </label>
                <ReMoneyInput
                  value={form.amount}
                  precision={2}
                  onChange={(v) => setForm((f) => ({ ...f, amount: v ?? 0 }))}
                />
              </div>
            )}

            {["finance", "notice", "coach", "family"].includes(modal) && (
              <div>
                <label className="mb-1 block text-xs font-medium text-fg-secondary">约定日期 *</label>
                <Input
                  type="date"
                  value={form.date}
                  onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
                />
              </div>
            )}
          </div>
        </ModalDialog>
      </section>
    );
  }
);

export default ReBusinessQueue;
