import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Button,
  EmptyState,
  Input,
  SegmentedTabs,
  Select,
  StatusBadge,
  SurfaceCard
} from "@saas-basics/ui";
import {
  compareReQuotes,
  listReQuotes,
  type ReAiMatchedUnit,
  type ReQuoteRow
} from "../../api";
import { formatExactMoney } from "../../utils/re-money";
import {
  calculateFullPurchasePlan,
  defaultDeedTaxRatePct,
  type LoanType,
  type RepaymentMethod
} from "../../../../../shared/real-estate/purchase-cost";
import {
  SENTINEL_NONE,
  SectionCardHeader,
  errMsg,
  useCurrentAuth,
  useTradeGovernanceStore
} from "./_shared";

export interface MatchComparePaneProps {
  opportunityId: number;
  selectedCandidates: ReAiMatchedUnit[];
  allCandidates: ReAiMatchedUnit[];
  onGoShare?: () => void;
  onGoQuote?: (oppId: number, projectId: number, unitId: number) => void;
  onScheduleVisit?: (oppId: number, projectCode?: string, unitLabel?: string) => void;
}

export function MatchComparePane({
  opportunityId,
  selectedCandidates,
  allCandidates,
  onGoShare,
  onGoQuote,
  onScheduleVisit
}: MatchComparePaneProps) {
  const { hasPermission } = useCurrentAuth();
  const projects = useTradeGovernanceStore((s) => s.projects);
  const canSeeInternalCost = hasPermission("biz_real_estate:team") || hasPermission("biz_real_estate:manage");

  const [activeSubTab, setActiveSubTab] = useState<"units" | "benefits">("units");

  // 完整购置测算参数
  const [downPaymentPercent, setDownPaymentPercent] = useState(30);
  const [years, setYears] = useState(30);
  const [loanType, setLoanType] = useState<LoanType>("COMMERCIAL");
  const [repaymentMethod, setRepaymentMethod] = useState<RepaymentMethod>("EQUAL_INSTALLMENT");
  const [commercialRatePct, setCommercialRatePct] = useState(3.35);
  const [providentRatePct, setProvidentRatePct] = useState(2.85);
  const [providentLoanAmount, setProvidentLoanAmount] = useState(600000);
  const [firstHome, setFirstHome] = useState(true);
  const [maintenanceFundPerSqm, setMaintenanceFundPerSqm] = useState(100);
  const [miscFees] = useState(500);

  const compareUnits = useMemo(
    () => (selectedCandidates.length > 0 ? selectedCandidates : allCandidates.slice(0, 3)),
    [selectedCandidates, allCandidates]
  );

  const projectFacts = (projectId: number): Record<string, string> => {
    const proj = projects.find((p) => p.id === projectId);
    return (proj?.dossier as { facts?: Record<string, string> } | undefined)?.facts || {};
  };

  const planForUnit = (item: ReAiMatchedUnit) => {
    const area = Number(item.unit.areaSqm || 0);
    const deedTaxRatePct = defaultDeedTaxRatePct(area, firstHome);
    return calculateFullPurchasePlan({
      totalPrice: Number(item.unit.totalPrice || 0),
      areaSqm: area,
      downPaymentPercent,
      years,
      loanType,
      repaymentMethod,
      commercialRatePct,
      providentRatePct,
      providentLoanAmount,
      deedTaxRatePct,
      maintenanceFundPerSqm,
      miscFees
    });
  };

  // 优惠方案对比
  const [quotes, setQuotes] = useState<ReQuoteRow[]>([]);
  const [quoteIdA, setQuoteIdA] = useState<number | undefined>(undefined);
  const [quoteIdB, setQuoteIdB] = useState<number | undefined>(undefined);
  const [quoteComparison, setQuoteComparison] = useState<any>(null);
  const [loadingQuotes, setLoadingQuotes] = useState(false);

  const runQuoteCompare = useCallback(async (idA?: number, idB?: number) => {
    const a = idA ?? quoteIdA;
    const b = idB ?? quoteIdB;
    if (!a || !b || a === b) {
      toast.warning("请选择两份不同的报价/优惠方案进行对比");
      return;
    }
    try {
      const res = await compareReQuotes(a, b);
      setQuoteComparison(res);
    } catch (e) {
      toast.error(errMsg(e, "对比方案加载失败"));
    }
  }, [quoteIdA, quoteIdB]);

  const loadQuotes = useCallback(async () => {
    if (!opportunityId) return;
    setLoadingQuotes(true);
    try {
      const list = await listReQuotes(undefined, opportunityId);
      setQuotes(list);
      if (list.length >= 2) {
        setQuoteIdA(list[0].id);
        setQuoteIdB(list[1].id);
        const res = await compareReQuotes(list[0].id, list[1].id);
        setQuoteComparison(res);
      } else {
        setQuoteIdA(list[0]?.id);
        setQuoteIdB(undefined);
        setQuoteComparison(null);
      }
    } catch {
      setQuotes([]);
      setQuoteComparison(null);
    } finally {
      setLoadingQuotes(false);
    }
  }, [opportunityId]);

  useEffect(() => {
    void loadQuotes();
  }, [loadQuotes]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedTabs
          value={activeSubTab}
          size="sm"
          onChange={setActiveSubTab}
          options={[
            { value: "units", label: "多房源对比与月供税费测算", badge: compareUnits.length },
            { value: "benefits", label: "优惠与报价方案对比", badge: quotes.length }
          ]}
        />
      </div>

      {activeSubTab === "units" ? (
        <>
          <SurfaceCard>
            <SectionCardHeader
              title="贷款与购置税费测算参数（纯商贷 / 公积金 / 组合贷 · 等额本息 / 等额本金）"
              extra={
                <Button variant="soft" size="xs" onClick={() => onGoShare?.()}>
                  去生成家庭选房单
                </Button>
              }
            />

            <div className="flex flex-wrap items-end gap-3 text-xs">
              <div className="flex flex-col gap-1">
                <span className="text-fg-secondary">贷款方式</span>
                <Select
                  size="sm"
                  className="w-[110px]"
                  value={loanType}
                  onValueChange={(v) => setLoanType(v as LoanType)}
                  options={[
                    { value: "COMMERCIAL", label: "纯商贷" },
                    { value: "PROVIDENT", label: "纯公积金" },
                    { value: "MIXED", label: "组合贷" }
                  ]}
                />
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-fg-secondary">还款方式</span>
                <Select
                  size="sm"
                  className="w-[110px]"
                  value={repaymentMethod}
                  onValueChange={(v) => setRepaymentMethod(v as RepaymentMethod)}
                  options={[
                    { value: "EQUAL_INSTALLMENT", label: "等额本息" },
                    { value: "EQUAL_PRINCIPAL", label: "等额本金" }
                  ]}
                />
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-fg-secondary">首付(%)</span>
                <Input
                  type="number"
                  className="h-8 w-[84px] text-xs"
                  min={0}
                  max={100}
                  step={5}
                  value={downPaymentPercent}
                  onChange={(e) => setDownPaymentPercent(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
                />
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-fg-secondary">年限</span>
                <Input
                  type="number"
                  className="h-8 w-[76px] text-xs"
                  min={1}
                  max={30}
                  value={years}
                  onChange={(e) => setYears(Math.max(1, Math.min(30, Math.round(Number(e.target.value) || 1))))}
                />
              </div>

              {loanType !== "PROVIDENT" && (
                <div className="flex flex-col gap-1">
                  <span className="text-fg-secondary">商贷利率(%)</span>
                  <Input
                    type="number"
                    className="h-8 w-[92px] text-xs"
                    min={0}
                    max={20}
                    step={0.05}
                    value={commercialRatePct}
                    onChange={(e) => setCommercialRatePct(Math.max(0, Number(e.target.value) || 0))}
                  />
                </div>
              )}

              {loanType !== "COMMERCIAL" && (
                <div className="flex flex-col gap-1">
                  <span className="text-fg-secondary">公积金利率(%)</span>
                  <Input
                    type="number"
                    className="h-8 w-[96px] text-xs"
                    min={0}
                    max={15}
                    step={0.05}
                    value={providentRatePct}
                    onChange={(e) => setProvidentRatePct(Math.max(0, Number(e.target.value) || 0))}
                  />
                </div>
              )}

              {loanType === "MIXED" && (
                <div className="flex flex-col gap-1">
                  <span className="text-fg-secondary">公积金贷款额(元)</span>
                  <Input
                    type="number"
                    className="h-8 w-[124px] text-xs"
                    min={0}
                    step={50000}
                    value={providentLoanAmount}
                    onChange={(e) => setProvidentLoanAmount(Math.max(0, Number(e.target.value) || 0))}
                  />
                </div>
              )}

              <div className="flex flex-col gap-1">
                <span className="text-fg-secondary">套数</span>
                <SegmentedTabs
                  size="sm"
                  value={firstHome ? "FIRST" : "SECOND"}
                  onChange={(v) => setFirstHome(v === "FIRST")}
                  options={[
                    { value: "FIRST", label: "首套" },
                    { value: "SECOND", label: "二套" }
                  ]}
                />
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-fg-secondary">维修基金(元/㎡)</span>
                <Input
                  type="number"
                  className="h-8 w-[96px] text-xs"
                  min={0}
                  step={10}
                  value={maintenanceFundPerSqm}
                  onChange={(e) => setMaintenanceFundPerSqm(Math.max(0, Number(e.target.value) || 0))}
                />
              </div>
            </div>
            <p className="mt-2.5 text-[11px] text-fg-muted">
              提示：契税按首套/二套与 140㎡ 分界自动估算，实际税费与利率以签约当日银行及税务核定为准。
            </p>
          </SurfaceCard>

          {!compareUnits.length ? (
            <SurfaceCard>
              <EmptyState title="请先在「AI 好房推荐」中筛选或勾选 2~4 套房源" />
            </SurfaceCard>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {compareUnits.map((item) => {
                const plan = planForUnit(item);
                const facts = projectFacts(item.unit.projectId);
                return (
                  <SurfaceCard key={item.unit.id} className="flex flex-col justify-between gap-2.5">
                    <div>
                      <SectionCardHeader
                        title={`${item.projectName} · ${item.unit.unitLabel}`}
                        extra={<StatusBadge tone="primary">{formatExactMoney(item.unit.totalPrice)}</StatusBadge>}
                      />
                      <div className="mb-2.5 space-y-1 text-xs leading-relaxed text-fg-secondary">
                        <p>
                          <strong className="text-fg">户型面积：</strong>
                          {item.unit.layoutText || "-"} · {item.unit.areaSqm || "-"} ㎡ ·{" "}
                          {item.unit.orientation || "朝向待补"}
                        </p>
                        <p>
                          <strong className="text-fg">楼层与核验：</strong>
                          {item.unit.floorNo ? `${item.unit.floorNo} 层` : "-"} · 核验于{" "}
                          {String(item.unit.lastVerifiedAt || "").slice(0, 16) || "待核"}
                        </p>
                        <p>
                          <strong className="text-fg">物业 / 水电：</strong>
                          {facts.propertyFee ? `${facts.propertyFee}元/㎡·月` : "待补"} / {facts.waterTariff || "-"}水{" "}
                          {facts.electricityTariff || "-"}电
                        </p>
                      </div>

                      {plan && (
                        <div className="mb-2.5 rounded-lg border border-line-subtle bg-surface-subtle p-2.5 text-xs">
                          <div className="flex justify-between py-0.5">
                            <span className="text-fg-secondary">预计首付款</span>
                            <strong className="tabular-nums text-fg">{formatExactMoney(plan.downPayment)}</strong>
                          </div>
                          <div className="flex justify-between py-0.5">
                            <span className="text-fg-secondary">贷款总额</span>
                            <span className="tabular-nums">{formatExactMoney(plan.totalPrincipal)}</span>
                          </div>
                          <div className="flex justify-between py-0.5">
                            <span className="text-fg-secondary">
                              {repaymentMethod === "EQUAL_INSTALLMENT" ? "参考月供" : "首月月供"}
                            </span>
                            <strong className="tabular-nums text-brand-text">
                              {formatExactMoney(plan.firstMonthPayment)} / 月
                            </strong>
                          </div>
                          {repaymentMethod === "EQUAL_PRINCIPAL" && (
                            <div className="flex justify-between py-0.5">
                              <span className="text-fg-secondary">末月月供（逐月递减）</span>
                              <span className="tabular-nums">{formatExactMoney(plan.lastMonthPayment)} / 月</span>
                            </div>
                          )}
                          <div className="flex justify-between py-0.5">
                            <span className="text-fg-secondary">总利息</span>
                            <span className="tabular-nums">{formatExactMoney(plan.totalInterest)}</span>
                          </div>
                          <div className="flex justify-between py-0.5">
                            <span className="text-fg-secondary">预估契税 + 维修基金</span>
                            <span className="tabular-nums">{formatExactMoney(plan.totalTaxesAndFees)}</span>
                          </div>
                          <div className="mt-1.5 flex justify-between border-t border-dashed border-line pt-1.5 font-semibold text-fg">
                            <span>首付+税费总准备金</span>
                            <strong className="tabular-nums">{formatExactMoney(plan.totalUpfrontCash)}</strong>
                          </div>
                        </div>
                      )}

                      <div className="space-y-1 text-xs leading-relaxed text-fg-secondary">
                        <p>
                          <strong className="text-fg">匹配理由：</strong>
                          {item.matchReason}
                        </p>
                        {item.tradeOffs?.length ? (
                          <p>
                            <strong className="text-fg">权衡点：</strong>
                            {item.tradeOffs.join("；")}
                          </p>
                        ) : null}
                        {item.adverseFactorNotes?.length ? (
                          <p className="text-danger">
                            <strong>不利因素：</strong>
                            {item.adverseFactorNotes.join("；")}
                          </p>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 border-t border-dashed border-line-subtle pt-2.5">
                      <Button
                        variant="soft"
                        size="xs"
                        onClick={() =>
                          onScheduleVisit?.(
                            opportunityId,
                            projects.find((p) => p.id === item.unit.projectId)?.projectCode,
                            item.unit.unitLabel
                          )
                        }
                      >
                        约看
                      </Button>
                      <Button
                        variant="outline"
                        size="xs"
                        onClick={() => onGoQuote?.(opportunityId, item.unit.projectId, item.unit.id)}
                      >
                        发起报价
                      </Button>
                    </div>
                  </SurfaceCard>
                );
              })}
            </div>
          )}
        </>
      ) : (
        <SurfaceCard>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Select
              size="sm"
              className="w-[260px]"
              placeholder="选择方案 A"
              value={quoteIdA ? String(quoteIdA) : SENTINEL_NONE}
              onValueChange={(v) => setQuoteIdA(v === SENTINEL_NONE ? undefined : Number(v))}
              options={[
                { value: SENTINEL_NONE, label: "选择方案 A" },
                ...quotes.map((q) => ({
                  value: String(q.id),
                  label: `报价 #${q.id} · ${q.unitLabel || q.unitId} · 实付 ${formatExactMoney(q.payableTotalPrice)}`
                }))
              ]}
            />
            <Select
              size="sm"
              className="w-[260px]"
              placeholder="选择方案 B"
              value={quoteIdB ? String(quoteIdB) : SENTINEL_NONE}
              onValueChange={(v) => setQuoteIdB(v === SENTINEL_NONE ? undefined : Number(v))}
              options={[
                { value: SENTINEL_NONE, label: "选择方案 B" },
                ...quotes.map((q) => ({
                  value: String(q.id),
                  label: `报价 #${q.id} · ${q.unitLabel || q.unitId} · 实付 ${formatExactMoney(q.payableTotalPrice)}`
                }))
              ]}
            />
            <Button
              variant="primary"
              size="sm"
              loading={loadingQuotes}
              disabled={!quoteIdA || !quoteIdB}
              onClick={() => void runQuoteCompare()}
            >
              对比两套优惠方案
            </Button>
          </div>

          {!quoteComparison ? (
            <EmptyState title="该客户至少需要 2 份报价/优惠方案才可横向对比（可从房源发起报价）" />
          ) : (
            <div className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-line-subtle bg-line-subtle text-xs sm:grid-cols-2">
              <div className="bg-surface p-3">
                <div className="text-fg-muted">方案 A 客户实付</div>
                <div className="mt-1 font-semibold text-fg">{formatExactMoney(quoteComparison.quoteA?.payableTotalPrice)}</div>
              </div>
              <div className="bg-surface p-3">
                <div className="text-fg-muted">方案 B 客户实付</div>
                <div className="mt-1 font-semibold text-fg">{formatExactMoney(quoteComparison.quoteB?.payableTotalPrice)}</div>
              </div>
              <div className="bg-surface p-3">
                <div className="text-fg-muted">方案 A 优惠 / 权益</div>
                <div className="mt-1 text-fg">
                  {quoteComparison.quoteA?.benefitsJson || `直减 ${formatExactMoney(quoteComparison.quoteA?.discountAmount)}`}
                </div>
              </div>
              <div className="bg-surface p-3">
                <div className="text-fg-muted">方案 B 优惠 / 权益</div>
                <div className="mt-1 text-fg">
                  {quoteComparison.quoteB?.benefitsJson || `直减 ${formatExactMoney(quoteComparison.quoteB?.discountAmount)}`}
                </div>
              </div>
              <div className="bg-surface p-3 sm:col-span-2">
                <div className="text-fg-muted">客户实付差额</div>
                <div className="mt-1">
                  <StatusBadge tone="warning">{formatExactMoney(quoteComparison.payableDiff)}</StatusBadge>
                </div>
              </div>
              {canSeeInternalCost && (
                <>
                  <div className="bg-surface p-3">
                    <div className="text-fg-muted">方案 A 门店承担 / 成本（经理可见）</div>
                    <div className="mt-1 text-fg">
                      {quoteComparison.quoteA?.costBearer || "-"} ·{" "}
                      {formatExactMoney(quoteComparison.quoteA?.storeSubsidyCost || 0)}
                    </div>
                  </div>
                  <div className="bg-surface p-3">
                    <div className="text-fg-muted">方案 B 门店承担 / 成本（经理可见）</div>
                    <div className="mt-1 text-fg">
                      {quoteComparison.quoteB?.costBearer || "-"} ·{" "}
                      {formatExactMoney(quoteComparison.quoteB?.storeSubsidyCost || 0)}
                    </div>
                  </div>
                  <div className="bg-surface p-3 sm:col-span-2">
                    <div className="text-fg-muted">门店成本差额（经理可见）</div>
                    <div className="mt-1">
                      <StatusBadge tone="danger">{formatExactMoney(quoteComparison.storeCostDiff || 0)}</StatusBadge>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </SurfaceCard>
      )}
    </div>
  );
}
