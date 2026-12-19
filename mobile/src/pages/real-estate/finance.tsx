import { useCallback, useMemo, useRef, useState } from "react";
import Taro, { useLoad } from "@tarojs/taro";
import { Button, Text, Textarea, View } from "@tarojs/components";
import ReAccessNotice from "@/components/real-estate/ReAccessNotice";
import ReMobileNav from "@/components/real-estate/ReMobileNav";
import ReMobileWorkForm from "@/components/real-estate/ReMobileWorkForm";
import {
  apiApproveReDirectExpense,
  apiCreateReCommissionDispute,
  apiListReCommissionDisputes,
  apiListReCommissionLedgers,
  apiListReDirectExpenses,
  apiListRePersonalDeficits,
  apiResolveReCommissionDispute
} from "@/services/real-estate";
import { currentReUser, hasReAction, loadReDirectory, mobileWorkUrl } from "@/utils/re-navigation";
import { useEstatePageAccess } from "@/utils/re-page-access";
import { formatField, reGet } from "@/utils/re-queues";
import { useEstateReadState } from "@/utils/re-read-state";
import "./finance.scss";

type FinanceTab = "ledgers" | "expenses" | "disputes";

const SECTION_DEFS = [
  { key: "ledgers" as FinanceTab, label: "我的佣金", path: "commissions/mine" },
  { key: "disputes" as FinanceTab, label: "异议与欠款", path: "commissions/disputes" },
  { key: "expenses" as FinanceTab, label: "项目费用", path: "funds/expenses" }
];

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

function money(n?: number) {
  return Number(n || 0).toLocaleString("zh-CN");
}

function readInitialParams(): Record<string, string | undefined> {
  try {
    return (Taro.getCurrentInstance()?.router?.params || {}) as Record<string, string | undefined>;
  } catch {
    return {};
  }
}

