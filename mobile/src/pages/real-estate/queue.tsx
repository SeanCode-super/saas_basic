import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Taro, { useLoad } from "@tarojs/taro";
import { Button, Picker, Text, View } from "@tarojs/components";
import { AppIcon } from "@/components/AppIcon";
import ReAccessNotice from "@/components/real-estate/ReAccessNotice";
import ReInvitationReply from "@/components/real-estate/ReInvitationReply";
import ReMobileAccounting from "@/components/real-estate/ReMobileAccounting";
import ReMobileCockpit from "@/components/real-estate/ReMobileCockpit";
import ReMobileConversionRadar from "@/components/real-estate/ReMobileConversionRadar";
import ReMobileFilingCenter from "@/components/real-estate/ReMobileFilingCenter";
import ReMobileFollowUpHistory from "@/components/real-estate/ReMobileFollowUpHistory";
import ReMobileInbox from "@/components/real-estate/ReMobileInbox";
import ReMobileNav from "@/components/real-estate/ReMobileNav";
import ReMobileOrderChange from "@/components/real-estate/ReMobileOrderChange";
import ReMobileReview from "@/components/real-estate/ReMobileReview";
import ReMobileSmartMatch from "@/components/real-estate/ReMobileSmartMatch";
import ReMobileWorkForm from "@/components/real-estate/ReMobileWorkForm";
import ReMobileWorkphoneCenter from "@/components/real-estate/ReMobileWorkphoneCenter";
import ReTradeChoice from "@/components/real-estate/ReTradeChoice";
import {
  currentReUser,
  estateAccessDenied,
  hasReAction,
  loadReDirectory,
  mobileWorkUrl,
  reDomains
} from "@/utils/re-navigation";
import { useEstatePageAccess } from "@/utils/re-page-access";
import {
  formatField,
  loadQueue,
  reGet,
  rePost,
  rowFields,
  rowStatus,
  rowTitle,
  type WorkRow
} from "@/utils/re-queues";
import { useEstateReadState } from "@/utils/re-read-state";
import "./queue.scss";

type RowAction = {
  label: string;
  path: string;
  data?: object;
  params?: Record<string, unknown>;
  voucher?: boolean;
};

const SPECIAL_KEYS = new Set([
  "onsite/filings",
  "visits/recordings",
  "settings/integrations",
  "work/notifications",
  "analytics/conversion",
  "settings/policies",
  "funds/reconciliation",
  "matching/needs",
  "matching/compare",
  "matching/waitlist",
  "analytics/rankings",
  "analytics/group",
  "analytics/targets",
  "analytics/inventory",
  "analytics/revenue"
]);

const DEPENDENCIES: Record<string, [string, string, string, string]> = {
  "funds/accounts": ["contracts", "orders", "查看认购与签约", "付款计划从认购单生成。"],
  "funds/receipts": ["funds", "accounts", "查看应收期次", "可根据成交单登记第一笔收款。"],
  "funds/invoices": ["funds", "receipts", "查看收款凭证", "退款须关联原收款凭证。"],
  "funds/partners": ["funds", "accounts", "查看应收应付", "代理费应收、合作方应付和抵扣按成交单登记。"],
  "commissions/contributions": ["customers", "opportunities", "查看购房机会", "获客、转交、带看和成交生成贡献记录。"],
  "commissions/payments": ["commissions", "schemes", "查看分佣方案", "收到符合方案条件的实收款后生成计提明细。"],
  "commissions/adjustments": ["commissions", "payments", "查看已计提佣金", "跨期调账须引用原佣金明细。"],
  "contracts/changes": ["contracts", "orders", "查看认购与签约", "可在有效认购或合同上申请变更。"]
};

