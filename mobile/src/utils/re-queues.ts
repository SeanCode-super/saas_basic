import { request, uploadBlob, uploadFile } from "@/services/request";

export type WorkRow = Record<string, any>;
const base = "/api/real-estate/";

export function reGet<T = any>(path: string, params?: Record<string, unknown>) {
  const timeout = path.startsWith("ai/") ? 90000 : undefined;
  return request<T>({ url: base + path, params, silent: true, timeout });
}

export function rePost<T = any>(path: string, data?: object, params?: Record<string, unknown>) {
  const timeout = path.startsWith("ai/") || path.endsWith("/sales-brief/question") || path.includes("/transcribe") ? 90000 : undefined;
  return request<T>({ url: base + path, method: "POST", data, params, silent: true, timeout });
}

export function reUploadFile<T = any>(path: string, filePath: string, formData?: Record<string, string>): Promise<T> {
  return uploadFile<T>({
    url: base + path,
    filePath,
    name: "file",
    formData: formData || {},
    timeout: 90000
  });
}

export function reUploadBlob<T = any>(
  path: string,
  file: Blob,
  filename: string,
  formData?: Record<string, string>
): Promise<T> {
  return uploadBlob<T>({
    url: base + path,
    file,
    filename,
    name: "file",
    formData: formData || {}
  });
}

const sources: Record<string, string> = {
  "work/notifications": "notifications",
  "customers/dedup": "dedup/merges",
  "onsite/filings": "filings",
  "onsite/reception": "filings",
  "onsite/disputes": "filings",
  "onsite/registrations": "lottery/chips",
  "onsite/opening": "lottery/chips",
  "contracts/buyers": "orders",
  "contracts/changes": "orders",
  "commissions/adjustments": "commissions/ledgers",
  "aftersales/handover": "after-sales/tickets",
  "aftersales/delivery": "after-sales/tickets",
  "aftersales/tickets": "after-sales/tickets",
  "team/cooperation": "coops",
  "oa/approvals": "oa-items",
  "oa/expenses": "oa-items",
  "oa/purchasing": "oa-items"
};

const kinds: Record<string, [string, string[]]> = {
  "onsite/reception": ["filingStatus", ["PENDING"]],
  "onsite/disputes": ["filingStatus", ["COLLISION_PENDING"]],
  "aftersales/handover": ["ticketType", ["DEED_TRANSFER"]],
  "aftersales/delivery": ["ticketType", ["HANDOVER"]],
  "aftersales/tickets": ["ticketType", ["COMPLAINT", "WARRANTY"]],
  "oa/expenses": ["oaKind", ["EXPENSE_REIMBURSE"]],
  "oa/purchasing": ["oaKind", ["PURCHASE", "SEAL_USE"]]
};

