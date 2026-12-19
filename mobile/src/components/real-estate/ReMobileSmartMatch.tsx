import { useCallback, useEffect, useMemo, useState } from "react";
import Taro from "@tarojs/taro";
import { Button, Input, Picker, Text, View } from "@tarojs/components";
import {
  calculateFullPurchasePlan,
  defaultDeedTaxRatePct,
  type LoanType,
  type RepaymentMethod
} from "../../../../shared/real-estate/purchase-cost";
import { reGet, rePost } from "@/utils/re-queues";
import { request } from "@/services/request";
import { hasReAction } from "@/utils/re-navigation";
import { AppIcon } from "@/components/AppIcon";
import "./mobile-extra-b.scss";

export interface ReMobileSmartMatchProps {
  mode: "needs" | "compare" | "waitlist";
}

const PREF_CATS = ["LAYOUT", "LOCATION", "AREA_FLOOR", "SCHOOL_FACILITY", "DELIVERY_DECO", "COMMUTE_PARKING"];
const PREF_CAT_LABELS = ["户型/居室", "区域/板块", "面积/楼层", "学区/配套", "交付/装修", "通勤/车位"];
const LOAN_TYPES: LoanType[] = ["COMMERCIAL", "PROVIDENT", "MIXED"];
const LOAN_LABELS = ["纯商贷", "纯公积金", "组合贷"];
const REPAY_TYPES: RepaymentMethod[] = ["EQUAL_INSTALLMENT", "EQUAL_PRINCIPAL"];
const REPAY_LABELS = ["等额本息", "等额本金"];
const CERTAINTY_CODES: Array<"CONFIRMED" | "ESTIMATED" | "UNKNOWN"> = ["CONFIRMED", "ESTIMATED", "UNKNOWN"];
const CERTAINTY_LABELS = ["合同确定", "客户预计", "暂未确定"];

function certaintyText(code?: string) {
  return CERTAINTY_LABELS[CERTAINTY_CODES.indexOf((code as any) || "ESTIMATED")] || "客户预计";
}

function fmtMoney(v?: number) {
  if (v == null || !Number.isFinite(v)) return "-";
  return "¥" + Math.round(v).toLocaleString("zh-CN");
}