const EXPENSE_CATEGORY_LABEL: Record<string, string> = {
  MARKETING: "营销推广费",
  ADVERTISING: "广告投放费",
  AD: "广告投放费",
  ONLINE_AD: "线上推广费",
  CHANNEL: "渠道合作费",
  CHANNEL_FEE: "渠道合作费",
  TRANSPORT: "交通差旅费",
  TRAVEL: "差旅费",
  ENTERTAINMENT: "客户招待费",
  HOSPITALITY: "客户招待费",
  GIFT: "客户礼品费",
  PRINTING: "物料印刷费",
  PRINT: "物料印刷费",
  MATERIAL: "物料制作费",
  OFFICE: "办公杂费",
  EVENT: "案场活动费",
  ACTIVITY: "案场活动费",
  OTHER: "其他直接费用"
};

function expenseCategoryLabel(cat?: string) {
  const key = String(cat || "").trim().toUpperCase();
  return EXPENSE_CATEGORY_LABEL[key] || cat || "直接费用";
}

function readInitialParams(): Record<string, string | undefined> {
  try {
    return (Taro.getCurrentInstance()?.router?.params || {}) as Record<string, string | undefined>;
  } catch {
    return {};
  }
}

export default function RealEstateQueuePage() {
  const initP = useMemo(() => readInitialParams(), []);
  const initDomain = String(initP?.domain || "");
  const initLeaf = String(initP?.page || "");
  const initRecord = Number(initP?.recordId) || undefined;
  const initKey = `${initDomain}/${initLeaf}`;
  const initOpp = initKey === "visits/followups" ? Number(initP?.opportunityId) || initRecord : undefined;

  const [domain, setDomain] = useState(initDomain);
  const [leaf, setLeaf] = useState(initLeaf);
  const [record, setRecord] = useState<number | undefined>(initRecord);
  const [rows, setRows] = useState<WorkRow[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [pageNo, setPageNo] = useState(1);
  const [more, setMore] = useState(false);
  const [opportunities, setOpportunities] = useState<WorkRow[]>([]);
  const [quotes, setQuotes] = useState<WorkRow[]>([]);
  const [opp, setOpp] = useState<number | undefined>(initOpp);
  const [left, setLeft] = useState<number | undefined>(undefined);
  const [right, setRight] = useState<number | undefined>(undefined);
  const [ownExpenses, setOwnExpenses] = useState<WorkRow[]>([]);
  const [permitted, setPermitted] = useState(false);
  const [directoryPaths, setDirectoryPaths] = useState<string[]>([]);
  const [historyRevision, setHistoryRevision] = useState(0);
  const [customerSearchBusy, setCustomerSearchBusy] = useState(false);
  const [customerSearchIssue, setCustomerSearchIssue] = useState("");

  const domainRef = useRef(domain);
  const leafRef = useRef(leaf);
  const recordRef = useRef(record);
  const oppRef = useRef(opp);
  const leftRef = useRef(left);
  const rightRef = useRef(right);
  domainRef.current = domain;
  leafRef.current = leaf;
  recordRef.current = record;
  oppRef.current = opp;
  leftRef.current = left;
  rightRef.current = right;

  const queueState = useEstateReadState();
  const rowState = useEstateReadState();
  const generationRef = useRef(0);
  const customerSearchVersionRef = useRef(0);

  const key = `${domain}/${leaf}`;
  const special = SPECIAL_KEYS.has(key);
  const label = useMemo(
    () => reDomains.find((d) => d.key === domain)?.pages.find((p) => p.key === leaf)?.label || "工作记录",
    [domain, leaf]
  );
  const needsOpportunity = ["visits/followups", "matching/needs"].includes(key);
  const compare = key === "matching/compare";
  const followUpPage = key === "visits/followups";

  const historyOptions = useMemo(
    () => opportunities.map((customer) => ({ id: customer.id, label: customer.title, note: customer.opportunityCode })),
    [opportunities]
  );
  const selectedTitle = useMemo(
    () => opportunities.find((r) => r.id === opp)?.title || "选择客户",
    [opportunities, opp]
  );
  const quoteOptions = useMemo<Array<WorkRow & { id: number; label: string }>>(
    () =>
      quotes.map((r) => ({
        ...r,
        id: Number(r.id),
        label:
          (r.quoteNo || "报价 #" + r.id) +
          " · ¥" +
          Number(r.payableTotalPrice ?? r.baseTotalPrice ?? 0).toLocaleString()
      })),
    [quotes]
  );
  const quoteName = useCallback(
    (id?: number) => quoteOptions.find((x) => x.id === id)?.label || "选择报价",
    [quoteOptions]
  );

  const searchHistoryCustomers = useCallback(async (keyword = "") => {
    const version = ++customerSearchVersionRef.current;
    setCustomerSearchBusy(true);
    setCustomerSearchIssue("");
    try {
      const list = await reGet<WorkRow[]>("opportunities", {
        keyword: keyword.trim() || undefined,
        page: 1,
        size: 100
      });
      if (version === customerSearchVersionRef.current) setOpportunities(list || []);
    } catch {
      if (version === customerSearchVersionRef.current) {
        setCustomerSearchIssue("客户列表读取失败，请重新查找");
      }
    } finally {
      if (version === customerSearchVersionRef.current) setCustomerSearchBusy(false);
    }
  }, []);

  const readPage = useCallback(
    async (
      n: number,
      override?: { key?: string; record?: number; opp?: number; left?: number; right?: number }
    ) => {
      const curKey = override?.key ?? `${domainRef.current}/${leafRef.current}`;
      const curRecord = override && "record" in override ? override.record : recordRef.current;
      const curOpp = override && "opp" in override ? override.opp : oppRef.current;
      const curLeft = override && "left" in override ? override.left : leftRef.current;
      const curRight = override && "right" in override ? override.right : rightRef.current;

      const version = ++generationRef.current;
      setBusy(true);
      setError("");
      const view = rowState.begin(curKey, curRecord, curOpp, curLeft, curRight);
      if (view.changed) {
        setRows([]);
        setOwnExpenses([]);
        setMore(false);
      }
      try {
        const data = await loadQueue(
          curKey,
          n,
          curRecord,
          curOpp,
          curLeft && curRight && curLeft !== curRight ? [curLeft, curRight] : []
        );
        if (version !== generationRef.current || !view.current()) return;
        view.confirm();
        setRows((prev) => (n === 1 ? data.rows : [...prev, ...data.rows]));
        setMore(data.hasMore);
        setPageNo(n);
        if (curKey === "oa/expenses" && !curRecord && n === 1) {
          const list = await reGet<WorkRow[]>("expenses");
          if (version === generationRef.current) {
            setOwnExpenses(
              (list || []).filter((r) => Number(r.applicantUserId) === Number(currentReUser()?.userId))
            );
          }
        }
      } catch (e: any) {
        if (version === generationRef.current && view.current()) {
          if (estateAccessDenied(e)) {
            setRows([]);
            setOwnExpenses([]);
            rowState.setReady(false);
          }
          setError(e?.message || "读取失败，请重试");
        }
      } finally {
        if (version === generationRef.current) setBusy(false);
      }
    },
    [rowState]
  );

  const initialize = useCallback(async () => {
    const d = domainRef.current;
    const l = leafRef.current;
    const rec = recordRef.current;
    if (!d) {
      void Taro.setNavigationBarTitle({ title: "房产业务工作台" }).catch(() => undefined);
      if (process.env.TARO_ENV === "h5" && typeof document !== "undefined") {
        document.title = "房产业务工作台";
      }
      return;
    }
    const curKey = `${d}/${l}`;
    const isSpecial = SPECIAL_KEYS.has(curKey);
    const isFollowUp = curKey === "visits/followups";
    const isNeedsOpp = ["visits/followups", "matching/needs"].includes(curKey);
    const isCompare = curKey === "matching/compare";
    const curLabel = reDomains.find((x) => x.key === d)?.pages.find((p) => p.key === l)?.label || "工作记录";

    const view = queueState.begin(curKey, rec);
    if (view.changed) {
      ++generationRef.current;
      setPermitted(false);
      setRows([]);
      setOwnExpenses([]);
      setOpportunities([]);
      setQuotes([]);
      rowState.setReady(false);
    }
    setError("");
    setBusy(true);
    try {
      const directory = await loadReDirectory();
      if (!view.current()) return;
      if (!directory.some((dom) => dom.key === d && dom.pages.some((p) => p.key === l))) {
        setPermitted(false);
        throw new Error("当前岗位没有该页面的访问权限");
      }
      setDirectoryPaths(directory.flatMap((dom) => dom.pages.map((p) => `${dom.key}/${p.key}`)));
      setPermitted(true);
      void Taro.setNavigationBarTitle({ title: curLabel }).catch(() => undefined);
      if (process.env.TARO_ENV === "h5" && typeof document !== "undefined") {
        document.title = curLabel;
      }
      if (isSpecial) return;
      if (isFollowUp) await searchHistoryCustomers();
      else if (isNeedsOpp) {
        const list = await reGet<WorkRow[]>("opportunities", { page: 1, size: 100 });
        if (view.current()) setOpportunities(list || []);
      }
      if (isCompare) {
        const q = await reGet<WorkRow[]>("quotes");
        if (view.current()) setQuotes(q || []);
      }
      if (!isFollowUp) await readPage(1, { key: curKey, record: rec });
    } catch (e: any) {
      if (view.current()) {
        if (estateAccessDenied(e)) setPermitted(false);
        setError(e?.message || "页面读取失败");
      }
    } finally {
      if (view.current()) setBusy(false);
    }
  }, [queueState, readPage, rowState, searchHistoryCustomers]);

  useLoad((params) => {
    const nextD = String(params?.domain || "");
    const nextL = String(params?.page || "");
    const nextR = Number(params?.recordId) || undefined;
    domainRef.current = nextD;
    leafRef.current = nextL;
    recordRef.current = nextR;
    setDomain(nextD);
    setLeaf(nextL);
    setRecord(nextR);
    if (!nextD || !nextL) {
      void Taro.setNavigationBarTitle({ title: "房产业务工作台" }).catch(() => undefined);
      if (process.env.TARO_ENV === "h5" && typeof document !== "undefined") {
        document.title = "房产业务工作台";
      }
    }
    if (`${nextD}/${nextL}` === "visits/followups") {
      const nextOpp = Number(params?.opportunityId) || nextR;
      oppRef.current = nextOpp;
      setOpp(nextOpp);
    }
  });

  useEffect(() => {
    if (process.env.TARO_ENV !== "h5" || typeof window === "undefined") return;
    const syncFromHash = () => {
      const hash = window.location.hash || "";
      if (!hash.includes("/pages/real-estate/queue")) return;
      const qIdx = hash.indexOf("?");
      if (qIdx < 0) return;
      const sp = new URLSearchParams(hash.slice(qIdx + 1));
      const nextD = sp.get("domain") || "";
      const nextP = sp.get("page") || "";
      const nextR = Number(sp.get("recordId")) || undefined;
      if (nextD && nextP && (nextD !== domainRef.current || nextP !== leafRef.current || nextR !== recordRef.current)) {
        domainRef.current = nextD;
        leafRef.current = nextP;
        recordRef.current = nextR;
        setDomain(nextD);
        setLeaf(nextP);
        setRecord(nextR);
        if (`${nextD}/${nextP}` === "visits/followups") {
          const nextOpp = Number(sp.get("opportunityId")) || nextR;
          oppRef.current = nextOpp;
          setOpp(nextOpp);
        }
        void initialize();
      }
    };
    window.addEventListener("hashchange", syncFromHash);
    return () => window.removeEventListener("hashchange", syncFromHash);
  }, [initialize]);

  const { state: estateAccess, check: retryAccess } = useEstatePageAccess("queue", () => {
    void initialize();
  });

  const selectOpportunity = (e: any) => {
    const nextId = opportunities[Number(e?.detail?.value)]?.id;
    oppRef.current = nextId;
    setOpp(nextId);
    if (!followUpPage) void readPage(1, { opp: nextId });
  };

  const saved = () => {
    if (followUpPage) setHistoryRevision((v) => v + 1);
    else void readPage(1);
  };

  const selectQuote = (e: any, first: boolean) => {
    const id = quoteOptions[Number(e?.detail?.value)]?.id;
    if (first) {
      leftRef.current = id;
      setLeft(id);
      void readPage(1, { left: id });
    } else {
      rightRef.current = id;
      setRight(id);
      void readPage(1, { right: id });
    }
  };

  const actions = (r: WorkRow): RowAction[] => {
    const result: RowAction[] = [];
    const s = rowStatus(r);
    const id = r.id;
    if (["oa/training", "oa/notices"].includes(key) && s === "UNREAD") {
      result.push({ label: "确认签收", path: "staff-notices/" + id + "/acknowledge" });
    }
    if (
      key === "team/cooperation" &&
      (hasReAction("cooperate") || hasReAction("team")) &&
      r.allowedActions?.includes("ACCEPT")
    ) {
      result.push({ label: "同意合作", path: "coops/" + id + "/decide", data: { action: "ACCEPT" } });
    }
    if (
      ((domain === "oa" &&
        ["approvals", "expenses", "purchasing"].includes(leaf) &&
        !r.workflowInstanceId &&
        hasReAction("oa_review")) ||
        (["funds/invoices", "funds/partners"].includes(key) && hasReAction("cash_review"))) &&
      s === "PENDING" &&
      (!r.createdBy || Number(r.createdBy) !== Number(currentReUser()?.userId))
    ) {
      const path = (domain === "oa" ? "oa-items/" : "finance/documents/") + id + "/review";
      result.push({ label: "批准", path, params: { approved: true } }, { label: "驳回", path, params: { approved: false } });
    }
    if (
      ["funds/invoices", "funds/partners"].includes(key) &&
      hasReAction("cashier") &&
      s === "CONFIRMED" &&
      ["REFUND", "PARTNER_PAYABLE", "AGENCY_RECEIVABLE", "OFFSET"].includes(r.kind)
    ) {
      result.push({ label: "登记实际收付或抵扣", path: "finance/documents/" + id + "/settlement", voucher: true });
    }
    if (
      key === "commissions/payments" &&
      hasReAction("commission_review") &&
      Number(r.payableAmount ?? r.amount) > 0 &&
      (r.eligible == null || Number(r.eligible) === 1) &&
      ["ACCRUED", "ADJUSTED"].includes(s)
    ) {
      result.push({ label: "登记发放", path: "commissions/" + id + "/payment", voucher: true });
    }
    return result;
  };

  const act = (action: RowAction, row: WorkRow) => {
    if (busy) return;
    void Taro.showModal({
      title: action.label,
      content: action.voucher ? "" : rowTitle(row, label),
      editable: !!action.voucher,
      placeholderText: action.voucher ? "银行流水或抵扣凭证号" : "",
      success: async (result: any) => {
        if (!result?.confirm) return;
        if (action.voucher && !String(result.content || "").trim()) {
          void Taro.showToast({ title: "请填写凭证号", icon: "none" });
          return;
        }
        setBusy(true);
        try {
          await rePost(
            action.path,
            action.voucher ? { voucher: String(result.content || "").trim() } : action.data,
            action.params
          );
          await readPage(1);
          void Taro.showToast({ title: "已更新", icon: "success" });
        } catch (e: any) {
          setError(e?.message || "操作失败");
        } finally {
          setBusy(false);
        }
      }
    } as Taro.showModal.Option & { editable?: boolean; placeholderText?: string });
  };

  const prerequisite = DEPENDENCIES[key];
  const canOpen = (d: string, p: string) => directoryPaths.includes(`${d}/${p}`);
  const move = (d: string, p: string, id?: number) => {
    if (canOpen(d, p)) void Taro.navigateTo({ url: mobileWorkUrl(d, p, id) });
  };
  const clearRecord = () => {
    void Taro.redirectTo({ url: mobileWorkUrl(domain, leaf) });
  };
  const sourceRow = useMemo(() => (record ? rows.find((r) => r.id === record) : undefined), [record, rows]);

  if (estateAccess !== "allowed") {
    return <ReAccessNotice state={estateAccess} onRetry={() => void retryAccess()} />;
  }

  return (
    <View className="estate-page work-page">
      <ReMobileNav active="queue" title={!domain || !leaf ? "房产业务工作台" : label} />

      {!domain || !leaf ? (
        <View className="message">
          <Text>请从全部业务中选择要进入的功能模块</Text>
          <Button onClick={() => void Taro.navigateTo({ url: "/pages/real-estate/directory" })}>
            前往全部业务
          </Button>
        </View>
      ) : null}

      {permitted && key === "onsite/filings" ? (
        <ReMobileFilingCenter />
      ) : permitted && ["visits/recordings", "settings/integrations"].includes(key) ? (
        <ReMobileWorkphoneCenter initialMode={key === "settings/integrations" ? "integrations" : "recordings"} />
      ) : permitted && key === "analytics/conversion" ? (
        <ReMobileConversionRadar />
      ) : permitted && key === "work/notifications" ? (
        <ReMobileInbox recordId={record} directoryPaths={directoryPaths} />
      ) : permitted && key === "funds/reconciliation" ? (
        <ReMobileAccounting />
      ) : permitted && ["matching/needs", "matching/compare", "matching/waitlist"].includes(key) ? (
        <ReMobileSmartMatch mode={leaf as any} />
      ) : permitted &&
        ["analytics/rankings", "analytics/group", "analytics/targets", "analytics/inventory", "analytics/revenue"].includes(
          key
        ) ? (
        <ReMobileCockpit
          mode={
            key === "analytics/rankings"
              ? "rankings"
              : key === "analytics/inventory"
                ? "inventory"
                : key === "analytics/revenue"
                  ? "finance"
                  : "overview"
          }
        />
      ) : permitted && special ? (
        <ReMobileReview kind={key} />
      ) : null}

      {permitted && !special && (
        <>
          <ReMobileWorkForm pageKey={key} selected={sourceRow} directoryPaths={directoryPaths} onSaved={saved} />
          {record ? <Button onClick={clearRecord}>查看完整台账</Button> : null}

          {followUpPage ? (
            <ReTradeChoice
              value={opp}
              label="客户"
              options={historyOptions}
              remote
              loading={customerSearchBusy}
              onChange={(id) => {
                oppRef.current = id;
                setOpp(id);
              }}
              onSearch={(kw) => void searchHistoryCustomers(kw)}
            />
          ) : needsOpportunity ? (
            <Picker
              mode="selector"
              range={opportunities}
              rangeKey="title"
              value={Math.max(0, opportunities.findIndex((r) => r.id === opp))}
              onChange={selectOpportunity}
            >
              <View className="choice">
                <Text className="choice-label">当前客户</Text>
                <View className="choice-val-wrap">
                  <Text className="choice-val">{selectedTitle}</Text>
                  <View className="choice-chevron">
                    <AppIcon name="chevron-right" size={14} />
                  </View>
                </View>
              </View>
            </Picker>
          ) : null}

          {followUpPage && customerSearchIssue ? <Text className="message">{customerSearchIssue}</Text> : null}

          {compare && (
            <View className="quotes">
              <Picker
                mode="selector"
                range={quoteOptions}
                rangeKey="label"
                value={Math.max(0, quoteOptions.findIndex((r) => r.id === left))}
                onChange={(e) => selectQuote(e, true)}
              >
                <View className="choice">
                  <Text className="choice-label">方案一</Text>
                  <View className="choice-val-wrap">
                    <Text className="choice-val">{quoteName(left)}</Text>
                    <View className="choice-chevron">
                      <AppIcon name="chevron-right" size={14} />
                    </View>
                  </View>
                </View>
              </Picker>
              <Picker
                mode="selector"
                range={quoteOptions}
                rangeKey="label"
                value={Math.max(0, quoteOptions.findIndex((r) => r.id === right))}
                onChange={(e) => selectQuote(e, false)}
              >
                <View className="choice">
                  <Text className="choice-label">方案二</Text>
                  <View className="choice-val-wrap">
                    <Text className="choice-val">{quoteName(right)}</Text>
                    <View className="choice-chevron">
                      <AppIcon name="chevron-right" size={14} />
                    </View>
                  </View>
                </View>
              </Picker>
            </View>
          )}

          {error ? (
            <View className="message">
              <Text>{error}</Text>
              <Button onClick={() => void initialize()}>重新读取</Button>
            </View>
          ) : followUpPage && opp ? (
            <ReMobileFollowUpHistory key={opp} opportunityId={opp} revision={historyRevision} />
          ) : busy && !rowState.ready ? (
            <Text className="estate-load-hint message">正在读取…</Text>
          ) : !rows.length ? (
            <View className="message">
              <Text>
                {needsOpportunity && !opp
                  ? "选择客户后查看记录"
                  : compare && (!left || !right || left === right)
                    ? "请选择两份不同的报价"
                    : record
                      ? "未找到这条记录，或当前账号无权查看"
                      : key === "oa/expenses"
                        ? "当前没有可查看的报销审批单"
                        : prerequisite
                          ? prerequisite[3]
                          : "当前可查看范围内没有记录"}
              </Text>
              {!record && prerequisite && canOpen(prerequisite[0], prerequisite[1]) && (
                <Button onClick={() => move(prerequisite[0], prerequisite[1])}>{prerequisite[2]}</Button>
              )}
            </View>
          ) : null}

          {key === "oa/expenses" && ownExpenses.length > 0 && (
            <View className="work-row">
              <Text className="row-title">本人登记的项目直接费用</Text>
              {ownExpenses.map((d) => (
                <View key={d.id} className="expense-row">
                  <View className="row-title">
                    <Text>
                      {expenseCategoryLabel(d.expenseCategory)} · {Number(d.amount || 0).toLocaleString("zh-CN")}{" "}
                      {d.currency}
                    </Text>
                    <Text className="state">{formatField(d.approvalStatus)}</Text>
                  </View>
                  <Text>
                    {d.description} · {d.expenseDate}
                  </Text>
                </View>
              ))}
            </View>
          )}

          {rows.map((row, i) => (
            <View key={row.id ?? i} className="work-row">
              <View className="row-title">
                <Text>{rowTitle(row, label)}</Text>
                {rowStatus(row) ? <Text className="state">{formatField(rowStatus(row))}</Text> : null}
              </View>
              {rowFields(row)
                .filter((f) => f.value !== rowTitle(row, label))
                .map((entry) => (
                  <View key={entry.key} className="field">
                    <Text className="field-k">{entry.label}</Text>
                    <Text className="field-v">{entry.value}</Text>
                  </View>
                ))}
              {key === "visits/invitations" && row.status === "PENDING" && row.canRespond && hasReAction("visit") && (
                <ReInvitationReply key={row.id} invitationId={row.id} onSaved={saved} />
              )}
              {key === "contracts/changes" && hasReAction("trade") && (
                <ReMobileOrderChange order={row} onSaved={saved} />
              )}
              <View className="buttons">
                {row.sourceReceiptId && canOpen("funds", "receipts") && (
                  <Button onClick={() => move("funds", "receipts", row.sourceReceiptId)}>查看原收款凭证</Button>
                )}
                {row.orderId && canOpen("contracts", "orders") && (
                  <Button onClick={() => move("contracts", "orders", row.orderId)}>查看来源成交单</Button>
                )}
                {(row.sourceLedgerId || row.originalLedgerId) && canOpen("commissions", "payments") && (
                  <Button
                    onClick={() => move("commissions", "payments", row.sourceLedgerId || row.originalLedgerId)}
                  >
                    查看原佣金明细
                  </Button>
                )}
                {actions(row).map((a) => (
                  <Button key={a.label} disabled={busy} onClick={() => act(a, row)}>
                    {a.label}
                  </Button>
                ))}
                {row.opportunityId && canOpen("customers", "opportunities") && (
                  <Button onClick={() => move("customers", "opportunities", row.opportunityId)}>查看客户</Button>
                )}
              </View>
            </View>
          ))}

          {more && (
            <Button disabled={busy} onClick={() => void readPage(pageNo + 1)}>
              加载更多
            </Button>
          )}
        </>
      )}

      {!permitted && error && (
        <View className="message">
          <Text>{error}</Text>
          <Button onClick={() => void initialize()}>重新读取</Button>
        </View>
      )}
    </View>
  );
}