export const fieldLabels: Record<string, string> = {
  payableAmount: "可发金额",
  sourceLedgerId: "原佣金明细编号",
  phaseNo: "付款期次",
  refundable: "本笔可退余额",
  ledgerType: "佣金明细类型",
  baseAmount: "计算基数",
  splitPct: "分配比例（%）",
  sourceReceiptId: "来源实收编号",
  paidAmount: "已发放金额",
  paymentVoucherNo: "发放凭据",
  developerPct: "获客比例（%）",
  visitPct: "带看比例（%）",
  closerPct: "成交比例（%）",
  productType: "产品类型",
  refundRoute: "退款方式",
  payer: "实际付款方",
  title: "事项",
  employee: "员工",
  department: "门店",
  opportunities: "在手机会",
  tomorrowVisits: "明日接待",
  opportunity: "客户机会",
  opportunityCode: "机会编号",
  stage: "阶段",
  due: "日期",
  blocker: "待解决事项",
  updated: "更新日期",
  previousOwner: "转出人",
  nextOwner: "接收人",
  kind: "类型",
  created: "登记时间",
  arrived: "到场",
  people: "实到人数",
  orderNo: "成交单",
  project: "项目",
  amount: "金额",
  received: "已收",
  currency: "币种",
  legalEntity: "收款法人",
  voucher: "凭证号",
  paymentVoucher: "实际收付凭证",
  signedGmvTotal: "已签约金额",
  channel: "方式",
  receivedAt: "入账时间",
  counterparty: "往来单位",
  evidence: "依据",
  role: "角色",
  period: "期间",
  paidAt: "发放时间",
  total: "总数",
  available: "可售",
  signed: "签约",
  saleableValue: "可售货值",
  absorption: "去化率（%）",
  invited: "邀约",
  accepted: "接受",
  attended: "到访",
  targetUnits: "目标套数",
  targetAmount: "目标金额",
  actualAmount: "实际签约金额",
  saleMode: "销售模式",
  signedAmount: "签约额",
  housingCash: "自销实收",
  agencyFee: "代理费",
  target: "对象",
  retries: "重试次数",
  completed: "成功数",
  reason: "原因",
  permission: "岗位权限",
  recipients: "应签人数",
  acknowledged: "已签收",
  body: "内容",
  result: "结果",
  nextContact: "下次联系",
  projectName: "项目",
  maskedMobile: "联系号码",
  expectedVisitAt: "计划到场",
  protectUntil: "保护至",
  adjudicationBasis: "裁决依据",
  chipNo: "筹号",
  batchCode: "批次",
  intentLayout: "意向户型",
  earnestAmount: "认筹金额",
  lotteryRank: "选房顺序",
  callExpiresAt: "截至",
  agreedTotalPrice: "成交总价",
  receivingLegalEntity: "收款方",
  paymentMethod: "付款方式",
  signDeadline: "签约期限",
  mortgageStage: "按揭节点",
  cooperation: "联卖",
  partnerSplitPct: "合作方分成（%）",
  expireAt: "有效至",
  disputeReason: "争议原因",
  commissionAmount: "佣金金额",
  contributionRole: "贡献角色",
  settlementMonth: "结算月份",
  deedStage: "办证节点",
  priority: "优先级",
  slaDueAt: "处理期限",
  commitmentText: "客户诉求",
  resolutionNote: "处理记录",
  messageTitle: "消息",
  topic: "主题",
  dedupKey: "消息编号",
  subject: "主题",
  sanitizedBody: "消息内容",
  content: "内容",
  message: "内容",
  relationChoice: "合并关系",
  createdAt: "创建时间",
  occurredAt: "跟进时间",
  operatorUserName: "跟进人",
  quoteOrSummary: "沟通内容",
  nextContactAt: "下次联系",
  deduplicatedOrderCount: "去重成交单",
  deduplicatedSignedGmv: "签约总额",
  totalReceipts: "实收",
  totalNetCommissions: "佣金净额",
  unassignedOrderCount: "待核门店单数",
  unassignedSignedGmv: "待核归属金额",
  storeName: "门店",
  storeDeptId: "门店编号",
  signedGmv: "签约额",
  payableA: "方案一应付",
  payableB: "方案二应付",
  payableDiff: "应付差额",
  rate: "佣金率",
  policyKey: "政策",
  policyValue: "生效值",
  organization: "组织",
  commission: "佣金",
  sourceCustomerId: "合并来源客户",
  targetCustomerId: "保留客户"
};