export default function RealEstateFinancePage() {
  const initP = useMemo(() => readInitialParams(), []);
  const initTab = (["ledgers", "expenses", "disputes"].includes(String(initP?.tab || ""))
    ? String(initP?.tab)
    : "ledgers") as FinanceTab;
  const initRecord = Number(initP?.recordId) || undefined;

  const [tab, setTab] = useState<FinanceTab>(initTab);
  const [paths, setPaths] = useState<string[]>([]);
  const [budgets, setBudgets] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formIssue, setFormIssue] = useState("");
  const [ledgers, setLedgers] = useState<any[]>([]);
  const [disputes, setDisputes] = useState<any[]>([]);
  const [expenses, setExpenses] = useState<any[]>([]);
  const [deficits, setDeficits] = useState<any[]>([]);
  const [disputeTargetLedgerId, setDisputeTargetLedgerId] = useState(0);
  const [disputeText, setDisputeText] = useState("");
  const [loadError, setLoadError] = useState("");

  const requestedRef = useRef<FinanceTab>(initTab);
  const recordRef = useRef<number | undefined>(initRecord);
  const revisionRef = useRef(0);
  const ledgerState = useEstateReadState();

  const sections = useMemo(
    () =>
      SECTION_DEFS.filter(
        (x) => paths.includes(x.path) || (x.key === "disputes" && paths.includes("commissions/mine"))
      ),
    [paths]
  );

  const commissionTotals = useMemo(() => {
    const amounts = new Map<string, number>();
    for (const r of ledgers) {
      amounts.set(r.currency || "CNY", (amounts.get(r.currency || "CNY") || 0) + Number(r.commissionAmount));
    }
    return [...amounts].map(([c, n]) => n.toLocaleString("zh-CN") + " " + c).join(" · ") || "0 元";
  }, [ledgers]);

  const loadAll = useCallback(async () => {
    const v = ++revisionRef.current;
    const reqTab = requestedRef.current;
    const rec = recordRef.current;
    const read = ledgerState.begin(reqTab, rec);
    setLoading(true);
    setLoadError("");
    try {
      const groups = await loadReDirectory();
      if (!read.current()) return;
      const nextPaths = groups.flatMap((d) => d.pages.map((p) => `${d.key}/${p.key}`));
      setPaths(nextPaths);
      const allowedSections = SECTION_DEFS.filter(
        (x) => nextPaths.includes(x.path) || (x.key === "disputes" && nextPaths.includes("commissions/mine"))
      );
      if (!allowedSections.some((s) => s.key === reqTab)) {
        throw new Error("当前岗位没有这个台账的查看权限。");
      }
      setTab(reqTab);
      const me = Number(currentReUser()?.userId);
      if (reqTab === "ledgers") {
        const [ledger, deficit] = await Promise.all([apiListReCommissionLedgers(), apiListRePersonalDeficits()]);
        if (!read.current()) return;
        setLedgers(
          (ledger || []).filter((r: any) => Number(r.beneficiaryUserId) === me && (!rec || r.id === rec))
        );
        setDeficits((deficit || []).filter((r: any) => Number(r.beneficiaryUserId) === me));
      } else if (reqTab === "disputes") {
        const [rows, debt] = await Promise.all([apiListReCommissionDisputes(), apiListRePersonalDeficits()]);
        if (!read.current()) return;
        setDisputes((rows || []).filter((r: any) => !rec || rec === r.id));
        setDeficits(debt || []);
      } else {
        const [expense, budget] = await Promise.all([
          apiListReDirectExpenses(),
          reGet<{ rows: any[] }>("work-pages/funds/expenses", { pageNo: 1, size: 100 })
        ]);
        if (!read.current()) return;
        setExpenses((expense || []).filter((r: any) => !rec || rec === r.id));
        setBudgets(budget?.rows || []);
      }
      read.confirm();
    } catch (e: any) {
      if (read.current()) {
        ledgerState.setReady(false);
        setLoadError(e?.message || "未能读取台账，请重试");
      }
    } finally {
      if (v === revisionRef.current) setLoading(false);
    }
  }, [ledgerState]);

  useLoad((params) => {
    const k = String(params?.tab || "");
    if (["ledgers", "expenses", "disputes"].includes(k)) {
      requestedRef.current = k as FinanceTab;
    }
    recordRef.current = Number(params?.recordId) || undefined;
  });

  const { state: estateAccess, check: retryAccess } = useEstatePageAccess("finance", () => {
    void loadAll();
  });

  const activate = (key: FinanceTab) => {
    requestedRef.current = key;
    recordRef.current = undefined;
    setDisputeTargetLedgerId(0);
    void loadAll();
  };

  const openOrder = (id: number) => {
    void Taro.navigateTo({ url: mobileWorkUrl("contracts", "orders", id) });
  };

  const openDisputeSheet = (ledgerId: number) => {
    setFormIssue("");
    setDisputeTargetLedgerId(ledgerId);
    setDisputeText("");
  };

  const submitDispute = async () => {
    if (!disputeTargetLedgerId || !disputeText.trim()) {
      void Taro.showToast({ title: "请填写异议依据", icon: "none" });
      return;
    }
    if (submitting) return;
    setSubmitting(true);
    setFormIssue("");
    try {
      await apiCreateReCommissionDispute(disputeTargetLedgerId, "SPLIT_PCT_MISMATCH", disputeText.trim());
      setDisputeTargetLedgerId(0);
      void Taro.showToast({ title: "佣金异议已提交", icon: "success" });
      requestedRef.current = "disputes";
      await loadAll();
    } catch (e: any) {
      setFormIssue(e?.message || "佣金异议未提交");
    } finally {
      setSubmitting(false);
    }
  };

  const resolveDispute = async (disputeId: number, upheld: boolean) => {
    const reason = (await Taro.showModal({
      title: upheld ? "核准佣金异议" : "驳回佣金异议",
      editable: true,
      placeholderText: "填写核查依据"
    } as Taro.showModal.Option & { editable?: boolean; placeholderText?: string })) as {
      confirm?: boolean;
      content?: string;
    };
    if (!reason.confirm || !reason.content?.trim()) return;
    let delta = 0;
    if (upheld && hasReAction("commission_adjust")) {
      const entry = (await Taro.showModal({
        title: "调账金额（元）",
        editable: true,
        placeholderText: "增加为正，扣回为负"
      } as Taro.showModal.Option & { editable?: boolean; placeholderText?: string })) as {
        confirm?: boolean;
        content?: string;
      };
      if (!entry.confirm) return;
      if (!entry.content?.trim() || !/^-?\d+(\.\d{1,2})?$/.test(entry.content.trim())) {
        void Taro.showToast({ title: "请输入有效金额", icon: "none" });
        return;
      }
      delta = Number(entry.content);
    }
    try {
      await apiResolveReCommissionDispute(disputeId, upheld, reason.content.trim(), delta);
      void Taro.showToast({ title: "异议处理完成", icon: "success" });
      await loadAll();
    } catch (e: any) {
      void Taro.showToast({ title: e?.message || "异议处理失败", icon: "none" });
    }
  };

  const approveExpense = async (expenseId: number, approved: boolean) => {
    try {
      await apiApproveReDirectExpense(expenseId, approved);
      void Taro.showToast({ title: approved ? "已核准费用" : "已驳回费用", icon: "success" });
      await loadAll();
    } catch (e: any) {
      void Taro.showToast({ title: e?.message || "费用处理失败", icon: "none" });
    }
  };

  if (estateAccess !== "allowed") {
    return <ReAccessNotice state={estateAccess} onRetry={() => void retryAccess()} />;
  }

  return (
    <View className="estate-page re-mobile-page re-finance-page">
      <ReMobileNav active="finance" title="业绩与财务" />

      <View className="re-tabs">
        {sections.map((s) => (
          <Button
            key={s.key}
            className={`re-tab ${tab === s.key ? "active" : ""}`}
            onClick={() => activate(s.key)}
          >
            {s.label}
          </Button>
        ))}
      </View>

      {loading && !ledgerState.ready && <Text className="estate-load-hint re-meta">正在读取台账…</Text>}
      {loadError ? (
        <View className="re-empty">
          <Text className="re-meta">{loadError}</Text>
          <Button className="re-btn re-secondary" onClick={() => void loadAll()}>
            重新加载
          </Button>
        </View>
      ) : null}

      {!loadError && ledgerState.ready && tab === "ledgers" && (
        <>
          <View className="re-kpi-card">
            <Text className="re-meta">累计佣金净额 · 个人退佣欠款 {deficits.length} 笔</Text>
            <Text className="re-kpi-val">{commissionTotals}</Text>
          </View>
          <View>
            {!ledgers.length && <View className="re-empty">本人的交易尚未生成佣金明细。</View>}
            {ledgers.map((l) => (
              <View key={l.id} className="re-card">
                <View className="re-card-top">
                  <Text className="re-title">
                    明细 #{l.id} · 成交单 #{l.orderId}
                  </Text>
                  <Text className="re-badge">{formatField(l.settlementStatus)}</Text>
                </View>
                <Text className="re-meta">
                  {formatField(l.contributionRole)} · {Number(l.commissionAmount || 0).toLocaleString("zh-CN")}{" "}
                  {l.currency} · 账期 {l.settlementMonth}
                </Text>
                {l.orderId && paths.includes("contracts/orders") && (
                  <Button className="re-btn re-secondary" onClick={() => openOrder(l.orderId)}>
                    查看来源成交单
                  </Button>
                )}
                {hasReAction("commission_self") && (
                  <Button className="re-btn re-secondary" onClick={() => openDisputeSheet(l.id)}>
                    针对本笔明细提出异议
                  </Button>
                )}
              </View>
            ))}
          </View>
        </>
      )}

      {!loadError && ledgerState.ready && tab === "disputes" && (
        <>
          <View>
            {hasReAction("commission_self") && (
              <Button className="re-btn re-primary re-dispute-cta" onClick={() => activate("ledgers")}>
                从本人佣金明细发起异议
              </Button>
            )}
            {!disputes.length && <View className="re-empty">当前没有可查看的佣金异议。</View>}
            {disputes.map((d) => (
              <View key={d.id} className="re-card">
                <View className="re-card-top">
                  <Text className="re-title">
                    异议 #{d.id} · 原明细 #{d.ledgerId}
                  </Text>
                  <Text className="re-badge">{formatField(d.disputeStatus)}</Text>
                </View>
                <Text className="re-meta">{d.detailText}</Text>
                {d.financeReply ? <Text className="re-meta">复核意见　{d.financeReply}</Text> : null}
                {hasReAction("commission_review") &&
                  d.disputeStatus === "OPEN" &&
                  d.appellantUserId !== currentReUser()?.userId && (
                    <View className="re-actions">
                      <Button className="re-btn re-primary" onClick={() => void resolveDispute(d.id, true)}>
                        核准支持
                      </Button>
                      <Button className="re-btn re-secondary" onClick={() => void resolveDispute(d.id, false)}>
                        驳回
                      </Button>
                    </View>
                  )}
              </View>
            ))}
          </View>
          {deficits.length > 0 && (
            <View className="re-card">
              <Text className="re-title">待抵扣欠款</Text>
              {deficits.map((d) => (
                <Text key={d.id} className="re-meta">
                  {d.settlementMonth} · 成交 #{d.orderId} · 待抵扣 {money(d.remainingDeficitAmount)} 元 · {d.triggerReason}
                </Text>
              ))}
            </View>
          )}
        </>
      )}

      {!loadError && ledgerState.ready && tab === "expenses" && (
        <View>
          <ReMobileWorkForm pageKey="funds/expenses" directoryPaths={paths} onSaved={() => void loadAll()} />
          {budgets.length > 0 && (
            <View className="re-card">
              <Text className="re-title">项目费用预算</Text>
              {budgets.map((b) => (
                <Text key={b.id} className="re-meta">
                  {b.project} · {b.period}　预算 {money(b.budget)} {b.currency}　余额 {money(b.remaining)}
                </Text>
              ))}
            </View>
          )}
          {!expenses.length && <View className="re-empty">目前没有已登记的项目直接费用。</View>}
          {expenses.map((e) => (
            <View key={e.id} className="re-card">
              <View className="re-card-top">
                <Text className="re-title">
                  {expenseCategoryLabel(e.expenseCategory)} · ¥{money(e.amount)}
                </Text>
                <Text className="re-badge">{formatField(e.approvalStatus)}</Text>
              </View>
              <Text className="re-meta">{e.description}</Text>
              {hasReAction("cash_review") &&
                e.approvalStatus === "PENDING" &&
                e.applicantUserId !== currentReUser()?.userId && (
                  <View className="re-actions">
                    <Button className="re-btn re-primary" onClick={() => void approveExpense(e.id, true)}>
                      核准
                    </Button>
                    <Button className="re-btn re-secondary" onClick={() => void approveExpense(e.id, false)}>
                      驳回
                    </Button>
                  </View>
                )}
            </View>
          ))}
        </View>
      )}

      {disputeTargetLedgerId > 0 && (
        <View className="re-sheet-mask" onClick={() => setDisputeTargetLedgerId(0)}>
          <View className="re-sheet-body" onClick={(e) => e.stopPropagation()}>
            <Text className="re-title" style={{ display: "block", marginBottom: "10px" }}>
              提交明细 #{disputeTargetLedgerId} 异议
            </Text>
            <Textarea
              value={disputeText}
              className="re-textarea"
              placeholder="请写明带看凭证或应分配比例"
              onInput={(e) => setDisputeText(e.detail.value)}
            />
            {formIssue ? <Text className="re-error-text">{formIssue}</Text> : null}
            <View className="re-actions">
              <Button className="re-btn re-secondary" onClick={() => setDisputeTargetLedgerId(0)}>
                取消
              </Button>
              <Button className="re-btn re-primary" disabled={submitting} onClick={() => void submitDispute()}>
                确认提交
              </Button>
            </View>
          </View>
        </View>
      )}
    </View>
  );
}
