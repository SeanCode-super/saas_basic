import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  approveReOrphanDeal,
  claimReOrphanDeal,
  importReOrphanDeal,
  listReLotteryChips,
  listReOrphanDeals,
  publishReLotteryBatch,
  registerReLotteryChip,
  selectReLotteryUnit
} from "../../api";
import { formatExactMoney } from "../../utils/re-money";
import { ReMoneyInput } from "./ReMoneyInput";
import { ReTradeRoomSelect } from "./ReTradeRoomSelect";
import { ReTradeSourceSelect } from "./ReTradeSourceSelect";
import {
  DataTableShell,
  ReTablePager,
  SENTINEL_ALL,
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

const SELECTION_STATUS_LABELS: Record<string, string> = {
  REGISTERED: "排队中",
  CALLED: "轮到选房",
  SELECTED: "已选房",
  SKIPPED: "已过号"
};

const CLAIM_STATUS_LABELS: Record<string, string> = {
  UNCLAIMED: "待认领",
  CLAIM_PENDING: "待核准",
  APPROVED: "已核准",
  REJECTED: "已退回，可重新认领"
};

export interface OpeningSectionProps {
  onGoTrade?: () => void;
  onOpenCustomer?: (oppId: number) => void;
}

export function OpeningSection({ onGoTrade, onOpenCustomer }: OpeningSectionProps = {}) {
  const { hasPermission } = useCurrentAuth();
  const opportunities = useTradeGovernanceStore((s) => s.opportunities);
  const storeSelectedProjectId = useTradeGovernanceStore((s) => s.selectedProjectId);
  const storeSelectedOpportunityId = useTradeGovernanceStore((s) => s.selectedOpportunityId);
  const ensureProjects = useTradeGovernanceStore((s) => s.ensureProjects);
  const ensureOpportunities = useTradeGovernanceStore((s) => s.ensureOpportunities);

  const canLottery = hasPermission("biz_real_estate:lottery");
  const canTrade = hasPermission("biz_real_estate:trade");
  const canEditUnit = hasPermission("biz_real_estate:unit");
  const canManage = hasPermission("biz_real_estate:team");

  const { searchParams, page, handle, pageLabel, recordId } = useReWorkPage();
  const { go, allowed, origin, back } = useReTradeNavigation();

  const showLottery = !handle || page !== "claims";
  const showClaims = !handle || page === "claims";
  const [activeTab, setActiveTab] = useState<"lottery" | "orphan">(showLottery ? "lottery" : "orphan");

  const [selectedProjectId, setSelectedProjectId] = useState<number | undefined>(() =>
    tradeId(searchParams.get("projectId"))
  );
  const [batchFilter, setBatchFilter] = useState<string>(() => searchParams.get("batch") || "");
  const [issue, setIssue] = useState("");
  const [loading, setLoading] = useState(false);

  const [chips, setChips] = useState<any[]>([]);
  const [orphanDeals, setOrphanDeals] = useState<any[]>([]);

  const genRef = useRef(0);
  useEffect(() => {
    return () => {
      genRef.current++;
    };
  }, []);

  const availableBatches = useMemo(() => [...new Set(chips.map((c) => String(c.batchCode)))], [chips]);
  const published = useMemo(
    () => Boolean(batchFilter) && chips.some((c) => c.batchCode === batchFilter && c.lotteryRank != null),
    [batchFilter, chips]
  );
  const filteredChips = useMemo(
    () => chips.filter((r) => !batchFilter || r.batchCode === batchFilter),
    [chips, batchFilter]
  );

  const chipPager = useClientPagination(filteredChips, 20);
  const orphanPager = useClientPagination(orphanDeals, 20);

  const oppLabel = (oppId?: number) => {
    const o = opportunities.find((item) => item.id === oppId);
    return o ? `${o.title} (${o.opportunityCode})` : `#${oppId || "-"}`;
  };

  const source = (target: string, id?: number, pid = selectedProjectId, opp?: number, unitId?: number) => {
    go(target, id, { projectId: pid, opportunityId: opp, unitId, newQuote: unitId ? "1" : undefined });
  };

  const loadOpeningData = useCallback(
    async (pidOverride?: number) => {
      const ticket = ++genRef.current;
      setIssue("");
      setLoading(true);
      try {
        const pid = pidOverride !== undefined ? pidOverride : selectedProjectId;
        const [chipRows, orphanRows] = await Promise.all([
          showLottery ? listReLotteryChips(pid, undefined, recordId) : Promise.resolve([]),
          showClaims ? listReOrphanDeals(pid, recordId) : Promise.resolve([])
        ]);
        if (ticket !== genRef.current) return;
        setChips(chipRows);
        setOrphanDeals(orphanRows);
      } catch (e) {
        if (ticket === genRef.current) {
          setIssue(errMsg(e, "未能读取台账"));
          setChips([]);
          setOrphanDeals([]);
        }
      } finally {
        if (ticket === genRef.current) setLoading(false);
      }
    },
    [selectedProjectId, showLottery, showClaims, recordId]
  );

  useEffect(() => {
    void (async () => {
      await Promise.all([ensureProjects(), ensureOpportunities()]);
      if (!recordId && !selectedProjectId && storeSelectedProjectId) {
        setSelectedProjectId(storeSelectedProjectId);
      } else {
        await loadOpeningData();
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setBatchFilter("");
    void loadOpeningData(selectedProjectId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedProjectId]);

  // --- 开盘认筹与摇号选房 ---
  const [chipDialogVisible, setChipDialogVisible] = useState(false);
  const [chipProjectId, setChipProjectId] = useState<number | undefined>(undefined);
  const [chipOppId, setChipOppId] = useState<number | undefined>(undefined);
  const [chipBatchCode, setChipBatchCode] = useState("");
  const [chipNo, setChipNo] = useState("");
  const [chipIntentLayout, setChipIntentLayout] = useState("");
  const [chipEarnestAmount, setChipEarnestAmount] = useState<number | undefined>(0);

  const [selectUnitDialogVisible, setSelectUnitDialogVisible] = useState(false);
  const [selectedChip, setSelectedChip] = useState<any | null>(null);
  const [chipSelectedUnitId, setChipSelectedUnitId] = useState<number | undefined>(undefined);

  const [publishConfirmOpen, setPublishConfirmOpen] = useState(false);
  const [publishing, setPublishing] = useState(false);

  const openChipModal = () => {
    setChipProjectId(selectedProjectId);
    setChipOppId(tradeId(searchParams.get("opportunityId")) || storeSelectedOpportunityId);
    setChipNo("");
    setChipBatchCode("");
    setChipIntentLayout("");
    setChipEarnestAmount(0);
    setChipDialogVisible(true);
  };

  const submitLotteryChip = async () => {
    if (!chipProjectId || !chipOppId || !chipBatchCode.trim() || !chipNo.trim()) {
      toast.warning("请填写完整认筹信息");
      return;
    }
    try {
      await registerReLotteryChip({
        projectId: chipProjectId,
        batchCode: chipBatchCode.trim(),
        opportunityId: chipOppId,
        chipNo: chipNo.trim(),
        intentLayout: chipIntentLayout,
        earnestAmount: chipEarnestAmount ?? 0
      });
      toast.success("认筹号已登记");
      setChipDialogVisible(false);
      await loadOpeningData();
    } catch (e) {
      toast.error(errMsg(e, "认筹登记失败"));
    }
  };

  const confirmPublishLottery = async () => {
    if (!selectedProjectId || !batchFilter) return;
    setPublishing(true);
    try {
      await publishReLotteryBatch(selectedProjectId, batchFilter);
      toast.success(`批次 ${batchFilter} 的摇号顺位已发布`);
      setPublishConfirmOpen(false);
      await loadOpeningData();
    } catch (e) {
      toast.error(errMsg(e, "发布摇号顺位失败"));
    } finally {
      setPublishing(false);
    }
  };

  const openSelectChipUnitModal = (chip: any) => {
    setSelectedChip(chip);
    setChipSelectedUnitId(undefined);
    setSelectUnitDialogVisible(true);
  };

  const confirmSelectChipUnit = async () => {
    if (!selectedChip || !chipSelectedUnitId) return;
    try {
      await selectReLotteryUnit(selectedChip.id, chipSelectedUnitId);
      toast.success("摇号限时选房锁定成功，可前往交易进度发起认购");
      setSelectUnitDialogVisible(false);
      await loadOpeningData();
    } catch (e) {
      toast.error(errMsg(e, "选房锁定失败"));
    }
  };

  // --- 无主成交导入与认领 ---
  const [orphanDialogVisible, setOrphanDialogVisible] = useState(false);
  const [orphanProjectId, setOrphanProjectId] = useState<number | undefined>(undefined);
  const [orphanExternalRef, setOrphanExternalRef] = useState("");
  const [orphanUnitLabel, setOrphanUnitLabel] = useState("");
  const [orphanBuyerName, setOrphanBuyerName] = useState("");
  const [orphanDealAmount, setOrphanDealAmount] = useState<number | undefined>(undefined);

  const [claimDialogVisible, setClaimDialogVisible] = useState(false);
  const [activeOrphanDeal, setActiveOrphanDeal] = useState<any | null>(null);
  const [claimOppId, setClaimOppId] = useState<number | undefined>(undefined);
  const [claimEvidence, setClaimEvidence] = useState("");

  const [approveConfirm, setApproveConfirm] = useState<{ deal: any; approved: boolean } | null>(null);
  const [approving, setApproving] = useState(false);

  const openOrphanModal = () => {
    setOrphanProjectId(selectedProjectId);
    setOrphanExternalRef("");
    setOrphanUnitLabel("");
    setOrphanBuyerName("");
    setOrphanDealAmount(undefined);
    setOrphanDialogVisible(true);
  };

  const submitOrphanDeal = async () => {
    if (!orphanProjectId || !orphanExternalRef.trim() || !orphanUnitLabel.trim() || !(orphanDealAmount && orphanDealAmount > 0)) {
      toast.warning("请填入原始成交编号、楼盘、房号和实际成交金额");
      return;
    }
    try {
      await importReOrphanDeal({
        projectId: orphanProjectId,
        externalDealRef: orphanExternalRef.trim(),
        buyerMaskedName: orphanBuyerName.trim() || undefined,
        unitLabel: orphanUnitLabel.trim(),
        dealAmount: orphanDealAmount
      });
      toast.success("无主成交已导入待认领队列");
      setOrphanDialogVisible(false);
      await loadOpeningData();
    } catch (e) {
      toast.error(errMsg(e, "导入无主成交失败"));
    }
  };

  const openClaimModal = (deal: any) => {
    setActiveOrphanDeal(deal);
    setClaimOppId(tradeId(searchParams.get("opportunityId")) || storeSelectedOpportunityId);
    setClaimEvidence("");
    setClaimDialogVisible(true);
  };

  const submitClaimOrphan = async () => {
    if (!activeOrphanDeal || !claimOppId || !claimEvidence.trim()) {
      toast.warning("请选择归属客户并填写带看佐证");
      return;
    }
    try {
      await claimReOrphanDeal(activeOrphanDeal.id, claimOppId, claimEvidence.trim());
      toast.success("认领申请已提交主管核准");
      setClaimDialogVisible(false);
      await loadOpeningData();
    } catch (e) {
      toast.error(errMsg(e, "提交认领失败"));
    }
  };

  const confirmApproveOrphan = async () => {
    if (!approveConfirm) return;
    setApproving(true);
    try {
      await approveReOrphanDeal(approveConfirm.deal.id, approveConfirm.approved);
      toast.success(approveConfirm.approved ? "外部成交归属已核准" : "已驳回该认领申请");
      setApproveConfirm(null);
      await loadOpeningData();
    } catch (e) {
      toast.error(errMsg(e, "复核失败"));
    } finally {
      setApproving(false);
    }
  };

  const tabOptions = [
    ...(showLottery ? [{ value: "lottery" as const, label: "开盘认筹与摇号排位", badge: chips.length }] : []),
    ...(showClaims ? [{ value: "orphan" as const, label: "外部无主成交认领台", badge: orphanDeals.length }] : [])
  ];

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-fg">{pageLabel || "开盘认筹与认领"}</h2>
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
          {!handle && onGoTrade && (
            <Button variant="outline" size="sm" onClick={onGoTrade}>
              返回交易进度
            </Button>
          )}
          <Button variant="outline" size="sm" loading={loading} onClick={() => void loadOpeningData()}>
            刷新
          </Button>
        </div>
      </div>

      {origin && (
        <div>
          <Button variant="link" size="xs" onClick={back}>
            返回来源台账
          </Button>
        </div>
      )}

      {issue ? (
        <InlineAlert tone="danger" title={issue}>
          <Button variant="link" size="xs" onClick={() => void loadOpeningData()}>
            重新读取
          </Button>
        </InlineAlert>
      ) : (
        <div className="flex flex-col gap-3">
          {tabOptions.length > 1 && (
            <div>
              <SegmentedTabs value={activeTab} size="sm" onChange={setActiveTab} options={tabOptions} />
            </div>
          )}

          {activeTab === "lottery" && showLottery && (
            <SurfaceCard>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                {page === "opening" && allowed("onsite/registrations") && (
                  <Button variant="outline" size="sm" onClick={() => source("onsite/registrations")}>
                    认筹登记台账
                  </Button>
                )}
                {canLottery && page !== "opening" && (
                  <Button variant="primary" size="sm" onClick={openChipModal}>
                    登记认筹筹号
                  </Button>
                )}
                {page !== "registrations" && (
                  <Select
                    size="sm"
                    className="w-[180px]"
                    value={batchFilter || SENTINEL_ALL}
                    onValueChange={(v) => setBatchFilter(v === SENTINEL_ALL ? "" : v)}
                    options={[
                      { value: SENTINEL_ALL, label: "全部开盘批次" },
                      ...availableBatches.map((b) => ({ value: b, label: b }))
                    ]}
                  />
                )}
                {published && page !== "registrations" ? (
                  <StatusBadge tone="success">本批次顺位已发布</StatusBadge>
                ) : canLottery && page !== "registrations" && !recordId ? (
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={!batchFilter || !selectedProjectId}
                    onClick={() => setPublishConfirmOpen(true)}
                  >
                    发布摇号顺位
                  </Button>
                ) : null}
              </div>

              <DataTableShell>
                <thead>
                  <tr>
                    <th className={TH_CLS}>筹号</th>
                    <th className={TH_CLS}>开盘批次</th>
                    <th className={TH_CLS}>客户</th>
                    <th className={TH_CLS}>诚意金</th>
                    <th className={TH_CLS}>摇号序号</th>
                    <th className={TH_CLS}>选房状态</th>
                    <th className={TH_CLS}>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {!chipPager.pagedRows.length ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-xs text-fg-muted">
                        <span>当前范围没有认筹记录。</span>
                        {page === "opening" && allowed("onsite/registrations") && (
                          <Button variant="link" size="xs" onClick={() => source("onsite/registrations")}>
                            去登记认筹
                          </Button>
                        )}
                      </td>
                    </tr>
                  ) : (
                    chipPager.pagedRows.map((row) => (
                      <tr key={row.id} className="hover:bg-surface-hover/50">
                        <td className={`${TD_CLS} font-mono`}>{row.chipNo}</td>
                        <td className={TD_CLS}>{row.batchCode}</td>
                        <td className={TD_CLS}>
                          <Button variant="link" size="xs" onClick={() => onOpenCustomer?.(row.opportunityId)}>
                            {oppLabel(row.opportunityId)}
                          </Button>
                        </td>
                        <td className={`${TD_CLS} tabular-nums`}>{formatExactMoney(row.earnestAmount)}</td>
                        <td className={`${TD_CLS} tabular-nums`}>{row.lotteryRank ?? "-"}</td>
                        <td className={TD_CLS}>
                          <StatusBadge
                            tone={
                              row.selectionStatus === "SELECTED"
                                ? "success"
                                : row.selectionStatus === "CALLED"
                                  ? "primary"
                                  : row.selectionStatus === "SKIPPED"
                                    ? "warning"
                                    : "neutral"
                            }
                          >
                            {SELECTION_STATUS_LABELS[row.selectionStatus] || row.selectionStatus}
                          </StatusBadge>
                        </td>
                        <td className={TD_CLS}>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {page !== "registrations" &&
                              canLottery &&
                              row.selectionStatus === "CALLED" &&
                              !row.selectedUnitId && (
                                <Button size="xs" variant="link" onClick={() => openSelectChipUnitModal(row)}>
                                  限时选房
                                </Button>
                              )}
                            {page === "registrations" && allowed("onsite/opening") && (
                              <Button
                                size="xs"
                                variant="link"
                                onClick={() =>
                                  go("onsite/opening", undefined, {
                                    projectId: row.projectId,
                                    opportunityId: row.opportunityId,
                                    batch: row.batchCode
                                  })
                                }
                              >
                                查看开盘顺位
                              </Button>
                            )}
                            {row.selectedUnitId && allowed("contracts/quotes") && (
                              <Button
                                size="xs"
                                variant="link"
                                onClick={() =>
                                  source("contracts/quotes", undefined, row.projectId, row.opportunityId, row.selectedUnitId)
                                }
                              >
                                为已选房号报价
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
                page={chipPager.page}
                size={chipPager.size}
                total={chipPager.total}
                onPageChange={chipPager.setPage}
                onSizeChange={chipPager.setSize}
              />
            </SurfaceCard>
          )}

          {activeTab === "orphan" && showClaims && (
            <SurfaceCard>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                {canEditUnit && (
                  <Button variant="primary" size="sm" onClick={openOrphanModal}>
                    导入无主外部成交
                  </Button>
                )}
              </div>

              <DataTableShell>
                <thead>
                  <tr>
                    <th className={TH_CLS}>外部成交编号</th>
                    <th className={TH_CLS}>房号</th>
                    <th className={TH_CLS}>买方</th>
                    <th className={TH_CLS}>成交金额</th>
                    <th className={TH_CLS}>认领状态</th>
                    <th className={TH_CLS}>归属机会</th>
                    <th className={TH_CLS}>认领说明</th>
                    <th className={TH_CLS}>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {!orphanPager.pagedRows.length ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-xs text-fg-muted">
                        <span>当前没有外部成交记录。案场可按外部台账的原始成交编号登记。</span>
                        {allowed("contracts/orders") && (
                          <Button variant="link" size="xs" onClick={() => source("contracts/orders")}>
                            查看平台成交单
                          </Button>
                        )}
                      </td>
                    </tr>
                  ) : (
                    orphanPager.pagedRows.map((row) => (
                      <tr key={row.id} className="hover:bg-surface-hover/50">
                        <td className={`${TD_CLS} font-mono`}>{row.externalDealRef}</td>
                        <td className={TD_CLS}>{row.unitLabel}</td>
                        <td className={TD_CLS}>{row.buyerMaskedName || "-"}</td>
                        <td className={`${TD_CLS} tabular-nums`}>{formatExactMoney(row.dealAmount)}</td>
                        <td className={TD_CLS}>
                          <StatusBadge
                            tone={
                              row.claimStatus === "APPROVED"
                                ? "success"
                                : row.claimStatus === "CLAIM_PENDING"
                                  ? "warning"
                                  : row.claimStatus === "REJECTED"
                                    ? "danger"
                                    : "neutral"
                            }
                          >
                            {CLAIM_STATUS_LABELS[row.claimStatus] || row.claimStatus}
                          </StatusBadge>
                        </td>
                        <td className={TD_CLS}>
                          {row.claimOpportunityId
                            ? oppLabel(row.claimOpportunityId)
                            : row.claimStatus === "UNCLAIMED"
                              ? "待认领"
                              : "资料受限"}
                        </td>
                        <td className={TD_CLS}>{row.claimEvidence || "-"}</td>
                        <td className={TD_CLS}>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {canTrade && ["UNCLAIMED", "REJECTED"].includes(row.claimStatus) && (
                              <Button size="xs" variant="link" onClick={() => openClaimModal(row)}>
                                认领归属
                              </Button>
                            )}
                            {canManage && row.canReview && row.claimStatus === "CLAIM_PENDING" && (
                              <>
                                <Button
                                  size="xs"
                                  variant="soft"
                                  onClick={() => setApproveConfirm({ deal: row, approved: true })}
                                >
                                  核准归属
                                </Button>
                                <Button
                                  size="xs"
                                  variant="dangerOutline"
                                  onClick={() => setApproveConfirm({ deal: row, approved: false })}
                                >
                                  驳回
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

              <ReTablePager
                page={orphanPager.page}
                size={orphanPager.size}
                total={orphanPager.total}
                onPageChange={orphanPager.setPage}
                onSizeChange={orphanPager.setSize}
              />
            </SurfaceCard>
          )}
        </div>
      )}

      {/* 登记开盘认筹号 */}
      <ModalDialog
        open={chipDialogVisible}
        onOpenChange={setChipDialogVisible}
        title="登记开盘认筹号"
        maxWidth="520px"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setChipDialogVisible(false)}>
              取消
            </Button>
            <Button variant="primary" size="sm" onClick={() => void submitLotteryChip()}>
              保存筹号
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-xs">
          <div className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">项目</span>
            <ReTradeSourceSelect kind="project" value={chipProjectId} onChange={setChipProjectId} />
          </div>
          <div className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">客户</span>
            <ReTradeSourceSelect kind="opportunity" value={chipOppId} onChange={setChipOppId} />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="flex flex-col gap-1">
              <span className="font-medium text-fg-secondary">开盘批次</span>
              <Input value={chipBatchCode} onChange={(e) => setChipBatchCode(e.target.value)} placeholder="如 2026-B1" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-medium text-fg-secondary">筹号</span>
              <Input value={chipNo} onChange={(e) => setChipNo(e.target.value)} placeholder="如 CH-0001" />
            </label>
          </div>
          <label className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">意向户型（选填）</span>
            <Input value={chipIntentLayout} onChange={(e) => setChipIntentLayout(e.target.value)} placeholder="如 三室两厅" />
          </label>
          <div className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">诚意金(元)</span>
            <ReMoneyInput value={chipEarnestAmount} onChange={setChipEarnestAmount} />
          </div>
        </div>
      </ModalDialog>

      {/* 摇号排位限时选房 */}
      <ModalDialog
        open={selectUnitDialogVisible}
        onOpenChange={setSelectUnitDialogVisible}
        title="摇号排位限时选房"
        maxWidth="480px"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setSelectUnitDialogVisible(false)}>
              取消
            </Button>
            <Button variant="primary" size="sm" onClick={() => void confirmSelectChipUnit()}>
              确认锁定选房
            </Button>
          </>
        }
      >
        <ReTradeRoomSelect
          value={chipSelectedUnitId}
          onChange={setChipSelectedUnitId}
          projectId={selectedChip?.projectId}
        />
      </ModalDialog>

      {/* 导入无主外部成交 */}
      <ModalDialog
        open={orphanDialogVisible}
        onOpenChange={setOrphanDialogVisible}
        title="导入无主外部成交"
        maxWidth="520px"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setOrphanDialogVisible(false)}>
              取消
            </Button>
            <Button variant="primary" size="sm" onClick={() => void submitOrphanDeal()}>
              导入无主台账
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-xs">
          <div className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">项目</span>
            <ReTradeSourceSelect kind="project" value={orphanProjectId} onChange={setOrphanProjectId} />
          </div>
          <label className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">外部编号</span>
            <Input value={orphanExternalRef} onChange={(e) => setOrphanExternalRef(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">成交房号</span>
            <Input value={orphanUnitLabel} onChange={(e) => setOrphanUnitLabel(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">买方称谓</span>
            <Input value={orphanBuyerName} onChange={(e) => setOrphanBuyerName(e.target.value)} placeholder="选填，如陈女士" />
          </label>
          <div className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">成交金额(元)</span>
            <ReMoneyInput value={orphanDealAmount} onChange={setOrphanDealAmount} />
          </div>
        </div>
      </ModalDialog>

      {/* 认领外部无主成交归属 */}
      <ModalDialog
        open={claimDialogVisible}
        onOpenChange={setClaimDialogVisible}
        title="认领外部无主成交归属"
        maxWidth="520px"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setClaimDialogVisible(false)}>
              取消
            </Button>
            <Button variant="primary" size="sm" onClick={() => void submitClaimOrphan()}>
              确认提交认领
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-xs">
          <p className="font-medium text-fg">
            外部成交：{activeOrphanDeal?.externalDealRef} · {activeOrphanDeal?.unitLabel}
          </p>
          <div className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">
              归属客户 <span className="text-danger">*</span>
            </span>
            <ReTradeSourceSelect kind="opportunity" value={claimOppId} onChange={setClaimOppId} />
          </div>
          <label className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">
              认领佐证 <span className="text-danger">*</span>
            </span>
            <Textarea rows={2} value={claimEvidence} onChange={(e) => setClaimEvidence(e.target.value)} />
          </label>
        </div>
      </ModalDialog>

      <ConfirmDialog
        open={publishConfirmOpen}
        onOpenChange={setPublishConfirmOpen}
        title="发布摇号顺位"
        description={`发布批次 ${batchFilter} 的摇号顺位后，系统将依次叫号。`}
        confirmLabel="确认发布"
        loading={publishing}
        onConfirm={confirmPublishLottery}
      />

      <ConfirmDialog
        open={Boolean(approveConfirm)}
        onOpenChange={(o) => {
          if (!o) setApproveConfirm(null);
        }}
        title="复核成交归属"
        description={
          approveConfirm
            ? `${approveConfirm.deal.externalDealRef} · ${approveConfirm.deal.unitLabel}，${approveConfirm.approved ? "核准" : "退回"}这次成交认领？`
            : ""
        }
        confirmLabel={approveConfirm?.approved ? "确认核准" : "确认退回"}
        danger={approveConfirm ? !approveConfirm.approved : false}
        loading={approving}
        onConfirm={confirmApproveOrphan}
      />
    </section>
  );
}