const statuses: Record<string, string> = {
  UPHELD_ADJUSTED: "异议已核准",
  TIER_REVERSAL: "阶梯冲回",
  PENALTY_SPLIT: "违约金分成",
  SELF: "自营",
  SHOP: "商铺",
  OFFICE: "办公",
  PARKING: "车位",
  RESIDENTIAL: "住宅",
  ANY: "全部产品",
  SPLIT_PCT_MISMATCH: "分摊比例异议",
  ACCRUAL: "计提",
  CLAWBACK: "冲回",
  ADJUSTMENT: "调差",
  DEVELOPER: "获客",
  VISIT_HOST: "带看",
  VISIT: "带看",
  CLOSER: "成交",
  ORIGINAL_VOUCHER: "按原凭证退回",
  ORIGINAL: "原路退回",
  AUTHORIZED: "书面授权退款",
  DEVELOPER_ESCROW: "代开发商备案",
  BANK: "银行转账",
  BANK_TRANSFER: "银行转账",
  CASH: "现金",
  DECLINED: "已婉拒",
  ONSITE: "到售楼处",
  ONLINE_TOUR: "线上带看",
  AVAILABLE: "可售",
  HELD: "已锁房",
  OFF_SHELF: "停售",
  SOLD: "已售",
  PENDING: "待处理",
  PENDING_APPROVAL: "待审批",
  PENDING_CONFIRMATION: "待案场确认",
  PROPOSED: "待对方同意",
  ACTIVE: "合作中",
  REJECTED: "已驳回",
  APPROVED: "已批准",
  CONFIRMED: "已确认",
  ENABLED: "启用",
  DISABLED: "停用",
  ACCRUED: "已计提",
  PAID: "已发放",
  OPEN: "待处理",
  CLOSED: "已结案",
  TODO: "待办",
  IN_PROGRESS: "办理中",
  COMPLETED: "已完成",
  PUBLISHED: "已发布",
  UNREAD: "待查收",
  READ: "已读",
  ACKNOWLEDGED: "已签收",
  SIGNED: "已签约",
  ACCEPTED: "已接受",
  ADJUSTED: "已调整",
  SUBSCRIBED: "已认购",
  COLLISION_PENDING: "归属待裁决",
  PROTECTED: "已保护",
  SELF_SALE: "自销",
  AGENCY: "代理",
  WAITLIST: "候补",
  REPLACEMENT: "置换",
  INVOICE: "发票",
  REFUND: "退款",
  HOUSING_CASH: "自销房款",
  AGENCY_SERVICE_FEE: "代理服务费",
  EXPENSE: "报销",
  SEAL: "用印",
  PURCHASE: "采购",
  DEED_TRANSFER: "办证",
  MORTGAGE: "按揭",
  COMPLAINT: "客诉",
  HANDOVER: "交付"
};

export function formatField(value: unknown): string {
  return statuses[String(value)] || String(value).replace(/^(\d{4}-\d\d-\d\d)T/, "$1 ");
}

export function rowStatus(row: WorkRow) {
  return (
    row.status ||
    row.coopStatus ||
    row.orderStatus ||
    row.filingStatus ||
    row.ticketStatus ||
    row.selectionStatus ||
    row.settlementStatus ||
    row.readStatus
  );
}

export function rowFields(row: WorkRow) {
  return Object.entries(fieldLabels)
    .filter(([key]) => row[key] !== null && row[key] !== undefined && row[key] !== "" && typeof row[key] !== "object")
    .map(([key, label]) => ({ key, label, value: formatField(row[key]) }));
}

export function rowTitle(row: WorkRow, fallback: string): string {
  return String(
    row.title ||
      row.notificationTitle ||
      row.orderNo ||
      row.employee ||
      row.opportunity ||
      row.project ||
      row.chipNo ||
      row.voucher ||
      row.policyKey ||
      fallback + (row.id ? " #" + row.id : "")
  );
}

export async function loadQueue(
  key: string,
  page: number,
  recordId?: number,
  opportunity?: number,
  quoteIds?: number[]
) {
  let rows: WorkRow[] = [];
  if (key === "analytics/group") {
    const report = await reGet<WorkRow>("group/consolidated-report");
    rows = [{ ...report, title: "集团合计" }, ...(report.storeBreakdown || [])];
  } else if (key === "matching/needs") {
    if (opportunity) {
      const situation = await reGet<WorkRow>("opportunities/" + opportunity + "/purchase-situation");
      const groups: Record<string, string> = {
        jointGoals: "家庭共同目标",
        memberRequirements: "成员需求",
        blockers: "待解决事项",
        nextVerificationItems: "下次需核实"
      };
      rows = Object.entries(groups).flatMap(([k, title]) =>
        (situation[k] || []).map((body: string) => ({ title, body }))
      );
    }
  } else if (key === "matching/compare") {
    if (quoteIds?.length === 2) {
      rows = [
        {
          title: "报价对比",
          ...(await reGet<WorkRow>("quotes/compare", { quoteIdA: quoteIds[0], quoteIdB: quoteIds[1] }))
        }
      ];
    }
  } else if (sources[key]) {
    rows = await reGet<WorkRow[]>(sources[key]);
    const rule = kinds[key];
    if (rule) rows = rows.filter((row) => rule[1].includes(row[rule[0]]));
  } else {
    return reGet<{ rows: WorkRow[]; hasMore: boolean }>("work-pages/" + key, { pageNo: page, size: 25, recordId });
  }
  if (recordId) rows = rows.filter((row) => Number(row.id) === recordId);
  const start = (page - 1) * 25;
  return { rows: rows.slice(start, start + 25), hasMore: rows.length > start + 25 };
}