export function ReMobileSmartMatch({ mode }: ReMobileSmartMatchProps) {
  const [, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [opportunities, setOpportunities] = useState<any[]>([]);
  const [selectedOppId, setSelectedOppId] = useState<number | undefined>(undefined);

  const [detail, setDetail] = useState<any>(null);
  const [situation, setSituation] = useState<any>(null);
  const [hardForm, setHardForm] = useState({ title: "", budgetMin: "", budgetMax: "", nextAction: "" });
  const [prefForm, setPrefForm] = useState({ category: "LAYOUT", priority: "HARD", content: "" });

  const [compareTab, setCompareTab] = useState<"units" | "quotes">("units");
  const [matchedUnits, setMatchedUnits] = useState<any[]>([]);
  const [pickedUnitIds, setPickedUnitIds] = useState<number[]>([]);
  const [quotes, setQuotes] = useState<any[]>([]);
  const [quoteA, setQuoteA] = useState<number | undefined>(undefined);
  const [quoteB, setQuoteB] = useState<number | undefined>(undefined);
  const [quoteDiff, setQuoteDiff] = useState<any>(null);

  const [calc, setCalc] = useState({
    loanType: "COMMERCIAL" as LoanType,
    repaymentMethod: "EQUAL_INSTALLMENT" as RepaymentMethod,
    downPct: "30",
    years: "30",
    commRate: "3.35",
    provRate: "2.85",
    provAmount: "600000",
    firstHome: true,
    maintPerSqm: "100"
  });

  const [planTab, setPlanTab] = useState<"REPLACEMENT" | "WAITLIST">("REPLACEMENT");
  const [plans, setPlans] = useState<any[]>([]);
  const [holds, setHolds] = useState<any[]>([]);
  const [showCreatePlan, setShowCreatePlan] = useState(false);
  const [planForm, setPlanForm] = useState({
    kind: "REPLACEMENT" as "REPLACEMENT" | "WAITLIST",
    title: "",
    dueDate: new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10),
    certainty: "ESTIMATED" as "CONFIRMED" | "ESTIMATED" | "UNKNOWN",
    fundsDate: "",
    holdRequestId: undefined as number | undefined,
    evidence: ""
  });

  const selectedOppLabel = useMemo(() => {
    const o = opportunities.find((x) => x.id === selectedOppId);
    return o ? `${o.title} (${o.opportunityCode})` : "点击选择客户";
  }, [opportunities, selectedOppId]);

  const comparedUnits = useMemo(
    () =>
      pickedUnitIds.length > 0
        ? matchedUnits.filter((c) => pickedUnitIds.includes(c.unit.id))
        : matchedUnits.slice(0, 2),
    [matchedUnits, pickedUnitIds]
  );

  const replacementRows = useMemo(() => plans.filter((r) => r.kind === "REPLACEMENT"), [plans]);
  const waitlistRows = useMemo(() => plans.filter((r) => r.kind === "WAITLIST"), [plans]);

  const planFor = (item: any) => {
    const price = Number(item?.unit?.totalPrice || 0);
    const area = Number(item?.unit?.areaSqm || 0);
    return calculateFullPurchasePlan({
      totalPrice: price,
      areaSqm: area,
      downPaymentPercent: Number(calc.downPct) || 30,
      years: Math.max(1, Math.round(Number(calc.years) || 30)),
      loanType: calc.loanType,
      repaymentMethod: calc.repaymentMethod,
      commercialRatePct: Number(calc.commRate) || 3.35,
      providentRatePct: Number(calc.provRate) || 2.85,
      providentLoanAmount: Number(calc.provAmount) || 0,
      deedTaxRatePct: defaultDeedTaxRatePct(area, calc.firstHome),
      maintenanceFundPerSqm: Number(calc.maintPerSqm) || 0,
      miscFees: 500
    });
  };

  const refreshActiveMode = useCallback(
    async (oppIdOverride?: number) => {
      const oppId = oppIdOverride ?? selectedOppId;
      setError("");
      if (mode === "waitlist") {
        const res = await reGet<{ rows: any[] }>("work-pages/matching/waitlist", { pageNo: 1, size: 100 });
        setPlans(res?.rows || []);
        if (oppId) {
          setHolds(await reGet<any[]>("home-plans/holds", { opportunityId: oppId }).catch(() => []));
        }
        return;
      }
      if (!oppId) return;
      if (mode === "needs") {
        const [d, sit] = await Promise.all([
          reGet<any>(`opportunities/${oppId}`),
          reGet<any>(`opportunities/${oppId}/purchase-situation`).catch(() => null)
        ]);
        setDetail(d);
        setSituation(sit);
        setHardForm({
          title: d?.title || "",
          budgetMin: d?.budgetMin != null ? String(d.budgetMin) : "",
          budgetMax: d?.budgetMax != null ? String(d.budgetMax) : "",
          nextAction: d?.nextAction || ""
        });
      } else if (mode === "compare") {
        const [matchRes, qList] = await Promise.all([
          rePost<any>("ai/match-units", { opportunityId: oppId, limit: 8 }).catch(() => ({ candidates: [] })),
          reGet<any[]>("quotes", { opportunityId: oppId }).catch(() => [])
        ]);
        const cands = matchRes?.candidates || [];
        setMatchedUnits(cands);
        setPickedUnitIds(cands.slice(0, 2).map((x: any) => x.unit.id));
        setQuotes(qList || []);
        if (qList && qList.length >= 2) {
          setQuoteA(qList[0].id);
          setQuoteB(qList[1].id);
          setQuoteDiff(
            await reGet<any>("quotes/compare", { quoteIdA: qList[0].id, quoteIdB: qList[1].id }).catch(() => null)
          );
        } else {
          setQuoteDiff(null);
        }
      }
    },
    [mode, selectedOppId]
  );

  const init = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const opps = await reGet<any[]>("opportunities", { page: 1, size: 100 });
      setOpportunities(opps || []);
      const firstId = selectedOppId || opps?.[0]?.id;
      if (!selectedOppId && firstId) setSelectedOppId(firstId);
      await refreshActiveMode(firstId);
    } catch (e: any) {
      setError(e?.message || "加载失败，请重试");
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  useEffect(() => {
    void init();
  }, [init]);

  const togglePickUnit = (id: number) => {
    if (pickedUnitIds.includes(id)) {
      setPickedUnitIds((p) => p.filter((x) => x !== id));
    } else if (pickedUnitIds.length < 4) {
      setPickedUnitIds((p) => [...p, id]);
    } else {
      void Taro.showToast({ title: "最多同时对比 4 套房源", icon: "none" });
    }
  };

  const saveNeeds = async () => {
    if (!detail || !hardForm.title.trim()) {
      void Taro.showToast({ title: "请填写购房计划标题", icon: "none" });
      return;
    }
    try {
      await request({
        url: `/api/real-estate/opportunities/${detail.id}`,
        method: "PUT",
        data: {
          title: hardForm.title.trim(),
          budgetMin: hardForm.budgetMin ? Number(hardForm.budgetMin) : undefined,
          budgetMax: hardForm.budgetMax ? Number(hardForm.budgetMax) : undefined,
          nextAction: hardForm.nextAction.trim() || undefined,
          expectedVersion: detail.version
        }
      });
      await rePost(`opportunities/${detail.id}/auto-recommend`, {}, { triggerSource: "MOBILE_NEEDS" }).catch(() => undefined);
      void Taro.showToast({ title: "硬条件已保存并重算", icon: "success" });
      await refreshActiveMode();
    } catch (e: any) {
      void Taro.showToast({ title: e?.message || "保存失败", icon: "none" });
    }
  };

  const addPref = async () => {
    if (!detail || !prefForm.content.trim()) {
      void Taro.showToast({ title: "请填写购房诉求", icon: "none" });
      return;
    }
    try {
      await rePost(`opportunities/${detail.id}/preferences`, {
        isJointRequirement: true,
        category: prefForm.category,
        requirementLevel: prefForm.priority === "HARD" ? "REQUIRED" : "PREFERRED",
        content: prefForm.content.trim()
      });
      setPrefForm((p) => ({ ...p, content: "" }));
      void Taro.showToast({ title: "诉求已添加", icon: "success" });
      await refreshActiveMode();
    } catch (e: any) {
      void Taro.showToast({ title: e?.message || "添加失败", icon: "none" });
    }
  };

  const runQuoteCompare = async () => {
    if (!quoteA || !quoteB || quoteA === quoteB) {
      void Taro.showToast({ title: "请选择两份不同的报价方案", icon: "none" });
      return;
    }
    setQuoteDiff(await reGet<any>("quotes/compare", { quoteIdA: quoteA, quoteIdB: quoteB }));
  };

  const submitHomePlan = async () => {
    if (!selectedOppId || !planForm.title.trim() || !planForm.dueDate) {
      void Taro.showToast({ title: "请选择客户并填写计划名称和节点日期", icon: "none" });
      return;
    }
    if (
      planForm.kind === "REPLACEMENT" &&
      planForm.certainty !== "UNKNOWN" &&
      (!planForm.fundsDate || !planForm.evidence.trim())
    ) {
      void Taro.showToast({ title: "请填写旧房款到账日期与依据", icon: "none" });
      return;
    }
    try {
      await rePost("home-plans", {
        opportunityId: selectedOppId,
        kind: planForm.kind,
        title: planForm.title.trim(),
        dueDate: planForm.dueDate,
        fundsDateCertainty: planForm.certainty,
        oldHomeFundsDate:
          planForm.kind === "REPLACEMENT" && planForm.certainty !== "UNKNOWN" ? planForm.fundsDate : undefined,
        holdRequestId: planForm.holdRequestId,
        timelineEvidence: planForm.evidence.trim() || undefined
      });
      setShowCreatePlan(false);
      setPlanForm((p) => ({ ...p, title: "", evidence: "" }));
      void Taro.showToast({ title: "计划已登记", icon: "success" });
      await refreshActiveMode();
    } catch (e: any) {
      void Taro.showToast({ title: e?.message || "登记失败", icon: "none" });
    }
  };

  const closePlan = async (row: any, result: "COMPLETED" | "WITHDRAWN") => {
    const modal = (await Taro.showModal({
      title: result === "COMPLETED" ? "标记计划已完成" : "撤回计划",
      editable: true,
      placeholderText: "填写办理说明"
    } as Taro.showModal.Option & { editable?: boolean; placeholderText?: string })) as {
      confirm: boolean;
      content?: string;
    };
    if (!modal.confirm || !modal.content?.trim()) return;
    await rePost(`home-plans/${row.id}/close`, { note: modal.content.trim() }, { result });
    void Taro.showToast({ title: "已更新", icon: "success" });
    await refreshActiveMode();
  };

  const lockFromWaitlist = async (row: any) => {
    if (!row.targetUnitId) return;
    await rePost("holds", { unitId: row.targetUnitId, opportunityId: row.opportunityId });
    void Taro.showToast({ title: "已发起锁房申请", icon: "success" });
    await refreshActiveMode();
  };

  return (
    <View className="sm-wrap">
      {error && (
        <View className="sm-card sm-error">
          <Text>{error}</Text>
          <Button size="mini" onClick={() => void init()}>
            重新读取
          </Button>
        </View>
      )}

      <Picker
        mode="selector"
        range={opportunities}
        rangeKey="title"
        value={Math.max(0, opportunities.findIndex((o) => o.id === selectedOppId))}
        onChange={(e) => {
          const item = opportunities[Number(e.detail.value)];
          if (item) {
            setSelectedOppId(item.id);
            void refreshActiveMode(item.id);
          }
        }}
      >
        <View className="sm-picker">
          <Text className="sm-picker-label">当前客户</Text>
          <View className="sm-picker-val-wrap">
            <Text className={`sm-picker-val${selectedOppId ? "" : " placeholder"}`}>{selectedOppLabel}</Text>
            <View className="sm-picker-chevron">
              <AppIcon name="chevron-right" size={14} />
            </View>
          </View>
        </View>
      </Picker>

      {mode === "needs" && detail && (
        <>
          <View className="sm-card">
            <Text className="sm-title">全家硬性条件（保存后自动重算推荐）</Text>
            <Input
              value={hardForm.title}
              onInput={(e) => setHardForm((p) => ({ ...p, title: e.detail.value }))}
              className="sm-input"
              placeholder="购房计划标题"
            />
            <View className="sm-row">
              <Input
                value={hardForm.budgetMin}
                onInput={(e) => setHardForm((p) => ({ ...p, budgetMin: e.detail.value }))}
                type="digit"
                className="sm-input"
                placeholder="预算下限(元)"
              />
              <Input
                value={hardForm.budgetMax}
                onInput={(e) => setHardForm((p) => ({ ...p, budgetMax: e.detail.value }))}
                type="digit"
                className="sm-input"
                placeholder="预算上限(元)"
              />
            </View>
            <Input
              value={hardForm.nextAction}
              onInput={(e) => setHardForm((p) => ({ ...p, nextAction: e.detail.value }))}
              className="sm-input"
              placeholder="下一步跟进安排"
            />
            <Button className="sm-btn-primary" onClick={() => void saveNeeds()}>
              保存硬条件并重算推荐
            </Button>
          </View>

          <View className="sm-card">
            <Text className="sm-title">新增家庭成员诉求</Text>
            <View className="sm-row">
              <Picker
                mode="selector"
                range={PREF_CAT_LABELS}
                value={Math.max(0, PREF_CATS.indexOf(prefForm.category))}
                onChange={(e) => setPrefForm((p) => ({ ...p, category: PREF_CATS[Number(e.detail.value)] }))}
              >
                <View className="sm-picker-mini">
                  <Text className="sm-picker-val">{PREF_CAT_LABELS[PREF_CATS.indexOf(prefForm.category)]}</Text>
                  <View className="sm-picker-chevron">
                    <AppIcon name="chevron-right" size={14} />
                  </View>
                </View>
              </Picker>
              <Picker
                mode="selector"
                range={["硬性必需", "优先偏好"]}
                value={prefForm.priority === "HARD" ? 0 : 1}
                onChange={(e) =>
                  setPrefForm((p) => ({ ...p, priority: Number(e.detail.value) === 0 ? "HARD" : "SOFT" }))
                }
              >
                <View className="sm-picker-mini">
                  <Text className="sm-picker-val">{prefForm.priority === "HARD" ? "硬性必需" : "优先偏好"}</Text>
                  <View className="sm-picker-chevron">
                    <AppIcon name="chevron-right" size={14} />
                  </View>
                </View>
              </Picker>
            </View>
            <Input
              value={prefForm.content}
              onInput={(e) => setPrefForm((p) => ({ ...p, content: e.detail.value }))}
              className="sm-input"
              placeholder="如：必须三房、南北通透、父母要低楼层"
            />
            <Button className="sm-btn-secondary" onClick={() => void addPref()}>
              添加诉求
            </Button>

            {(detail.preferences || []).map((p: any) => (
              <View key={p.id} className="sm-pref-item">
                <Text className={`sm-tag${p.priority === "HARD" ? " sm-tag-red" : ""}`}>
                  {p.priority === "HARD" ? "硬性" : "偏好"}
                </Text>
                <Text className="sm-pref-text">{p.content}</Text>
              </View>
            ))}
          </View>

          {situation?.nextVerificationItems?.length > 0 && (
            <View className="sm-card">
              <Text className="sm-title">待补问与家庭分歧提示</Text>
              {situation.nextVerificationItems.map((q: string) => (
                <Text key={q} className="sm-meta">
                  • {q}
                </Text>
              ))}
            </View>
          )}
        </>
      )}

      {mode === "compare" && (
        <>
          <View className="sm-tabs">
            <Button
              className={`sm-tab${compareTab === "units" ? " active" : ""}`}
              onClick={() => setCompareTab("units")}
            >
              房源对比与月供
            </Button>
            <Button
              className={`sm-tab${compareTab === "quotes" ? " active" : ""}`}
              onClick={() => setCompareTab("quotes")}
            >
              优惠方案对比
            </Button>
          </View>

          {compareTab === "units" ? (
            <>
              <View className="sm-card">
                <Text className="sm-title">测算参数（商贷 / 公积金 / 组合贷）</Text>
                <View className="sm-row">
                  <Picker
                    mode="selector"
                    range={LOAN_LABELS}
                    value={Math.max(0, LOAN_TYPES.indexOf(calc.loanType))}
                    onChange={(e) => setCalc((p) => ({ ...p, loanType: LOAN_TYPES[Number(e.detail.value)] }))}
                  >
                    <View className="sm-picker-mini">
                      <Text className="sm-picker-val">{LOAN_LABELS[LOAN_TYPES.indexOf(calc.loanType)]}</Text>
                      <View className="sm-picker-chevron">
                        <AppIcon name="chevron-right" size={14} />
                      </View>
                    </View>
                  </Picker>
                  <Picker
                    mode="selector"
                    range={REPAY_LABELS}
                    value={Math.max(0, REPAY_TYPES.indexOf(calc.repaymentMethod))}
                    onChange={(e) =>
                      setCalc((p) => ({ ...p, repaymentMethod: REPAY_TYPES[Number(e.detail.value)] }))
                    }
                  >
                    <View className="sm-picker-mini">
                      <Text className="sm-picker-val">
                        {REPAY_LABELS[REPAY_TYPES.indexOf(calc.repaymentMethod)]}
                      </Text>
                      <View className="sm-picker-chevron">
                        <AppIcon name="chevron-right" size={14} />
                      </View>
                    </View>
                  </Picker>
                  <Button size="mini" onClick={() => setCalc((p) => ({ ...p, firstHome: !p.firstHome }))}>
                    {calc.firstHome ? "首套" : "二套"}
                  </Button>
                </View>
                <View className="sm-row">
                  <Input
                    value={calc.downPct}
                    onInput={(e) => setCalc((p) => ({ ...p, downPct: e.detail.value }))}
                    type="digit"
                    className="sm-input"
                    placeholder="首付%"
                  />
                  <Input
                    value={calc.years}
                    onInput={(e) => setCalc((p) => ({ ...p, years: e.detail.value }))}
                    type="number"
                    className="sm-input"
                    placeholder="年限"
                  />
                  <Input
                    value={calc.commRate}
                    onInput={(e) => setCalc((p) => ({ ...p, commRate: e.detail.value }))}
                    type="digit"
                    className="sm-input"
                    placeholder="商贷利率%"
                  />
                </View>
                {calc.loanType === "MIXED" && (
                  <View className="sm-row">
                    <Input
                      value={calc.provAmount}
                      onInput={(e) => setCalc((p) => ({ ...p, provAmount: e.detail.value }))}
                      type="digit"
                      className="sm-input"
                      placeholder="公积金贷款额(元)"
                    />
                    <Input
                      value={calc.provRate}
                      onInput={(e) => setCalc((p) => ({ ...p, provRate: e.detail.value }))}
                      type="digit"
                      className="sm-input"
                      placeholder="公积金利率%"
                    />
                  </View>
                )}
              </View>

              {matchedUnits.length > 0 && (
                <View className="sm-card">
                  <Text className="sm-title">点选要对比的在售房源（已选 {pickedUnitIds.length} 套）</Text>
                  <View className="sm-chip-list">
                    {matchedUnits.map((item) => (
                      <Button
                        key={item.unit.id}
                        size="mini"
                        className={`sm-chip${pickedUnitIds.includes(item.unit.id) ? " active" : ""}`}
                        onClick={() => togglePickUnit(item.unit.id)}
                      >
                        {item.unit.unitLabel}
                      </Button>
                    ))}
                  </View>
                </View>
              )}

              {comparedUnits.map((item) => {
                const plan = planFor(item);
                return (
                  <View key={item.unit.id} className="sm-card">
                    <View className="sm-between">
                      <Text className="sm-title">
                        {item.projectName} · {item.unit.unitLabel}
                      </Text>
                      <Text className="sm-price">{fmtMoney(Number(item.unit.totalPrice))}</Text>
                    </View>
                    <Text className="sm-meta">
                      {item.unit.layoutText || "-"} · {item.unit.areaSqm || "-"}㎡ ·{" "}
                      {item.unit.orientation || "朝向待补"}
                    </Text>
                    {plan && (
                      <View className="sm-cost-panel">
                        <View className="sm-between">
                          <Text>预计首付</Text>
                          <Text>{fmtMoney(plan.downPayment)}</Text>
                        </View>
                        <View className="sm-between">
                          <Text>{calc.repaymentMethod === "EQUAL_INSTALLMENT" ? "参考月供" : "首月月供"}</Text>
                          <Text className="sm-price">{fmtMoney(plan.firstMonthPayment)}/月</Text>
                        </View>
                        <View className="sm-between">
                          <Text>预估税费(契税+维修基金)</Text>
                          <Text>{fmtMoney(plan.totalTaxesAndFees)}</Text>
                        </View>
                        <View className="sm-between">
                          <Text>首付+税费准备金</Text>
                          <Text className="sm-strong">{fmtMoney(plan.totalUpfrontCash)}</Text>
                        </View>
                      </View>
                    )}
                    <Text className="sm-meta">匹配原因：{item.matchReason}</Text>
                    {item.adverseFactorNotes?.length > 0 && (
                      <Text className="sm-warn">不利因素：{item.adverseFactorNotes.join("；")}</Text>
                    )}
                  </View>
                );
              })}
            </>
          ) : (
            <View className="sm-card">
              <Text className="sm-title">选择两套报价 / 优惠方案</Text>
              <Picker
                mode="selector"
                range={quotes}
                rangeKey="unitLabel"
                value={Math.max(0, quotes.findIndex((q) => q.id === quoteA))}
                onChange={(e) => setQuoteA(quotes[Number(e.detail.value)]?.id)}
              >
                <View className="sm-picker">
                  <Text className="sm-picker-label">方案 A</Text>
                  <View className="sm-picker-val-wrap">
                    <Text className={`sm-picker-val${quoteA ? "" : " placeholder"}`}>
                      {quoteA ? `#${quoteA}` : "请选择"}
                    </Text>
                    <View className="sm-picker-chevron">
                      <AppIcon name="chevron-right" size={14} />
                    </View>
                  </View>
                </View>
              </Picker>
              <Picker
                mode="selector"
                range={quotes}
                rangeKey="unitLabel"
                value={Math.max(0, quotes.findIndex((q) => q.id === quoteB))}
                onChange={(e) => setQuoteB(quotes[Number(e.detail.value)]?.id)}
              >
                <View className="sm-picker">
                  <Text className="sm-picker-label">方案 B</Text>
                  <View className="sm-picker-val-wrap">
                    <Text className={`sm-picker-val${quoteB ? "" : " placeholder"}`}>
                      {quoteB ? `#${quoteB}` : "请选择"}
                    </Text>
                    <View className="sm-picker-chevron">
                      <AppIcon name="chevron-right" size={14} />
                    </View>
                  </View>
                </View>
              </Picker>
              <Button className="sm-btn-primary" onClick={() => void runQuoteCompare()}>
                对比方案差额
              </Button>
              {quoteDiff && (
                <View className="sm-cost-panel" style={{ marginTop: "10px" }}>
                  <View className="sm-between">
                    <Text>方案 A 实付</Text>
                    <Text>{fmtMoney(Number(quoteDiff.quoteA?.payableTotalPrice))}</Text>
                  </View>
                  <View className="sm-between">
                    <Text>方案 B 实付</Text>
                    <Text>{fmtMoney(Number(quoteDiff.quoteB?.payableTotalPrice))}</Text>
                  </View>
                  <View className="sm-between">
                    <Text>客户实付差额</Text>
                    <Text className="sm-price">{fmtMoney(Number(quoteDiff.payableDiff))}</Text>
                  </View>
                  {hasReAction("team") && (
                    <View className="sm-between">
                      <Text>门店成本差额(经理可见)</Text>
                      <Text className="sm-warn">{fmtMoney(Number(quoteDiff.storeCostDiff || 0))}</Text>
                    </View>
                  )}
                </View>
              )}
            </View>
          )}
        </>
      )}

      {mode === "waitlist" && (
        <>
          <View className="sm-tabs">
            <Button
              className={`sm-tab${planTab === "REPLACEMENT" ? " active" : ""}`}
              onClick={() => setPlanTab("REPLACEMENT")}
            >
              置换倒排 ({replacementRows.length})
            </Button>
            <Button
              className={`sm-tab${planTab === "WAITLIST" ? " active" : ""}`}
              onClick={() => setPlanTab("WAITLIST")}
            >
              候补池 ({waitlistRows.length})
            </Button>
          </View>
          <Button
            className="sm-btn-primary"
            style={{ marginBottom: "10px" }}
            onClick={() => {
              setPlanForm((p) => ({ ...p, kind: planTab }));
              setShowCreatePlan((v) => !v);
            }}
          >
            {showCreatePlan
              ? "收起登记表单"
              : planTab === "REPLACEMENT"
                ? "+ 登记置换资金倒排"
                : "+ 登记候补（不占库存）"}
          </Button>

          {showCreatePlan && (
            <View className="sm-card">
              <Input
                value={planForm.title}
                onInput={(e) => setPlanForm((p) => ({ ...p, title: e.detail.value }))}
                className="sm-input"
                placeholder="计划名称（必填）"
              />
              <Picker
                mode="date"
                value={planForm.dueDate}
                onChange={(e) => setPlanForm((p) => ({ ...p, dueDate: String(e.detail.value) }))}
              >
                <View className="sm-picker">
                  <Text className="sm-picker-label">目标节点日期</Text>
                  <View className="sm-picker-val-wrap">
                    <Text className="sm-picker-val">{planForm.dueDate}</Text>
                    <View className="sm-picker-chevron">
                      <AppIcon name="chevron-right" size={14} />
                    </View>
                  </View>
                </View>
              </Picker>
              {planForm.kind === "REPLACEMENT" && (
                <>
                  <Picker
                    mode="selector"
                    range={CERTAINTY_LABELS}
                    value={Math.max(0, CERTAINTY_CODES.indexOf(planForm.certainty))}
                    onChange={(e) =>
                      setPlanForm((p) => ({ ...p, certainty: CERTAINTY_CODES[Number(e.detail.value)] }))
                    }
                  >
                    <View className="sm-picker">
                      <Text className="sm-picker-label">旧房款到账确定度</Text>
                      <View className="sm-picker-val-wrap">
                        <Text className="sm-picker-val">{certaintyText(planForm.certainty)}</Text>
                        <View className="sm-picker-chevron">
                          <AppIcon name="chevron-right" size={14} />
                        </View>
                      </View>
                    </View>
                  </Picker>
                  {planForm.certainty !== "UNKNOWN" && (
                    <Picker
                      mode="date"
                      value={planForm.fundsDate}
                      onChange={(e) => setPlanForm((p) => ({ ...p, fundsDate: String(e.detail.value) }))}
                    >
                      <View className="sm-picker">
                        <Text className="sm-picker-label">旧房款到账日</Text>
                        <View className="sm-picker-val-wrap">
                          <Text className={`sm-picker-val${planForm.fundsDate ? "" : " placeholder"}`}>
                            {planForm.fundsDate || "请选择"}
                          </Text>
                          <View className="sm-picker-chevron">
                            <AppIcon name="chevron-right" size={14} />
                          </View>
                        </View>
                      </View>
                    </Picker>
                  )}
                  {holds.length > 0 && (
                    <Picker
                      mode="selector"
                      range={holds}
                      rangeKey="label"
                      value={Math.max(0, holds.findIndex((h) => h.id === planForm.holdRequestId))}
                      onChange={(e) =>
                        setPlanForm((p) => ({ ...p, holdRequestId: holds[Number(e.detail.value)]?.id }))
                      }
                    >
                      <View className="sm-picker">
                        <Text className="sm-picker-label">关联锁房</Text>
                        <View className="sm-picker-val-wrap">
                          <Text className={`sm-picker-val${planForm.holdRequestId ? "" : " placeholder"}`}>
                            {holds.find((h) => h.id === planForm.holdRequestId)?.label || "可选"}
                          </Text>
                          <View className="sm-picker-chevron">
                            <AppIcon name="chevron-right" size={14} />
                          </View>
                        </View>
                      </View>
                    </Picker>
                  )}
                  <Input
                    value={planForm.evidence}
                    onInput={(e) => setPlanForm((p) => ({ ...p, evidence: e.detail.value }))}
                    className="sm-input"
                    placeholder="到账依据（如银行批贷函）"
                  />
                </>
              )}
              <Button className="sm-btn-primary" onClick={() => void submitHomePlan()}>
                确认登记
              </Button>
            </View>
          )}

          {(planTab === "REPLACEMENT" ? replacementRows : waitlistRows).map((row) => (
            <View key={row.id} className="sm-card">
              <View className="sm-between">
                <Text className="sm-title">
                  {row.opportunity} · {row.title}
                </Text>
                <Text className="sm-tag">
                  {row.status === "OPEN" ? "进行中" : row.status === "COMPLETED" ? "已完成" : "已撤回"}
                </Text>
              </View>
              {row.kind === "REPLACEMENT" ? (
                <>
                  <Text className="sm-meta">
                    旧房款：{row.fundsDate || "日期未知"}（{certaintyText(row.certainty)}） · 节点：
                    {row.deadline || row.due}
                  </Text>
                  {row.gapDays != null && row.gapDays > 0 && (
                    <Text className="sm-warn">资金时间差预警：缺口 {row.gapDays} 天</Text>
                  )}
                  {row.evidence && <Text className="sm-meta">依据：{row.evidence}</Text>}
                </>
              ) : (
                <>
                  <Text className="sm-meta">候补目标：{row.targetUnitLabel || "按条件候补"}（不占销控库存）</Text>
                  {row.targetUnitStatus === "FOR_SALE" && <Text className="sm-ok">目标房源已释出可售！</Text>}
                </>
              )}
              {row.status === "OPEN" && (
                <View className="sm-row" style={{ marginTop: "8px" }}>
                  {row.kind === "WAITLIST" && row.targetUnitId && row.targetUnitStatus === "FOR_SALE" && (
                    <Button size="mini" className="sm-btn-primary" onClick={() => void lockFromWaitlist(row)}>
                      一键转锁房
                    </Button>
                  )}
                  <Button size="mini" onClick={() => void closePlan(row, "COMPLETED")}>
                    已完成
                  </Button>
                  <Button size="mini" onClick={() => void closePlan(row, "WITHDRAWN")}>
                    撤回
                  </Button>
                </View>
              )}
            </View>
          ))}
        </>
      )}
    </View>
  );
}

export default ReMobileSmartMatch;
